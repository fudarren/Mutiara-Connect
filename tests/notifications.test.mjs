import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";

test("Web notifications", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  // Supply the Supabase Auth interface used by the real schema and RLS policies.
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
    CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
  `);

  async function runSql(path) {
    await db.exec(await readFile(new URL(path, import.meta.url), "utf8"));
  }
  const migrations = new URL("../supabase/migrations/", import.meta.url);
  for (const file of (await readdir(migrations)).sort()) {
    // Photo policies require Supabase Storage and do not affect notifications.
    if (file.endsWith(".sql") && file !== "20261227020000_store_complaint_photos.sql") {
      await runSql(new URL(file, migrations));
    }
  }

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
