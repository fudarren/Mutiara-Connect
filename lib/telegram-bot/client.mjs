import { commands } from "./conversation.mjs";

export function createBotClient(env = process.env) {
  function required(name) {
    const value = env[name];
    if (!value) throw new Error(name + " is missing.");
    return value;
  }

  const telegramRoot = `https://api.telegram.org/bot${required("TELEGRAM_BOT_TOKEN")}`;
  const supabaseUrl = required("NEXT_PUBLIC_SUPABASE_URL");
  const supabaseKey = required("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  const secret = required("TELEGRAM_BOT_DB_SECRET");

  async function telegram(method, payload = {}, timeoutMs = 10000) {
    const response = await fetch(`${telegramRoot}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = await response.json();
    if (!body.ok) throw Object.assign(new Error(`Telegram ${method} failed (${body.error_code})`), { code: body.error_code });
    return body.result;
  }

  async function rpc(name, parameters) {
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: supabaseKey },
      body: JSON.stringify({ p_secret: secret, ...parameters }),
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 204) return null;
    const body = await response.json();
    if (!response.ok) throw Object.assign(new Error(`Database ${name} failed (${body.code})`), { code: body.code });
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

  async function configure() {
    await rpc("telegram_account", { p_chat_id: 0 });
    await telegram("setMyCommands", { commands });
    await telegram("setMyDescription", { description: "Report a Penang LRT Mutiara Line construction issue or share feedback, then follow its progress." });
  }

  return { telegram, rpc, db, configure };
}
