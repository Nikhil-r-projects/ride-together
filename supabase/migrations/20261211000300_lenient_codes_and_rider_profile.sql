-- Ride codes: ignore spaces/dashes and look-alike characters (0/O, 1/I/L, 8/B, 5/S, 2/Z)
create or replace function private.canon_code(c text) returns text
language sql immutable set search_path = pg_catalog as $$
  select translate(regexp_replace(upper(coalesce(c,'')), '[^A-Z0-9]', '', 'g'), '0O1IL8B5S2Z', 'OOIIIBBSSZZ')
$$;

create index if not exists groups_canon_code_idx on public.groups (private.canon_code(code));

create or replace function public.join_group_by_code(group_code text)
 returns uuid language plpgsql security definer set search_path to 'public', 'private'
as $function$
declare
  v_rider uuid := private.get_user_rider_id();
  v_group uuid;
begin
  if v_rider is null then raise exception 'Rider profile not found'; end if;
  if (select count(*) from private.join_attempts where rider_id = v_rider and attempted_at > now() - interval '10 minutes') >= 10 then
    raise exception 'Too many attempts — wait a few minutes';
  end if;
  select id into v_group from public.groups
   where private.canon_code(code) = private.canon_code(group_code) and status <> 'completed'
   order by created_at desc limit 1;
  if v_group is null then
    insert into private.join_attempts (rider_id) values (v_rider);
    delete from private.join_attempts where attempted_at < now() - interval '1 day';
    return null;
  end if;
  insert into public.group_memberships (group_id, rider_id, role) values (v_group, v_rider, 'member')
  on conflict (group_id, rider_id) do nothing;
  return v_group;
end;
$function$;

-- Rider profile: things the crew needs in an emergency (visible only to co-riders via existing RLS)
alter table public.riders
  add column if not exists bike text,
  add column if not exists blood_group text,
  add column if not exists emergency_name text,
  add column if not exists emergency_phone text;

alter table public.riders
  add constraint riders_bike_len check (bike is null or char_length(bike) <= 40),
  add constraint riders_blood_chk check (blood_group is null or blood_group in ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
  add constraint riders_em_name_len check (emergency_name is null or char_length(emergency_name) <= 40),
  add constraint riders_em_phone_chk check (emergency_phone is null or emergency_phone ~ '^\+?[0-9 ]{6,18}$');
