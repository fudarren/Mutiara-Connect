BEGIN;

-- A resident submission has no publishing staff member.
ALTER TABLE public."Notification" ALTER COLUMN "publishedByStaffId" DROP NOT NULL,
    ADD COLUMN event text CHECK (event IN ('urgent','published','schedule','completed','submitted','status','resolved','announcement'));
ALTER TABLE public."NotificationPreference"
    ADD COLUMN "telegramAlerts" boolean NOT NULL DEFAULT false,
    ADD COLUMN "pushEvents" text[] NOT NULL DEFAULT '{urgent,published,status,resolved}',
    ADD COLUMN "telegramEvents" text[] NOT NULL DEFAULT '{urgent,status,resolved}';
GRANT UPDATE ("telegramAlerts","pushEvents","telegramEvents") ON public."NotificationPreference" TO authenticated;

CREATE TABLE mutiara_private.push_device (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL REFERENCES public."User" ON DELETE CASCADE,
    endpoint text NOT NULL UNIQUE,
    keys jsonb NOT NULL
);
CREATE INDEX ON mutiara_private.push_device(owner_id);

CREATE FUNCTION public.set_push_device(p_endpoint text, p_keys jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE caller uuid := auth.uid();
BEGIN
    IF NOT EXISTS (SELECT FROM public."User" WHERE "userId" = caller AND "isActive" AND "userCategory" = 'public') THEN
        RAISE EXCEPTION 'Active resident required';
    END IF;
    IF p_keys IS NULL THEN
        DELETE FROM mutiara_private.push_device WHERE owner_id = caller AND endpoint = p_endpoint;
        RETURN;
    END IF;
    IF length(p_endpoint) > 2048 OR p_endpoint NOT LIKE 'https://%'
       OR coalesce(p_keys->>'auth','') !~ '^[A-Za-z0-9_-]{22}$'
       OR coalesce(p_keys->>'p256dh','') !~ '^[A-Za-z0-9_-]{87}$'
       OR pg_column_size(p_keys) > 512 THEN
        RAISE EXCEPTION 'Invalid subscription';
    END IF;
    INSERT INTO mutiara_private.push_device(owner_id,endpoint,keys) VALUES(caller,p_endpoint,p_keys)
    ON CONFLICT(endpoint) DO UPDATE SET keys = excluded.keys
      WHERE push_device.owner_id = caller;
    IF NOT FOUND THEN RAISE EXCEPTION 'Device belongs to a different account'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.set_push_device(text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_push_device(text,jsonb) TO authenticated;

-- One job per destination. A deleted subscription also cancels its queued jobs.
CREATE TABLE mutiara_private.notification_job (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    notice uuid NOT NULL REFERENCES public."Notification" ON DELETE CASCADE,
    recipient uuid NOT NULL REFERENCES public."User" ON DELETE CASCADE,
    device uuid REFERENCES mutiara_private.push_device ON DELETE CASCADE,
    chat bigint,
    due timestamptz NOT NULL,
    attempts integer NOT NULL DEFAULT 0,
    state text NOT NULL DEFAULT 'pending',
    CHECK ((device IS NULL) <> (chat IS NULL))
);
CREATE INDEX ON mutiara_private.notification_job(due) WHERE state = 'pending';
REVOKE ALL ON mutiara_private.notification_job, mutiara_private.push_device FROM PUBLIC,anon,authenticated;

CREATE FUNCTION mutiara_private.classify_announcement() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    NEW.event := CASE WHEN NEW."severity" = 'Urgent' THEN 'urgent' ELSE 'announcement' END;
    RETURN NEW;
END;
$$;
CREATE TRIGGER classify_announcement BEFORE INSERT ON public."Notification"
FOR EACH ROW WHEN (NEW."type" = 'Announcement') EXECUTE FUNCTION mutiara_private.classify_announcement();

CREATE FUNCTION mutiara_private.distribute_notice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE target uuid;
BEGIN
    IF NEW."complaintId" IS NOT NULL THEN
        SELECT "submittedByUserId" INTO STRICT target FROM public."Complaint" WHERE "complaintId" = NEW."complaintId";
    END IF;
    WITH residents AS (
        SELECT p.*, u."telegramChatId", u."isTelegramLinked"
        FROM public."NotificationPreference" p JOIN public."User" u USING ("userId")
        WHERE u."isActive" AND u."userCategory" = 'public' AND (target IS NULL OR u."userId" = target)
    ), inbox AS (
        INSERT INTO public."UserNotification" ("userId","notificationId","channel","deliveredAt","deliveryStatus")
        SELECT "userId",NEW."notificationId",'web',now(),'Delivered' FROM residents
        WHERE "webEnabled" AND (target IS NOT NULL OR
            CASE WHEN NEW.event = 'urgent' THEN "receiveUrgentAlerts" ELSE "receiveUpdateNotifications" END)
    )
    INSERT INTO mutiara_private.notification_job(notice,recipient,device,chat,due)
    SELECT NEW."notificationId", r."userId", dest.device, dest.chat, NEW."publishedAt"
    FROM residents r CROSS JOIN LATERAL (
        SELECT d.id AS device, NULL::bigint AS chat FROM mutiara_private.push_device d
        WHERE d.owner_id = r."userId" AND NEW.event = ANY(r."pushEvents")
        UNION ALL
        SELECT NULL::uuid, r."telegramChatId" WHERE r."isTelegramLinked" AND r."telegramAlerts"
            AND NEW.event = ANY(r."telegramEvents")
    ) dest WHERE NEW.event <> 'submitted';
    RETURN NULL;
END;
$$;
CREATE TRIGGER distribute_notice AFTER INSERT ON public."Notification"
FOR EACH ROW WHEN (NEW.event IS NOT NULL AND NEW."publishedAt" IS NOT NULL)
EXECUTE FUNCTION mutiara_private.distribute_notice();

CREATE FUNCTION mutiara_private.notify_report() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE kind text;
BEGIN
    IF TG_OP = 'UPDATE' AND OLD."status" = NEW."status" THEN RETURN NULL; END IF;
    kind := CASE WHEN TG_OP = 'INSERT' THEN 'submitted' WHEN NEW."status" = 'Resolved' THEN 'resolved' ELSE 'status' END;
    INSERT INTO public."Notification" ("publishedByStaffId","complaintId","title","message","type","publishedAt",event)
    VALUES ((SELECT "staffId" FROM public."AuthorizedStaff" WHERE "userId" = auth.uid()),NEW."complaintId",
        NEW."kind" || CASE WHEN kind = 'status' THEN ' status updated' ELSE ' ' || kind END,
        NEW."referenceNumber" || ' · ' || NEW."status",
        CASE WHEN kind = 'resolved' THEN 'Resolved' ELSE 'Update' END,now(),kind);
    RETURN NULL;
END;
$$;
CREATE TRIGGER report_notice AFTER INSERT OR UPDATE OF "status" ON public."Complaint"
FOR EACH ROW EXECUTE FUNCTION mutiara_private.notify_report();

DROP TRIGGER notify_construction_published ON public."ConstructionUpdate";
CREATE OR REPLACE FUNCTION mutiara_private.notify_construction_published() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
    kind text;
    heading text := NEW."title";
    body text := NEW."description";
BEGIN
    IF NOT NEW."isPublished" OR NEW."archivedAt" IS NOT NULL OR NEW."mapDetails" IS NULL OR NEW."endDate" IS NULL THEN
        RETURN NULL;
    END IF;
    IF TG_OP = 'INSERT' OR NOT OLD."isPublished" THEN
        IF NEW."endDate" < today OR EXISTS (
            SELECT FROM public."Notification" WHERE "updateId" = NEW."updateId"
            AND ("expiresAt" IS NULL OR "expiresAt" > now())
        ) THEN RETURN NULL; END IF;
        kind := CASE WHEN NEW."status" = 'Completed' THEN 'completed' WHEN NEW."isUrgent" THEN 'urgent' ELSE 'published' END;
    ELSIF NEW."status" = 'Completed' THEN
        IF OLD."status" = 'Completed' THEN RETURN NULL; END IF;
        kind := 'completed';
    ELSIF NEW."endDate" < today THEN RETURN NULL;
    ELSIF NEW."isUrgent" AND NOT OLD."isUrgent" THEN kind := 'urgent';
    ELSIF (NEW."startDate",NEW."endDate",NEW."workingHours") IS DISTINCT FROM
          (OLD."startDate",OLD."endDate",OLD."workingHours") THEN
        kind := 'schedule';
        heading := 'Schedule changed · ' || heading;
        body := concat_ws(' · ', NEW."startDate" || ' to ' || NEW."endDate", NEW."workingHours", NEW."affectedAreas");
    ELSE RETURN NULL;
    END IF;
    IF kind = 'completed' THEN
        -- Retire previous disruption banners when the site reopens.
        UPDATE public."Notification" SET "expiresAt" = now()
            WHERE "updateId" = NEW."updateId" AND "publishedAt" <= now()
              AND ("expiresAt" IS NULL OR "expiresAt" > now());
        heading := 'Completed · ' || heading;
        body := 'Construction has finished in ' || coalesce(NEW."affectedAreas",NEW."title") || '.';
    END IF;
    INSERT INTO public."Notification" ("publishedByStaffId","updateId","title","message","type",
        "affectedArea","severity","publishedAt","expiresAt",event)
    VALUES (coalesce((SELECT "staffId" FROM public."AuthorizedStaff" WHERE "userId" = auth.uid()),NEW."managedByStaffId"),
        NEW."updateId",left(heading,120),left(body,500),
        CASE kind WHEN 'urgent' THEN 'Urgent alert' WHEN 'completed' THEN 'Resolved' ELSE 'Update' END,
        left(NEW."affectedAreas",160),CASE WHEN kind = 'urgent' THEN 'Urgent' ELSE 'Normal' END,now(),
        CASE WHEN kind = 'completed' THEN now() + interval '7 days'
             ELSE (NEW."endDate" + 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur' END,kind);
    RETURN NULL;
END;
$$;
CREATE TRIGGER notify_construction_published AFTER INSERT OR UPDATE ON public."ConstructionUpdate"
FOR EACH ROW EXECUTE FUNCTION mutiara_private.notify_construction_published();

-- The existing server-only bot credential authorizes the background worker.
CREATE FUNCTION public.claim_alerts(p_secret text) RETURNS SETOF jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    j record;
    local_now timestamp := now() AT TIME ZONE 'Asia/Kuala_Lumpur';
BEGIN
    PERFORM mutiara_private.require_telegram_bot(p_secret);
    FOR j IN
        SELECT q.*, n.event, n."title", n."message", n."expiresAt", n."updateId", n."complaintId",
               u."isActive", u."isTelegramLinked", u."telegramChatId", u."userCategory",
               p."quietHours", p."telegramAlerts", p."telegramEvents", p."pushEvents",
               d.endpoint,d.keys,c."isPublished",c."archivedAt",c."status"
        FROM mutiara_private.notification_job q
        JOIN public."Notification" n ON n."notificationId" = q.notice
        JOIN public."User" u ON u."userId" = q.recipient
        JOIN public."NotificationPreference" p ON p."userId" = q.recipient
        LEFT JOIN mutiara_private.push_device d ON d.id = q.device AND d.owner_id = q.recipient
        LEFT JOIN public."ConstructionUpdate" c ON c."updateId" = n."updateId"
        WHERE q.state = 'pending' AND q.due <= now()
        ORDER BY (n.event = 'urgent') DESC, q.due, n."createdAt" LIMIT 20 FOR UPDATE OF q SKIP LOCKED
    LOOP
        IF NOT j."isActive" OR j."userCategory" <> 'public' OR j."expiresAt" <= now()
            OR (j."updateId" IS NOT NULL AND (NOT j."isPublished" OR j."archivedAt" IS NOT NULL
                OR (j."status" = 'Completed' AND j.event <> 'completed')))
            OR (j.chat IS NOT NULL AND (NOT j."isTelegramLinked" OR j.chat IS DISTINCT FROM j."telegramChatId"
                OR NOT j."telegramAlerts" OR NOT coalesce(j.event = ANY(j."telegramEvents"),false)))
            OR (j.device IS NOT NULL AND (j.endpoint IS NULL OR NOT coalesce(j.event = ANY(j."pushEvents"),false))) THEN
            DELETE FROM mutiara_private.notification_job WHERE id = j.id;
        ELSIF j.attempts >= 5 THEN
            UPDATE mutiara_private.notification_job SET state = 'failed' WHERE id = j.id;
        ELSIF j."quietHours" AND j.event <> 'urgent' AND (local_now::time >= '22:00' OR local_now::time < '07:00') THEN
            UPDATE mutiara_private.notification_job SET due =
                ((local_now::date + CASE WHEN local_now::time >= '22:00' THEN 1 ELSE 0 END) + time '07:00')
                AT TIME ZONE 'Asia/Kuala_Lumpur' WHERE id = j.id;
        ELSE
            UPDATE mutiara_private.notification_job SET attempts = attempts + 1, due = now() + interval '2 minutes'
                WHERE id = j.id;
            RETURN NEXT jsonb_build_object('id',j.id,'attempt',j.attempts+1,'notice',j.notice,'event',j.event,
                'title',j."title",'message',j."message",'chat',j.chat::text,'endpoint',j.endpoint,'keys',j.keys,
                'href',CASE WHEN j."updateId" IS NOT NULL THEN '/projects/' || j."updateId"
                    WHEN j."complaintId" IS NOT NULL THEN '/feedback#your-reports' ELSE '/notification' END);
        END IF;
    END LOOP;
END;
$$;

CREATE FUNCTION public.finish_alert(p_secret text,p_id uuid,p_attempt integer,p_result text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE job mutiara_private.notification_job;
BEGIN
    PERFORM mutiara_private.require_telegram_bot(p_secret);
    SELECT * INTO job FROM mutiara_private.notification_job
        WHERE id = p_id AND state = 'pending' AND attempts = p_attempt FOR UPDATE;
    IF NOT FOUND THEN RETURN; END IF;
    IF p_result = 'gone' AND job.device IS NOT NULL THEN
        DELETE FROM mutiara_private.push_device WHERE id = job.device;
    ELSIF p_result = 'retry' AND job.attempts < 5 THEN
        UPDATE mutiara_private.notification_job SET due = now() + interval '15 seconds' * power(2,job.attempts) WHERE id = p_id;
    ELSE
        UPDATE mutiara_private.notification_job SET state = CASE WHEN p_result = 'sent' THEN 'sent' ELSE 'failed' END
            WHERE id = p_id;
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_alerts(text),public.finish_alert(text,uuid,integer,text) FROM PUBLIC,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_alerts(text),public.finish_alert(text,uuid,integer,text) TO anon;

-- Postgres Changes uses existing SELECT policies to scope each subscription.
DO $$
DECLARE t text;
BEGIN
    IF EXISTS (SELECT FROM pg_publication WHERE pubname = 'supabase_realtime' AND NOT puballtables) THEN
        FOREACH t IN ARRAY ARRAY['UserNotification','Notification'] LOOP
            IF NOT EXISTS (SELECT FROM pg_publication_tables WHERE pubname = 'supabase_realtime'
                AND schemaname = 'public' AND tablename = t) THEN
                EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I',t);
            END IF;
        END LOOP;
    END IF;
END;
$$;
COMMIT;
