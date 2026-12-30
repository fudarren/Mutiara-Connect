-- Mutiara Connect: fresh Supabase project only.
-- Exact ERD names. Run once in SQL Editor before creating Auth users.
BEGIN;

CREATE TABLE public."Zone" (
    "zoneId" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "name" text NOT NULL,
    "boundary" jsonb,
    "alignment" jsonb
);

CREATE TABLE public."User" (
    "userId" uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    "name" text NOT NULL,
    "userCategory" text NOT NULL DEFAULT 'public' CHECK ("userCategory" IN ('public', 'staff')),
    "email" text NOT NULL,
    "telegramChatId" bigint UNIQUE,
    "telegramUserName" text,
    "isTelegramLinked" boolean NOT NULL DEFAULT false,
    "registeredDate" timestamptz NOT NULL DEFAULT now(),
    "isActive" boolean NOT NULL DEFAULT true,
    CHECK (NOT "isTelegramLinked" OR "telegramChatId" IS NOT NULL)
);

CREATE TABLE public."PublicUser" (
    "userId" uuid PRIMARY KEY REFERENCES public."User"("userId") ON DELETE CASCADE
);

CREATE TABLE public."AuthorizedStaff" (
    "staffId" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "userId" uuid NOT NULL UNIQUE REFERENCES public."User"("userId") ON DELETE CASCADE,
    "staffRole" text NOT NULL,
    "department" text,
    "assignedZoneId" uuid REFERENCES public."Zone"("zoneId")
);

CREATE TABLE public."Station" (
    "stationId" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "zoneId" uuid NOT NULL REFERENCES public."Zone"("zoneId"),
    "name" text NOT NULL,
    "location" jsonb
);

CREATE TABLE public."ConstructionUpdate" (
    "updateId" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "zoneId" uuid NOT NULL REFERENCES public."Zone"("zoneId"),
    "managedByStaffId" uuid NOT NULL REFERENCES public."AuthorizedStaff"("staffId"),
    "title" text NOT NULL,
    "description" text NOT NULL,
    "workType" text,
    "affectedAreas" text,
    "detourRoutes" text,
    "pedestrianAccessInfo" text,
    "businessAccessInfo" text,
    "startDate" date,
    "endDate" date,
    "workingHours" text,
    "impactLevel" text,
    "status" text NOT NULL DEFAULT 'Active',
    "isUrgent" boolean NOT NULL DEFAULT false,
    "isPublished" boolean NOT NULL DEFAULT false,
    "lastUpdated" timestamptz NOT NULL DEFAULT now(),
    CHECK ("endDate" IS NULL OR "startDate" IS NULL OR "endDate" >= "startDate")
);

CREATE TABLE public."Complaint" (
    "complaintId" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "submittedByUserId" uuid NOT NULL DEFAULT auth.uid() REFERENCES public."PublicUser"("userId"),
    "assignedStaffId" uuid REFERENCES public."AuthorizedStaff"("staffId"),
    "referenceNumber" text NOT NULL UNIQUE DEFAULT ('CMP-' || gen_random_uuid()::text),
    "category" text NOT NULL,
    "description" text NOT NULL,
    "locationCoordinates" jsonb,
    "locationAddress" text,
    "photoEvidenceUrl" text,
    "status" text NOT NULL DEFAULT 'Submitted',
    "submissionChannel" text NOT NULL DEFAULT 'web',
    "submittedAt" timestamptz NOT NULL DEFAULT now(),
    "resolutionNotes" text
);

CREATE TABLE public."Notification" (
    "notificationId" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "publishedByStaffId" uuid NOT NULL REFERENCES public."AuthorizedStaff"("staffId"),
    "complaintId" uuid REFERENCES public."Complaint"("complaintId"),
    "updateId" uuid REFERENCES public."ConstructionUpdate"("updateId"),
    "title" text NOT NULL,
    "message" text NOT NULL,
    "createdAt" timestamptz NOT NULL DEFAULT now(),
    "type" text NOT NULL,
    "publishedAt" timestamptz,
    "expiresAt" timestamptz,
    "severity" text,
    "affectedArea" text,
    CHECK ("expiresAt" IS NULL OR "publishedAt" IS NULL OR "expiresAt" >= "publishedAt")
);

CREATE TABLE public."UserNotification" (
    "deliveryId" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "userId" uuid NOT NULL REFERENCES public."User"("userId") ON DELETE CASCADE,
    "notificationId" uuid NOT NULL REFERENCES public."Notification"("notificationId") ON DELETE CASCADE,
    "deliveredAt" timestamptz,
    "channel" text NOT NULL CHECK ("channel" IN ('web', 'telegram')),
    "readAt" timestamptz,
    "deliveryStatus" text NOT NULL DEFAULT 'Pending',
    "errorMessage" text,
    UNIQUE ("userId", "notificationId", "channel")
);

