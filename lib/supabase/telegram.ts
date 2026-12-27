import { createClient } from "./client";

export const TELEGRAM_BOT_URL = "https://t.me/MutiaraConnectBot";

export type TelegramLink = { isTelegramLinked: boolean; telegramUserName: string | null };

export async function readTelegramLink(userId: string) {
  const { data, error } = await createClient().from("User").select("isTelegramLinked, telegramUserName")
    .eq("userId", userId).single<TelegramLink>();
  if (error) console.error("Unable to read the Telegram connection.", error);
  return data;
}

export async function createTelegramLinkCode() {
  const { data, error } = await createClient().rpc("create_telegram_link_code");
  if (error) console.error("Unable to create a Telegram code.", error);
  return typeof data === "string" ? data : null;
}

export async function disconnectTelegram() {
  const { error } = await createClient().rpc("disconnect_telegram");
  if (error) console.error("Unable to disconnect Telegram.", error);
  return !error;
}
