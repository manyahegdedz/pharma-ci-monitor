-- =====================================================================
-- Pharma CI Monitor – settings that apply to everyone are changed by admins only (run once; safe to run again)
-- Run after 005_faster_reads.sql.
--   admin-only to change: Alert rules and Summary settings (meta "set-…" and their versions "hist-…"),
--                         the shared app settings (meta "appSettings": server collection switch, SEC contact …)
--   admin-only to delete: collected items, trials, trial history, labels and run logs (Settings › Data)
-- Personal settings ("…@<user id>": theme, default scope, last indication) stay with each person.
-- =====================================================================

create or replace function public.admin_only_setting(p_store text, p_key text) returns boolean
language sql immutable as $$
  select p_store = 'meta' and (p_key like 'set-%' or p_key like 'hist-%' or p_key = 'appSettings')
$$;

drop policy if exists "members write records" on public.records;
create policy "members write records" on public.records for insert to authenticated with check (
  (select public.is_member())
  and (not public.admin_only_setting(store, key) or (select public.is_admin()))
  and case store
        when 'profiles' then (value->>'kind') is distinct from 'global' or (select public.is_admin())
        when 'alerts'   then public.can_see_profile(value->>'profileId')
        else true
      end);

drop policy if exists "members update records" on public.records;
create policy "members update records" on public.records for update to authenticated
  using ((select public.is_member())
         and (not public.admin_only_setting(store, key) or (select public.is_admin()))
         and case store when 'profiles' then public.can_edit_profile(key) when 'alerts' then public.can_see_profile(value->>'profileId') else true end)
  with check ((select public.is_member())
         and (not public.admin_only_setting(store, key) or (select public.is_admin()))
         and case store when 'profiles' then public.can_edit_profile(key) when 'alerts' then public.can_see_profile(value->>'profileId') else true end);

drop policy if exists "members delete records" on public.records;
create policy "members delete records" on public.records for delete to authenticated using (
  (select public.is_member())
  and (not public.admin_only_setting(store, key) or (select public.is_admin()))
  and case store
        when 'profiles' then public.can_share_profile(key)
        when 'alerts'   then public.can_see_profile(value->>'profileId')
        when 'raw'       then (select public.is_admin())
        when 'trials'    then (select public.is_admin())
        when 'snapshots' then (select public.is_admin())
        when 'labels'    then (select public.is_admin())
        when 'runs'      then (select public.is_admin())
        else true
      end);

grant execute on function public.admin_only_setting(text, text) to authenticated;
