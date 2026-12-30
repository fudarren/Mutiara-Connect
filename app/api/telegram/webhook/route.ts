import { handleWebhook } from "@/lib/telegram-bot/webhook.mjs";

export async function POST(request: Request) {
  return handleWebhook(request);
}
