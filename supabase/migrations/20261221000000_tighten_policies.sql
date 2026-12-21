-- Security hardening (audit 2026-12-21)

-- 1. Joining a public group always makes you a plain member (no self-promotion to admin/leader)
drop policy if exists "Users can join public groups" on public.group_memberships;
create policy "Users can join public groups" on public.group_memberships
  for insert to authenticated
  with check (
    rider_id = private.get_user_rider_id()
    and role = 'member'
    and exists (select 1 from public.groups g where g.id = group_memberships.group_id and g.is_public = true)
  );

-- 2. A profile stays owned by the same account after an update
drop policy if exists "Users can update their own profile" on public.riders;
create policy "Users can update their own profile" on public.riders
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- 3. Only the ride's owner/admins can post "system" notices (like commands)
drop policy if exists "Members can post as themselves" on public.messages;
create policy "Members can post as themselves" on public.messages
  for insert to authenticated
  with check (
    rider_id = private.get_user_rider_id()
    and private.is_group_member(group_id)
    and (type not in ('command', 'system') or private.is_group_admin(group_id) or private.is_group_owner(group_id))
  );
