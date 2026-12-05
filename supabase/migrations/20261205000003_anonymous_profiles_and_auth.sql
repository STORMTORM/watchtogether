-- WatchTogether: Anonymous Auth profiles & auth.uid()-secured room RPCs

-- 1. Profiles table linked 1:1 with auth.users
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),

  constraint profiles_username_length_chk check (char_length(trim(username)) between 3 and 32)
);

create index if not exists profiles_last_seen_at_idx
  on public.profiles (last_seen_at);

create index if not exists profiles_username_idx
  on public.profiles (username);

alter table public.profiles enable row level security;

-- Authenticated (including anonymous auth) users can read profiles
create policy "Authenticated users can view profiles"
  on public.profiles
  for select
  to authenticated
  using (true);

-- Users can only insert their own profile matching auth.uid()
create policy "Users can insert own profile"
  on public.profiles
  for insert
  to authenticated
  with check (auth.uid() = id);

-- Users can only update their own profile matching auth.uid()
create policy "Users can update own profile"
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- 2. Upgrade rooms & room_participants to reference profiles(id) as UUID
-- Clean up any pre-auth rows so foreign key constraints can be applied cleanly
delete from public.room_participants;
delete from public.rooms;

alter table public.rooms
  alter column host_guest_id drop not null,
  alter column host_guest_id type uuid using host_guest_id::uuid;

alter table public.rooms
  add constraint rooms_host_guest_id_fkey
  foreign key (host_guest_id) references public.profiles(id) on delete set null;

alter table public.room_participants
  alter column guest_id type uuid using guest_id::uuid;

alter table public.room_participants
  add constraint room_participants_guest_id_fkey
  foreign key (guest_id) references public.profiles(id) on delete cascade;

-- 3. Drop old unauthenticated RPC signatures
drop function if exists public.create_room(text, boolean, text, text, text);
drop function if exists public.join_room_by_code(text, text, text);
drop function if exists public.get_room_details(uuid, text);
drop function if exists public.set_participant_ready(uuid, text, boolean);
drop function if exists public.update_room_state(uuid, text, text, text, text, double precision);
drop function if exists public.leave_room(uuid, text);

-- 4. Recreate RPCs using auth.uid() exclusively (never trusting client-supplied UUIDs)

create or replace function public.create_room(
  p_name text,
  p_is_public boolean,
  p_selected_media_title text default null
)
returns public.rooms
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_username text;
  v_code text;
  v_room public.rooms;
  v_attempts int := 0;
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

  if char_length(trim(coalesce(p_name, ''))) < 1 then
    raise exception 'Room name is required';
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
    v_uid,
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
    v_uid,
    v_username,
    'host',
    true
  );

  return v_room;
end;
$$;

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
  limit 1;

  if not found then
    raise exception 'Room not found or has expired';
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
    last_seen_at = now();

  return v_room;
end;
$$;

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

  if not v_room.is_public and not v_is_member then
    raise exception 'Access denied to private room';
  end if;

  -- Always surface the authoritative username from profiles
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

create or replace function public.set_participant_ready(
  p_room_id uuid,
  p_is_ready boolean
)
returns public.room_participants
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_participant public.room_participants;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  update public.room_participants
  set
    is_ready = coalesce(p_is_ready, false),
    last_seen_at = now()
  where room_id = p_room_id
    and guest_id = v_uid
  returning * into v_participant;

  if not found then
    raise exception 'Participant not found in room';
  end if;

  return v_participant;
end;
$$;

create or replace function public.update_room_state(
  p_room_id uuid,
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
  v_uid uuid := auth.uid();
  v_room public.rooms;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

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
    and host_guest_id = v_uid
    and expires_at > now()
  returning * into v_room;

  if not found then
    raise exception 'Only the host can update an active room';
  end if;

  return v_room;
end;
$$;

create or replace function public.leave_room(
  p_room_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_host boolean;
  v_next_host uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select (host_guest_id = v_uid)
  into v_is_host
  from public.rooms
  where id = p_room_id;

  delete from public.room_participants
  where room_id = p_room_id
    and guest_id = v_uid;

  if v_is_host then
    -- Reassign host to earliest remaining participant if any; otherwise end room
    select guest_id into v_next_host
    from public.room_participants
    where room_id = p_room_id
    order by joined_at asc
    limit 1;

    if v_next_host is not null then
      update public.rooms
      set host_guest_id = v_next_host
      where id = p_room_id;

      update public.room_participants
      set role = 'host', is_ready = true
      where room_id = p_room_id and guest_id = v_next_host;
    else
      update public.rooms
      set status = 'ended', host_guest_id = null
      where id = p_room_id;
    end if;
  end if;
end;
$$;

grant execute on function public.create_room(text, boolean, text) to authenticated;
grant execute on function public.join_room_by_code(text) to authenticated;
grant execute on function public.get_room_details(uuid) to authenticated;
grant execute on function public.set_participant_ready(uuid, boolean) to authenticated;
grant execute on function public.update_room_state(uuid, text, text, text, double precision) to authenticated;
grant execute on function public.leave_room(uuid) to authenticated;
