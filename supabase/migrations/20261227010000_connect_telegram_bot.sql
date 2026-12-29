BEGIN;

-- The bot has no Supabase login. It proves itself with a shared secret, stored
-- here only as a hash, and can reach nothing except the functions below.
CREATE TABLE mutiara_private."TelegramBotSecret" (
    "secretHash" text PRIMARY KEY
);
CREATE TABLE mutiara_private."TelegramLinkCode" (
    "userId" uuid PRIMARY KEY REFERENCES public."User"("userId") ON DELETE CASCADE,
    "code" text NOT NULL UNIQUE,
    "expiresAt" timestamptz NOT NULL
);
ALTER TABLE mutiara_private."TelegramBotSecret" ENABLE ROW LEVEL SECURITY;
ALTER TABLE mutiara_private."TelegramLinkCode" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON mutiara_private."TelegramBotSecret", mutiara_private."TelegramLinkCode" FROM PUBLIC, anon, authenticated;

CREATE FUNCTION mutiara_private.require_telegram_bot(p_secret text) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM mutiara_private."TelegramBotSecret"
        WHERE "secretHash" = encode(sha256(convert_to(p_secret, 'UTF8')), 'hex')
    ) THEN
        RAISE EXCEPTION 'Telegram bot access required' USING ERRCODE = '42501';
    END IF;
END;
$$;

-- Returns the active resident linked to a chat, or NULL.
CREATE FUNCTION mutiara_private.telegram_resident(p_chat_id bigint) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    SELECT "userId" FROM public."User"
    WHERE "telegramChatId" = p_chat_id AND "isTelegramLinked" AND "isActive" AND "userCategory" = 'public';
$$;
REVOKE ALL ON FUNCTION mutiara_private.require_telegram_bot(text), mutiara_private.telegram_resident(bigint) FROM PUBLIC, anon, authenticated;

-- Website: a signed-in resident requests a one-time code.
CREATE FUNCTION public.create_telegram_link_code() RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    caller uuid := auth.uid();
    new_code text := upper(left(replace(gen_random_uuid()::text, '-', ''), 10));
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public."User" WHERE "userId" = caller AND "isActive" AND "userCategory" = 'public'
    ) THEN
        RAISE EXCEPTION 'Active resident account required' USING ERRCODE = '42501';
    END IF;
    INSERT INTO mutiara_private."TelegramLinkCode" ("userId", "code", "expiresAt")
    VALUES (caller, new_code, now() + interval '10 minutes')
    ON CONFLICT ("userId") DO UPDATE SET "code" = EXCLUDED."code", "expiresAt" = EXCLUDED."expiresAt";
    RETURN new_code;
END;
$$;

CREATE FUNCTION public.disconnect_telegram() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
    DELETE FROM mutiara_private."TelegramLinkCode" WHERE "userId" = auth.uid();
    UPDATE public."User" SET "telegramChatId" = NULL, "telegramUserName" = NULL, "isTelegramLinked" = false
    WHERE "userId" = auth.uid();
$$;

