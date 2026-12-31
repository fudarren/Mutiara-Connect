import test from "node:test";
import assert from "node:assert/strict";
import { deliverAlert, processAlerts } from "../lib/alertDelivery.mjs";
import { generateVAPIDKeys } from "web-push";
import { dispatchFailure, notificationClient } from "../lib/notificationClient.mjs";
import { testDatabase } from "./testDatabase.mjs";

test("Web notifications", async (t) => {
  const { db, runSql } = await testDatabase(t);
  await t.test("Eight events, privacy, delivery defaults, revocation and retries", () => runSql("liveNotifications.sql"));
  await t.test("Signup creates a resident and preferences even if metadata requests staff access", async () => {
    await db.exec(`BEGIN;
      INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
        ('33000000-0000-0000-0000-000000000001', 'signup@example.test',
         '{"name":"Test Resident","userCategory":"staff","role":"admin"}');`);
    try {
      const { rows } = await db.query(`
        SELECT u."name", u."userCategory", u."isActive", p."webEnabled"
        FROM public."User" u JOIN public."PublicUser" r USING ("userId")
        JOIN public."NotificationPreference" p USING ("userId")
        WHERE u."email" = 'signup@example.test'`);
      assert.deepEqual(rows, [{ name: "Test Resident", userCategory: "public", isActive: true, webEnabled: true }]);
    } finally {
      await db.exec("ROLLBACK");
    }
  });
  await t.test("Staff announcements, guest visibility and read receipts", () =>
    runSql("publicationPermissions.sql"));
  await t.test("Construction publishing, preferences and duplicate prevention", () =>
    runSql("constructionNotifications.sql"));
  await t.test("Telegram link preferences persist separately for each resident", async () => {
    await db.exec(`
      BEGIN;
      INSERT INTO auth.users (id, email) VALUES
        ('32000000-0000-0000-0000-000000000001', 'first@example.test'),
        ('32000000-0000-0000-0000-000000000002', 'second@example.test');
      SET LOCAL ROLE authenticated;
    `);
    try {
      async function readAs(id) {
        await db.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [id]);
        const { rows } = await db.query('SELECT "telegramEnabled" FROM public."NotificationPreference" WHERE "userId" = auth.uid()');
        return rows;
      }
      const first = "32000000-0000-0000-0000-000000000001";
      const second = "32000000-0000-0000-0000-000000000002";
      assert.deepEqual(await readAs(first), [{ telegramEnabled: false }]);
      await db.exec('UPDATE public."NotificationPreference" SET "telegramEnabled" = true WHERE "userId" = auth.uid()');
      assert.deepEqual(await readAs(second), [{ telegramEnabled: false }]);
      assert.deepEqual(await readAs(first), [{ telegramEnabled: true }]);
    } finally {
      await db.exec("ROLLBACK");
    }
  });
});

const alert = {
  notice: "example", event: "urgent", title: "Road closure", message: "Test road",
  href: "/projects/example", endpoint: "https://fcm.googleapis.com/test", keys: {},
};

test("Queue sends an urgent Web Push and Telegram link, then acknowledges each job", async () => {
  const results = [];
  const client = {
    origin: "https://portal.example.test",
    rpc: async (name, args) => {
      if (name === "claim_alerts") return [
        { ...alert, id: "push", attempt: 1 },
        { ...alert, id: "telegram", attempt: 1, chat: "123" },
      ];
      results.push([args.p_id, args.p_result]);
    },
    push: async (subscription, payload, options) => {
      assert.equal(subscription.endpoint, alert.endpoint);
      assert.equal(JSON.parse(payload).urgent, true);
      assert.equal(options.urgency, "high");
    },
    telegram: async (method, message) => {
      assert.equal(method, "sendMessage");
      assert.equal(message.chat_id, "123");
      assert.ok(message.text.endsWith(client.origin + alert.href));
    },
  };
  assert.equal(await processAlerts(client), 2);
  assert.deepEqual(results.sort(), [["push", "sent"], ["telegram", "sent"]]);
});

test("Push protects private references, rejects untrusted endpoints and classifies failures", async () => {
  const report = { ...alert, event: "resolved", href: "/feedback#your-reports", message: "CMP-private" };
  let body;
  const push = async (_, payload) => { body = JSON.parse(payload).body; };
  assert.equal(await deliverAlert({ ...alert, endpoint: "https://fcm.googleapis.com.invalid/test" }, { push }), "failed");
  assert.equal(body, undefined);
  assert.equal(await deliverAlert(report, { push }), "sent");
  assert.ok(!body.includes("CMP-private"));
  for (const [statusCode, expected] of [[410,"gone"],[429,"retry"],[503,"retry"],[400,"failed"]]) {
    assert.equal(await deliverAlert(alert, { push: async () => { throw { statusCode }; } }), expected);
  }
});

test("Dispatcher uses the production domain if APP_URL is absent and reports only safe error codes", () => {
  const keys = generateVAPIDKeys();
  const env = {
    VERCEL_PROJECT_PRODUCTION_URL: "portal.example.test",
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test",
    TELEGRAM_BOT_TOKEN: "test",
    TELEGRAM_BOT_DB_SECRET: "test",
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: keys.publicKey,
    VAPID_PRIVATE_KEY: keys.privateKey,
  };
  assert.equal(notificationClient(env).origin, "https://portal.example.test");
  assert.equal(notificationClient({ ...env, APP_URL: "https://custom.example.test/" }).origin, "https://custom.example.test");
  assert.throws(() => notificationClient({ ...env, VAPID_PRIVATE_KEY: "" }),
    (error) => dispatchFailure(error) === "MISSING_VAPID_PRIVATE_KEY");
  assert.throws(() => notificationClient({ ...env, VAPID_PRIVATE_KEY: "invalid-secret" }),
    (error) => dispatchFailure(error) === "INVALID_VAPID_SETTINGS");
  assert.equal(dispatchFailure({ code: "PGRST202" }), "QUEUE_PGRST202");
  assert.equal(dispatchFailure(new Error("private information")), "QUEUE_UNAVAILABLE");
});
