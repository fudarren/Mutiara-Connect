/**
 * Validation rules for a construction entry sent by staff.
 * The API routes run these on the server before anything is written; the
 * database CHECK constraint and row-level security still apply afterwards.
 * Kept free of runtime imports so plain Node tests can load it.
 */
import type { MultiLineString, Polygon, Position } from "geojson";
import type { ConstructionUpdate, ImpactLevel, NewsStatus, WorkType } from "../types";

export const WORK_TYPES: readonly WorkType[] = ["Road Closure", "Lane Closure", "Construction Zone", "Pedestrian Diversion", "Station Works", "Utility Relocation"];
export const IMPACT_LEVELS: readonly ImpactLevel[] = ["Low", "Moderate", "High"];
export const PROGRESS_STATUSES: readonly NewsStatus[] = ["Planning", "Under construction", "Completed"];
const TRAFFIC_RESTRICTIONS = ["partial", "full", "diversion"] as const;

/** Rough box around Penang Island and Seberang Perai; points outside it are typing or clicking mistakes. */
export const PENANG_BOUNDS = { minLng: 100.1, maxLng: 100.6, minLat: 5.1, maxLat: 5.6 };

export const LIMITS = {
  title: 120,
  description: 2000,
  road: 100,
  roads: 20,
  roadsText: 500,
  workingHours: 120,
  accessInfo: 1000,
  points: 200,
  lines: 10,
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type MapDetails = Pick<ConstructionUpdate, "affectedArea" | "detourRoutes" | "pedestrianRoutes" | "source" | "impactBasis" | "trafficRestriction" | "geometryAccuracy">;

/** What the browser sends. Server-owned fields (record ID, staff ID, slug, archive date) are never accepted. */
export type ConstructionInput = Pick<ConstructionUpdate,
  "title" | "description" | "workType" | "affectedRoads" | "status" | "impactLevel" | "startDate" | "endDate" |
  "isUrgent" | "isPublished" | "workingHours" | "pedestrianAccessInfo" | "businessAccessInfo"> & MapDetails & { zoneId: string };

/** Keys match the field names used by UpdateForm so messages appear next to the right input. */
export type FieldErrors = Record<string, string>;

export type ValidationResult = { ok: true; value: ConstructionInput } | { ok: false; errors: FieldErrors };

export function isRecordId(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function inPenang(point: unknown): point is Position {
  if (!Array.isArray(point) || point.length !== 2) return false;
  const [lng, lat] = point;
  return typeof lng === "number" && typeof lat === "number" && Number.isFinite(lng) && Number.isFinite(lat)
    && lng >= PENANG_BOUNDS.minLng && lng <= PENANG_BOUNDS.maxLng && lat >= PENANG_BOUNDS.minLat && lat <= PENANG_BOUNDS.maxLat;
}

function text(input: Record<string, unknown>, key: string, max: number, errors: FieldErrors, label: string, required = false) {
  const value = input[key];
  if (value === undefined || value === null) {
    if (required) errors[key] = `Enter ${label}.`;
    return "";
  }
  if (typeof value !== "string") {
    errors[key] = `${label[0].toUpperCase()}${label.slice(1)} must be text.`;
    return "";
  }
  const trimmed = value.trim();
  if (required && !trimmed) errors[key] = `Enter ${label}.`;
  else if (trimmed.length > max) errors[key] = `Keep ${label} to ${max} characters or fewer.`;
  return trimmed;
}

function oneOf<T extends string>(value: unknown, options: readonly T[]): value is T {
  return typeof value === "string" && (options as readonly string[]).includes(value);
}

export function validatePolygon(value: unknown): string | null {
  if (!isRecord(value) || value.type !== "Polygon" || !Array.isArray(value.coordinates) || value.coordinates.length !== 1) {
    return "Mark the affected area on the map.";
  }
  const ring: unknown = value.coordinates[0];
  if (!Array.isArray(ring) || ring.length < 4) return "Mark the affected area on the map with at least 3 points.";
  if (ring.length > LIMITS.points + 1) return `The affected area can have at most ${LIMITS.points} points.`;
  if (!ring.every(inPenang)) return "Every point of the affected area must be in Penang.";
  const first = ring[0] as Position;
  const last = ring[ring.length - 1] as Position;
  if (first[0] !== last[0] || first[1] !== last[1]) return "The affected area must be a closed shape.";
  return null;
}

export function validateLines(value: unknown, label: string): string | null {
  if (value === null || value === undefined) return null;
  if (!isRecord(value) || value.type !== "MultiLineString" || !Array.isArray(value.coordinates)) return `The ${label} is not a valid route.`;
  if (value.coordinates.length < 1 || value.coordinates.length > LIMITS.lines) return `The ${label} must have between 1 and ${LIMITS.lines} lines.`;
  for (const line of value.coordinates as unknown[]) {
    if (!Array.isArray(line) || line.length < 2) return `A ${label} needs at least 2 points (or clear it).`;
    if (line.length > LIMITS.points) return `A ${label} can have at most ${LIMITS.points} points.`;
    if (!line.every(inPenang)) return `Every point of the ${label} must be in Penang.`;
  }
  return null;
}

function validateSource(value: unknown): ConstructionUpdate["source"] | null | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isRecord(value)) return null;
  const { name, url, noticeId, publishedOn, reviewedOn, locallyEdited } = value;
  const shortText = (v: unknown) => typeof v === "string" && v.trim().length > 0 && v.length <= 300;
  if (!shortText(name) || !shortText(noticeId) || !isCalendarDate(reviewedOn)) return null;
  if (typeof url !== "string" || !/^https?:\/\/[^\s]+$/i.test(url) || url.length > 500) return null;
  if (publishedOn !== undefined && !isCalendarDate(publishedOn)) return null;
  if (locallyEdited !== undefined && typeof locallyEdited !== "boolean") return null;
  return {
    name: name as string, url, noticeId: noticeId as string, reviewedOn: reviewedOn as string,
    ...(publishedOn === undefined ? {} : { publishedOn: publishedOn as string }),
    ...(locallyEdited === undefined ? {} : { locallyEdited }),
  };
}

