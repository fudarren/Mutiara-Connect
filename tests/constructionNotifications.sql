-- Run against disposable Postgres after the bootstrap and all migrations.
-- Checks that publishing a construction entry notifies residents exactly once.
BEGIN;

INSERT INTO auth.users (id, email) VALUES
    ('31000000-0000-0000-0000-000000000001', 'wants-updates@example.test'),
    ('31000000-0000-0000-0000-000000000002', 'no-updates@example.test'),
    ('31000000-0000-0000-0000-000000000003', 'notify-staff@example.test');
UPDATE public."NotificationPreference" SET "receiveUpdateNotifications" = false
WHERE "userId" = '31000000-0000-0000-0000-000000000002';
UPDATE public."User" SET "userCategory" = 'staff' WHERE "userId" = '31000000-0000-0000-0000-000000000003';
DELETE FROM public."PublicUser" WHERE "userId" = '31000000-0000-0000-0000-000000000003';
INSERT INTO public."AuthorizedStaff" ("staffId", "userId", "staffRole") VALUES
    ('41000000-0000-0000-0000-000000000003', '31000000-0000-0000-0000-000000000003', 'Project officer');
SET CONSTRAINTS ALL IMMEDIATE;
INSERT INTO public."Zone" ("zoneId", "name") VALUES ('51000000-0000-0000-0000-000000000001', 'Notification zone');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '31000000-0000-0000-0000-000000000003', true);
INSERT INTO public."ConstructionUpdate" ("zoneId", "managedByStaffId", "title", "description", "workType",
    "affectedAreas", "startDate", "endDate", "impactLevel", "status", "isPublished", "mapDetails")
VALUES ('51000000-0000-0000-0000-000000000001', '41000000-0000-0000-0000-000000000003', 'Notify draft', 'Night works',
    'Lane Closure', 'Test road', current_date, current_date + 7, 'Moderate', 'Planning', false,
    '{"affectedArea":{"type":"Polygon","coordinates":[[[100.31,5.4],[100.32,5.4],[100.32,5.41],[100.31,5.4]]]}}');
RESET ROLE;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM public."Notification" n JOIN public."ConstructionUpdate" c USING ("updateId") WHERE c."title" = 'Notify draft') THEN
        RAISE EXCEPTION 'A draft sent a notification';
    END IF;
END;
$$;

SET LOCAL ROLE authenticated;
UPDATE public."ConstructionUpdate" SET "isPublished" = true WHERE "title" = 'Notify draft';
UPDATE public."ConstructionUpdate" SET "description" = 'Night works, edited' WHERE "title" = 'Notify draft';
UPDATE public."ConstructionUpdate" SET "isPublished" = false WHERE "title" = 'Notify draft';
UPDATE public."ConstructionUpdate" SET "isPublished" = true WHERE "title" = 'Notify draft';
RESET ROLE;

DO $$
DECLARE note public."Notification";
BEGIN
    SELECT n.* INTO STRICT note FROM public."Notification" n JOIN public."ConstructionUpdate" c USING ("updateId")
    WHERE c."title" = 'Notify draft';
    IF note."type" <> 'Update' OR note."publishedByStaffId" <> '41000000-0000-0000-0000-000000000003'
       OR note."expiresAt" <= now() THEN
        RAISE EXCEPTION 'Notification has the wrong details';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public."UserNotification" WHERE "notificationId" = note."notificationId"
                   AND "userId" = '31000000-0000-0000-0000-000000000001' AND "channel" = 'web') THEN
        RAISE EXCEPTION 'Resident who wants updates was not notified';
    END IF;
    IF EXISTS (SELECT 1 FROM public."UserNotification" WHERE "notificationId" = note."notificationId"
               AND "userId" IN ('31000000-0000-0000-0000-000000000002', '31000000-0000-0000-0000-000000000003')) THEN
        RAISE EXCEPTION 'Notification ignored preferences or went to staff';
    END IF;
EXCEPTION WHEN too_many_rows THEN RAISE EXCEPTION 'Publishing twice sent two notifications';
END;
$$;

-- A resident cannot publish, so cannot trigger a notification.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '31000000-0000-0000-0000-000000000001', true);
DO $$
BEGIN
    UPDATE public."ConstructionUpdate" SET "isPublished" = false WHERE "title" = 'Notify draft';
    IF FOUND THEN RAISE EXCEPTION 'Resident changed a construction entry'; END IF;
END;
$$;
ROLLBACK;
