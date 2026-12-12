import { validateAnnouncementDraft } from "@/lib/admin/validation";
import type { AnnouncementDraft, DemoAnnouncement } from "@/lib/admin/types";
import { createClient } from "./client";

export async function listAnnouncements() {
  const { data, error } = await createClient().from("Notification")
    .select("notificationId,title,message,affectedArea,severity,publishedAt,expiresAt")
    .eq("type", "Announcement").is("complaintId", null).not("publishedAt", "is", null)
    .order("publishedAt", { ascending: false }).returns<DemoAnnouncement[]>();
  if (error) console.error("Unable to load announcements.", error);
  return { data, error };
}

export async function publishAnnouncement(draft: AnnouncementDraft) {
  const validation = validateAnnouncementDraft(draft, Date.now());
  if (Object.keys(validation.errors).length) return { ok: false as const, error: "Review the announcement fields." };
  const { error } = await createClient().rpc("publish_web_announcement", {
    p_title: draft.title,
    p_message: draft.message,
    p_area: draft.affectedArea,
    p_severity: draft.severity,
    p_expiry: validation.expiresAt,
  });
  if (error) {
    console.error("Unable to publish announcement.", error);
    return { ok: false as const, error: "Unable to publish the announcement. Please try again." };
  }
  return { ok: true as const };
}
