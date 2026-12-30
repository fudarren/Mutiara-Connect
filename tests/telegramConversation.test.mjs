import assert from "node:assert/strict";
import test from "node:test";
import { complaintTypes, findNearby, formatDistance } from "../lib/reporting.ts";
import { feedbackCategories } from "../lib/feedback.ts";
import { createConversation } from "../lib/telegram-bot/conversation.mjs";

function setup(overrides = {}) {
  const sent = [];
  const saved = [];
  const db = {
    account: async () => "Aina",
    link: async (_chat, _username, code) => (code === "ABCDEF0123" ? "Aina" : null),
    reports: async () => [],
    sites: async () => [{ title: "Sungai Pinang: Utility works", area: { type: "Polygon", coordinates: [[[100.329, 5.3956], [100.331, 5.3956], [100.331, 5.3984], [100.329, 5.3984], [100.329, 5.3956]]] } }],
    submit: async (_chat, draft) => { saved.push({ ...draft }); return "CMP-1"; },
    ...overrides,
  };
  const handle = createConversation({ db, send: async (_chat, text, markup) => { sent.push({ text, markup }); } });
  const chat = { id: 7, type: "private" };
  return {
    sent, saved,
    say: (text) => handle({ message: { chat, from: {}, text } }),
    message: (fields) => handle({ message: { chat, from: {}, ...fields } }),
    press: (label, from = sent.at(-1)) => handle({
      callback_query: { message: { chat }, data: from.markup.inline_keyboard.flat().find((button) => button.text === label).callback_data },
    }),
  };
}

async function fillReport(bot) {
  await bot.say("/report");
  await bot.press("Complaint");
  await bot.press("⚠️ Safety");
  await bot.say("🚉 Choose a station");
  await bot.press("East Jelutong");
  await bot.say("Loose <barrier> beside the road near the bus stop, and cars pass very close");
}

test("a complete report is saved with its photo and location", async () => {
  const bot = setup();
  await fillReport(bot);
  await bot.message({ photo: [{ file_id: "small" }, { file_id: "large" }] });
  assert.match(bot.sent.at(-1).text, /Loose &lt;barrier&gt;/);
  await bot.press("✅ Submit");
  const [{ id, ...report }] = bot.saved;
  assert.ok(id);
  assert.deepEqual(report, {
    kind: "Complaint", category: "Safety concern", address: "Near East Jelutong station", longitude: 100.322, latitude: 5.387,
    title: "Loose <barrier> beside the road near the bus stop, and cars...",
    description: "Loose <barrier> beside the road near the bus stop, and cars pass very close", photoFileId: "large",
  });
  assert.match(bot.sent.at(-1).text, /CMP-1/);
});

async function reachLocation(bot) {
  await bot.say("/report");
  await bot.press("Complaint");
  await bot.press("🚶 Walkway and access");
}

test("a shared location suggests the nearest places and keeps the exact point", async () => {
  const bot = setup();
  await reachLocation(bot);
  await bot.message({ location: { latitude: 5.397, longitude: 100.33 } });
  assert.deepEqual(bot.sent.at(-2).markup, { remove_keyboard: true });
  assert.match(bot.sent.at(-2).text, /near <b>Sungai Pinang station/);
  await bot.say("Details");
  await bot.press("Skip photo");
  await bot.press("✅ Submit");
  const { address, latitude, longitude } = bot.saved[0];
  assert.deepEqual({ address, latitude, longitude }, { address: "Near Sungai Pinang station (at Utility works)", latitude: 5.397, longitude: 100.33 });
});

