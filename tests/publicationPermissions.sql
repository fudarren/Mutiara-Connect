-- Run against disposable Postgres after the bootstrap and all migrations.
BEGIN;

INSERT INTO auth.users (id, email) VALUES
    ('30000000-0000-0000-0000-000000000001', 'publication-resident@example.test'),
    ('30000000-0000-0000-0000-000000000002', 'publication-staff@example.test');
UPDATE public."User" SET "userCategory" = 'staff' WHERE "userId" = '30000000-0000-0000-0000-000000000002';
DELETE FROM public."PublicUser" WHERE "userId" = '30000000-0000-0000-0000-000000000002';
INSERT INTO public."AuthorizedStaff" ("staffId", "userId", "staffRole") VALUES
    ('40000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000002', 'Administrator');
SET CONSTRAINTS ALL IMMEDIATE;
INSERT INTO public."Zone" ("zoneId", "name") VALUES ('50000000-0000-0000-0000-000000000001', 'Testing zone');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000002', true);
SELECT public.publish_web_announcement('A new announcement', 'Access remains open', 'Testing zone', 'Urgent', now() + interval '1 day');
INSERT INTO public."ConstructionUpdate" ("zoneId", "managedByStaffId", "title", "description", "workType",
    "affectedAreas", "startDate", "endDate", "impactLevel", "status", "mapDetails")
VALUES ('50000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000002', 'Road draft', 'Road works',
    'Road Closure', 'Test road', current_date, current_date, 'Moderate', 'Planning',
    '{"affectedArea":{"type":"Polygon","coordinates":[[[100.31,5.4],[100.32,5.4],[100.32,5.41],[100.31,5.4]]]}}');

SET LOCAL ROLE anon;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM public."ConstructionUpdate" WHERE "title" = 'Road draft') THEN
        RAISE EXCEPTION 'Guest sees a draft';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public."Notification" WHERE "title" = 'A new announcement' AND "severity" = 'Urgent') THEN
        RAISE EXCEPTION 'Guest cannot see a public announcement';
    END IF;
END;
$$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000001', true);
DO $$
DECLARE announcement_id uuid;
BEGIN
    SELECT "notificationId" INTO STRICT announcement_id FROM public."Notification" WHERE "title" = 'A new announcement';
    PERFORM public.mark_web_notifications_read(ARRAY[announcement_id]);
    IF NOT EXISTS (SELECT 1 FROM public."UserNotification" WHERE "notificationId" = announcement_id AND "readAt" IS NOT NULL) THEN
        RAISE EXCEPTION 'Read receipt not saved';
    END IF;
    BEGIN
        PERFORM public.publish_web_announcement('Forbidden', 'Body', 'Zone', 'Normal', NULL);
        RAISE EXCEPTION 'Resident published an announcement';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    UPDATE public."ConstructionUpdate" SET "isPublished" = true WHERE "title" = 'Road draft';
    IF FOUND THEN RAISE EXCEPTION 'Resident published a draft'; END IF;
END;
$$;

SELECT set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000002', true);
UPDATE public."ConstructionUpdate" SET "isPublished" = true WHERE "title" = 'Road draft';
SET LOCAL ROLE anon;
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public."ConstructionUpdate" WHERE "title" = 'Road draft') THEN
        RAISE EXCEPTION 'Guest cannot see a published update';
    END IF;
END;
$$;

SET LOCAL ROLE authenticated;
UPDATE public."ConstructionUpdate" SET "isPublished" = false, "archivedAt" = now() WHERE "title" = 'Road draft';
SET LOCAL ROLE anon;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM public."ConstructionUpdate" WHERE "title" = 'Road draft') THEN
        RAISE EXCEPTION 'Guest sees an archived update';
    END IF;
END;
$$;
ROLLBACK;
