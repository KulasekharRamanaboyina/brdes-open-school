-- BRDES only. Run as the project owner in Supabase (GMT scheduler).
-- Every 12 minutes, all day, every day.
-- To stop: select cron.unschedule('brdes-health');
begin;
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
revoke usage on schema net from public, anon, authenticated;
revoke usage on schema cron from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job
where jobname = 'brdes-daytime-health' and username = current_user;
select cron.schedule('brdes-health', '*/12 * * * *', $job$
  select net.http_get(
    url := 'https://brdes-open-school.onrender.com/healthz',
    timeout_milliseconds := 120000
  )
$job$);
commit;
