-- Persist chat messages per room.
-- Deleting a room cascades and deletes all of its messages.
-- Ending a room also deletes its messages immediately.

create table if not exists public.room_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  sender_guest_id uuid null references public.profiles(id) on delete set null,
  text text not null,
  created_at timestamptz not null default now(),

  constraint room_messages_text_length_chk check (char_length(trim(text)) between 1 and 300)
);

create index if not exists room_messages_room_created_idx
  on public.room_messages (room_id, created_at desc);

alter table public.room_messages enable row level security;

drop policy if exists "Room messages are viewable by room members or public active rooms" on public.room_messages;
create policy "Room messages are viewable by room members or public active rooms"
  on public.room_messages
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.rooms r
      where r.id = room_messages.room_id
        and (
          (r.is_public = true and r.status <> 'ended')
          or exists (
            select 1
            from public.room_participants rp
            where rp.room_id = r.id
              and rp.guest_id = auth.uid()
          )
        )
    )
  );

create or replace function public.send_room_message(
  p_room_id uuid,
  p_text text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trimmed text := trim(coalesce(p_text, ''));
  v_is_member boolean;
  v_username text;
  v_msg public.room_messages;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if char_length(v_trimmed) < 1 or char_length(v_trimmed) > 300 then
    raise exception 'Message must be between 1 and 300 characters';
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
    raise exception 'Only active room members can send messages';
  end if;

  select username
  into v_username
  from public.profiles
  where id = v_uid;

  insert into public.room_messages (
    room_id,
    sender_guest_id,
    text
  )
  values (
    p_room_id,
    v_uid,
    v_trimmed
  )
  returning * into v_msg;

  return jsonb_build_object(
    'id', v_msg.id,
    'kind', 'chat',
    'senderGuestId', v_msg.sender_guest_id,
    'senderName', coalesce(v_username, 'Guest'),
    'text', v_msg.text,
    'sentAt', v_msg.created_at
  );
end;
$$;

grant execute on function public.send_room_message(uuid, text) to authenticated;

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
  v_messages jsonb;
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

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', msg.id,
        'kind', 'chat',
        'senderGuestId', msg.sender_guest_id,
        'senderName', msg.sender_name,
        'text', msg.text,
        'sentAt', msg.created_at
      )
      order by msg.created_at asc
    ),
    '[]'::jsonb
  )
  into v_messages
  from (
    select
      m.id,
      m.sender_guest_id,
      coalesce(p.username, 'Guest') as sender_name,
      m.text,
      m.created_at
    from public.room_messages m
    left join public.profiles p on p.id = m.sender_guest_id
    where m.room_id = p_room_id
    order by m.created_at desc
    limit 100
  ) msg;

  return jsonb_build_object(
    'room', to_jsonb(v_room),
    'participants', v_participants,
    'media', v_media,
    'messages', v_messages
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

  delete from public.room_messages
  where room_id = p_room_id;

  return v_room;
end;
$$;
