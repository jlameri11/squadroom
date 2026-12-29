// Run, BY HAND (after `node scripts/local-db/run.mjs` has built the local Postgres):
//   LOCAL_DB=1 node scripts/test-billing-local.mjs
//
// Joey's side of billing, proven where a suite may be Joey: in the throwaway
// LOCAL Postgres that scripts/local-db/run.mjs builds from the migrations
// (never squadroom-dev — a suite never signs in as joeylameri@outlook.com
// there). A made-up account with Joey's address turns billing on, gives a
// deal and reads the revenue page; a second platform admin with another
// address is refused all three. Everything is rolled back.
//
// Without LOCAL_DB=1 it exits 2 (not a failure), so test:all stays green on
// a machine without the opt-in embedded Postgres.
import { join } from 'node:path'
import { existsSync } from 'node:fs'

if (process.env.LOCAL_DB !== '1') {
  console.log('  LOCAL_DB is not set — the local billing walk only runs by hand, against scripts/local-db’s Postgres')
  process.exit(2)
}
const DATA = join(process.cwd(), '.local-db')
if (!existsSync(join(DATA, 'PG_VERSION'))) {
  console.log('  no local database: run `node scripts/local-db/run.mjs` first')
  process.exit(2)
}
const { default: EmbeddedPostgres } = await import('embedded-postgres')
const pg = new EmbeddedPostgres({ databaseDir: DATA, user: 'postgres', password: 'local', port: 54329, persistent: true, onLog: () => {}, onError: () => {} })
await pg.start()
const client = pg.getPgClient('squadroom_local')
await client.connect()
let n = 0
client.on('notice', (m) => {
  const pass = m.message.startsWith('PASS ')
  if (pass) n++
  else process.exitCode = 1
  console.log(`  ${pass ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m'} ${m.message.replace(/^(PASS|FAIL) /, '')}`)
})

