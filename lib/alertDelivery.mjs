// Subscription endpoints originate in browsers and must never allow arbitrary server requests.
function isPushService(endpoint) {
  if (!URL.canParse(endpoint)) return false;
  const url = new URL(endpoint);
  if (url.protocol !== "https:" || url.port || url.username || url.password) return false;
  return ["fcm.googleapis.com", "updates.push.services.mozilla.com", "push.services.mozilla.com",
    "web.push.apple.com", "push.apple.com"].includes(url.hostname)
    || url.hostname.endsWith(".notify.windows.com")
    || url.hostname.endsWith(".push.apple.com");
}

export async function deliverAlert(job, { telegram, push, origin }) {
  const urgent = job.event === "urgent";
  const title = (urgent ? "Urgent alert · " : "") + job.title;
  try {
    if (job.chat) {
      const link = origin ? "\n\n" + new URL(job.href, origin).href : "";
      await telegram("sendMessage", {
        chat_id: job.chat, text: title + "\n" + job.message + link,
        link_preview_options: { is_disabled: true },
      });
    } else {
      if (!isPushService(job.endpoint)) return "failed";
      // Keep report references off shared lock screens.
      const body = job.href.startsWith("/feedback") ? "Open Mutiara Connect to view your report." : job.message.slice(0, 300);
      const payload = JSON.stringify({ id: job.notice, title, body, href: job.href, urgent });
      await push({ endpoint: job.endpoint, keys: job.keys }, payload,
        { TTL: urgent ? 900 : 3600, urgency: urgent ? "high" : "normal", timeout: 10000 });
    }
    return "sent";
  } catch (error) {
    const status = job.chat ? error.code : error.statusCode;
    if (!job.chat && (status === 404 || status === 410)) return "gone";
    if (status >= 400 && status < 500 && status !== 429 && status !== 408) return "failed";
    return "retry";
  }
}

export async function processAlerts(client) {
  const jobs = await client.rpc("claim_alerts", {});
  // Keep messages to the same recipient ordered, while allowing independent devices in parallel.
  const chains = new Map();
  for (const job of jobs) {
    const destination = job.chat ?? job.endpoint;
    const previous = chains.get(destination) ?? Promise.resolve();
    chains.set(destination, previous.then(async () => {
      const result = await deliverAlert(job, client);
      await client.rpc("finish_alert", { p_id: job.id, p_attempt: job.attempt, p_result: result });
    }));
  }
  await Promise.all(chains.values());
  return jobs.length;
}
