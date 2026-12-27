-- Enable Cron and pg_net first. Add both named secrets using Vault.
-- 07:00 through 19:00 India time, hourly. The schedule uses UTC.
select cron.schedule('brdes-maintenance', '30 1-13 * * *', $job$
  with config as (
    select
      (select decrypted_secret from vault.decrypted_secrets where name='brdes_origin') as origin,
      (select decrypted_secret from vault.decrypted_secrets where name='brdes_job_token') as token
  )
  select net.http_post(
    url := origin || '/jobs/maintenance',
    headers := jsonb_build_object('Content-Type','application/json',
      'Origin',origin,'Authorization','Bearer ' || token),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  ) from config where origin like 'https://%' and length(token)>=32
$job$);
