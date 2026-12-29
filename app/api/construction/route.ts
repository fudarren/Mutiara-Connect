import { saveConstructionEntry } from "@/lib/server/constructionWrites";

/** Creates a construction entry. Staff only; see lib/server/constructionWrites.ts. */
export async function POST(request: Request) {
  return saveConstructionEntry(request);
}
