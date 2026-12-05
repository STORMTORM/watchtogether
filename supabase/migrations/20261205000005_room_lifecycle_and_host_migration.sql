-- WatchTogether: Room lifecycle, host migration, 5-minute empty grace period, and end_room

-- 1. Track 5-minute grace period when all participants leave a room
alter table public.rooms
  add column if not exists empty_grace_until timestamptz null;

create index if not exists rooms_empty_grace_idx
  on public.rooms (empty_grace_until)
  where empty_grace_until is not null;

-- Update public room SELECT policy so rooms in grace period or expired are hidden
drop policy if exists "Public active rooms are viewable" on public.rooms;
create policy "Public active rooms are viewable"
  on public.rooms
  for select
  to anon, authenticated
  using (
    is_public = true
    and status <> 'ended'
    and expires_at > now()
    and (empty_grace_until is null or empty_grace_until > now())
  );

-- 2. Update join_room_by_code:
--    - Lock room row (FOR UPDATE) to avoid race conditions with leave_room / end_room
--    - Cancel empty_grace_until if someone rejoins during the 5-minute grace period
--    - Assign host to the joining user if room had no host (e.g., everyone had left)
create or replace function public.join_room_by_code(
  p_room_code text
)
returns public.rooms
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_username text;
  v_room public.rooms;
  v_normalized_code text := upper(trim(coalesce(p_room_code, '')));
  v_role text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select username into v_username
  from public.profiles
  where id = v_uid;

  if v_username is null then
    raise exception 'Profile not initialized';
  end if;

  if char_length(v_normalized_code) <> 6 then
    raise exception 'Room code must be 6 characters';
  end if;

  select *
  into v_room
  from public.rooms
  where room_code = v_normalized_code
    and status <> 'ended'
    and expires_at > now()
    and (empty_grace_until is null or empty_grace_until > now())
  for update;

  if not found then
    raise exception 'Room not found or has expired';
  end if;

  -- Cancel grace period and assign host if room was empty
  if v_room.host_guest_id is null or v_room.empty_grace_until is not null then
    update public.rooms
    set
      empty_grace_until = null,
      host_guest_id = coalesce(v_room.host_guest_id, v_uid)
    where id = v_room.id
    returning * into v_room;
  end if;

  v_role := case
    when v_room.host_guest_id = v_uid then 'host'
    else 'participant'
  end;

  insert into public.room_participants (
    room_id,
    guest_id,
    display_name,
    role,
    is_ready,
    last_seen_at
  )
  values (
    v_room.id,
    v_uid,
    v_username,
    v_role,
    v_role = 'host',
    now()
  )
  on conflict (room_id, guest_id)
  do update set
    display_name = excluded.display_name,
    role = v_role,
    last_seen_at = now();

  return v_room;
end;
$$;

