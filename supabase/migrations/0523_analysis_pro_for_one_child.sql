-- 0523: Analysis Pro, two ways to buy (Joey, 20 Dec 2026 and the master brief
-- of 22 Dec, AGENT 3 b).
--
-- "A club buys it per team (that's Coach Pro, free to that team's families),
--  or a parent buys it per child when the team doesn't have it (minutes,
--  goals, highlights reel, development plan, season and career record,
--  sideline match logging; works even if the club isn't on Squadroom).
--  Parents pay by Apple In-App Purchase in the iPhone app, Google Play
--  Billing on Android, Stripe on the web; one entitlement per child shared
--  across all three; restore purchases. If the club adds Coach Pro later, the
--  parent's subscription ends (pro-rata refund on web; told how to cancel on
--  Apple/Google). Paywall is one calm line + Upgrade, never a pop-up."
--
-- What is here:
--   · a child's entitlement (child_analysis_pro), whichever shop it came from;
--   · THE helper: app_private.analysis_pro_for(player) = the child's team has
--     Coach Pro OR the child has an entitlement — and 0455's
--     app_private.board_readable widened to ask it (re-created here; it was
--     built to be: "the one place 'or this child has Analysis Pro' goes");
--   · a family's own record of a child's games, for a child at any club or
--     none on Squadroom (family_children, family_games, family_game_events):
--     no club's data in it, nobody but that family reads it;
--   · no double paying: a team that gets Coach Pro ends each child's web
--     subscription with a refund (queued for the server, 0520's billing_jobs)
--     and tells an Apple or Google buyer how to cancel.
--
-- Parents still never pay for anything core, and nothing core is locked:
-- every function here is NEW; no existing reader is narrowed. Analysis Pro is
-- the only optional upgrade, bought on Squadroom's own account, never a line
-- on a club's invoice (CLAUDE.md, Pricing).
--
-- NOT ON SALE until Joey says: the setting `analysis_pro_live` is false, and
-- `analysis_pro_pilot` names the organisations whose families may buy
-- meanwhile (a pilot, and how a suite proves it on the demo club). The
-- prices are PLACEHOLDERS.

-- =============================================================== settings

insert into public.platform_settings (key, value) values
  ('analysis_pro_live', 'false'::jsonb),
  ('analysis_pro_month_cents', '600'::jsonb),    -- per child per month: a PLACEHOLDER
  ('analysis_pro_season_cents', '4800'::jsonb),  -- per child per season (a year): a PLACEHOLDER
  ('analysis_pro_price_placeholder', 'true'::jsonb),
  -- What the stores keep of a sale, for the revenue page: PLACEHOLDERS (15% is
  -- both stores' small-business rate; the standard rate is 30%).
  ('store_fee_apple_bps', '1500'::jsonb),
  ('store_fee_google_bps', '1500'::jsonb),
  ('store_fee_placeholder', 'true'::jsonb)
on conflict (key) do nothing;

create or replace function app_private.analysis_pro_on_for(p_academy uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select coalesce(app_private.platform_setting('analysis_pro_live') = 'true'::jsonb, false)
      or (p_academy is not null and coalesce(app_private.platform_setting('analysis_pro_pilot') ? p_academy::text, false));
$fn$;
revoke execute on function app_private.analysis_pro_on_for(uuid) from public, anon;
grant execute on function app_private.analysis_pro_on_for(uuid) to authenticated;

-- May this person be SOLD Analysis Pro at all: it is on sale for everyone,
-- or they belong to an organisation in the pilot.
create or replace function app_private.analysis_pro_open_to(p_profile uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select coalesce(app_private.platform_setting('analysis_pro_live') = 'true'::jsonb, false)
      or exists (select 1 from public.academy_members m
                  where m.profile_id = p_profile and m.status = 'active'
                    and coalesce(app_private.platform_setting('analysis_pro_pilot') ? m.academy_id::text, false));
$fn$;
revoke execute on function app_private.analysis_pro_open_to(uuid) from public, anon;
grant execute on function app_private.analysis_pro_open_to(uuid) to authenticated;

-- =================================================== a family's own children

-- A child whose club is not on Squadroom (or who plays somewhere else as
-- well): a first name and, if the parent likes, the team's name. The
-- family's own; no club sees it, no club's data is in it.
create table if not exists public.family_children (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references public.profiles(id) on delete cascade,
  first_name text not null check (char_length(btrim(first_name)) between 1 and 40),
  team_name  text check (team_name is null or char_length(team_name) <= 80),
  created_at timestamptz not null default now()
);
create index if not exists family_children_owner_idx on public.family_children (owner_id);
alter table public.family_children enable row level security;
revoke all on public.family_children from anon, authenticated;
drop policy if exists family_children_server_only on public.family_children;
create policy family_children_server_only on public.family_children
  as restrictive for all to anon, authenticated using (false) with check (false);

-- ========================================================== the entitlement

-- A child's Analysis Pro from one shop. A child is a club's player OR a
-- family's own child. One row a child a source; the child HAS Analysis Pro
-- while any of them is live — one entitlement, whichever phone or browser
-- the family is on. Closed to every browser.
create table if not exists public.child_analysis_pro (
  id                     uuid primary key default gen_random_uuid(),
  player_id              uuid,
  academy_id             uuid,
  family_child_id        uuid references public.family_children(id) on delete cascade,
  buyer_id               uuid references public.profiles(id) on delete set null,
  source                 text not null check (source in ('stripe', 'apple', 'google', 'comp')),
  status                 text not null check (status in ('active', 'past_due', 'cancelled', 'expired')),
  plan                   text check (plan is null or plan in ('month', 'season')),
  current_period_start   timestamptz,
  -- Paid up to here; null on a comp = no end.
  current_period_end     timestamptz,
  cancel_at_period_end   boolean not null default false,
  price_cents            integer check (price_cents is null or price_cents >= 0),
  currency               text,
  stripe_customer_id     text,
  stripe_subscription_id text unique,
  -- A store's product, and the id that follows the subscription through its
  -- renewals: Apple's originalTransactionId, or the SHA-256 of Google's
  -- purchase token (the token itself is a bearer secret and is not kept).
  store_product_id       text,
  store_original_id      text,
  past_due_since         timestamptz,
  -- The team got Coach Pro while a store subscription ran: the buyer was told how to cancel it.
  superseded_at          timestamptz,
  ended_reason           text,
  refund_cents           integer check (refund_cents is null or refund_cents >= 0),
  comp_reason            text,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  constraint child_analysis_pro_one_child check ((player_id is not null)::int + (family_child_id is not null)::int = 1),
  constraint child_analysis_pro_player_fk foreign key (player_id, academy_id)
    references public.players (id, academy_id) on delete cascade,
  constraint child_analysis_pro_store_unique unique (source, store_original_id)
);
create unique index if not exists child_analysis_pro_player_source on public.child_analysis_pro (player_id, source) where player_id is not null;
create unique index if not exists child_analysis_pro_family_source on public.child_analysis_pro (family_child_id, source) where family_child_id is not null;
create index if not exists child_analysis_pro_buyer_idx on public.child_analysis_pro (buyer_id);
alter table public.child_analysis_pro enable row level security;
revoke all on public.child_analysis_pro from anon, authenticated;
drop policy if exists child_analysis_pro_server_only on public.child_analysis_pro;
create policy child_analysis_pro_server_only on public.child_analysis_pro
  as restrictive for all to anon, authenticated using (false) with check (false);

create table if not exists public.child_analysis_pro_history (
  id             bigserial primary key,
  entitlement_id uuid,
  at             timestamptz not null default now(),
  actor_id       uuid references public.profiles(id) on delete set null,
  action         text not null,
  status         text not null,
  until          timestamptz,
  detail         jsonb not null default '{}'::jsonb
);
create index if not exists child_analysis_pro_history_idx on public.child_analysis_pro_history (entitlement_id, at desc);
alter table public.child_analysis_pro_history enable row level security;
revoke all on public.child_analysis_pro_history from anon, authenticated;
drop policy if exists child_analysis_pro_history_server_only on public.child_analysis_pro_history;
create policy child_analysis_pro_history_server_only on public.child_analysis_pro_history
  as restrictive for all to anon, authenticated using (false) with check (false);

-- A purchase about to be made: which child, by whom, on which plan. Its id
-- travels through the shop (Stripe's metadata, Apple's appAccountToken,
-- Google's obfuscated account id) and is how the server knows which child a
-- receipt is for — a shop's receipt names a product, never a child.
create table if not exists public.analysis_pro_intents (
  id              uuid primary key default gen_random_uuid(),
  buyer_id        uuid not null references public.profiles(id) on delete cascade,
  player_id       uuid,
  academy_id      uuid,
  family_child_id uuid references public.family_children(id) on delete cascade,
  plan            text not null check (plan in ('month', 'season')),
  platform        text not null check (platform in ('web', 'apple', 'google')),
  product_id      text,
  created_at      timestamptz not null default now(),
  used_at         timestamptz,
  constraint analysis_pro_intents_one_child check ((player_id is not null)::int + (family_child_id is not null)::int = 1),
  constraint analysis_pro_intents_player_fk foreign key (player_id, academy_id)
    references public.players (id, academy_id) on delete cascade
);
create index if not exists analysis_pro_intents_buyer_idx on public.analysis_pro_intents (buyer_id, created_at desc);
alter table public.analysis_pro_intents enable row level security;
revoke all on public.analysis_pro_intents from anon, authenticated;
drop policy if exists analysis_pro_intents_server_only on public.analysis_pro_intents;
create policy analysis_pro_intents_server_only on public.analysis_pro_intents
  as restrictive for all to anon, authenticated using (false) with check (false);

-- Is this row live? Paid, with three days past the period's end for a late
-- renewal notice; or a web card that failed less than seven days ago (the
-- same grace as Coach Pro, 0521 — a store's own grace period arrives as
-- "active" with a later end). A comp with no end is live until taken away.
create or replace function app_private.entitlement_live(c public.child_analysis_pro)
returns boolean
language sql stable set search_path = public as $fn$
  select (c.status = 'active' and (c.current_period_end is null
            or c.current_period_end + case when c.source = 'comp' then interval '0' else interval '3 days' end > now()))
      or (c.status = 'past_due' and c.past_due_since is not null and c.past_due_since + interval '7 days' > now());
$fn$;
revoke execute on function app_private.entitlement_live(public.child_analysis_pro) from public, anon;
grant execute on function app_private.entitlement_live(public.child_analysis_pro) to authenticated;

-- A club's player has an entitlement of their own (somebody bought or was given it).
create or replace function app_private.child_entitled(p_player uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select exists (select 1 from public.child_analysis_pro c where c.player_id = p_player and app_private.entitlement_live(c));
$fn$;
revoke execute on function app_private.child_entitled(uuid) from public, anon;
grant execute on function app_private.child_entitled(uuid) to authenticated;

create or replace function app_private.family_child_entitled(p_child uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select exists (select 1 from public.child_analysis_pro c where c.family_child_id = p_child and app_private.entitlement_live(c));
$fn$;
revoke execute on function app_private.family_child_entitled(uuid) from public, anon;
grant execute on function app_private.family_child_entitled(uuid) to authenticated;

-- THE HELPER. "Analysis Pro for this child" = the child's team has Coach Pro
-- (the club bought it: free to the family) OR the child has an entitlement
-- (the family bought it). Every reader of an Analysis Pro screen asks this
-- and nothing else. Who is asking — this child's guardian — is still each
-- function's own check.
create or replace function app_private.analysis_pro_for(p_player uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select coalesce((select p.team_id is not null and app_private.coach_pro_on(p.team_id) from public.players p where p.id = p_player), false)
      or app_private.child_entitled(p_player);
$fn$;
revoke execute on function app_private.analysis_pro_for(uuid) from public, anon;
grant execute on function app_private.analysis_pro_for(uuid) to authenticated;

-- 0455's gate, widened as it was built to be. What a family may read of a
-- game the board kept: the club's switch and the team's Coach Pro, as
-- before; OR, for one child on that team, that child's Analysis Pro (the
-- club's switch still has to be on — a club that has no board has nothing
-- to read). With no child named it is 0455's answer exactly.
create or replace function app_private.board_readable(p_event uuid, p_player uuid default null)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select coalesce((
    select app_private.pro_feature_on(e.team_id, 'match_board')
        or (p_player is not null
            and app_private.feature_on(e.academy_id, 'match_board')
            and exists (select 1 from public.players p where p.id = p_player and p.team_id = e.team_id)
            and app_private.analysis_pro_for(p_player))
      from public.events e where e.id = p_event and e.team_id is not null), false);
$fn$;
revoke execute on function app_private.board_readable(uuid, uuid) from public, anon;
grant execute on function app_private.board_readable(uuid, uuid) to authenticated;

-- ============================================================= the marker

-- As billing's (0520): a row 'analysis_pro' in the features every screen
-- already reads, so More draws its row with no request of its own. A marker,
-- not a switch: the database never reads it, a club cannot add or remove it.
create or replace function app_private.analysis_pro_mark(p_academy uuid default null)
returns void
language plpgsql volatile security definer set search_path = public as $fn$
begin
  perform set_config('squadroom.billing_marker', '1', true);
  delete from public.academy_extras x
   where x.feature = 'analysis_pro' and (p_academy is null or x.academy_id = p_academy)
     and not app_private.analysis_pro_on_for(x.academy_id);
  insert into public.academy_extras (academy_id, feature)
  select a.id, 'analysis_pro' from public.academies a
   where (p_academy is null or a.id = p_academy) and app_private.analysis_pro_on_for(a.id)
  on conflict (academy_id, feature) do nothing;
  perform set_config('squadroom.billing_marker', '', true);
end;
$fn$;
revoke execute on function app_private.analysis_pro_mark(uuid) from public, anon, authenticated;

create or replace function app_private.analysis_pro_mark_new_org()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  perform app_private.analysis_pro_mark(new.id);
  return new;
end;
$fn$;
revoke execute on function app_private.analysis_pro_mark_new_org() from public, anon, authenticated;
drop trigger if exists academies_analysis_pro_mark on public.academies;
create trigger academies_analysis_pro_mark after insert on public.academies
  for each row execute function app_private.analysis_pro_mark_new_org();

create or replace function public.analysis_pro_refresh_markers()
returns void
language plpgsql volatile security definer set search_path = public as $fn$
begin
  if not app_private.is_service_role() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform app_private.analysis_pro_mark(null);
end;
$fn$;
revoke execute on function public.analysis_pro_refresh_markers() from public, anon, authenticated;
grant execute on function public.analysis_pro_refresh_markers() to service_role;

-- 0520's guard on academy_extras, re-created to keep BOTH markers the
-- platform's (the only change: 'analysis_pro' beside 'billing').
create or replace function app_private.refuse_when_billing_read_only()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  v_row jsonb;
  v_old jsonb;
  v_academy uuid;
begin
  if tg_op = 'DELETE' then v_row := to_jsonb(old); else v_row := to_jsonb(new); end if;
  -- The markers are nobody's to add or remove but the platform's.
  if tg_table_name = 'academy_extras' and v_row ->> 'feature' in ('billing', 'analysis_pro')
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
  if not (coalesce(app_private.is_academy_staff(v_academy), false)
          or coalesce(array_length(app_private.club_roles_of(v_academy), 1), 0) > 0) then
    return coalesce(new, old);
  end if;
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

-- Joey's two switches for Analysis Pro: on sale for everyone, or a pilot for
-- one organisation's families. { "live": true|false } and/or
-- { "pilot": { "academy": "<id>", "on": true|false } }. (The prices are
-- set_billing_setting's, 0520.)
create or replace function public.set_analysis_pro(p jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_academy uuid;
begin
  if auth.uid() is null or not app_private.is_billing_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p ? 'live' then
    if jsonb_typeof(p -> 'live') <> 'boolean' then
      raise exception 'true or false' using errcode = '22023';
    end if;
    insert into public.platform_settings (key, value, updated_at, updated_by) values ('analysis_pro_live', p -> 'live', now(), auth.uid())
    on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  end if;
  if p ? 'pilot' then
    v_academy := (p -> 'pilot' ->> 'academy')::uuid;
    if not exists (select 1 from public.academies where id = v_academy) then
      raise exception 'no such organisation' using errcode = '22023';
    end if;
    if coalesce((p -> 'pilot' ->> 'on')::boolean, true) then
      insert into public.platform_settings (key, value, updated_at, updated_by)
      values ('analysis_pro_pilot', jsonb_build_object(v_academy::text, now()), now(), auth.uid())
      on conflict (key) do update set value = public.platform_settings.value || excluded.value, updated_at = now(), updated_by = auth.uid();
    else
      update public.platform_settings set value = value - v_academy::text, updated_at = now(), updated_by = auth.uid() where key = 'analysis_pro_pilot';
    end if;
  end if;
  perform app_private.analysis_pro_mark(null);
  return jsonb_build_object('live', coalesce(app_private.platform_setting('analysis_pro_live') = 'true'::jsonb, false),
                            'pilot', coalesce(app_private.platform_setting('analysis_pro_pilot'), '{}'::jsonb));
end;
$fn$;
revoke execute on function public.set_analysis_pro(jsonb) from public, anon;
grant execute on function public.set_analysis_pro(jsonb) to authenticated;

-- ====================================================== who may buy, for whom

-- Why this person cannot buy Analysis Pro for this child now, or null when
-- they can. The sentences are the screens' own.
create or replace function app_private.analysis_pro_refusal(p_kind text, p_id uuid)
returns text
language plpgsql stable security definer set search_path = public as $fn$
declare
  pl public.players;
  fc public.family_children;
begin
  if auth.uid() is null then
    return 'Sign in first.';
  end if;
  if p_kind = 'player' then
    select * into pl from public.players where id = p_id;
    if pl.id is null or not app_private.is_guardian_of(p_id) then
      return 'Analysis Pro is bought by a child''s own parent or guardian.';
    end if;
    -- A player with their own login who is not yet 18 does not pay: a parent does.
    if pl.profile_id = auth.uid() and (pl.dob is null or pl.dob > (current_date - interval '18 years')::date)
       and not exists (select 1 from public.player_guardians g where g.player_id = p_id and g.profile_id = auth.uid()) then
      return 'Ask a parent or guardian: Analysis Pro is bought by an adult.';
    end if;
    if not (app_private.analysis_pro_on_for(pl.academy_id) or app_private.analysis_pro_open_to(auth.uid())) then
      return 'Analysis Pro is not on sale yet.';
    end if;
    if pl.team_id is not null and app_private.coach_pro_on(pl.team_id) then
      return 'It is already included: this team has Coach Pro, so Analysis Pro is free for its families.';
    end if;
    if app_private.child_entitled(p_id) then
      return 'This child already has Analysis Pro.';
    end if;
    return null;
  elsif p_kind = 'own' then
    select * into fc from public.family_children where id = p_id;
    if fc.id is null or fc.owner_id <> auth.uid() then
      return 'Analysis Pro is bought by a child''s own parent or guardian.';
    end if;
    if not app_private.analysis_pro_open_to(auth.uid()) then
      return 'Analysis Pro is not on sale yet.';
    end if;
    if app_private.family_child_entitled(p_id) then
      return 'This child already has Analysis Pro.';
    end if;
    return null;
  end if;
  return 'That is not a child of yours.';
end;
$fn$;
revoke execute on function app_private.analysis_pro_refusal(text, uuid) from public, anon;
grant execute on function app_private.analysis_pro_refusal(text, uuid) to authenticated;

-- The price a child's Analysis Pro is sold at, from the settings.
create or replace function app_private.analysis_pro_price()
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object(
    'month_cents', (app_private.platform_setting('analysis_pro_month_cents') #>> '{}')::int,
    'season_cents', (app_private.platform_setting('analysis_pro_season_cents') #>> '{}')::int,
    'placeholder', coalesce(app_private.platform_setting('analysis_pro_price_placeholder') = 'true'::jsonb, true));
$fn$;
revoke execute on function app_private.analysis_pro_price() from public, anon;
grant execute on function app_private.analysis_pro_price() to authenticated;

-- One child's Analysis Pro, as the family's screen needs it.
create or replace function app_private.analysis_pro_summary(p_kind text, p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_team boolean := false;
  v_own boolean;
  c public.child_analysis_pro;
begin
  if p_kind = 'player' then
    select coalesce(p.team_id is not null and app_private.coach_pro_on(p.team_id), false) into v_team from public.players p where p.id = p_id;
    v_own := app_private.child_entitled(p_id);
    select * into c from public.child_analysis_pro x where x.player_id = p_id
     order by app_private.entitlement_live(x) desc, x.updated_at desc limit 1;
  else
    v_own := app_private.family_child_entitled(p_id);
    select * into c from public.child_analysis_pro x where x.family_child_id = p_id
     order by app_private.entitlement_live(x) desc, x.updated_at desc limit 1;
  end if;
  return jsonb_build_object(
    'on', coalesce(v_team, false) or v_own,
    -- 'team': the club's Coach Pro covers it (free to the family). 'own': the family's.
    'via', case when coalesce(v_team, false) then 'team' when v_own then 'own' end,
    'refusal', app_private.analysis_pro_refusal(p_kind, p_id),
    'entitlement', case when c.id is null then null else jsonb_build_object(
      'id', c.id, 'source', c.source, 'status', c.status, 'plan', c.plan, 'until', c.current_period_end,
      'cancel_at_period_end', c.cancel_at_period_end, 'live', app_private.entitlement_live(c),
      'mine', c.buyer_id = auth.uid(), 'superseded', c.superseded_at is not null,
      'ended_reason', c.ended_reason, 'refund_cents', c.refund_cents) end);
end;
$fn$;
revoke execute on function app_private.analysis_pro_summary(text, uuid) from public, anon;
grant execute on function app_private.analysis_pro_summary(text, uuid) to authenticated;

-- The family's Analysis Pro screen, in one call: my children (the club
-- players I am a guardian of, and my own children), each with where its
-- Analysis Pro stands; the price; whether it is on sale to me.
create or replace function public.analysis_pro_children()
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
begin
  if auth.uid() is null then
    return null;
  end if;
  return jsonb_build_object(
    'on_sale', app_private.analysis_pro_open_to(auth.uid()),
    'price', app_private.analysis_pro_price(),
    'children', coalesce((
      select jsonb_agg(c order by c ->> 'name') from (
        select jsonb_build_object('kind', 'player', 'id', p.id, 'name', split_part(p.full_name, ' ', 1),
                 'team', t.name, 'club', a.name, 'pro', app_private.analysis_pro_summary('player', p.id)) as c
          from public.players p
          left join public.teams t on t.id = p.team_id
          join public.academies a on a.id = p.academy_id
         where p.id in (select g.player_id from public.player_guardians g where g.profile_id = auth.uid()
                        union select p2.id from public.players p2 where p2.profile_id = auth.uid())
        union all
        select jsonb_build_object('kind', 'own', 'id', f.id, 'name', f.first_name, 'team', f.team_name, 'club', null,
                 'pro', app_private.analysis_pro_summary('own', f.id))
          from public.family_children f where f.owner_id = auth.uid()) x), '[]'::jsonb));
end;
$fn$;
revoke execute on function public.analysis_pro_children() from public, anon;
grant execute on function public.analysis_pro_children() to authenticated;

create or replace function public.add_family_child(p_first_name text, p_team_name text default null)
returns uuid
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_first_name, ''))) not between 1 and 40 then
    raise exception 'A first name, please.' using errcode = '22023';
  end if;
  if (select count(*) from public.family_children where owner_id = auth.uid()) >= 8 then
    raise exception 'That is as many children as one account holds.' using errcode = '22023';
  end if;
  insert into public.family_children (owner_id, first_name, team_name)
  values (auth.uid(), btrim(p_first_name), left(nullif(btrim(coalesce(p_team_name, '')), ''), 80))
  returning id into v_id;
  return v_id;
end;
$fn$;
revoke execute on function public.add_family_child(text, text) from public, anon;
grant execute on function public.add_family_child(text, text) to authenticated;

create or replace function public.remove_family_child(p_child uuid)
returns boolean
language plpgsql volatile security definer set search_path = public as $fn$
begin
  if auth.uid() is null or not exists (select 1 from public.family_children where id = p_child and owner_id = auth.uid()) then
    raise exception 'That is not a child of yours.' using errcode = '42501';
  end if;
  if exists (select 1 from public.child_analysis_pro c where c.family_child_id = p_child and c.source <> 'comp' and c.status in ('active', 'past_due') and not c.cancel_at_period_end) then
    raise exception 'Cancel Analysis Pro for this child first, so you are not charged again.' using errcode = '22023';
  end if;
  delete from public.family_children where id = p_child and owner_id = auth.uid();
  return true;
end;
$fn$;
revoke execute on function public.remove_family_child(uuid) from public, anon;
grant execute on function public.remove_family_child(uuid) to authenticated;

-- Begin a purchase: checks who is asking and for whom, and hands back the id
-- that will travel through the shop. For Apple and Google it also picks the
-- product: a shop lets one account hold ONE subscription to a product, so a
-- family's second child needs a second product — "child slot" 1 to 4
-- (docs/APP_STORE.md). The slot is the lowest this buyer is not using there.
create or replace function public.analysis_pro_intent(p_kind text, p_id uuid, p_plan text, p_platform text default 'web')
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_refusal text := app_private.analysis_pro_refusal(p_kind, p_id);
  v_id uuid;
  v_slot int;
  v_product text;
  v_academy uuid;
  v_price jsonb := app_private.analysis_pro_price();
begin
  if v_refusal is not null then
    raise exception '%', v_refusal using errcode = '42501';
  end if;
  if p_plan not in ('month', 'season') or p_platform not in ('web', 'apple', 'google') then
    raise exception 'monthly or per season' using errcode = '22023';
  end if;
  if p_platform <> 'web' then
    select min(s) into v_slot from generate_series(1, 4) s
     where not exists (
       select 1 from public.child_analysis_pro c
        where c.buyer_id = auth.uid() and c.source = p_platform and c.status in ('active', 'past_due')
          and c.store_product_id like '%child' || s || '%');
    if v_slot is null then
      raise exception 'Four children is as many as one %s account can subscribe for. Buy on the website for another.', case p_platform when 'apple' then 'Apple' else 'Google' end using errcode = '22023';
    end if;
    v_product := case p_platform
      when 'apple' then 'analysis_pro.child' || v_slot || '.' || case p_plan when 'month' then 'monthly' else 'season' end
      else 'analysis_pro_child' || v_slot end;
  end if;
  if p_kind = 'player' then
    select academy_id into v_academy from public.players where id = p_id;
  end if;
  insert into public.analysis_pro_intents (buyer_id, player_id, academy_id, family_child_id, plan, platform, product_id)
  values (auth.uid(), case when p_kind = 'player' then p_id end, v_academy, case when p_kind = 'own' then p_id end, p_plan, p_platform, v_product)
  returning id into v_id;
  return jsonb_build_object('intent', v_id, 'product_id', v_product,
    -- Google: one product a slot, the plan is its base plan.
    'base_plan', case when p_platform = 'google' then case p_plan when 'month' then 'monthly' else 'season' end end,
    'price_cents', case p_plan when 'month' then (v_price ->> 'month_cents')::int else (v_price ->> 'season_cents')::int end,
    'placeholder', (v_price ->> 'placeholder')::boolean);
end;
$fn$;
revoke execute on function public.analysis_pro_intent(text, uuid, text, text) from public, anon;
grant execute on function public.analysis_pro_intent(text, uuid, text, text) to authenticated;

-- ============================================================ the writers

-- 'analysis_pro' joins the kinds a notification may be (additively, as 0520 did).
do $$
declare
  v_def text;
  v_kinds text[];
begin
  select pg_get_constraintdef(c.oid) into v_def from pg_constraint c
   where c.conrelid = 'public.notification_queue'::regclass and c.conname = 'notification_queue_kind_check';
  if v_def is null then
    return;
  end if;
  select array_agg(distinct m[1]) into v_kinds from regexp_matches(v_def, '''([a-z0-9_]+)''', 'g') m;
  if not ('analysis_pro' = any (v_kinds)) then
    v_kinds := v_kinds || array['analysis_pro'];
    alter table public.notification_queue drop constraint notification_queue_kind_check;
    execute format('alter table public.notification_queue add constraint notification_queue_kind_check check (kind = any (%L::text[]))', v_kinds);
  end if;
end $$;

-- A message to the buyer about their subscription. It NEVER names the child:
-- it is pushed. The organisation it is filed under is one the buyer belongs
-- to (a notification needs one); a buyer in none is shown it on the screen.
create or replace function app_private.analysis_pro_tell(p_buyer uuid, p_academy uuid, p_title text, p_body text, p_key text)
returns void
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_academy uuid := p_academy;
begin
  if p_buyer is null then
    return;
  end if;
  if v_academy is null or not exists (select 1 from public.academy_members m where m.academy_id = v_academy and m.profile_id = p_buyer and m.status = 'active') then
    select m.academy_id into v_academy from public.academy_members m where m.profile_id = p_buyer and m.status = 'active' order by m.academy_id limit 1;
  end if;
  if v_academy is null then
    return;
  end if;
  insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, dedupe_key)
  values (v_academy, p_buyer, 'analysis_pro', p_title, p_body, '/analysis', '{}'::jsonb, p_key)
  on conflict (dedupe_key) do nothing;
end;
$fn$;
revoke execute on function app_private.analysis_pro_tell(uuid, uuid, text, text, text) from public, anon, authenticated;

-- What a shop says a child's subscription IS now, written by the server
-- (app/api/analysis-pro/*, the service role) after it read the subscription
-- back from Stripe or verified a store's signed receipt. p:
--   { intent, source, status, plan, period_start, period_end,
--     cancel_at_period_end, price_cents, currency, customer, subscription,
--     product_id, original_id }
-- The child is the intent's. Returns: added, renewed, ending, resumed,
-- past_due, cancelled, expired, same, stale, no_child or double (the child
-- already has Analysis Pro from another shop: recorded, and the caller tells
-- the buyer).
create or replace function public.analysis_pro_record(p jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  i public.analysis_pro_intents;
  c public.child_analysis_pro;
  v_source text := p ->> 'source';
  v_status text := p ->> 'status';
  v_end timestamptz := (p ->> 'period_end')::timestamptz;
  v_cancel boolean := coalesce((p ->> 'cancel_at_period_end')::boolean, false);
  v_action text;
  v_double boolean := false;
  v_id uuid;
begin
  if not app_private.is_service_role() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if v_source not in ('stripe', 'apple', 'google') or v_status not in ('active', 'past_due', 'cancelled', 'expired') then
    raise exception 'a subscription is active, past_due, cancelled or expired, from stripe, apple or google' using errcode = '22023';
  end if;
  -- The row this is news of: by the shop's own id first (a renewal carries no intent we can trust more).
  select * into c from public.child_analysis_pro x
   where x.source = v_source
     and ((v_source = 'stripe' and x.stripe_subscription_id = p ->> 'subscription')
       or (v_source <> 'stripe' and x.store_original_id = p ->> 'original_id'));
  if c.id is null then
    select * into i from public.analysis_pro_intents where id = (p ->> 'intent')::uuid;
    if i.id is null or (i.player_id is not null and not exists (select 1 from public.players where id = i.player_id)) then
      return jsonb_build_object('action', 'no_child');
    end if;
    if v_status not in ('active', 'past_due') then
      return jsonb_build_object('action', 'stale');
    end if;
    -- The same child from the same shop again (a new subscription after one ended): that row carries on.
    select * into c from public.child_analysis_pro x
     where x.source = v_source and x.player_id is not distinct from i.player_id and x.family_child_id is not distinct from i.family_child_id;
    if c.id is not null and app_private.entitlement_live(c) and c.status = 'active'
       and coalesce(c.stripe_subscription_id, c.store_original_id) is distinct from coalesce(p ->> 'subscription', p ->> 'original_id') then
      return jsonb_build_object('action', 'stale', 'entitlement', c.id);
    end if;
    v_double := case when i.player_id is not null then app_private.analysis_pro_for(i.player_id) else app_private.family_child_entitled(i.family_child_id) end
                and (c.id is null or not app_private.entitlement_live(c));
    update public.analysis_pro_intents set used_at = now() where id = i.id;
  end if;

  v_action := case
    when c.id is null or c.status in ('cancelled', 'expired')
      or coalesce(c.stripe_subscription_id, c.store_original_id) is distinct from coalesce(p ->> 'subscription', p ->> 'original_id') then
        case when v_status in ('active', 'past_due') then 'added' else 'same' end
    when v_status = 'cancelled' then 'cancelled'
    when v_status = 'expired' then 'expired'
    when v_status = 'past_due' then case when c.status = 'past_due' then 'same' else 'past_due' end
    when c.status = 'past_due' then 'renewed'
    when v_cancel and not c.cancel_at_period_end then 'ending'
    when not v_cancel and c.cancel_at_period_end then 'resumed'
    when v_end is distinct from c.current_period_end then 'renewed'
    else 'same' end;

  if c.id is null then
    insert into public.child_analysis_pro (player_id, academy_id, family_child_id, buyer_id, source, status, plan, current_period_start,
      current_period_end, cancel_at_period_end, price_cents, currency, stripe_customer_id, stripe_subscription_id, store_product_id,
      store_original_id, past_due_since)
    values (i.player_id, i.academy_id, i.family_child_id, i.buyer_id, v_source, v_status, coalesce(p ->> 'plan', i.plan), (p ->> 'period_start')::timestamptz,
      v_end, v_cancel, (p ->> 'price_cents')::int, p ->> 'currency', p ->> 'customer', p ->> 'subscription', coalesce(p ->> 'product_id', i.product_id),
      p ->> 'original_id', case when v_status = 'past_due' then now() end)
    returning id into v_id;
  else
    v_id := c.id;
    update public.child_analysis_pro set
      status = v_status,
      buyer_id = coalesce(i.buyer_id, buyer_id),
      plan = coalesce(p ->> 'plan', plan),
      current_period_start = coalesce((p ->> 'period_start')::timestamptz, current_period_start),
      current_period_end = coalesce(v_end, current_period_end),
      cancel_at_period_end = v_cancel and v_status = 'active',
      price_cents = coalesce((p ->> 'price_cents')::int, price_cents),
      currency = coalesce(p ->> 'currency', currency),
      stripe_customer_id = coalesce(p ->> 'customer', stripe_customer_id),
      stripe_subscription_id = case when v_source = 'stripe' then p ->> 'subscription' else stripe_subscription_id end,
      store_product_id = coalesce(p ->> 'product_id', store_product_id),
      store_original_id = case when v_source <> 'stripe' then p ->> 'original_id' else store_original_id end,
      past_due_since = case when v_status = 'past_due' then case when status = 'past_due' then coalesce(past_due_since, now()) else now() end end,
      superseded_at = case when v_action = 'added' then null else superseded_at end,
      ended_reason = case when v_status in ('cancelled', 'expired') then coalesce(p ->> 'ended_reason', ended_reason, v_status) when v_action = 'added' then null else ended_reason end,
      refund_cents = case when v_action = 'added' then null else refund_cents end,
      updated_at = now()
    where id = c.id;
  end if;
  if v_action <> 'same' then
    insert into public.child_analysis_pro_history (entitlement_id, actor_id, action, status, until, detail)
    values (v_id, coalesce(i.buyer_id, c.buyer_id), v_action, v_status, v_end, jsonb_build_object('source', v_source, 'price_cents', p -> 'price_cents', 'double', v_double));
  end if;
  return jsonb_build_object('action', v_action, 'entitlement', v_id, 'double', v_double);
end;
$fn$;
revoke execute on function public.analysis_pro_record(jsonb) from public, anon, authenticated;
grant execute on function public.analysis_pro_record(jsonb) to service_role;

-- Analysis Pro given, not sold (Joey, or the service role for a suite:
-- scripts/_analysis-pro.mjs). p_kind 'player' | 'own'.
create or replace function public.comp_analysis_pro(p_kind text, p_id uuid, p_until timestamptz default null, p_reason text default null, p_on boolean default true)
returns boolean
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_academy uuid;
  v_id uuid;
begin
  if not (app_private.is_service_role() or (auth.uid() is not null and app_private.is_billing_admin())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_kind = 'player' then
    select academy_id into v_academy from public.players where id = p_id;
    if v_academy is null then
      raise exception 'no such child' using errcode = '22023';
    end if;
    select id into v_id from public.child_analysis_pro where player_id = p_id and source = 'comp';
  elsif p_kind = 'own' and exists (select 1 from public.family_children where id = p_id) then
    select id into v_id from public.child_analysis_pro where family_child_id = p_id and source = 'comp';
  else
    raise exception 'no such child' using errcode = '22023';
  end if;
  if coalesce(p_on, true) then
    if v_id is null then
      insert into public.child_analysis_pro (player_id, academy_id, family_child_id, buyer_id, source, status, current_period_end, comp_reason)
      values (case when p_kind = 'player' then p_id end, v_academy, case when p_kind = 'own' then p_id end, auth.uid(), 'comp', 'active', p_until, left(p_reason, 200))
      returning id into v_id;
    else
      update public.child_analysis_pro set status = 'active', current_period_end = p_until, comp_reason = left(p_reason, 200), ended_reason = null, updated_at = now() where id = v_id;
    end if;
    insert into public.child_analysis_pro_history (entitlement_id, actor_id, action, status, until, detail)
    values (v_id, auth.uid(), 'comped', 'active', p_until, jsonb_build_object('reason', p_reason));
    return true;
  end if;
  if v_id is not null then
    update public.child_analysis_pro set status = 'cancelled', ended_reason = 'comp_ended', updated_at = now() where id = v_id;
    insert into public.child_analysis_pro_history (entitlement_id, actor_id, action, status, detail)
    values (v_id, auth.uid(), 'comp_ended', 'cancelled', jsonb_build_object('reason', p_reason));
  end if;
  return false;
end;
$fn$;
revoke execute on function public.comp_analysis_pro(text, uuid, timestamptz, text, boolean) from public, anon;
grant execute on function public.comp_analysis_pro(text, uuid, timestamptz, text, boolean) to authenticated, service_role;

-- ============================================================ no double paying

-- A web subscription ended by the server because the child's team now has
-- Coach Pro: cancelled at Stripe and refunded pro rata (lib/analysis-pro/
-- jobs.ts did both, then calls this). The buyer is told, once.
create or replace function public.analysis_pro_ended(p_entitlement uuid, p_refund_cents integer, p_reason text default 'team_has_coach_pro')
returns boolean
language plpgsql volatile security definer set search_path = public as $fn$
declare
  c public.child_analysis_pro;
begin
  if not app_private.is_service_role() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into c from public.child_analysis_pro where id = p_entitlement;
  if c.id is null then
    return false;
  end if;
  update public.child_analysis_pro
     set status = 'cancelled', cancel_at_period_end = false, ended_reason = p_reason, refund_cents = greatest(coalesce(p_refund_cents, 0), 0),
         past_due_since = null, updated_at = now()
   where id = c.id;
  insert into public.child_analysis_pro_history (entitlement_id, actor_id, action, status, until, detail)
  values (c.id, null, 'ended', 'cancelled', now(), jsonb_build_object('reason', p_reason, 'refund_cents', p_refund_cents));
  if p_reason = 'team_has_coach_pro' then
    perform app_private.analysis_pro_tell(c.buyer_id, c.academy_id,
      'Analysis Pro is now free for your child',
      'Your child''s team now has Coach Pro, so Analysis Pro is included. Your subscription has ended'
        || case when coalesce(p_refund_cents, 0) > 0 then ' and $' || to_char(p_refund_cents / 100.0, 'FM999990.00') || ' for the unused time has been refunded to your card.' else '. Nothing more will be charged.' end,
      'analysis_pro_ended:' || c.id || ':' || to_char(now(), 'YYYYMMDD'));
  end if;
  return true;
end;
$fn$;
revoke execute on function public.analysis_pro_ended(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.analysis_pro_ended(uuid, integer, text) to service_role;

-- A team gets Coach Pro: every child in it who has a PAID entitlement stops
-- paying twice. A web subscription is queued to be cancelled and refunded
-- pro rata (the server does it: the database cannot call Stripe). An Apple or
-- Google subscription cannot be cancelled by us: its buyer is told how to
-- cancel it, once. A comp is left alone. The child loses nothing either way —
-- analysis_pro_for is true through the team from this moment.
create or replace function app_private.analysis_pro_superseded()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  c public.child_analysis_pro;
begin
  if not app_private.coach_pro_on(new.team_id) then
    return new;
  end if;
  for c in
    select x.* from public.child_analysis_pro x
      join public.players p on p.id = x.player_id
     where p.team_id = new.team_id and x.source in ('stripe', 'apple', 'google') and x.status in ('active', 'past_due')
  loop
    if c.source = 'stripe' then
      insert into public.billing_jobs (kind, payload, dedupe_key)
      values ('end_analysis_pro', jsonb_build_object('entitlement', c.id, 'subscription', c.stripe_subscription_id, 'team_id', new.team_id, 'reason', 'team_has_coach_pro'),
              'end_analysis_pro:' || c.id || ':' || coalesce(c.stripe_subscription_id, ''))
      on conflict (dedupe_key) do nothing;
    elsif c.superseded_at is null then
      update public.child_analysis_pro set superseded_at = now(), updated_at = now() where id = c.id;
      insert into public.child_analysis_pro_history (entitlement_id, action, status, until, detail)
      values (c.id, 'superseded', c.status, c.current_period_end, jsonb_build_object('team_id', new.team_id, 'source', c.source));
      perform app_private.analysis_pro_tell(c.buyer_id, c.academy_id,
        'Analysis Pro is now free for your child',
        'Your child''s team now has Coach Pro, so Analysis Pro is included and you no longer need to pay for it. We cannot cancel a subscription bought in an app for you: '
          || case c.source when 'apple' then 'on your iPhone open Settings, tap your name, then Subscriptions, choose Squadroom and Cancel Subscription.'
                           else 'in the Google Play app tap your picture, then Payments & subscriptions, Subscriptions, choose Squadroom and Cancel subscription.' end,
        'analysis_pro_superseded:' || c.id);
    end if;
  end loop;
  return new;
end;
$fn$;
revoke execute on function app_private.analysis_pro_superseded() from public, anon, authenticated;
drop trigger if exists team_coach_pro_supersedes_analysis_pro on public.team_coach_pro;
create trigger team_coach_pro_supersedes_analysis_pro after insert or update on public.team_coach_pro
  for each row execute function app_private.analysis_pro_superseded();

-- A child who moves INTO a team that has Coach Pro is the same case.
create or replace function app_private.analysis_pro_superseded_by_move()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if new.team_id is not null and new.team_id is distinct from old.team_id and app_private.coach_pro_on(new.team_id)
     and exists (select 1 from public.child_analysis_pro x where x.player_id = new.id and x.source <> 'comp' and x.status in ('active', 'past_due')) then
    -- Touch the team's row: its trigger does the rest for every child, idempotently.
    update public.team_coach_pro set updated_at = now() where team_id = new.team_id;
  end if;
  return new;
end;
$fn$;
revoke execute on function app_private.analysis_pro_superseded_by_move() from public, anon, authenticated;
drop trigger if exists players_analysis_pro_superseded on public.players;
create trigger players_analysis_pro_superseded after update of team_id on public.players
  for each row execute function app_private.analysis_pro_superseded_by_move();

-- A child or an own child that is deleted while a web subscription runs:
-- the subscription is queued to be cancelled (no refund is worked out: the
-- family removed the child). The queue row outlives the child.
create or replace function app_private.analysis_pro_child_gone()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if old.source = 'stripe' and old.stripe_subscription_id is not null and old.status in ('active', 'past_due') then
    insert into public.billing_jobs (kind, payload, dedupe_key)
    values ('cancel_analysis_pro', jsonb_build_object('subscription', old.stripe_subscription_id, 'reason', 'child_removed'),
            'cancel_analysis_pro:' || old.stripe_subscription_id)
    on conflict (dedupe_key) do nothing;
  end if;
  return old;
end;
$fn$;
revoke execute on function app_private.analysis_pro_child_gone() from public, anon, authenticated;
drop trigger if exists child_analysis_pro_gone on public.child_analysis_pro;
create trigger child_analysis_pro_gone before delete on public.child_analysis_pro
  for each row execute function app_private.analysis_pro_child_gone();

-- ================================================== what it unlocks: the club's record

-- A child's own numbers from the club's games: minutes, goals, assists,
-- cards, game by game and added up — this season (the calendar year) and
-- all time. For the child's guardian, when the child has Analysis Pro
-- either way. Nothing here was shown to a family before: nothing is taken
-- away from anyone who does not have it.
create or replace function public.child_analysis(p_player uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  pl public.players;
  v_games jsonb;
begin
  select * into pl from public.players where id = p_player;
  if pl.id is null or auth.uid() is null or not app_private.is_guardian_of(p_player) then
    return null;
  end if;
  if not app_private.analysis_pro_for(p_player) then
    return jsonb_build_object('on', false, 'name', split_part(pl.full_name, ' ', 1), 'pro', app_private.analysis_pro_summary('player', p_player));
  end if;
  select coalesce(jsonb_agg(g order by (g ->> 'starts_at') desc), '[]'::jsonb) into v_games from (
    select jsonb_build_object(
             'event', e.id, 'starts_at', e.starts_at, 'opponent', e.opponent,
             'score', case when (e.fixture_id is not null or app_private.scores_shown(e.team_id)) and e.our_score is not null
                           then jsonb_build_object('ours', e.our_score, 'theirs', e.their_score) end,
             'minutes', s.minutes, 'goals', coalesce(s.goals, 0), 'assists', coalesce(s.assists, 0),
             'yellow', (select count(*) from public.event_ticker k where k.event_id = e.id and k.player_id = p_player and k.kind = 'yellow' and k.undone_at is null),
             'red', (select count(*) from public.event_ticker k where k.event_id = e.id and k.player_id = p_player and k.kind = 'red' and k.undone_at is null),
             'timeline', exists (select 1 from public.event_ticker k where k.event_id = e.id and k.undone_at is null)) as g
      from public.events e
      left join public.event_player_stats s on s.event_id = e.id and s.player_id = p_player
     where e.academy_id = pl.academy_id and e.team_id = pl.team_id and e.type = 'match' and e.cancelled_at is null
       and e.starts_at < now()
       and (s.player_id is not null or exists (select 1 from public.event_ticker k where k.event_id = e.id and k.undone_at is null))
     order by e.starts_at desc limit 80) q;
  return jsonb_build_object(
    'on', true, 'name', split_part(pl.full_name, ' ', 1), 'pro', app_private.analysis_pro_summary('player', p_player),
    'team', (select t.name from public.teams t where t.id = pl.team_id),
    'games', v_games,
    'season', (select jsonb_build_object('games', count(*), 'minutes', coalesce(sum((g ->> 'minutes')::int), 0), 'goals', coalesce(sum((g ->> 'goals')::int), 0),
                        'assists', coalesce(sum((g ->> 'assists')::int), 0), 'yellow', coalesce(sum((g ->> 'yellow')::int), 0), 'red', coalesce(sum((g ->> 'red')::int), 0))
                 from jsonb_array_elements(v_games) g where (g ->> 'starts_at')::timestamptz >= date_trunc('year', now())),
    'career', (select jsonb_build_object('games', count(*), 'minutes', coalesce(sum(s.minutes), 0), 'goals', coalesce(sum(s.goals), 0), 'assists', coalesce(sum(s.assists), 0))
                 from public.event_player_stats s where s.player_id = p_player));
end;
$fn$;
revoke execute on function public.child_analysis(uuid) from public, anon;
grant execute on function public.child_analysis(uuid) to authenticated;

-- One game's timeline for one child: the game's own moments (kick-off, the
-- goals with the running score where scores are shown, the breaks, full
-- time) and THIS child's — a goal or assist of theirs, a card, coming on and
-- going off. No other child's name or id is in it. The substitutions come
-- from the match board, read only where app_private.board_readable says so.
create or replace function public.child_game_timeline(p_event uuid, p_player uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  e public.events;
  v_show boolean;
  v_board boolean;
begin
  select * into e from public.events where id = p_event;
  if e.id is null or auth.uid() is null or not app_private.is_guardian_of(p_player)
     or not exists (select 1 from public.players p where p.id = p_player and p.team_id = e.team_id) then
    raise exception 'that game is another squad''s' using errcode = '42501';
  end if;
  if not app_private.analysis_pro_for(p_player) then
    raise exception 'Analysis Pro is not on for this child' using errcode = '42501';
  end if;
  v_show := e.fixture_id is not null or app_private.scores_shown(e.team_id);
  v_board := app_private.board_readable(p_event, p_player);
  return (
    with rows as (
      select k.kind, k.minute, k.stoppage, k.period, k.created_at, k.detail, k.player_id, k.assist_id,
             coalesce(k.client_id, k.id)::text collate "C" as ord
        from public.event_ticker k where k.event_id = p_event and k.undone_at is null
    ), scored as (
      select r.*,
             count(*) filter (where r.kind = 'goal_for') over w as ours,
             count(*) filter (where r.kind = 'goal_against') over w as theirs
        from rows r window w as (order by r.created_at, r.ord)
    )
    select jsonb_build_object(
      'opponent', e.opponent, 'starts_at', e.starts_at, 'scores_shown', v_show,
      'moments', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'kind', s.kind, 'minute', s.minute, 'stoppage', s.stoppage, 'period', s.period,
                 'ours', case when v_show then s.ours end, 'theirs', case when v_show then s.theirs end,
                 'mine', case when s.kind = 'goal_for' and s.player_id = p_player then 'scored'
                              when s.kind = 'goal_for' and s.assist_id = p_player then 'assisted'
                              when s.kind in ('yellow', 'red', 'blue') and s.player_id = p_player then 'card'
                              when s.kind = 'sub' and s.detail ->> 'on' = p_player::text then 'on'
                              when s.kind = 'sub' and s.detail ->> 'off' = p_player::text then 'off' end)
               order by s.created_at, s.ord)
          from scored s
         where s.kind in ('kick_off', 'goal_for', 'goal_against', 'half_time', 'full_time')
            or (v_board and s.kind in ('period_start', 'period_end'))
            or (s.kind in ('yellow', 'red') and s.player_id = p_player)
            or (v_board and s.kind = 'blue' and s.player_id = p_player)
            or (v_board and s.kind = 'sub' and (s.detail ->> 'on' = p_player::text or s.detail ->> 'off' = p_player::text))), '[]'::jsonb)));
end;
$fn$;
revoke execute on function public.child_game_timeline(uuid, uuid) from public, anon;
grant execute on function public.child_game_timeline(uuid, uuid) to authenticated;

-- ================================================ what it unlocks: the family's own log

-- "My child's games": a parent's own record of a game — typed in afterwards,
-- or logged live from the sideline. For a club's player they are a guardian
-- of, or their own child at a club that is not on Squadroom. The family's
-- alone: no club reads it, and nothing in it is a club's data.
create table if not exists public.family_games (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references public.profiles(id) on delete cascade,
  player_id       uuid,
  academy_id      uuid,
  family_child_id uuid references public.family_children(id) on delete cascade,
  opponent        text not null check (char_length(btrim(opponent)) between 1 and 80),
  played_on       date not null,
  periods         smallint not null default 2 check (periods in (2, 4)),
  period_minutes  smallint not null default 25 check (period_minutes between 5 and 60),
  minutes         smallint check (minutes is null or minutes between 0 and 200),
  goals           smallint not null default 0 check (goals between 0 and 30),
  assists         smallint not null default 0 check (assists between 0 and 30),
  our_score       smallint check (our_score is null or our_score between 0 and 99),
  their_score     smallint check (their_score is null or their_score between 0 and 99),
  notes           text check (notes is null or char_length(notes) <= 1000),
  -- typed: entered afterwards. live: being logged. finished: logged live, full time tapped.
  state           text not null default 'typed' check (state in ('typed', 'live', 'finished')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint family_games_one_child check ((player_id is not null)::int + (family_child_id is not null)::int = 1),
  constraint family_games_player_fk foreign key (player_id, academy_id)
    references public.players (id, academy_id) on delete cascade
);
create index if not exists family_games_owner_idx on public.family_games (owner_id, played_on desc);
alter table public.family_games enable row level security;
revoke all on public.family_games from anon, authenticated;
drop policy if exists family_games_server_only on public.family_games;
create policy family_games_server_only on public.family_games
  as restrictive for all to anon, authenticated using (false) with check (false);

-- The live log's rows: the same shape as the match board's stream (0453), so
-- the phone works the clock and the child's minutes out with the board's own
-- derive(). `mine`: the child did it (scored, was carded); `assist_mine`: the
-- child made the goal. The only player in this stream is the family's child.
create table if not exists public.family_game_events (
  id          uuid primary key default gen_random_uuid(),
  game_id     uuid not null references public.family_games(id) on delete cascade,
  client_id   uuid not null,
  kind        text not null check (kind in ('kick_off', 'half_time', 'period_end', 'period_start', 'full_time', 'pause', 'resume',
                                            'goal_for', 'goal_against', 'yellow', 'red', 'sub', 'note')),
  at          timestamptz not null,
  period      smallint,
  minute      smallint,
  mine        boolean not null default false,
  assist_mine boolean not null default false,
  detail      jsonb not null default '{}'::jsonb,
  undone_at   timestamptz,
  created_at  timestamptz not null default now(),
  unique (game_id, client_id)
);
create index if not exists family_game_events_game_idx on public.family_game_events (game_id, at);
alter table public.family_game_events enable row level security;
revoke all on public.family_game_events from anon, authenticated;
drop policy if exists family_game_events_server_only on public.family_game_events;
create policy family_game_events_server_only on public.family_game_events
  as restrictive for all to anon, authenticated using (false) with check (false);

-- May the caller LOG for this child now: it is their child, and the child
-- has Analysis Pro. (Reading what they already logged never needs it.)
create or replace function app_private.may_log_for(p_kind text, p_id uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select auth.uid() is not null and case p_kind
    when 'player' then app_private.is_guardian_of(p_id) and app_private.analysis_pro_for(p_id)
    when 'own' then exists (select 1 from public.family_children f where f.id = p_id and f.owner_id = auth.uid()) and app_private.family_child_entitled(p_id)
    else false end;
$fn$;
revoke execute on function app_private.may_log_for(text, uuid) from public, anon;
grant execute on function app_private.may_log_for(text, uuid) to authenticated;

-- A child's games as the family logged them, with the totals. The caller's
-- own rows only. `may_log`: whether they can add another now.
create or replace function public.family_games_of(p_kind text, p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_mine boolean;
  v_games jsonb;
begin
  v_mine := auth.uid() is not null and case p_kind
    when 'player' then app_private.is_guardian_of(p_id)
    when 'own' then exists (select 1 from public.family_children f where f.id = p_id and f.owner_id = auth.uid())
    else false end;
  if not coalesce(v_mine, false) then
    return null;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'opponent', g.opponent, 'played_on', g.played_on, 'minutes', g.minutes, 'goals', g.goals,
           'assists', g.assists, 'our_score', g.our_score, 'their_score', g.their_score, 'notes', g.notes, 'state', g.state,
           'periods', g.periods, 'period_minutes', g.period_minutes) order by g.played_on desc, g.created_at desc), '[]'::jsonb)
    into v_games
    from public.family_games g
   where g.owner_id = auth.uid()
     and ((p_kind = 'player' and g.player_id = p_id) or (p_kind = 'own' and g.family_child_id = p_id));
  return jsonb_build_object(
    'may_log', app_private.may_log_for(p_kind, p_id),
    'pro', app_private.analysis_pro_summary(p_kind, p_id),
    'name', case p_kind when 'player' then (select split_part(p.full_name, ' ', 1) from public.players p where p.id = p_id)
                        else (select f.first_name from public.family_children f where f.id = p_id) end,
    'games', v_games,
    'totals', (select jsonb_build_object('games', count(*), 'minutes', coalesce(sum((g ->> 'minutes')::int), 0),
                        'goals', coalesce(sum((g ->> 'goals')::int), 0), 'assists', coalesce(sum((g ->> 'assists')::int), 0))
                 from jsonb_array_elements(v_games) g where g ->> 'state' <> 'live'));
end;
$fn$;
revoke execute on function public.family_games_of(text, uuid) from public, anon;
grant execute on function public.family_games_of(text, uuid) to authenticated;

-- Save a game: a new one, or a change to one of the caller's own (p ->> 'id').
-- { id?, opponent, played_on, minutes, goals, assists, our_score, their_score,
--   notes, state, periods, period_minutes }
create or replace function public.log_family_game(p_kind text, p_id uuid, p jsonb)
returns uuid
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_id uuid := (p ->> 'id')::uuid;
  v_academy uuid;
begin
  if not app_private.may_log_for(p_kind, p_id) then
    raise exception 'Analysis Pro is not on for this child' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p ->> 'opponent', ''))) not between 1 and 80 or (p ->> 'played_on') is null then
    raise exception 'Who they played, and the day.' using errcode = '22023';
  end if;
  if (p ->> 'played_on')::date > current_date + 1 or (p ->> 'played_on')::date < current_date - 3650 then
    raise exception 'That date is not a game that has been played.' using errcode = '22023';
  end if;
  if v_id is not null then
    update public.family_games set
      opponent = btrim(p ->> 'opponent'), played_on = (p ->> 'played_on')::date,
      minutes = (p ->> 'minutes')::smallint, goals = coalesce((p ->> 'goals')::smallint, 0), assists = coalesce((p ->> 'assists')::smallint, 0),
      our_score = (p ->> 'our_score')::smallint, their_score = (p ->> 'their_score')::smallint,
      notes = left(nullif(btrim(coalesce(p ->> 'notes', '')), ''), 1000),
      state = case when p ->> 'state' in ('typed', 'live', 'finished') then p ->> 'state' else state end,
      updated_at = now()
    where id = v_id and owner_id = auth.uid()
      and ((p_kind = 'player' and player_id = p_id) or (p_kind = 'own' and family_child_id = p_id));
    if not found then
      raise exception 'That is not a game of yours.' using errcode = '42501';
    end if;
    return v_id;
  end if;
  if (select count(*) from public.family_games where owner_id = auth.uid()) >= 2000 then
    raise exception 'That is as many games as one account keeps.' using errcode = '22023';
  end if;
  if p_kind = 'player' then
    select academy_id into v_academy from public.players where id = p_id;
  end if;
  insert into public.family_games (owner_id, player_id, academy_id, family_child_id, opponent, played_on, periods, period_minutes,
    minutes, goals, assists, our_score, their_score, notes, state)
  values (auth.uid(), case when p_kind = 'player' then p_id end, v_academy, case when p_kind = 'own' then p_id end,
    btrim(p ->> 'opponent'), (p ->> 'played_on')::date, coalesce((p ->> 'periods')::smallint, 2), coalesce((p ->> 'period_minutes')::smallint, 25),
    (p ->> 'minutes')::smallint, coalesce((p ->> 'goals')::smallint, 0), coalesce((p ->> 'assists')::smallint, 0),
    (p ->> 'our_score')::smallint, (p ->> 'their_score')::smallint, left(nullif(btrim(coalesce(p ->> 'notes', '')), ''), 1000),
    case when p ->> 'state' in ('typed', 'live', 'finished') then p ->> 'state' else 'typed' end)
  returning id into v_id;
  return v_id;
end;
$fn$;
revoke execute on function public.log_family_game(text, uuid, jsonb) from public, anon;
grant execute on function public.log_family_game(text, uuid, jsonb) to authenticated;

create or replace function public.delete_family_game(p_game uuid)
returns boolean
language plpgsql volatile security definer set search_path = public as $fn$
begin
  delete from public.family_games where id = p_game and owner_id = auth.uid();
  if not found then
    raise exception 'That is not a game of yours.' using errcode = '42501';
  end if;
  return true;
end;
$fn$;
revoke execute on function public.delete_family_game(uuid) from public, anon;
grant execute on function public.delete_family_game(uuid) to authenticated;

-- One game with its live rows, for the logger. The owner's only.
create or replace function public.family_game(p_game uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  g public.family_games;
begin
  select * into g from public.family_games where id = p_game and owner_id = auth.uid();
  if g.id is null or auth.uid() is null then
    return null;
  end if;
  return jsonb_build_object(
    'game', to_jsonb(g) - 'owner_id' - 'academy_id',
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', k.client_id, 'kind', k.kind, 'at', k.at, 'period', k.period, 'minute', k.minute,
                                 'mine', k.mine, 'assist_mine', k.assist_mine, 'detail', k.detail, 'undone', k.undone_at is not null)
                               order by k.at, k.client_id::text collate "C")
                          from public.family_game_events k where k.game_id = g.id), '[]'::jsonb));
end;
$fn$;
revoke execute on function public.family_game(uuid) from public, anon;
grant execute on function public.family_game(uuid) to authenticated;

-- A tap on the sideline. `client_id` is made on the phone: sent twice is one
-- row (the phone may have had no signal the first time it thought it sent).
create or replace function public.family_game_event(p_game uuid, p_client_id uuid, p_kind text, p_at timestamptz,
  p_period smallint default null, p_minute smallint default null, p_mine boolean default false, p_assist_mine boolean default false, p_detail jsonb default '{}'::jsonb)
returns boolean
language plpgsql volatile security definer set search_path = public as $fn$
declare
  g public.family_games;
begin
  select * into g from public.family_games where id = p_game and owner_id = auth.uid();
  if g.id is null or auth.uid() is null then
    raise exception 'That is not a game of yours.' using errcode = '42501';
  end if;
  if not app_private.may_log_for(case when g.player_id is not null then 'player' else 'own' end, coalesce(g.player_id, g.family_child_id)) then
    raise exception 'Analysis Pro is not on for this child' using errcode = '42501';
  end if;
  if p_at > now() + interval '10 minutes' or p_at < now() - interval '3 days' then
    raise exception 'That time is not now.' using errcode = '22023';
  end if;
  if (select count(*) from public.family_game_events where game_id = p_game) >= 400 then
    raise exception 'That is as much as one game holds.' using errcode = '22023';
  end if;
  insert into public.family_game_events (game_id, client_id, kind, at, period, minute, mine, assist_mine, detail)
  values (p_game, p_client_id, p_kind, p_at, p_period, p_minute, coalesce(p_mine, false), coalesce(p_assist_mine, false), coalesce(p_detail, '{}'::jsonb))
  on conflict (game_id, client_id) do nothing;
  if p_kind = 'kick_off' then
    update public.family_games set state = 'live', updated_at = now() where id = p_game and state = 'typed';
  end if;
  return true;
end;
$fn$;
revoke execute on function public.family_game_event(uuid, uuid, text, timestamptz, smallint, smallint, boolean, boolean, jsonb) from public, anon;
grant execute on function public.family_game_event(uuid, uuid, text, timestamptz, smallint, smallint, boolean, boolean, jsonb) to authenticated;

-- Undo: the last standing row only, kept and counted in nothing.
create or replace function public.family_game_undo(p_game uuid, p_client_id uuid)
returns boolean
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_last uuid;
begin
  if auth.uid() is null or not exists (select 1 from public.family_games where id = p_game and owner_id = auth.uid()) then
    raise exception 'That is not a game of yours.' using errcode = '42501';
  end if;
  select k.client_id into v_last from public.family_game_events k
   where k.game_id = p_game and k.undone_at is null order by k.at desc, k.client_id::text collate "C" desc limit 1;
  if v_last is distinct from p_client_id then
    return false;
  end if;
  update public.family_game_events set undone_at = now() where game_id = p_game and client_id = p_client_id;
  return true;
end;
$fn$;
revoke execute on function public.family_game_undo(uuid, uuid) from public, anon;
grant execute on function public.family_game_undo(uuid, uuid) to authenticated;

-- ============================================================ Joey's page

-- 0520's stand-in, made real: Analysis Pro bought by parents, by shop, and
-- what the stores keep of it. Money is what the subscriptions that are live
-- today bill in a month (a season's price as a twelfth), GST included.
create or replace function app_private.analysis_pro_split()
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v jsonb;
  v_apple int := coalesce((app_private.platform_setting('store_fee_apple_bps') #>> '{}')::int, 1500);
  v_google int := coalesce((app_private.platform_setting('store_fee_google_bps') #>> '{}')::int, 1500);
begin
  select jsonb_object_agg(s.source, jsonb_build_object(
           'subscribers', (select count(*) from public.child_analysis_pro c where c.source = s.source and c.status = 'active' and app_private.entitlement_live(c)),
           'mrr_cents', coalesce((select sum(round(coalesce(c.price_cents, 0) / case when c.plan = 'season' then 12.0 else 1.0 end))
                                    from public.child_analysis_pro c where c.source = s.source and c.status = 'active' and app_private.entitlement_live(c)), 0)::int,
           'refunded_cents', coalesce((select sum(c.refund_cents) from public.child_analysis_pro c where c.source = s.source), 0)::int))
    into v from (values ('stripe'), ('apple'), ('google')) s(source);
  return jsonb_build_object(
    'parents', jsonb_build_object(
      'web', v -> 'stripe', 'apple', v -> 'apple', 'google', v -> 'google',
      'comp', (select count(*)::int from public.child_analysis_pro c where c.source = 'comp' and app_private.entitlement_live(c)),
      'mrr_cents', (v -> 'stripe' ->> 'mrr_cents')::int + (v -> 'apple' ->> 'mrr_cents')::int + (v -> 'google' ->> 'mrr_cents')::int),
    'store_fees', jsonb_build_object(
      'apple_cents', round((v -> 'apple' ->> 'mrr_cents')::int * v_apple / 10000.0)::int,
      'google_cents', round((v -> 'google' ->> 'mrr_cents')::int * v_google / 10000.0)::int,
      'apple_bps', v_apple, 'google_bps', v_google,
      'placeholder', coalesce(app_private.platform_setting('store_fee_placeholder') = 'true'::jsonb, true)));
end;
$fn$;
revoke execute on function app_private.analysis_pro_split() from public, anon, authenticated;
