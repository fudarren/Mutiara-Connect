import { timingSafeEqual } from "node:crypto";
import { createBotClient } from "./client.mjs";
import { createConversation } from "./conversation.mjs";

const respond = (status) => new Response(null, { status });

export async function handleWebhook(request, env = process.env, client = createBotClient) {
  const secret = env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret) return respond(503);
  const supplied = Buffer.from(request.headers.get("x-telegram-bot-api-secret-token") ?? "");
  const expected = Buffer.from(secret);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return respond(401);

  const update = await request.json().catch(() => null);
  if (update?.probe === "check-webhook" && update.update_id === undefined) {
    try {
      const bot = client(env);
      const result = await bot.rpc("telegram_claim_update", { p_chat_id: 0, p_update_id: 0 });
      const me = await bot.telegram("getMe");
      return result.status === "ready" ? Response.json({ bot: me.id }) : respond(503);
    } catch {
      return respond(503);
    }
  }
  if (!Number.isSafeInteger(update?.update_id)) return respond(400);
  const chat = (update.callback_query?.message ?? update.message)?.chat;
  if (chat?.type !== "private" || !Number.isSafeInteger(chat.id)) return respond(204);

  try {
    const bot = client(env);
    const claim = await bot.rpc("telegram_claim_update", { p_chat_id: chat.id, p_update_id: update.update_id });
    if (claim.status === "done") return respond(204);
    if (claim.status !== "claimed") return respond(503);
    await processUpdate(bot, chat.id, update, claim);
    return respond(204);
  } catch (error) {
    // Avoid logging request bodies, bot URLs, or report content.
    console.error("Telegram webhook failed", update.update_id, error.code ?? error.name);
    return respond(503);
  }
}

async function processUpdate({ rpc, telegram, db }, chatId, update, claim) {
  const sessions = new Map();
  if (claim.session) sessions.set(chatId, claim.session);
  const replies = claim.replies;
  const save = (id, release) => rpc("telegram_save_update", {
    p_chat_id: chatId, p_lease: claim.lease, p_update_id: id,
    p_session: sessions.get(chatId) ?? null, p_replies: replies, p_release: release,
  });

  async function deliver(id, releaseWhenDone) {
    while (replies.length) {
      try {
        await telegram("sendMessage", { chat_id: chatId, parse_mode: "HTML", ...replies[0] });
      } catch (error) {
        // Retrying a blocked chat or an invalid message cannot fix it.
        if (![400, 403].includes(error.code)) throw error;
        console.warn("Telegram refused a reply", id, error.code);
      }
      replies.shift();
      await save(id, releaseWhenDone && replies.length === 0);
    }
  }

  try {
    const retry = claim.lastUpdate === update.update_id;
    // Resume a partially delivered reply without advancing the conversation twice.
    await deliver(claim.lastUpdate, retry);
    if (retry) return;
    if (update.callback_query) {
      await telegram("answerCallbackQuery", { callback_query_id: update.callback_query.id }, 2500).catch(() => {});
    }
    const handle = createConversation({
      db, sessions,
      send: (_chat, text, markup) => { replies.push({ text, reply_markup: markup }); },
    });
    await handle(update);
    await save(update.update_id, replies.length === 0);
    await deliver(update.update_id, true);
  } catch (error) {
    await save(null, true).catch(() => {});
    throw error;
  }
}
