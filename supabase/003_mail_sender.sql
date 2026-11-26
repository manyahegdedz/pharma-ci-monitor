-- =====================================================================
-- Pharma CI Monitor – run the email sender every 5 minutes (after the send-mail function is deployed)
-- See supabase/README.md, step 6. Safe to run again.
--
-- BEFORE RUNNING: replace the two placeholders below in the SQL Editor only.
--   YOUR-PROJECT-URL      your Project URL, e.g. https://abcd1234.supabase.co
--   YOUR-CRON-SECRET      the same long random text you saved as MAIL_CRON_SECRET in Edge Functions › Secrets
-- Do not save this file with real values in it, and never paste them into chats or email.
-- =====================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- the two values live in the database vault (encrypted), not in the schedule
do $$
begin
  if exists (select 1 from vault.secrets where name = 'project_url') then
    perform vault.update_secret((select id from vault.secrets where name = 'project_url'), 'YOUR-PROJECT-URL');
  else
    perform vault.create_secret('YOUR-PROJECT-URL', 'project_url');
  end if;
  if exists (select 1 from vault.secrets where name = 'mail_cron_secret') then
    perform vault.update_secret((select id from vault.secrets where name = 'mail_cron_secret'), 'YOUR-CRON-SECRET');
  else
    perform vault.create_secret('YOUR-CRON-SECRET', 'mail_cron_secret');
  end if;
end $$;

-- every 5 minutes: ask the send-mail function to deliver queued emails
select cron.unschedule('pharma-ci-send-mail') where exists (select 1 from cron.job where jobname = 'pharma-ci-send-mail');
select cron.schedule('pharma-ci-send-mail', '*/5 * * * *', $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/send-mail',
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'mail_cron_secret')),
    body    := '{}'::jsonb,
    timeout_milliseconds := 60000)
$$);

-- check: the schedule exists, and (after 5–10 minutes) recent runs
-- select jobname, schedule, active from cron.job;
-- select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;
-- select status, count(*) from public.mail_outbox group by status;
