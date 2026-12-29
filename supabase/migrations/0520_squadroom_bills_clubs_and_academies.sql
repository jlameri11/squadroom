-- 0520: Squadroom bills clubs and academies (Joey's master brief, 22 Dec 2026, AGENT 3 a).
--
-- "Squadroom bills CLUBS and ACADEMIES only; parents never pay for anything
--  core; leagues and tournament organisers free by default (a setting per
--  organisation). Plans as settings (price per team per month, Coach Pro per
--  team; placeholders), custom price per club for deals, start free for a set
--  number of days (default 30, no card), monthly or yearly, card or BECS
--  direct debit, tax invoices with GST and ABN placeholder, club billing page
--  for owners and Treasurer (cancel any time, no lock-in), overdue: reminders
--  at 1/7/14 days then admin read-only after 30 days with 7 days' notice,
--  NEVER blocking families (chat, fixtures, safeguarding, paying the club keep
--  working). Platform admin page for Joey (joeylameri@outlook.com only)."
--
-- DORMANT. Nothing here does anything until the platform setting
-- `billing_live` is true (default false): no club is billable, no reminder is
-- queued, nothing is read-only, no screen shows a row. Billing is not a
-- club's switch; it is Joey's, platform-wide.
--
-- A PILOT first (CLAUDE.md, Design rules: "staged rollouts"): the setting
-- `billing_pilot` names organisations billing is on for while it is off for
-- everyone else ({ "<organisation id>": "<the day it started>" }). It is how
-- Joey tries billing on one club before all of them, and how a suite proves
-- billing on a demo club without the real ones ever being billed.
--
-- What is NOT here, on purpose (CLAUDE.md, Pricing): any link to
-- payment_requests, payments, academy_billing or a club's connected account.
-- A club pays Squadroom on Squadroom's own Stripe account; a family pays its
-- club on the club's. The two never share a row, a function or a route.

-- =============================================================== settings

-- PLACEHOLDERS. Joey prices the plan; until he does the platform page says so
-- and no public page shows a figure.
insert into public.platform_settings (key, value) values
  ('billing_live', 'false'::jsonb),
  ('billing_team_price_cents', '500'::jsonb),        -- per team per month: a PLACEHOLDER
  ('billing_team_price_year_cents', '5000'::jsonb),  -- per team per year: a PLACEHOLDER
  ('billing_price_placeholder', 'true'::jsonb),
  ('billing_trial_days', '30'::jsonb),
  ('billing_gst_bps', '1000'::jsonb),                -- GST is 10%; prices include it
  ('billing_legal_name', '"Squadroom (legal name to come)"'::jsonb),  -- a PLACEHOLDER
  ('billing_abn', '""'::jsonb),                                       -- a PLACEHOLDER: none yet
  ('billing_identity_placeholder', 'true'::jsonb)
on conflict (key) do nothing;

-- The platform's billing is Joey's alone: a platform admin (two-step and
-- all, 0224) whose own sign-in address is his. A second platform admin added
-- one day for support does not get the money page by being added.
create or replace function app_private.is_billing_admin()
returns boolean
language plpgsql stable security definer set search_path = public as $fn$
begin
  return auth.uid() is not null
     and app_private.is_platform_admin()
     and exists (select 1 from auth.users u where u.id = auth.uid() and lower(u.email) = 'joeylameri@outlook.com');
end;
$fn$;
revoke execute on function app_private.is_billing_admin() from public, anon;
grant execute on function app_private.is_billing_admin() to authenticated;

create or replace function public.i_am_billing_admin()
returns boolean
language sql stable security definer set search_path = public as $fn$
  select auth.uid() is not null and app_private.is_billing_admin();
$fn$;
revoke execute on function public.i_am_billing_admin() from public, anon;
grant execute on function public.i_am_billing_admin() to authenticated;

create or replace function app_private.platform_setting(p_key text)
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select s.value from public.platform_settings s where s.key = p_key;
$fn$;
revoke execute on function app_private.platform_setting(text) from public, anon;
grant execute on function app_private.platform_setting(text) to authenticated;

create or replace function app_private.billing_live()
returns boolean
language sql stable security definer set search_path = public as $fn$
  select coalesce(app_private.platform_setting('billing_live') = 'true'::jsonb, false);
$fn$;
revoke execute on function app_private.billing_live() from public, anon;
grant execute on function app_private.billing_live() to authenticated;

-- On for THIS organisation: live for everyone, or this one is in the pilot.
create or replace function app_private.billing_on_for(p_academy uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select app_private.billing_live()
      or coalesce(app_private.platform_setting('billing_pilot') ? p_academy::text, false);
$fn$;
revoke execute on function app_private.billing_on_for(uuid) from public, anon;
grant execute on function app_private.billing_on_for(uuid) to authenticated;

-- The day billing began for this organisation: the day its pilot started,
-- else the day billing went live. null: it has not.
create or replace function app_private.billing_began(p_academy uuid)
returns timestamptz
language sql stable security definer set search_path = public as $fn$
  select coalesce(
    (app_private.platform_setting('billing_pilot') ->> p_academy::text)::timestamptz,
    case when app_private.billing_live() then (app_private.platform_setting('billing_live_at') #>> '{}')::timestamptz end);
$fn$;
revoke execute on function app_private.billing_began(uuid) from public, anon;
grant execute on function app_private.billing_began(uuid) to authenticated;

-- ======================================================= a club's billing

-- One row a club, made the first time there is something to keep (a deal, a
-- subscription, its details for the invoice). No row = the defaults.
-- Closed to every browser: the readers and writers below are the only doors.
create table if not exists public.org_billing (
  academy_id              uuid primary key references public.academies(id) on delete cascade,
  -- null: by type (clubs and academies pay; leagues, schools and the rest are free).
  free                    boolean,
  free_reason             text check (free_reason is null or char_length(free_reason) <= 200),
  -- A deal: this club's own price per team per month. null: the setting's.
  custom_team_price_cents integer check (custom_team_price_cents is null or custom_team_price_cents between 0 and 100000),
  custom_note             text check (custom_note is null or char_length(custom_note) <= 300),
  -- null: worked out (app_private.billing_trial_end).
  trial_ends_at           timestamptz,
  -- Who the tax invoice is made out to (the club's own words; optional).
  billing_name            text check (billing_name is null or char_length(billing_name) <= 160),
  billing_abn             text check (billing_abn is null or billing_abn ~ '^[0-9]{11}$'),
  billing_email           text check (billing_email is null or (billing_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(billing_email) <= 200)),
  -- What Stripe said, written by billing_record only.
  status                  text not null default 'none' check (status in ('none', 'active', 'past_due', 'cancelled')),
  billing_interval        text check (billing_interval is null or billing_interval in ('month', 'year')),
  stripe_customer_id      text,
  stripe_subscription_id  text unique,
  current_period_end      timestamptz,
  cancel_at_period_end    boolean not null default false,
  teams_billed            integer check (teams_billed is null or teams_billed >= 0),
  coach_pro_teams         integer not null default 0 check (coach_pro_teams >= 0),
  price_cents             integer check (price_cents is null or price_cents >= 0),
  coach_pro_price_cents   integer check (coach_pro_price_cents is null or coach_pro_price_cents >= 0),
  currency                text,
  -- { "type": "card" | "au_becs_debit", "brand": "visa", "last4": "4242" }: never a number.
  payment_method          jsonb,
  -- The day the oldest unpaid invoice fell due; null while nothing is owed.
  unpaid_since            timestamptz,
  started_by              uuid references public.profiles(id) on delete set null,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
alter table public.org_billing enable row level security;
revoke all on public.org_billing from anon, authenticated;
drop policy if exists org_billing_server_only on public.org_billing;
create policy org_billing_server_only on public.org_billing
  as restrictive for all to anon, authenticated using (false) with check (false);

-- A club's invoices from Squadroom, as Stripe issued them. The tax invoice a
-- club prints is drawn from this row and the platform's identity settings.
create table if not exists public.org_billing_invoices (
  id                uuid primary key default gen_random_uuid(),
  academy_id        uuid not null references public.academies(id) on delete cascade,
  stripe_invoice_id text not null unique,
  number            text,
  status            text not null check (status in ('draft', 'open', 'paid', 'void', 'uncollectible')),
  currency          text not null default 'aud',
  -- What the club pays, GST included, and the GST inside it. Integer cents.
  total_cents       integer not null check (total_cents >= 0),
  gst_cents         integer not null check (gst_cents >= 0),
  amount_paid_cents integer not null default 0 check (amount_paid_cents >= 0),
  -- [{ "description", "quantity", "unit_cents", "amount_cents", "period_start", "period_end" }]
  lines             jsonb not null default '[]'::jsonb,
  issued_at         timestamptz,
  due_at            timestamptz,
  paid_at           timestamptz,
  attempted         boolean not null default false,
  -- The seller as it was on the day (a tax invoice does not change when a setting does).
  seller            jsonb not null default '{}'::jsonb,
  buyer             jsonb not null default '{}'::jsonb,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists org_billing_invoices_academy_idx on public.org_billing_invoices (academy_id, issued_at desc);
alter table public.org_billing_invoices enable row level security;
revoke all on public.org_billing_invoices from anon, authenticated;
drop policy if exists org_billing_invoices_server_only on public.org_billing_invoices;
create policy org_billing_invoices_server_only on public.org_billing_invoices
  as restrictive for all to anon, authenticated using (false) with check (false);

-- Every reminder sent, once: a day-1, day-7, day-14 reminder, the seven days'
-- notice, and the word that set-up is now read-only. `episode` is the day the
-- bill fell due, so a club that pays and later falls behind again is told again.
create table if not exists public.org_billing_reminders (
  id         bigserial primary key,
  academy_id uuid not null references public.academies(id) on delete cascade,
  episode    date not null,
  step       text not null check (step in ('d1', 'd7', 'd14', 'notice', 'read_only')),
  sent_at    timestamptz not null default now(),
  emailed_at timestamptz,
  told       integer not null default 0,
  unique (academy_id, episode, step)
);
alter table public.org_billing_reminders enable row level security;
revoke all on public.org_billing_reminders from anon, authenticated;
drop policy if exists org_billing_reminders_server_only on public.org_billing_reminders;
create policy org_billing_reminders_server_only on public.org_billing_reminders
  as restrictive for all to anon, authenticated using (false) with check (false);

-- Everything that happened to a club's billing, kept.
create table if not exists public.org_billing_history (
  id         bigserial primary key,
  academy_id uuid not null references public.academies(id) on delete cascade,
  at         timestamptz not null default now(),
  actor_id   uuid references public.profiles(id) on delete set null,
  action     text not null,
  detail     jsonb not null default '{}'::jsonb
);
create index if not exists org_billing_history_academy_idx on public.org_billing_history (academy_id, at desc);
alter table public.org_billing_history enable row level security;
revoke all on public.org_billing_history from anon, authenticated;
drop policy if exists org_billing_history_server_only on public.org_billing_history;
create policy org_billing_history_server_only on public.org_billing_history
  as restrictive for all to anon, authenticated using (false) with check (false);

-- Work for the server that the database cannot do itself: cancel a
-- subscription at Stripe (a team ended, a child whose team now has Coach
-- Pro), bring a club's bill in line with its teams. Queued by triggers,
-- done by lib/billing/jobs.ts (the routes after money, and a scheduled
-- function). No foreign keys: a job must outlive the row that caused it —
-- a deleted team's subscription still has to be cancelled.
create table if not exists public.billing_jobs (
  id         bigserial primary key,
  kind       text not null check (kind ~ '^[a-z][a-z0-9_]{1,40}$'),
  payload    jsonb not null default '{}'::jsonb,
  dedupe_key text unique,
  created_at timestamptz not null default now(),
  done_at    timestamptz,
  attempts   integer not null default 0,
  last_error text,
  result     jsonb
);
create index if not exists billing_jobs_due_idx on public.billing_jobs (created_at) where done_at is null;
alter table public.billing_jobs enable row level security;
revoke all on public.billing_jobs from anon, authenticated;
drop policy if exists billing_jobs_server_only on public.billing_jobs;
create policy billing_jobs_server_only on public.billing_jobs
  as restrictive for all to anon, authenticated using (false) with check (false);

-- ================================================================ the rules

-- Free? A club's own flag when one was set; otherwise by type: clubs and
-- academies pay, leagues, tournament organisers, schools and the rest do not.
create or replace function app_private.billing_free(p_academy uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select coalesce((
    select coalesce(b.free, a.type not in ('academy', 'club'))
      from public.academies a
      left join public.org_billing b on b.academy_id = a.id
     where a.id = p_academy), true);
$fn$;
revoke execute on function app_private.billing_free(uuid) from public, anon;
grant execute on function app_private.billing_free(uuid) to authenticated;

-- THE QUESTION everything else asks first: is this organisation billed at
-- all? Never, while billing is not on for it (live, or its own pilot).
create or replace function app_private.billing_applies(p_academy uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select app_private.billing_on_for(p_academy) and not app_private.billing_free(p_academy);
$fn$;
revoke execute on function app_private.billing_applies(uuid) from public, anon;
grant execute on function app_private.billing_applies(uuid) to authenticated;

-- The free start: N days (the setting; 30) from the day the club was made,
-- or from the day billing began for a club that was here before (the day it
-- went live, or the club's pilot started) — nobody is handed a bill for the
-- time before there was one. A deal can move it.
create or replace function app_private.billing_trial_end(p_academy uuid)
returns timestamptz
language sql stable security definer set search_path = public as $fn$
  select coalesce(
    b.trial_ends_at,
    greatest(a.created_at, coalesce(app_private.billing_began(a.id), a.created_at))
      + make_interval(days => coalesce((app_private.platform_setting('billing_trial_days') #>> '{}')::int, 30)))
    from public.academies a
    left join public.org_billing b on b.academy_id = a.id
   where a.id = p_academy;
$fn$;
revoke execute on function app_private.billing_trial_end(uuid) from public, anon;
grant execute on function app_private.billing_trial_end(uuid) to authenticated;

-- Since when has this club owed Squadroom? null: it does not (free, in its
-- free start, paid up).
--   · no subscription: from the end of the free start;
--   · a failed payment: from the day Stripe's oldest unpaid invoice fell due;
--   · a subscription that was cancelled and has run out: from its last day.
create or replace function app_private.billing_unpaid_since(p_academy uuid)
returns timestamptz
language plpgsql stable security definer set search_path = public as $fn$
declare
  b public.org_billing;
  v timestamptz;
begin
  if not app_private.billing_applies(p_academy) then
    return null;
  end if;
  select * into b from public.org_billing where academy_id = p_academy;
  v := case coalesce(b.status, 'none')
         when 'active' then b.unpaid_since
         when 'past_due' then coalesce(b.unpaid_since, b.updated_at)
         when 'cancelled' then coalesce(b.unpaid_since, greatest(coalesce(b.current_period_end, b.updated_at), app_private.billing_trial_end(p_academy)))
         else app_private.billing_trial_end(p_academy)
       end;
  return case when v <= now() then v end;
end;
$fn$;
revoke execute on function app_private.billing_unpaid_since(uuid) from public, anon;
grant execute on function app_private.billing_unpaid_since(uuid) to authenticated;

-- READ-ONLY? More than thirty days unpaid AND the seven days' notice was
-- given at least seven days ago. The notice is a row, not a sum: a club is
-- never made read-only by a notice that was not sent.
create or replace function app_private.billing_read_only(p_academy uuid)
returns boolean
language plpgsql stable security definer set search_path = public as $fn$
declare
  v timestamptz := app_private.billing_unpaid_since(p_academy);
begin
  if v is null or v > now() - interval '30 days' then
    return false;
  end if;
  return exists (
    select 1 from public.org_billing_reminders r
     where r.academy_id = p_academy and r.step = 'notice'
       and r.episode = (v at time zone 'utc')::date
       and r.sent_at <= now() - interval '7 days');
end;
$fn$;
revoke execute on function app_private.billing_read_only(uuid) from public, anon;
grant execute on function app_private.billing_read_only(uuid) to authenticated;

-- Where a club stands, in one answer. phase: off (billing not live) · free ·
-- trial · active · ending (cancelled, still paid for) · unpaid · notice ·
-- read_only.
create or replace function app_private.billing_standing(p_academy uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  b public.org_billing;
  v_since timestamptz;
  v_notice timestamptz;
  v_ro boolean;
  v_trial timestamptz;
begin
  if not app_private.billing_on_for(p_academy) then
    return jsonb_build_object('applies', false, 'phase', 'off');
  end if;
  if app_private.billing_free(p_academy) then
    return jsonb_build_object('applies', false, 'phase', 'free');
  end if;
  select * into b from public.org_billing where academy_id = p_academy;
  v_trial := app_private.billing_trial_end(p_academy);
  v_since := app_private.billing_unpaid_since(p_academy);
  if v_since is null then
    return jsonb_build_object(
      'applies', true,
      'phase', case when coalesce(b.status, 'none') = 'none' then 'trial'
                    when b.status = 'cancelled' or b.cancel_at_period_end then 'ending'
                    else 'active' end,
      'trial_ends_at', v_trial, 'read_only', false);
  end if;
  select r.sent_at into v_notice from public.org_billing_reminders r
   where r.academy_id = p_academy and r.step = 'notice' and r.episode = (v_since at time zone 'utc')::date;
  v_ro := app_private.billing_read_only(p_academy);
  return jsonb_build_object(
    'applies', true,
    'phase', case when v_ro then 'read_only' when v_notice is not null then 'notice' else 'unpaid' end,
    'why', case coalesce(b.status, 'none') when 'none' then 'free_start_ended' when 'cancelled' then 'ended' else 'payment_failed' end,
    'trial_ends_at', v_trial,
    'unpaid_since', v_since,
    'days', floor(extract(epoch from now() - v_since) / 86400)::int,
    'notice_at', v_notice,
    'read_only', v_ro,
    -- The first day set-up can be read-only: thirty days unpaid, and never sooner than seven days after the notice.
    'read_only_from', greatest(v_since + interval '30 days', coalesce(v_notice, greatest(now(), v_since + interval '23 days')) + interval '7 days'));
end;
$fn$;
revoke execute on function app_private.billing_standing(uuid) from public, anon;
grant execute on function app_private.billing_standing(uuid) to authenticated;

-- Who runs a club's billing: its owners and its Treasurer. Not every admin,
-- not a coach, never a parent.
create or replace function app_private.may_run_billing(p_academy uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select auth.uid() is not null
     and (coalesce(app_private.holds_role(p_academy, 'owner'), false)
       or coalesce(app_private.has_club_role(p_academy, 'treasurer'), false));
$fn$;
revoke execute on function app_private.may_run_billing(uuid) from public, anon;
grant execute on function app_private.may_run_billing(uuid) to authenticated;

create or replace function public.i_may_run_billing(p_academy uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select auth.uid() is not null and app_private.may_run_billing(p_academy);
$fn$;
revoke execute on function public.i_may_run_billing(uuid) from public, anon;
grant execute on function public.i_may_run_billing(uuid) to authenticated;

-- What a club pays per team: its deal, else the setting. p_interval 'year'
-- is the yearly price; a deal's yearly price keeps the setting's ratio.
create or replace function app_private.billing_team_price(p_academy uuid, p_interval text default 'month')
returns integer
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_month integer := (app_private.platform_setting('billing_team_price_cents') #>> '{}')::int;
  v_year integer := (app_private.platform_setting('billing_team_price_year_cents') #>> '{}')::int;
  v_custom integer;
begin
  select custom_team_price_cents into v_custom from public.org_billing where academy_id = p_academy;
  if p_interval = 'year' then
    if v_custom is null then
      return v_year;
    end if;
    return case when coalesce(v_month, 0) > 0 and v_year is not null then round(v_custom::numeric * v_year / v_month)::int else v_custom * 12 end;
  end if;
  return coalesce(v_custom, v_month);
end;
$fn$;
revoke execute on function app_private.billing_team_price(uuid, text) from public, anon;
grant execute on function app_private.billing_team_price(uuid, text) to authenticated;

-- The teams a club is billed for: its active ones. At least one.
create or replace function app_private.billing_teams(p_academy uuid)
returns integer
language sql stable security definer set search_path = public as $fn$
  select greatest(1, (select count(*)::int from public.teams t where t.academy_id = p_academy and t.status = 'active'));
$fn$;
revoke execute on function app_private.billing_teams(uuid) from public, anon;
grant execute on function app_private.billing_teams(uuid) to authenticated;

-- ============================================================= the marker

-- The screens learn that a club is billed with no request of their own: a
-- row 'billing' in the list every screen already reads (academy_extras,
-- through extras_on). It is a marker, not a switch — the database never
-- reads it to decide anything (billing_applies is the rule), a club cannot
-- add or remove it (the trigger below), and it is not in the list of
-- features a club is offered.
create or replace function app_private.billing_mark(p_academy uuid default null)
returns void
language plpgsql volatile security definer set search_path = public as $fn$
begin
  perform set_config('squadroom.billing_marker', '1', true);
  delete from public.academy_extras x
   where x.feature = 'billing' and (p_academy is null or x.academy_id = p_academy)
     and not app_private.billing_applies(x.academy_id);
  insert into public.academy_extras (academy_id, feature)
  select a.id, 'billing' from public.academies a
   where (p_academy is null or a.id = p_academy) and app_private.billing_applies(a.id)
  on conflict (academy_id, feature) do nothing;
  perform set_config('squadroom.billing_marker', '', true);
end;
$fn$;
revoke execute on function app_private.billing_mark(uuid) from public, anon, authenticated;

create or replace function app_private.billing_mark_new_org()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  perform app_private.billing_mark(new.id);
  return new;
end;
$fn$;
revoke execute on function app_private.billing_mark_new_org() from public, anon, authenticated;
drop trigger if exists academies_billing_mark on public.academies;
create trigger academies_billing_mark
  after insert or update of type on public.academies
  for each row execute function app_private.billing_mark_new_org();

-- ============================================================== read-only

-- THE SENTENCE an admin is shown. Short enough for every screen's error
-- line (lib/offline/outbox.ts keeps our own sentences under 160 characters).
create or replace function app_private.billing_read_only_sentence()
returns text
language sql immutable set search_path = public as $fn$
  select 'Club set-up is read-only: the club''s Squadroom bill is over 30 days overdue. Pay it in More → Billing. Families are not affected.'::text;
$fn$;
revoke execute on function app_private.billing_read_only_sentence() from public, anon;
grant execute on function app_private.billing_read_only_sentence() to authenticated;

-- Refuses a change to a club's SET-UP while its bill is more than thirty
-- days overdue. Three things make it impossible for this to stop a family:
--   1. it is attached only to set-up tables (the list below) — never to
--      messages, events, RSVPs, attendance, reports, registrations, join
--      requests, payments or anything a family or a coach on the sideline
--      writes;
--   2. it refuses only a person who RUNS the club (owner, admin, a committee
--      role) making the change themselves — a parent's or a coach's own
--      session is never refused here, and neither is the server;
--   3. it looks only at the statement a person sent (trigger depth 1): a
--      row changed by another trigger on the way to something else passes.
-- The table's column that holds the club is the trigger's first argument.
create or replace function app_private.refuse_when_billing_read_only()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  v_row jsonb;
  v_old jsonb;
  v_academy uuid;
begin
  if tg_op = 'DELETE' then v_row := to_jsonb(old); else v_row := to_jsonb(new); end if;
  -- The marker is nobody's to add or remove but the platform's.
  if tg_table_name = 'academy_extras' and v_row ->> 'feature' = 'billing'
     and coalesce(current_setting('squadroom.billing_marker', true), '') <> '1'
     and not app_private.is_service_role() and auth.uid() is not null then
    raise exception 'no such feature' using errcode = '22023';
  end if;
  if auth.uid() is null or app_private.is_service_role() or pg_trigger_depth() > 1
     or coalesce(current_setting('squadroom.billing_marker', true), '') = '1' then
    return coalesce(new, old);
  end if;
  v_academy := (v_row ->> tg_argv[0])::uuid;
  if v_academy is null or not app_private.billing_read_only(v_academy) then
    return coalesce(new, old);
  end if;
  -- Only the people who run the club. Anyone else's write is not set-up.
  if not (coalesce(app_private.is_academy_staff(v_academy), false)
          or coalesce(array_length(app_private.club_roles_of(v_academy), 1), 0) > 0) then
    return coalesce(new, old);
  end if;
  -- The club's own row: its settings, not the columns the system keeps.
  if tg_table_name = 'academies' then
    v_old := to_jsonb(old);
    if (v_row - array['updated_at', 'setup_started_at', 'setup_completed_at', 'two_step_asked_at', 'playfootball_fees_disclosed_at'])
       = (v_old - array['updated_at', 'setup_started_at', 'setup_completed_at', 'two_step_asked_at', 'playfootball_fees_disclosed_at']) then
      return new;
    end if;
  end if;
  raise exception '%', app_private.billing_read_only_sentence() using errcode = 'SQ402';
end;
$fn$;
revoke execute on function app_private.refuse_when_billing_read_only() from public, anon, authenticated;

-- THE LIST of admin write paths that are read-only for a club more than
-- thirty days overdue (docs/BILLING.md lists them for a reader):
--   teams            add, rename, change or end a squad
--   programs         make or change a registration program and its fees
--   academy_extras   add or remove a feature
--   club_roles       give or take a committee role
--   venues           add or change a ground
--   competitions     start or change a tournament the club runs
--   academies        the club's own settings and branding (never its deletion)
drop trigger if exists teams_billing_read_only on public.teams;
create trigger teams_billing_read_only before insert or update or delete on public.teams
  for each row execute function app_private.refuse_when_billing_read_only('academy_id');
drop trigger if exists programs_billing_read_only on public.programs;
create trigger programs_billing_read_only before insert or update or delete on public.programs
  for each row execute function app_private.refuse_when_billing_read_only('academy_id');
drop trigger if exists academy_extras_billing_read_only on public.academy_extras;
create trigger academy_extras_billing_read_only before insert or update or delete on public.academy_extras
  for each row execute function app_private.refuse_when_billing_read_only('academy_id');
drop trigger if exists club_roles_billing_read_only on public.club_roles;
create trigger club_roles_billing_read_only before insert or update or delete on public.club_roles
  for each row execute function app_private.refuse_when_billing_read_only('academy_id');
drop trigger if exists venues_billing_read_only on public.venues;
create trigger venues_billing_read_only before insert or update or delete on public.venues
  for each row execute function app_private.refuse_when_billing_read_only('academy_id');
drop trigger if exists competitions_billing_read_only on public.competitions;
create trigger competitions_billing_read_only before insert or update on public.competitions
  for each row execute function app_private.refuse_when_billing_read_only('organiser_id');
drop trigger if exists academies_billing_read_only on public.academies;
create trigger academies_billing_read_only before update on public.academies
  for each row execute function app_private.refuse_when_billing_read_only('id');

-- ========================================================== the platform's

-- Joey's settings for billing. Its own function, beside 0450's
-- set_platform_setting (Coach Pro's price), which is left as it is.
create or replace function public.set_billing_setting(p_key text, p_value jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_was jsonb;
begin
  if auth.uid() is null or not app_private.is_billing_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_key in ('billing_team_price_cents', 'billing_team_price_year_cents',
               'analysis_pro_month_cents', 'analysis_pro_season_cents') then
    if jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}') !~ '^[0-9]+$' or (p_value #>> '{}')::int not between 100 and 1000000 then
      raise exception 'a price is whole cents, from $1 to $10,000' using errcode = '22023';
    end if;
  elsif p_key = 'billing_trial_days' then
    if jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}') !~ '^[0-9]+$' or (p_value #>> '{}')::int not between 0 and 365 then
      raise exception 'the free start is 0 to 365 days' using errcode = '22023';
    end if;
  elsif p_key in ('billing_live', 'billing_price_placeholder', 'billing_identity_placeholder', 'analysis_pro_price_placeholder') then
    if jsonb_typeof(p_value) <> 'boolean' then
      raise exception 'true or false' using errcode = '22023';
    end if;
  elsif p_key = 'billing_legal_name' then
    if jsonb_typeof(p_value) <> 'string' or char_length(btrim(p_value #>> '{}')) not between 2 and 160 then
      raise exception 'a legal name is 2 to 160 characters' using errcode = '22023';
    end if;
  elsif p_key = 'billing_abn' then
    if jsonb_typeof(p_value) <> 'string' or (p_value #>> '{}') !~ '^([0-9]{11})?$' then
      raise exception 'an ABN is 11 digits' using errcode = '22023';
    end if;
  elsif p_key in ('store_fee_apple_bps', 'store_fee_google_bps') then
    if jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}') !~ '^[0-9]+$' or (p_value #>> '{}')::int not between 0 and 5000 then
      raise exception 'a store fee is 0 to 50%% in basis points' using errcode = '22023';
    end if;
  else
    raise exception 'no such setting' using errcode = '22023';
  end if;
  select value into v_was from public.platform_settings where key = p_key;
  insert into public.platform_settings (key, value, updated_at, updated_by)
  values (p_key, p_value, now(), auth.uid())
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  -- A price somebody typed is no longer the placeholder; nor is an identity.
  if p_key in ('billing_team_price_cents', 'billing_team_price_year_cents') then
    insert into public.platform_settings (key, value, updated_at, updated_by) values ('billing_price_placeholder', 'false'::jsonb, now(), auth.uid())
    on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  elsif p_key in ('analysis_pro_month_cents', 'analysis_pro_season_cents') then
    insert into public.platform_settings (key, value, updated_at, updated_by) values ('analysis_pro_price_placeholder', 'false'::jsonb, now(), auth.uid())
    on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  elsif p_key = 'billing_live' then
    -- The day billing went live starts every existing club's free start. Kept from the first time.
    if p_value = 'true'::jsonb then
      insert into public.platform_settings (key, value, updated_at, updated_by) values ('billing_live_at', to_jsonb(now()), now(), auth.uid())
      on conflict (key) do nothing;
    end if;
    perform app_private.billing_mark(null);
  end if;
  return p_value;
end;
$fn$;
revoke execute on function public.set_billing_setting(text, jsonb) from public, anon;
grant execute on function public.set_billing_setting(text, jsonb) to authenticated;

-- A deal for one organisation: free (true / false / null = by type), its own
-- price per team per month, the end of its free start, a note. Joey only.
-- Only the keys given change; a key given as null clears that deal.
create or replace function public.set_org_billing(p_academy uuid, p_deal jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  b public.org_billing;
begin
  if auth.uid() is null or not app_private.is_billing_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.academies where id = p_academy) then
    raise exception 'no such organisation' using errcode = '22023';
  end if;
  if p_deal ? 'custom_team_price_cents' and jsonb_typeof(p_deal -> 'custom_team_price_cents') not in ('null', 'number') then
    raise exception 'a price is whole cents' using errcode = '22023';
  end if;
  -- The pilot: billing on for this organisation alone, from today (kept if it already is); or out of it.
  if p_deal ? 'pilot' then
    if (p_deal ->> 'pilot')::boolean then
      insert into public.platform_settings (key, value, updated_at, updated_by)
      values ('billing_pilot', jsonb_build_object(p_academy::text, now()), now(), auth.uid())
      on conflict (key) do update
        set value = case when public.platform_settings.value ? p_academy::text then public.platform_settings.value
                         else public.platform_settings.value || excluded.value end,
            updated_at = now(), updated_by = auth.uid();
    else
      update public.platform_settings set value = value - p_academy::text, updated_at = now(), updated_by = auth.uid() where key = 'billing_pilot';
    end if;
  end if;
  insert into public.org_billing (academy_id) values (p_academy) on conflict (academy_id) do nothing;
  update public.org_billing set
    free = case when p_deal ? 'free' then (p_deal ->> 'free')::boolean else free end,
    free_reason = case when p_deal ? 'free_reason' then left(nullif(btrim(p_deal ->> 'free_reason'), ''), 200) else free_reason end,
    custom_team_price_cents = case when p_deal ? 'custom_team_price_cents' then (p_deal ->> 'custom_team_price_cents')::int else custom_team_price_cents end,
    custom_note = case when p_deal ? 'custom_note' then left(nullif(btrim(p_deal ->> 'custom_note'), ''), 300) else custom_note end,
    trial_ends_at = case when p_deal ? 'trial_ends_at' then (p_deal ->> 'trial_ends_at')::timestamptz else trial_ends_at end,
    updated_at = now()
  where academy_id = p_academy
  returning * into b;
  insert into public.org_billing_history (academy_id, actor_id, action, detail) values (p_academy, auth.uid(), 'deal', p_deal);
  perform app_private.billing_mark(p_academy);
  return jsonb_build_object('free', b.free, 'custom_team_price_cents', b.custom_team_price_cents, 'trial_ends_at', b.trial_ends_at,
                            'applies', app_private.billing_applies(p_academy));
end;
$fn$;
revoke execute on function public.set_org_billing(uuid, jsonb) from public, anon;
grant execute on function public.set_org_billing(uuid, jsonb) to authenticated;

-- The markers put right after the settings were written by the server (a
-- suite putting a demo club in the pilot and taking it out). Service role only.
create or replace function public.billing_refresh_markers()
returns void
language plpgsql volatile security definer set search_path = public as $fn$
begin
  if not app_private.is_service_role() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform app_private.billing_mark(null);
end;
$fn$;
revoke execute on function public.billing_refresh_markers() from public, anon, authenticated;
grant execute on function public.billing_refresh_markers() to service_role;

-- =============================================================== the club's

-- The billing page, in one call, for a club's owners and its Treasurer.
-- null for everyone else, and for everyone while billing is not live — the
-- page then says there is nothing here.
create or replace function public.billing_state(p_academy uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  b public.org_billing;
  a public.academies;
  v_stand jsonb;
  v_teams integer;
  v_cp integer;
  v_cp_price integer;
begin
  if auth.uid() is null or not app_private.may_run_billing(p_academy) then
    return null;
  end if;
  v_stand := app_private.billing_standing(p_academy);
  if not coalesce((v_stand ->> 'applies')::boolean, false) then
    return jsonb_build_object('standing', v_stand);
  end if;
  select * into a from public.academies where id = p_academy;
  select * into b from public.org_billing where academy_id = p_academy;
  v_teams := app_private.billing_teams(p_academy);
  select count(*)::int into v_cp from public.team_coach_pro c
    join public.teams t on t.id = c.team_id and t.status = 'active'
   where c.academy_id = p_academy and c.source = 'bill' and c.status in ('active', 'past_due');
  v_cp_price := (app_private.platform_setting('coach_pro_price_cents') #>> '{}')::int;
  return jsonb_build_object(
    'standing', v_stand,
    'club', jsonb_build_object('name', a.name, 'type', a.type),
    'teams', v_teams,
    'team_names', coalesce((select jsonb_agg(t.name order by t.name) from public.teams t where t.academy_id = p_academy and t.status = 'active'), '[]'::jsonb),
    'price', jsonb_build_object(
      'month_cents', app_private.billing_team_price(p_academy, 'month'),
      'year_cents', app_private.billing_team_price(p_academy, 'year'),
      'custom', b.custom_team_price_cents is not null,
      'placeholder', b.custom_team_price_cents is null and coalesce(app_private.platform_setting('billing_price_placeholder') = 'true'::jsonb, false),
      'gst_bps', coalesce((app_private.platform_setting('billing_gst_bps') #>> '{}')::int, 1000)),
    'coach_pro', jsonb_build_object(
      'price_cents', v_cp_price,
      'placeholder', coalesce(app_private.platform_setting('coach_pro_price_placeholder') = 'true'::jsonb, false),
      'on_bill', v_cp,
      'teams', coalesce((
        select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'source', c.source, 'status', c.status, 'on', app_private.coach_pro_on(t.id)) order by t.name)
          from public.teams t left join public.team_coach_pro c on c.team_id = t.id
         where t.academy_id = p_academy and t.status = 'active'), '[]'::jsonb)),
    'subscription', case when coalesce(b.status, 'none') = 'none' then null else jsonb_build_object(
      'status', b.status, 'interval', b.billing_interval, 'period_end', b.current_period_end,
      'cancel_at_period_end', b.cancel_at_period_end, 'teams_billed', b.teams_billed,
      'price_cents', b.price_cents, 'payment_method', b.payment_method) end,
    'details', jsonb_build_object('name', coalesce(b.billing_name, a.name), 'abn', b.billing_abn, 'email', b.billing_email),
    'invoices', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'number', i.number, 'status', i.status, 'total_cents', i.total_cents,
                                          'gst_cents', i.gst_cents, 'issued_at', i.issued_at, 'due_at', i.due_at, 'paid_at', i.paid_at)
                       order by i.issued_at desc nulls last)
        from (select * from public.org_billing_invoices i where i.academy_id = p_academy and i.status <> 'draft'
               order by i.issued_at desc nulls last limit 36) i), '[]'::jsonb));
end;
$fn$;
revoke execute on function public.billing_state(uuid) from public, anon;
grant execute on function public.billing_state(uuid) to authenticated;

-- One line for the people who run a club, asked only by a screen that
-- already knows the club is billed (the marker): is there something to say?
-- null when there is not. A parent or a coach is told nothing.
create or replace function public.billing_notice(p_academy uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v jsonb;
begin
  if auth.uid() is null
     or not (coalesce(app_private.is_academy_staff(p_academy), false)
             or coalesce(array_length(app_private.club_roles_of(p_academy), 1), 0) > 0) then
    return null;
  end if;
  v := app_private.billing_standing(p_academy);
  if not coalesce((v ->> 'applies')::boolean, false) then
    return null;
  end if;
  return jsonb_build_object(
    'phase', v ->> 'phase', 'why', v ->> 'why', 'days', v -> 'days', 'trial_ends_at', v -> 'trial_ends_at',
    'read_only', coalesce((v ->> 'read_only')::boolean, false), 'read_only_from', v -> 'read_only_from',
    'may_pay', app_private.may_run_billing(p_academy),
    'sentence', case when coalesce((v ->> 'read_only')::boolean, false) then app_private.billing_read_only_sentence() end);
end;
$fn$;
revoke execute on function public.billing_notice(uuid) from public, anon;
grant execute on function public.billing_notice(uuid) to authenticated;

-- Who the tax invoice is made out to. The club's owners and Treasurer.
create or replace function public.set_billing_details(p_academy uuid, p_name text, p_abn text, p_email text)
returns boolean
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_abn text := nullif(regexp_replace(coalesce(p_abn, ''), '\s', '', 'g'), '');
begin
  if auth.uid() is null or not app_private.may_run_billing(p_academy) then
    raise exception 'only the club''s owner or Treasurer changes its billing details' using errcode = '42501';
  end if;
  if not app_private.billing_applies(p_academy) then
    raise exception 'there is no billing for this organisation' using errcode = '22023';
  end if;
  if v_abn is not null and v_abn !~ '^[0-9]{11}$' then
    raise exception 'An ABN is 11 digits.' using errcode = '22023';
  end if;
  insert into public.org_billing (academy_id, billing_name, billing_abn, billing_email)
  values (p_academy, left(nullif(btrim(coalesce(p_name, '')), ''), 160), v_abn, nullif(lower(btrim(coalesce(p_email, ''))), ''))
  on conflict (academy_id) do update
    set billing_name = excluded.billing_name, billing_abn = excluded.billing_abn, billing_email = excluded.billing_email, updated_at = now();
  return true;
end;
$fn$;
revoke execute on function public.set_billing_details(uuid, text, text, text) from public, anon;
grant execute on function public.set_billing_details(uuid, text, text, text) to authenticated;

-- One tax invoice, for the page that prints it. The club's owners and
-- Treasurer, and Joey.
create or replace function public.billing_invoice(p_invoice uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  i public.org_billing_invoices;
begin
  select * into i from public.org_billing_invoices where id = p_invoice;
  if i.id is null or auth.uid() is null
     or not (app_private.may_run_billing(i.academy_id) or app_private.is_billing_admin()) then
    return null;
  end if;
  return to_jsonb(i) - 'stripe_invoice_id'
         || jsonb_build_object('club', (select a.name from public.academies a where a.id = i.academy_id));
end;
$fn$;
revoke execute on function public.billing_invoice(uuid) from public, anon;
grant execute on function public.billing_invoice(uuid) to authenticated;

-- ============================================================ the server's

-- What Stripe says a club's subscription IS now, written by the server
-- (app/api/billing/*) with the service role and by nothing else. The routes
-- read the subscription back from Stripe before calling, so this is told the
-- state, never an event. p is lib/billing/rules.ts's BillingRecord.
-- Returns: started, renewed, ending, resumed, past_due, recovered,
-- cancelled, changed, same, stale or no_org.
create or replace function public.billing_record(p_academy uuid, p jsonb)
returns text
language plpgsql volatile security definer set search_path = public as $fn$
declare
  b public.org_billing;
  v_status text := p ->> 'status';
  v_sub text := p ->> 'subscription';
  v_end timestamptz := (p ->> 'period_end')::timestamptz;
  v_cancel boolean := coalesce((p ->> 'cancel_at_period_end')::boolean, false);
  v_unpaid timestamptz := (p ->> 'unpaid_since')::timestamptz;
  v_actor uuid;
  v_action text;
begin
  if not app_private.is_service_role() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if v_status is null or v_status not in ('active', 'past_due', 'cancelled') or v_sub is null then
    raise exception 'a subscription is active, past_due or cancelled' using errcode = '22023';
  end if;
  if not exists (select 1 from public.academies where id = p_academy) then
    return 'no_org';
  end if;
  select * into b from public.org_billing where academy_id = p_academy;
  -- News of a subscription this club no longer runs on never ends, or takes over from, the one it has.
  if b.academy_id is not null and b.stripe_subscription_id is not null and b.stripe_subscription_id <> v_sub
     and (v_status <> 'active' or b.status = 'active') then
    return 'stale';
  end if;
  v_action := case
    when v_status = 'cancelled' then case when b.status = 'cancelled' then 'same' else 'cancelled' end
    when v_status = 'past_due' then case when b.status = 'past_due' then 'same' else 'past_due' end
    when b.academy_id is null or b.status in ('none', 'cancelled') or b.stripe_subscription_id is distinct from v_sub then 'started'
    when b.status = 'past_due' then 'recovered'
    when v_cancel and not b.cancel_at_period_end then 'ending'
    when not v_cancel and b.cancel_at_period_end then 'resumed'
    when v_end is distinct from b.current_period_end then 'renewed'
    when (p ->> 'teams')::int is distinct from b.teams_billed
      or (p ->> 'coach_pro_teams')::int is distinct from b.coach_pro_teams
      or (p -> 'payment_method') is distinct from b.payment_method
      or (p ->> 'interval') is distinct from b.billing_interval then 'changed'
    else 'same' end;
  v_actor := case when (p ->> 'profile_id') is not null and exists (select 1 from public.profiles pr where pr.id = (p ->> 'profile_id')::uuid)
                  then (p ->> 'profile_id')::uuid end;

  insert into public.org_billing (academy_id, status, billing_interval, stripe_customer_id, stripe_subscription_id, current_period_end,
    cancel_at_period_end, teams_billed, coach_pro_teams, price_cents, coach_pro_price_cents, currency, payment_method, unpaid_since, started_by, updated_at)
  values (p_academy, v_status, p ->> 'interval', p ->> 'customer', v_sub, v_end, v_cancel, (p ->> 'teams')::int,
    coalesce((p ->> 'coach_pro_teams')::int, 0), (p ->> 'price_cents')::int, (p ->> 'coach_pro_price_cents')::int, p ->> 'currency',
    p -> 'payment_method', case when v_status = 'cancelled' then coalesce(v_unpaid, null) else v_unpaid end, v_actor, now())
  on conflict (academy_id) do update
    set status = excluded.status,
        billing_interval = coalesce(excluded.billing_interval, public.org_billing.billing_interval),
        stripe_customer_id = coalesce(excluded.stripe_customer_id, public.org_billing.stripe_customer_id),
        stripe_subscription_id = excluded.stripe_subscription_id,
        current_period_end = coalesce(excluded.current_period_end, public.org_billing.current_period_end),
        cancel_at_period_end = excluded.cancel_at_period_end,
        teams_billed = coalesce(excluded.teams_billed, public.org_billing.teams_billed),
        coach_pro_teams = excluded.coach_pro_teams,
        price_cents = coalesce(excluded.price_cents, public.org_billing.price_cents),
        coach_pro_price_cents = coalesce(excluded.coach_pro_price_cents, public.org_billing.coach_pro_price_cents),
        currency = coalesce(excluded.currency, public.org_billing.currency),
        payment_method = coalesce(excluded.payment_method, public.org_billing.payment_method),
        unpaid_since = excluded.unpaid_since,
        started_by = coalesce(public.org_billing.started_by, excluded.started_by),
        updated_at = now();

  if v_action <> 'same' then
    insert into public.org_billing_history (academy_id, actor_id, action, detail)
    values (p_academy, v_actor, v_action, jsonb_build_object('subscription', v_sub, 'until', v_end, 'teams', p -> 'teams',
            'coach_pro_teams', p -> 'coach_pro_teams', 'price_cents', p -> 'price_cents', 'interval', p -> 'interval'));
    if v_action not in ('renewed', 'changed') then
      insert into public.activity_log (academy_id, actor_id, action, subject_kind, subject_id, subject_name, detail)
      values (p_academy, v_actor, 'billing.' || v_action, 'billing', null, 'Squadroom subscription', jsonb_build_object('until', v_end));
    end if;
  end if;
  return v_action;
end;
$fn$;
revoke execute on function public.billing_record(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.billing_record(uuid, jsonb) to service_role;

-- One invoice as Stripe has it now (lib/billing/rules.ts's InvoiceRecord).
-- The seller's identity is kept from the first time the invoice is seen.
create or replace function public.billing_invoice_record(p_academy uuid, p jsonb)
returns uuid
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_id uuid;
  v_buyer jsonb;
  v_seller jsonb;
begin
  if not app_private.is_service_role() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.academies where id = p_academy) or (p ->> 'stripe_invoice_id') is null then
    return null;
  end if;
  select jsonb_build_object('name', coalesce(b.billing_name, a.name), 'abn', b.billing_abn, 'email', b.billing_email)
    into v_buyer
    from public.academies a left join public.org_billing b on b.academy_id = a.id where a.id = p_academy;
  v_seller := jsonb_build_object(
    'legal_name', app_private.platform_setting('billing_legal_name') #>> '{}',
    'abn', nullif(app_private.platform_setting('billing_abn') #>> '{}', ''),
    'placeholder', coalesce(app_private.platform_setting('billing_identity_placeholder') = 'true'::jsonb, false));
  insert into public.org_billing_invoices (academy_id, stripe_invoice_id, number, status, currency, total_cents, gst_cents,
    amount_paid_cents, lines, issued_at, due_at, paid_at, attempted, seller, buyer)
  values (p_academy, p ->> 'stripe_invoice_id', p ->> 'number', p ->> 'status', coalesce(p ->> 'currency', 'aud'),
    (p ->> 'total_cents')::int, (p ->> 'gst_cents')::int, coalesce((p ->> 'amount_paid_cents')::int, 0), coalesce(p -> 'lines', '[]'::jsonb),
    (p ->> 'issued_at')::timestamptz, (p ->> 'due_at')::timestamptz, (p ->> 'paid_at')::timestamptz,
    coalesce((p ->> 'attempted')::boolean, false), v_seller, v_buyer)
  on conflict (stripe_invoice_id) do update
    set number = coalesce(excluded.number, public.org_billing_invoices.number), status = excluded.status,
        total_cents = excluded.total_cents, gst_cents = excluded.gst_cents, amount_paid_cents = excluded.amount_paid_cents,
        lines = excluded.lines, issued_at = coalesce(excluded.issued_at, public.org_billing_invoices.issued_at),
        due_at = coalesce(excluded.due_at, public.org_billing_invoices.due_at),
        paid_at = coalesce(excluded.paid_at, public.org_billing_invoices.paid_at),
        attempted = excluded.attempted, updated_at = now()
  returning id into v_id;
  return v_id;
end;
$fn$;
revoke execute on function public.billing_invoice_record(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.billing_invoice_record(uuid, jsonb) to service_role;

-- ============================================================== reminders

-- A new kind of notification, added WITHOUT rewriting the list: whatever
-- kinds are allowed when this runs stay allowed (other builders add theirs in
-- their own migrations, in any order). Reads the constraint as Postgres
-- prints it, in either shape it can take, and refuses to guess if it cannot.
-- A later migration that needs a kind calls this instead of re-typing the list.
create or replace function app_private.allow_notification_kind(p_kind text)
returns void
language plpgsql volatile set search_path = public as $fn$
declare
  v_def text;
  v_kinds text[];
  v_lit text;
begin
  if p_kind !~ '^[a-z][a-z0-9_]{1,40}$' then
    raise exception 'not a kind' using errcode = '22023';
  end if;
  select pg_get_constraintdef(c.oid) into v_def from pg_constraint c
   where c.conrelid = 'public.notification_queue'::regclass and c.conname = 'notification_queue_kind_check';
  if v_def is null then
    return;
  end if;
  select array_agg(distinct m[1]) into v_kinds from regexp_matches(v_def, '''([a-z0-9_]+)''::text', 'g') m;
  if v_kinds is null then
    v_lit := substring(v_def from '''(\{[^}]*\})''');
    if v_lit is not null then
      v_kinds := v_lit::text[];
    end if;
  end if;
  if v_kinds is null or array_length(v_kinds, 1) < 5 then
    raise exception 'could not read the kinds a notification may be: %', left(v_def, 120);
  end if;
  if p_kind = any (v_kinds) then
    return;
  end if;
  v_kinds := v_kinds || p_kind;
  alter table public.notification_queue drop constraint notification_queue_kind_check;
  execute 'alter table public.notification_queue add constraint notification_queue_kind_check check (kind = any (array['
          || (select string_agg(quote_literal(k), ', ' order by k) from unnest(v_kinds) k) || ']::text[]))';
end;
$fn$;
revoke execute on function app_private.allow_notification_kind(text) from public, anon, authenticated;

select app_private.allow_notification_kind('billing');

-- Daily. For every billed club that owes: the reminder for where it stands
-- (day 1, 7, 14), the seven days' notice (from day 23), the word that set-up
-- is read-only (from day 30, once the notice is seven days old). Each once
-- an episode. Told: the club's owners and its Treasurer, in the app and by
-- push; the server's sweep adds the email. A family is told nothing, ever.
create or replace function public.queue_billing_reminders()
returns integer
language plpgsql volatile security definer set search_path = public as $fn$
declare
  r record;
  v_since timestamptz;
  v_days integer;
  v_step text;
  v_episode date;
  v_title text;
  v_body text;
  v_told integer;
  v_sent integer := 0;
  v_none boolean;
begin
  for r in select a.id, a.name from public.academies a where app_private.billing_applies(a.id) loop
    v_since := app_private.billing_unpaid_since(r.id);
    continue when v_since is null;
    v_days := floor(extract(epoch from now() - v_since) / 86400)::int;
    v_episode := (v_since at time zone 'utc')::date;
    v_step := case when app_private.billing_read_only(r.id) then 'read_only'
                   when v_days >= 23 then 'notice'
                   when v_days >= 14 then 'd14'
                   when v_days >= 7 then 'd7'
                   when v_days >= 1 then 'd1' end;
    continue when v_step is null;
    continue when exists (select 1 from public.org_billing_reminders x where x.academy_id = r.id and x.episode = v_episode and x.step = v_step);
    select coalesce(b.status, 'none') = 'none' into v_none from (select 1) one left join public.org_billing b on b.academy_id = r.id;
    v_title := case v_step
      when 'notice' then 'Club set-up becomes read-only in 7 days'
      when 'read_only' then 'Club set-up is now read-only'
      else case when v_none then 'Your free start has ended' else 'Your Squadroom bill is overdue' end end;
    v_body := case v_step
      when 'notice' then r.name || '''s Squadroom bill is ' || v_days || ' days overdue. In 7 days club set-up becomes read-only until it is paid. Families are not affected.'
      when 'read_only' then r.name || '''s Squadroom bill is ' || v_days || ' days overdue, so club set-up is read-only until it is paid. Families are not affected: chat, fixtures and payments to the club all still work.'
      else case when v_none then r.name || '''s free start ended ' || v_days || case when v_days = 1 then ' day' else ' days' end || ' ago. Choose how to pay in More → Billing.'
                else r.name || '''s Squadroom bill is ' || v_days || case when v_days = 1 then ' day' else ' days' end || ' overdue. Pay it in More → Billing.' end end;
    with people as (
      select m.profile_id from public.academy_members m
       where m.academy_id = r.id and m.status = 'active' and 'owner' = any (m.roles)
      union
      select c.profile_id from public.club_roles c where c.academy_id = r.id and c.role = 'treasurer'
    ), queued as (
      insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, dedupe_key)
      select r.id, p.profile_id, 'billing', v_title, v_body, '/more/billing',
             jsonb_build_object('step', v_step, 'episode', v_episode, 'days', v_days),
             'billing:' || r.id || ':' || v_episode || ':' || v_step || ':' || p.profile_id
        from people p
      on conflict (dedupe_key) do nothing
      returning 1
    )
    select count(*)::int into v_told from queued;
    insert into public.org_billing_reminders (academy_id, episode, step, told) values (r.id, v_episode, v_step, v_told)
    on conflict (academy_id, episode, step) do nothing;
    v_sent := v_sent + 1;
  end loop;
  return v_sent;
end;
$fn$;
revoke execute on function public.queue_billing_reminders() from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.queue_billing_reminders() to service_role;
  end if;
end $$;
select cron.unschedule('queue-billing-reminders')
 where exists (select 1 from cron.job where jobname = 'queue-billing-reminders');
select cron.schedule(
  'queue-billing-reminders',
  '40 22 * * *',  -- 22:40 UTC is 09:40 in Sydney: office hours, never a Saturday dawn
  $cron$select public.queue_billing_reminders()$cron$
);

-- ============================================================ Joey's page

-- Analysis Pro bought by parents, and what the stores keep: nothing yet.
-- 0523 (a child's entitlement) replaces this stand-in with the real sums.
create or replace function app_private.analysis_pro_split()
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object('parents', null, 'store_fees', null);
$fn$;
revoke execute on function app_private.analysis_pro_split() from public, anon, authenticated;

-- Every organisation and where its billing stands, with the totals. Joey
-- only: null for anyone else, a platform admin included.
-- Money is integer cents, GST included. MRR is what the subscriptions that
-- are active today bill in a month (a yearly one counted as a twelfth).
create or replace function public.platform_billing()
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_orgs jsonb;
  v_cp_alone jsonb;
begin
  if auth.uid() is null or not app_private.is_billing_admin() then
    return null;
  end if;
  select coalesce(jsonb_agg(o order by (o ->> 'sort')::int, o ->> 'name'), '[]'::jsonb) into v_orgs from (
    select jsonb_build_object(
      'id', a.id, 'name', a.name, 'slug', a.slug, 'type', a.type, 'created_at', a.created_at,
      'free', app_private.billing_free(a.id), 'free_flag', b.free, 'free_reason', b.free_reason,
      'pilot', coalesce(app_private.platform_setting('billing_pilot') ? a.id::text, false),
      'custom_team_price_cents', b.custom_team_price_cents, 'custom_note', b.custom_note,
      'teams', (select count(*)::int from public.teams t where t.academy_id = a.id and t.status = 'active'),
      'team_price_cents', app_private.billing_team_price(a.id, 'month'),
      'status', coalesce(b.status, 'none'), 'interval', b.billing_interval, 'period_end', b.current_period_end,
      'cancel_at_period_end', coalesce(b.cancel_at_period_end, false),
      'payment_method', b.payment_method ->> 'type',
      'standing', app_private.billing_standing(a.id),
      'trial_ends_at', app_private.billing_trial_end(a.id),
      'mrr_cents', case when b.status = 'active' then
          round((coalesce(b.teams_billed, 0) * coalesce(b.price_cents, 0) + coalesce(b.coach_pro_teams, 0) * coalesce(b.coach_pro_price_cents, 0))
                / case when b.billing_interval = 'year' then 12.0 else 1.0 end)::int else 0 end,
      'coach_pro_mrr_cents', case when b.status = 'active' then
          round(coalesce(b.coach_pro_teams, 0) * coalesce(b.coach_pro_price_cents, 0) / case when b.billing_interval = 'year' then 12.0 else 1.0 end)::int else 0 end,
      'paid_cents', coalesce((select sum(i.amount_paid_cents)::bigint from public.org_billing_invoices i where i.academy_id = a.id and i.status = 'paid'), 0),
      'owed_cents', coalesce((select sum(i.total_cents - i.amount_paid_cents)::bigint from public.org_billing_invoices i where i.academy_id = a.id and i.status = 'open'), 0),
      'sort', case when coalesce(b.free, a.type not in ('academy', 'club')) then 2 else 1 end) as o
      from public.academies a left join public.org_billing b on b.academy_id = a.id) q;
  -- Coach Pro bought team by team, outside a club's bill (0450).
  select jsonb_build_object(
    'teams', count(*)::int,
    'mrr_cents', coalesce(sum(round(coalesce(c.price_cents, 0) / case when c.billing_interval = 'year' then 12.0 else 1.0 end)), 0)::int)
    into v_cp_alone
    from public.team_coach_pro c where c.source = 'stripe' and c.status = 'active';
  return jsonb_build_object(
    'live', app_private.billing_live(),
    'settings', (select coalesce(jsonb_object_agg(s.key, s.value), '{}'::jsonb) from public.platform_settings s
                  where s.key like 'billing_%' or s.key like 'coach_pro_%' or s.key like 'analysis_pro_%' or s.key like 'store_fee_%'),
    'organisations', v_orgs,
    'totals', jsonb_build_object(
      'mrr_cents', coalesce((select sum((o ->> 'mrr_cents')::int) from jsonb_array_elements(v_orgs) o), 0) + (v_cp_alone ->> 'mrr_cents')::int,
      'paid_cents', coalesce((select sum(i.amount_paid_cents)::bigint from public.org_billing_invoices i where i.status = 'paid'), 0),
      'paid_30d_cents', coalesce((select sum(i.amount_paid_cents)::bigint from public.org_billing_invoices i where i.status = 'paid' and i.paid_at > now() - interval '30 days'), 0),
      'owed_cents', coalesce((select sum(i.total_cents - i.amount_paid_cents)::bigint from public.org_billing_invoices i where i.status = 'open'), 0),
      'paying', (select count(*)::int from jsonb_array_elements(v_orgs) o where o ->> 'status' = 'active' and not (o ->> 'free')::boolean),
      'trials', (select count(*)::int from jsonb_array_elements(v_orgs) o where o -> 'standing' ->> 'phase' = 'trial'),
      'trials_ending_14d', (select count(*)::int from jsonb_array_elements(v_orgs) o
                             where o -> 'standing' ->> 'phase' = 'trial' and (o ->> 'trial_ends_at')::timestamptz < now() + interval '14 days'),
      'overdue', (select count(*)::int from jsonb_array_elements(v_orgs) o where o -> 'standing' ->> 'phase' in ('unpaid', 'notice', 'read_only')),
      'read_only', (select count(*)::int from jsonb_array_elements(v_orgs) o where o -> 'standing' ->> 'phase' = 'read_only')),
    -- Analysis Pro, by who paid: clubs (Coach Pro, per team), parents (per child), and what the stores keep.
    'analysis_pro', jsonb_build_object(
      'clubs', jsonb_build_object(
        'on_bill_mrr_cents', coalesce((select sum((o ->> 'coach_pro_mrr_cents')::int) from jsonb_array_elements(v_orgs) o), 0),
        'alone', v_cp_alone,
        'comped_teams', (select count(*)::int from public.team_coach_pro c where c.status = 'comped')),
      'parents', app_private.analysis_pro_split() -> 'parents',
      'store_fees', app_private.analysis_pro_split() -> 'store_fees'));
end;
$fn$;
revoke execute on function public.platform_billing() from public, anon;
grant execute on function public.platform_billing() to authenticated;
