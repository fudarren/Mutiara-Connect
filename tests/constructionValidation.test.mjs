import assert from "node:assert/strict";
import test from "node:test";
import { isCalendarDate, isRecordId, toConstructionColumns, validateConstructionInput } from "../lib/constructionValidation.ts";

const zoneId = "50000000-0000-4000-8000-000000000001";
const square = [[100.31, 5.40], [100.32, 5.40], [100.32, 5.41], [100.31, 5.41], [100.31, 5.40]];

function entry(overrides = {}) {
  return {
    zoneId,
    title: "  Lane closure at Jalan Magazine  ",
    description: "One lane closed for piling.",
    workType: "Lane Closure",
    affectedRoads: ["Jalan Magazine", " Lebuh Carnarvon ", ""],
    status: "Under construction",
    impactLevel: "Moderate",
    startDate: "2027-01-05",
    endDate: "2027-02-05",
    isUrgent: false,
    isPublished: true,
    workingHours: "Mon - Sat, 08:00 - 18:00",
    pedestrianAccessInfo: "Footpath open.",
    businessAccessInfo: "Shops open.",
    affectedArea: { type: "Polygon", coordinates: [square] },
    detourRoutes: { type: "MultiLineString", coordinates: [[[100.31, 5.40], [100.33, 5.42]]] },
    pedestrianRoutes: null,
    ...overrides,
  };
}

test("accepts a complete entry and trims text", () => {
  const result = validateConstructionInput(entry());
  assert.equal(result.ok, true);
  assert.equal(result.value.title, "Lane closure at Jalan Magazine");
  assert.deepEqual(result.value.affectedRoads, ["Jalan Magazine", "Lebuh Carnarvon"]);
});

test("drops fields the browser must not set", () => {
  const result = validateConstructionInput(entry({ managedByStaffId: "x", archivedAt: "2027-01-01", publicSlug: "fake", updateId: "y" }));
  assert.equal(result.ok, true);
  const columns = toConstructionColumns(result.value);
  for (const key of ["managedByStaffId", "archivedAt", "publicSlug", "updateId"]) assert.equal(key in columns, false, key);
  assert.equal(columns.affectedAreas, "Jalan Magazine, Lebuh Carnarvon");
  assert.equal(columns.mapDetails.affectedArea.type, "Polygon");
});

test("reports required fields with the form's field names", () => {
  const result = validateConstructionInput(entry({ zoneId: "", title: " ", description: "", affectedRoads: [" "] }));
  assert.equal(result.ok, false);
  assert.deepEqual(Object.keys(result.errors).sort(), ["description", "roads", "title", "zone"]);
});

test("rejects values outside the allowed lists", () => {
  const result = validateConstructionInput(entry({ workType: "Bridge", status: "Active", impactLevel: "Extreme" }));
  assert.equal(result.ok, false);
  assert.ok(result.errors.workType && result.errors.status && result.errors.impactLevel);
});

test("rejects impossible or reversed dates", () => {
  assert.equal(validateConstructionInput(entry({ startDate: "2027-02-30" })).errors.startDate, "Choose a valid start date.");
  assert.equal(validateConstructionInput(entry({ endDate: "2027-01-01" })).errors.endDate, "End date cannot be before the start date.");
  assert.equal(isCalendarDate("2028-02-29"), true);
  assert.equal(isCalendarDate("2027-13-01"), false);
});

test("enforces length limits", () => {
  const result = validateConstructionInput(entry({ title: "x".repeat(121), workingHours: "y".repeat(121) }));
  assert.ok(result.errors.title && result.errors.workingHours);
});

test("requires a closed affected area inside Penang", () => {
  const open = [[100.31, 5.40], [100.32, 5.40], [100.32, 5.41], [100.31, 5.41]];
  assert.match(validateConstructionInput(entry({ affectedArea: { type: "Polygon", coordinates: [open] } })).errors.area, /closed shape/);
  const kualaLumpur = square.map(() => [101.69, 3.14]);
  assert.match(validateConstructionInput(entry({ affectedArea: { type: "Polygon", coordinates: [kualaLumpur] } })).errors.area, /in Penang/);
  assert.match(validateConstructionInput(entry({ affectedArea: { type: "Point", coordinates: [100.31, 5.4] } })).errors.area, /Mark the affected area/);
});

test("checks optional routes", () => {
  assert.match(validateConstructionInput(entry({ detourRoutes: { type: "MultiLineString", coordinates: [[[100.31, 5.4]]] } })).errors.detour, /at least 2 points/);
  assert.match(validateConstructionInput(entry({ pedestrianRoutes: { type: "MultiLineString", coordinates: [[[100.31, 5.4], ["a", 5.4]]] } })).errors.pedestrian, /in Penang/);
});

test("rejects a source link that is not a web address", () => {
  const source = { name: "MRT Corp", url: "javascript:alert(1)", noticeId: "TA1", reviewedOn: "2026-12-01" };
  assert.equal(validateConstructionInput(entry({ source })).ok, false);
  assert.equal(validateConstructionInput(entry({ source: { ...source, url: "https://example.com/notice" } })).ok, true);
});

test("rejects a body that is not an object", () => {
  for (const body of [null, "text", [entry()]]) assert.equal(validateConstructionInput(body).ok, false);
  assert.equal(isRecordId(zoneId), true);
  assert.equal(isRecordId("1 OR 1=1"), false);
});
