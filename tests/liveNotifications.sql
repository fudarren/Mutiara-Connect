BEGIN;
INSERT INTO mutiara_private."TelegramBotSecret" VALUES (encode(sha256('worker-test'), 'hex'));
INSERT INTO auth.users(id,email) VALUES
 ('81000000-0000-0000-0000-000000000001','resident@example.test'),
 ('81000000-0000-0000-0000-000000000002','other@example.test'),
 ('81000000-0000-0000-0000-000000000003','staff@example.test');
UPDATE public."User" SET "userCategory"='staff' WHERE "email"='staff@example.test';
DELETE FROM public."PublicUser" WHERE "userId"='81000000-0000-0000-0000-000000000003';
INSERT INTO public."AuthorizedStaff" ("userId","staffRole")
VALUES ('81000000-0000-0000-0000-000000000003','Administrator');
INSERT INTO public."Zone" ("name") VALUES ('Test');
UPDATE public."User" SET "isTelegramLinked"=true, "telegramChatId"=111 WHERE "email"='resident@example.test';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','81000000-0000-0000-0000-000000000001',true);
UPDATE public."NotificationPreference" SET "telegramAlerts"=true,"quietHours"=false;
SELECT public.set_push_device('https://fcm.googleapis.com/test',jsonb_build_object('auth',repeat('A',22),'p256dh',repeat('B',87)));
INSERT INTO public."Complaint" ("category","description") VALUES ('Safety concern','Test');
RESET ROLE;
UPDATE public."Complaint" SET "status"='In progress';
UPDATE public."Complaint" SET "status"='In progress';
UPDATE public."Complaint" SET "status"='Resolved';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','81000000-0000-0000-0000-000000000002',true);
DO $$ BEGIN
    IF EXISTS (SELECT FROM public."Notification") THEN RAISE EXCEPTION 'Private report leaked'; END IF;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','81000000-0000-0000-0000-000000000003',true);
INSERT INTO public."ConstructionUpdate" ("zoneId","managedByStaffId","title","description","status",
    "affectedAreas","workType","impactLevel","isPublished","mapDetails","startDate","endDate")
SELECT "zoneId","staffId",'Site','Test','Planning','Test road','Road Closure','Moderate',true,
    '{"affectedArea":{"type":"Polygon","coordinates":[[[100,5],[101,5],[101,6],[100,5]]]}}',current_date,current_date+3
FROM public."Zone" CROSS JOIN public."AuthorizedStaff";
UPDATE public."ConstructionUpdate" SET "endDate"=current_date+4;
UPDATE public."ConstructionUpdate" SET "status"='Completed';
SELECT public.publish_web_announcement('Routine','Test','Test','Normal',NULL);
SELECT public.publish_web_announcement('Urgent','Test','Test','Urgent',NULL);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','81000000-0000-0000-0000-000000000001',true);
DO $$ DECLARE note uuid;
BEGIN
    SELECT "notificationId" INTO STRICT note FROM public."Notification" WHERE event='announcement';
    PERFORM public.set_web_notification_removed(note,true);
    IF NOT EXISTS (SELECT FROM public."UserNotification" WHERE "notificationId"=note
        AND "removedAt" IS NOT NULL AND "readAt" IS NULL) THEN RAISE EXCEPTION 'Removal lost unread state'; END IF;
    PERFORM set_config('request.jwt.claim.sub','81000000-0000-0000-0000-000000000002',true);
    IF NOT EXISTS (SELECT FROM public."UserNotification" WHERE "notificationId"=note AND "removedAt" IS NULL)
        THEN RAISE EXCEPTION 'Removal affected another resident'; END IF;
    PERFORM set_config('request.jwt.claim.sub','81000000-0000-0000-0000-000000000001',true);
    PERFORM public.set_web_notification_removed(note,false);
    IF NOT EXISTS (SELECT FROM public."UserNotification" WHERE "notificationId"=note
        AND "removedAt" IS NULL AND "readAt" IS NULL) THEN RAISE EXCEPTION 'Undo failed'; END IF;
    SELECT "notificationId" INTO STRICT note FROM public."Notification" WHERE event='resolved';
    PERFORM public.mark_web_notifications_read(ARRAY[note]);
    PERFORM public.set_web_notification_removed(note,true);
    IF NOT EXISTS (SELECT FROM public."UserNotification" WHERE "notificationId"=note
        AND "removedAt" IS NOT NULL AND "readAt" IS NOT NULL) THEN RAISE EXCEPTION 'Read receipt lost'; END IF;
    PERFORM set_config('request.jwt.claim.sub','81000000-0000-0000-0000-000000000002',true);
    BEGIN
        PERFORM public.set_web_notification_removed(note,false);
        RAISE EXCEPTION 'Other resident restored a private notice';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','81000000-0000-0000-0000-000000000003',true);
