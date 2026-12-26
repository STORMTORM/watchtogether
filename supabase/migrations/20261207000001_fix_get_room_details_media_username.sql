-- Ensure get_room_details includes added_by_username on media items in live DB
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
