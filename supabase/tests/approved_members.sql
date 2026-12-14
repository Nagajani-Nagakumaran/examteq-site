-- Run as postgres in the SQL Editor on the integration project.
-- Requires two confirmed test accounts. All changes are rolled back.
BEGIN;
DO $$
DECLARE
  ids uuid[];
BEGIN
  SELECT array_agg(id ORDER BY id) INTO ids FROM (
    SELECT id FROM auth.users WHERE email_confirmed_at IS NOT NULL ORDER BY id LIMIT 2
  ) AS test_users;
  IF coalesce(cardinality(ids), 0) <> 2 THEN
    RAISE EXCEPTION 'Two confirmed test users are required';
  END IF;
  PERFORM set_config('examteq.test_a', ids[1]::text, true);
  PERFORM set_config('examteq.test_b', ids[2]::text, true);
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.approved_members'::regclass) THEN
    RAISE EXCEPTION 'Membership RLS is missing';
  END IF;
  IF has_table_privilege('anon', 'public.approved_members', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR
     has_table_privilege('authenticated', 'public.approved_members', 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR
     NOT has_table_privilege('authenticated', 'public.approved_members', 'SELECT') THEN
    RAISE EXCEPTION 'Unexpected membership grants';
  END IF;
  DELETE FROM public.approved_members WHERE user_id = ANY(ids);
  INSERT INTO public.approved_members (user_id) VALUES (ids[1]);
END;
$$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('examteq.test_a'), true);
SELECT set_config('request.jwt.claims', jsonb_build_object('sub', current_setting('examteq.test_a'), 'role', 'authenticated')::text, true);
DO $$
BEGIN
  IF (SELECT count(*) FROM public.approved_members) <> 1 OR
     NOT EXISTS (SELECT 1 FROM public.approved_members WHERE user_id = current_setting('examteq.test_a')::uuid) THEN
    RAISE EXCEPTION 'Approved user cannot read only their own membership';
  END IF;
END;
$$;
SELECT set_config('request.jwt.claim.sub', current_setting('examteq.test_b'), true);
SELECT set_config('request.jwt.claims', jsonb_build_object('sub', current_setting('examteq.test_b'), 'role', 'authenticated')::text, true);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.approved_members) THEN
    RAISE EXCEPTION 'Unapproved user can see a membership';
  END IF;
  BEGIN
    INSERT INTO public.approved_members (user_id) VALUES (current_setting('examteq.test_b')::uuid);
    RAISE EXCEPTION 'User could approve themselves';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$$;
RESET ROLE;
DELETE FROM public.approved_members WHERE user_id = current_setting('examteq.test_a')::uuid;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('examteq.test_a'), true);
SELECT set_config('request.jwt.claims', jsonb_build_object('sub', current_setting('examteq.test_a'), 'role', 'authenticated')::text, true);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.approved_members) THEN
    RAISE EXCEPTION 'Revoked membership is still visible';
  END IF;
END;
$$;
RESET ROLE;
ROLLBACK;
