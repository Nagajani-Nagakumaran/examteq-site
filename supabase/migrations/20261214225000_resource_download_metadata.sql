-- Hosted Storage performs an authenticated object-info check before serving a PDF.
-- Permit only that additional read operation; retain both existing policy guards.
BEGIN;
ALTER POLICY member_resources_read ON storage.objects
  USING (
    bucket_id = 'member-resources'
    AND storage.allow_any_operation(ARRAY['storage.object.list', 'storage.object.get_authenticated', 'object.get_authenticated_info'])
    AND cardinality(storage.foldername(name)) = 1
    AND lower(storage.extension(name)) = 'pdf'
    AND EXISTS (
      SELECT 1 FROM public.member_resource_groups AS allocation
      JOIN public.approved_members AS approval ON approval.user_id = allocation.user_id
      WHERE allocation.user_id = (SELECT auth.uid())
        AND allocation.resource_group = (storage.foldername(storage.objects.name))[1]
    )
  );
-- Additional restrictive guards protect this bucket from broader future policies.
ALTER POLICY member_resources_authenticated_read_guard ON storage.objects
  USING (
    bucket_id <> 'member-resources' OR (
      storage.allow_any_operation(ARRAY['storage.object.list', 'storage.object.get_authenticated', 'object.get_authenticated_info'])
      AND cardinality(storage.foldername(name)) = 1
      AND lower(storage.extension(name)) = 'pdf'
      AND EXISTS (
        SELECT 1 FROM public.member_resource_groups AS allocation
        JOIN public.approved_members AS approval ON approval.user_id = allocation.user_id
        WHERE allocation.user_id = (SELECT auth.uid())
          AND allocation.resource_group = (storage.foldername(storage.objects.name))[1]
      )
    )
  );
COMMIT;
