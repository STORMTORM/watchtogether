-- WatchTogether: Shared room_media items added from participants' local libraries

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

alter table public.room_media enable row level security;

-- Track selected_media_id on rooms alongside selected_media_title
alter table public.rooms
  add column if not exists selected_media_id uuid null references public.room_media(id) on delete set null;

-- Add media item from a participant's local library into the room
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
      and r.expires_at > now()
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

-- Update update_room_state to also accept p_selected_media_id
drop function if exists public.update_room_state(uuid, text, text, text, double precision);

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
begin
  if v_uid is null then
    raise exception 'Authentication required';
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
    and host_guest_id = v_uid
    and expires_at > now()
  returning * into v_room;

  if not found then
    raise exception 'Only the host can update an active room';
  end if;

  return v_room;
end;
$$;

-- Update get_room_details to also return room media items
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

grant execute on function public.add_room_media(uuid, text, text) to authenticated;
grant execute on function public.update_room_state(uuid, text, text, text, double precision, uuid) to authenticated;
grant execute on function public.get_room_details(uuid) to authenticated;
