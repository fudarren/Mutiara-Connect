import * as webpush from "web-push";
import { createBotClient } from "./telegram-bot/client.mjs";

// Only expose fixed configuration names and database codes. Provider errors
// can contain private keys, credentials or device endpoints.
class DispatchConfigError extends Error {}

export function dispatchFailure(error) {
  if (error instanceof DispatchConfigError) return error.message;
  if (typeof error?.code === "string" && /^(?:[A-Z0-9]{5}|PGRST\d{3})$/.test(error.code)) {
    return "QUEUE_" + error.code;
  }
  return error?.name === "TimeoutError" ? "QUEUE_TIMEOUT" : "QUEUE_UNAVAILABLE";
}

export function notificationClient(env = process.env) {
  const domain = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  const url = env.APP_URL?.trim() || (domain && `https://${domain}`);
  if (!url || !URL.canParse(url) || new URL(url).protocol !== "https:") {
    throw new DispatchConfigError("INVALID_APP_URL");
  }
  const origin = new URL(url).origin;
  for (const key of ["NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "TELEGRAM_BOT_DB_SECRET", "TELEGRAM_BOT_TOKEN"]) {
    if (!env[key]?.trim()) throw new DispatchConfigError("MISSING_" + key);
  }
  try {
    webpush.setVapidDetails(env.VAPID_SUBJECT?.trim() || origin,
      env.NEXT_PUBLIC_VAPID_PUBLIC_KEY.trim(), env.VAPID_PRIVATE_KEY.trim());
  } catch {
    throw new DispatchConfigError("INVALID_VAPID_SETTINGS");
  }
  return { ...createBotClient(env), origin, push: webpush.sendNotification };
}
