import { randomUUID } from "node:crypto";
import { formatFeedbackDate } from "../lib/feedback.ts";
import { stationLocations } from "../lib/officialMutiara.ts";
import {
  GENERAL_FEEDBACK, MAX_DESCRIPTION, complaintTips, complaintTypes, describePlace,
  feedbackExample, findNearby, reportKinds, stationName, titleFrom,
} from "../lib/reporting.ts";

const kinds = reportKinds.map(({ value }) => value);
const typeLabel = ({ emoji, label }) => `${emoji} ${label}`;
const chooseStation = "🚉 Choose a station";
const notNearStation = "Not near any station";

export const commands = [
  { command: "report", description: "Submit a complaint or feedback" },
  { command: "myreports", description: "See your latest reports" },
  { command: "track", description: "Check a report by reference number" },
  { command: "cancel", description: "Stop the current report" },
  { command: "help", description: "Show what this bot can do" },
];

const menuCommands = { "📝 New report": "/report", "📋 My reports": "/myreports", "🔍 Track a report": "/track", "❓ Help": "/help" };
const menuLabels = Object.keys(menuCommands).map((text) => ({ text }));
const menu = { keyboard: [menuLabels.slice(0, 2), menuLabels.slice(2)], resize_keyboard: true };
const removeKeyboard = { remove_keyboard: true };
const commandList = commands.map(({ command, description }) => `/${command} - ${description}`).join("\n");
const helpText = "<b>How to report</b>\n\n1. Tap <b>📝 New report</b>.\n2. Choose Complaint or Feedback, then follow the questions.\n3. Check your answers and press <b>✅ Submit</b>.\n4. Tap <b>📋 My reports</b> to see the status.\n\nMade a mistake? Send /cancel to stop. Nothing is sent until you press Submit.\n\n"
  + `<b>All commands</b>\n\n${commandList}`;
const linkHelp = "👋 <b>Welcome to Mutiara Connect</b>\n\n"
  + "Report construction issues along the Penang LRT Mutiara Line, share feedback and follow the progress of your reports.\n\n"
  + "<b>Please enter your code from the website to begin.</b>\n\n"
  + "To get a code:\n"
  + "1. Sign in to the Mutiara Connect website.\n"
  + "2. Open Report an Issue.\n"
  + "3. Choose Connect Telegram and copy the code.\n\n"
  + "Then paste the code here and send it.";