DO $$ BEGIN
    IF (SELECT count(DISTINCT event) FROM public."Notification") <> 8 OR
       (SELECT count(*) FROM public."Notification") <> 8 THEN RAISE EXCEPTION 'Expected eight events exactly once'; END IF;
    IF (SELECT count(*) FROM public."UserNotification" WHERE "userId"='81000000-0000-0000-0000-000000000001') <> 8
        THEN RAISE EXCEPTION 'Missing inbox entries'; END IF;
    IF (SELECT count(*) FROM mutiara_private.notification_job) <> 7 OR
       (SELECT count(chat) FROM mutiara_private.notification_job) <> 3
        THEN RAISE EXCEPTION 'External defaults incorrect'; END IF;
END $$;
SET LOCAL ROLE anon;
DO $$ BEGIN
    PERFORM public.claim_alerts('wrong');
    RAISE EXCEPTION 'Worker authentication bypassed';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
DO $$ DECLARE item jsonb; total int := 0;
BEGIN
    FOR item IN SELECT * FROM public.claim_alerts('worker-test') LOOP
        IF item->>'event' NOT IN ('status','resolved','urgent') THEN RAISE EXCEPTION 'Unexpected delivery'; END IF;
        total := total+1;
        PERFORM public.finish_alert('worker-test',(item->>'id')::uuid,1,'sent');
    END LOOP;
    IF total <> 6 OR EXISTS (SELECT FROM public.claim_alerts('worker-test')) THEN RAISE EXCEPTION 'Duplicate or missing jobs'; END IF;
END $$;
RESET ROLE;
UPDATE public."NotificationPreference" SET "telegramEvents"='{announcement}',"pushEvents"='{announcement}';
SELECT public.publish_web_announcement('Optional','Test','Test','Normal',NULL);
UPDATE public."NotificationPreference" SET "telegramAlerts"=false;
DO $$ DECLARE item jsonb;
BEGIN
    SELECT * INTO STRICT item FROM public.claim_alerts('worker-test');
    IF item->>'event' <> 'announcement' OR item->>'chat' IS NOT NULL THEN RAISE EXCEPTION 'Opt-out ignored'; END IF;
    PERFORM public.finish_alert('worker-test',(item->>'id')::uuid,1,'retry');
    IF EXISTS (SELECT FROM public.claim_alerts('worker-test')) THEN RAISE EXCEPTION 'Retry not delayed'; END IF;
    UPDATE mutiara_private.notification_job SET due = now() WHERE state = 'pending';
    SELECT * INTO STRICT item FROM public.claim_alerts('worker-test');
    IF item->>'attempt' <> '2' THEN RAISE EXCEPTION 'Retry attempt not incremented'; END IF;
    PERFORM public.finish_alert('worker-test',(item->>'id')::uuid,2,'gone');
    IF EXISTS (SELECT FROM mutiara_private.push_device) THEN RAISE EXCEPTION 'Expired device retained'; END IF;
END $$;
ROLLBACK;
