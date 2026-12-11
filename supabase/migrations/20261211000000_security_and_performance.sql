-- =============================================
-- Security & performance fixes from the Supabase advisors
-- =============================================

-- Only signed-in riders (incl. anonymous sign-ins) may call these RPCs
REVOKE EXECUTE ON FUNCTION public.join_group_by_code(TEXT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.purge_old_gps() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.delete_my_data() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.enforce_message_rate_limit() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_group_by_code(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.purge_old_gps() TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_my_data() TO authenticated;

-- Helper functions used inside RLS policies: move out of the exposed API schema.
-- Policies reference functions by OID, so they keep working after the move.
CREATE SCHEMA IF NOT EXISTS private;
GRANT USAGE ON SCHEMA private TO anon, authenticated;

ALTER FUNCTION public.get_user_rider_id() SET SCHEMA private;
ALTER FUNCTION public.is_group_member(uuid) SET SCHEMA private;
ALTER FUNCTION public.is_group_admin(uuid) SET SCHEMA private;
ALTER FUNCTION public.is_group_owner(uuid) SET SCHEMA private;

ALTER FUNCTION private.get_user_rider_id() SET search_path = public, private;
ALTER FUNCTION private.is_group_member(uuid) SET search_path = public, private;
ALTER FUNCTION private.is_group_admin(uuid) SET search_path = public, private;
ALTER FUNCTION private.is_group_owner(uuid) SET search_path = public, private;
ALTER FUNCTION public.join_group_by_code(text) SET search_path = public, private;
ALTER FUNCTION public.delete_my_data() SET search_path = public, private;

GRANT EXECUTE ON FUNCTION private.get_user_rider_id(), private.is_group_member(uuid), private.is_group_admin(uuid), private.is_group_owner(uuid) TO anon, authenticated;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'rls_auto_enable') THEN
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated';
  END IF;
END $$;

-- RLS: evaluate auth.uid() once per query, not per row
DROP POLICY "Users can view their own profile" ON public.riders;
CREATE POLICY "Users can view their own profile" ON public.riders FOR SELECT USING (user_id = (select auth.uid()));
DROP POLICY "Authenticated users can create their profile" ON public.riders;
CREATE POLICY "Authenticated users can create their profile" ON public.riders FOR INSERT WITH CHECK (user_id = (select auth.uid()));
DROP POLICY "Users can update their own profile" ON public.riders;
CREATE POLICY "Users can update their own profile" ON public.riders FOR UPDATE USING (user_id = (select auth.uid()));

-- Indexes for foreign keys
CREATE INDEX IF NOT EXISTS idx_group_memberships_invited_by ON public.group_memberships(invited_by);
CREATE INDEX IF NOT EXISTS idx_groups_owner ON public.groups(owner_id);
CREATE INDEX IF NOT EXISTS idx_messages_rider ON public.messages(rider_id);
CREATE INDEX IF NOT EXISTS idx_rides_group ON public.rides(group_id);
CREATE INDEX IF NOT EXISTS idx_waypoints_created_by ON public.waypoints(created_by);
