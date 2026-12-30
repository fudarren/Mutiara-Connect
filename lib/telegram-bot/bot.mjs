import { createConversation } from "./conversation.mjs";
import { createBotClient } from "./client.mjs";

const POLL_SECONDS = 30;
const { db, telegram, configure } = createBotClient();
const handleUpdate = createConversation({
  db,
  send: (chatId, text, replyMarkup) => telegram("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", reply_markup: replyMarkup }),
});

let running = true;
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => process.exit(0));

try {
  await configure();
  console.log(`@${(await telegram("getMe")).username} is running and connected to the database. Press Ctrl+C to stop.`);
} catch (error) {
  console.error(`The bot could not start. ${error.message}`);
  process.exit(1);
}

let offset = 0;
while (running) {
  try {
    const updates = await telegram("getUpdates", { offset, timeout: POLL_SECONDS, allowed_updates: ["message", "callback_query"] }, 40000);
    for (const update of updates) {
      offset = update.update_id + 1;
      try {
        if (update.callback_query) await telegram("answerCallbackQuery", { callback_query_id: update.callback_query.id }).catch(() => {});
        await handleUpdate(update);
      } catch (error) {
        console.error("Unable to reply on Telegram.", error.message);
      }
    }
  } catch (error) {
    if (error.code === 409) {
      console.error("Another copy of this bot is already running. Stop it first.");
      running = false;
      process.exitCode = 1;
    } else {
      console.error("Telegram connection lost. Retrying in 5 seconds.", error.message);
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
}
