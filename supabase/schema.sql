-- =====================================================================
-- Pharma CI Monitor – database schema for Supabase (PostgreSQL)
-- Run once in Supabase: SQL Editor › New query › paste this file › Run.
-- Safe to run again (everything is "if not exists" / "or replace").
--
-- What it creates
--   app_users       people who may use the dashboard (filled at first sign-in from allowed_emails)
--   allowed_emails  the invite list: only these addresses can join; role analyst or admin
--   records         every dashboard store (profiles, news items, trials, notes, alerts, settings …)
--   counters        auto-numbered keys for the stores that number their records
--   mail_outbox     every email the dashboard sends, with its status:
--                     held   = stored here, sent by Outlook on a PC (until the server-side sender is set up)
--                     queued = waiting for the server-side sender → sending → sent / failed
--   audit_log       who changed what (settings, profiles, notes, alerts; bulk data is not logged per row)
-- Access: Row Level Security. Only signed-in, active members can read or write; only admins manage
-- the invite list; email status is changed only by the server-side sender (service role).
-- =====================================================================

-- ---------- people ----------
create table if not exists public.allowed_emails (
  email    text primary key check (email = lower(email)),
  role     text not null default 'analyst' check (role in ('analyst','admin')),
  added_at timestamptz not null default now()
);

create table if not exists public.app_users (
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text not null unique,
  name       text,
  role       text not null default 'analyst' check (role in ('analyst','admin')),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  last_seen  timestamptz
);

-- a new sign-in becomes a member only if its address is on the invite list
create or replace function public.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text;
begin
  select role into r from public.allowed_emails where email = lower(new.email);
  if r is not null then
    insert into public.app_users (id, email, name, role)
    values (new.id, lower(new.email), split_part(new.email, '@', 1), r)
    on conflict (id) do nothing;
  end if;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_auth_user();

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_users where id = auth.uid() and active)
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_users where id = auth.uid() and active and role = 'admin')
$$;

-- someone invited after their first sign-in: lets them join without a new account
create or replace function public.join_if_invited() returns text
language plpgsql security definer set search_path = public as $$
declare e text; r text;
begin
  select lower(email) into e from auth.users where id = auth.uid();
  if e is null then return 'not signed in'; end if;
  select role into r from public.allowed_emails where email = e;
  if r is null then return 'not invited'; end if;
  insert into public.app_users (id, email, name, role) values (auth.uid(), e, split_part(e, '@', 1), r)
  on conflict (id) do update set last_seen = now();
  return 'ok';
end $$;

-- ---------- the dashboard's stores ----------
create table if not exists public.records (
  store      text not null,
  key        text not null,
  value      jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null default auth.uid(),
  primary key (store, key)
);
create index if not exists records_store_updated on public.records (store, updated_at desc);

create table if not exists public.counters (store text primary key, next bigint not null);

-- n new numbers for an auto-numbered store (snapshots, labels, runs)
create or replace function public.next_keys(p_store text, n int) returns bigint
language plpgsql security definer set search_path = public as $$
declare first bigint;
begin
  if not public.is_member() then raise exception 'not a member'; end if;
  insert into public.counters (store, next) values (p_store, 1 + n)
  on conflict (store) do update set next = public.counters.next + n
  returning next - n into first;
  return first;
