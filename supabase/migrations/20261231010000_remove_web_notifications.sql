BEGIN;

-- Keep read receipts, the shared notice and external delivery jobs intact.
ALTER TABLE public."UserNotification" ADD COLUMN "removedAt" timestamptz;

CREATE FUNCTION public.set_web_notification_removed(p_id uuid, p_removed boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE caller uuid := auth.uid();
BEGIN
    IF p_removed IS NULL OR NOT EXISTS (
        SELECT FROM public."User" WHERE "userId" = caller AND "isActive"
    ) THEN
        RAISE EXCEPTION 'Active account required' USING ERRCODE = '42501';
    END IF;

    UPDATE public."UserNotification"
    SET "removedAt" = CASE WHEN p_removed THEN now() END
    WHERE "userId" = caller AND "notificationId" = p_id AND "channel" = 'web';
    IF FOUND THEN RETURN; END IF;

    -- Announcements published before per-user delivery may have no inbox row yet.
    IF p_removed THEN
        INSERT INTO public."UserNotification"
            ("userId","notificationId","channel","deliveredAt","deliveryStatus","removedAt")
        SELECT caller, p_id, 'web', now(), 'Delivered', now()
        FROM public."Notification"
        WHERE "notificationId" = p_id AND "type" = 'Announcement' AND event IS NULL
          AND "complaintId" IS NULL AND "publishedAt" <= now()
          AND ("expiresAt" IS NULL OR "expiresAt" >= now())
        ON CONFLICT ("userId","notificationId","channel") DO UPDATE SET "removedAt" = now();
        IF FOUND THEN RETURN; END IF;
    END IF;
    RAISE EXCEPTION 'Notification unavailable' USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.set_web_notification_removed(uuid,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_web_notification_removed(uuid,boolean) TO authenticated;
COMMIT;
