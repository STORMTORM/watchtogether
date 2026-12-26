-- Add lightweight per-participant read receipts (8 bytes per member).

alter table public.room_participants
  add column if not exists last_read_at timestamptz null;

create or replace function public.mark_room_chat_read(
  p_room_id uuid,
  p_read_at timestamptz default now()
)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_target timestamptz := coalesce(p_read_at, now());
  v_updated timestamptz;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  update public.room_participants
  set
    last_read_at = greatest(coalesce(last_read_at, '-infinity'::timestamptz), v_target),
    last_seen_at = now()
  where room_id = p_room_id
    and guest_id = v_uid
  returning last_read_at into v_updated;

  return v_updated;
end;
$$;

grant execute on function public.mark_room_chat_read(uuid, timestamptz) to authenticated;
