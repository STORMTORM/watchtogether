-- WatchTogether initial schema: rooms and room_participants
-- Enables pgcrypto for gen_random_uuid() if not already enabled
create extension if not exists pgcrypto;

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text not null unique,
  name text not null,
  is_public boolean not null default false,
  host_guest_id text not null,
  status text not null default 'lobby',
  selected_media_title text null,
  playback_status text not null default 'paused',
  playback_position double precision not null default 0,
  playback_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '12 hours'),

  constraint rooms_code_format_chk check (room_code ~ '^[A-Z0-9]{6}$'),
  constraint rooms_name_length_chk check (char_length(trim(name)) between 1 and 80),
  constraint rooms_status_chk check (status in ('lobby', 'playing', 'ended')),
  constraint rooms_playback_status_chk check (playback_status in ('playing', 'paused')),
  constraint rooms_playback_position_chk check (playback_position >= 0),
  constraint rooms_expires_after_created_chk check (expires_at > created_at)
);

create table if not exists public.room_participants (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  guest_id text not null,
  display_name text not null,
  role text not null default 'participant',
  is_ready boolean not null default false,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),

  constraint room_participants_unique_guest unique (room_id, guest_id),
  constraint room_participants_name_length_chk check (char_length(trim(display_name)) between 1 and 40),
  constraint room_participants_role_chk check (role in ('host', 'participant'))
);

-- Indexes for discovery, lookup, and expiration cleanup
create index if not exists rooms_public_active_idx
  on public.rooms (created_at desc)
  where is_public = true and status <> 'ended';

create index if not exists rooms_expires_at_idx
  on public.rooms (expires_at);

create index if not exists room_participants_room_id_idx
  on public.room_participants (room_id);

create index if not exists room_participants_guest_id_idx
  on public.room_participants (guest_id);

create index if not exists room_participants_last_seen_idx
  on public.room_participants (last_seen_at);

-- Row Level Security
alter table public.rooms enable row level security;
alter table public.room_participants enable row level security;

-- Public discovery: anon clients can only directly read active, non-expired public rooms.
-- Private rooms are only accessible via SECURITY DEFINER RPCs (e.g. join_room_by_code).
create policy "Public active rooms are viewable"
  on public.rooms
  for select
  to anon, authenticated
  using (
    is_public = true
    and status <> 'ended'
    and expires_at > now()
  );

-- Participants of public active rooms are viewable; private room participants are fetched via RPC.
create policy "Public room participants are viewable"
  on public.room_participants
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.rooms r
      where r.id = room_participants.room_id
        and r.is_public = true
        and r.status <> 'ended'
        and r.expires_at > now()
    )
  );
