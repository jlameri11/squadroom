-- 0332 — the tidy-up runs every night.
--
-- 0331's sweep of tournament drafts, on pg_cron like every other nightly
-- sweep here (0120, 0137, 0193, 0276, 0284): once a night at 17:40 UTC —
-- 4:40 am in Sydney in summer, 3:40 in winter — when nobody is setting up a
-- tournament. One statement a night; it wakes nothing else.

select cron.unschedule('sweep-wizard-drafts')
 where exists (select 1 from cron.job where jobname = 'sweep-wizard-drafts');
select cron.schedule(
  'sweep-wizard-drafts',
  '40 17 * * *',  -- 17:40 UTC is 04:40 in Sydney (03:40 in winter)
  $cron$select app_private.sweep_wizard_drafts()$cron$
);
