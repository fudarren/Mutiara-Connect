import { createClient } from "@/lib/supabase/server";

const headers = { "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" };

/** Streams the photo sent with a complaint. Row-level security decides who can see the complaint. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const notFound = () => new Response("Photo not found", { status: 404 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return notFound();

  const client = await createClient();
  const { data } = await client.from("Complaint").select("photoEvidenceUrl").eq("complaintId", id).maybeSingle();
  const evidence: unknown = data?.photoEvidenceUrl;
  if (typeof evidence !== "string") return notFound();

  const upload = /^storage:([0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg)$/.exec(evidence);
  if (upload) {
    const { data: photo } = await client.storage.from("complaint-photos").download(upload[1]);
    return photo ? new Response(photo, { headers }) : notFound();
  }
  if (!evidence.startsWith("telegram:")) return notFound();

  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.error("TELEGRAM_BOT_TOKEN is not set.");
    return new Response("Photo unavailable", { status: 503 });
  }
  try {
    const fileId = encodeURIComponent(evidence.slice("telegram:".length));
    const file = await (await fetch(`https://api.telegram.org/bot${token}/getFile?file_id=${fileId}`, { cache: "no-store" })).json();
    if (!file.ok) return notFound();
    const photo = await fetch(`https://api.telegram.org/file/bot${token}/${file.result.file_path}`, { cache: "no-store" });
    if (!photo.ok) return notFound();
    return new Response(photo.body, { headers });
  } catch {
    console.error("Unable to load a photo from Telegram.");
    return new Response("Photo unavailable", { status: 502 });
  }
}
