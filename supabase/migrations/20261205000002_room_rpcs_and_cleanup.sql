-- Secure RPCs for guest-based room lifecycle & cleanup

create or replace function public.generate_room_code()
returns text
language plpgsql
set search_path = public
as $$
declare
  chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code text := '';
  i integer;
begin
  for i in 1..6 loop
    code := code || substr(chars, floor(random() * length(chars) + 1)::int, 1);
  end loop;
  return code;
end;
$$;

create or replace function public.create_room(
  p_name text,
  p_is_public boolean,
  p_host_guest_id text,
  p_host_display_name text,
  p_selected_media_title text default null
)
returns public.rooms
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_room public.rooms;
  v_attempts int := 0;
begin
  if char_length(trim(coalesce(p_name, ''))) < 1 then
    raise exception 'Room name is required';
  end if;
  if char_length(trim(coalesce(p_host_guest_id, ''))) < 8 then
    raise exception 'Invalid guest identity';
  end if;
  if char_length(trim(coalesce(p_host_display_name, ''))) < 1 then
    raise exception 'Display name is required';
  end if;

  loop
    v_attempts := v_attempts + 1;
    v_code := public.generate_room_code();
    exit when not exists (select 1 from public.rooms where room_code = v_code);
    if v_attempts >= 10 then
      raise exception 'Could not allocate unique room code';
    end if;
  end loop;

  insert into public.rooms (
    room_code,
    name,
    is_public,
    host_guest_id,
    status,
    selected_media_title
  )
  values (
    v_code,
    trim(p_name),
    coalesce(p_is_public, false),
    p_host_guest_id,
    'lobby',
    nullif(trim(coalesce(p_selected_media_title, '')), '')
  )
  returning * into v_room;

  insert into public.room_participants (
    room_id,
    guest_id,
    display_name,
    role,
    is_ready
  )
  values (
    v_room.id,
    p_host_guest_id,
    trim(p_host_display_name),
    'host',
    true
  );

  return v_room;
end;
$$;

create or replace function public.join_room_by_code(
  p_room_code text,
  p_guest_id text,
  p_display_name text
)
returns public.rooms
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room public.rooms;
  v_normalized_code text := upper(trim(coalesce(p_room_code, '')));
  v_role text;
begin
  if char_length(v_normalized_code) <> 6 then
    raise exception 'Room code must be 6 characters';
  end if;
  if char_length(trim(coalesce(p_guest_id, ''))) < 8 then
    raise exception 'Invalid guest identity';
  end if;
  if char_length(trim(coalesce(p_display_name, ''))) < 1 then
    raise exception 'Display name is required';
  end if;

  select *
  into v_room
  from public.rooms
  where room_code = v_normalized_code
    and status <> 'ended'
    and expires_at > now()
  limit 1;

  if not found then
    raise exception 'Room not found or has expired';
  end if;

  v_role := case
    when v_room.host_guest_id = p_guest_id then 'host'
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
    p_guest_id,
    trim(p_display_name),
    v_role,
    v_role = 'host',
    now()
  )
  on conflict (room_id, guest_id)
  do update set
    display_name = excluded.display_name,
    last_seen_at = now();

  return v_room;
end;
$$;

create or replace function public.get_room_details(
  p_room_id uuid,
  p_guest_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room public.rooms;
  v_participants jsonb;
  v_is_member boolean;
begin
  select *
  into v_room
  from public.rooms
  where id = p_room_id
    and expires_at > now()
  limit 1;

  if not found then
    raise exception 'Room not found or has expired';
  end if;

  select exists(
    select 1
    from public.room_participants
    where room_id = p_room_id
      and guest_id = p_guest_id
  ) into v_is_member;

  if not v_room.is_public and not v_is_member then
    raise exception 'Access denied to private room';
  end if;

  select coalesce(jsonb_agg(to_jsonb(rp) order by rp.joined_at asc), '[]'::jsonb)
  into v_participants
  from public.room_participants rp
  where rp.room_id = p_room_id;

  return jsonb_build_object(
    'room', to_jsonb(v_room),
    'participants', v_participants
  );
end;
$$;

create or replace function public.set_participant_ready(
  p_room_id uuid,
  p_guest_id text,
  p_is_ready boolean
)
returns public.room_participants
language plpgsql
security definer
set search_path = public
as $$
declare
  v_participant public.room_participants;
begin
  update public.room_participants
  set
    is_ready = coalesce(p_is_ready, false),
    last_seen_at = now()
  where room_id = p_room_id
    and guest_id = p_guest_id
  returning * into v_participant;

  if not found then
    raise exception 'Participant not found in room';
  end if;

  return v_participant;
end;
$$;

create or replace function public.update_room_state(
  p_room_id uuid,
  p_guest_id text,
  p_status text default null,
  p_selected_media_title text default null,
  p_playback_status text default null,
  p_playback_position double precision default null
)
returns public.rooms
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room public.rooms;
begin
  update public.rooms
  set
    status = coalesce(p_status, status),
    selected_media_title = case
      when p_selected_media_title is not null then nullif(trim(p_selected_media_title), '')
      else selected_media_title
    end,
    playback_status = coalesce(p_playback_status, playback_status),
    playback_position = coalesce(p_playback_position, playback_position),
    playback_updated_at = case
      when p_playback_status is not null or p_playback_position is not null then now()
      else playback_updated_at
    end
  where id = p_room_id
    and host_guest_id = p_guest_id
    and expires_at > now()
  returning * into v_room;

  if not found then
    raise exception 'Only the host can update an active room';
  end if;

  return v_room;
end;
$$;

create or replace function public.leave_room(
  p_room_id uuid,
  p_guest_id text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_host boolean;
begin
  select (host_guest_id = p_guest_id)
  into v_is_host
  from public.rooms
  where id = p_room_id;

  delete from public.room_participants
  where room_id = p_room_id
    and guest_id = p_guest_id;

  if v_is_host then
    update public.rooms
    set status = 'ended'
    where id = p_room_id;
  end if;
end;
$$;

-- Room expiration cleanup function
create or replace function public.cleanup_expired_rooms()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer;
begin
  delete from public.rooms
  where expires_at <= now()
     or (status = 'ended' and playback_updated_at < now() - interval '1 hour');

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

-- Grant execute on client-callable RPCs to anon and authenticated roles
grant execute on function public.create_room(text, boolean, text, text, text) to anon, authenticated;
grant execute on function public.join_room_by_code(text, text, text) to anon, authenticated;
grant execute on function public.get_room_details(uuid, text) to anon, authenticated;
grant execute on function public.set_participant_ready(uuid, text, boolean) to anon, authenticated;
grant execute on function public.update_room_state(uuid, text, text, text, text, double precision) to anon, authenticated;
grant execute on function public.leave_room(uuid, text) to anon, authenticated;

-- Optional scheduled cleanup if pg_cron is enabled in Supabase:
-- select cron.schedule('cleanup-expired-rooms', '0 * * * *', $$select public.cleanup_expired_rooms();$$);