CREATE TABLE public."NotificationPreference" (
    "preferenceId" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "userId" uuid NOT NULL UNIQUE REFERENCES public."User"("userId") ON DELETE CASCADE,
    "createdAt" timestamptz NOT NULL DEFAULT now(),
    "updatedAt" timestamptz NOT NULL DEFAULT now(),
    "receiveUrgentAlerts" boolean NOT NULL DEFAULT true,
    "receiveUpdateNotifications" boolean NOT NULL DEFAULT true,
    "quietHours" boolean NOT NULL DEFAULT true,
    "telegramEnabled" boolean NOT NULL DEFAULT false,
    "webEnabled" boolean NOT NULL DEFAULT true
);

-- Foreign-key/query indexes; no additional columns.
CREATE INDEX ON public."AuthorizedStaff" ("assignedZoneId");
CREATE INDEX ON public."Station" ("zoneId");
CREATE INDEX ON public."ConstructionUpdate" ("zoneId");
CREATE INDEX ON public."ConstructionUpdate" ("managedByStaffId");
CREATE INDEX ON public."Complaint" ("submittedByUserId");
CREATE INDEX ON public."Complaint" ("assignedStaffId");
CREATE INDEX ON public."Notification" ("publishedByStaffId");
CREATE INDEX ON public."Notification" ("complaintId");
CREATE INDEX ON public."Notification" ("updateId");
CREATE INDEX ON public."UserNotification" ("notificationId");

-- Automatically create the application profile, public subtype and preferences.
-- Email-based Auth only. Never assign staff based on editable signup metadata.
CREATE FUNCTION public.handle_mutiara_signup() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    INSERT INTO public."User" ("userId", "name", "email")
    VALUES (NEW.id, COALESCE(NULLIF(btrim(NEW.raw_user_meta_data->>'name'), ''),
                             split_part(NEW.email, '@', 1)), NEW.email);
    INSERT INTO public."PublicUser" ("userId") VALUES (NEW.id);
    INSERT INTO public."NotificationPreference" ("userId") VALUES (NEW.id);
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.handle_mutiara_signup() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER mutiara_auth_user_created AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_mutiara_signup();

-- Maintain email in the application profile if the Auth email changes.
CREATE FUNCTION public.sync_mutiara_email() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    UPDATE public."User" SET "email" = NEW.email WHERE "userId" = NEW.id;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_mutiara_email() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER mutiara_auth_email_changed AFTER UPDATE OF email ON auth.users
FOR EACH ROW WHEN (OLD.email IS DISTINCT FROM NEW.email)
EXECUTE FUNCTION public.sync_mutiara_email();

-- Enforce exactly one matching disjoint subtype and exactly one preference
-- at transaction commit. This permits atomic staff promotion.
CREATE FUNCTION public.check_mutiara_user_integrity() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    ids uuid[] := ARRAY[]::uuid[];
    uid uuid;
    category text;
    has_public boolean;
    has_staff boolean;
BEGIN
    IF TG_OP <> 'INSERT' THEN ids := array_append(ids, OLD."userId"); END IF;
    IF TG_OP <> 'DELETE' THEN ids := array_append(ids, NEW."userId"); END IF;
    FOREACH uid IN ARRAY ids LOOP
        SELECT u."userCategory" INTO category FROM public."User" u WHERE u."userId" = uid FOR UPDATE;
        IF NOT FOUND THEN CONTINUE; END IF;
        SELECT EXISTS (SELECT 1 FROM public."PublicUser" p WHERE p."userId" = uid),
               EXISTS (SELECT 1 FROM public."AuthorizedStaff" s WHERE s."userId" = uid)
        INTO has_public, has_staff;
        IF NOT ((category = 'public' AND has_public AND NOT has_staff)
             OR (category = 'staff' AND has_staff AND NOT has_public)) THEN
            RAISE EXCEPTION 'User % must have exactly one matching subtype', uid;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public."NotificationPreference" p WHERE p."userId" = uid) THEN
            RAISE EXCEPTION 'User % must have a NotificationPreference', uid;
        END IF;
    END LOOP;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.check_mutiara_user_integrity() FROM PUBLIC, anon, authenticated;
CREATE CONSTRAINT TRIGGER check_user_integrity AFTER INSERT OR UPDATE OR DELETE ON public."User"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.check_mutiara_user_integrity();
CREATE CONSTRAINT TRIGGER check_public_integrity AFTER INSERT OR UPDATE OR DELETE ON public."PublicUser"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.check_mutiara_user_integrity();
CREATE CONSTRAINT TRIGGER check_staff_integrity AFTER INSERT OR UPDATE OR DELETE ON public."AuthorizedStaff"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.check_mutiara_user_integrity();
CREATE CONSTRAINT TRIGGER check_preference_integrity AFTER INSERT OR UPDATE OR DELETE ON public."NotificationPreference"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.check_mutiara_user_integrity();

CREATE FUNCTION public.touch_construction_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN NEW."lastUpdated" = now(); RETURN NEW; END;
$$;
REVOKE ALL ON FUNCTION public.touch_construction_update() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER touch_construction_update BEFORE UPDATE ON public."ConstructionUpdate"
FOR EACH ROW EXECUTE FUNCTION public.touch_construction_update();

