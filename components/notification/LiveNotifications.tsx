"use client";

import Link from "next/link";
import { useEffect } from "react";
import { NotificationContext, useNotificationFeed, useNotifications } from "@/lib/notificationStore";
import type { ConstructionNotification } from "@/lib/notifications";

function Popup({ item }: { item: ConstructionNotification }) {
  const { dismiss, markRead } = useNotifications();
  const urgent = item.tone === "urgent";
  const success = item.event === "submitted" || item.type === "RESOLVED";
  const color = urgent ? "#b91c30" : success ? "#08744d" : "#185bb6";

  useEffect(() => {
    if (urgent) return;
    const timeout = window.setTimeout(() => dismiss(item.id), 5000);
    return () => window.clearTimeout(timeout);
  }, [urgent, item.id, dismiss]);

  return (
    <div role={urgent ? "alert" : "status"} style={{ borderLeftColor: color }}
      className="pointer-events-auto flex items-start gap-2 rounded-lg border border-slate-200 border-l-4 bg-white p-4 text-sm text-slate-800 shadow-lg">
      <Link className="min-w-0 flex-1 break-words" href={item.href} onClick={() => {
        dismiss(item.id);
        void markRead(item);
      }}>
        <span style={{ color }} className="text-xs font-bold uppercase tracking-wide">
          {urgent ? "Urgent alert" : item.event === "submitted" ? "Confirmation" : success ? "Resolved" : "New update"}
        </span>
        <strong className="mt-1 block">{item.title}</strong>
        <span className="mt-1 line-clamp-3 text-slate-600">{item.text}</span>
        <span style={{ color }} className="mt-2 block font-semibold">View details →</span>
      </Link>
      <button type="button" className="size-8 rounded text-xl hover:bg-slate-100"
        aria-label="Dismiss notification" onClick={() => dismiss(item.id)}>×</button>
    </div>
  );
}

export function LiveNotifications({ userId, children }: { userId: string | null; children: React.ReactNode }) {
  const feed = useNotificationFeed(userId);
  return (
    <NotificationContext.Provider value={feed}>
      {children}
      {(feed.lastRemoved || feed.removalError) && (
        <div className="fixed bottom-5 left-1/2 z-[2100] flex w-max max-w-[95vw] -translate-x-1/2 items-center gap-5 rounded-lg bg-slate-900 px-4 py-3 text-sm text-white shadow-lg">
          <span role={feed.removalError ? "alert" : "status"}>
            {feed.removalError || "Notification removed"}
          </span>
          {feed.lastRemoved && (
            <button type="button" className="font-semibold text-teal-200 hover:underline"
              onClick={() => feed.lastRemoved && void feed.setRemoved(feed.lastRemoved, false)}>
              Undo
            </button>
          )}
        </div>
      )}
      <aside aria-label="Incoming notifications"
        className="pointer-events-none fixed top-16 right-3 z-[2000] grid max-h-[80dvh] w-[min(23rem,calc(100vw-1.5rem))] gap-3 overflow-y-auto">
        {feed.popups.map((item) => <Popup key={item.id} item={item} />)}
      </aside>
    </NotificationContext.Provider>
  );
}
