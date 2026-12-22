-- 0477 — training load (hiro item 33; Joey, 20 Dec 2026).
--
-- "Training load: RPE 1–10 after sessions, load per player and squad,
--  warnings."
--
-- After a training or a game somebody says how hard it was for a player, 1
-- to 10 (RPE, the rate of perceived effort): the player themself where they
-- have their own login (13 and over), a parent, or the coach for the squad.
--   load = RPE × minutes
-- where the minutes are the session's length, or for a game the minutes the
-- match board gave that player when it kept them.
--
-- From that: a week's load per player and per squad, and the last 7 days
-- against the weekly average of the last 28 (the "acute:chronic" ratio),
-- turned into three plain flags — a spike, a big drop, nothing logged. They
-- are a GUIDE for a coach to look twice, and the screens say so. Nothing
-- here is medical advice.
--
-- `log_rpe(event, player, rpe)` is the one door for a person logging one
-- answer (a teen's Home calls it too). The table is closed to every browser.
-- Gate: the club's switch `training_load` AND the team's Coach Pro. A
-- family's read goes through `app_private.family_may_read` (0471).

create table if not exists public.training_loads (
  event_id    uuid not null,
  player_id   uuid not null,
  academy_id  uuid not null references public.academies(id) on delete cascade,
  team_id     uuid not null,
  rpe         smallint not null check (rpe between 1 and 10),
  minutes     integer not null check (minutes between 1 and 300),
  load        integer generated always as (rpe * minutes) stored,
  -- When the session was, kept here so a week is one index scan.
  session_at  timestamptz not null,
  logged_by   uuid references public.profiles(id) on delete set null,
  logged_as   text not null check (logged_as in ('player', 'family', 'coach')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (event_id, player_id),
  foreign key (event_id, academy_id) references public.events(id, academy_id) on delete cascade,
  foreign key (player_id, academy_id) references public.players(id, academy_id) on delete cascade
);
create index if not exists training_loads_player_idx on public.training_loads (player_id, session_at desc);
create index if not exists training_loads_team_idx on public.training_loads (team_id, session_at desc);

alter table public.training_loads enable row level security;
revoke all on public.training_loads from anon, authenticated;
drop policy if exists training_loads_functions_only on public.training_loads;
create policy training_loads_functions_only on public.training_loads
  as restrictive for all to anon, authenticated using (false) with check (false);

-- The minutes a session counts for a player.
create or replace function app_private.load_minutes(e public.events, p_player uuid)
returns integer
language sql stable security definer set search_path = public as $fn$
  select greatest(1, least(300, coalesce(
    -- A game the board kept minutes for: the player's own.
    case when e.type in ('match', 'tournament') then
      (select nullif(s.minutes, 0) from public.event_player_stats s where s.event_id = e.id and s.player_id = p_player) end,
    (extract(epoch from (e.ends_at - e.starts_at)) / 60)::integer,
    60)));
$fn$;
revoke execute on function app_private.load_minutes(public.events, uuid) from public, anon, authenticated;

-- One answer written. Who is asking has been checked by the caller.
create or replace function app_private.write_rpe(e public.events, p_player uuid, p_rpe integer, p_as text)
returns integer
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_min  integer;
begin
  if p_rpe is null or p_rpe < 1 or p_rpe > 10 then
    raise exception 'effort is 1 (very easy) to 10 (as hard as it gets)' using errcode = '22023';
  end if;
  if not exists (select 1 from public.players pl where pl.id = p_player and pl.team_id = e.team_id) then
    raise exception 'that player is not on this squad' using errcode = '22023';
  end if;
  v_min := app_private.load_minutes(e, p_player);
  insert into public.training_loads (event_id, player_id, academy_id, team_id, rpe, minutes, session_at, logged_by, logged_as)
  values (e.id, p_player, e.academy_id, e.team_id, p_rpe, v_min, e.starts_at, auth.uid(), p_as)
  on conflict (event_id, player_id) do update
    set rpe = excluded.rpe, minutes = excluded.minutes, logged_by = excluded.logged_by, logged_as = excluded.logged_as, updated_at = now();
  return p_rpe * v_min;
end;
$fn$;
revoke execute on function app_private.write_rpe(public.events, uuid, integer, text) from public, anon, authenticated;

-- A session effort can be logged for: a training or a game of a squad with
-- the feature, that has started, in the last two weeks.
create or replace function app_private.load_event_row(p_event uuid)
returns public.events
language plpgsql stable security definer set search_path = public as $fn$
declare
  e public.events;
begin
  select * into e from public.events where id = p_event;
  if e.id is null or e.team_id is null or auth.uid() is null then
    raise exception 'that session is another squad''s' using errcode = '42501';
  end if;
  if not coalesce(app_private.pro_feature_on(e.team_id, 'training_load'), false) then
    raise exception 'Coach Pro is not on for this team' using errcode = '42501';
  end if;
  if e.type::text not in ('training', 'match', 'tournament') or e.cancelled_at is not null then
    raise exception 'effort is logged after a training or a game that went ahead' using errcode = '22023';
  end if;
  if e.starts_at > now() then
    raise exception 'that session has not happened yet' using errcode = '22023';
  end if;
  if e.starts_at < now() - interval '14 days' then
    raise exception 'that session was more than two weeks ago' using errcode = '22023';
  end if;
  return e;
end;
$fn$;
revoke execute on function app_private.load_event_row(uuid) from public, anon, authenticated;

-- THE ONE DOOR for one answer: the player (their own login), their parent,
-- or the squad's coach.
create or replace function public.log_rpe(p_event uuid, p_player uuid, p_rpe integer)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  e      public.events;
  v_as   text;
  v_load integer;
begin
  select * into e from public.events where id = p_event;
  if e.id is null or auth.uid() is null then
    raise exception 'that session is another squad''s' using errcode = '42501';
  end if;
  v_as := case when exists (select 1 from public.players pl where pl.id = p_player and pl.profile_id = auth.uid()) then 'player'
               when coalesce(app_private.is_guardian_of(p_player), false) then 'family'
               when e.team_id is not null and coalesce(app_private.is_team_coach(e.team_id), false) then 'coach' end;
  if v_as is null then
    raise exception 'effort is logged by the player, their parent or their coach' using errcode = '42501';
  end if;
  e := app_private.load_event_row(p_event);
  v_load := app_private.write_rpe(e, p_player, p_rpe, v_as);
  return jsonb_build_object('ok', true, 'rpe', p_rpe, 'load', v_load, 'as', v_as);
end;
$fn$;
revoke execute on function public.log_rpe(uuid, uuid, integer) from public, anon;
grant execute on function public.log_rpe(uuid, uuid, integer) to authenticated;

-- The coach, for the squad: [{ player, rpe }]; a null rpe removes that answer.
create or replace function public.log_squad_rpe(p_event uuid, p_entries jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  e   public.events;
  v_r jsonb;
  v_n integer := 0;
begin
  select * into e from public.events where id = p_event;
  if e.id is null or e.team_id is null or auth.uid() is null or not coalesce(app_private.is_team_coach(e.team_id), false) then
    raise exception 'only the squad''s coach or manager logs effort for the squad' using errcode = '42501';
  end if;
  e := app_private.load_event_row(p_event);
  for v_r in select * from jsonb_array_elements(coalesce(p_entries, '[]'::jsonb)) loop
    if nullif(v_r ->> 'rpe', '') is null then
      delete from public.training_loads where event_id = e.id and player_id = (v_r ->> 'player')::uuid;
      continue;
    end if;
    perform app_private.write_rpe(e, (v_r ->> 'player')::uuid, (v_r ->> 'rpe')::integer, 'coach');
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'logged', v_n);
end;
$fn$;
revoke execute on function public.log_squad_rpe(uuid, jsonb) from public, anon;
grant execute on function public.log_squad_rpe(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- What a session's page shows: for the coach, the squad's answers; for a
-- family, its own children's.
-- ---------------------------------------------------------------------------
create or replace function public.event_rpe(p_event uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  e       public.events;
  v_coach boolean;
begin
  select * into e from public.events where id = p_event;
  if e.id is null or e.team_id is null or auth.uid() is null then
    raise exception 'that session is another squad''s' using errcode = '42501';
  end if;
  v_coach := coalesce(app_private.is_team_coach(e.team_id), false);
  if not v_coach and not exists (select 1 from public.players pl where pl.team_id = e.team_id and app_private.is_guardian_of(pl.id)) then
    raise exception 'that session is another squad''s' using errcode = '42501';
  end if;
  if not coalesce(app_private.pro_feature_on(e.team_id, 'training_load'), false) then
    if v_coach then raise exception 'Coach Pro is not on for this team' using errcode = '42501'; end if;
    return jsonb_build_object('open', false, 'players', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'coach', v_coach,
    'open', e.type::text in ('training', 'match', 'tournament') and e.cancelled_at is null and e.starts_at <= now() and e.starts_at >= now() - interval '14 days',
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', pl.id, 'name', case when v_coach then pl.full_name else coalesce(nullif(btrim(pl.preferred_name), ''), split_part(pl.full_name, ' ', 1)) end,
               'rpe', l.rpe, 'minutes', coalesce(l.minutes, app_private.load_minutes(e, pl.id)), 'load', l.load, 'as', l.logged_as) order by pl.full_name)
        from public.players pl
        left join public.training_loads l on l.event_id = e.id and l.player_id = pl.id
       where pl.team_id = e.team_id and (v_coach or app_private.is_guardian_of(pl.id))), '[]'::jsonb));
