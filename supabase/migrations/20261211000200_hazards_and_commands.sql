-- Hazard reports and leader commands in the group chat stream
ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_type_check;
ALTER TABLE public.messages ADD CONSTRAINT messages_type_check
  CHECK (type IN ('text', 'location', 'system', 'sos', 'wait_for_me', 'hazard', 'command'));

-- Only the ride's leader/admin may send "command" messages (Regroup, Fuel stop…)
DROP POLICY "Members can post as themselves" ON public.messages;
CREATE POLICY "Members can post as themselves" ON public.messages FOR INSERT
  WITH CHECK (
    rider_id = private.get_user_rider_id()
    AND private.is_group_member(group_id)
    AND (type <> 'command' OR private.is_group_admin(group_id) OR private.is_group_owner(group_id))
  );

ALTER TABLE public.messages ADD CONSTRAINT messages_geo_range
  CHECK ((lat IS NULL OR lat BETWEEN -90 AND 90) AND (lng IS NULL OR lng BETWEEN -180 AND 180));
