-- =============================================
-- Ride Together: complete the group features
--  * members can see each other (memberships)
--  * join any group (public or private) by its code
--  * group chat + SOS / wait alerts (messages table, realtime)
--  * any member can add waypoints; leader/admin manage them
-- =============================================

-- 1. Members can see every membership in groups they belong to
--    (before this, a normal member could only see their own row,
--     so they never saw the other riders on the map).
CREATE POLICY "Members can view memberships in their groups"
  ON public.group_memberships FOR SELECT
  USING (public.is_group_member(group_id));

-- 1b. Owners can always read their own group (needed for
--     INSERT ... RETURNING right after creating a private group,
--     before the leader membership row exists).
CREATE POLICY "Owners can view their groups"
  ON public.groups FOR SELECT
  USING (owner_id = public.get_user_rider_id());

-- 2. Join a group by code. SECURITY DEFINER so private groups
--    (which a non-member cannot SELECT) can still be joined
--    by someone who knows the code.
CREATE OR REPLACE FUNCTION public.join_group_by_code(group_code TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rider UUID := public.get_user_rider_id();
  v_group UUID;
BEGIN
  IF v_rider IS NULL THEN
    RAISE EXCEPTION 'Rider profile not found';
  END IF;

  SELECT id INTO v_group
  FROM public.groups
  WHERE code = upper(trim(group_code)) AND status <> 'completed';

  IF v_group IS NULL THEN
    RAISE EXCEPTION 'Group not found';
  END IF;

  INSERT INTO public.group_memberships (group_id, rider_id, role)
  VALUES (v_group, v_rider, 'member')
  ON CONFLICT (group_id, rider_id) DO NOTHING;

  RETURN v_group;
END;
$$;

GRANT EXECUTE ON FUNCTION public.join_group_by_code(TEXT) TO authenticated;

-- 3. Messages: chat text, shared locations, SOS / wait alerts, system notes
CREATE TABLE public.messages (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  rider_id UUID REFERENCES public.riders(id) ON DELETE SET NULL,
  type TEXT NOT NULL DEFAULT 'text'
    CHECK (type IN ('text', 'location', 'system', 'sos', 'wait_for_me')),
  content TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 1000),
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members can read group messages"
  ON public.messages FOR SELECT
  USING (public.is_group_member(group_id));

CREATE POLICY "Members can post as themselves"
  ON public.messages FOR INSERT
  WITH CHECK (
    rider_id = public.get_user_rider_id()
    AND public.is_group_member(group_id)
  );

CREATE INDEX idx_messages_group_created ON public.messages(group_id, created_at DESC);

ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.waypoints;

-- 4. Any member can suggest a waypoint (admins/leader still manage all)
CREATE POLICY "Members can add waypoints"
  ON public.waypoints FOR INSERT
  WITH CHECK (
    public.is_group_member(group_id)
    AND created_by = public.get_user_rider_id()
  );

CREATE POLICY "Members can delete their own waypoints"
  ON public.waypoints FOR DELETE
  USING (created_by = public.get_user_rider_id());

-- 5. Speed up "latest GPS point per member"
CREATE INDEX IF NOT EXISTS idx_gps_data_membership_recorded
  ON public.gps_data(group_membership_id, recorded_at DESC);
