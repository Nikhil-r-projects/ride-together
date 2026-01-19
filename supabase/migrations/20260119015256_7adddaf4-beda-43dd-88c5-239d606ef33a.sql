-- =============================================
-- 1. Base Tables
-- =============================================

-- Riders table (user profiles)
CREATE TABLE public.riders (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT,
  avatar_url TEXT,
  is_online BOOLEAN DEFAULT false,
  battery_level INTEGER DEFAULT 100,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Groups table (ride sessions)
CREATE TABLE public.groups (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  owner_id UUID NOT NULL REFERENCES public.riders(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  description TEXT,
  is_public BOOLEAN DEFAULT false,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'active', 'completed')),
  speed_limit INTEGER DEFAULT 120,
  destination_lat DOUBLE PRECISION,
  destination_lng DOUBLE PRECISION,
  destination_address TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Group memberships (links riders to groups)
CREATE TABLE public.group_memberships (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  rider_id UUID NOT NULL REFERENCES public.riders(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin', 'leader')),
  joined_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  invited_by UUID REFERENCES public.riders(id),
  UNIQUE(group_id, rider_id)
);

-- GPS data (real-time location tracking)
CREATE TABLE public.gps_data (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  group_membership_id UUID NOT NULL REFERENCES public.group_memberships(id) ON DELETE CASCADE,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  speed DOUBLE PRECISION DEFAULT 0,
  heading DOUBLE PRECISION DEFAULT 0,
  accuracy DOUBLE PRECISION,
  altitude DOUBLE PRECISION,
  recorded_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Waypoints table
CREATE TABLE public.waypoints (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  type TEXT NOT NULL DEFAULT 'custom' CHECK (type IN ('fuel', 'rest', 'scenic', 'custom')),
  distance DOUBLE PRECISION,
  eta TEXT,
  order_index INTEGER DEFAULT 0,
  created_by UUID REFERENCES public.riders(id),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- =============================================
-- 2. Helper Functions
-- =============================================

-- Get current user's rider_id
CREATE OR REPLACE FUNCTION public.get_user_rider_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id FROM public.riders WHERE user_id = auth.uid();
$$;

-- Check if user is a member of a group
CREATE OR REPLACE FUNCTION public.is_group_member(group_uuid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.group_memberships gm
    WHERE gm.group_id = group_uuid
    AND gm.rider_id = public.get_user_rider_id()
  );
$$;

-- Check if user is an admin/leader of a group
CREATE OR REPLACE FUNCTION public.is_group_admin(group_uuid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.group_memberships gm
    WHERE gm.group_id = group_uuid
    AND gm.rider_id = public.get_user_rider_id()
    AND gm.role IN ('admin', 'leader')
  );
$$;

-- Check if user is owner of a group
CREATE OR REPLACE FUNCTION public.is_group_owner(group_uuid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.groups g
    WHERE g.id = group_uuid
    AND g.owner_id = public.get_user_rider_id()
  );
$$;

-- =============================================
-- 3. Updated_at Trigger Function
-- =============================================

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

-- Apply triggers
CREATE TRIGGER update_riders_updated_at
  BEFORE UPDATE ON public.riders
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_groups_updated_at
  BEFORE UPDATE ON public.groups
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- =============================================
-- 4. Enable RLS on All Tables
-- =============================================

ALTER TABLE public.riders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gps_data ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waypoints ENABLE ROW LEVEL SECURITY;

-- =============================================
-- 5. RLS Policies for riders
-- =============================================

CREATE POLICY "Users can view their own profile"
  ON public.riders FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY "Users can view profiles of group members"
  ON public.riders FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.group_memberships gm1
      JOIN public.group_memberships gm2 ON gm1.group_id = gm2.group_id
      WHERE gm1.rider_id = riders.id
      AND gm2.rider_id = public.get_user_rider_id()
    )
  );

CREATE POLICY "Authenticated users can create their profile"
  ON public.riders FOR INSERT
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can update their own profile"
  ON public.riders FOR UPDATE
  USING (user_id = auth.uid());

-- =============================================
-- 6. RLS Policies for groups
-- =============================================

CREATE POLICY "Users can view public groups"
  ON public.groups FOR SELECT
  USING (is_public = true);

CREATE POLICY "Members can view their groups"
  ON public.groups FOR SELECT
  USING (public.is_group_member(id));

CREATE POLICY "Authenticated users can create groups"
  ON public.groups FOR INSERT
  WITH CHECK (owner_id = public.get_user_rider_id());

CREATE POLICY "Owners can update their groups"
  ON public.groups FOR UPDATE
  USING (public.is_group_owner(id));

CREATE POLICY "Owners can delete their groups"
  ON public.groups FOR DELETE
  USING (public.is_group_owner(id));

-- =============================================
-- 7. RLS Policies for group_memberships
-- =============================================

CREATE POLICY "Users can view their own memberships"
  ON public.group_memberships FOR SELECT
  USING (rider_id = public.get_user_rider_id());

CREATE POLICY "Admins can view all memberships in their groups"
  ON public.group_memberships FOR SELECT
  USING (public.is_group_admin(group_id));

CREATE POLICY "Group owners can add members"
  ON public.group_memberships FOR INSERT
  WITH CHECK (public.is_group_owner(group_id) OR public.is_group_admin(group_id));

CREATE POLICY "Users can join public groups"
  ON public.group_memberships FOR INSERT
  WITH CHECK (
    rider_id = public.get_user_rider_id()
    AND EXISTS (SELECT 1 FROM public.groups g WHERE g.id = group_id AND g.is_public = true)
  );

CREATE POLICY "Users can leave groups"
  ON public.group_memberships FOR DELETE
  USING (rider_id = public.get_user_rider_id());

CREATE POLICY "Admins can remove members"
  ON public.group_memberships FOR DELETE
  USING (public.is_group_admin(group_id));

-- =============================================
-- 8. RLS Policies for gps_data
-- =============================================

CREATE POLICY "Group members can view location data"
  ON public.gps_data FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.group_memberships gm
      WHERE gm.id = gps_data.group_membership_id
      AND public.is_group_member(gm.group_id)
    )
  );

