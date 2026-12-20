-- 0450: Coach Pro, a paid add-on per team (Joey, 20 Dec 2026; docs/HIRO_BUILD.md).
--
-- "Coaching and development features form Coach Pro, a paid add-on per team
-- (Stripe subscription in test mode, price as a setting, placeholder for
-- now). Locked features show one line and an Add Coach Pro button, never a
-- wall."
--
-- What is here: the price as a platform setting, a team's Coach Pro and its
-- history, the gate other migrations ask (app_private.coach_pro_on), what a
-- club's staff read (coach_pro, coach_pro_state), who may buy
-- (may_add_coach_pro), and the two writers: comp_coach_pro (a platform
-- admin, or the service role for a suite) and coach_pro_record (the service
-- role only, after Stripe said so).
--
-- What is NOT here, on purpose: any link to payment_requests, payments,
-- academy_billing or a club's connected account. Coach Pro is bought by a
-- club or a coach from Squadroom, on Squadroom's own Stripe account; a
-- family's invoice is the club's and nothing in this file can reach it
-- (CLAUDE.md, Pricing).

-- ============================================================ the price

-- Squadroom's own settings: one row a key. Not a club's, so no academy_id —
-- like contact_messages (0336), it belongs to the platform. Everyone signed
-- in may read it (a price is public); only a platform admin writes, through
-- set_platform_setting, which knows the keys.
create table if not exists public.platform_settings (
  key        text primary key check (key ~ '^[a-z][a-z0-9_]{1,60}$'),
  value      jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
alter table public.platform_settings enable row level security;
revoke all on public.platform_settings from anon, authenticated;
grant select on public.platform_settings to authenticated;
drop policy if exists platform_settings_select on public.platform_settings;
create policy platform_settings_select on public.platform_settings for select to authenticated using (true);
-- No insert, update or delete policy: only set_platform_setting writes.

-- A PLACEHOLDER. Joey prices Coach Pro; until he does, /platform says so.
insert into public.platform_settings (key, value) values
  ('coach_pro_price_cents', '1000'::jsonb),
  ('coach_pro_currency', '"aud"'::jsonb),
  ('coach_pro_interval', '"month"'::jsonb),
  ('coach_pro_price_placeholder', 'true'::jsonb)
on conflict (key) do nothing;

create or replace function public.set_platform_setting(p_key text, p_value jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
begin
  if auth.uid() is null or not app_private.is_platform_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_key = 'coach_pro_price_cents' then
    if jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}') !~ '^[0-9]+$'
       or (p_value #>> '{}')::int not between 100 and 100000 then
      raise exception 'a price is whole cents, from $1 to $1,000' using errcode = '22023';
    end if;
  elsif p_key = 'coach_pro_interval' then
    if p_value not in ('"month"'::jsonb, '"year"'::jsonb) then
      raise exception 'month or year' using errcode = '22023';
    end if;
  elsif p_key = 'coach_pro_currency' then
    if p_value <> '"aud"'::jsonb then
      raise exception 'Coach Pro is priced in Australian dollars' using errcode = '22023';
    end if;
  elsif p_key = 'coach_pro_price_placeholder' then
    if jsonb_typeof(p_value) <> 'boolean' then
      raise exception 'true or false' using errcode = '22023';
    end if;
  else
    raise exception 'no such setting' using errcode = '22023';
  end if;
  insert into public.platform_settings (key, value, updated_at, updated_by)
  values (p_key, p_value, now(), auth.uid())
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  -- A price somebody typed is no longer the placeholder.
  if p_key = 'coach_pro_price_cents' then
    insert into public.platform_settings (key, value, updated_at, updated_by)
    values ('coach_pro_price_placeholder', 'false'::jsonb, now(), auth.uid())
    on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  end if;
  return p_value;
end;
$fn$;
revoke execute on function public.set_platform_setting(text, jsonb) from public, anon;
grant execute on function public.set_platform_setting(text, jsonb) to authenticated;

-- ===================================================== a team's Coach Pro

-- One row a team: what it has now. Nobody reads or writes it from a browser
-- (no grant, no policy): the readers below answer for the club's staff, and
-- the two writers are a platform admin's comp and the service role's record
-- of what Stripe said.
create table if not exists public.team_coach_pro (
  team_id                uuid primary key,
  academy_id             uuid not null references public.academies(id) on delete cascade,
  status                 text not null check (status in ('active', 'past_due', 'cancelled', 'comped')),
  source                 text not null check (source in ('stripe', 'comp')),
  added_by               uuid references public.profiles(id) on delete set null,
  stripe_customer_id     text,
  stripe_subscription_id text unique,
  stripe_session_id      text,
  -- Paid up to here (Stripe), or comped until here; null on a comp = no end.
  current_period_end     timestamptz,
  cancel_at_period_end   boolean not null default false,
  price_cents            integer check (price_cents is null or price_cents >= 0),
  currency               text,
  billing_interval       text,
  comp_reason            text,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  constraint team_coach_pro_team_fk foreign key (team_id, academy_id)
    references public.teams (id, academy_id) on delete cascade
);
create index if not exists team_coach_pro_academy_idx on public.team_coach_pro (academy_id);
alter table public.team_coach_pro enable row level security;
revoke all on public.team_coach_pro from anon, authenticated;

-- Everything that happened to it, kept.
create table if not exists public.team_coach_pro_history (
  id         bigserial primary key,
  academy_id uuid not null references public.academies(id) on delete cascade,
  team_id    uuid not null,
  at         timestamptz not null default now(),
  actor_id   uuid references public.profiles(id) on delete set null,
  -- added · renewed · ending · resumed · past_due · cancelled · comped · comp_ended
  action     text not null,
  status     text not null,
  until      timestamptz,
  detail     jsonb not null default '{}'::jsonb,
  constraint team_coach_pro_history_team_fk foreign key (team_id, academy_id)
    references public.teams (id, academy_id) on delete cascade
);
create index if not exists team_coach_pro_history_team_idx on public.team_coach_pro_history (team_id, at desc);
alter table public.team_coach_pro_history enable row level security;
revoke all on public.team_coach_pro_history from anon, authenticated;

-- =============================================================== the gate

-- THE GATE. Does this team have Coach Pro now? Paid (active) or comped, and
-- not run out. A paid period gets three days' grace past its end, because a
-- renewal is told to us by a webhook that can be late and a coach must not
-- lose the match board on a Saturday to a slow message; a comp ends on its
-- day. past_due and cancelled are off.
create or replace function app_private.coach_pro_on(p_team uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select exists (
    select 1 from public.team_coach_pro c
     where c.team_id = p_team
       and ((c.status = 'comped' and (c.current_period_end is null or c.current_period_end > now()))
         or (c.status = 'active' and (c.current_period_end is null or c.current_period_end + interval '3 days' > now()))));
$fn$;
revoke execute on function app_private.coach_pro_on(uuid) from public, anon;
grant execute on function app_private.coach_pro_on(uuid) to authenticated;

-- The whole question for a Coach Pro feature (items 25–35): the club added
-- the feature AND this team has Coach Pro.
create or replace function app_private.pro_feature_on(p_team uuid, p_feature text)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select coalesce((
    select app_private.feature_on(t.academy_id, p_feature) and app_private.coach_pro_on(t.id)
      from public.teams t where t.id = p_team), false);
$fn$;
revoke execute on function app_private.pro_feature_on(uuid, text) from public, anon;
grant execute on function app_private.pro_feature_on(uuid, text) to authenticated;

-- Who may add (and cancel) Coach Pro for a team: the club's owner or admin,
-- that team's coach, its manager, the coordinator over it — is_team_coach,
-- which is also who would use it. A parent is none of those.
create or replace function public.may_add_coach_pro(p_team uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select auth.uid() is not null and coalesce(app_private.is_team_coach(p_team), false);
$fn$;
revoke execute on function public.may_add_coach_pro(uuid) from public, anon;
grant execute on function public.may_add_coach_pro(uuid) to authenticated;

-- ============================================================ the readers

-- The club's teams and their Coach Pro, for the people who may manage it:
-- an owner or admin sees every active team, a coach or manager their own.
-- A parent, and anybody outside the club, gets no rows.
create or replace function public.coach_pro(p_academy uuid)
returns table (
  team_id uuid, team_name text, is_on boolean, status text, until timestamptz,
  cancel_at_period_end boolean, can_manage boolean
)
language plpgsql stable security definer set search_path = public as $fn$
begin
  if auth.uid() is null or not coalesce(app_private.is_academy_member(p_academy), false) then
    return;
  end if;
  return query
    select t.id, t.name, app_private.coach_pro_on(t.id), c.status, c.current_period_end,
           coalesce(c.cancel_at_period_end, false), true
      from public.teams t
      left join public.team_coach_pro c on c.team_id = t.id
     where t.academy_id = p_academy and t.status = 'active'
       and app_private.is_team_coach(t.id)
     order by t.name;
end;
$fn$;
revoke execute on function public.coach_pro(uuid) from public, anon;
grant execute on function public.coach_pro(uuid) to authenticated;

-- What a screen asks once per club (lib/coach-pro.ts): the price, which of
-- the club's teams have Coach Pro (a member of the club may know that much —
-- a family's screen needs a yes or no), and the staff's rows from coach_pro.
create or replace function public.coach_pro_state(p_academy uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_price jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_academy_member(p_academy), false) then
    return jsonb_build_object('price', null, 'on', '[]'::jsonb, 'teams', '[]'::jsonb);
  end if;
  select case when max(s.value #>> '{}') filter (where s.key = 'coach_pro_price_cents') is null then null
              else jsonb_build_object(
                'cents', (max(s.value #>> '{}') filter (where s.key = 'coach_pro_price_cents'))::int,
                'currency', coalesce(max(s.value #>> '{}') filter (where s.key = 'coach_pro_currency'), 'aud'),
                'interval', coalesce(max(s.value #>> '{}') filter (where s.key = 'coach_pro_interval'), 'month'),
                'placeholder', coalesce(max(s.value #>> '{}') filter (where s.key = 'coach_pro_price_placeholder'), 'false') = 'true')
         end
    into v_price
    from public.platform_settings s where s.key like 'coach_pro_%';
  return jsonb_build_object(
    'price', v_price,
    'on', coalesce((select jsonb_agg(t.id order by t.id) from public.teams t
                     where t.academy_id = p_academy and app_private.coach_pro_on(t.id)), '[]'::jsonb),
    'teams', coalesce((select jsonb_agg(to_jsonb(r)) from public.coach_pro(p_academy) r), '[]'::jsonb));
end;
$fn$;
revoke execute on function public.coach_pro_state(uuid) from public, anon;
grant execute on function public.coach_pro_state(uuid) to authenticated;

-- ============================================================ the writers

-- Is this the server speaking with the service role (a route after Stripe
-- confirmed, or a suite)? Never true of a person's session.
create or replace function app_private.is_service_role()
returns boolean
language sql stable set search_path = public as $fn$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role';
$fn$;
revoke execute on function app_private.is_service_role() from public, anon, authenticated;

-- Coach Pro given, not sold: a platform admin (from /platform's side of the
-- house), or the service role — which is how a suite switches it on for a
-- demo team without Stripe. p_until null = until taken away. p_on false ends
-- a comp. A team that is paying is left alone: its subscription is Stripe's.
create or replace function public.comp_coach_pro(
  p_team uuid, p_until timestamptz default null, p_reason text default null, p_on boolean default true
) returns boolean
language plpgsql volatile security definer set search_path = public as $fn$
declare
  t public.teams;
  c public.team_coach_pro;
begin
  if not (app_private.is_service_role() or (auth.uid() is not null and app_private.is_platform_admin())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into t from public.teams where id = p_team;
  if t.id is null then
    raise exception 'no such team' using errcode = '22023';
  end if;
  select * into c from public.team_coach_pro where team_id = p_team;
  if c.team_id is not null and c.source = 'stripe' and c.status in ('active', 'past_due') then
    raise exception 'this team pays for Coach Pro; that is cancelled first' using errcode = '22023';
  end if;
  if coalesce(p_on, true) then
    insert into public.team_coach_pro (team_id, academy_id, status, source, added_by, current_period_end, cancel_at_period_end, comp_reason, updated_at)
    values (t.id, t.academy_id, 'comped', 'comp', auth.uid(), p_until, false, left(nullif(btrim(coalesce(p_reason, '')), ''), 200), now())
    on conflict (team_id) do update
      set status = 'comped', source = 'comp', added_by = excluded.added_by, current_period_end = excluded.current_period_end,
          cancel_at_period_end = false, comp_reason = excluded.comp_reason,
          stripe_subscription_id = null, stripe_session_id = null, updated_at = now();
    insert into public.team_coach_pro_history (academy_id, team_id, actor_id, action, status, until, detail)
    values (t.academy_id, t.id, auth.uid(), 'comped', 'comped', p_until, jsonb_build_object('reason', p_reason));
    perform app_private.log_activity(t.academy_id, 'coach_pro.added', 'team', t.id, t.name, jsonb_build_object('comped', true, 'until', p_until));
    return true;
  end if;
  if c.team_id is null or c.status <> 'comped' then
    return false;
  end if;
  update public.team_coach_pro set status = 'cancelled', updated_at = now() where team_id = p_team;
  insert into public.team_coach_pro_history (academy_id, team_id, actor_id, action, status, until, detail)
  values (t.academy_id, t.id, auth.uid(), 'comp_ended', 'cancelled', c.current_period_end, jsonb_build_object('reason', p_reason));
  perform app_private.log_activity(t.academy_id, 'coach_pro.cancelled', 'team', t.id, t.name, jsonb_build_object('comped', true));
  return false;
end;
$fn$;
revoke execute on function public.comp_coach_pro(uuid, timestamptz, text, boolean) from public, anon;
grant execute on function public.comp_coach_pro(uuid, timestamptz, text, boolean) to authenticated, service_role;

-- What Stripe said about a team's subscription, written by the server routes
-- (app/api/coach-pro/*) with the service role and by nothing else. The
-- routes read the subscription back from Stripe before calling, so this is
-- told the state as it is, not an event — events arrive out of order.
-- Returns what happened: added, renewed, ending, resumed, past_due,
-- cancelled, same, stale (an old subscription's news about a team that has
-- moved on) or no_team.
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
  -- over from, the one it has now (a second checkout, a comp given since).
  if c.team_id is not null and c.stripe_subscription_id is distinct from p_subscription
     and (p_status <> 'active' or (c.source = 'stripe' and c.status = 'active')) then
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
    stripe_session_id, current_period_end, cancel_at_period_end, price_cents, currency, billing_interval, comp_reason, updated_at)
  values (t.id, t.academy_id, p_status, 'stripe', v_actor, p_customer, p_subscription, p_session, p_period_end,
    coalesce(p_cancel_at_period_end, false), p_price_cents, p_currency, p_interval, null, now())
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
