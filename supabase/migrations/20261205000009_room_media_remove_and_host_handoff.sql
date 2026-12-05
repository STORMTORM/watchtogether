-- WatchTogether: remove_room_media and manual transfer_room_host RPCs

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
    and expires_at > now()
  for update;

  if not found then
    raise exception 'Room not found or has expired';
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
    raise exception 'Selected participant is not in this room';
  end if;

  update public.rooms
  set host_guest_id = p_new_host_guest_id
  where id = p_room_id;

  update public.room_participants
  set role = case
    when guest_id = p_new_host_guest_id then 'host'
    else 'participant'
  end,
  is_ready = case
    when guest_id = p_new_host_guest_id then true
    else is_ready
  end
  where room_id = p_room_id;

  return v_new_host_name;
end;
$$;

grant execute on function public.remove_room_media(uuid, uuid) to authenticated;
grant execute on function public.transfer_room_host(uuid, uuid) to authenticated;
