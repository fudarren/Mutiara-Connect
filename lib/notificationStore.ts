"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { ConstructionNotification } from "./notifications";

type SupabaseNotification = {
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
  Notification: SupabaseNotification | SupabaseNotification[] | null;
};

const notificationFields = "notificationId, title, message, type, severity, affectedArea, updateId, complaintId, createdAt, ConstructionUpdate(affectedAreas, startDate, endDate, workingHours, impactLevel)";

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
      ? "/feedback"
      : "/notification";
  return {
    id: source.notificationId,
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

export function useNotifications() {
  const [notifications, setNotifications] = useState<ConstructionNotification[]>([]);
  const [unreadIds, setUnreadIds] = useState<Set<string>>(new Set());
  const [userId, setUserId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const supabase = useMemo(() => createClient(), []);

  const load = useCallback(async () => {
    const { data: authData } = await supabase.auth.getUser();
    const currentUserId = authData.user?.id ?? null;
    setUserId(currentUserId);
    const now = new Date().toISOString();
    let publicQuery = supabase.from("Notification").select(notificationFields)
      .is("complaintId", null).lte("publishedAt", now).or(`expiresAt.is.null,expiresAt.gte.${now}`)
      .order("createdAt", { ascending: false });
    if (currentUserId) publicQuery = publicQuery.eq("type", "Announcement");

    const [feed, deliveries] = await Promise.all([
      publicQuery.returns<SupabaseNotification[]>(),
      currentUserId ? supabase.from("UserNotification")
        .select(`notificationId, readAt, Notification!inner(${notificationFields})`)
        .eq("userId", currentUserId).eq("channel", "web")
        .lte("Notification.publishedAt", now).or(`expiresAt.is.null,expiresAt.gte.${now}`, { referencedTable: "Notification" }).returns<NotificationRow[]>() : null,
    ]);
    if (feed.error || deliveries?.error) {
      console.error("Unable to load notifications.", feed.error ?? deliveries?.error);
      setNotifications([]);
      setUnreadIds(new Set());
      setErrorMessage("Unable to load notifications. Refresh to try again.");
      setIsLoading(false);
      return;
    }

    const rows = new Map<string, NotificationRow>();
    for (const n of feed.data ?? []) rows.set(n.notificationId, { notificationId: n.notificationId, readAt: null, Notification: n });
    for (const row of deliveries?.data ?? []) if (getNotification(row.Notification)) rows.set(row.notificationId, row);
    const visible = [...rows.values()].map(mapNotification).filter((item): item is ConstructionNotification => item !== null);
    setNotifications(visible.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp)));
    setUnreadIds(new Set([...rows.values()].filter((row) => row.readAt === null).map((row) => row.notificationId)));
    setErrorMessage("");
    setIsLoading(false);
  }, [supabase]);

  useEffect(() => {
    let pending = window.setTimeout(() => void load(), 0);
    const { data } = supabase.auth.onAuthStateChange(() => {
      window.clearTimeout(pending);
      pending = window.setTimeout(() => void load(), 0);
    });
    return () => {
      window.clearTimeout(pending);
      data.subscription.unsubscribe();
    };
  }, [load, supabase]);

  const markRead = useCallback(async (item: ConstructionNotification) => {
    if (!userId) return;
    const { error } = await supabase.rpc("mark_web_notifications_read", { p_ids: [item.id] });
    if (error) {
      console.error("Unable to mark notification as read.", error);
      setErrorMessage("Unable to mark this notification as read.");
      return;
    }
    setUnreadIds((current) => {
      const next = new Set(current);
      next.delete(item.id);
      return next;
    });
  }, [supabase, userId]);

  const markAllRead = useCallback(async () => {
    if (!userId || unreadIds.size === 0) return;
    const { error } = await supabase.rpc("mark_web_notifications_read", { p_ids: [...unreadIds] });
    if (error) {
      console.error("Unable to mark all notifications as read.", error);
      setErrorMessage("Unable to mark notifications as read.");
      return;
    }
    setUnreadIds(new Set());
  }, [supabase, unreadIds, userId]);

  return { notifications, unreadIds, isLoading, errorMessage, canMarkRead: Boolean(userId), markRead, markAllRead, reload: load };
}
