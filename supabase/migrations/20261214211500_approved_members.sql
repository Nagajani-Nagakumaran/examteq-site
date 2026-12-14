-- Membership approval is independent of email verification. No pupil data.
BEGIN;
CREATE TABLE public.approved_members (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  approved_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.approved_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.approved_members FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.approved_members TO authenticated;
CREATE POLICY approved_members_read_own ON public.approved_members
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);
-- No client write grants or policies. Administrators manage rows in the dashboard.
COMMIT;