end $$;
-- keep the counter ahead of numbers that arrive with the data (an import)
create or replace function public.bump_counter(p_store text, p_at_least bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member() then raise exception 'not a member'; end if;
  insert into public.counters (store, next) values (p_store, p_at_least)
  on conflict (store) do update set next = greatest(public.counters.next, excluded.next);
end $$;

-- ---------- email ----------
create table if not exists public.mail_outbox (
  id          text primary key,
  kind        text,
  profile_id  text,
  event_id    text,
  to_addrs    text[] not null,
  subject     text not null,
  html        text not null,
  status      text not null default 'queued' check (status in ('held','queued','sending','sent','failed','cancelled')),
  error       text,
  attempts    int not null default 0,
  created_at  timestamptz not null default now(),
  created_by  uuid references auth.users(id) on delete set null default auth.uid(),
  sent_at     timestamptz
);
create index if not exists mail_outbox_status on public.mail_outbox (status, created_at);

-- ---------- audit ----------
create table if not exists public.audit_log (
  id      bigserial primary key,
  at      timestamptz not null default now(),
  user_id uuid,
  action  text not null,
  store   text,
  key     text,
  detail  jsonb
);
create index if not exists audit_log_at on public.audit_log (at desc);

create or replace function public.audit_records() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- bulk data (collected items, trial snapshots, labels, run logs) is not logged row by row
  if coalesce(new.store, old.store) in ('raw','snapshots','labels','runs','trials') then return null; end if;
  insert into public.audit_log (user_id, action, store, key)
  values (auth.uid(), lower(tg_op), coalesce(new.store, old.store), coalesce(new.key, old.key));
  return null;
end $$;
drop trigger if exists records_audit on public.records;
create trigger records_audit after insert or update or delete on public.records
  for each row execute function public.audit_records();

-- ---------- access rules (Row Level Security) ----------
alter table public.allowed_emails enable row level security;
alter table public.app_users      enable row level security;
alter table public.records        enable row level security;
alter table public.counters       enable row level security;
alter table public.mail_outbox    enable row level security;
alter table public.audit_log      enable row level security;

drop policy if exists "admins manage invites"   on public.allowed_emails;
create policy "admins manage invites" on public.allowed_emails for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "members see members"     on public.app_users;
create policy "members see members" on public.app_users for select to authenticated using (public.is_member());
drop policy if exists "admins manage members"   on public.app_users;
create policy "admins manage members" on public.app_users for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "people name themselves"  on public.app_users;
create policy "people name themselves" on public.app_users for update to authenticated using (id = auth.uid()) with check (id = auth.uid() and role = (select u.role from public.app_users u where u.id = auth.uid()));

drop policy if exists "members read records"    on public.records;
create policy "members read records"   on public.records for select to authenticated using (public.is_member());
drop policy if exists "members write records"   on public.records;
create policy "members write records"  on public.records for insert to authenticated with check (public.is_member());
drop policy if exists "members update records"  on public.records;
create policy "members update records" on public.records for update to authenticated using (public.is_member()) with check (public.is_member());
drop policy if exists "members delete records"  on public.records;
create policy "members delete records" on public.records for delete to authenticated using (public.is_member());

drop policy if exists "members queue mail"      on public.mail_outbox;
create policy "members queue mail" on public.mail_outbox for insert to authenticated with check (public.is_member() and status in ('held','queued'));
drop policy if exists "members read mail"       on public.mail_outbox;
create policy "members read mail"  on public.mail_outbox for select to authenticated using (public.is_member());
drop policy if exists "members cancel mail"     on public.mail_outbox;
alter table public.mail_outbox drop constraint if exists mail_outbox_status_check;
alter table public.mail_outbox add constraint mail_outbox_status_check check (status in ('held','queued','sending','sent','failed','cancelled'));
create policy "members cancel mail" on public.mail_outbox for update to authenticated using (public.is_member() and status in ('held','queued')) with check (status in ('held','queued','cancelled','sent'));
-- members may cancel a waiting email, or record that Outlook on their PC sent a held one;
-- the server-side sender (service role) moves queued → sending → sent / failed

drop policy if exists "members read audit"      on public.audit_log;
create policy "members read audit" on public.audit_log for select to authenticated using (public.is_member());

grant execute on function public.next_keys(text, int), public.bump_counter(text, bigint), public.join_if_invited(), public.is_member(), public.is_admin() to authenticated;

-- table access for signed-in people (newer Supabase projects do not grant this automatically);
-- the Row Level Security policies above still decide which rows they may touch. Signed-out visitors get nothing.
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on public.records        to authenticated;
grant select, insert, update        on public.mail_outbox    to authenticated;
grant select, update                on public.app_users      to authenticated;
grant select, insert, update, delete on public.allowed_emails to authenticated;
grant select                        on public.audit_log      to authenticated;
-- the server-side email sender (next step) uses the service role
grant all on public.records, public.mail_outbox, public.app_users, public.allowed_emails, public.audit_log, public.counters to service_role;
grant usage, select on all sequences in schema public to service_role;
revoke all on public.records, public.mail_outbox, public.app_users, public.allowed_emails, public.audit_log, public.counters from anon;
-- emptying a table (TRUNCATE) or adding triggers would bypass the row rules: never through the API
revoke truncate, trigger, references on public.records, public.mail_outbox, public.app_users, public.allowed_emails, public.audit_log, public.counters from authenticated;

-- ---------- first admin: put YOUR work address here, then run this file ----------
-- insert into public.allowed_emails (email, role) values ('your.name@yourcompany.com', 'admin') on conflict (email) do update set role = 'admin';
