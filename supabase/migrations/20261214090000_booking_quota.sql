-- Only aggregate quota counters; no booking information or identifiers.
BEGIN;

-- Preserve the optional automatic RLS trigger, but do not expose it to clients.
DO $$
BEGIN
  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
  END IF;
END;
$$;

CREATE SCHEMA examteq_private;
REVOKE ALL ON SCHEMA examteq_private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA examteq_private TO service_role;

CREATE TABLE examteq_private.booking_quota (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  hour_start timestamptz NOT NULL,
  day_start timestamptz NOT NULL,
  hour_count integer NOT NULL CHECK (hour_count BETWEEN 0 AND 10),
  day_count integer NOT NULL CHECK (day_count BETWEEN 0 AND 50)
);
ALTER TABLE examteq_private.booking_quota ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE examteq_private.booking_quota FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, UPDATE ON TABLE examteq_private.booking_quota TO service_role;
INSERT INTO examteq_private.booking_quota VALUES (true, '-infinity', '-infinity', 0, 0);

-- Invoker privileges: only the backend role can access the private table.
-- Row lock serialises reservations across edge isolates. Fixed UTC windows.
CREATE FUNCTION public.reserve_booking_quota() RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  current_hour timestamptz;
  current_day timestamptz;
  instant timestamptz;
  quota examteq_private.booking_quota%ROWTYPE;
BEGIN
  SELECT * INTO STRICT quota FROM examteq_private.booking_quota WHERE id = true FOR UPDATE;
  instant := clock_timestamp();
  current_hour := date_trunc('hour', instant, 'UTC');
  current_day := date_trunc('day', instant, 'UTC');
  IF quota.hour_start <> current_hour THEN quota.hour_count := 0; END IF;
  IF quota.day_start <> current_day THEN quota.day_count := 0; END IF;
  IF quota.hour_count >= 10 OR quota.day_count >= 50 THEN RETURN false; END IF;
  UPDATE examteq_private.booking_quota
  SET hour_start = current_hour, day_start = current_day,
      hour_count = quota.hour_count + 1, day_count = quota.day_count + 1
  WHERE id = true;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_booking_quota() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reserve_booking_quota() TO service_role;
COMMIT;
