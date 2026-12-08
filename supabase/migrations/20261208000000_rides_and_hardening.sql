-- =============================================
-- Ride Together: saved rides + security hardening
-- =============================================

-- 1. Saved rides (summary, sectors, simplified track)
CREATE TABLE public.rides (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  rider_id UUID NOT NULL REFERENCES public.riders(id) ON DELETE CASCADE,
  group_id UUID REFERENCES public.groups(id) ON DELETE SET NULL,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  started_at TIMESTAMP WITH TIME ZONE NOT NULL,
  ended_at TIMESTAMP WITH TIME ZONE NOT NULL,
  distance_km DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (distance_km >= 0 AND distance_km < 5000),
  moving_time_s INTEGER NOT NULL DEFAULT 0 CHECK (moving_time_s >= 0),
  avg_speed DOUBLE PRECISION NOT NULL DEFAULT 0,
  max_speed DOUBLE PRECISION NOT NULL DEFAULT 0,
  elevation_gain INTEGER NOT NULL DEFAULT 0,
  riders_count INTEGER NOT NULL DEFAULT 1,
  -- [[lat, lng, ms, kmh, alt], ...] simplified to <= 1500 points
  track JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- sector results, awards etc.
  summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT rides_time_order CHECK (ended_at >= started_at),
  CONSTRAINT rides_track_size CHECK (pg_column_size(track) < 400000),
  CONSTRAINT rides_summary_size CHECK (pg_column_size(summary) < 200000)
);

ALTER TABLE public.rides ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Riders manage their own rides"
  ON public.rides FOR ALL
  USING (rider_id = public.get_user_rider_id())
  WITH CHECK (rider_id = public.get_user_rider_id());

CREATE POLICY "Group members can view group rides"
  ON public.rides FOR SELECT
  USING (group_id IS NOT NULL AND public.is_group_member(group_id));

CREATE INDEX idx_rides_rider_started ON public.rides(rider_id, started_at DESC);

-- 2. Chat / alert spam protection: max 20 messages per rider per minute
CREATE OR REPLACE FUNCTION public.enforce_message_rate_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (
    SELECT count(*) FROM public.messages
    WHERE rider_id = NEW.rider_id AND created_at > now() - interval '1 minute'
  ) >= 20 THEN
    RAISE EXCEPTION 'Slow down — too many messages' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER messages_rate_limit
  BEFORE INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.enforce_message_rate_limit();

-- 3. GPS spam / spoofing guard: drop impossible coordinates
ALTER TABLE public.gps_data
  ADD CONSTRAINT gps_lat_range CHECK (lat BETWEEN -90 AND 90),
  ADD CONSTRAINT gps_lng_range CHECK (lng BETWEEN -180 AND 180),
  ADD CONSTRAINT gps_speed_range CHECK (speed IS NULL OR (speed >= 0 AND speed < 500));

-- 4. Let rider rows be deleted even if they invited someone or added a waypoint
ALTER TABLE public.group_memberships
  DROP CONSTRAINT IF EXISTS group_memberships_invited_by_fkey,
  ADD CONSTRAINT group_memberships_invited_by_fkey
    FOREIGN KEY (invited_by) REFERENCES public.riders(id) ON DELETE SET NULL;
ALTER TABLE public.waypoints
  DROP CONSTRAINT IF EXISTS waypoints_created_by_fkey,
  ADD CONSTRAINT waypoints_created_by_fkey
    FOREIGN KEY (created_by) REFERENCES public.riders(id) ON DELETE SET NULL;

-- 5. Location privacy: once a ride is completed, raw GPS older than 30 days is removed.
--    Call periodically (any member opening the app triggers it — cheap, indexed).
CREATE OR REPLACE FUNCTION public.purge_old_gps()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.gps_data
  WHERE recorded_at < now() - interval '30 days';
$$;
GRANT EXECUTE ON FUNCTION public.purge_old_gps() TO authenticated;

-- 6. "Delete my data" (required by app stores / GDPR-style requests)
CREATE OR REPLACE FUNCTION public.delete_my_data()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rider UUID := public.get_user_rider_id();
BEGIN
  IF v_rider IS NULL THEN RETURN; END IF;
  -- groups they own go too (cascades memberships, GPS, waypoints, messages)
  DELETE FROM public.groups WHERE owner_id = v_rider;
  -- their chat lines are anonymised by ON DELETE SET NULL; remove them outright
  DELETE FROM public.messages WHERE rider_id = v_rider;
  -- rider row cascades memberships → GPS, rides
  DELETE FROM public.riders WHERE id = v_rider;
END;
$$;
GRANT EXECUTE ON FUNCTION public.delete_my_data() TO authenticated;
