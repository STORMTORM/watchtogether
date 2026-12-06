-- WatchTogether: Consolidated initial schema
-- Tables: profiles, rooms, room_participants, room_media
-- Auth: Supabase Anonymous Auth (auth.uid() = profiles.id)

create extension if not exists pgcrypto;

-- ============================================================================
-- 1. Tables & Indexes
-- ============================================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),

  constraint profiles_username_length_chk check (char_length(trim(username)) between 2 and 32)
);

create index if not exists profiles_last_seen_at_idx
  on public.profiles (last_seen_at);

create index if not exists profiles_username_idx
  on public.profiles (username);

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text not null unique,
  name text not null,
  is_public boolean not null default false,
  host_guest_id uuid null references public.profiles(id) on delete set null,
  status text not null default 'lobby',
  selected_media_title text null,
  playback_status text not null default 'paused',
  playback_position double precision not null default 0,
  playback_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '100 years'),
  empty_grace_until timestamptz null,

  constraint rooms_code_format_chk check (room_code ~ '^[A-Z0-9]{6}$'),
  constraint rooms_name_length_chk check (char_length(trim(name)) between 1 and 80),
  constraint rooms_status_chk check (status in ('lobby', 'playing', 'ended')),
  constraint rooms_playback_status_chk check (playback_status in ('playing', 'paused')),
  constraint rooms_playback_position_chk check (playback_position >= 0),
  constraint rooms_expires_after_created_chk check (expires_at > created_at)
);

create index if not exists rooms_public_active_idx
  on public.rooms (created_at desc)
  where is_public = true and status <> 'ended';

create index if not exists rooms_expires_at_idx
  on public.rooms (expires_at);

create index if not exists rooms_empty_grace_idx
  on public.rooms (empty_grace_until)
  where empty_grace_until is not null;

create table if not exists public.room_participants (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  guest_id uuid not null references public.profiles(id) on delete cascade,
  display_name text not null,
  role text not null default 'participant',
  is_ready boolean not null default false,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),

  constraint room_participants_unique_guest unique (room_id, guest_id),
  constraint room_participants_name_length_chk check (char_length(trim(display_name)) between 1 and 40),
  constraint room_participants_role_chk check (role in ('host', 'participant'))
);

create index if not exists room_participants_room_id_idx
  on public.room_participants (room_id);

create index if not exists room_participants_guest_id_idx
  on public.room_participants (guest_id);

create index if not exists room_participants_last_seen_idx
  on public.room_participants (last_seen_at);

create table if not exists public.room_media (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  added_by_guest_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  drive_url text not null,
  created_at timestamptz not null default now(),

  constraint room_media_title_chk check (char_length(trim(title)) between 1 and 120),
  constraint room_media_url_chk check (drive_url ~* '^https?://')
);

create index if not exists room_media_room_id_idx
  on public.room_media (room_id, created_at asc);

alter table public.rooms
  add column if not exists selected_media_id uuid null references public.room_media(id) on delete set null;

-- ============================================================================
-- 2. Row Level Security & Realtime
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.room_participants enable row level security;
alter table public.room_media enable row level security;

drop policy if exists "Authenticated users can view profiles" on public.profiles;
create policy "Authenticated users can view profiles"
  on public.profiles
  for select
  to authenticated
  using (true);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles
  for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "Public active rooms are viewable" on public.rooms;
create policy "Public active rooms are viewable"
  on public.rooms
  for select
  to anon, authenticated
  using (
    is_public = true
    and status <> 'ended'
  );

drop policy if exists "Public room participants are viewable" on public.room_participants;
create policy "Public room participants are viewable"
  on public.room_participants
  for select
  to anon, authenticated
  using (
    guest_id = auth.uid()
    or exists (
      select 1
      from public.rooms r
      where r.id = room_participants.room_id
        and r.is_public = true
        and r.status <> 'ended'
    )
  );

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'rooms'
  ) then
    alter publication supabase_realtime add table public.rooms;
  end if;
end $$;

-- ============================================================================
-- 3. Helper & Room RPCs
-- ============================================================================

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

create or replace function public.get_joined_rooms()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_rooms jsonb;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select coalesce(
    jsonb_agg(
      to_jsonb(r) || jsonb_build_object(
        'participant_count',
        (
          select count(*)::int
          from public.room_participants rp_all
          where rp_all.room_id = r.id
        )
      )
      order by r.created_at desc
    ),
    '[]'::jsonb
  )
  into v_rooms
  from public.rooms r
  where r.status <> 'ended'
    and exists (
      select 1
      from public.room_participants rp
      where rp.room_id = r.id
        and rp.guest_id = v_uid
    );

  return v_rooms;
