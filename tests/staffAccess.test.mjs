import assert from "node:assert/strict";
import test from "node:test";
import { readAccount } from "../lib/supabase/account.ts";

const staffProfile = { name: "Staff member", isActive: true, userCategory: "staff" };
const staff = { staffId: "staff-1", staffRole: "Authority officer", department: "Operations" };

function client(profile, membership) {
  return {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        async maybeSingle() { return { data: table === "User" ? profile : membership }; },
      };
    },
  };
}

test("staff access requires a recognised membership and an active staff profile", async () => {
  const account = await readAccount(client(staffProfile, staff), "user-1");
  assert.equal(account?.role, "admin");
  assert.equal(account?.staff.staffId, "staff-1");

  assert.equal(await readAccount(client(staffProfile, null), "user-1"), null);
  assert.equal(await readAccount(client(staffProfile, { ...staff, staffRole: "unknown" }), "user-1"), null);
  assert.equal(await readAccount(client({ ...staffProfile, isActive: false }, staff), "user-1"), null);
});

test("a resident never inherits staff access", async () => {
  const account = await readAccount(client({ ...staffProfile, userCategory: "public" }, staff), "user-1");
  assert.equal(account?.role, "public");
});
