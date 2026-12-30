"use client";

import { useState } from "react";
import { UpdateForm } from "@/components/construction/UpdateForm";
import { formatDate } from "@/lib/construction";
import { removeUpdate, saveUpdate, useConstructionUpdates } from "@/lib/constructionStore";
import { useStaffSession } from "@/lib/staffSession";
import type { ConstructionUpdate } from "@/types";
import { AdminIcon } from "./AdminIcon";
import { Badge, Dialog, EmptyState, Feedback, PageLoading } from "./AdminUI";

export function ConstructionPage() {
  const staff = useStaffSession();
  const { updates, zones, error, loading, reload } = useConstructionUpdates(Boolean(staff));
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const editingUpdate = updates.find((update) => update.updateId === editing);
  const removingUpdate = updates.find((update) => update.updateId === removing);

  async function handleSave(update: ConstructionUpdate, zoneId: string) {
    if (!staff || saving) return;
    setSaving(true);
    const result = await saveUpdate(update, zoneId, editingUpdate?.recordId);
    if (!result.ok) {
      setSaving(false);
      setMessage({ text: result.error, error: true });
      return result.errors;
    }
    await reload();
    setEditing(null);
    setMessage({ text: `Construction update saved.${result.notified ? " Residents have been notified." : ""}`, error: false });
    setSaving(false);
  }

  async function handleRemove(id: string) {
    if (saving) return;
    setSaving(true);
    if (await removeUpdate(id)) {
      await reload();
      setRemoving(null);
      setMessage({ text: "Construction update removed.", error: false });
    } else setMessage({ text: "Unable to remove the update. Please try again.", error: true });
    setSaving(false);
  }

  if (loading) return <PageLoading title="Construction updates" />;

  return (
    <>
      <div className="admin-page-heading">
        <div><h1>Construction updates</h1><p>Manage current and planned works.</p></div>
        <button type="button" className="admin-button admin-button--primary" disabled={saving || Boolean(error)} onClick={() => { setMessage(null); setEditing("new"); }}><AdminIcon name="plus" size={16} /><span>Create update</span></button>
      </div>
      {error && <Feedback error>{error}</Feedback>}
      {message && editing === null && removing === null && <Feedback error={message.error}>{message.text}</Feedback>}
      <div className="admin-section-intro"><h2>All updates <span className="admin-count">{updates.length}</span></h2></div>
      {!error && updates.length === 0 && <section className="admin-content-section"><EmptyState title="No construction updates">Create an update to add it to the list.</EmptyState></section>}
      <div className="admin-update-list">
        {updates.map((update) => (
          <article className="admin-update-row" key={update.updateId}>
            <div className="admin-update-main">
              <div className="admin-update-title-row"><h3>{update.title}</h3><Badge>{update.isPublished ? update.status : "Draft"}</Badge></div>
              <p className="admin-update-description">{update.description}</p>
              <div className="admin-update-meta">
                <span><AdminIcon name="pin" size={15} />{update.affectedRoads.join(", ")}</span>
                <span><AdminIcon name="calendar" size={15} />{formatDate(update.startDate)} to {formatDate(update.endDate)}</span>
              </div>
            </div>
            <div className="admin-update-actions">
              <button type="button" className="admin-button admin-button--secondary admin-button--small" aria-label={`Edit ${update.title}`} onClick={() => { setMessage(null); setEditing(update.updateId); }}><AdminIcon name="edit" size={15} /><span>Edit</span></button>
              <button type="button" className="admin-button admin-button--subtle-danger admin-button--small" aria-label={`Remove ${update.title}`} onClick={() => { setMessage(null); setRemoving(update.updateId); }}><AdminIcon name="trash" size={15} /><span>Remove</span></button>
            </div>
          </article>
        ))}
      </div>
      {(editing === "new" || editingUpdate) && (
        <Dialog title={editingUpdate ? "Edit construction update" : "Create construction update"} onClose={() => { if (!saving) setEditing(null); }} wide>
          <div className="admin-dialog-body">
            {message && <Feedback error={message.error}>{message.text}</Feedback>}
            <UpdateForm key={editing} initial={editingUpdate} zones={zones} saving={saving} onSave={handleSave} onCancel={() => { if (!saving) setEditing(null); }} />
          </div>
        </Dialog>
      )}
      {removingUpdate && (
        <Dialog title="Remove construction update?" onClose={() => { if (!saving) setRemoving(null); }}>
          <div className="admin-dialog-body">
            {message && <Feedback error={message.error}>{message.text}</Feedback>}
            <p>Remove <strong>{removingUpdate.title}</strong> from the list?</p>
            <div className="admin-dialog-actions">
              <button type="button" disabled={saving} className="admin-button admin-button--secondary" onClick={() => setRemoving(null)}>Cancel</button>
              <button type="button" disabled={saving} className="admin-button admin-button--danger" onClick={() => handleRemove(removingUpdate.recordId)}>Confirm removal</button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