-- Bot: exchange a one-time code for a link. Returns the resident's name, or NULL for a bad code.
CREATE FUNCTION public.telegram_link(p_secret text, p_chat_id bigint, p_username text, p_code text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    resident uuid;
    resident_name text;
BEGIN
    PERFORM mutiara_private.require_telegram_bot(p_secret);
    DELETE FROM mutiara_private."TelegramLinkCode" c
    USING public."User" u
    WHERE c."code" = upper(btrim(p_code)) AND c."expiresAt" > now()
      AND u."userId" = c."userId" AND u."isActive" AND u."userCategory" = 'public'
    RETURNING c."userId" INTO resident;
    IF resident IS NULL THEN RETURN NULL; END IF;

    UPDATE public."User" SET "telegramChatId" = NULL, "telegramUserName" = NULL, "isTelegramLinked" = false
    WHERE "telegramChatId" = p_chat_id AND "userId" <> resident;
    UPDATE public."User" SET "telegramChatId" = p_chat_id, "telegramUserName" = p_username, "isTelegramLinked" = true
    WHERE "userId" = resident RETURNING "name" INTO resident_name;
    RETURN resident_name;
END;
$$;

CREATE FUNCTION public.telegram_account(p_secret text, p_chat_id bigint) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    PERFORM mutiara_private.require_telegram_bot(p_secret);
    RETURN (SELECT "name" FROM public."User" WHERE "userId" = mutiara_private.telegram_resident(p_chat_id));
END;
$$;

-- p_id is chosen by the bot so a retried submission cannot create a second report.
CREATE FUNCTION public.telegram_submit_report(
    p_secret text, p_chat_id bigint, p_id uuid, p_kind text, p_category text, p_title text, p_description text,
    p_address text, p_longitude double precision DEFAULT NULL, p_latitude double precision DEFAULT NULL,
    p_photo_file_id text DEFAULT NULL
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    resident uuid;
    reference text;
BEGIN
    PERFORM mutiara_private.require_telegram_bot(p_secret);
    resident := mutiara_private.telegram_resident(p_chat_id);
    IF resident IS NULL THEN
        RAISE EXCEPTION 'Telegram account is not linked' USING ERRCODE = 'MC001';
    END IF;
    IF p_id IS NULL
       OR p_kind IS NULL OR p_kind NOT IN ('Complaint', 'Feedback')
       OR p_category IS NULL OR p_category NOT IN ('Construction impact', 'Safety concern', 'Accessibility', 'Environmental issue', 'General feedback')
       OR coalesce(length(btrim(p_title)), 0) NOT BETWEEN 1 AND 160
       OR coalesce(length(btrim(p_description)), 0) NOT BETWEEN 1 AND 2000
       OR coalesce(length(btrim(p_address)), 0) NOT BETWEEN 1 AND 200
       OR (p_longitude IS NULL) <> (p_latitude IS NULL)
       OR (p_longitude IS NOT NULL AND (p_longitude NOT BETWEEN -180 AND 180 OR p_latitude NOT BETWEEN -90 AND 90))
       OR (p_photo_file_id IS NOT NULL AND p_photo_file_id !~ '^[A-Za-z0-9_-]{10,250}$') THEN
        RAISE EXCEPTION 'Invalid report' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public."Complaint" (
        "complaintId", "submittedByUserId", "kind", "category", "title", "description",
        "locationAddress", "locationCoordinates", "photoEvidenceUrl", "submissionChannel"
    ) VALUES (
        p_id, resident, p_kind, p_category, btrim(p_title), btrim(p_description), btrim(p_address),
        CASE WHEN p_longitude IS NOT NULL THEN
            jsonb_build_object('type', 'Point', 'coordinates', jsonb_build_array(p_longitude, p_latitude)) END,
        'telegram:' || p_photo_file_id, 'telegram'
    ) ON CONFLICT ("complaintId") DO NOTHING;

    SELECT "referenceNumber" INTO STRICT reference FROM public."Complaint"
    WHERE "complaintId" = p_id AND "submittedByUserId" = resident;
    RETURN reference;
END;
$$;

-- The linked resident's five newest reports, or the one matching p_reference.
CREATE FUNCTION public.telegram_reports(p_secret text, p_chat_id bigint, p_reference text DEFAULT NULL)
RETURNS TABLE ("referenceNumber" text, "kind" text, "category" text, "title" text, "locationAddress" text, "status" text, "submittedAt" timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE resident uuid;
BEGIN
    PERFORM mutiara_private.require_telegram_bot(p_secret);
    resident := mutiara_private.telegram_resident(p_chat_id);
    IF resident IS NULL THEN
        RAISE EXCEPTION 'Telegram account is not linked' USING ERRCODE = 'MC001';
    END IF;
    RETURN QUERY
        SELECT c."referenceNumber", c."kind", c."category", c."title", c."locationAddress", c."status", c."submittedAt"
        FROM public."Complaint" c
        WHERE c."submittedByUserId" = resident
          AND (p_reference IS NULL OR lower(c."referenceNumber") = lower(btrim(p_reference)))
        ORDER BY c."submittedAt" DESC LIMIT 5;
END;
$$;

REVOKE ALL ON FUNCTION public.create_telegram_link_code(), public.disconnect_telegram(),
    public.telegram_link(text, bigint, text, text), public.telegram_account(text, bigint),
    public.telegram_submit_report(text, bigint, uuid, text, text, text, text, text, double precision, double precision, text),
    public.telegram_reports(text, bigint, text)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_telegram_link_code(), public.disconnect_telegram() TO authenticated;
GRANT EXECUTE ON FUNCTION public.telegram_link(text, bigint, text, text), public.telegram_account(text, bigint),
    public.telegram_submit_report(text, bigint, uuid, text, text, text, text, text, double precision, double precision, text),
    public.telegram_reports(text, bigint, text)
TO anon;

COMMIT;
