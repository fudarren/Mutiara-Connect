-- Run against disposable Postgres after the bootstrap and all migrations.
-- Checks that publishing a construction entry notifies residents exactly once.
BEGIN;

INSERT INTO auth.users (id, email) VALUES
    ('31000000-0000-0000-0000-000000000004', 'web-off@example.test'),
    ('31000000-0000-0000-0000-000000000005', 'inactive@example.test'),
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
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM public."Notification" n JOIN public."ConstructionUpdate" c USING ("updateId")
                   WHERE c."title" = 'Notify draft' AND n."title" = c."title" AND n."message" = 'Night works'
                     AND n."severity" = 'Normal' AND n."publishedAt" <= now() AND n."expiresAt" > now()) THEN
        RAISE EXCEPTION 'First publication did not immediately generate a visible update';
    END IF;
END;
$$;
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

-- Direct publication on the final day still sends an urgent alert.
-- The resident who opted out of routine updates still wants urgent alerts.
UPDATE public."NotificationPreference" SET "receiveUrgentAlerts" = false
WHERE "userId" = '31000000-0000-0000-0000-000000000001';
UPDATE public."NotificationPreference" SET "webEnabled" = false
WHERE "userId" = '31000000-0000-0000-0000-000000000004';
UPDATE public."User" SET "isActive" = false WHERE "userId" = '31000000-0000-0000-0000-000000000005';

SET LOCAL ROLE authenticated;
INSERT INTO public."ConstructionUpdate" ("zoneId", "managedByStaffId", "title", "description", "workType",
    "affectedAreas", "startDate", "endDate", "impactLevel", "status", "isPublished", "isUrgent", "mapDetails")
SELECT "zoneId", "managedByStaffId", label, 'Emergency repairs', "workType", "affectedAreas",
    day_end - 1, day_end, "impactLevel", "status", true, true, "mapDetails"
FROM public."ConstructionUpdate"
CROSS JOIN (VALUES
    ('Urgent today', (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date),
    ('Ended yesterday', (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date - 1)
) AS cases(label, day_end)
WHERE "title" = 'Notify draft';
RESET ROLE;

DO $$
DECLARE note public."Notification";
BEGIN
    IF EXISTS (SELECT FROM public."Notification" JOIN public."ConstructionUpdate" c USING ("updateId")
               WHERE c."title" = 'Ended yesterday') THEN
        RAISE EXCEPTION 'Ended work generated a notification';
    END IF;
    SELECT n.* INTO STRICT note FROM public."Notification" n JOIN public."ConstructionUpdate" c USING ("updateId")
    WHERE c."title" = 'Urgent today';
    IF note."type" <> 'Urgent alert' OR note."severity" IS DISTINCT FROM 'Urgent'
       OR note."title" <> 'Urgent today' OR note."message" <> 'Emergency repairs'
       OR note."affectedArea" IS DISTINCT FROM 'Test road'
       OR note."expiresAt" IS DISTINCT FROM
          (((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date + 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur') THEN
        RAISE EXCEPTION 'Incorrect urgent alert content or expiry';
    END IF;
    IF EXISTS (SELECT FROM public."UserNotification" WHERE "notificationId" = note."notificationId"
               AND "userId" IN ('31000000-0000-0000-0000-000000000001', '31000000-0000-0000-0000-000000000003',
                                '31000000-0000-0000-0000-000000000004', '31000000-0000-0000-0000-000000000005')) THEN
        RAISE EXCEPTION 'Urgent alert sent to an ineligible account';
    END IF;
END;
$$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '31000000-0000-0000-0000-000000000002', true);
DO $$
DECLARE alert_id uuid;
BEGIN
    SELECT d."notificationId" INTO STRICT alert_id
    FROM public."UserNotification" d JOIN public."Notification" n USING ("notificationId")
    WHERE n."title" = 'Urgent today' AND d."userId" = auth.uid() AND d."channel" = 'web'
      AND d."deliveryStatus" = 'Delivered' AND d."deliveredAt" IS NOT NULL AND d."readAt" IS NULL;
    PERFORM public.mark_web_notifications_read(ARRAY[alert_id]);
    IF NOT EXISTS (SELECT FROM public."UserNotification" WHERE "notificationId" = alert_id
                   AND "userId" = auth.uid() AND "channel" = 'web' AND "readAt" IS NOT NULL) THEN
        RAISE EXCEPTION 'Urgent alert was not marked read';
    END IF;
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
