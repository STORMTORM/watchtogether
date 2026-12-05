-- Allow any active room participant to control playback_status and playback_position
-- while keeping room status and selected media host-only.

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
    and expires_at > now()
    and status <> 'ended'
  limit 1;

  if not found then
    raise exception 'Room not found or has expired';
  end if;

  v_is_host := (v_room.host_guest_id = v_uid);

  select exists(
    select 1
    from public.room_participants
    where room_id = p_room_id
      and guest_id = v_uid
  ) into v_is_member;

  if not v_is_member and not v_is_host then
    raise exception 'Only room members can update playback';
  end if;

  if not v_is_host and (
    p_status is not null
    or p_selected_media_title is not null
    or p_selected_media_id is not null
  ) then
    raise exception 'Only the host can change room status or media';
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

grant execute on function public.update_room_state(uuid, text, text, text, double precision, uuid) to authenticated;
