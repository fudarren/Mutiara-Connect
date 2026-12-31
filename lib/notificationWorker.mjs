import { notificationClient } from "./notificationClient.mjs";
import { setTimeout as delay } from "node:timers/promises";
import { processAlerts } from "./alertDelivery.mjs";

const client = notificationClient();

console.log("Mutiara notification worker started.");
do {
  try {
    const count = await processAlerts(client);
    if (count) console.log("Processed %d notification jobs.", count);
    if (process.argv.includes("--once")) break;
    await delay(count === 20 ? 1000 : 5000);
  } catch (error) {
    console.error("Notification queue unavailable.", error.code ?? error.name);
    if (process.argv.includes("--once")) {
      process.exitCode = 1;
      break;
    }
    await delay(15000);
  }
} while (true);
