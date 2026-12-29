"use client";

import Link from "next/link";
import { useMemo } from "react";
import { HomeSummary } from "@/components/construction/HomeSummary";
import { LineHero } from "@/components/line/LineHero";
import { centroidOf } from "@/lib/construction";
import { useConstructionUpdates } from "@/lib/constructionStore";
import { useUserSession } from "@/lib/session";

const modules = [
  { href: "/projects", title: "Construction map", text: "Road closures, detours and work areas, on a map or as a list." },
  { href: "/news", title: "Construction news", text: "Planning milestones and works along the line." },
  { href: "/notification", title: "Notifications", text: "Urgent alerts and announcements, with a searchable history." },
  { href: "/feedback", title: "Report an issue", text: "Send a complaint or feedback and follow its status." },
  { href: "/admin/construction", title: "Manage entries", text: "For staff: add, edit or remove works and mark affected areas." },
];

export default function HomePage() {
  const { user } = useUserSession();
  const { updates, loading, error } = useConstructionUpdates();
  const visibleModules = modules.filter((module) => !module.href.startsWith("/admin/") || user?.role === "admin");
  const works = useMemo(
    () => updates.filter((update) => update.isPublished && update.status === "Under construction").map((update) => centroidOf(update.affectedArea)),
    [updates],
  );
  return (
    <>
      <LineHero works={works}>
        <h1 className="max-w-[19ch] text-[32px] font-semibold leading-[1.12] tracking-[-0.02em] sm:text-[clamp(44px,3.2vw,64px)]">See what the Mutiara Line works mean for your street</h1>
        <p className="mt-3 max-w-[46ch] text-[16px] leading-6 text-[#2c3d45] 2xl:text-[18px] 2xl:leading-7">Closures, detours and news for people who live, travel and work along the Penang LRT.</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link href="/projects" className="inline-flex h-11 items-center rounded-lg bg-[#1d3d67] px-5 text-[15px] font-semibold text-white transition-colors hover:bg-[#173253]">Open the works map</Link>
          <Link href="/feedback" className="inline-flex h-11 items-center rounded-lg bg-white px-5 text-[15px] font-semibold text-[#1d3d67] transition-colors hover:bg-[#f3f6f8]">Report an issue</Link>
        </div>
      </LineHero>
      <div className="mx-auto w-full max-w-[max(1440px,min(74vw,1900px))] px-4 pb-10 text-[#1b2b33] sm:px-6">
        <HomeSummary updates={updates} loading={loading} error={error} />
        <nav aria-label="Portal sections" className="mt-10">
          <h2 className="text-[20px] font-semibold">Around the portal</h2>
          <ul className="mt-3 grid border-t border-[#dde5e8] md:grid-cols-2 md:gap-x-10">
            {visibleModules.map(({ href, title, text }) => (
              <li key={href} className="border-b border-[#dde5e8]">
                <Link href={href} className="group block py-4">
                  <span className="text-[16px] font-medium transition-colors group-hover:text-[#087b84] group-hover:underline group-hover:underline-offset-4">{title}</span>
                  <span className="mt-1 block text-[14px] leading-5 text-[#5b6b72]">{text}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </>
  );
}