-- 3. Update get_room_details:
--    - Respect empty_grace_until expiration
--    - Return room even if status = 'ended' so clients detect host ending the room
create or replace function public.get_room_details(
  p_room_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_participants jsonb;
  v_is_member boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select *
  into v_room
  from public.rooms
  where id = p_room_id
    and expires_at > now()
    and (empty_grace_until is null or empty_grace_until > now())
  limit 1;

  if not found then
    raise exception 'Room not found or has expired';
  end if;

  select exists(
    select 1
    from public.room_participants
    where room_id = p_room_id
      and guest_id = v_uid
  ) into v_is_member;

  if not v_room.is_public and not v_is_member and v_room.status <> 'ended' then
    raise exception 'Access denied to private room';
  end if;

  select coalesce(
    jsonb_agg(
      (to_jsonb(rp) || jsonb_build_object('display_name', coalesce(p.username, rp.display_name)))
      order by rp.joined_at asc
    ),
    '[]'::jsonb
  )
  into v_participants
  from public.room_participants rp
  left join public.profiles p on p.id = rp.guest_id
  where rp.room_id = p_room_id;

  return jsonb_build_object(
    'room', to_jsonb(v_room),
    'participants', v_participants
  );
end;
$$;

-- 4. Update leave_room:
--    - Lock room row (FOR UPDATE)
--    - Remove caller from room_participants
--    - If host leaves while others remain: transfer host to earliest joined participant
--    - If everyone has left (0 remaining): set empty_grace_until = now() + 5 minutes
--    - Returns JSON describing whether host migrated or grace period started
drop function if exists public.leave_room(uuid);

create or replace function public.leave_room(
  p_room_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_next_host_id uuid;
  v_next_host_username text;
  v_remaining_count integer;
  v_grace_until timestamptz := null;
  v_host_migrated boolean := false;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select *
  into v_room
  from public.rooms
  where id = p_room_id
  for update;

  if not found then
    return jsonb_build_object(
      'host_migrated', false,
      'new_host_guest_id', null,
      'new_host_username', null,
      'empty_grace_until', null
    );
  end if;

  delete from public.room_participants
  where room_id = p_room_id
    and guest_id = v_uid;

  select count(*)
  into v_remaining_count
  from public.room_participants
  where room_id = p_room_id;

  if v_remaining_count = 0 then
    v_grace_until := now() + interval '5 minutes';
    update public.rooms
    set
      host_guest_id = null,
      empty_grace_until = v_grace_until
    where id = p_room_id;
  elsif v_room.host_guest_id = v_uid then
    select rp.guest_id, coalesce(p.username, rp.display_name)
    into v_next_host_id, v_next_host_username
    from public.room_participants rp
    left join public.profiles p on p.id = rp.guest_id
    where rp.room_id = p_room_id
    order by rp.joined_at asc
    limit 1;

    if v_next_host_id is not null then
      update public.rooms
      set host_guest_id = v_next_host_id
      where id = p_room_id;

      update public.room_participants
      set role = 'host', is_ready = true
      where room_id = p_room_id
        and guest_id = v_next_host_id;

      v_host_migrated := true;
    end if;
  end if;

  return jsonb_build_object(
    'host_migrated', v_host_migrated,
    'new_host_guest_id', v_next_host_id,
    'new_host_username', v_next_host_username,
    'empty_grace_until', v_grace_until
  );
end;
$$;

-- 5. Add end_room: host explicitly ends the room for everyone immediately
create or replace function public.end_room(
  p_room_id uuid
)
returns public.rooms
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  update public.rooms
  set
    status = 'ended',
    playback_status = 'paused',
    playback_updated_at = now(),
    empty_grace_until = null
  where id = p_room_id
    and host_guest_id = v_uid
  returning * into v_room;

  if not found then
    raise exception 'Only the host can end the room';
  end if;

  return v_room;
end;
$$;

grant execute on function public.leave_room(uuid) to authenticated;
grant execute on function public.end_room(uuid) to authenticated;

-- 6. Update 7-day cleanup to also disband rooms whose 5-minute empty grace period expired
create or replace function public.cleanup_inactive_profiles_and_rooms()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cutoff timestamptz := now() - interval '7 days';
  v_reassigned_rooms integer := 0;
  v_deleted_empty_rooms integer := 0;
  v_deleted_expired_rooms integer := 0;
  v_deleted_profiles integer := 0;
  v_room record;
  v_new_host uuid;
begin
  for v_room in
    select r.id
    from public.rooms r
    join public.profiles p on p.id = r.host_guest_id
    where p.last_seen_at < v_cutoff
      and r.status <> 'ended'
      and r.expires_at > now()
  loop
    select rp.guest_id
    into v_new_host
    from public.room_participants rp
    join public.profiles ap on ap.id = rp.guest_id
    where rp.room_id = v_room.id
      and ap.last_seen_at >= v_cutoff
    order by rp.joined_at asc
    limit 1;

    if v_new_host is not null then
      update public.rooms
      set host_guest_id = v_new_host
      where id = v_room.id;

      update public.room_participants
      set role = 'host', is_ready = true
      where room_id = v_room.id
        and guest_id = v_new_host;

      v_reassigned_rooms := v_reassigned_rooms + 1;
    else
      delete from public.rooms where id = v_room.id;
      v_deleted_empty_rooms := v_deleted_empty_rooms + 1;
    end if;
  end loop;

  delete from public.profiles
  where last_seen_at < v_cutoff;
  get diagnostics v_deleted_profiles = row_count;

  delete from public.rooms
  where expires_at <= now()
     or (empty_grace_until is not null and empty_grace_until <= now())
     or (status = 'ended' and playback_updated_at < now() - interval '1 hour');
  get diagnostics v_deleted_expired_rooms = row_count;

  return jsonb_build_object(
    'reassigned_rooms', v_reassigned_rooms,
    'deleted_empty_rooms', v_deleted_empty_rooms,
    'deleted_profiles', v_deleted_profiles,
    'deleted_expired_rooms', v_deleted_expired_rooms
  );
end;
$$;

revoke all on function public.cleanup_inactive_profiles_and_rooms() from public;
revoke all on function public.cleanup_inactive_profiles_and_rooms() from anon;
revoke all on function public.cleanup_inactive_profiles_and_rooms() from authenticated;
