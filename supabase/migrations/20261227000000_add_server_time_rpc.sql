-- Lightweight RPC for NTP-style client clock offset sync.
-- Zero tables, zero storage overhead.

create or replace function public.get_server_time_ms()
returns bigint
language sql
stable
security invoker
set search_path = public
as $$
  select (extract(epoch from clock_timestamp()) * 1000)::bigint;
$$;

grant execute on function public.get_server_time_ms() to anon, authenticated;