/** Reads a shared location or pin, or coordinates copied from Google Maps such as "5.39700, 100.33000". */
function readPoint(message, text) {
  if (message.location) return message.location;
  const match = /^\(?(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\)?$/.exec(text);
  return match && { latitude: Number(match[1]), longitude: Number(match[2]) };
}

export function escapeHtml(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/** send(chatId, html, replyMarkup) and the db functions are supplied by the caller. */
export function createConversation({ send, db }) {
  const sessions = new Map();

  function choices(session, step, labels, columns = 1) {
    // The draft ID stops buttons from an older report changing the current one.
    const buttons = labels.map((text, index) => ({ text, callback_data: `${session.draft.id}:${step}:${index}` }));
    return { inline_keyboard: Array.from({ length: Math.ceil(buttons.length / columns) }, (_, row) => buttons.slice(row * columns, (row + 1) * columns)) };
  }

  function ask(chatId, session, step) {
    session.step = step;
    const { draft } = session;
    const steps = draft.kind === "Feedback"
      ? ["kind", "description", "photo", "confirm"]
      : ["kind", "category", "location", "description", "photo", "confirm"];
    const position = steps.indexOf(step === "station" ? "location" : step) + 1;
    // The number of steps is known once the resident has chosen complaint or feedback.
    const progress = draft.kind ? `<i>Step ${position} of ${steps.length}</i>\n` : "";
    const say = (text, markup) => send(chatId, progress + text, markup);
    const type = complaintTypes.find(({ value }) => value === draft.category);

    if (step === "kind") return say(`<b>What would you like to send?</b>\n\n${reportKinds.map(({ value, help }) => `<b>${value}:</b> ${help}.`).join("\n\n")}`, choices(session, step, kinds));
    if (step === "category") {
      const list = complaintTypes.map((item) => `<b>${typeLabel(item)}</b>\n${item.help}`).join("\n\n");
      return say(`<b>What type of problem is it?</b>\n\n${list}\n\nNot sure? Choose the closest one.`, choices(session, step, complaintTypes.map(typeLabel)));
    }
    if (step === "location") {
      return say("<b>Where is it?</b>\n\n📱 <b>On a phone:</b> press Share my location, or attach a map pin (📎 then Location).\n\n💻 <b>On a computer:</b> press Choose a station, or paste coordinates copied from Google Maps.", {
        keyboard: [[{ text: "📍 Share my location", request_location: true }], [{ text: chooseStation }]],
        resize_keyboard: true,
        one_time_keyboard: true,
      });
    }
    if (step === "station") {
      return say("🚉 <b>Choose the nearest LRT station.</b>", choices(session, step, [...stationLocations.map(({ label }) => stationName(label)), notNearStation], 2));
    }
    if (step === "description") {
      if (!type) {
        return say(`<b>What would you like to tell us?</b>\n\nWrite your suggestion, compliment or question in one message.\n\n<b>Example:</b>\n<i>${feedbackExample}</i>`, removeKeyboard);
      }
      return say(`<b>What happened?</b>\n\nIn one message, tell us:\n${complaintTips.map((tip) => `• ${tip}`).join("\n")}\n\n<b>Example:</b>\n<i>${type.example}</i>`,
        session.shared ? choices(session, step, ["🚉 Wrong place? Choose a station"]) : removeKeyboard);
    }
    if (step === "photo") return say("<b>Do you have a photo?</b>\n\nSend one now, or skip this step.", choices(session, step, ["Skip photo"]));
    return say([
      `<b>Check your ${draft.kind.toLowerCase()} before sending</b>`,
      "",
      ...(type ? [`<b>Type:</b> ${typeLabel(type)}`, `<b>Location:</b> ${escapeHtml(draft.address)}`] : []),
      `<b>Photo:</b> ${draft.photoFileId ? "Attached" : "None"}`,
      `<b>Details:</b> ${escapeHtml(draft.description)}`,
    ].join("\n"), choices(session, "confirm", ["✅ Submit", "🔄 Start again", "Cancel"]));
  }

  function notLinked(chatId) {
    sessions.delete(chatId);
    return send(chatId, linkHelp, removeKeyboard);
  }

  async function link(chatId, username, code) {
    const name = await db.link(chatId, username, code);
    if (!name) {
      const account = await db.account(chatId);
      return account
        ? send(chatId, `You're already connected as <b>${escapeHtml(account)}</b>, so you don't need a code.\n\nTap <b>📝 New report</b> to begin.`, menu)
        : send(chatId, "❌ That code is wrong or has expired.\n\nCodes work once and last 10 minutes. Choose <b>Get a new code</b> on the website, then send it here.");
    }
    return send(chatId, `✅ <b>Welcome, ${escapeHtml(name)}!</b>\n\nYour Telegram is now connected. Reports you send here also appear in your history on the website.\n\n<b>What would you like to do?</b>\n\n${commandList}`, menu);
  }

  async function submit(chatId, session) {
    let reference;
    try {
      reference = await db.submit(chatId, session.draft);
    } catch (error) {
      if (error.code === "MC001") return notLinked(chatId);
      console.error("Unable to save a Telegram report.", error);
      return send(chatId, "Your report was not confirmed as saved. Press Submit again to retry. It will not be sent twice.");
    }
    sessions.delete(chatId);
    return send(chatId, `✅ <b>Thank you. Your ${session.draft.kind.toLowerCase()} has been submitted.</b>\n\n<b>Reference:</b> <code>${escapeHtml(reference)}</code>\n<b>Status:</b> Submitted\n\nTap <b>📋 My reports</b> any time to check its progress.`, menu);
  }

  function describe(report) {
    return [
      `<b>${escapeHtml(report.title ?? report.category)}</b>`,
      `Status: <b>${escapeHtml(report.status)}</b>`,
      `${escapeHtml(report.kind)} · ${escapeHtml(report.locationAddress ?? "No location")}`,
      `Submitted: ${escapeHtml(formatFeedbackDate(report.submittedAt))}`,
      `Reference: <code>${escapeHtml(report.referenceNumber)}</code>`,
    ].join("\n");
  }

  async function showReports(chatId, reference) {
    sessions.delete(chatId);
    const reports = await db.reports(chatId, reference);
    if (reports.length) return send(chatId, reports.map(describe).join("\n\n"), menu);
    return send(chatId, reference
      ? "No report of yours has that reference number."
      : "You have not submitted any reports yet. Send /report to start one.", menu);
  }

  async function command(chatId, name, argument = "") {
    if (name === "/cancel") {
      sessions.delete(chatId);
      return send(chatId, "Cancelled. Nothing was submitted.", menu);
    }
    if (name === "/help") return send(chatId, helpText, menu);
    if (name === "/myreports") return showReports(chatId);
    if (name === "/track" && argument) return showReports(chatId, argument);

    if (!["/start", "/report", "/track"].includes(name)) return send(chatId, `I don't know that command.\n\n${commandList}`);
    const account = await db.account(chatId);
    if (!account) return notLinked(chatId);
    if (name === "/start") {
      sessions.delete(chatId);
      return send(chatId, `👋 <b>Welcome back, ${escapeHtml(account)}!</b>\n\n<b>What would you like to do?</b>\n\n${commandList}`, menu);
    }
    if (name === "/track") {
      sessions.set(chatId, { step: "track" });
      return send(chatId, "Send the reference number. It starts with CMP-.");
    }
    const session = { draft: { id: randomUUID() } };
    sessions.set(chatId, session);
    return ask(chatId, session, "kind");
  }

  async function onMessage(message) {
    const chatId = message.chat.id;
    const session = sessions.get(chatId);
    const text = message.text?.trim() ?? "";
    if (text.startsWith("/")) {
      const [name, ...rest] = text.split(/\s+/);
      return command(chatId, name.toLowerCase().split("@")[0], rest.join(" "));
    }
    if (Object.hasOwn(menuCommands, text)) return command(chatId, menuCommands[text]);
    if (!session) {
      if (/^[0-9a-f]{10}$/i.test(text)) return link(chatId, message.from?.username ?? null, text);
      return (await db.account(chatId)) ? send(chatId, helpText, menu) : notLinked(chatId);
    }

    const { draft, step } = session;
    if (step === "track" && text) return showReports(chatId, text);
    const point = ["location", "station"].includes(step) && readPoint(message, text);
    if (point) {
      const { longitude, latitude } = point;
      const nearby = findNearby([longitude, latitude], await db.sites());
      if (!nearby) {
        await send(chatId, "That location is more than 1 km from the LRT Mutiara Line, and this bot only handles issues related to the LRT project.\n\nIf the problem is related to the LRT, choose the station nearest to it.", removeKeyboard);
        return ask(chatId, session, "station");
      }
      Object.assign(draft, { longitude, latitude, address: describePlace(nearby) });
      session.shared = true;
      await send(chatId, `📍 Got it, near <b>${escapeHtml(stationName(nearby.station.label))} station</b>.`, removeKeyboard);
      return ask(chatId, session, "description");
    }
    if (step === "location") {
      return text === chooseStation ? ask(chatId, session, "station") : send(chatId, "I couldn't read that as a location. Press Choose a station, share your location from a phone, or paste coordinates such as <code>5.41300, 100.33000</code>.");
    }
    if (step === "photo" && message.photo?.length) {
      draft.photoFileId = message.photo.at(-1).file_id;
      return ask(chatId, session, "confirm");
    }
    if (step === "description") {
      if (!text) return send(chatId, "Please describe it in text first. You can add a photo in the next step.");
      if (text.length > MAX_DESCRIPTION) return send(chatId, `That is too long. Please keep it under ${MAX_DESCRIPTION} characters.`);
      Object.assign(draft, { description: text, title: titleFrom(text) });
      return ask(chatId, session, "photo");
    }
    if (step === "photo") return send(chatId, "Please send a photo, or press Skip photo.");
    return send(chatId, "Please use the buttons above, or /cancel to stop.");
  }

  async function onButton(query) {
    const chatId = query.message.chat.id;
    const session = sessions.get(chatId);
    const [id, step, choice] = (query.data ?? "").split(":");
    if (!session?.draft || session.draft.id !== id || session.step !== step) {
      return send(chatId, "That button is no longer active. Continue with the latest message, or send /report.");
    }
    const { draft } = session;
    if (step === "kind" && kinds[choice]) {
      draft.kind = kinds[choice];
      if (draft.kind === "Complaint") return ask(chatId, session, "category");
      Object.assign(draft, GENERAL_FEEDBACK);
      return ask(chatId, session, "description");
    }
    if (step === "category" && complaintTypes[choice]) {
      draft.category = complaintTypes[choice].value;
      return ask(chatId, session, "location");
    }
    if (step === "description") return ask(chatId, session, "station");
    if (step === "station") {
      const station = stationLocations[choice];
      if (!station) {
        sessions.delete(chatId);
        return send(chatId, "This bot only handles issues near the LRT Mutiara Line, so nothing was submitted. For other problems, please contact your local council.", menu);
      }
      const [longitude, latitude] = station.coordinates.coordinates;
      Object.assign(draft, { longitude, latitude, address: station.label });
      session.shared = false;
      return ask(chatId, session, "description");
    }
    if (step === "photo") return ask(chatId, session, "confirm");
    if (step === "confirm" && choice === "0") return submit(chatId, session);
    if (step === "confirm" && choice === "1") return command(chatId, "/report");
    if (step === "confirm" && choice === "2") return command(chatId, "/cancel");
  }

  return async function handleUpdate(update) {
    const message = update.message ?? update.callback_query?.message;
    if (message?.chat?.type !== "private") return;
    try {
      await (update.callback_query ? onButton(update.callback_query) : onMessage(update.message));
    } catch (error) {
      if (error.code === "MC001") return notLinked(message.chat.id);
      console.error("Unable to handle a Telegram message.", error);
      await send(message.chat.id, "Something went wrong. Please try again in a moment.");
    }
  };
}
