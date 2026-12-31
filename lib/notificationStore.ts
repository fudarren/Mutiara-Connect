"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { ConstructionNotification } from "./notifications";

type SupabaseNotification = {
  event: string | null;
  notificationId: string;
  title: string;
  message: string;
  type: "Urgent alert" | "Update" | "Resolved" | "Announcement" | string;
  affectedArea: string | null;
  severity: string | null;
  updateId: string | null;
  complaintId: string | null;
  createdAt: string;
  ConstructionUpdate: ConstructionUpdateDetails | ConstructionUpdateDetails[] | null;
};

type ConstructionUpdateDetails = {
  affectedAreas: string | null;
  startDate: string | null;
  endDate: string | null;
  workingHours: string | null;
  impactLevel: string | null;
};

type NotificationRow = {
  notificationId: string;
  readAt: string | null;
  removedAt?: string | null;
  Notification: SupabaseNotification | SupabaseNotification[] | null;
};

const notificationFields = "event, notificationId, title, message, type, severity, affectedArea, updateId, complaintId, createdAt, ConstructionUpdate(affectedAreas, startDate, endDate, workingHours, impactLevel)";

function getNotification(value: NotificationRow["Notification"]): SupabaseNotification | null {
  return Array.isArray(value) ? value[0] ?? null : value;
}

function getConstructionUpdate(value: SupabaseNotification["ConstructionUpdate"]): ConstructionUpdateDetails | null {
  return Array.isArray(value) ? value[0] ?? null : value;
}

function formatDate(value: string | null) {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kuala_Lumpur",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(`${value}T00:00:00+08:00`));
}

function mapNotification(row: NotificationRow): ConstructionNotification | null {
  const source = getNotification(row.Notification);
  if (!source) return null;
  const construction = getConstructionUpdate(source.ConstructionUpdate);
  const type = source.type === "Urgent alert" || (source.type === "Announcement" && source.severity === "Urgent")
    ? "URGENT ALERT"
    : source.type === "Resolved"
      ? "RESOLVED"
      : "UPDATE NOTIFICATION";
  const timestamp = source.createdAt;
  const href = source.updateId
    ? `/projects/${encodeURIComponent(source.updateId)}`
    : source.complaintId
      ? "/feedback#your-reports"
      : "/notification";
  return {
    id: source.notificationId,
    event: source.event,
    href,
    revision: source.createdAt,
    type,
    timestamp,
    date: new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kuala_Lumpur", day: "numeric", month: "short", year: "numeric" }).format(new Date(timestamp)),
    title: source.title,
    text: source.message,
    meta: construction?.affectedAreas ?? source.affectedArea ?? "Mutiara Connect",
    extra: construction
      ? `${formatDate(construction.startDate)} – ${formatDate(construction.endDate)}${construction.workingHours ? ` · ${construction.workingHours}` : ""}`
      : "",
    tone: type === "RESOLVED" ? "plain" : type === "URGENT ALERT" ? "urgent" : "blue",
    impact: construction?.impactLevel ? `${construction.impactLevel} impact` : "",
  };
}

const guestRemovalKey = "mutiara.guest.removed.";

function removedForGuest(id: string) {
  try {
    return localStorage.getItem(guestRemovalKey + id) !== null;
  } catch {
    return false;
  }
}

