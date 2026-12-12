"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatMalaysiaDateTime, malaysiaCalendarDate } from "@/lib/admin/dates";
import { useConstructionUpdates } from "@/lib/constructionStore";
import { useStaffSession } from "@/lib/staffSession";
import { readComplaintOverview } from "@/lib/supabase/complaints";
import { AdminIcon } from "./AdminIcon";
import { Badge, EmptyState, Feedback } from "./AdminUI";

export function DashboardPage() {
  const staff = useStaffSession();
  const construction = useConstructionUpdates(Boolean(staff));
  const [overview, setOverview] = useState<Awaited<ReturnType<typeof readComplaintOverview>> | undefined>(undefined);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    void readComplaintOverview().then((result) => {
      if (active) {
        setNow(Date.now());
        setOverview(result);
      }
    });
    return () => { active = false; };
  }, []);

  const today = now === null ? "" : malaysiaCalendarDate(new Date(now));
  const updates = construction.updates;
  const activeUpdates = updates.filter((update) => update.isPublished && update.status !== "Completed" && update.startDate <= today && today <= update.endDate);
  const recentComplaints = overview?.recent ?? [];
  const recentUpdates = updates.slice(0, 4);

  const stats = [
    { label: "Active works", value: construction.error || construction.loading || !today ? undefined : activeUpdates.length, href: "/admin/updates" },
    { label: "Pending complaints", value: overview?.pending, href: "/admin/complaints" },
    { label: "Resolved complaints", value: overview?.resolved, href: "/admin/complaints" },
    { label: "Total complaints", value: overview?.total, href: "/admin/complaints" },
  ];

  return (
    <>
      <div className="admin-page-heading">
        <h1>Overview</h1>
        {now !== null && <div className="admin-heading-date"><AdminIcon name="calendar" size={17} /> {formatMalaysiaDateTime(new Date(now).toISOString())}</div>}
      </div>

      <section className="admin-stat-cards" aria-label="Summary">
        {stats.map((stat) => (
          <Link className="admin-stat-card" href={stat.href} key={stat.label}>
            <strong>{stat.value ?? "-"}</strong>
            <span>{stat.label}</span>
          </Link>
        ))}
      </section>

      <div className="admin-quick-buttons">
        <Link className="admin-button admin-button--primary" href="/admin/complaints"><AdminIcon name="complaints" size={17} /><span>Review complaints</span></Link>
        <Link className="admin-button admin-button--secondary" href="/admin/updates"><AdminIcon name="construction" size={17} /><span>Manage updates</span></Link>
        <Link className="admin-button admin-button--secondary" href="/admin/announcements"><AdminIcon name="announcements" size={17} /><span>New announcement</span></Link>
      </div>

      <div className="admin-overview-grid">
        <section className="admin-panel">
          <div className="admin-panel-heading">
            <h2>Latest complaints</h2>
            <Link className="admin-text-link" href="/admin/complaints">View all</Link>
          </div>
          {overview === undefined ? (
            <p role="status">Loading complaints...</p>
          ) : overview === null ? (
            <Feedback error>Unable to load complaints. Refresh to try again.</Feedback>
          ) : recentComplaints.length === 0 ? (
            <EmptyState title="No complaints yet">New complaints will appear here.</EmptyState>
          ) : (
            <ul className="admin-recent-list">
              {recentComplaints.map((complaint) => (
                <li className="admin-recent-row" key={complaint.complaintId}>
                  <div className="admin-recent-copy">
                    <strong>{complaint.category}</strong>
                    <p>{complaint.locationAddress ?? "Location not provided"}</p>
                  </div>
                  <Badge>{complaint.status}</Badge>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="admin-panel">
          <div className="admin-panel-heading">
            <h2>Construction updates</h2>
            <Link className="admin-text-link" href="/admin/updates">View all</Link>
          </div>
          {construction.loading ? (
            <p role="status">Loading construction updates...</p>
          ) : construction.error ? (
            <Feedback error>{construction.error}</Feedback>
          ) : recentUpdates.length === 0 ? (
            <EmptyState title="No construction updates">New updates will appear here.</EmptyState>
          ) : (
            <ul className="admin-recent-list">
              {recentUpdates.map((update) => (
                <li className="admin-recent-row" key={update.updateId}>
                  <div className="admin-recent-copy">
                    <strong>{update.title}</strong>
                    <p>{update.affectedRoads.join(", ")}</p>
                  </div>
                  <Badge>{update.isPublished ? update.status : "Draft"}</Badge>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
