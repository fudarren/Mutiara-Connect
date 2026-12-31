import { createClient } from "@/lib/supabase/client";

export function readNotificationPreferences(userId: string) {
  return createClient()
    .from("NotificationPreference")
    .select("createdAt, updatedAt, receiveUrgentAlerts, receiveUpdateNotifications, quietHours, telegramEnabled, webEnabled, telegramAlerts, pushEvents, telegramEvents")
    .eq("userId", userId)
    .single();
}
