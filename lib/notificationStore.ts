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
  const type = source.type === "Urgent alert"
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
  const supabase = useMemo(() => createClient(), []);

  const load = useCallback(async () => {
    const { data: authData } = await supabase.auth.getUser();
    const currentUserId = authData.user?.id ?? null;
    setUserId(currentUserId);
    if (!currentUserId) {
      const now = new Date().toISOString();
      const { data, error } = await supabase
        .from("Notification")
        .select("notificationId, title, message, type, affectedArea, updateId, complaintId, createdAt, ConstructionUpdate(affectedAreas, startDate, endDate, workingHours, impactLevel)")
        .not("publishedAt", "is", null)
        .lte("publishedAt", now)
        .or(`expiresAt.is.null,expiresAt.gte.${now}`)
        .order("createdAt", { ascending: false });
      if (error) {
        console.error("Unable to load public notifications.", error);
        setNotifications([]);
        setUnreadIds(new Set());
      } else {
        const rows = (data ?? []) as SupabaseNotification[];
        const guestNotifications = rows.map((notification) => mapNotification({
          notificationId: notification.notificationId,
          readAt: null,
          Notification: notification,
        })).filter((item): item is ConstructionNotification => item !== null);
        setNotifications(guestNotifications);
        setUnreadIds(new Set(guestNotifications.map((notification) => notification.id)));
      }
      setIsLoading(false);
      return;
    }
    const { data, error } = await supabase
      .from("UserNotification")
      .select("notificationId, readAt, Notification(notificationId, title, message, type, affectedArea, updateId, complaintId, createdAt, ConstructionUpdate(affectedAreas, startDate, endDate, workingHours, impactLevel))")
      .eq("userId", currentUserId)
      .order("createdAt", { foreignTable: "Notification", ascending: false });
    if (error) {
      console.error("Unable to load notifications.", error);
      setIsLoading(false);
      return;
    }
    const rows = (data ?? []) as NotificationRow[];
    setNotifications(rows.map(mapNotification).filter((item): item is ConstructionNotification => item !== null));
    setUnreadIds(new Set(rows.filter((row) => row.readAt === null).map((row) => row.notificationId)));
    setIsLoading(false);
  }, [supabase]);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => void load(), 0);
    const { data } = supabase.auth.onAuthStateChange(() => void load());
    return () => {
      window.clearTimeout(initialLoad);
      data.subscription.unsubscribe();
    };
  }, [load, supabase]);

  const markRead = useCallback(async (item: ConstructionNotification) => {
    if (!userId) return;
    const { error } = await supabase.from("UserNotification").update({ readAt: new Date().toISOString() }).eq("userId", userId).eq("notificationId", item.id);
    if (error) {
      console.error("Unable to mark notification as read.", error);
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
    const { error } = await supabase.from("UserNotification").update({ readAt: new Date().toISOString() }).eq("userId", userId).is("readAt", null);
    if (error) {
      console.error("Unable to mark all notifications as read.", error);
      return;
    }
    setUnreadIds(new Set());
  }, [supabase, unreadIds.size, userId]);

  return { notifications, unreadIds, isLoading, markRead, markAllRead, reload: load };
}
