-- =====================================================================
-- Pharma CI Monitor – let the scheduled server run number new records (run once; safe to run again)
-- The server run (server/run.mjs, GitHub Actions) uses the service key. Numbering of trial snapshots,
-- label versions and run logs was limited to signed-in members; this adds the server.
-- =====================================================================

create or replace function public.next_keys(p_store text, n int) returns bigint
language plpgsql security definer set search_path = public as $$
declare first bigint;
begin
  if not (public.is_member() or auth.role() = 'service_role') then raise exception 'not a member'; end if;
  insert into public.counters (store, next) values (p_store, 1 + n)
  on conflict (store) do update set next = public.counters.next + n
  returning next - n into first;
  return first;
end $$;

create or replace function public.bump_counter(p_store text, p_at_least bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_member() or auth.role() = 'service_role') then raise exception 'not a member'; end if;
  insert into public.counters (store, next) values (p_store, p_at_least)
  on conflict (store) do update set next = greatest(public.counters.next, excluded.next);
end $$;

grant execute on function public.next_keys(text, int), public.bump_counter(text, bigint) to authenticated, service_role;
