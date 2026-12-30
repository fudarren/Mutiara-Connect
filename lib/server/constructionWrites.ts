import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readAccount } from "@/lib/supabase/account";
import { createClient } from "@/lib/supabase/server";
import { toConstructionColumns, validateConstructionInput, type FieldErrors } from "@/lib/constructionValidation";

const MAX_BODY_BYTES = 256 * 1024;
const noStore = { "Cache-Control": "no-store" };

export type SaveResponse =
  | { ok: true; recordId: string; notified: boolean }
  | { ok: false; error: string; errors?: FieldErrors };

function reply(status: number, body: SaveResponse) {
  return Response.json(body, { status, headers: noStore });
}

function fail(status: number, error: string, errors?: FieldErrors) {
  return reply(status, { ok: false, error, ...(errors ? { errors } : {}) });
}

/** Blocks cross-site form posts: the browser always sends Origin on a fetch POST/PATCH. */
function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(request.url).origin;
}

async function readBody(request: Request): Promise<{ ok: true; body: unknown } | { ok: false; response: Response }> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return { ok: false, response: fail(415, "Send the entry as JSON.") };
  }
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return { ok: false, response: fail(413, "The entry is too large.") };
  }
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return { ok: false, response: fail(413, "The entry is too large.") };
  try {
    return { ok: true, body: JSON.parse(raw) };
  } catch {
    return { ok: false, response: fail(400, "The entry is not valid JSON.") };
  }
}

/** Notifications the database trigger has created for this entry that residents can still see. */
async function countNotifications(client: SupabaseClient, recordId: string) {
  const { count, error } = await client.from("Notification")
    .select("notificationId", { count: "exact", head: true })
    .eq("updateId", recordId).is("complaintId", null);
  if (error) console.error("Unable to check construction notifications.", error);
  return error ? null : count ?? 0;
}

/**
 * Creates (no recordId) or updates a construction entry for a signed-in staff member.
 * Order: same-origin check, body size and JSON, session, staff role, field validation, then
 * the write through the staff member's own session so row-level security still applies.
 */
export async function saveConstructionEntry(request: Request, recordId?: string) {
  if (!isSameOrigin(request)) return fail(403, "Cross-site requests are not allowed.");

  const client = await createClient();
  const { data: auth, error: authError } = await client.auth.getUser();
  if (authError && authError.name !== "AuthSessionMissingError") console.error("Unable to verify staff session.", authError);
  if (!auth.user) return fail(401, "Sign in as staff to manage construction entries.");

  const account = await readAccount(client, auth.user.id);
  if (account?.role !== "admin") return fail(403, "Only authorised staff can manage construction entries.");

  const parsed = await readBody(request);
  if (!parsed.ok) return parsed.response;
  const validation = validateConstructionInput(parsed.body);
  if (!validation.ok) return fail(400, "Please fix the highlighted fields.", validation.errors);

  const columns = toConstructionColumns(validation.value);
  const table = client.from("ConstructionUpdate");
  const before = recordId && columns.isPublished ? await countNotifications(client, recordId) : 0;

  const { data, error } = recordId
    ? await table.update(columns).eq("updateId", recordId).is("archivedAt", null).select("updateId").maybeSingle()
    : await table.insert({ ...columns, managedByStaffId: account.staff.staffId }).select("updateId").single();

  if (error) {
    console.error("Unable to save construction update.", error);
    if (error.code === "23503") return fail(400, "Please fix the highlighted fields.", { zone: "Choose a zone from the list." });
    if (error.code === "23514") return fail(400, "The entry does not meet the database rules. Check the dates, types and map area.");
    if (error.code === "42501") return fail(403, "Only authorised staff can manage construction entries.");
    return fail(500, "Unable to save the entry. Please try again.");
  }
  if (!data) return fail(404, "This entry no longer exists or was removed.");

  const saved = String(data.updateId);
  const after = columns.isPublished ? await countNotifications(client, saved) : 0;
  const notified = before !== null && after !== null && after > before;
  return reply(recordId ? 200 : 201, { ok: true, recordId: saved, notified });
}