const SQL = String.raw`
do $$
declare
  JOEY uuid := gen_random_uuid(); ADM uuid := gen_random_uuid(); OWNER uuid := gen_random_uuid(); PARENT uuid := gen_random_uuid();
  CLUB uuid := gen_random_uuid(); ACAD uuid := gen_random_uuid(); LEAGUE uuid := gen_random_uuid(); OLD uuid := gen_random_uuid();
  T1 uuid := gen_random_uuid(); v jsonb; e text; c text;
begin
  insert into auth.users (id, email) values (JOEY, 'joeylameri@outlook.com'), (ADM, 'second-admin@squadroom-demo.test'), (OWNER, 'o@squadroom-demo.test'), (PARENT, 'p@squadroom-demo.test');
  insert into public.platform_admins (profile_id) values (JOEY), (ADM);
  insert into public.academies (id, name, slug, type, two_step_required, created_at) values
    (CLUB, 'Local FC', 'local-fc', 'club', false, now()), (ACAD, 'Local Academy', 'local-academy', 'academy', false, now()),
    (LEAGUE, 'Local League', 'local-league', 'league', false, now()), (OLD, 'Old Boys FC', 'old-boys-fc', 'club', false, now() - interval '400 days');
  insert into public.academy_members (academy_id, profile_id, role, status) values (CLUB, OWNER, 'owner', 'active'), (CLUB, PARENT, 'parent', 'active');
  insert into public.teams (id, academy_id, name, age_group) values (T1, CLUB, 'U8', 'U8');

  -- a platform admin who is not Joey
  perform set_config('request.jwt.claims', json_build_object('sub', ADM, 'role', 'authenticated')::text, true);
  begin perform public.set_billing_setting('billing_live', 'true'::jsonb); c := 'went through'; exception when others then c := sqlstate; end;
  raise notice '% a second platform admin cannot turn billing on (%)', case when c = '42501' then 'PASS' else 'FAIL' end, c;
  begin perform public.set_org_billing(CLUB, '{"free": true}'::jsonb); c := 'went through'; exception when others then c := sqlstate; end;
  raise notice '% nor give a club a deal (%)', case when c = '42501' then 'PASS' else 'FAIL' end, c;
  raise notice '% nor read the revenue page, nor is told they are the billing admin', case when public.platform_billing() is null and not public.i_am_billing_admin() then 'PASS' else 'FAIL' end;
  raise notice '% though they are a platform admin for everything else', case when app_private.is_platform_admin() then 'PASS' else 'FAIL' end;

  -- Joey
  perform set_config('request.jwt.claims', json_build_object('sub', JOEY, 'role', 'authenticated')::text, true);
  v := public.platform_billing();
  raise notice '% Joey reads the page: billing off, every organisation listed, nobody billed', case when v is not null and (v ->> 'live')::boolean = false
    and jsonb_array_length(v -> 'organisations') = (select count(*) from public.academies) and (v -> 'totals' ->> 'trials')::int = 0 then 'PASS' else 'FAIL' end;
  raise notice '% the plan''s prices and the seller''s identity read as placeholders', case when v -> 'settings' ->> 'billing_price_placeholder' = 'true' and v -> 'settings' ->> 'billing_identity_placeholder' = 'true' then 'PASS' else 'FAIL' end;

  -- the pilot: one club only
  perform public.set_org_billing(CLUB, '{"pilot": true}'::jsonb);
  raise notice '% a pilot: billing is on for that club alone', case when app_private.billing_applies(CLUB) and not app_private.billing_applies(ACAD) and not app_private.billing_applies(OLD)
    and (select count(*) from public.academy_extras where feature = 'billing') = 1 then 'PASS' else 'FAIL' end;
  perform public.set_org_billing(CLUB, '{"pilot": false}'::jsonb);
  raise notice '% and off again when taken out', case when not app_private.billing_applies(CLUB) and (select count(*) from public.academy_extras where feature = 'billing') = 0 then 'PASS' else 'FAIL' end;

  -- live for everyone
  perform public.set_billing_setting('billing_live', 'true'::jsonb);
  raise notice '% Joey turns billing on: clubs and academies are billed, the league is free by default',
    case when app_private.billing_applies(CLUB) and app_private.billing_applies(ACAD) and app_private.billing_applies(OLD) and not app_private.billing_applies(LEAGUE) then 'PASS' else 'FAIL' end;
  raise notice '% the marker is on exactly the billed organisations', case when (select array_agg(academy_id order by academy_id) from public.academy_extras where feature = 'billing')
    = (select array_agg(id order by id) from public.academies a where app_private.billing_applies(a.id)) then 'PASS' else 'FAIL' end;
  raise notice '% a club that was here for 400 days starts its 30 free days TODAY, not 370 days ago',
    case when app_private.billing_trial_end(OLD) between now() + interval '29 days 23 hours' and now() + interval '30 days 1 hour' and app_private.billing_unpaid_since(OLD) is null then 'PASS' else 'FAIL' end;
  perform public.set_billing_setting('billing_trial_days', '14'::jsonb);
  raise notice '% the free start is a setting (14 days)', case when app_private.billing_trial_end(CLUB) < now() + interval '15 days' then 'PASS' else 'FAIL' end;
  perform public.set_billing_setting('billing_trial_days', '30'::jsonb);
  perform public.set_billing_setting('billing_team_price_cents', '700'::jsonb);
  raise notice '% a price Joey types is the price, and is no longer a placeholder',
    case when app_private.billing_team_price(CLUB, 'month') = 700 and app_private.platform_setting('billing_price_placeholder') = 'false'::jsonb then 'PASS' else 'FAIL' end;
  begin perform public.set_billing_setting('billing_team_price_cents', '"free"'::jsonb); c := 'went through'; exception when others then c := sqlstate; end;
  raise notice '% a price that is not whole cents is refused (%)', case when c = '22023' then 'PASS' else 'FAIL' end, c;
  begin perform public.set_billing_setting('coach_pro_price_cents', '1'::jsonb); c := 'went through'; exception when others then c := sqlstate; end;
  raise notice '% a setting that is not billing''s is refused here (%)', case when c = '22023' then 'PASS' else 'FAIL' end, c;
  perform public.set_billing_setting('billing_legal_name', '"Squadroom Pty Ltd"'::jsonb);
  begin perform public.set_billing_setting('billing_abn', '"123"'::jsonb); c := 'went through'; exception when others then c := sqlstate; end;
  perform public.set_billing_setting('billing_abn', '"12345678901"'::jsonb);
  raise notice '% the legal name and an 11-digit ABN are settings; a short ABN is refused (%)', case when c = '22023' and app_private.platform_setting('billing_abn') = '"12345678901"'::jsonb then 'PASS' else 'FAIL' end, c;

  -- deals
  perform public.set_org_billing(ACAD, '{"custom_team_price_cents": 350, "custom_note": "founding academy"}'::jsonb);
  raise notice '% a deal: that academy pays its own price, monthly and yearly in the plan''s ratio',
    case when app_private.billing_team_price(ACAD, 'month') = 350 and app_private.billing_team_price(ACAD, 'year') = 2500 and app_private.billing_team_price(CLUB, 'month') = 700 then 'PASS' else 'FAIL' end;
  perform public.set_org_billing(OLD, '{"free": true, "free_reason": "first club"}'::jsonb);
  perform public.set_org_billing(LEAGUE, '{"free": false}'::jsonb);
  raise notice '% free is a setting per organisation: a club made free is not billed, a league made billable is',
    case when not app_private.billing_applies(OLD) and app_private.billing_applies(LEAGUE)
      and not exists (select 1 from public.academy_extras where academy_id = OLD and feature = 'billing') then 'PASS' else 'FAIL' end;
  perform public.set_org_billing(LEAGUE, '{"free": null}'::jsonb);
  perform public.set_org_billing(CLUB, jsonb_build_object('trial_ends_at', now() - interval '31 days'));
  v := public.platform_billing();
  raise notice '% the page: one overdue (the club whose free start Joey ended), free starts counted, the deal shown',
    case when (v -> 'totals' ->> 'overdue')::int = 1 and (v -> 'totals' ->> 'trials')::int = 1
      and exists (select 1 from jsonb_array_elements(v -> 'organisations') o where o ->> 'id' = ACAD::text and (o ->> 'custom_team_price_cents')::int = 350)
      and exists (select 1 from jsonb_array_elements(v -> 'organisations') o where o ->> 'id' = OLD::text and (o ->> 'free')::boolean)
    then 'PASS' else 'FAIL' end;

  -- money in: a paying club (as the server records it) is MRR
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform public.billing_record(ACAD, jsonb_build_object('status', 'active', 'subscription', 'sub_local_1', 'customer', 'cus_local_1', 'period_end', now() + interval '1 year',
    'teams', 10, 'price_cents', 2500, 'interval', 'year', 'currency', 'aud'));
  perform public.billing_invoice_record(ACAD, jsonb_build_object('stripe_invoice_id', 'in_local_1', 'number', 'L-1', 'status', 'paid', 'total_cents', 25000, 'gst_cents', 2273, 'amount_paid_cents', 25000, 'paid_at', now(), 'issued_at', now()));
  perform set_config('request.jwt.claims', json_build_object('sub', JOEY, 'role', 'authenticated')::text, true);
  v := public.platform_billing();
  raise notice '% revenue: a yearly club is a twelfth a month in MRR ($208.33), its paid invoice is received ($250.00), one paying',
    case when (v -> 'totals' ->> 'mrr_cents')::int = 2083 and (v -> 'totals' ->> 'paid_cents')::int = 25000 and (v -> 'totals' ->> 'paid_30d_cents')::int = 25000 and (v -> 'totals' ->> 'paying')::int = 1 then 'PASS' else 'FAIL' end;
  raise notice '% the invoice keeps the seller as it was that day: the real name and ABN, not a placeholder flag forgotten',
    case when (select seller ->> 'legal_name' = 'Squadroom Pty Ltd' and seller ->> 'abn' = '12345678901' from public.org_billing_invoices where stripe_invoice_id = 'in_local_1') then 'PASS' else 'FAIL' end;
  raise notice '% Joey can open any club''s tax invoice', case when public.billing_invoice((select id from public.org_billing_invoices where stripe_invoice_id = 'in_local_1')) is not null then 'PASS' else 'FAIL' end;

  -- off again: everything dormant, at once
  perform public.set_billing_setting('billing_live', 'false'::jsonb);
  perform set_config('request.jwt.claims', json_build_object('sub', OWNER, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  raise notice '% Joey turns billing off: nobody is billed, no marker is left, and the club that was 31 days overdue is limited in nothing',
    case when not app_private.billing_applies(CLUB) and not app_private.billing_applies(ACAD) and (select count(*) from public.academy_extras where feature = 'billing') = 0
      and public.billing_state(CLUB) -> 'standing' ->> 'phase' = 'off' and not app_private.billing_read_only(CLUB) then 'PASS' else 'FAIL' end;
  raise exception 'rolled back on purpose';
end $$;`

try {
  await client.query(SQL)
} catch (err) {
  if (!/rolled back on purpose/.test(err.message)) {
    console.log(`  \x1b[31m✗\x1b[0m stopped: ${err.message}${err.where ? `\n    ${err.where.split('\n')[0]}` : ''}`)
    process.exitCode = 1
  }
}
await client.end()
await pg.stop()
console.log(process.exitCode ? '\n\x1b[31mFAILED\x1b[0m' : `\n\x1b[32mJoey's side of billing holds (${n} checks, local database, rolled back).\x1b[0m`)
