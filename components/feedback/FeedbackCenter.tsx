"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Swal from "sweetalert2";
import { PortalIcon } from "@/components/PortalIcons";
import { TelegramConnectCard } from "@/components/feedback/TelegramConnectCard";
import {
  feedbackCategories,
  feedbackStatusOrder,
  formatFeedbackDate,
  reportLocations,
  statusTone,
} from "@/lib/feedback";
import type { FeedbackCategory, FeedbackKind, FeedbackReport } from "@/types/feedback";
import type { FeedbackStatus } from "@/types/feedback";
import type { Point } from "geojson";
import { useUserSession } from "@/lib/session";
import { findComplaint, listComplaints, submitComplaint, type StoredComplaint } from "@/lib/supabase/complaints";
import {
  TELEGRAM_LINK_PREFERENCE_EVENT,
  readTelegramLinkEnabled,
} from "@/lib/notificationPreferences";

const FeedbackLocationMap = dynamic(() => import("./FeedbackLocationMap"), {
  ssr: false,
  loading: () => <div className="grid h-[244px] place-items-center rounded border border-[#d5dfe4] bg-[#f0f4f7] text-[12px] text-[#718083]">Loading map...</div>,
});

const fieldClass = "box-border h-[40px] w-full min-w-0 shrink-0 rounded border border-[#d5dfe4] bg-white px-3 text-[13px] text-[#181c1e] outline-none transition focus:border-[#087b84] focus:ring-2 focus:ring-[#087b84]/15";
const labelClass = "grid gap-1 text-[11px] font-bold uppercase tracking-[0.04em] text-[#526269]";
const cardClass = "rounded-md border border-[#e7ecef] bg-white shadow-[0_1px_2px_#dfe7eb]";
const invalidFieldClass = "border-[#c9222b] focus:border-[#c9222b] focus:ring-[#c9222b]/15";

type FeedbackSelectOption = { value: string; label: string };

