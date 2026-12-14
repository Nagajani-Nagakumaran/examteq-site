-- Run in SQL Editor as postgres after applying the quota migration, before launch.
-- Every change is rolled back. No booking data or external service calls.
BEGIN;
DO $$
BEGIN
  IF has_function_privilege('anon', 'public.reserve_booking_quota()', 'EXECUTE') OR
     has_function_privilege('authenticated', 'public.reserve_booking_quota()', 'EXECUTE') OR
     NOT has_function_privilege('service_role', 'public.reserve_booking_quota()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Unexpected quota function grants';
  END IF;
  IF has_schema_privilege('anon', 'examteq_private', 'USAGE') OR
     has_schema_privilege('authenticated', 'examteq_private', 'USAGE') THEN
    RAISE EXCEPTION 'Private schema is exposed';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'examteq_private.booking_quota'::regclass) THEN
    RAISE EXCEPTION 'Quota table RLS missing';
  END IF;
END;
$$;
UPDATE examteq_private.booking_quota
SET hour_start = '-infinity', day_start = '-infinity', hour_count = 0, day_count = 0;
SET LOCAL ROLE service_role;
DO $$
BEGIN
  FOR i IN 1..10 LOOP
    IF NOT public.reserve_booking_quota() THEN RAISE EXCEPTION 'Quota rejected request %', i; END IF;
  END LOOP;
  IF public.reserve_booking_quota() THEN RAISE EXCEPTION 'Hourly quota exceeded'; END IF;
END;
$$;
RESET ROLE;
UPDATE examteq_private.booking_quota
SET hour_start = '-infinity', day_start = date_trunc('day', clock_timestamp(), 'UTC'), hour_count = 0, day_count = 49;
SET LOCAL ROLE service_role;
DO $$
BEGIN
  IF NOT public.reserve_booking_quota() THEN RAISE EXCEPTION '50th daily request rejected'; END IF;
  IF public.reserve_booking_quota() THEN RAISE EXCEPTION 'Daily quota exceeded'; END IF;
END;
$$;
RESET ROLE;
ROLLBACK;