test("a location far from the line is refused, but a station can still be chosen", async () => {
  const bot = setup();
  await reachLocation(bot);
  await bot.message({ location: { latitude: 3.139, longitude: 101.6869 } });
  assert.match(bot.sent.at(-2).text, /more than 1 km/);
  await bot.press("KOMTAR");
  assert.match(bot.sent.at(-1).text, /What happened|What would you like to tell us/);

  await reachLocation(bot);
  await bot.say("12 Jalan Burma");
  assert.match(bot.sent.at(-1).text, /couldn't read that as a location/);
  await bot.say("🚉 Choose a station");
  await bot.press("Not near any station");
  assert.match(bot.sent.at(-1).text, /nothing was submitted/);
  assert.equal(bot.saved.length, 0);
});

test("pasted coordinates work, and a location can be sent while the station list is open", async () => {
  const bot = setup();
  await reachLocation(bot);
  await bot.say("5.39700, 100.33000");
  assert.match(bot.sent.at(-1).text, /What happened/);
  await bot.press("🚉 Wrong place? Choose a station");
  assert.match(bot.sent.at(-1).text, /Choose the nearest/);
  await bot.message({ location: { latitude: 5.413, longitude: 100.33 } });
  assert.match(bot.sent.at(-2).text, /near <b>KOMTAR station/);
  assert.match(bot.sent.at(-1).text, /What happened|What would you like to tell us/);
});

test("the report can be started again from the review step", async () => {
  const bot = setup();
  await fillReport(bot);
  await bot.press("Skip photo");
  assert.match(bot.sent.at(-1).text, /Step 6 of 6/);
  await bot.press("🔄 Start again");
  assert.match(bot.sent.at(-1).text, /What would you like to send/);
  assert.equal(bot.saved.length, 0);
});

test("feedback skips the type and location, and is saved as general feedback", async () => {
  const bot = setup();
  await bot.say("/report");
  await bot.press("Feedback");
  assert.match(bot.sent.at(-1).text, /Step 2 of 4.*What would you like to tell us/s);
  await bot.say("Great signs");
  await bot.press("Skip photo");
  assert.doesNotMatch(bot.sent.at(-1).text, /Location|Type/);
  await bot.press("✅ Submit");
  const { kind, category, title } = bot.saved[0];
  assert.deepEqual({ kind, category, title }, { kind: "Feedback", category: "General feedback", title: "Great signs" });
});

test("each complaint type is explained, saved under a known category and has its own example", async () => {
  for (const type of complaintTypes) {
    assert.ok(feedbackCategories.includes(type.value));
    const bot = setup();
    await bot.say("/report");
    await bot.press("Complaint");
    assert.ok(bot.sent.at(-1).text.includes(type.help));
    await bot.press(`${type.emoji} ${type.label}`);
    await bot.say("🚉 Choose a station");
    await bot.press("KOMTAR");
    assert.ok(bot.sent.at(-1).text.includes(type.example));
  }
});

test("distance is measured to stations, sites and the line between stations", () => {
  assert.equal(findNearby([100.33, 5.413]).station.label, "Near KOMTAR station");
  assert.ok(findNearby([100.351, 5.4035]), "the sea crossing is on the line");
  assert.ok(findNearby([100.338, 5.413]), "about 750 m from Macallum");
  assert.equal(findNearby([100.27, 5.42]), null);
  assert.equal(formatDistance(312), "300 m");
  assert.equal(formatDistance(1140), "1.1 km");
});

test("a failed submission can be retried with the same ID", async () => {
  const ids = [];
  const bot = setup({ submit: async (_chat, draft) => { ids.push(draft.id); if (ids.length === 1) throw new Error("offline"); return "CMP-2"; } });
  await fillReport(bot);
  await bot.press("Skip photo");
  const confirmation = bot.sent.at(-1);
  await bot.press("✅ Submit", confirmation);
  assert.match(bot.sent.at(-1).text, /Submit again/);
  await bot.press("✅ Submit", confirmation);
  assert.equal(ids[0], ids[1]);
  await bot.press("✅ Submit", confirmation);
  assert.equal(ids.length, 2);
});

test("unlinked chats cannot start a report but can link with a code", async () => {
  const bot = setup({ account: async () => null });
  await bot.say("/start");
  assert.match(bot.sent.at(-1).text, /enter your code/);
  await bot.say("/report");
  assert.match(bot.sent.at(-1).text, /enter your code/);
  await bot.say("0000000000");
  assert.match(bot.sent.at(-1).text, /wrong or has expired/);
  await bot.say("ABCDEF0123");
  assert.match(bot.sent.at(-1).text, /Welcome, Aina/);
});

test("a connected resident who sends a used code is told they are already connected", async () => {
  const bot = setup();
  await bot.say("6F96CCC2FB");
  assert.match(bot.sent.at(-1).text, /already connected as <b>Aina/);
});

test("menu buttons work like their commands", async () => {
  const bot = setup();
  await bot.say("/start");
  assert.match(bot.sent.at(-1).text, /Welcome back, Aina/);
  await bot.say("📝 New report");
  assert.match(bot.sent.at(-1).text, /What would you like to send/);
});

test("old buttons and long text do not change the draft", async () => {
  const bot = setup();
  await bot.say("/report");
  const old = bot.sent.at(-1);
  await bot.say("/report");
  await bot.press("Feedback", old);
  assert.match(bot.sent.at(-1).text, /no longer active/);
  await fillReport(bot);
  await bot.say("/cancel");
  await bot.say("/report");
  await bot.press("Complaint");
  await bot.press("🚶 Walkway and access");
  await bot.say("🚉 Choose a station");
  await bot.press("SPICE");
  await bot.say("x".repeat(2001));
  assert.match(bot.sent.at(-1).text, /too long/);
  assert.equal(bot.saved.length, 0);
});