CREATE POLICY "Users can insert their own location data"
  ON public.gps_data FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.group_memberships gm
      WHERE gm.id = group_membership_id
      AND gm.rider_id = public.get_user_rider_id()
    )
  );

-- =============================================
-- 9. RLS Policies for waypoints
-- =============================================

CREATE POLICY "Group members can view waypoints"
  ON public.waypoints FOR SELECT
  USING (public.is_group_member(group_id));

CREATE POLICY "Admins can create waypoints"
  ON public.waypoints FOR INSERT
  WITH CHECK (public.is_group_admin(group_id) OR public.is_group_owner(group_id));

CREATE POLICY "Admins can update waypoints"
  ON public.waypoints FOR UPDATE
  USING (public.is_group_admin(group_id) OR public.is_group_owner(group_id));

CREATE POLICY "Admins can delete waypoints"
  ON public.waypoints FOR DELETE
  USING (public.is_group_admin(group_id) OR public.is_group_owner(group_id));

-- =============================================
-- 10. Enable Realtime for location tracking
-- =============================================

ALTER PUBLICATION supabase_realtime ADD TABLE public.gps_data;
ALTER PUBLICATION supabase_realtime ADD TABLE public.group_memberships;
ALTER PUBLICATION supabase_realtime ADD TABLE public.groups;

-- =============================================
-- 11. Indexes for Performance
-- =============================================

CREATE INDEX idx_gps_data_membership ON public.gps_data(group_membership_id);
CREATE INDEX idx_gps_data_recorded_at ON public.gps_data(recorded_at DESC);
CREATE INDEX idx_group_memberships_group ON public.group_memberships(group_id);
CREATE INDEX idx_group_memberships_rider ON public.group_memberships(rider_id);
CREATE INDEX idx_groups_code ON public.groups(code);
CREATE INDEX idx_waypoints_group ON public.waypoints(group_id);