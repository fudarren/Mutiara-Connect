import assert from "node:assert/strict";
import test from "node:test";
import { handleWebhook } from "../lib/telegram-bot/webhook.mjs";
import { testDatabase } from "./testDatabase.mjs";

const env = {
  TELEGRAM_BOT_TOKEN: "test-token", TELEGRAM_BOT_DB_SECRET: "test-secret",
  TELEGRAM_WEBHOOK_SECRET: "test-header", NEXT_PUBLIC_SUPABASE_URL: "https://db.test",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-key",
};
const chat = { id: 111, type: "private" };
function post(body, secret = env.TELEGRAM_WEBHOOK_SECRET) {
  return handleWebhook(new Request("https://local.test/api/telegram/webhook", {
    method: "POST", headers: { "X-Telegram-Bot-Api-Secret-Token": secret },
    body: JSON.stringify(body),
  }), env);
}

test("reject forged or malformed updates and ignore groups", async () => {
  assert.equal((await post({}, "fake-header")).status, 401);
  assert.equal((await post({})).status, 400);
  assert.equal((await post({ update_id: 1, message: { chat: { type: "group" } } })).status, 204);
});

test("webhook uses real database functions across independent requests", async (t) => {
  const { db, runSql } = await testDatabase(t);
  await runSql("telegramPermissions.sql");
  await db.exec(`
    INSERT INTO mutiara_private."TelegramBotSecret" VALUES (encode(sha256('test-secret'), 'hex'));
    INSERT INTO auth.users (id,email) VALUES ('10000000-0000-0000-0000-000000000123','resident@example.test');
    SET ROLE authenticated;
    SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000123', false);
  `);
  const code = (await db.query("SELECT public.create_telegram_link_code() AS code")).rows[0].code;
  await db.exec("SET ROLE anon");
  await assert.rejects(db.query("SELECT public.telegram_claim_update('bad',111,1)"), /access required/);
  await assert.rejects(db.query('SELECT * FROM mutiara_private."TelegramSession"'), /permission denied/);

  const sent = [];
  let failDelivery = false;
  let submissions = 0;
  // Stand in for Telegram and PostgREST only. Run each RPC as the bot's anon role.
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const payload = JSON.parse(options.body);
    const method = new URL(url).pathname.split("/").at(-1);
    if (url.startsWith("https://api.telegram.org/")) {
      if (method === "sendMessage") {
        if (failDelivery) return Response.json({ ok: false, error_code: 503 });
        sent.push(payload);
      }
      return Response.json({ ok: true, result: { id: 123 } });
    }
    assert.match(method, /^telegram_[a-z_]+$/);
    if (method === "telegram_submit_report") submissions++;
    const args = Object.keys(payload).map((key, i) => key + " => $" + (i + 1));
    const values = Object.values(payload).map(v => v && typeof v === "object" ? JSON.stringify(v) : v);
    const result = await db.query("SELECT public." + method + "(" + args.join(",") + ") AS value", values);
    return method === "telegram_save_update" ? new Response(null, { status: 204 }) : Response.json(result.rows[0].value);
  });
  const msg = (update_id, text) => ({ update_id, message: { chat, text } });
  const button = (update_id, index) => ({
    update_id, callback_query: { id: "button", message: { chat },
      data: sent.at(-1).reply_markup.inline_keyboard.flat()[index].callback_data },
  });
  const ok = async update => assert.equal((await post(update)).status, 204);
  assert.deepEqual(await (await post({ probe: "check-webhook" })).json(), { bot: 123 });
  await ok(msg(1, code));
  await ok(msg(2, "/report"));
  await ok(button(3, 1));
  await ok(msg(4, "Please add more shaded walkways."));
  await ok(button(5, 0));
  const submit = button(6, 0);
  failDelivery = true;
  assert.equal((await post(submit)).status, 503);
  failDelivery = false;
  await ok(submit);
  assert.match(sent.at(-1).text, /CMP-/);
  const count = sent.length;
  await ok(submit);
  await ok(msg(4, "Stale update"));
  assert.equal(sent.length, count);
  assert.equal(submissions, 1);
  await ok(msg(7, "/report"));
  await db.query("SELECT public.telegram_claim_update('test-secret',111,8)");
  assert.equal((await post(msg(8, "/help"))).status, 503);
  await db.exec(`RESET ROLE; UPDATE mutiara_private."TelegramSession" SET lease_until = now(); SET ROLE anon;`);
  await ok(msg(8, "/help"));
  await db.exec("SET ROLE authenticated; SELECT public.disconnect_telegram(); RESET ROLE;");
  assert.equal((await db.query('SELECT * FROM mutiara_private."TelegramSession"')).rows.length, 0);
});