export function useNotificationFeed(userId: string | null) {
  const [notifications, setNotifications] = useState<ConstructionNotification[]>([]);
  const [unreadIds, setUnreadIds] = useState<Set<string>>(new Set());
  const [popups, setPopups] = useState<ConstructionNotification[]>([]);
  const [lastRemoved, setLastRemoved] = useState<string | null>(null);
  const [removalError, setRemovalError] = useState("");
  const previous = useRef<Set<string> | null>(null);
  const version = useRef(0);
  const dismiss = useCallback((id: string) => {
    setPopups((items) => items.filter((item) => item.id !== id));
  }, []);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const supabase = useMemo(() => createClient(), []);

  const load = useCallback(async () => {
    const request = ++version.current;
    const now = new Date().toISOString();
    let publicQuery = supabase.from("Notification").select(notificationFields)
      .is("complaintId", null).lte("publishedAt", now).or(`expiresAt.is.null,expiresAt.gte.${now}`)
      .order("createdAt", { ascending: false });
    // New announcements arrive through the resident inbox. Retain history from before the migration.
    if (userId) publicQuery = publicQuery.eq("type", "Announcement").is("event", null);

    const [feed, deliveries] = await Promise.all([
      publicQuery.returns<SupabaseNotification[]>(),
      userId ? supabase.from("UserNotification")
        .select(`notificationId, readAt, removedAt, Notification!inner(${notificationFields})`)
        .eq("userId", userId).eq("channel", "web").order("deliveredAt", { ascending: false })
        .lte("Notification.publishedAt", now).or(`expiresAt.is.null,expiresAt.gte.${now}`, { referencedTable: "Notification" }).returns<NotificationRow[]>() : null,
    ]);
    if (request !== version.current) return;
    if (feed.error || deliveries?.error) {
      console.error("Unable to load notifications.", feed.error ?? deliveries?.error);
      setErrorMessage("Unable to load notifications. Refresh to try again.");
      setIsLoading(false);
      return;
    }

    const rows = new Map<string, NotificationRow>();
    for (const n of feed.data ?? []) rows.set(n.notificationId, { notificationId: n.notificationId, readAt: null, Notification: n });
    for (const row of deliveries?.data ?? []) if (getNotification(row.Notification)) rows.set(row.notificationId, row);
    const inbox = [...rows.values()].filter((row) => userId ? !row.removedAt : !removedForGuest(row.notificationId));
    const visible = inbox.map(mapNotification).filter((item): item is ConstructionNotification => item !== null);
    setNotifications(visible.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp)));
    const unread = new Set(inbox.filter((row) => row.readAt === null).map((row) => row.notificationId));
    setUnreadIds(unread);
    // The first snapshot is history. Later snapshots include missed events after reconnect.
    const known = previous.current;
    const arrivals = visible.filter((item) => known && !known.has(item.id) && unread.has(item.id));
    previous.current = new Set(rows.keys());
    setPopups((items) => [...arrivals, ...items.filter((item) => unread.has(item.id))]);
    setErrorMessage("");
    setIsLoading(false);
  }, [supabase, userId]);

  useEffect(() => {
    let active = true;
    let pending = window.setTimeout(load, 0);
    const refresh = () => {
      if (!active) return;
      window.clearTimeout(pending);
      pending = window.setTimeout(load, 120);
    };
    const channel = supabase.channel(`notifications-${userId ?? "guest"}`);
    if (userId) {
      channel.on("postgres_changes", {
        event: "*", schema: "public", table: "UserNotification", filter: `userId=eq.${userId}`,
      }, refresh);
    } else {
      channel.on("postgres_changes", { event: "INSERT", schema: "public", table: "Notification" }, refresh);
    }
    channel.subscribe((status) => { if (status === "SUBSCRIBED") refresh(); });
    // Cover expired notices and deployments where Realtime is unavailable.
    const timer = window.setInterval(() => { if (!document.hidden) refresh(); }, 30000);
    if (!userId) window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("report-submitted", refresh);
    return () => {
      active = false;
      window.clearTimeout(pending);
      window.clearInterval(timer);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("report-submitted", refresh);
      void supabase.removeChannel(channel);
    };
  }, [load, supabase, userId]);

  useEffect(() => {
    if (!lastRemoved && !removalError) return;
    const timer = window.setTimeout(() => {
      setLastRemoved(null);
      setRemovalError("");
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [lastRemoved, removalError]);

  const setRemoved = useCallback(async (id: string, removed: boolean) => {
    try {
      if (userId) {
        const { error } = await supabase.rpc("set_web_notification_removed", { p_id: id, p_removed: removed });
        if (error) throw error;
      } else if (removed) {
        localStorage.setItem(guestRemovalKey + id, "1");
      } else {
        localStorage.removeItem(guestRemovalKey + id);
      }
    } catch {
      setRemovalError(removed ? "Could not remove notification. Try again." : "Could not restore notification. Try again.");
      return;
    }

    setRemovalError("");
    setLastRemoved(removed ? id : null);
    if (!removed) {
      await load();
      return;
    }
    // Ignore snapshots started before this change. Reconcile concurrent arrivals below.
    version.current++;
    dismiss(id);
    setNotifications((items) => items.filter((item) => item.id !== id));
    setUnreadIds((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });
    void load();
  }, [userId, supabase, dismiss, load]);

  const markRead = useCallback(async (item: ConstructionNotification) => {
    if (!userId) return;
    const { error } = await supabase.rpc("mark_web_notifications_read", { p_ids: [item.id] });
    if (error) {
      console.error("Unable to mark notification as read.", error);
      setErrorMessage("Unable to mark this notification as read.");
      return;
    }
    dismiss(item.id);
    setUnreadIds((current) => {
      const next = new Set(current);
      next.delete(item.id);
      return next;
    });
  }, [supabase, userId, dismiss]);

  const markAllRead = useCallback(async () => {
    if (!userId || unreadIds.size === 0) return;
    const { error } = await supabase.rpc("mark_web_notifications_read", { p_ids: [...unreadIds] });
    if (error) {
      console.error("Unable to mark all notifications as read.", error);
      setErrorMessage("Unable to mark notifications as read.");
      return;
    }
    setPopups((items) => items.filter((item) => !unreadIds.has(item.id)));
    setUnreadIds((current) => new Set([...current].filter((id) => !unreadIds.has(id))));
  }, [supabase, unreadIds, userId]);

  return { popups, dismiss, lastRemoved, removalError, setRemoved, notifications, unreadIds, isLoading, errorMessage, canMarkRead: Boolean(userId), markRead, markAllRead, reload: load };
}

export const NotificationContext = createContext<ReturnType<typeof useNotificationFeed> | null>(null);

export function useNotifications() {
  const feed = useContext(NotificationContext);
  if (!feed) throw new Error("Notification feed is unavailable outside the portal.");
  return feed;
}
