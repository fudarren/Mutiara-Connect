import { feedbackStatusOrder, formatFeedbackDate } from "@/lib/feedback";
import { complaintTypes, typedTitle } from "@/lib/reporting";
import { complaintPhotoHref, type StoredComplaint } from "@/lib/supabase/complaints";

/** Progress drawn as a short train line: each status is a station. */
function StatusLine({ status }: { status: string }) {
  const current = feedbackStatusOrder.findIndex((step) => step === status);
  if (current < 0) return null;
  return (
    <ol className="grid grid-cols-4" aria-label="Progress">
      {feedbackStatusOrder.map((step, index) => (
        <li key={step} aria-current={index === current ? "step" : undefined} className={`relative pt-6 text-[13px] leading-4 ${index === current ? "font-semibold text-[#1b2b33]" : "text-[#5b6b72]"}`}>
          {index < feedbackStatusOrder.length - 1 && <span aria-hidden="true" className={`absolute left-2 right-0 top-[7px] h-[3px] ${index < current ? "bg-[#087b84]" : "bg-[#d5dfe3]"}`} />}
          <span aria-hidden="true" className={`absolute left-0 top-0 size-[17px] rounded-full border-[3px] ${index < current ? "border-[#087b84] bg-[#087b84]" : index === current ? "border-[#087b84] bg-white" : "border-[#d5dfe3] bg-white"}`} />
          <span className="block pr-2">{step}</span>
        </li>
      ))}
    </ol>
  );
}

export function ReportItem({ report, open = false }: { report: StoredComplaint; open?: boolean }) {
  const photoHref = complaintPhotoHref(report);
  const type = complaintTypes.find(({ value }) => value === report.category)?.label;
  const title = typedTitle(report);
  const details = [
    ["Location", report.locationAddress ?? "Not provided"],
    ["Reference", report.referenceNumber],
  ];
  return (
    <details open={open} className="group">
      <summary className="flex cursor-pointer list-none items-start justify-between gap-4 px-5 py-4 transition-colors hover:bg-[#f7fafa] [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="line-clamp-1 whitespace-pre-wrap break-words text-[15px] font-medium leading-6 text-[#1b2b33] group-open:line-clamp-none">{title ?? report.description}</span>
          <span className="mt-1 block text-[14px] leading-5 text-[#5b6b72]">{type ?? report.kind}, {formatFeedbackDate(report.submittedAt)}</span>
        </span>
        <span className="flex shrink-0 items-center gap-3 text-[14px] leading-5 text-[#1b2b33]">
          {report.status}
          <span aria-hidden="true" className="size-2 -translate-y-0.5 rotate-45 border-b-2 border-r-2 border-[#5b6b72] transition-transform group-open:translate-y-0.5 group-open:-rotate-135" />
        </span>
      </summary>
      <div className="grid gap-4 px-5 pb-5 pt-1">
        <StatusLine status={report.status} />
        {title && <p className="whitespace-pre-wrap break-words text-[15px] leading-6 text-[#1b2b33]">{report.description}</p>}
        <dl className="grid gap-1 text-[14px] leading-5">
          {details.map(([label, value]) => (
            <div key={label} className="flex gap-3">
              <dt className="w-20 shrink-0 text-[#5b6b72]">{label}</dt>
              <dd className="min-w-0 break-words text-[#1b2b33] [overflow-wrap:anywhere]">{value}</dd>
            </div>
          ))}
        </dl>
        {photoHref && <a href={photoHref} target="_blank" rel="noreferrer" className="justify-self-start text-[14px] font-medium text-[#087b84] underline underline-offset-4">View photo</a>}
      </div>
    </details>
  );
}