CREATE FUNCTION public.touch_notification_preference() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN NEW."updatedAt" = now(); RETURN NEW; END;
$$;
REVOKE ALL ON FUNCTION public.touch_notification_preference() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER touch_notification_preference BEFORE UPDATE ON public."NotificationPreference"
FOR EACH ROW EXECUTE FUNCTION public.touch_notification_preference();

-- Security: minimum grants and RLS. Staff management/publishing and Telegram
-- delivery are trusted backend operations, not direct browser writes.
DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['Zone','User','PublicUser','AuthorizedStaff','Station','ConstructionUpdate','Complaint','Notification','UserNotification','NotificationPreference'] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
        EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role', t);
    END LOOP;
END $$;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT ON public."Zone", public."Station", public."ConstructionUpdate", public."Notification" TO anon, authenticated;
GRANT SELECT ON public."User", public."PublicUser", public."AuthorizedStaff", public."Complaint", public."Notification", public."UserNotification", public."NotificationPreference" TO authenticated;
GRANT UPDATE ("name") ON public."User" TO authenticated;
GRANT INSERT ("category", "description", "locationCoordinates", "locationAddress", "photoEvidenceUrl") ON public."Complaint" TO authenticated;
GRANT UPDATE ("readAt") ON public."UserNotification" TO authenticated;
GRANT UPDATE ("receiveUrgentAlerts", "receiveUpdateNotifications", "quietHours", "telegramEnabled", "webEnabled") ON public."NotificationPreference" TO authenticated;

CREATE POLICY zone_read ON public."Zone" FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY station_read ON public."Station" FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY published_update_read ON public."ConstructionUpdate" FOR SELECT TO anon, authenticated USING ("isPublished");
CREATE POLICY published_notification_read ON public."Notification" FOR SELECT TO anon, authenticated USING (
    "publishedAt" IS NOT NULL
    AND "publishedAt" <= now()
    AND ("expiresAt" IS NULL OR "expiresAt" >= now())
);
CREATE POLICY own_user_read ON public."User" FOR SELECT TO authenticated USING ("userId" = (SELECT auth.uid()));
CREATE POLICY own_user_update ON public."User" FOR UPDATE TO authenticated USING ("userId" = (SELECT auth.uid()) AND "isActive") WITH CHECK ("userId" = (SELECT auth.uid()) AND "isActive");
CREATE POLICY own_public_read ON public."PublicUser" FOR SELECT TO authenticated USING ("userId" = (SELECT auth.uid()));
CREATE POLICY own_staff_read ON public."AuthorizedStaff" FOR SELECT TO authenticated USING ("userId" = (SELECT auth.uid()));
CREATE POLICY own_complaint_read ON public."Complaint" FOR SELECT TO authenticated USING ("submittedByUserId" = (SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public."User" u WHERE u."userId" = (SELECT auth.uid()) AND u."isActive"));
CREATE POLICY own_complaint_insert ON public."Complaint" FOR INSERT TO authenticated WITH CHECK ("submittedByUserId" = (SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public."User" u WHERE u."userId" = (SELECT auth.uid()) AND u."isActive" AND u."userCategory" = 'public'));
CREATE POLICY own_delivery_read ON public."UserNotification" FOR SELECT TO authenticated USING ("userId" = (SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public."User" u WHERE u."userId" = (SELECT auth.uid()) AND u."isActive"));
CREATE POLICY own_delivery_mark_read ON public."UserNotification" FOR UPDATE TO authenticated USING ("userId" = (SELECT auth.uid()) AND "channel" = 'web' AND EXISTS (SELECT 1 FROM public."User" u WHERE u."userId" = (SELECT auth.uid()) AND u."isActive")) WITH CHECK ("userId" = (SELECT auth.uid()) AND "channel" = 'web' AND EXISTS (SELECT 1 FROM public."User" u WHERE u."userId" = (SELECT auth.uid()) AND u."isActive"));
CREATE POLICY received_notification_read ON public."Notification" FOR SELECT TO authenticated USING ("publishedAt" <= now() AND EXISTS (SELECT 1 FROM public."UserNotification" d WHERE d."notificationId" = "Notification"."notificationId" AND d."userId" = (SELECT auth.uid())));
CREATE POLICY own_preferences_read ON public."NotificationPreference" FOR SELECT TO authenticated USING ("userId" = (SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public."User" u WHERE u."userId" = (SELECT auth.uid()) AND u."isActive"));
CREATE POLICY own_preferences_update ON public."NotificationPreference" FOR UPDATE TO authenticated USING ("userId" = (SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public."User" u WHERE u."userId" = (SELECT auth.uid()) AND u."isActive")) WITH CHECK ("userId" = (SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public."User" u WHERE u."userId" = (SELECT auth.uid()) AND u."isActive"));

COMMIT;
