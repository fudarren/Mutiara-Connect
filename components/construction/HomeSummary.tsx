"use client";

import Link from "next/link";
import { useMemo } from "react";
import { ClosureBadge, WorkTypeBadge } from "@/components/construction/Badges";
import { CONSTRUCTION_REVIEW_LABEL, closureStatus, formatMYT } from "@/lib/construction";
import type { useConstructionUpdates } from "@/lib/constructionStore";

export function HomeSummary({ updates: all, loading, error }: Pick<ReturnType<typeof useConstructionUpdates>, "updates" | "loading" | "error">) {
  const published = useMemo(() => all.filter((u) => u.isPublished), [all]);

  const stats = useMemo(
    () => [
      { label: "Published traffic restrictions", value: published.filter((u) => ["Closed", "Partially open", "Diversion"].includes(closureStatus(u))).length, tone: "text-[#a81920]" },
      { label: "Works under construction", value: published.filter((u) => u.status === "Under construction").length, tone: "text-[#7a5600]" },
      { label: "Closures scheduled", value: published.filter((u) => closureStatus(u) === "Scheduled").length, tone: "text-[#24558f]" },
      { label: "Urgent notices", value: published.filter((u) => u.isUrgent && u.status !== "Completed").length, tone: "text-[#a81920]" },
    ],
    [published],
  );

  const latest = useMemo(
    () => [...published].sort((a, b) => b.lastUpdated.localeCompare(a.lastUpdated)).slice(0, 4),
    [published],
  );

  if (loading || error) return <p className="py-4 text-sm" role={error ? "alert" : "status"}>{error || "Loading construction summary..."}</p>;

  return (
    <>
      <section aria-label="Construction summary">
        <dl className="grid grid-cols-2 gap-y-5 border-b border-[#dde5e8] py-6 lg:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="flex flex-col-reverse justify-end border-l-[3px] border-[#dde5e8] pl-4 pr-3">
              <dt className="mt-1 text-[14px] leading-5 text-[#5b6b72]">{s.label}</dt>
              <dd className={`text-[32px] font-semibold leading-9 tabular-nums ${s.value ? s.tone : "text-[#5b6b72]"}`}>{s.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="latest-updates" className="mt-8">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="latest-updates" className="text-[20px] font-semibold">Latest construction updates</h2>
          <Link href="/projects" className="text-[14px] font-medium text-[#087b84] underline underline-offset-4">View all on map</Link>
        </div>
        <ul className="mt-3 divide-y divide-[#e6ecee] overflow-hidden rounded-xl border border-[#dde5e8] bg-white">
          {latest.map((u) => (
            <li key={u.updateId}>
              <Link href={`/projects/${u.updateId}`} className="grid gap-2 px-5 py-4 transition-colors hover:bg-[#f7fafa] sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-6">
                <span className="min-w-0">
                  <span className="block text-[16px] font-medium leading-6">{u.title}</span>
                  <span className="block text-[14px] leading-5 text-[#5b6b72]">Updated {formatMYT(u.lastUpdated)}</span>
                </span>
                <span className="flex flex-wrap gap-2"><WorkTypeBadge type={u.workType} /><ClosureBadge status={closureStatus(u)} /></span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[13px] text-[#5b6b72]">Sources reviewed {CONSTRUCTION_REVIEW_LABEL}</p>
      </section>
    </>
  );
}
