import { timingSafeEqual } from "node:crypto";
import { notificationClient } from "@/lib/notificationClient.mjs";
import { processAlerts } from "@/lib/alertDelivery.mjs";

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  if (!secret || actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return new Response(null, { status: 401 });
  }
  try {
    const processed = await processAlerts(notificationClient());
    return Response.json({ processed });
  } catch {
    return Response.json({ error: "Notification dispatch unavailable" }, { status: 503 });
  }
}
