import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

export async function testDatabase(t) {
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

  return { db, runSql };
}
