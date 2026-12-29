import { createClient } from "./client";
import type { ConstructionSite } from "@/lib/reporting";
import type { FeedbackKind, FeedbackStatus } from "@/types/feedback";

export type StoredComplaint = {
  complaintId: string;
  referenceNumber: string;
  title: string | null;
  kind: FeedbackKind;
  category: string;
  description: string;
  locationAddress: string | null;
  submittedAt: string;
  status: string;
  assignedStaffId: string | null;
  submissionChannel: string;
  photoEvidenceUrl: string | null;
};

const fields = "complaintId, referenceNumber, title, kind, category, description, locationAddress, submittedAt, status, assignedStaffId, submissionChannel, photoEvidenceUrl";

const photoBucket = "complaint-photos";

/** Web address of the photo sent with a complaint, if there is one. */
export function complaintPhotoHref(complaint: StoredComplaint) {
  return /^(telegram|storage):/.test(complaint.photoEvidenceUrl ?? "") ? `/api/complaints/${complaint.complaintId}/photo` : null;
}

export async function listComplaints(ownerId?: string) {
  let query = createClient().from("Complaint").select(fields);
  if (ownerId) query = query.eq("submittedByUserId", ownerId);
  const { data, error } = await query.order("submittedAt", { ascending: false }).returns<StoredComplaint[]>();
  if (error) console.error("Unable to load complaints.", error);
  return { data, error };
}

export async function readComplaintOverview() {
  const client = createClient();
  const [recent, total, pending, resolved] = await Promise.all([
    client.from("Complaint").select(fields).order("submittedAt", { ascending: false }).limit(4).returns<StoredComplaint[]>(),
    client.from("Complaint").select("complaintId", { count: "exact", head: true }),
    client.from("Complaint").select("complaintId", { count: "exact", head: true }).in("status", ["Submitted", "Under review", "Pending"]),
    client.from("Complaint").select("complaintId", { count: "exact", head: true }).eq("status", "Resolved"),
  ]);
  const error = recent.error ?? total.error ?? pending.error ?? resolved.error;
  if (error || !recent.data || total.count === null || pending.count === null || resolved.count === null) {
    console.error("Unable to load complaint totals.", error);
    return null;
  }
  return { recent: recent.data, total: total.count, pending: pending.count, resolved: resolved.count };
}

export async function findComplaint(ownerId: string, reference: string) {
  const { data, error } = await createClient().from("Complaint").select(fields)
    .eq("submittedByUserId", ownerId).ilike("referenceNumber", reference).maybeSingle<StoredComplaint>();
  if (error) console.error("Unable to track complaint.", error);
  return { data, error };
}

export async function submitComplaint(input: {
  title: string;
  kind: FeedbackKind;
  category: string;
  description: string;
  locationAddress: string;
  locationCoordinates: { type: "Point"; coordinates: number[] } | null;
  photoEvidenceUrl: string | null;
}) {
  const { data, error } = await createClient().from("Complaint").insert(input).select(fields).single<StoredComplaint>();
  if (error) console.error("Unable to submit complaint.", error);
  return { data, error };
}

/** Uploads a photo to the resident's private folder. Returns the value to save with the complaint, or null. */
export async function uploadComplaintPhoto(userId: string, photo: Blob) {
  const path = `${userId}/${crypto.randomUUID()}.jpg`;
  const { error } = await createClient().storage.from(photoBucket).upload(path, photo, { contentType: "image/jpeg" });
  if (error) console.error("Unable to upload a complaint photo.", error);
  return error ? null : `storage:${path}`;
}

/** Published construction sites that are not finished. Reports still work if these cannot be read. */
export async function listOpenConstructionSites() {
  const { data, error } = await createClient().from("ConstructionUpdate").select("title, area:mapDetails->affectedArea")
    .eq("isPublished", true).is("archivedAt", null).not("mapDetails", "is", null).neq("status", "Completed")
    .returns<ConstructionSite[]>();
  if (error) console.error("Unable to load construction sites.", error);
  return data ?? [];
}

export type ComplaintAssignee = { staffId: string; name: string; staffRole: string };

export async function listComplaintAssignees() {
  const { data, error } = await createClient().rpc("list_complaint_assignees").overrideTypes<ComplaintAssignee[], { merge: false }>();
  if (error) console.error("Unable to load complaint assignees.", error);
  return { data: Array.isArray(data) ? data : null, error };
}

export async function updateComplaint(id: string, change: { status: FeedbackStatus } | { staffId: string }) {
  const { error } = await createClient().rpc("update_complaint", {
    p_id: id,
    ...("status" in change ? { p_status: change.status } : { p_staff_id: change.staffId }),
  });
  if (error) console.error("Unable to update complaint.", error);
  return { error };
}

