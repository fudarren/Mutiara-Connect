import { isRecordId } from "@/lib/constructionValidation";
import { saveConstructionEntry } from "@/lib/server/constructionWrites";

/** Updates a construction entry by its database ID. Staff only; see lib/server/constructionWrites.ts. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isRecordId(id)) {
    return Response.json({ ok: false, error: "This entry no longer exists or was removed." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  return saveConstructionEntry(request, id);
}
