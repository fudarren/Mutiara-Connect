-- Run only against a disposable database after the bootstrap and every migration.
BEGIN;

INSERT INTO mutiara_private."TelegramBotSecret" VALUES (encode(sha256('test-secret'), 'hex'));
INSERT INTO auth.users (id, email) VALUES
    ('30000000-0000-0000-0000-000000000001', 'linked@example.test'),
    ('30000000-0000-0000-0000-000000000002', 'other@example.test');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000001', true);
SELECT set_config('test.code', public.create_telegram_link_code(), true);
DO $$
BEGIN
    PERFORM public.telegram_account('test-secret', 111);
    RAISE EXCEPTION 'Signed-in user called a bot function';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END;
$$;

SET LOCAL ROLE anon;
DO $$
DECLARE
    report uuid := '40000000-0000-0000-0000-000000000001';
    reference text;
BEGIN
    BEGIN
        PERFORM public.telegram_link('wrong', 111, 'resident', current_setting('test.code'));
        RAISE EXCEPTION 'Wrong bot secret accepted';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM public.telegram_account(NULL, 111);
        RAISE EXCEPTION 'Missing bot secret accepted';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM public.create_telegram_link_code();
        RAISE EXCEPTION 'Guest created a code';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM 1 FROM mutiara_private."TelegramLinkCode";
        RAISE EXCEPTION 'Guest read the link codes';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM public.telegram_submit_report('test-secret', 111, report, 'Complaint', 'Accessibility', 'T', 'D', 'Jelutong');
        RAISE EXCEPTION 'Unlinked chat submitted a report';
    EXCEPTION WHEN SQLSTATE 'MC001' THEN NULL;
    END;

    IF public.telegram_link('test-secret', 111, 'resident', 'BADC0DE000') IS NOT NULL THEN RAISE EXCEPTION 'Bad code accepted'; END IF;
    IF public.telegram_link('test-secret', 111, 'resident', current_setting('test.code')) IS NULL THEN RAISE EXCEPTION 'Good code rejected'; END IF;
    IF public.telegram_link('test-secret', 222, 'thief', current_setting('test.code')) IS NOT NULL THEN RAISE EXCEPTION 'Code used twice'; END IF;

    reference := public.telegram_submit_report('test-secret', 111, report, 'Complaint', 'Accessibility', 'Ramp', 'Blocked', 'Jelutong', 100.3, 5.4, 'AgACAgUAAxkBAAIB');
    IF public.telegram_submit_report('test-secret', 111, report, 'Complaint', 'Accessibility', 'Ramp', 'Blocked', 'Jelutong') <> reference THEN
        RAISE EXCEPTION 'Retry created another report';
    END IF;
    BEGIN
        PERFORM public.telegram_submit_report('test-secret', 111, gen_random_uuid(), 'Complaint', 'Nonsense', 'T', 'D', 'Jelutong');
        RAISE EXCEPTION 'Invalid category accepted';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
    IF (SELECT count(*) FROM public.telegram_reports('test-secret', 111)) <> 1 THEN RAISE EXCEPTION 'Report not listed once'; END IF;
END;
$$;

SET LOCAL ROLE authenticated;
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public."Complaint" WHERE "title" = 'Ramp' AND "submissionChannel" = 'telegram'
          AND "photoEvidenceUrl" = 'telegram:AgACAgUAAxkBAAIB' AND "locationCoordinates" #>> '{coordinates,1}' = '5.4'
    ) THEN RAISE EXCEPTION 'Resident cannot see the Telegram report on the website'; END IF;
END;
$$;

-- The same chat moves to another account and must lose access to the first resident's reports.
SELECT set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000002', true);
SELECT set_config('test.code', public.create_telegram_link_code(), true);
RESET ROLE;
UPDATE mutiara_private."TelegramLinkCode" SET "expiresAt" = now() - interval '1 second';
SET LOCAL ROLE anon;
DO $$
BEGIN
    IF public.telegram_link('test-secret', 111, NULL, current_setting('test.code')) IS NOT NULL THEN RAISE EXCEPTION 'Expired code accepted'; END IF;
END;
$$;
SET LOCAL ROLE authenticated;
SELECT set_config('test.code', public.create_telegram_link_code(), true);
SET LOCAL ROLE anon;
DO $$
BEGIN
    PERFORM public.telegram_link('test-secret', 111, NULL, current_setting('test.code'));
    IF EXISTS (SELECT 1 FROM public.telegram_reports('test-secret', 111)) THEN RAISE EXCEPTION 'Reports leaked between accounts'; END IF;
END;
$$;
SET LOCAL ROLE authenticated;
SELECT public.disconnect_telegram();
SET LOCAL ROLE anon;
DO $$
BEGIN
    IF public.telegram_account('test-secret', 111) IS NOT NULL THEN RAISE EXCEPTION 'Chat still linked after disconnecting'; END IF;
END;
$$;

ROLLBACK;
