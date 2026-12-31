import * as webpush from "web-push";
import { createBotClient } from "./telegram-bot/client.mjs";

export function notificationClient() {
  const origin = process.env.APP_URL;
  if (!origin || new URL(origin).protocol !== "https:") throw new Error("Set APP_URL to the public HTTPS portal URL.");
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || origin,
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  return { ...createBotClient(), origin, push: webpush.sendNotification };
}
