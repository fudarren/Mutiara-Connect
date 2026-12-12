BEGIN;

ALTER TABLE public."ConstructionUpdate"
    ADD COLUMN "publicSlug" text UNIQUE,
    ADD COLUMN "mapDetails" jsonb,
    ADD COLUMN "archivedAt" timestamptz;

ALTER POLICY published_update_read ON public."ConstructionUpdate" USING ("isPublished" AND "archivedAt" IS NULL);
CREATE POLICY staff_construction_read ON public."ConstructionUpdate" FOR SELECT TO authenticated
USING ((SELECT mutiara_private.can_manage_complaints()));
CREATE POLICY staff_construction_insert ON public."ConstructionUpdate" FOR INSERT TO authenticated
WITH CHECK (
    (SELECT mutiara_private.can_manage_complaints())
    AND "archivedAt" IS NULL
    AND EXISTS (
        SELECT 1 FROM public."AuthorizedStaff" s
        WHERE s."staffId" = "ConstructionUpdate"."managedByStaffId" AND s."userId" = (SELECT auth.uid())
    )
);
CREATE POLICY staff_construction_update ON public."ConstructionUpdate" FOR UPDATE TO authenticated
USING ("archivedAt" IS NULL AND (SELECT mutiara_private.can_manage_complaints()))
WITH CHECK ((SELECT mutiara_private.can_manage_complaints()) AND ("archivedAt" IS NULL OR NOT "isPublished"));

GRANT INSERT ("zoneId", "managedByStaffId", "title", "description", "workType", "affectedAreas",
    "pedestrianAccessInfo", "businessAccessInfo", "startDate", "endDate", "workingHours",
    "impactLevel", "status", "isUrgent", "isPublished", "mapDetails")
ON public."ConstructionUpdate" TO authenticated;
GRANT UPDATE ("zoneId", "title", "description", "workType", "affectedAreas", "pedestrianAccessInfo",
    "businessAccessInfo", "startDate", "endDate", "workingHours", "impactLevel", "status",
    "isUrgent", "isPublished", "mapDetails", "archivedAt")
ON public."ConstructionUpdate" TO authenticated;

ALTER TABLE public."ConstructionUpdate" ADD CONSTRAINT mapped_construction_details CHECK (
    "mapDetails" IS NULL OR (
        btrim("title") <> '' AND btrim("description") <> ''
        AND NULLIF(btrim("affectedAreas"), '') IS NOT NULL
        AND "startDate" IS NOT NULL AND "endDate" IS NOT NULL
        AND ("workType" IN ('Road Closure', 'Lane Closure', 'Construction Zone', 'Pedestrian Diversion', 'Station Works', 'Utility Relocation')) IS TRUE
        AND ("impactLevel" IN ('Low', 'Moderate', 'High')) IS TRUE
        AND "status" IN ('Planning', 'Under construction', 'Completed')
        AND ("mapDetails" #>> '{affectedArea,type}' = 'Polygon') IS TRUE
        AND CASE WHEN jsonb_typeof("mapDetails" #> '{affectedArea,coordinates,0}') = 'array'
            THEN jsonb_array_length("mapDetails" #> '{affectedArea,coordinates,0}') >= 4
            ELSE false END
    )
);

COMMIT;
