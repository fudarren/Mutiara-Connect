BEGIN;

ALTER TABLE public."Complaint"
    ADD COLUMN "title" text CHECK (length(btrim("title")) BETWEEN 1 AND 160),
    ADD COLUMN "kind" text NOT NULL DEFAULT 'Complaint' CHECK ("kind" IN ('Complaint', 'Feedback'));

GRANT INSERT ("title", "kind") ON public."Complaint" TO authenticated;

CREATE SCHEMA IF NOT EXISTS mutiara_private;
REVOKE ALL ON SCHEMA mutiara_private FROM PUBLIC;

CREATE FUNCTION mutiara_private.can_manage_complaints() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public."AuthorizedStaff" s
        JOIN public."User" u ON u."userId" = s."userId"
        WHERE u."userId" = (SELECT auth.uid())
          AND u."isActive" AND u."userCategory" = 'staff'
          AND s."staffRole" IN ('Administrator', 'Authority officer', 'Project officer')
    );
$$;
REVOKE ALL ON FUNCTION mutiara_private.can_manage_complaints() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION mutiara_private.can_manage_complaints() TO authenticated;

CREATE POLICY staff_complaint_read ON public."Complaint" FOR SELECT TO authenticated
USING ((SELECT mutiara_private.can_manage_complaints()));

CREATE FUNCTION public.list_complaint_assignees()
RETURNS TABLE ("staffId" uuid, "name" text, "staffRole" text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF NOT mutiara_private.can_manage_complaints() THEN
        RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501';
    END IF;
    RETURN QUERY
        SELECT s."staffId", u."name", s."staffRole"
        FROM public."AuthorizedStaff" s
        JOIN public."User" u ON u."userId" = s."userId"
        WHERE u."isActive" AND u."userCategory" = 'staff'
          AND s."staffRole" IN ('Administrator', 'Authority officer', 'Project officer')
        ORDER BY u."name", s."staffId";
END;
$$;
REVOKE ALL ON FUNCTION public.list_complaint_assignees() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_complaint_assignees() TO authenticated;

CREATE FUNCTION public.update_complaint(p_id uuid, p_status text DEFAULT NULL, p_staff_id uuid DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF NOT mutiara_private.can_manage_complaints() THEN
        RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501';
    END IF;
    IF (p_status IS NULL) = (p_staff_id IS NULL)
       OR (p_status IS NOT NULL AND p_status NOT IN ('Submitted', 'Under review', 'In progress', 'Resolved')) THEN
        RAISE EXCEPTION 'Invalid complaint update' USING ERRCODE = '22023';
    END IF;
    IF p_staff_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.list_complaint_assignees() a WHERE a."staffId" = p_staff_id
    ) THEN
        RAISE EXCEPTION 'Select an active staff member' USING ERRCODE = '22023';
    END IF;
    UPDATE public."Complaint"
    SET "status" = COALESCE(p_status, "status"),
        "assignedStaffId" = COALESCE(p_staff_id, "assignedStaffId")
    WHERE "complaintId" = p_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Complaint not found' USING ERRCODE = 'P0002';
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.update_complaint(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_complaint(uuid, text, uuid) TO authenticated;

COMMIT;
