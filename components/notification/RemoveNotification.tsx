"use client";

import { useState } from "react";
import { useNotifications } from "@/lib/notificationStore";
import type { ConstructionNotification } from "@/lib/notifications";

export function RemoveNotification({ item, compact = false }: { item: ConstructionNotification; compact?: boolean }) {
  const { setRemoved } = useNotifications();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      title="Remove notification"
      aria-label={`Remove notification: ${item.title}`}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await setRemoved(item.id, true);
        setBusy(false);
      }}
      className={`relative z-20 inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1 rounded text-[11px] font-semibold text-[#52636a] hover:bg-red-50 hover:text-[#a81920] focus-visible:outline-2 disabled:opacity-50 ${compact ? "w-8" : "px-2"}`}
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" />
      </svg>
      {!compact && "Remove"}
    </button>
  );
}
