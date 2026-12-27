import type { Point, Polygon, Position } from "geojson";
import type { FeedbackCategory, FeedbackKind } from "@/types/feedback";
// The Telegram bot runs this file directly in Node, which needs the ".ts" ending.
import { alignmentSegments, stationLocations } from "./officialMutiara.ts";

/** What residents are asked. Shared by the website form and the Telegram bot so both collect the same report. */
export const reportKinds: { value: FeedbackKind; help: string }[] = [
  { value: "Complaint", help: "report a problem caused by the LRT works, such as an unsafe road or loud noise" },
  { value: "Feedback", help: "share a suggestion, compliment or question" },
];

/** Plain names for residents. "value" is the category stored in the database and shown to staff. */
export const complaintTypes: { emoji: string; label: string; value: FeedbackCategory; help: string; example: string }[] = [
  { emoji: "⚠️", label: "Safety", value: "Safety concern", help: "missing barriers, falling objects, poor lighting", example: "No barrier beside the road near the bus stop. I saw it this morning at 8 am." },
  { emoji: "🚗", label: "Road and traffic", value: "Construction impact", help: "lane closures, traffic jams, damaged road, confusing signs", example: "Big hole in the left lane near the traffic light. It has been there since Monday." },
  { emoji: "🚶", label: "Walkway and access", value: "Accessibility", help: "blocked footpath, no wheelchair access, blocked shop entrance", example: "Footpath in front of the clinic is blocked, so people walk on the road. Seen today at noon." },
  { emoji: "🔊", label: "Noise, dust and pollution", value: "Environmental issue", help: "night noise, dust, dirty water, vibration", example: "Loud drilling behind the flats every night after 11 pm since last week." },
];

export const complaintTips = ["what the problem is", "when you saw it", "a nearby landmark, such as a shop or bus stop"];
export const feedbackExample = "The new walkway signs near KOMTAR are clear and helpful. Please add more at night.";
export const GENERAL_FEEDBACK: { category: FeedbackCategory; address: string } = { category: "General feedback", address: "General (no specific location)" };
export const MAX_DESCRIPTION = 2000;
/** Station positions are approximate, so a tighter limit could turn away real reports. */
export const MAX_DISTANCE_METRES = 1000;

export type StationPlace = { label: string; coordinates: Point };
export type ConstructionSite = { title: string; area: Polygon };
type Near<T> = T & { distance: number };
export type Nearby = { station: Near<StationPlace>; sites: Near<ConstructionSite>[] };

export const stationName = (label: string) => label.replace(/^Near (.+) station$/, "$1");

/** The database needs a title. Residents write only a description, so use how it starts. */
export function titleFrom(description: string) {
  const line = description.split("\n")[0].trim();
  if (line.length <= 60) return line;
  const cut = line.slice(0, 60);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 20 ? cut.lastIndexOf(" ") : 60)}...`;
}

/** The title, unless it was made from the description. Showing both would repeat the same words. */
export function typedTitle({ title, description }: { title: string | null; description: string }) {
  return title && title !== titleFrom(description) ? title : null;
}

/** Distance from a point to a path of [longitude, latitude] positions, on a flat local projection. */
function distanceToPath([lng, lat]: Position, path: Position[]) {
  const metresPerDegree = 111_320;
  const scale = Math.cos((lat * Math.PI) / 180);
  const points = path.map(([x, y]) => [(x - lng) * metresPerDegree * scale, (y - lat) * metresPerDegree]);
  let nearest = Math.hypot(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    const [[ax, ay], [bx, by]] = [points[i - 1], points[i]];
    const [dx, dy] = [bx - ax, by - ay];
    const length = dx * dx + dy * dy;
    const along = length ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length)) : 0;
    nearest = Math.min(nearest, Math.hypot(ax + along * dx, ay + along * dy));
  }
  return nearest;
}

function isInside([lng, lat]: Position, ring: Position[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [[xi, yi], [xj, yj]] = [ring[i], ring[j]];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const byDistance = (a: { distance: number }, b: { distance: number }) => a.distance - b.distance;

/** Returns the nearest station and up to three nearby sites, or null when the point is too far from the project. */
export function findNearby(point: Position, sites: ConstructionSite[] = []): Nearby | null {
  const [station] = stationLocations
    .map((place) => ({ ...place, distance: distanceToPath(point, [place.coordinates.coordinates]) })).sort(byDistance);
  const nearbySites = sites.map((site) => {
    const ring = site.area.coordinates[0];
    return { ...site, distance: isInside(point, ring) ? 0 : distanceToPath(point, ring) };
  }).filter((site) => site.distance <= MAX_DISTANCE_METRES).sort(byDistance).slice(0, 3);
  const toLine = Math.min(station.distance, ...alignmentSegments.map((segment) => distanceToPath(point, segment.coordinates)));
  return toLine <= MAX_DISTANCE_METRES || nearbySites.length ? { station, sites: nearbySites } : null;
}

export function formatDistance(metres: number) {
  return metres < 975 ? `${Math.round(metres / 50) * 50} m` : `${(metres / 1000).toFixed(1)} km`;
}

/** Site titles read "Place: Type of work". Staff see the work nearest to the exact point. */
export function describePlace({ station, sites: [site] }: Nearby) {
  if (!site) return station.label;
  const work = site.title.split(": ").at(-1);
  const where = site.distance < 50 ? `at ${work}` : `${formatDistance(site.distance)} from ${work}`;
  return `${station.label} (${where})`.slice(0, 200);
}
