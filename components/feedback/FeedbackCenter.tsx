"use client";

import { useEffect, useState } from "react";
import { ReportForm } from "@/components/feedback/ReportForm";
import { ReportItem } from "@/components/feedback/ReportItem";
import { LineHero } from "@/components/line/LineHero";
import { TelegramConnectCard } from "@/components/feedback/TelegramConnectCard";
import { feedbackStatusOrder } from "@/lib/feedback";
import { readNotificationPreferences } from "@/lib/notificationPreferences";
import { useNotifications } from "@/lib/notificationStore";
import { useUserSession } from "@/lib/session";
import { findComplaint, listComplaints, type StoredComplaint } from "@/lib/supabase/complaints";

const card = "overflow-hidden rounded-xl border border-[#dde5e8] bg-white";
const shortList = 5;

export function FeedbackCenter() {
  const { user } = useUserSession();
  return user ? <AccountFeedback key={user.id} ownerId={user.id} canSubmit={user.role === "public"} /> : null;
}

function TrackReport({ ownerId }: { ownerId: string }) {
  const [reference, setReference] = useState("");
  const [report, setReport] = useState<StoredComplaint | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function search(event: React.FormEvent) {
    event.preventDefault();
    const value = reference.trim();
    setReport(null);
    if (!/^[a-z0-9-]+$/i.test(value)) return setMessage("Enter the reference number, for example CMP-1fe1cf3f.");
    setMessage("");
    setBusy(true);
    const { data, error } = await findComplaint(ownerId, value);
    setBusy(false);
    setReport(data ?? null);
    if (error) setMessage("We could not check that report. Please try again.");
    else if (!data) setMessage("You have no report with that number. Check that you copied all of it.");
  }

  return (
    <section className={card}>
      <form onSubmit={search} noValidate className="grid gap-3 p-5">
        <label htmlFor="track-reference" className="text-[16px] font-semibold">Track a report</label>
        <div className="flex gap-2">
          <input id="track-reference" value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Reference number" autoComplete="off" aria-invalid={Boolean(message)} aria-describedby="track-message" className="h-11 w-full min-w-0 rounded-lg border border-[#cfd9dd] px-3 text-[16px] sm:text-[15px]" />
          <button disabled={busy} className="h-11 shrink-0 rounded-lg border border-[#cfd9dd] px-4 text-[15px] font-medium transition-colors hover:border-[#087b84] hover:text-[#087b84] disabled:opacity-60">Track</button>
        </div>
        <p id="track-message" role="status" className="text-[14px] leading-5 text-[#b3202a] empty:hidden">{message}</p>
      </form>
      {report && <div className="border-t border-[#e6ecee]"><ReportItem key={report.complaintId} report={report} open /></div>}
    </section>
  );
}

function AccountFeedback({ ownerId, canSubmit }: { ownerId: string; canSubmit: boolean }) {
  const { notifications } = useNotifications();
  const latestReportAlert = notifications.find((item) => item.href.startsWith("/feedback"))?.id;
  const [reports, setReports] = useState<StoredComplaint[]>([]);
  const [historyState, setHistoryState] = useState<"loading" | "ready" | "error">("loading");
  const [station, setStation] = useState<string | null>(null);
  const [filter, setFilter] = useState("All");
  const [showAll, setShowAll] = useState(false);
  const [telegramLink, setTelegramLink] = useState<"loading" | "enabled" | "disabled" | "error">("loading");

  useEffect(() => {
    let active = true;
    void listComplaints(ownerId).then(({ data, error }) => {
      if (!active) return;
      if (error || !data) return setHistoryState("error");
      // Keep a report that was submitted while the list was loading.
      setReports((current) => [...current.filter((item) => !data.some(({ complaintId }) => complaintId === item.complaintId)), ...data]);
      setHistoryState("ready");
    });
    return () => { active = false; };
  }, [ownerId, latestReportAlert]);

  useEffect(() => {
    if (!canSubmit) return;
    let latest = 0;
    async function refreshPreference() {
      const request = ++latest;
      const { data, error } = await readNotificationPreferences(ownerId);
      if (request !== latest) return;
      if (error || !data) return setTelegramLink("error");
      setTelegramLink(data.telegramEnabled ? "enabled" : "disabled");
    }
    void refreshPreference();
    window.addEventListener("focus", refreshPreference);
    return () => {
      latest++;
      window.removeEventListener("focus", refreshPreference);
    };
  }, [canSubmit, ownerId]);

  const matching = filter === "All" ? reports : reports.filter((report) => report.status === filter);
  const visible = showAll ? matching : matching.slice(0, shortList);

  return (
    <>
      <LineHero compact station={station}>
      <h1 className="max-w-[20ch] text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] sm:text-[36px]">Report an issue or share feedback</h1>
      <p className="mt-3 max-w-[38ch] text-[15px] leading-6 text-[#2c3d45]">Tell the project team about problems caused by the LRT Mutiara Line works. Each report gets a reference number, so you can follow what happens to it.</p>
      </LineHero>
      <div className="mx-auto w-full max-w-[max(1440px,min(74vw,1900px))] px-4 py-6 text-[#1b2b33] sm:px-6 sm:py-8">
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px] 2xl:grid-cols-[minmax(0,1fr)_420px]">
        <section className={card} aria-label="New report">
          {canSubmit
            ? <ReportForm userId={ownerId} onStation={setStation} onSubmitted={(report) => {
              setReports((current) => [report, ...current]);
              window.dispatchEvent(new Event("report-submitted"));
            }} />
            : <p className="p-5 text-[15px] leading-6">Sign in with a resident account to send a report.</p>}
        </section>
        <aside className="grid gap-5" aria-label="Other ways to report and track">
          {canSubmit && telegramLink === "enabled" && <TelegramConnectCard userId={ownerId} />}
          {canSubmit && telegramLink === "error" && (
            <p role="alert" className={`${card} p-5 text-sm text-[#b3202a]`}>Unable to load your Telegram preference. Refresh to try again.</p>
          )}
          <TrackReport ownerId={ownerId} />
        </aside>
      </div>

      <section className="mt-10" aria-labelledby="your-reports">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 id="your-reports" className="text-[20px] font-semibold">Your reports</h2>
          {reports.length > 0 && (
            <label className="flex items-center gap-3 text-[14px] text-[#5b6b72]">
              Status
              <select value={filter} onChange={(event) => { setFilter(event.target.value); setShowAll(false); }} className="h-10 rounded-lg border border-[#cfd9dd] bg-white px-3 text-[16px] text-[#1b2b33] sm:text-[15px]">
                {["All", ...feedbackStatusOrder].map((status) => <option key={status}>{status}</option>)}
              </select>
            </label>
          )}
        </div>
        {historyState === "loading" && <p role="status" className="text-[15px] text-[#5b6b72]">Loading your reports</p>}
        {historyState === "error" && <p role="alert" className="text-[15px] text-[#b3202a]">We could not load your reports. Refresh the page to try again.</p>}
        {visible.length > 0 && (
          <div className={`${card} divide-y divide-[#e6ecee]`}>
            {visible.map((report, index) => <ReportItem key={report.complaintId} report={report} open={index === 0} />)}
          </div>
        )}
        {historyState === "ready" && visible.length === 0 && (
          <p className={`${card} p-5 text-[15px] text-[#5b6b72]`}>{filter === "All" ? "You have not sent any reports yet. They will appear here, including reports sent through Telegram." : `No reports are marked ${filter}.`}</p>
        )}
        {matching.length > shortList && (
          <button type="button" onClick={() => setShowAll((current) => !current)} className="mt-3 h-11 text-[15px] font-medium text-[#087b84] underline underline-offset-4">
            {showAll ? "Show fewer" : `Show all ${matching.length} reports`}
          </button>
        )}
      </section>
      </div>
    </>
  );
}
