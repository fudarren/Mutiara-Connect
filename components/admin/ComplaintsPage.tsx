"use client";

import { useEffect, useState, type FormEvent } from "react";
import { formatMalaysiaDateTime } from "@/lib/admin/dates";
import { feedbackStatusOrder } from "@/lib/feedback";
import { typedTitle } from "@/lib/reporting";
import { complaintPhotoHref, listComplaintAssignees, listComplaints, updateComplaint, type ComplaintAssignee, type StoredComplaint } from "@/lib/supabase/complaints";
import { AdminIcon } from "./AdminIcon";
import { Badge, Dialog, EmptyState, Feedback, Field, PageLoading, describedBy } from "./AdminUI";

type Message = { text: string; error: boolean } | null;

function assigneeName(staff: ComplaintAssignee[], id: string | null) {
  return id === null ? "Unassigned" : staff.find((member) => member.staffId === id)?.name ?? "Unavailable staff member";
}

function ComplaintDetails({ complaint, staff, onUpdated, onClose }: {
  complaint: StoredComplaint;
  staff: ComplaintAssignee[];
  onUpdated: (complaint: StoredComplaint) => void;
  onClose: () => void;
}) {
  const [staffId, setStaffId] = useState(complaint.assignedStaffId ?? "");
  const [assignmentError, setAssignmentError] = useState("");
  const [message, setMessage] = useState<Message>(null);
  const [saving, setSaving] = useState(false);
  const photoHref = complaintPhotoHref(complaint);

  async function updateStatus(value: string) {
    const status = feedbackStatusOrder.find((option) => option === value);
    if (!status || saving) return;
    setSaving(true);
    const { error } = await updateComplaint(complaint.complaintId, { status });
    setSaving(false);
    if (!error) onUpdated({ ...complaint, status });
    setMessage(error ? { text: "Unable to update the status. Please try again.", error: true } : { text: `Status changed to ${status}.`, error: false });
  }

  async function handleAssignment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (!staff.some((member) => member.staffId === staffId)) {
      setAssignmentError("Select an active staff member.");
      setMessage(null);
      return;
    }
    setAssignmentError("");
    setSaving(true);
    const { error } = await updateComplaint(complaint.complaintId, { staffId });
    setSaving(false);
    if (!error) onUpdated({ ...complaint, assignedStaffId: staffId });
    setMessage(error ? { text: "Unable to assign this complaint. Please try again.", error: true } : { text: `Assigned to ${assigneeName(staff, staffId)}.`, error: false });
  }

  return (
    <Dialog title={typedTitle(complaint) ?? `${complaint.kind} details`} description={complaint.referenceNumber} onClose={onClose} wide>
      <div className="admin-dialog-body">
        {message && <Feedback error={message.error}>{message.text}</Feedback>}
        <div className="admin-detail-grid">
          <div><span>Category</span><strong>{complaint.kind} · {complaint.category}</strong></div>
          <div><span>Location</span><strong>{complaint.locationAddress ?? "Not provided"}</strong></div>
          <div><span>Submitted</span><strong>{formatMalaysiaDateTime(complaint.submittedAt)}{complaint.submissionChannel === "telegram" ? " via Telegram" : ""}</strong></div>
          <div><span>Currently assigned</span><strong>{assigneeName(staff, complaint.assignedStaffId)}</strong></div>
        </div>
        <div className="admin-detail-description">
          <span>Description</span>
          <p>{complaint.description}</p>
          {photoHref && <a href={photoHref} target="_blank" rel="noreferrer" className="admin-table-link">View photo evidence</a>}
        </div>
        <div className="admin-detail-actions">
          <Field id="complaint-status" label="Status">
            <select id="complaint-status" disabled={saving} value={complaint.status} onChange={(event) => void updateStatus(event.target.value)}>
              {!feedbackStatusOrder.some((status) => status === complaint.status) && <option value={complaint.status} disabled>{complaint.status}</option>}
              {feedbackStatusOrder.map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
          </Field>
          <form onSubmit={handleAssignment} noValidate>
            <Field id="complaint-assignee" label="Assign to staff" error={assignmentError}>
              <select
                id="complaint-assignee"
                value={staff.some((member) => member.staffId === staffId) ? staffId : ""}
                disabled={saving}
                onChange={(event) => { setStaffId(event.target.value); setAssignmentError(""); }}
                aria-invalid={Boolean(assignmentError)}
                aria-describedby={describedBy("complaint-assignee", assignmentError)}
              >
                <option value="">Select a staff member</option>
                {staff.map((member) => <option key={member.staffId} value={member.staffId}>{member.name} ({member.staffRole})</option>)}
              </select>
            </Field>
            <button type="submit" disabled={saving} className="admin-button admin-button--secondary admin-assign-button">Confirm assignment</button>
          </form>
        </div>
        <div className="admin-dialog-actions"><button type="button" className="admin-button admin-button--secondary" onClick={onClose}>Close</button></div>
      </div>
    </Dialog>
  );
}

