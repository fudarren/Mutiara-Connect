-- Notify residents when a construction entry is published.
-- Runs in the database, so every way of publishing (create as published, edit,
-- the Publish button) is covered and the save and the notification succeed or fail together.
BEGIN;

CREATE FUNCTION mutiara_private.notify_construction_published() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
    publisher uuid;
    result_id uuid;
BEGIN
    -- Only the change from draft (or new) to published, for a live mapped entry that has not ended.
    IF NOT NEW."isPublished" OR NEW."archivedAt" IS NOT NULL OR NEW."mapDetails" IS NULL
       OR NEW."endDate" IS NULL OR NEW."endDate" < today
       OR (TG_OP = 'UPDATE' AND OLD."isPublished") THEN
        RETURN NULL;
    END IF;

    -- Unpublishing and publishing again does not repeat a notification that residents can still see.
    IF EXISTS (
        SELECT 1 FROM public."Notification" n
        WHERE n."updateId" = NEW."updateId" AND n."complaintId" IS NULL
          AND (n."expiresAt" IS NULL OR n."expiresAt" > now())
    ) THEN
        RETURN NULL;
    END IF;

    SELECT s."staffId" INTO publisher FROM public."AuthorizedStaff" s WHERE s."userId" = (SELECT auth.uid());

    INSERT INTO public."Notification" ("publishedByStaffId", "updateId", "title", "message", "type",
        "affectedArea", "severity", "publishedAt", "expiresAt")
    VALUES (
        coalesce(publisher, NEW."managedByStaffId"), NEW."updateId", left(NEW."title", 120), left(NEW."description", 500),
        CASE WHEN NEW."isUrgent" THEN 'Urgent alert' ELSE 'Update' END,
        left(NEW."affectedAreas", 160), CASE WHEN NEW."isUrgent" THEN 'Urgent' ELSE 'Normal' END,
        now(), (NEW."endDate" + 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur'
    )
    RETURNING "notificationId" INTO result_id;

    -- One web delivery per active resident who wants this kind of notification.
    INSERT INTO public."UserNotification" ("userId", "notificationId", "channel", "deliveredAt", "deliveryStatus")
    SELECT u."userId", result_id, 'web', now(), 'Delivered'
    FROM public."User" u
    JOIN public."NotificationPreference" p ON p."userId" = u."userId"
    WHERE u."isActive" AND u."userCategory" = 'public' AND p."webEnabled"
      AND CASE WHEN NEW."isUrgent" THEN p."receiveUrgentAlerts" ELSE p."receiveUpdateNotifications" END
    ON CONFLICT ("userId", "notificationId", "channel") DO NOTHING;

    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION mutiara_private.notify_construction_published() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER notify_construction_published
AFTER INSERT OR UPDATE OF "isPublished" ON public."ConstructionUpdate"
FOR EACH ROW EXECUTE FUNCTION mutiara_private.notify_construction_published();

COMMIT;
