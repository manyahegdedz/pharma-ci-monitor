-- =====================================================================
-- Pharma CI Monitor – access per indication (run after schema.sql; safe to run again)
--
-- Each indication (monitoring profile) is visible only to:
--   admins (all indications), and
--   people it is shared with: viewer (read), editor (change it), owner (also share / delete it).
-- The Global Monitoring profile is visible to every member; only admins change it.
-- A person who creates an indication becomes its owner automatically.
-- Enforced by the database (Row Level Security), not only by the screens:
--   profiles, alerts and emails of an indication cannot be read by someone it is not shared with.
-- Shared reference data (collected news items, trial registry records, FDA labels) stays readable by
-- all members: it is public information and is matched to indications inside the dashboard.
-- =====================================================================

create table if not exists public.profile_access (
  profile_id text not null,
  user_id    uuid not null references public.app_users(id) on delete cascade,
  access     text not null default 'viewer' check (access in ('viewer','editor','owner')),
  granted_by uuid references auth.users(id) on delete set null default auth.uid(),
  granted_at timestamptz not null default now(),
  primary key (profile_id, user_id)
);
create index if not exists profile_access_user on public.profile_access (user_id);

create or replace function public.is_global_profile(pid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.records where store = 'profiles' and key = pid and value->>'kind' = 'global')
$$;
create or replace function public.profile_access_level(pid text) returns text
language sql stable security definer set search_path = public as $$
  select case
    when public.is_admin() then 'owner'
    when pid is null then null
    else coalesce((select access from public.profile_access where profile_id = pid and user_id = auth.uid()),
                  case when public.is_global_profile(pid) and public.is_member() then 'viewer' end)
  end
$$;
create or replace function public.can_see_profile(pid text) returns boolean
language sql stable security definer set search_path = public as $$ select public.profile_access_level(pid) is not null $$;
create or replace function public.can_edit_profile(pid text) returns boolean
language sql stable security definer set search_path = public as $$ select public.profile_access_level(pid) in ('editor','owner') $$;
create or replace function public.can_share_profile(pid text) returns boolean
language sql stable security definer set search_path = public as $$ select public.profile_access_level(pid) = 'owner' $$;

-- the creator of a new indication becomes its owner
create or replace function public.own_new_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.store = 'profiles' and auth.uid() is not null and (new.value->>'kind') is distinct from 'global' then
    insert into public.profile_access (profile_id, user_id, access) values (new.key, auth.uid(), 'owner')
    on conflict (profile_id, user_id) do nothing;
  end if;
  return null;
end $$;
drop trigger if exists records_own_profile on public.records;
create trigger records_own_profile after insert on public.records
  for each row when (new.store = 'profiles') execute function public.own_new_profile();

-- a deleted indication takes its sharing with it
create or replace function public.drop_profile_access() returns trigger
language plpgsql security definer set search_path = public as $$
begin delete from public.profile_access where profile_id = old.key; return null; end $$;
drop trigger if exists records_drop_profile on public.records;
create trigger records_drop_profile after delete on public.records
  for each row when (old.store = 'profiles') execute function public.drop_profile_access();

-- ---------- records: indication-level rules on top of membership ----------
-- profiles: see / change / delete by access level; creating a new one is open to members (they become owner)
-- alerts:   only for indications you can see
drop policy if exists "members read records"    on public.records;
create policy "members read records" on public.records for select to authenticated using (
  public.is_member()
  and (store <> 'profiles' or public.can_see_profile(key))
  and (store <> 'alerts'   or public.can_see_profile(value->>'profileId')));
drop policy if exists "members write records"   on public.records;
create policy "members write records" on public.records for insert to authenticated with check (
  public.is_member()
  and (store <> 'profiles' or (value->>'kind') is distinct from 'global' or public.is_admin())
  and (store <> 'alerts'   or public.can_see_profile(value->>'profileId')));
drop policy if exists "members update records"  on public.records;
create policy "members update records" on public.records for update to authenticated
  using (public.is_member() and (store <> 'profiles' or public.can_edit_profile(key)) and (store <> 'alerts' or public.can_see_profile(value->>'profileId')))
  with check (public.is_member() and (store <> 'profiles' or public.can_edit_profile(key)) and (store <> 'alerts' or public.can_see_profile(value->>'profileId')));
drop policy if exists "members delete records"  on public.records;
create policy "members delete records" on public.records for delete to authenticated using (
  public.is_member()
  and (store <> 'profiles' or public.can_share_profile(key))
  and (store <> 'alerts'   or public.can_see_profile(value->>'profileId')));

-- ---------- email: only for indications you can see ----------
drop policy if exists "members read mail"   on public.mail_outbox;
create policy "members read mail"  on public.mail_outbox for select to authenticated using (public.is_member() and (profile_id is null or public.can_see_profile(profile_id)));
drop policy if exists "members queue mail"  on public.mail_outbox;
create policy "members queue mail" on public.mail_outbox for insert to authenticated with check (public.is_member() and status in ('held','queued') and (profile_id is null or public.can_see_profile(profile_id)));
drop policy if exists "members cancel mail" on public.mail_outbox;
create policy "members cancel mail" on public.mail_outbox for update to authenticated
  using (public.is_member() and status in ('held','queued') and (profile_id is null or public.can_see_profile(profile_id)))
  with check (status in ('held','queued','cancelled','sent'));

-- ---------- who can see and change sharing ----------
alter table public.profile_access enable row level security;
drop policy if exists "see sharing of visible indications" on public.profile_access;
create policy "see sharing of visible indications" on public.profile_access for select to authenticated using (public.can_see_profile(profile_id));
drop policy if exists "owners share" on public.profile_access;
create policy "owners share" on public.profile_access for insert to authenticated with check (public.can_share_profile(profile_id));
drop policy if exists "owners change sharing" on public.profile_access;
create policy "owners change sharing" on public.profile_access for update to authenticated using (public.can_share_profile(profile_id)) with check (public.can_share_profile(profile_id));
drop policy if exists "owners unshare, people leave" on public.profile_access;
create policy "owners unshare, people leave" on public.profile_access for delete to authenticated using (public.can_share_profile(profile_id) or user_id = auth.uid());

grant select, insert, update, delete on public.profile_access to authenticated;
grant all on public.profile_access to service_role;
revoke all on public.profile_access from anon;
revoke truncate, trigger, references on public.profile_access from authenticated;
grant execute on function public.profile_access_level(text), public.can_see_profile(text), public.can_edit_profile(text), public.can_share_profile(text), public.is_global_profile(text) to authenticated;

-- ---------- existing indications: the first admin owns those nobody owns yet ----------
insert into public.profile_access (profile_id, user_id, access)
select r.key, (select id from public.app_users where role = 'admin' and active order by created_at limit 1), 'owner'
from public.records r
where r.store = 'profiles' and (r.value->>'kind') is distinct from 'global'
  and not exists (select 1 from public.profile_access a where a.profile_id = r.key)
  and exists (select 1 from public.app_users where role = 'admin' and active)
on conflict do nothing;
