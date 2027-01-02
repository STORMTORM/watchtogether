-- Paginate older chat messages when scrolling up in a room.

create or replace function public.get_room_messages_before(
  p_room_id uuid,
  p_before timestamptz,
  p_limit integer default 50
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_is_member boolean;
  v_safe_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_messages jsonb;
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
      and m.created_at < p_before
    order by m.created_at desc
    limit v_safe_limit
  ) msg;

  return v_messages;
end;
$$;

grant execute on function public.get_room_messages_before(uuid, timestamptz, integer) to authenticated;
