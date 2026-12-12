-- Run only against a disposable database after the bootstrap and complaint migration.
BEGIN;

INSERT INTO auth.users (id, email) VALUES
    ('10000000-0000-0000-0000-000000000001', 'resident@example.test'),
    ('10000000-0000-0000-0000-000000000002', 'neighbour@example.test'),
    ('10000000-0000-0000-0000-000000000003', 'staff@example.test'),
    ('10000000-0000-0000-0000-000000000004', 'inactive@example.test');
UPDATE public."User" SET "userCategory" = 'staff', "isActive" = ("userId"::text LIKE '%3')
WHERE "userId" IN ('10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000004');
DELETE FROM public."PublicUser"
WHERE "userId" IN ('10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000004');
INSERT INTO public."AuthorizedStaff" ("staffId", "userId", "staffRole") VALUES
    ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003', 'Administrator'),
    ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000004', 'Administrator');
SET CONSTRAINTS ALL IMMEDIATE;

SET LOCAL ROLE anon;
DO $$
BEGIN
    INSERT INTO public."Complaint" ("category", "description") VALUES ('Safety concern', 'Restricted');
    RAISE EXCEPTION 'Guest created a complaint';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END;
$$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
INSERT INTO public."Complaint" ("kind", "title", "category", "description")
VALUES ('Feedback', 'Walkway access', 'Accessibility', 'The walkway is blocked.');

DO $$
DECLARE complaint_id uuid;
BEGIN
    SELECT "complaintId" INTO STRICT complaint_id FROM public."Complaint" WHERE "title" = 'Walkway access';
    BEGIN
        PERFORM public.update_complaint(complaint_id, p_status => 'Resolved');
        RAISE EXCEPTION 'Resident updated a complaint';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END;
$$;

SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM public."Complaint" WHERE "title" = 'Walkway access') THEN
        RAISE EXCEPTION 'Another resident can see the complaint';
    END IF;
END;
$$;

SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000004', true);
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM public."Complaint" WHERE "title" = 'Walkway access') THEN
        RAISE EXCEPTION 'Inactive staff can see the complaint';
    END IF;
    BEGIN
        PERFORM public.list_complaint_assignees();
        RAISE EXCEPTION 'Inactive staff can list assignees';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END;
$$;

SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
DO $$
DECLARE complaint_id uuid;
BEGIN
    SELECT "complaintId" INTO STRICT complaint_id FROM public."Complaint" WHERE "title" = 'Walkway access';
    BEGIN
        PERFORM public.update_complaint(complaint_id, p_staff_id => '20000000-0000-0000-0000-000000000004');
        RAISE EXCEPTION 'Complaint assigned to inactive staff';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
    PERFORM public.update_complaint(complaint_id, p_staff_id => '20000000-0000-0000-0000-000000000003');
    PERFORM public.update_complaint(complaint_id, p_status => 'Under review');
END;
$$;

SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public."Complaint" WHERE "title" = 'Walkway access'
          AND "status" = 'Under review' AND "assignedStaffId" = '20000000-0000-0000-0000-000000000003'
    ) THEN
        RAISE EXCEPTION 'The resident cannot see the saved status and assignment';
    END IF;
END;
$$;

ROLLBACK;