function FeedbackSelect({
  value,
  options,
  placeholder,
  onChange,
  invalid = false,
  "aria-describedby": ariaDescribedby,
}: {
  value: string;
  options: FeedbackSelectOption[];
  placeholder: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  "aria-describedby"?: string;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listboxId = `feedback-select-${useId().replace(/:/g, "")}`;
  const selectedIndex = options.findIndex((option) => option.value === value);
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : null;

  useEffect(() => {
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    return () => document.removeEventListener("mousedown", closeOnOutsideClick);
  }, []);

  function chooseOption(option: FeedbackSelectOption) {
    onChange(option.value);
    setOpen(false);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      setOpen(true);
      setActiveIndex((current) => (current + direction + options.length) % options.length);
      return;
    }
    if ((event.key === "Enter" || event.key === " ") && open) {
      event.preventDefault();
      chooseOption(options[activeIndex]);
    }
  }

  return (
    <div ref={rootRef} className={`mc-select ${open ? "mc-select--open" : ""}`}>
      <button
        type="button"
        className={`${fieldClass} mc-select-trigger ${!selectedOption ? "mc-select--placeholder" : ""} ${invalid ? invalidFieldClass : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-describedby={ariaDescribedby}
        onClick={() => {
          setOpen((current) => !current);
          setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
        }}
        onKeyDown={handleKeyDown}
      >
        <span className="truncate">{selectedOption?.label ?? placeholder}</span>
        <span className={`mc-select-chevron ${open ? "mc-select-chevron--open" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <div id={listboxId} className="mc-select-menu" role="listbox" aria-label={placeholder}>
          {options.map((option, index) => (
            <button
              type="button"
              role="option"
              aria-selected={option.value === value}
              key={option.value}
              className={`mc-select-option ${index === activeIndex ? "mc-select-option--active" : ""} ${option.value === value ? "mc-select-option--selected" : ""}`}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => chooseOption(option)}
            >
              <span>{option.label}</span>
              {option.value === value && <PortalIcon name="check" size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: FeedbackReport["status"] }) {
  const tone = statusTone(status);
  const styles = {
    teal: "bg-[#e6f4f3] text-[#087b84]",
    amber: "bg-[#fff4d8] text-[#8a6100]",
    blue: "bg-[#e7f2ff] text-[#245f91]",
    green: "bg-[#e5f5e9] text-[#24733b]",
  };
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-bold ${styles[tone]}`}>{status}</span>;
}

function StatusTimeline({ status }: { status: FeedbackReport["status"] }) {
  const currentIndex = feedbackStatusOrder.indexOf(status);
  return (
    <ol className="grid gap-2 sm:grid-cols-4 sm:gap-0" aria-label={`Report status: ${status}`}>
      {feedbackStatusOrder.map((step, index) => (
        <li key={step} className="flex items-center gap-2 text-[10px] text-[#69777b] sm:relative sm:block sm:pr-2">
          <span className={`grid size-6 shrink-0 place-items-center rounded-full text-[10px] font-bold ${index <= currentIndex ? "bg-[#087b84] text-white" : "bg-[#e6edf0] text-[#7b898d]"}`}>
            {index < currentIndex ? <PortalIcon name="check" size={13} /> : index + 1}
          </span>
          <span className="sm:mt-1 sm:block">{step}</span>
          {index < feedbackStatusOrder.length - 1 && <span className={`hidden h-px sm:absolute sm:left-6 sm:right-2 sm:top-3 sm:block ${index < currentIndex ? "bg-[#087b84]" : "bg-[#dbe5e8]"}`} />}
        </li>
      ))}
    </ol>
  );
}

function ReportCard({ report }: { report: StoredComplaint }) {
  const status = feedbackStatusOrder.find((step) => step === report.status);
  return (
    <article className={`${cardClass} p-4`}>
      <div className="flex flex-col gap-3 min-[420px]:flex-row min-[420px]:items-start min-[420px]:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#718083]">
            <span className="font-bold uppercase tracking-[0.05em] text-[#087b84]">{report.kind}</span>
            <span>•</span>
            <span>{report.referenceNumber}</span>
          </div>
          <h3 className="mt-1 text-[14px] font-bold leading-5">{report.title ?? report.category}</h3>
        </div>
        <span className="self-start">{status ? <StatusBadge status={status} /> : report.status}</span>
      </div>
      <p className="mt-2 text-[11px] leading-[18px] text-[#5d686c]">{report.description}</p>
      <div className="mt-3 grid gap-1 text-[10px] text-[#718083] min-[520px]:flex min-[520px]:flex-wrap min-[520px]:gap-x-4">
        <span><b className="text-[#394b50]">Location:</b> {report.locationAddress ?? "Not provided"}</span>
        <span><b className="text-[#394b50]">Submitted:</b> {formatFeedbackDate(report.submittedAt)}</span>
      </div>
      {status && <div className="mt-4 border-t border-[#edf1f3] pt-3"><StatusTimeline status={status} /></div>}
    </article>
  );
}

export function FeedbackCenter() {
  const { user } = useUserSession();
  return user ? <AccountFeedback key={user.id} ownerId={user.id} canSubmit={user.role === "public"} /> : null;
}

function AccountFeedback({ ownerId, canSubmit }: { ownerId: string; canSubmit: boolean }) {
  const [reports, setReports] = useState<StoredComplaint[]>([]);
  const [historyState, setHistoryState] = useState<"loading" | "ready" | "error">("loading");
  const [submitting, setSubmitting] = useState(false);
  const [tracking, setTracking] = useState(false);
  const [kind, setKind] = useState<FeedbackKind>("Complaint");
  const [category, setCategory] = useState<FeedbackCategory>("Construction impact");
  const [location, setLocation] = useState("");
  const [locationCoordinates, setLocationCoordinates] = useState<Point | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [reference, setReference] = useState("");
  const [searchedReport, setSearchedReport] = useState<StoredComplaint | null>(null);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [historyFilter, setHistoryFilter] = useState<FeedbackStatus | "All">("All");
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [telegramLinkEnabled, setTelegramLinkEnabled] = useState(true);

  useEffect(() => {
    let active = true;
    void listComplaints(ownerId).then(({ data, error }) => {
      if (!active) return;
      if (error || !data) setHistoryState("error");
      else {
        setReports(data);
        setHistoryState("ready");
      }
    });
    return () => { active = false; };
  }, [ownerId]);

  useEffect(() => {
    const syncTelegramLinkPreference = () => {
      setTelegramLinkEnabled(readTelegramLinkEnabled());
    };

    syncTelegramLinkPreference();
    window.addEventListener("storage", syncTelegramLinkPreference);
    window.addEventListener(TELEGRAM_LINK_PREFERENCE_EVENT, syncTelegramLinkPreference);
    return () => {
      window.removeEventListener("storage", syncTelegramLinkPreference);
      window.removeEventListener(TELEGRAM_LINK_PREFERENCE_EVENT, syncTelegramLinkPreference);
    };
  }, []);

  const allReports = useMemo(
    () => historyFilter === "All" ? reports : reports.filter((report) => report.status === historyFilter),
    [historyFilter, reports],
  );
  const visibleReports = showAllHistory ? allReports : allReports.slice(0, 2);

  async function submitReport(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit || submitting) return;
    const nextFieldErrors: Record<string, string> = {};
    if (!location) nextFieldErrors.location = "Please select where the issue happened.";
    if (!title.trim()) nextFieldErrors.title = "Please enter a short title.";
    if (!description.trim()) nextFieldErrors.description = "Please describe what happened.";
    if (!locationCoordinates) nextFieldErrors.location = "Please select a location so it can be shown on the map.";
    setFieldErrors(nextFieldErrors);
    if (Object.keys(nextFieldErrors).length > 0) {
      setError("Please fix the highlighted fields before submitting.");
      void Swal.fire({
        icon: "error",
        title: "Missing information",
        text: Object.values(nextFieldErrors)[0],
        confirmButtonColor: "#087b84",
        confirmButtonText: "Okay",
      });
      return;
    }
    const selectedCoordinates = locationCoordinates;
    if (!selectedCoordinates) return;
    setSubmitting(true);
    const { data: report, error: saveError } = await submitComplaint({
      kind,
      category,
      locationAddress: location,
      locationCoordinates: selectedCoordinates,
      title: title.trim(),
      description: description.trim(),
    });
    setSubmitting(false);
    if (saveError || !report) {
      setError("Unable to submit your report. Please try again.");
      return;
    }
    setReports((current) => [report, ...current]);
    setError("");
    setFieldErrors({});
    setTitle("");
    setDescription("");
    setLocation("");
    setLocationCoordinates(null);
    void Swal.fire({
      icon: "success",
      title: "Report submitted successfully",
      text: `Reference number: ${report.referenceNumber}`,
      confirmButtonColor: "#087b84",
      confirmButtonText: "Continue",
    });
  }

  async function searchReference(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedReference = reference.trim();
    if (!trimmedReference) {
      setSearchedReport(null);
      setError("Please enter a report reference number.");
      void Swal.fire({
        icon: "error",
        title: "Reference number required",
        text: "Enter a reference number to track your report.",
        confirmButtonColor: "#087b84",
        confirmButtonText: "Okay",
      });
      return;
    }
    if (!/^[a-z0-9-]+$/i.test(trimmedReference)) {
      setSearchedReport(null);
      setError("Enter a valid reference number.");
      return;
    }
    setTracking(true);
    const { data: match, error: searchError } = await findComplaint(ownerId, trimmedReference);
    setTracking(false);
    setSearchedReport(match ?? null);
    if (searchError) {
      setError("Unable to track your report. Please try again.");
      return;
    }
    if (!match) {
      setError("No report was found for that reference number.");
      void Swal.fire({
        icon: "error",
        title: "Report not found",
        text: "Check the reference number and try again.",
        confirmButtonColor: "#087b84",
        confirmButtonText: "Okay",
      });
    } else {
      setError("");
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1130px] px-3 py-5 text-[#181c1e] sm:px-5 sm:py-7">
      <div className="mb-5 sm:mb-6">
        <div className="text-[10px] font-extrabold uppercase tracking-[0.06em] text-[#087b84]">Community feedback module</div>
        <h1 className="mt-1 text-[clamp(25px,4vw,31px)] leading-tight tracking-[-0.04em]">Report an issue or share feedback</h1>
        <p className="mt-2 max-w-2xl text-[14px] leading-[21px] text-[#5d686c] sm:text-[15px] sm:leading-[22px]">
          Help the Mutiara Line team understand what is happening in your area. A reference number is generated after every successful submission.
        </p>
      </div>

      {error && <div className={`${cardClass} mb-4 border-[#f1c3c5] bg-[#fff1f1] p-3 text-[12px] font-semibold text-[#a81920] sm:mb-5`} role="alert">{error}</div>}

      {telegramLinkEnabled && (
        <div className="mb-5">
          <TelegramConnectCard />
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.65fr)] xl:gap-5">
        <section className={`${cardClass} p-4 sm:p-5`}>
          <div className="flex items-start gap-3 border-b border-[#edf1f3] pb-4">
            <span className="grid size-9 shrink-0 place-items-center rounded bg-[#e8f3f4]"><PortalIcon name="problem" size={20} /></span>
            <div><h2 className="text-[17px] font-bold">Submit complaint / feedback</h2><p className="mt-1 text-[12px] leading-[18px] text-[#68767a]">Tell us what happened and where it happened.</p></div>
          </div>
          {!canSubmit && <p className="mt-4 text-sm">Sign in with a resident account to submit a report.</p>}
          {canSubmit && <form onSubmit={submitReport} className="mt-5 grid gap-4" noValidate>
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-[11px] font-bold uppercase tracking-[0.04em] text-[#526269]">Report type</legend>
              <div className="grid grid-cols-2 gap-2">
                {(["Complaint", "Feedback"] as FeedbackKind[]).map((value) => <label key={value} className={`flex min-h-[40px] cursor-pointer items-center justify-center gap-2 rounded border px-3 py-2 text-[12px] ${kind === value ? "border-[#087b84] bg-[#e8f3f4] font-bold text-[#087b84]" : "border-[#d5dfe4] text-[#526269]"}`}><input type="radio" className="accent-[#087b84]" name="kind" value={value} checked={kind === value} onChange={() => setKind(value)} />{value}</label>)}
              </div>
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={labelClass}><span>Category</span><FeedbackSelect value={category} options={feedbackCategories.map((value) => ({ value, label: value }))} placeholder="Select a category" onChange={(value) => setCategory(value as FeedbackCategory)} /><span className="h-[16px] text-[11px]">&nbsp;</span></label>
              <label className={labelClass}><span>Report location <span className="text-[#c9222b]">*</span></span><FeedbackSelect value={location} options={reportLocations.map((item) => ({ value: item.label, label: item.label }))} placeholder="Select an area" invalid={Boolean(fieldErrors.location)} aria-describedby="location-error" onChange={(value) => { const selected = reportLocations.find((item) => item.label === value); setLocation(selected?.label ?? ""); setLocationCoordinates(selected?.coordinates ?? null); setFieldErrors((current) => ({ ...current, location: "" })); }} /><span id="location-error" className={`h-[16px] text-[11px] font-semibold normal-case tracking-normal ${fieldErrors.location ? "text-[#c9222b]" : "invisible"}`} role="alert">{fieldErrors.location || "\u00a0"}</span></label>
            </div>
            <div className="grid gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#526269]">Location preview</span>
              </div>
              <FeedbackLocationMap point={locationCoordinates} />
            </div>
            <label className={labelClass}><span>Short title <span className="text-[#c9222b]">*</span></span><input className={`${fieldClass} ${fieldErrors.title ? invalidFieldClass : ""}`} value={title} onChange={(event) => { setTitle(event.target.value); setFieldErrors((current) => ({ ...current, title: "" })); }} placeholder="e.g. Blocked pedestrian walkway" aria-invalid={Boolean(fieldErrors.title)} aria-describedby="title-error" maxLength={160} required /><span id="title-error" className={`h-[16px] text-[11px] font-semibold normal-case tracking-normal ${fieldErrors.title ? "text-[#c9222b]" : "invisible"}`} role="alert">{fieldErrors.title || "\u00a0"}</span></label>
            <label className={labelClass}><span>Description <span className="text-[#c9222b]">*</span></span><textarea className={`box-border h-[120px] w-full min-w-0 shrink-0 resize-y rounded border border-[#d5dfe4] bg-white px-3 py-2 text-[13px] font-normal text-[#181c1e] outline-none transition focus:border-[#087b84] focus:ring-2 focus:ring-[#087b84]/15 ${fieldErrors.description ? invalidFieldClass : ""}`} value={description} onChange={(event) => { setDescription(event.target.value); setFieldErrors((current) => ({ ...current, description: "" })); }} placeholder="Include useful details such as timing, nearby landmarks, or what happened." aria-invalid={Boolean(fieldErrors.description)} aria-describedby="description-error" required /><span id="description-error" className={`h-[16px] text-[11px] font-semibold normal-case tracking-normal ${fieldErrors.description ? "text-[#c9222b]" : "invisible"}`} role="alert">{fieldErrors.description || "\u00a0"}</span></label>
            <button type="submit" disabled={submitting || historyState === "loading"} className="min-h-[40px] rounded bg-[#087b84] px-4 text-[13px] font-bold text-white transition hover:bg-[#066a72] disabled:opacity-60">{submitting ? "Submitting..." : `Submit ${kind.toLowerCase()}`}</button>
          </form>}
        </section>

        <aside className="grid content-start gap-5">
          <section className={`${cardClass} p-4`}>
            <h2 className="text-[16px] font-bold">Track complaint status</h2>
            <p className="mt-1 text-[12px] leading-[18px] text-[#68767a]">Enter the reference number from your confirmation.</p>
            <form onSubmit={searchReference} className="mt-4 grid gap-2 min-[420px]:flex">
              <input className="h-[38px] min-w-0 flex-1 rounded border border-[#d5dfe4] px-3 text-[12px] uppercase" value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Reference number" aria-label="Report reference number" />
              <button disabled={tracking} className="min-h-[38px] rounded bg-[#e8edf1] px-4 text-[11px] font-bold text-[#25363d] hover:bg-[#d9e2e7] disabled:opacity-60">{tracking ? "Checking..." : "Track"}</button>
            </form>
            {searchedReport && <div className="mt-4 border-t border-[#edf1f3] pt-3"><ReportCard report={searchedReport} /></div>}
          </section>
          <section className={`${cardClass} border-[#cce4e5] bg-[#f0f9f9] p-4 text-[12px] leading-[18px] text-[#426267]`}>
            <h2 className="font-bold text-[#087b84]">What happens next?</h2>
            <ol className="mt-2 grid gap-2"><li><b>1.</b> Your report receives a reference number.</li><li><b>2.</b> The responsible team reviews the details.</li><li><b>3.</b> Status updates appear in your report history.</li></ol>
          </section>
        </aside>
      </div>

      <section className="mt-7">
        <div className="mb-3 flex flex-col gap-2 min-[420px]:flex-row min-[420px]:items-end min-[420px]:justify-between">
          <div><div className="text-[10px] font-extrabold uppercase tracking-[0.06em] text-[#087b84]">Your submissions</div><h2 className="mt-1 text-[clamp(19px,3vw,21px)] font-bold tracking-[-0.03em]">Complaint and feedback history</h2></div>
          <span className="text-[11px] text-[#718083]">{allReports.length} report{allReports.length === 1 ? "" : "s"}</span>
        </div>
        <div className="mb-3 flex gap-1 overflow-x-auto rounded bg-[#f0f4f7] p-1" role="tablist" aria-label="Filter report history">
          {(["All", "Submitted", "Under review", "In progress", "Resolved"] as const).map((filter) => (
            <button key={filter} type="button" role="tab" aria-selected={historyFilter === filter} onClick={() => { setHistoryFilter(filter); setShowAllHistory(false); }} className={`shrink-0 rounded px-2.5 py-1.5 text-[10px] font-semibold ${historyFilter === filter ? "bg-white text-[#087b84] shadow-[0_1px_3px_#d5dfe4]" : "text-[#5d686c] hover:text-[#087b84]"}`}>
              {filter}
            </button>
          ))}
        </div>
        {historyState === "loading" && <p role="status">Loading your reports...</p>}
        {historyState === "error" && <p role="alert">Unable to load your report history. Refresh to try again.</p>}
        {visibleReports.length > 0 ? (
          <div className="grid gap-3 md:grid-cols-2">{visibleReports.map((report) => <ReportCard key={report.referenceNumber} report={report} />)}</div>
        ) : historyState === "ready" && (
          <div className={`${cardClass} p-6 text-center text-[12px] text-[#718083]`}>No reports in this status.</div>
        )}
        {allReports.length > 2 && (
          <button type="button" onClick={() => setShowAllHistory((current) => !current)} className="mt-3 w-full rounded border border-[#d5dfe4] bg-white px-3 py-2 text-[11px] font-bold text-[#087b84] hover:border-[#087b84]">
            {showAllHistory ? "Show fewer reports" : `View all ${allReports.length} reports`}
          </button>
        )}
      </section>
    </div>
  );
}