export function ComplaintsPage() {
  const [complaints, setComplaints] = useState<StoredComplaint[] | null>(null);
  const [staff, setStaff] = useState<ComplaintAssignee[]>([]);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("All");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void Promise.all([listComplaints(), listComplaintAssignees()]).then(([queue, assignees]) => {
      if (!active) return;
      if (queue.error || !queue.data) setLoadError("Unable to load complaints. Refresh to try again.");
      else {
        setComplaints(queue.data);
        if (assignees.error || !assignees.data) setLoadError("Unable to load staff members. Refresh to try assignment again.");
        else setStaff(assignees.data);
      }
    });
    return () => { active = false; };
  }, []);
  if (!complaints) return loadError ? <Feedback error>{loadError}</Feedback> : <PageLoading title="Complaints" />;

  const query = search.trim().toLocaleLowerCase();
  const filtered = complaints.filter((complaint) => {
    const matchesText = [complaint.referenceNumber, complaint.title, complaint.description, complaint.locationAddress]
      .some((value) => value?.toLocaleLowerCase().includes(query));
    return matchesText && (status === "All" || complaint.status === status);
  });
  const selected = complaints.find((complaint) => complaint.complaintId === selectedId);

  return (
    <>
      <div className="admin-page-heading">
        <div>
          <h1>Complaints</h1>
          <p>Review and respond to community feedback.</p>
        </div>
        {loadError && <Feedback error>{loadError}</Feedback>}
      </div>
      <section className="admin-content-section">
        <div className="admin-section-heading">
          <h2>All complaints <span className="admin-count">{complaints.length}</span></h2>
        </div>
        <div className="admin-table-tools">
          <div className="admin-search">
            <AdminIcon name="search" size={18} />
            <label className="admin-visually-hidden" htmlFor="complaint-search">Search complaints by ID, description or location</label>
            <input id="complaint-search" type="search" placeholder="Search by ID, description or location" value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
          <div className="admin-filter">
            <label htmlFor="complaint-filter">Status</label>
            <select id="complaint-filter" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="All">All statuses</option>
              {feedbackStatusOrder.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </div>
        </div>
        <p className="admin-results" aria-live="polite">Showing {filtered.length} of {complaints.length} complaints</p>
        {filtered.length === 0 ? (
          <EmptyState title={complaints.length ? "No matching complaints" : "No complaints yet"}>
            {complaints.length ? "Try a different search or status filter." : "There are no complaints to display."}
          </EmptyState>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th scope="col">Complaint</th><th scope="col">Location</th><th scope="col">Submitted</th><th scope="col">Status</th><th scope="col">Assigned staff</th><th scope="col"><span className="admin-visually-hidden">Actions</span></th></tr></thead>
              <tbody>
                {filtered.map((complaint) => (
                  <tr key={complaint.complaintId}>
                    <td data-label="Complaint"><strong>{complaint.title ?? complaint.referenceNumber}</strong><span className="admin-table-subtext">{complaint.category}</span></td>
                    <td data-label="Location">{complaint.locationAddress ?? "Not provided"}</td>
                    <td data-label="Submitted"><time dateTime={complaint.submittedAt}>{formatMalaysiaDateTime(complaint.submittedAt)}</time></td>
                    <td data-label="Status"><Badge>{complaint.status}</Badge></td>
                    <td data-label="Assigned staff">{assigneeName(staff, complaint.assignedStaffId)}</td>
                    <td data-label="Action"><button type="button" className="admin-table-link" aria-label={`View details for ${complaint.referenceNumber}`} onClick={() => setSelectedId(complaint.complaintId)}>View details</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {selected && <ComplaintDetails key={selected.complaintId} complaint={selected} staff={staff} onUpdated={(updated) => setComplaints((current) => current?.map((row) => row.complaintId === updated.complaintId ? updated : row) ?? null)} onClose={() => setSelectedId(null)} />}
    </>
  );
}