/**
 * Checks every field and returns either a clean copy containing only the allowed
 * fields, or one message per invalid field.
 */
export function validateConstructionInput(input: unknown): ValidationResult {
  if (!isRecord(input)) return { ok: false, errors: { form: "The request body must be a JSON object." } };
  const errors: FieldErrors = {};

  const zoneId = isRecordId(input.zoneId) ? input.zoneId : "";
  if (!zoneId) errors.zone = "Choose a zone.";

  const title = text(input, "title", LIMITS.title, errors, "a title", true);
  const description = text(input, "description", LIMITS.description, errors, "a short description", true);
  const workingHours = text(input, "workingHours", LIMITS.workingHours, errors, "the working hours");
  const pedestrianAccessInfo = text(input, "pedestrianAccessInfo", LIMITS.accessInfo, errors, "the pedestrian access information");
  const businessAccessInfo = text(input, "businessAccessInfo", LIMITS.accessInfo, errors, "the business access information");

  if (!oneOf(input.workType, WORK_TYPES)) errors.workType = "Choose a work type from the list.";
  if (!oneOf(input.status, PROGRESS_STATUSES)) errors.status = "Choose a progress status from the list.";
  if (!oneOf(input.impactLevel, IMPACT_LEVELS)) errors.impactLevel = "Choose an impact level from the list.";

  let affectedRoads: string[] = [];
  if (!Array.isArray(input.affectedRoads) || !input.affectedRoads.every((road) => typeof road === "string")) {
    errors.roads = "Enter at least one affected road (separate with commas).";
  } else {
    affectedRoads = (input.affectedRoads as string[]).map((road) => road.trim()).filter(Boolean);
    if (affectedRoads.length === 0) errors.roads = "Enter at least one affected road (separate with commas).";
    else if (affectedRoads.length > LIMITS.roads) errors.roads = `List at most ${LIMITS.roads} affected roads.`;
    else if (affectedRoads.some((road) => road.length > LIMITS.road) || affectedRoads.join(", ").length > LIMITS.roadsText) {
      errors.roads = `Keep each road name to ${LIMITS.road} characters and the whole list to ${LIMITS.roadsText}.`;
    }
  }

  const startDate = isCalendarDate(input.startDate) ? input.startDate : "";
  const endDate = isCalendarDate(input.endDate) ? input.endDate : "";
  if (!startDate) errors.startDate = "Choose a valid start date.";
  if (!endDate) errors.endDate = "Choose a valid end date.";
  else if (startDate && endDate < startDate) errors.endDate = "End date cannot be before the start date.";

  if (typeof input.isUrgent !== "boolean") errors.isUrgent = "Say whether the entry is urgent.";
  if (typeof input.isPublished !== "boolean") errors.isPublished = "Say whether the entry is published.";

  const areaError = validatePolygon(input.affectedArea);
  if (areaError) errors.area = areaError;
  const detourError = validateLines(input.detourRoutes, "detour route");
  if (detourError) errors.detour = detourError;
  const pedestrianError = validateLines(input.pedestrianRoutes, "pedestrian diversion");
  if (pedestrianError) errors.pedestrian = pedestrianError;

  const source = validateSource(input.source);
  if (source === null) errors.form = "The source notice details are not valid.";
  if (input.impactBasis !== undefined && input.impactBasis !== null && input.impactBasis !== "team-assessed") errors.impactLevel = "The impact basis is not valid.";
  if (input.trafficRestriction !== undefined && input.trafficRestriction !== null && !oneOf(input.trafficRestriction, TRAFFIC_RESTRICTIONS)) errors.workType = "The traffic restriction is not valid.";
  if (input.geometryAccuracy !== undefined && input.geometryAccuracy !== null && input.geometryAccuracy !== "approximate") errors.area = "The map accuracy value is not valid.";

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      zoneId, title, description, workingHours, pedestrianAccessInfo, businessAccessInfo, affectedRoads, startDate, endDate,
      workType: input.workType as WorkType,
      status: input.status as NewsStatus,
      impactLevel: input.impactLevel as ImpactLevel,
      isUrgent: input.isUrgent as boolean,
      isPublished: input.isPublished as boolean,
      affectedArea: input.affectedArea as Polygon,
      detourRoutes: (input.detourRoutes ?? null) as MultiLineString | null,
      pedestrianRoutes: (input.pedestrianRoutes ?? null) as MultiLineString | null,
      ...(source ? { source } : {}),
      ...(input.impactBasis === "team-assessed" ? { impactBasis: "team-assessed" as const } : {}),
      ...(oneOf(input.trafficRestriction, TRAFFIC_RESTRICTIONS) ? { trafficRestriction: input.trafficRestriction } : {}),
      ...(input.geometryAccuracy === "approximate" ? { geometryAccuracy: "approximate" as const } : {}),
    },
  };
}

/** Database columns for a validated entry. `affectedAreas` stays text because notifications and the Telegram bot read it. */
export function toConstructionColumns(value: ConstructionInput) {
  const { affectedArea, detourRoutes, pedestrianRoutes, source, impactBasis, trafficRestriction, geometryAccuracy } = value;
  return {
    zoneId: value.zoneId,
    title: value.title,
    description: value.description,
    workType: value.workType,
    affectedAreas: value.affectedRoads.join(", "),
    status: value.status,
    impactLevel: value.impactLevel,
    startDate: value.startDate,
    endDate: value.endDate,
    isUrgent: value.isUrgent,
    isPublished: value.isPublished,
    workingHours: value.workingHours,
    pedestrianAccessInfo: value.pedestrianAccessInfo,
    businessAccessInfo: value.businessAccessInfo,
    mapDetails: { affectedArea, detourRoutes, pedestrianRoutes, source, impactBasis, trafficRestriction, geometryAccuracy },
  };
}