end;
$fn$;
revoke execute on function public.event_rpe(uuid) from public, anon;
grant execute on function public.event_rpe(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- A player's load: six weeks, the ratio and the flag.
-- ---------------------------------------------------------------------------
-- A week is Monday to Sunday in the club's timezone. `acute` is the last 7
-- days; `chronic` the average week of the last 28.
create or replace function app_private.load_summary(p_player uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_tz      text;
  v_acute   integer;
  v_chronic numeric;
  v_last    timestamptz;
  v_ratio   numeric;
  v_flag    text;
begin
  select coalesce(a.timezone, 'Australia/Sydney') into v_tz
    from public.players pl join public.academies a on a.id = pl.academy_id where pl.id = p_player;
  select coalesce(sum(l.load) filter (where l.session_at > now() - interval '7 days'), 0),
         coalesce(sum(l.load) filter (where l.session_at > now() - interval '28 days'), 0) / 4.0,
         max(l.session_at)
    into v_acute, v_chronic, v_last
    from public.training_loads l where l.player_id = p_player and l.session_at > now() - interval '28 days';
  v_ratio := case when v_chronic > 0 then round(v_acute / v_chronic, 2) end;
  v_flag := case when v_last is null or v_last < now() - interval '14 days' then 'nothing_logged'
                 when v_ratio is null then 'steady'
                 when v_ratio >= 1.5 then 'spike'
                 when v_ratio <= 0.5 then 'drop'
                 else 'steady' end;
  return jsonb_build_object(
    'acute', v_acute, 'chronic', round(v_chronic), 'ratio', v_ratio, 'flag', v_flag,
    'weeks', (
      select jsonb_agg(jsonb_build_object('week_of', w.d, 'load', coalesce(x.load, 0), 'sessions', coalesce(x.n, 0)) order by w.d)
        from (select (date_trunc('week', now() at time zone v_tz)::date - (7 * g))::date as d from generate_series(0, 5) g) w
        left join lateral (
          select sum(l.load) as load, count(*) as n from public.training_loads l
           where l.player_id = p_player and (l.session_at at time zone v_tz)::date >= w.d and (l.session_at at time zone v_tz)::date < w.d + 7) x on true));
end;
$fn$;
revoke execute on function app_private.load_summary(uuid) from public, anon, authenticated;

create or replace function public.player_load(p_player uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  pl public.players;
begin
  select * into pl from public.players where id = p_player;
  if pl.id is null or not (coalesce(app_private.staff_may_develop(p_player, 'training_load'), false) or coalesce(app_private.family_may_read(p_player, 'training_load'), false)) then
    raise exception 'that player''s training load is not yours to see' using errcode = '42501';
  end if;
  return app_private.load_summary(p_player) || jsonb_build_object(
    'first', coalesce(nullif(btrim(pl.preferred_name), ''), split_part(pl.full_name, ' ', 1)),
    'recent', coalesce((
      select jsonb_agg(x.j order by x.at desc) from (
        select jsonb_build_object('event_id', l.event_id, 'title', e.title, 'type', e.type, 'at', l.session_at, 'rpe', l.rpe, 'minutes', l.minutes, 'load', l.load) as j, l.session_at as at
          from public.training_loads l join public.events e on e.id = l.event_id
         where l.player_id = p_player order by l.session_at desc limit 8) x), '[]'::jsonb));
end;
$fn$;
revoke execute on function public.player_load(uuid) from public, anon;
grant execute on function public.player_load(uuid) to authenticated;

-- The squad, for its coach: each player's week and flag, and the squad's weeks.
create or replace function public.team_load(p_team uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  t    public.teams;
  v_tz text;
begin
  select * into t from public.teams where id = p_team;
  if t.id is null or auth.uid() is null or not coalesce(app_private.is_team_coach(p_team), false) then
    raise exception 'only the squad''s coach or manager sees its training load' using errcode = '42501';
  end if;
  if not coalesce(app_private.pro_feature_on(p_team, 'training_load'), false) then
    raise exception 'Coach Pro is not on for this team' using errcode = '42501';
  end if;
  select coalesce(a.timezone, 'Australia/Sydney') into v_tz from public.academies a where a.id = t.academy_id;
  return jsonb_build_object(
    'team', jsonb_build_object('id', t.id, 'name', t.name),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object('id', pl.id, 'name', pl.full_name) || app_private.load_summary(pl.id) order by pl.full_name)
        from public.players pl where pl.team_id = p_team), '[]'::jsonb),
    'weeks', (
      select jsonb_agg(jsonb_build_object('week_of', w.d, 'load', coalesce(x.load, 0), 'answers', coalesce(x.n, 0), 'players', coalesce(x.p, 0)) order by w.d)
        from (select (date_trunc('week', now() at time zone v_tz)::date - (7 * g))::date as d from generate_series(0, 5) g) w
        left join lateral (
          select sum(l.load) as load, count(*) as n, count(distinct l.player_id) as p from public.training_loads l
           where l.team_id = p_team and (l.session_at at time zone v_tz)::date >= w.d and (l.session_at at time zone v_tz)::date < w.d + 7) x on true),
    -- The squad's sessions of the last two weeks, with how many have answered.
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object('event_id', e.id, 'title', e.title, 'type', e.type, 'starts_at', e.starts_at,
               'answered', (select count(*) from public.training_loads l where l.event_id = e.id)) order by e.starts_at desc)
        from public.events e
       where e.team_id = p_team and e.type::text in ('training', 'match', 'tournament') and e.cancelled_at is null
         and e.starts_at <= now() and e.starts_at >= now() - interval '14 days'), '[]'::jsonb));
