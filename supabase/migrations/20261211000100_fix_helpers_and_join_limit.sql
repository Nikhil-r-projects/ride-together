-- Helper functions moved to the private schema must call each other there
-- (SQL function bodies are resolved by name, unlike RLS policies).
CREATE OR REPLACE FUNCTION private.is_group_member(group_uuid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, private
AS $$ SELECT EXISTS (SELECT 1 FROM public.group_memberships gm WHERE gm.group_id = group_uuid AND gm.rider_id = private.get_user_rider_id()); $$;

CREATE OR REPLACE FUNCTION private.is_group_admin(group_uuid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, private
AS $$ SELECT EXISTS (SELECT 1 FROM public.group_memberships gm WHERE gm.group_id = group_uuid AND gm.rider_id = private.get_user_rider_id() AND gm.role IN ('admin','leader')); $$;

CREATE OR REPLACE FUNCTION private.is_group_owner(group_uuid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, private
AS $$ SELECT EXISTS (SELECT 1 FROM public.groups g WHERE g.id = group_uuid AND g.owner_id = private.get_user_rider_id()); $$;

CREATE OR REPLACE FUNCTION public.delete_my_data()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private
AS $$
DECLARE v_rider uuid := private.get_user_rider_id();
BEGIN
  IF v_rider IS NULL THEN RETURN; END IF;
  DELETE FROM public.groups WHERE owner_id = v_rider;
  DELETE FROM public.messages WHERE rider_id = v_rider;
  DELETE FROM public.riders WHERE id = v_rider;
END;
$$;

-- Brute-force guard for ride codes: max 10 wrong codes per rider per 10 minutes
CREATE TABLE IF NOT EXISTS private.join_attempts (
  rider_id uuid NOT NULL,
  attempted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_join_attempts_rider_time ON private.join_attempts(rider_id, attempted_at DESC);
REVOKE ALL ON private.join_attempts FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.join_group_by_code(group_code text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private
AS $$
DECLARE
  v_rider uuid := private.get_user_rider_id();
  v_group uuid;
BEGIN
  IF v_rider IS NULL THEN RAISE EXCEPTION 'Rider profile not found'; END IF;
  IF (SELECT count(*) FROM private.join_attempts WHERE rider_id = v_rider AND attempted_at > now() - interval '10 minutes') >= 10 THEN
    RAISE EXCEPTION 'Too many attempts — wait a few minutes';
  END IF;
  SELECT id INTO v_group FROM public.groups WHERE code = upper(trim(group_code)) AND status <> 'completed';
  IF v_group IS NULL THEN
    -- return (don't raise) so this row is kept and failed guesses are counted
    INSERT INTO private.join_attempts (rider_id) VALUES (v_rider);
    DELETE FROM private.join_attempts WHERE attempted_at < now() - interval '1 day';
    RETURN NULL;
  END IF;
  INSERT INTO public.group_memberships (group_id, rider_id, role) VALUES (v_group, v_rider, 'member')
  ON CONFLICT (group_id, rider_id) DO NOTHING;
  RETURN v_group;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.join_group_by_code(text), public.delete_my_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_group_by_code(text), public.delete_my_data() TO authenticated;
