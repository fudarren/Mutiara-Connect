-- Run only against a disposable database after the bootstrap and every migration.
BEGIN;

INSERT INTO auth.users (id, email) VALUES
    ('60000000-0000-0000-0000-000000000001', 'photo-owner@example.test'),
    ('60000000-0000-0000-0000-000000000002', 'photo-other@example.test'),
    ('60000000-0000-0000-0000-000000000003', 'photo-staff@example.test');
UPDATE public."User" SET "userCategory" = 'staff' WHERE "userId" = '60000000-0000-0000-0000-000000000003';
INSERT INTO public."AuthorizedStaff" ("userId", "staffRole") VALUES ('60000000-0000-0000-0000-000000000003', 'Administrator');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '60000000-0000-0000-0000-000000000001', true);
INSERT INTO storage.objects (bucket_id, name) VALUES ('complaint-photos', '60000000-0000-0000-0000-000000000001/a.jpg');
DO $$
BEGIN
    IF (SELECT count(*) FROM storage.objects) <> 1 THEN RAISE EXCEPTION 'Owner cannot see their photo'; END IF;
    BEGIN
        INSERT INTO storage.objects (bucket_id, name) VALUES ('complaint-photos', '60000000-0000-0000-0000-000000000002/a.jpg');
        RAISE EXCEPTION 'Resident wrote to another folder';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END;
$$;

SELECT set_config('request.jwt.claim.sub', '60000000-0000-0000-0000-000000000002', true);
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM storage.objects) THEN RAISE EXCEPTION 'Resident saw another photo'; END IF;
END;
$$;

SELECT set_config('request.jwt.claim.sub', '60000000-0000-0000-0000-000000000003', true);
DO $$
BEGIN
    IF (SELECT count(*) FROM storage.objects) <> 1 THEN RAISE EXCEPTION 'Staff cannot see the photo'; END IF;
    BEGIN
        INSERT INTO storage.objects (bucket_id, name) VALUES ('complaint-photos', '60000000-0000-0000-0000-000000000003/a.jpg');
        RAISE EXCEPTION 'Staff uploaded a complaint photo';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END;
$$;

SET LOCAL ROLE anon;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM storage.objects) THEN RAISE EXCEPTION 'Guest saw a photo'; END IF;
END;
$$;

ROLLBACK;
