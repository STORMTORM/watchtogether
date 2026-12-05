-- WatchTogether: 7-day inactivity cleanup + safe host reassignment + cron

create or replace function public.cleanup_inactive_profiles_and_rooms()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cutoff timestamptz := now() - interval '7 days';
  v_reassigned_rooms integer := 0;
  v_deleted_empty_rooms integer := 0;
  v_deleted_expired_rooms integer := 0;
  v_deleted_profiles integer := 0;
  v_room record;
  v_new_host uuid;
begin
  -- 1. Handle active rooms whose host has been inactive for > 7 days
  for v_room in
    select r.id
    from public.rooms r
    join public.profiles p on p.id = r.host_guest_id
    where p.last_seen_at < v_cutoff
      and r.status <> 'ended'
      and r.expires_at > now()
  loop
    -- Find an active participant (last_seen_at within 7 days) to take over host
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
      -- No active participants remain in this room; safe to delete
      delete from public.rooms where id = v_room.id;
      v_deleted_empty_rooms := v_deleted_empty_rooms + 1;
    end if;
  end loop;

  -- 2. Delete inactive profiles (> 7 days).
  --    room_participants rows cascade via ON DELETE CASCADE.
  delete from public.profiles
  where last_seen_at < v_cutoff;
  get diagnostics v_deleted_profiles = row_count;

  -- 3. Delete expired or ended rooms (> 1 hour after last playback update)
  delete from public.rooms
  where expires_at <= now()
     or (status = 'ended' and playback_updated_at < now() - interval '1 hour');
  get diagnostics v_deleted_expired_rooms = row_count;

  return jsonb_build_object(
    'reassigned_rooms', v_reassigned_rooms,
    'deleted_empty_rooms', v_deleted_empty_rooms,
    'deleted_profiles', v_deleted_profiles,
    'deleted_expired_rooms', v_deleted_expired_rooms
  );
end;
$$;

-- Restrict execution strictly to trusted server-side roles (postgres / service_role / pg_cron)
revoke all on function public.cleanup_inactive_profiles_and_rooms() from public;
revoke all on function public.cleanup_inactive_profiles_and_rooms() from anon;
revoke all on function public.cleanup_inactive_profiles_and_rooms() from authenticated;

-- Also lock down legacy cleanup_expired_rooms() if present
revoke all on function public.cleanup_expired_rooms() from public;
revoke all on function public.cleanup_expired_rooms() from anon;
revoke all on function public.cleanup_expired_rooms() from authenticated;

-- Schedule hourly cleanup via pg_cron when available in Supabase
-- (Enable pg_cron in Supabase Dashboard -> Database -> Extensions before running)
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
