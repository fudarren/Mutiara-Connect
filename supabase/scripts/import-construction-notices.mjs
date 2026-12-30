import { constructionNotices } from "../../lib/constructionNotices.ts";

const staffEmail = process.argv[2]?.trim().toLowerCase();
if (!staffEmail || !/^[^@\s]+@[^@\s]+$/.test(staffEmail)) {
  console.error("Usage: node supabase/scripts/import-construction-notices.mjs <active-administrator-email>");
  process.exit(1);
}

const zones = {
  sectionA: "Section A (Komtar - Jelutong)",
  southern: "Southern Corridor (Gelugor - Bayan Lepas)",
  waterfront: "Mainland & Waterfront (Macallum - Penang Sentral)",
};
const noticeZones = {
  "mrt-ta01814": zones.southern,
  "mrt-ta01809": zones.southern,
  "mrt-ta01807": zones.sectionA,
  "mrt-komtar-20261028": zones.sectionA,
  "mrt-ta01571": zones.southern,
};
const quote = (value) => value === null || value === undefined ? "NULL" : `'${String(value).replaceAll("'", "''")}'`;
const inserts = constructionNotices.map((notice) => {
  const zone = noticeZones[notice.updateId];
  if (!zone || !notice.source || !notice.isPublished) throw new Error(`Review notice before import: ${notice.updateId}`);
  const { affectedArea, detourRoutes, pedestrianRoutes, impactBasis, trafficRestriction, geometryAccuracy, source } = notice;
  const mapDetails = { affectedArea, detourRoutes, pedestrianRoutes, impactBasis, trafficRestriction, geometryAccuracy, source };
  const fields = [
    notice.updateId, notice.title, notice.description, notice.workType, notice.affectedRoads.join(", "),
    notice.pedestrianAccessInfo, notice.businessAccessInfo, notice.startDate, notice.endDate,
    notice.workingHours, notice.impactLevel, notice.status,
  ].map(quote);
  return `((SELECT "zoneId" FROM public."Zone" WHERE "name" = ${quote(zone)} ORDER BY "zoneId" LIMIT 1), publisher, ${fields.join(", ")}, ${notice.isUrgent}, true, ${quote(notice.lastUpdated)}, ${quote(JSON.stringify(mapDetails))}::jsonb)`;
});

console.log(`BEGIN;
SET LOCAL lock_timeout = '5s';
DO $import$
DECLARE publisher uuid;
BEGIN
    SELECT s."staffId" INTO STRICT publisher FROM public."AuthorizedStaff" s
    JOIN public."User" u USING ("userId")
    WHERE lower(u."email") = ${quote(staffEmail)} AND u."isActive"
      AND u."userCategory" = 'staff' AND s."staffRole" = 'Administrator';

    INSERT INTO public."Zone" ("name")
    SELECT requested.name FROM (VALUES ${Object.values(zones).map((name) => `(${quote(name)})`).join(", ")}) AS requested(name)
    WHERE NOT EXISTS (SELECT 1 FROM public."Zone" z WHERE z."name" = requested.name);

    INSERT INTO public."ConstructionUpdate" ("zoneId", "managedByStaffId", "publicSlug", "title", "description", "workType",
        "affectedAreas", "pedestrianAccessInfo", "businessAccessInfo", "startDate", "endDate", "workingHours",
        "impactLevel", "status", "isUrgent", "isPublished", "lastUpdated", "mapDetails")
    VALUES
        ${inserts.join(",\n        ")}
    ON CONFLICT ("publicSlug") DO NOTHING;
END;
$import$;
COMMIT;`);
