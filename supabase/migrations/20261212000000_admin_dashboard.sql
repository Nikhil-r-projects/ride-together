-- Admin dashboard: a server-checked allow-list of Google accounts and read/act functions.
-- Nothing here is reachable by ordinary riders: every function checks private.is_app_admin()
-- on the server, so finding the /admin link is not enough to see anything.

create table if not exists private.app_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);
revoke all on private.app_admins from anon, authenticated;

create or replace function private.is_app_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.app_admins a where a.user_id = (select auth.uid()));
$$;

-- Owner's accounts (by sign-in email, so no ids are hard-coded)
insert into private.app_admins (user_id)
select id from auth.users where lower(email) in ('nikhilr1216@gmail.com', 'peaceworthyz124@gmail.com')
on conflict do nothing;

create or replace function public.admin_whoami()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_app_admin();
$$;

-- All rides with a quick live summary
create or replace function public.admin_list_groups()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_app_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(row_to_json(x) order by x.last_activity desc nulls last)
    from (
      select g.id, g.name, g.code, g.status, g.created_at,
             g.destination_address, g.destination_lat, g.destination_lng,
             (select coalesce(r.display_name, r.username) from public.riders r where r.id = g.owner_id) as leader,
             (select count(*) from public.group_memberships m where m.group_id = g.id) as members,
             (select count(distinct m.id) from public.group_memberships m
                join public.gps_data d on d.group_membership_id = m.id
               where m.group_id = g.id and d.recorded_at > now() - interval '2 minutes') as live_now,
             (select count(*) from public.messages s where s.group_id = g.id and s.type = 'sos'
                and s.created_at > now() - interval '24 hours') as sos_24h,
             greatest(g.updated_at,
               (select max(d.recorded_at) from public.gps_data d join public.group_memberships m on m.id = d.group_membership_id where m.group_id = g.id),
               (select max(s.created_at) from public.messages s where s.group_id = g.id)) as last_activity
      from public.groups g
    ) x
  ), '[]'::jsonb);
end $$;

-- One ride in full: members with last position + recent trail, plan (stops + destination), chat
create or replace function public.admin_group_detail(gid uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare res jsonb;
begin
  if not private.is_app_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select jsonb_build_object(
    'group', (select row_to_json(g) from (
        select g.id, g.name, g.code, g.status, g.created_at, g.speed_limit,
               g.destination_address, g.destination_lat, g.destination_lng, g.owner_id
        from public.groups g where g.id = gid) g),
    'members', coalesce((select jsonb_agg(jsonb_build_object(
        'membership_id', m.id, 'rider_id', r.id, 'role', m.role, 'joined_at', m.joined_at,
        'name', coalesce(r.display_name, r.username), 'bike', r.bike, 'blood_group', r.blood_group,
        'emergency_name', r.emergency_name, 'emergency_phone', r.emergency_phone,
        'battery', r.battery_level, 'is_leader', r.id = (select owner_id from public.groups where id = gid),
        'last', (select row_to_json(d) from (select d.lat, d.lng, d.speed, d.heading, d.accuracy, d.recorded_at
                   from public.gps_data d where d.group_membership_id = m.id order by d.recorded_at desc limit 1) d),
        'trail', coalesce((select jsonb_agg(jsonb_build_array(t.lat, t.lng) order by t.recorded_at)
                   from (select d.lat, d.lng, d.recorded_at from public.gps_data d
                          where d.group_membership_id = m.id and d.recorded_at > now() - interval '12 hours'
                          order by d.recorded_at desc limit 400) t), '[]'::jsonb)
      ) order by m.joined_at)
      from public.group_memberships m join public.riders r on r.id = m.rider_id
      where m.group_id = gid), '[]'::jsonb),
    'waypoints', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'lat', w.lat, 'lng', w.lng, 'type', w.type)
        order by w.order_index nulls last, w.created_at)
      from public.waypoints w where w.group_id = gid), '[]'::jsonb),
    'messages', coalesce((select jsonb_agg(row_to_json(t) order by t.created_at) from (
        select s.id, s.type, s.content, s.lat, s.lng, s.created_at,
               (select coalesce(r.display_name, r.username) from public.riders r where r.id = s.rider_id) as rider
        from public.messages s where s.group_id = gid order by s.created_at desc limit 60) t), '[]'::jsonb)
  ) into res;
  return res;
end $$;

create or replace function public.admin_end_group(gid uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_app_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.groups set status = 'completed', updated_at = now() where id = gid;
end $$;

create or replace function public.admin_remove_member(membership uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_app_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  delete from public.group_memberships where id = membership;
end $$;

revoke all on function public.admin_whoami(), public.admin_list_groups(), public.admin_group_detail(uuid),
  public.admin_end_group(uuid), public.admin_remove_member(uuid) from public, anon;
grant execute on function public.admin_whoami(), public.admin_list_groups(), public.admin_group_detail(uuid),
  public.admin_end_group(uuid), public.admin_remove_member(uuid) to authenticated;
revoke all on function private.is_app_admin() from public, anon;
grant execute on function private.is_app_admin() to authenticated;
