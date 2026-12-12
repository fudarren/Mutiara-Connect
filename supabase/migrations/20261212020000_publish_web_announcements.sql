BEGIN;

ALTER POLICY published_notification_read ON public."Notification" USING (
    "complaintId" IS NULL AND "publishedAt" <= now() AND ("expiresAt" IS NULL OR "expiresAt" >= now())
);
ALTER POLICY received_notification_read ON public."Notification" USING (
    "publishedAt" <= now() AND ("expiresAt" IS NULL OR "expiresAt" >= now())
    AND EXISTS (
        SELECT 1 FROM public."UserNotification" d
        WHERE d."notificationId" = "Notification"."notificationId" AND d."userId" = (SELECT auth.uid())
    )
);
CREATE POLICY staff_announcement_read ON public."Notification" FOR SELECT TO authenticated USING (
    "type" = 'Announcement' AND "complaintId" IS NULL AND (SELECT mutiara_private.can_manage_complaints())
);

CREATE FUNCTION public.publish_web_announcement(p_title text, p_message text, p_area text, p_severity text, p_expiry timestamptz)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE publisher uuid;
DECLARE result_id uuid;
BEGIN
    IF NOT mutiara_private.can_manage_complaints() THEN
        RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501';
    END IF;
    IF coalesce(length(btrim(p_title)), 0) NOT BETWEEN 1 AND 120
       OR coalesce(length(btrim(p_message)), 0) NOT BETWEEN 1 AND 2000
       OR coalesce(length(btrim(p_area)), 0) NOT BETWEEN 1 AND 160
       OR p_severity IS NULL OR p_severity NOT IN ('Normal', 'Urgent')
       OR (p_expiry IS NOT NULL AND p_expiry <= now()) THEN
        RAISE EXCEPTION 'Invalid announcement' USING ERRCODE = '22023';
    END IF;
    SELECT "staffId" INTO STRICT publisher FROM public."AuthorizedStaff" WHERE "userId" = (SELECT auth.uid());
    INSERT INTO public."Notification" ("publishedByStaffId", "title", "message", "type", "affectedArea", "severity", "publishedAt", "expiresAt")
    VALUES (publisher, btrim(p_title), btrim(p_message), 'Announcement', btrim(p_area), p_severity, now(), p_expiry)
    RETURNING "notificationId" INTO result_id;
    RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.publish_web_announcement(text, text, text, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.publish_web_announcement(text, text, text, text, timestamptz) TO authenticated;

CREATE FUNCTION public.mark_web_notifications_read(p_ids uuid[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE caller uuid := auth.uid();
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public."User" WHERE "userId" = caller AND "isActive") THEN
        RAISE EXCEPTION 'Active account required' USING ERRCODE = '42501';
    END IF;

    UPDATE public."UserNotification" SET "readAt" = now()
    WHERE "userId" = caller AND "channel" = 'web' AND "readAt" IS NULL AND "notificationId" = ANY(p_ids);

    INSERT INTO public."UserNotification" ("userId", "notificationId", "channel", "deliveredAt", "readAt", "deliveryStatus")
    SELECT caller, n."notificationId", 'web', now(), now(), 'Delivered'
    FROM public."Notification" n
    WHERE n."notificationId" = ANY(p_ids) AND n."type" = 'Announcement' AND n."complaintId" IS NULL
      AND n."publishedAt" <= now() AND (n."expiresAt" IS NULL OR n."expiresAt" >= now())
    ON CONFLICT ("userId", "notificationId", "channel") DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public.mark_web_notifications_read(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_web_notifications_read(uuid[]) TO authenticated;

COMMIT;
