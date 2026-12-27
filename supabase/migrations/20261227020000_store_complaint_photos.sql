-- Private storage for photos attached to complaints on the website.
BEGIN;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('complaint-photos', 'complaint-photos', false, 5242880, ARRAY['image/jpeg']);

-- Active residents add photos to a folder named after their own user ID. Files cannot be replaced or removed.
CREATE POLICY complaint_photo_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (
    bucket_id = 'complaint-photos'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND EXISTS (SELECT 1 FROM public."User" u WHERE u."userId" = (SELECT auth.uid()) AND u."isActive" AND u."userCategory" = 'public')
);

CREATE POLICY own_complaint_photo_read ON storage.objects FOR SELECT TO authenticated USING (
    bucket_id = 'complaint-photos'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND EXISTS (SELECT 1 FROM public."User" u WHERE u."userId" = (SELECT auth.uid()) AND u."isActive")
);

CREATE POLICY staff_complaint_photo_read ON storage.objects FOR SELECT TO authenticated USING (
    bucket_id = 'complaint-photos' AND (SELECT mutiara_private.can_manage_complaints())
);

COMMIT;
