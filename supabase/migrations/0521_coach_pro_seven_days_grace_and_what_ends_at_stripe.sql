-- 0521: Coach Pro's two billing decisions, and Coach Pro on a club's bill
-- (Joey's master brief, 22 Dec 2026: "Coach Pro billing decisions: 7-day
-- grace on a failed card, then off; a deleted team's subscription is
-- cancelled at Stripe." and "Coach Pro per team" as a plan line).
--
-- This re-creates two of 0450's functions, which are Coach Pro's BILLING
-- (Agent 3 owns billing; the features are Agent 2's and are not touched):
--   app_private.coach_pro_on(team)   past_due now has seven days' grace
--   public.coach_pro_record(...)     keeps the day the card first failed
-- Same signatures, same grants. Nothing else of 0450 changes.

-- ------------------------------------------------- seven days on a failed card

alter table public.team_coach_pro add column if not exists past_due_since timestamptz;

-- 'bill': Coach Pro for this team is a line on the club's own Squadroom
-- bill (0520), not a subscription of its own.
alter table public.team_coach_pro drop constraint if exists team_coach_pro_source_check;
alter table public.team_coach_pro add constraint team_coach_pro_source_check check (source in ('stripe', 'comp', 'bill'));

-- THE GATE (0450), with the grace. On: comped and not run out; paid, with
-- three days past the period's end for a late webhook; or a card that
-- failed less than seven days ago. After seven days it is off until paid.
create or replace function app_private.coach_pro_on(p_team uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select exists (
    select 1 from public.team_coach_pro c
     where c.team_id = p_team
       and ((c.status = 'comped' and (c.current_period_end is null or c.current_period_end > now()))
         or (c.status = 'active' and (c.current_period_end is null or c.current_period_end + interval '3 days' > now()))
         or (c.status = 'past_due' and c.past_due_since is not null and c.past_due_since + interval '7 days' > now())));
$fn$;
revoke execute on function app_private.coach_pro_on(uuid) from public, anon;
grant execute on function app_private.coach_pro_on(uuid) to authenticated;

-- 0450's writer, unchanged but for one column: the day the card first
-- failed is kept while it stays failed (so the seven days are not restarted
-- by every retry Stripe makes) and cleared when it is paid or ends.
create or replace function public.coach_pro_record(
  p_team uuid, p_status text, p_profile uuid, p_customer text, p_subscription text, p_session text,
  p_period_end timestamptz, p_cancel_at_period_end boolean,
  p_price_cents integer default null, p_currency text default null, p_interval text default null
) returns text
language plpgsql volatile security definer set search_path = public as $fn$
declare
  t public.teams;
  c public.team_coach_pro;
  v_action text;
  v_actor uuid;
begin
  if not app_private.is_service_role() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_status not in ('active', 'past_due', 'cancelled') or p_subscription is null then
    raise exception 'a subscription is active, past_due or cancelled' using errcode = '22023';
  end if;
  select * into t from public.teams where id = p_team;
  if t.id is null then
    return 'no_team';
  end if;
  select * into c from public.team_coach_pro where team_id = p_team;
  -- News of a subscription this team no longer runs on never ends, or takes
  -- over from, the one it has now (a second checkout, a comp given since, the club's bill).
  if c.team_id is not null and c.stripe_subscription_id is distinct from p_subscription
     and (p_status <> 'active' or (c.source in ('stripe', 'bill') and c.status = 'active')) then
    return 'stale';
  end if;
  v_action := case
    when p_status = 'cancelled' then case when c.status = 'cancelled' then 'same' else 'cancelled' end
    when p_status = 'past_due' then case when c.status = 'past_due' then 'same' else 'past_due' end
    when c.team_id is null or c.status <> 'active' or c.stripe_subscription_id is distinct from p_subscription then 'added'
    when coalesce(p_cancel_at_period_end, false) and not c.cancel_at_period_end then 'ending'
    when not coalesce(p_cancel_at_period_end, false) and c.cancel_at_period_end then 'resumed'
    when p_period_end is distinct from c.current_period_end then 'renewed'
    else 'same' end;
  v_actor := case when p_profile is not null and exists (select 1 from public.profiles p where p.id = p_profile) then p_profile else null end;

  insert into public.team_coach_pro (team_id, academy_id, status, source, added_by, stripe_customer_id, stripe_subscription_id,
    stripe_session_id, current_period_end, cancel_at_period_end, price_cents, currency, billing_interval, comp_reason, past_due_since, updated_at)
  values (t.id, t.academy_id, p_status, 'stripe', v_actor, p_customer, p_subscription, p_session, p_period_end,
    coalesce(p_cancel_at_period_end, false), p_price_cents, p_currency, p_interval, null,
    case when p_status = 'past_due' then now() end, now())
  on conflict (team_id) do update
    set status = excluded.status, source = 'stripe',
        added_by = coalesce(excluded.added_by, public.team_coach_pro.added_by),
        stripe_customer_id = coalesce(excluded.stripe_customer_id, public.team_coach_pro.stripe_customer_id),
        stripe_subscription_id = excluded.stripe_subscription_id,
        stripe_session_id = coalesce(excluded.stripe_session_id, public.team_coach_pro.stripe_session_id),
        current_period_end = coalesce(excluded.current_period_end, public.team_coach_pro.current_period_end),
        cancel_at_period_end = excluded.cancel_at_period_end,
        price_cents = coalesce(excluded.price_cents, public.team_coach_pro.price_cents),
        currency = coalesce(excluded.currency, public.team_coach_pro.currency),
        billing_interval = coalesce(excluded.billing_interval, public.team_coach_pro.billing_interval),
        past_due_since = case when excluded.status = 'past_due'
                              then case when public.team_coach_pro.status = 'past_due' then coalesce(public.team_coach_pro.past_due_since, now()) else now() end end,
        comp_reason = null, updated_at = now();

  if v_action <> 'same' then
    insert into public.team_coach_pro_history (academy_id, team_id, actor_id, action, status, until, detail)
    values (t.academy_id, t.id, v_actor, v_action, p_status, p_period_end,
            jsonb_build_object('subscription', p_subscription, 'price_cents', p_price_cents));
    if v_action <> 'renewed' then
      insert into public.activity_log (academy_id, actor_id, action, subject_kind, subject_id, subject_name, detail)
      values (t.academy_id, v_actor, 'coach_pro.' || v_action, 'team', t.id, left(t.name, 120),
              jsonb_build_object('until', p_period_end, 'price_cents', p_price_cents));
    end if;
  end if;
  return v_action;
end;
$fn$;
revoke execute on function public.coach_pro_record(uuid, text, uuid, text, text, text, timestamptz, boolean, integer, text, text) from public, anon, authenticated;
grant execute on function public.coach_pro_record(uuid, text, uuid, text, text, text, timestamptz, boolean, integer, text, text) to service_role;

-- --------------------------------------------------- Coach Pro on a club's bill

-- A team's Coach Pro as a line on its club's Squadroom bill: put on, or
-- taken off. The server (app/api/billing/coach-pro, the service role) after
-- it asked who is asking (may_run_billing); the club must be paying. A team
-- with its own subscription or a comp is left alone — that is ended first.
-- The bill's quantity at Stripe is brought into line by the caller.
create or replace function public.coach_pro_bill(p_team uuid, p_on boolean, p_profile uuid default null)
returns text
language plpgsql volatile security definer set search_path = public as $fn$
declare
  t public.teams;
  c public.team_coach_pro;
  b public.org_billing;
begin
  if not app_private.is_service_role() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into t from public.teams where id = p_team;
  if t.id is null or t.status <> 'active' then
    return 'no_team';
  end if;
  select * into b from public.org_billing where academy_id = t.academy_id;
  select * into c from public.team_coach_pro where team_id = p_team;
  if coalesce(p_on, true) then
    if b.academy_id is null or b.status <> 'active' or b.stripe_subscription_id is null then
      return 'no_bill';
    end if;
    if c.team_id is not null and (
         (c.source = 'stripe' and c.status in ('active', 'past_due'))
      or (c.status = 'comped' and (c.current_period_end is null or c.current_period_end > now()))
      or (c.source = 'bill' and c.status = 'active')) then
      return 'already';
    end if;
    insert into public.team_coach_pro (team_id, academy_id, status, source, added_by, current_period_end, cancel_at_period_end, updated_at)
    values (t.id, t.academy_id, 'active', 'bill', p_profile, b.current_period_end, false, now())
    on conflict (team_id) do update
      set status = 'active', source = 'bill', added_by = excluded.added_by, current_period_end = excluded.current_period_end,
          cancel_at_period_end = false, stripe_subscription_id = null, stripe_session_id = null, stripe_customer_id = null,
          comp_reason = null, past_due_since = null, updated_at = now();
    insert into public.team_coach_pro_history (academy_id, team_id, actor_id, action, status, until, detail)
    values (t.academy_id, t.id, p_profile, 'added', 'active', b.current_period_end, jsonb_build_object('on_bill', true));
    insert into public.activity_log (academy_id, actor_id, action, subject_kind, subject_id, subject_name, detail)
    values (t.academy_id, p_profile, 'coach_pro.added', 'team', t.id, left(t.name, 120), jsonb_build_object('on_bill', true));
    return 'added';
  end if;
  if c.team_id is null or c.source <> 'bill' or c.status = 'cancelled' then
    return 'not_on_bill';
  end if;
  update public.team_coach_pro set status = 'cancelled', past_due_since = null, updated_at = now() where team_id = p_team;
  insert into public.team_coach_pro_history (academy_id, team_id, actor_id, action, status, until, detail)
  values (t.academy_id, t.id, p_profile, 'cancelled', 'cancelled', now(), jsonb_build_object('on_bill', true));
  insert into public.activity_log (academy_id, actor_id, action, subject_kind, subject_id, subject_name, detail)
  values (t.academy_id, p_profile, 'coach_pro.cancelled', 'team', t.id, left(t.name, 120), jsonb_build_object('on_bill', true));
  return 'cancelled';
end;
$fn$;
revoke execute on function public.coach_pro_bill(uuid, boolean, uuid) from public, anon, authenticated;
grant execute on function public.coach_pro_bill(uuid, boolean, uuid) to service_role;

-- The teams on a club's bill follow the bill: paid while it is paid, seven
-- days' grace from the day its card failed, off when it ends.
create or replace function app_private.coach_pro_follow_bill()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if new.status is not distinct from old.status and new.current_period_end is not distinct from old.current_period_end then
    return new;
  end if;
  update public.team_coach_pro c
     set status = case new.status when 'active' then 'active' when 'past_due' then 'past_due' else 'cancelled' end,
         past_due_since = case when new.status = 'past_due' then coalesce(c.past_due_since, new.unpaid_since, now()) end,
         current_period_end = coalesce(new.current_period_end, c.current_period_end),
         updated_at = now()
   where c.academy_id = new.academy_id and c.source = 'bill' and c.status in ('active', 'past_due');
  return new;
end;
$fn$;
revoke execute on function app_private.coach_pro_follow_bill() from public, anon, authenticated;
drop trigger if exists org_billing_coach_pro_follows on public.org_billing;
create trigger org_billing_coach_pro_follows after update on public.org_billing
  for each row execute function app_private.coach_pro_follow_bill();

-- ------------------------------------- what ends at Stripe when it ends here

-- A team that ends or is deleted stops being charged: its own Coach Pro
-- subscription is queued to be cancelled at Stripe (lib/billing/jobs.ts does
-- it — the database cannot call Stripe), and a club's bill is queued to be
-- counted again. The queue row outlives the team.
create or replace function app_private.coach_pro_team_gone()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  c public.team_coach_pro;
begin
  if tg_table_name = 'teams' then
    -- A squad ended (season rollover, or by hand): its Coach Pro ends with it.
    if new.status = 'ended' and old.status is distinct from 'ended' then
      select * into c from public.team_coach_pro where team_id = new.id;
      if c.team_id is not null and c.status in ('active', 'past_due') and c.source in ('stripe', 'bill') then
        if c.source = 'stripe' and c.stripe_subscription_id is not null then
          insert into public.billing_jobs (kind, payload, dedupe_key)
          values ('cancel_coach_pro', jsonb_build_object('subscription', c.stripe_subscription_id, 'team_id', new.id,
                  'team_name', new.name, 'academy_id', new.academy_id, 'reason', 'team_ended'),
                  'cancel_coach_pro:' || c.stripe_subscription_id)
          on conflict (dedupe_key) do nothing;
        end if;
        update public.team_coach_pro set status = 'cancelled', past_due_since = null, updated_at = now() where team_id = new.id;
        insert into public.team_coach_pro_history (academy_id, team_id, actor_id, action, status, until, detail)
        values (new.academy_id, new.id, auth.uid(), 'cancelled', 'cancelled', now(), jsonb_build_object('reason', 'team_ended', 'source', c.source));
      end if;
    end if;
    return new;
  end if;
  -- team_coach_pro, a row going (its team deleted, or its club).
  if old.source = 'stripe' and old.stripe_subscription_id is not null and old.status in ('active', 'past_due') then
    insert into public.billing_jobs (kind, payload, dedupe_key)
    values ('cancel_coach_pro', jsonb_build_object('subscription', old.stripe_subscription_id, 'team_id', old.team_id,
            'academy_id', old.academy_id, 'reason', 'team_deleted'),
            'cancel_coach_pro:' || old.stripe_subscription_id)
    on conflict (dedupe_key) do nothing;
  end if;
  return old;
end;
$fn$;
revoke execute on function app_private.coach_pro_team_gone() from public, anon, authenticated;
drop trigger if exists teams_coach_pro_ends on public.teams;
create trigger teams_coach_pro_ends after update of status on public.teams
  for each row execute function app_private.coach_pro_team_gone();
drop trigger if exists team_coach_pro_gone on public.team_coach_pro;
create trigger team_coach_pro_gone before delete on public.team_coach_pro
  for each row execute function app_private.coach_pro_team_gone();

-- A paying club's bill counts its active teams: when one is added, ended or
-- deleted, or a team's Coach Pro on the bill changes, the bill is queued to
-- be counted again at Stripe (pro rata on the next invoice).
create or replace function app_private.club_bill_recount()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  v_academy uuid := coalesce(new.academy_id, old.academy_id);
begin
  if tg_table_name = 'team_coach_pro' then
    if coalesce(new.source, old.source) <> 'bill' then
      return coalesce(new, old);
    end if;
  end if;
  if exists (select 1 from public.org_billing b where b.academy_id = v_academy and b.status in ('active', 'past_due') and b.stripe_subscription_id is not null) then
    insert into public.billing_jobs (kind, payload) values ('sync_club_bill', jsonb_build_object('academy_id', v_academy));
  end if;
  return coalesce(new, old);
end;
$fn$;
revoke execute on function app_private.club_bill_recount() from public, anon, authenticated;
drop trigger if exists teams_club_bill_recount on public.teams;
create trigger teams_club_bill_recount after insert or delete or update of status on public.teams
  for each row execute function app_private.club_bill_recount();
drop trigger if exists team_coach_pro_bill_recount on public.team_coach_pro;
create trigger team_coach_pro_bill_recount after insert or delete or update of status, source on public.team_coach_pro
  for each row execute function app_private.club_bill_recount();

-- A club that is deleted stops being charged: its own subscription is
-- queued to be cancelled at Stripe.
create or replace function app_private.club_bill_gone()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if old.stripe_subscription_id is not null and old.status in ('active', 'past_due') then
    insert into public.billing_jobs (kind, payload, dedupe_key)
    values ('cancel_club_bill', jsonb_build_object('subscription', old.stripe_subscription_id, 'academy_id', old.academy_id, 'reason', 'organisation_deleted'),
            'cancel_club_bill:' || old.stripe_subscription_id)
    on conflict (dedupe_key) do nothing;
  end if;
  return old;
end;
$fn$;
revoke execute on function app_private.club_bill_gone() from public, anon, authenticated;
drop trigger if exists org_billing_gone on public.org_billing;
create trigger org_billing_gone before delete on public.org_billing
  for each row execute function app_private.club_bill_gone();
