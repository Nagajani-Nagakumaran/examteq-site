-- Shared teaching PDFs are private; approval alone never grants access.
BEGIN;
CREATE TABLE public.member_resource_groups (
  user_id uuid NOT NULL REFERENCES public.approved_members(user_id) ON DELETE CASCADE,
  resource_group text NOT NULL CHECK (
    resource_group IN (
      'year-3-english', 'year-3-maths', 'year-4-english', 'year-4-maths',
      'year-5-english', 'year-5-maths', 'year-6-english', 'year-6-maths',
      'year-5-paper-class'
    )
  ),
  PRIMARY KEY (user_id, resource_group)
);
ALTER TABLE public.member_resource_groups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.member_resource_groups FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.member_resource_groups TO authenticated;
CREATE POLICY resource_groups_read_own ON public.member_resource_groups
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- Fail closed if the bucket already exists rather than changing its settings.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('member-resources', 'member-resources', false, 20971520, ARRAY['application/pdf']);

-- The API operation filter excludes signed URLs, copying and writes.
-- Only a PDF immediately inside an allocated group folder is readable.
CREATE POLICY member_resources_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'member-resources'
    AND storage.allow_any_operation(ARRAY['storage.object.list', 'storage.object.get_authenticated'])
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
CREATE POLICY member_resources_authenticated_read_guard ON storage.objects
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    bucket_id <> 'member-resources' OR (
      storage.allow_any_operation(ARRAY['storage.object.list', 'storage.object.get_authenticated'])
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
CREATE POLICY member_resources_anon_read_guard ON storage.objects
  AS RESTRICTIVE FOR SELECT TO anon USING (bucket_id <> 'member-resources');
CREATE POLICY member_resources_no_client_insert ON storage.objects
  AS RESTRICTIVE FOR INSERT TO anon, authenticated WITH CHECK (bucket_id <> 'member-resources');
CREATE POLICY member_resources_no_client_update ON storage.objects
  AS RESTRICTIVE FOR UPDATE TO anon, authenticated
  USING (bucket_id <> 'member-resources') WITH CHECK (bucket_id <> 'member-resources');
CREATE POLICY member_resources_no_client_delete ON storage.objects
  AS RESTRICTIVE FOR DELETE TO anon, authenticated USING (bucket_id <> 'member-resources');
COMMIT;
