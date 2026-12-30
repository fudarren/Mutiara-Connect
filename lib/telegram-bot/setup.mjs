import { createBotClient } from "./client.mjs";

async function main() {
  const [action, origin] = process.argv.slice(2);
  const { telegram, configure } = createBotClient();
  if (action === "remove") {
    await telegram("deleteWebhook", { drop_pending_updates: false });
    console.log("Webhook removed. Polling can now resume.");
    return;
  }
  if (action === "set") {
    const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
    if (!secret || !/^[A-Za-z0-9_-]{32,256}$/.test(secret)) {
      throw new Error("Set TELEGRAM_WEBHOOK_SECRET to a random 32–256 character URL-safe string.");
    }
    if (!origin || new URL(origin).protocol !== "https:") throw new Error("Provide the production HTTPS origin.");
    const url = new URL("/api/telegram/webhook", origin).href;
    const me = await telegram("getMe");
    const check = await fetch(url, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(25000),
      headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": secret },
      body: JSON.stringify({ probe: "check-webhook" }),
    });
    if (!check.ok || (await check.json()).bot !== me.id) {
      throw new Error(`Webhook check failed (HTTP ${check.status}). Check deployment, migration and secrets.`);
    }
    await configure();
    await telegram("setWebhook", {
      url, secret_token: secret, allowed_updates: ["message", "callback_query"],
      max_connections: 1, drop_pending_updates: false,
    });
  } else if (action !== "status") {
    throw new Error("Usage: npm run telegram:webhook -- set https://your-site | status | remove");
  }
  const info = await telegram("getWebhookInfo");
  console.log("Webhook:", info.url || "off", "Pending updates:", info.pending_update_count);
  if (info.last_error_date) console.log("Last error:", new Date(info.last_error_date * 1000).toISOString(), info.last_error_message);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