end;
$fn$;
revoke execute on function public.team_load(uuid) from public, anon;
grant execute on function public.team_load(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- The quiet prompt on Home: sessions of the last three days nobody has
-- answered for, for the caller's own children (or the caller, a player).
-- Empty unless the club added the feature and the team has Coach Pro.
-- ---------------------------------------------------------------------------
create or replace function public.my_rpe_prompts()
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select coalesce(jsonb_agg(jsonb_build_object(
           'event_id', e.id, 'player_id', pl.id, 'title', e.title, 'type', e.type, 'starts_at', e.starts_at,
           'first', coalesce(nullif(btrim(pl.preferred_name), ''), split_part(pl.full_name, ' ', 1)),
           'self', coalesce(pl.profile_id = auth.uid(), false)) order by e.starts_at desc), '[]'::jsonb)
    from public.players pl
    join public.events e on e.team_id = pl.team_id
   where auth.uid() is not null
     and (pl.profile_id = auth.uid() or exists (select 1 from public.player_guardians pg where pg.player_id = pl.id and pg.profile_id = auth.uid()))
     and e.type::text in ('training', 'match', 'tournament') and e.cancelled_at is null
     and e.starts_at <= now() and e.starts_at >= now() - interval '3 days'
     and app_private.pro_feature_on(pl.team_id, 'training_load')
     and not exists (select 1 from public.training_loads l where l.event_id = e.id and l.player_id = pl.id)
     -- Not a session the family said the child was not going to.
     and not exists (select 1 from public.event_rsvps r where r.event_id = e.id and r.player_id = pl.id and r.status::text = 'no');
$fn$;
revoke execute on function public.my_rpe_prompts() from public, anon;
grant execute on function public.my_rpe_prompts() to authenticated;
