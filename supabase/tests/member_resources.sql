-- Run only on the integration project as postgres; two confirmed test users required.
-- No files are uploaded or manipulated. The transaction rolls back allocations.
BEGIN;
DO $$
DECLARE ids uuid[];
BEGIN
  SELECT array_agg(id ORDER BY id) INTO ids FROM (
    SELECT id FROM auth.users WHERE email_confirmed_at IS NOT NULL ORDER BY id LIMIT 2
  ) AS test_users;
  IF coalesce(cardinality(ids), 0) <> 2 THEN
    RAISE EXCEPTION 'Two confirmed test users required';
  END IF;
  PERFORM set_config('examteq.resource_a', ids[1]::text, true);
  PERFORM set_config('examteq.resource_b', ids[2]::text, true);
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'member-resources'
    AND public IS FALSE AND file_size_limit = 20971520
    AND allowed_mime_types = ARRAY['application/pdf']::text[]) THEN
    RAISE EXCEPTION 'Private PDF bucket configuration is incorrect';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.member_resource_groups'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'storage.objects'::regclass) THEN
    RAISE EXCEPTION 'RLS missing';
  END IF;
  IF has_table_privilege('anon', 'public.member_resource_groups', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
     OR has_table_privilege('authenticated', 'public.member_resource_groups', 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
     OR NOT has_table_privilege('authenticated', 'public.member_resource_groups', 'SELECT') THEN
    RAISE EXCEPTION 'Unexpected allocation grants';
  END IF;
  IF (SELECT count(*) FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname IN ('member_resources_read', 'member_resources_authenticated_read_guard',
        'member_resources_anon_read_guard', 'member_resources_no_client_insert',
        'member_resources_no_client_update', 'member_resources_no_client_delete')) <> 6 THEN
    RAISE EXCEPTION 'Storage policies missing';
  END IF;
  DELETE FROM public.approved_members WHERE user_id = ANY(ids);
  INSERT INTO public.approved_members(user_id) VALUES (ids[1]), (ids[2]);
  INSERT INTO public.member_resource_groups VALUES (ids[1], 'year-5-maths'), (ids[2], 'year-5-english');
  BEGIN
    INSERT INTO public.member_resource_groups VALUES (ids[1], 'invalid-group');
    RAISE EXCEPTION 'Invalid resource group allowed';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END;
$$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('examteq.resource_a'), true);
SELECT set_config('request.jwt.claims', jsonb_build_object('sub', current_setting('examteq.resource_a'), 'role', 'authenticated')::text, true);
DO $$
BEGIN
  IF (SELECT count(*) FROM public.member_resource_groups) <> 1 OR NOT EXISTS (
    SELECT 1 FROM public.member_resource_groups WHERE resource_group = 'year-5-maths'
      AND user_id = current_setting('examteq.resource_a')::uuid
  ) THEN RAISE EXCEPTION 'User A allocation isolation failed'; END IF;
  BEGIN
    INSERT INTO public.member_resource_groups VALUES (current_setting('examteq.resource_a')::uuid, 'year-5-english');
    RAISE EXCEPTION 'User can grant themselves a group';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$$;
SELECT set_config('request.jwt.claim.sub', current_setting('examteq.resource_b'), true);
SELECT set_config('request.jwt.claims', jsonb_build_object('sub', current_setting('examteq.resource_b'), 'role', 'authenticated')::text, true);
DO $$
BEGIN
  IF (SELECT count(*) FROM public.member_resource_groups) <> 1 OR NOT EXISTS (
    SELECT 1 FROM public.member_resource_groups WHERE resource_group = 'year-5-english'
      AND user_id = current_setting('examteq.resource_b')::uuid
  ) THEN RAISE EXCEPTION 'User B allocation isolation failed'; END IF;
END;
$$;
RESET ROLE;
DELETE FROM public.approved_members WHERE user_id = current_setting('examteq.resource_a')::uuid;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.member_resource_groups WHERE user_id = current_setting('examteq.resource_a')::uuid) THEN
    RAISE EXCEPTION 'Revocation did not remove allocations';
  END IF;
  BEGIN
    INSERT INTO public.member_resource_groups VALUES (current_setting('examteq.resource_a')::uuid, 'year-5-maths');
    RAISE EXCEPTION 'Unapproved user can be allocated a group';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
END;
$$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('examteq.resource_a'), true);
SELECT set_config('request.jwt.claims', jsonb_build_object('sub', current_setting('examteq.resource_a'), 'role', 'authenticated')::text, true);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.member_resource_groups) THEN
    RAISE EXCEPTION 'Revoked user still sees allocations';
  END IF;
END;
$$;
RESET ROLE;
ROLLBACK;
SELECT 'Allocation security assertions passed; live file access not yet tested' AS result;
