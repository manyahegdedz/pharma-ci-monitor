-- =====================================================================
-- Pharma CI Monitor – faster reads with many records (run once; safe to run again)
-- Fixes "canceling statement due to statement timeout" when the dashboard loads trials or news.
-- Same rules as 002_indication_access.sql, written so the database checks membership once per request
-- instead of once per row, and checks indication access only for profiles and alerts.
-- =====================================================================

drop policy if exists "members read records" on public.records;
create policy "members read records" on public.records for select to authenticated using (
  (select public.is_member())
  and case store
        when 'profiles' then public.can_see_profile(key)
        when 'alerts'   then public.can_see_profile(value->>'profileId')
        else true
      end);

drop policy if exists "members write records" on public.records;
create policy "members write records" on public.records for insert to authenticated with check (
  (select public.is_member())
  and case store
        when 'profiles' then (value->>'kind') is distinct from 'global' or (select public.is_admin())
        when 'alerts'   then public.can_see_profile(value->>'profileId')
        else true
      end);

drop policy if exists "members update records" on public.records;
create policy "members update records" on public.records for update to authenticated
  using ((select public.is_member()) and case store when 'profiles' then public.can_edit_profile(key) when 'alerts' then public.can_see_profile(value->>'profileId') else true end)
  with check ((select public.is_member()) and case store when 'profiles' then public.can_edit_profile(key) when 'alerts' then public.can_see_profile(value->>'profileId') else true end);

drop policy if exists "members delete records" on public.records;
create policy "members delete records" on public.records for delete to authenticated using (
  (select public.is_member())
  and case store
        when 'profiles' then public.can_share_profile(key)
        when 'alerts'   then public.can_see_profile(value->>'profileId')
        else true
      end);

-- signed-in requests may run a little longer for the first load of a large store (default is 8 seconds)
alter role authenticated set statement_timeout = '30s';
notify pgrst, 'reload config';

-- check: how much is stored per store
-- select store, count(*), pg_size_pretty(sum(pg_column_size(value))) from public.records group by store order by 2 desc;
