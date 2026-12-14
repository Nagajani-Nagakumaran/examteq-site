-- Integration only: requires both fictional PDFs and two confirmed test accounts.
-- All allocation changes are rolled back; no storage objects are written.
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
  IF (SELECT count(*) FROM storage.objects WHERE bucket_id = 'member-resources'
      AND name IN ('year-5-maths/examteq-test-maths.pdf', 'year-5-english/examteq-test-english.pdf')) <> 2 THEN
    RAISE EXCEPTION 'Upload both fictional test PDFs first';
  END IF;
  PERFORM set_config('examteq.resource_a', ids[1]::text, true);
  PERFORM set_config('examteq.resource_b', ids[2]::text, true);
  DELETE FROM public.approved_members WHERE user_id = ANY(ids);
  INSERT INTO public.approved_members(user_id) VALUES (ids[1]), (ids[2]);
  INSERT INTO public.member_resource_groups VALUES (ids[1], 'year-5-maths'), (ids[2], 'year-5-english');
END;
$$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('examteq.resource_a'), true);
SELECT set_config('request.jwt.claims', jsonb_build_object('sub', current_setting('examteq.resource_a'), 'role', 'authenticated')::text, true);
DO $$
DECLARE op text;
BEGIN
  FOREACH op IN ARRAY ARRAY['storage.object.list', 'storage.object.get_authenticated', 'object.get_authenticated_info'] LOOP
    PERFORM set_config('storage.operation', op, true);
    IF (SELECT count(*) FROM storage.objects WHERE bucket_id = 'member-resources'
        AND name = 'year-5-maths/examteq-test-maths.pdf') <> 1
       OR EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'member-resources'
        AND name = 'year-5-english/examteq-test-english.pdf') THEN
      RAISE EXCEPTION 'Allocated/unallocated file access failed for %', op;
    END IF;
  END LOOP;
  FOREACH op IN ARRAY ARRAY['storage.object.sign', 'storage.object.sign_many', 'storage.object.copy', 'storage.object.get_public'] LOOP
    PERFORM set_config('storage.operation', op, true);
    IF EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'member-resources') THEN
      RAISE EXCEPTION 'Unexpected read access for %', op;
    END IF;
  END LOOP;
END;
$$;
RESET ROLE;
DELETE FROM public.approved_members WHERE user_id = current_setting('examteq.resource_a')::uuid;
SET LOCAL ROLE authenticated;
DO $$
DECLARE op text;
BEGIN
  FOREACH op IN ARRAY ARRAY['storage.object.get_authenticated', 'object.get_authenticated_info'] LOOP
    PERFORM set_config('storage.operation', op, true);
    IF EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'member-resources') THEN
      RAISE EXCEPTION 'Revoked member can read for %', op;
    END IF;
  END LOOP;
END;
$$;
RESET ROLE;
ROLLBACK;
SELECT 'Resource operation security assertions passed' AS result;
