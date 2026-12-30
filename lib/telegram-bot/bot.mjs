import { commands, createConversation } from "./conversation.mjs";

const POLL_SECONDS = 30;

function required(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`${name} is missing from .env.local. See "Telegram bot" in README.md.`);
    process.exit(1);
  }
  return value;
}

const telegramRoot = `https://api.telegram.org/bot${required("TELEGRAM_BOT_TOKEN")}`;
const supabaseUrl = required("NEXT_PUBLIC_SUPABASE_URL");
const supabaseKey = required("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
const secret = required("TELEGRAM_BOT_DB_SECRET");

async function telegram(method, payload = {}) {
  const response = await fetch(`${telegramRoot}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout((POLL_SECONDS + 10) * 1000),
  });
  const body = await response.json();
  if (!body.ok) throw Object.assign(new Error(`Telegram ${method}: ${body.description}`), { code: body.error_code });
  return body.result;
}

async function rpc(name, parameters) {
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { "content-type": "application/json", apikey: supabaseKey },
    body: JSON.stringify({ p_secret: secret, ...parameters }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = await response.json();
  if (!response.ok) throw Object.assign(new Error(`Database ${name}: ${body.message}`), { code: body.code });
  return body;
}

/** Published construction sites that are not finished. Stations still work if this cannot be read. */
async function sites() {
  try {
    const response = await fetch(`${supabaseUrl}/rest/v1/ConstructionUpdate?select=title,area:mapDetails->affectedArea&isPublished=is.true&archivedAt=is.null&mapDetails=not.is.null&status=neq.Completed`, {
      headers: { apikey: supabaseKey },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    console.error("Unable to read construction sites.", error.message);
    return [];
  }
}

const db = {
  sites,
  link: (chatId, username, code) => rpc("telegram_link", { p_chat_id: chatId, p_username: username, p_code: code }),
  account: (chatId) => rpc("telegram_account", { p_chat_id: chatId }),
  reports: (chatId, reference = null) => rpc("telegram_reports", { p_chat_id: chatId, p_reference: reference }),
  submit: (chatId, draft) => rpc("telegram_submit_report", {
    p_chat_id: chatId, p_id: draft.id, p_kind: draft.kind, p_category: draft.category, p_title: draft.title,
    p_description: draft.description, p_address: draft.address, p_longitude: draft.longitude ?? null,
    p_latitude: draft.latitude ?? null, p_photo_file_id: draft.photoFileId ?? null,
  }),
};

const handleUpdate = createConversation({
  db,
  send: (chatId, text, replyMarkup) => telegram("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", reply_markup: replyMarkup }),
});

let running = true;
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => process.exit(0));

try {
  await rpc("telegram_account", { p_chat_id: 0 });
  await telegram("setMyCommands", { commands });
  await telegram("setMyDescription", { description: "Report a Penang LRT Mutiara Line construction issue or share feedback, then follow its progress." });
  console.log(`@${(await telegram("getMe")).username} is running and connected to the database. Press Ctrl+C to stop.`);
} catch (error) {
  console.error(`The bot could not start. ${error.message}`);
  process.exit(1);
}

let offset = 0;
while (running) {
  try {
    const updates = await telegram("getUpdates", { offset, timeout: POLL_SECONDS, allowed_updates: ["message", "callback_query"] });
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