end;
$$;

create or replace function public.create_room(
  p_name text,
  p_is_public boolean default true,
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
  v_room public.rooms;
  v_code text;
  v_attempts integer := 0;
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

  loop
    v_attempts := v_attempts + 1;
    v_code := public.generate_room_code();

    begin
      insert into public.rooms (
        room_code,
        name,
        host_guest_id,
        is_public,
        status,
        selected_media_title,
        playback_status,
        playback_position,
        expires_at
      )
      values (
        v_code,
        trim(p_name),
        v_uid,
        coalesce(p_is_public, true),
        'lobby',
        nullif(trim(coalesce(p_selected_media_title, '')), ''),
        'paused',
        0,
        now() + interval '100 years'
      )
      returning * into v_room;

      exit;
    exception when unique_violation then
      if v_attempts >= 10 then
        raise exception 'Could not allocate unique room code';
      end if;
    end;
  end loop;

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
    'host',
    true,
    now()
  )
  on conflict (room_id, guest_id)
  do update set
    display_name = excluded.display_name,
    role = 'host',
    is_ready = true,
    last_seen_at = now();

  return v_room;
end;
$$;

create or replace function public.join_room_by_code(
  p_room_code text
)
returns jsonb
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
  v_is_new_member boolean := false;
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
  for update;

  if not found then
    raise exception 'Room not found or has ended';
  end if;

  select not exists(
    select 1
    from public.room_participants
    where room_id = v_room.id
      and guest_id = v_uid
  ) into v_is_new_member;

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

  return jsonb_build_object(
    'room', to_jsonb(v_room),
    'is_new_member', v_is_new_member
  );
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
  v_media jsonb;
  v_is_member boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select *
  into v_room
  from public.rooms
  where id = p_room_id
  limit 1;

  if not found then
    raise exception 'Room not found';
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

  select coalesce(
    jsonb_agg(
      (to_jsonb(rm) || jsonb_build_object('added_by_username', coalesce(p.username, 'Guest')))
      order by rm.created_at asc
    ),
    '[]'::jsonb
  )
  into v_media
  from public.room_media rm
  left join public.profiles p on p.id = rm.added_by_guest_id
  where rm.room_id = p_room_id;

  return jsonb_build_object(
    'room', to_jsonb(v_room),
    'participants', v_participants,
    'media', v_media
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

create or replace function public.add_room_media(
  p_room_id uuid,
  p_title text,
  p_drive_url text
)
returns public.room_media
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_member boolean;
  v_item public.room_media;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select exists(
    select 1
    from public.room_participants rp
    join public.rooms r on r.id = rp.room_id
    where rp.room_id = p_room_id
      and rp.guest_id = v_uid
      and r.status <> 'ended'
  ) into v_is_member;

  if not v_is_member then
    raise exception 'Only active room members can add media';
  end if;

  insert into public.room_media (
    room_id,
    added_by_guest_id,
    title,
    drive_url
  )
  values (
    p_room_id,
    v_uid,
    trim(p_title),
    trim(p_drive_url)
  )
  returning * into v_item;

  return v_item;
end;
$$;

create or replace function public.remove_room_media(
  p_room_id uuid,
  p_media_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_media public.room_media;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_room
  from public.rooms
  where id = p_room_id
  for update;

  if not found then
    raise exception 'Room not found';
  end if;

  select * into v_media
  from public.room_media
  where id = p_media_id
    and room_id = p_room_id;

  if not found then
    return;
  end if;

  if v_room.host_guest_id <> v_uid and v_media.added_by_guest_id <> v_uid then
    raise exception 'Only the host or the person who added this media can remove it';
  end if;

  if v_room.selected_media_id = p_media_id then
    update public.rooms
    set
      selected_media_id = null,
      selected_media_title = null,
      playback_status = 'paused',
      playback_position = 0
    where id = p_room_id;
  end if;

  delete from public.room_media
  where id = p_media_id
    and room_id = p_room_id;
end;
$$;

create or replace function public.update_room_state(
  p_room_id uuid,
  p_status text default null,
  p_selected_media_title text default null,
  p_playback_status text default null,
  p_playback_position double precision default null,
  p_selected_media_id uuid default null
)
returns public.rooms
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_is_member boolean;
  v_is_host boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select *
  into v_room
  from public.rooms
  where id = p_room_id
    and status <> 'ended'
  limit 1;

  if not found then
    raise exception 'Room not found or has ended';
  end if;

  v_is_host := (v_room.host_guest_id = v_uid);

  select exists(
    select 1
    from public.room_participants
    where room_id = p_room_id
      and guest_id = v_uid
  ) into v_is_member;

  if not v_is_member and not v_is_host then
    raise exception 'Only room members can update room state';
  end if;

  update public.rooms
  set
    status = coalesce(p_status, status),
    selected_media_id = coalesce(p_selected_media_id, selected_media_id),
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
  returning * into v_room;

  return v_room;
end;
$$;

create or replace function public.transfer_room_host(
  p_room_id uuid,
  p_new_host_guest_id uuid
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_new_host_name text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_room
  from public.rooms
  where id = p_room_id
    and status <> 'ended'
  for update;

  if not found then
    raise exception 'Room not found or has ended';
  end if;

  if v_room.host_guest_id <> v_uid then
    raise exception 'Only the current host can transfer host';
  end if;

  if p_new_host_guest_id = v_uid then
    raise exception 'You are already the host';
  end if;

  select coalesce(p.username, rp.display_name)
  into v_new_host_name
  from public.room_participants rp
  left join public.profiles p on p.id = rp.guest_id
  where rp.room_id = p_room_id
    and rp.guest_id = p_new_host_guest_id;

  if v_new_host_name is null then
    raise exception 'Selected member is no longer in the room';
  end if;

  update public.rooms
  set host_guest_id = p_new_host_guest_id
  where id = p_room_id;

  update public.room_participants
  set role = case
    when guest_id = p_new_host_guest_id then 'host'
    else 'participant'
  end
  where room_id = p_room_id;

  return v_new_host_name;
end;
$$;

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
    update public.rooms
    set
      host_guest_id = null,
      empty_grace_until = null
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
    'empty_grace_until', null
  );
end;
$$;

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

grant execute on function public.get_joined_rooms() to authenticated;
grant execute on function public.create_room(text, boolean, text) to authenticated;
grant execute on function public.join_room_by_code(text) to authenticated;
grant execute on function public.get_room_details(uuid) to authenticated;
grant execute on function public.set_participant_ready(uuid, boolean) to authenticated;
grant execute on function public.add_room_media(uuid, text, text) to authenticated;
grant execute on function public.remove_room_media(uuid, uuid) to authenticated;
grant execute on function public.update_room_state(uuid, text, text, text, double precision, uuid) to authenticated;
grant execute on function public.transfer_room_host(uuid, uuid) to authenticated;
grant execute on function public.leave_room(uuid) to authenticated;
grant execute on function public.end_room(uuid) to authenticated;

-- ============================================================================
-- 4. 7-Day Inactive Profile Cleanup & Cron
-- ============================================================================

create or replace function public.cleanup_inactive_profiles_and_rooms()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cutoff timestamptz := now() - interval '7 days';
  v_reassigned_rooms integer := 0;
  v_deleted_profiles integer := 0;
  v_deleted_ended_rooms integer := 0;
  v_room record;
  v_new_host uuid;
begin
  for v_room in
    select r.id
    from public.rooms r
    join public.profiles p on p.id = r.host_guest_id
    where p.last_seen_at < v_cutoff
      and r.status <> 'ended'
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
      update public.rooms
      set host_guest_id = null
      where id = v_room.id;
    end if;
  end loop;

  delete from public.profiles
  where last_seen_at < v_cutoff;
  get diagnostics v_deleted_profiles = row_count;

  delete from public.rooms
  where status = 'ended'
    and playback_updated_at < now() - interval '1 hour';
  get diagnostics v_deleted_ended_rooms = row_count;

  return jsonb_build_object(
    'reassigned_rooms', v_reassigned_rooms,
    'deleted_empty_rooms', 0,
    'deleted_profiles', v_deleted_profiles,
    'deleted_expired_rooms', v_deleted_ended_rooms
  );
end;
$$;

revoke all on function public.cleanup_inactive_profiles_and_rooms() from public;
revoke all on function public.cleanup_inactive_profiles_and_rooms() from anon;
revoke all on function public.cleanup_inactive_profiles_and_rooms() from authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('watchtogether-7day-cleanup')
    where exists (
      select 1 from cron.job where jobname = 'watchtogether-7day-cleanup'
    );

    perform cron.schedule(
      'watchtogether-7day-cleanup',
      '15 * * * *',
      $cron$select public.cleanup_inactive_profiles_and_rooms();$cron$
    );
  end if;
end $$;
