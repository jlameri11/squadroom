-- 0385: season analysis for the committee (hiro item 16; switch
-- `season_analysis`).
--
-- hiro: "Season analysis for the committee: participation, attendance,
-- results, ladder positions, finals-chance outlook per team, with a
-- plain-English AI summary (staff only)."
--
-- What was there, in pieces: `academy_results` (0204/0251), attendance per
-- team (`attendance_summary`, 0099), the ladder (`app_private.ladder`,
-- 0158), Club health (0247).
--
-- What this adds: ONE read, `season_analysis(club, places)` — a row a squad
-- with numbers that each come from rows the club can open:
--
--   · participation — the roster, and the games and sessions held;
--   · attendance    — present or late over the register marks made (no
--                     figure where nobody marked one);
--   · results       — played, won, drawn, lost, goals — and nothing at all
--                     for an age group whose scores are not kept
--                     (`app_private.scores_shown`);
--   · the ladder    — position of how many, points, for each competition
--                     the squad is entered in that keeps a table;
--   · the finals outlook — ARITHMETIC, never a probability:
--       made      no other team can still reach this team's points in
--                 enough numbers to push it out;
--       in_place  inside the finals places now, not yet safe;
--       can       outside them, but its best possible total reaches the
--                 last finals place — with the wins that needs at least;
--       cannot    enough teams already have more points than this team can
--                 still reach;
--       missed    every game is played and it finished outside.
--     The number of finals places is read from the finals actually drawn
--     for the division (the ladder positions its fixtures are seeded from);
--     where none are drawn it is an ASSUMPTION the screen states and the
--     reader can change (`p_places`, default 4). Tie-breaks are not guessed:
--     "level on points" counts as reachable.
--
-- The summary in words is made from these numbers by rule in the app
-- (`lib/season-summary.ts`) with no API call. An optional "Rewrite with AI"
-- goes through `season_ai_take`, which counts and limits it (five a club a
-- day) — the limit is the database's, not a route's.
--
-- Who: the club's owners and admins, the President and the Secretary. No
-- name of a child or an adult is in the answer: squads and numbers only.

create table if not exists public.season_ai_rewrites (
  id         uuid primary key default gen_random_uuid(),
  academy_id uuid not null references public.academies(id) on delete cascade,
  profile_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists season_ai_rewrites_academy_idx on public.season_ai_rewrites (academy_id, created_at desc);
alter table public.season_ai_rewrites enable row level security;
revoke all on public.season_ai_rewrites from public, anon, authenticated;
drop policy if exists season_ai_rewrites_server_only on public.season_ai_rewrites;
create policy season_ai_rewrites_server_only on public.season_ai_rewrites
  as restrictive for all to anon, authenticated using (false) with check (false);

create or replace function app_private.may_see_season(p_academy uuid)
returns boolean
language plpgsql stable security definer set search_path = public as $fn$
begin
  return auth.uid() is not null
     and app_private.feature_on(p_academy, 'season_analysis')
     and (coalesce(app_private.is_academy_staff(p_academy), false)
       or coalesce(app_private.may_run_club(p_academy, 'club'), false));
end;
$fn$;
revoke execute on function app_private.may_see_season(uuid) from public, anon;

/**
 * Where one entry stands for the finals of its division. `p_assumed` is the
 * number of finals places to use where no finals have been drawn.
 */
create or replace function app_private.finals_outlook(p_competition uuid, p_division text, p_entry uuid, p_assumed integer)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_win     integer;
  v_places  integer;
  v_drawn   boolean;
  v_total   integer;
  v_left_all integer;
  v_me_id   uuid;
  v_pos     integer;
  v_points  integer;
  v_played  integer;
  v_left    integer;
  v_catch   integer;
  v_above   integer;
  v_cut     integer;
  v_state   text;
  v_needs   integer;
begin
  select points_win into v_win from app_private.division_rules(p_competition, p_division);
  v_win := greatest(coalesce(v_win, 3), 1);

  -- The finals places, from the draw: the ladder positions the division's finals are seeded from.
  select count(distinct src) into v_places
    from (select f.home_source as src from public.fixtures f
           where f.competition_id = p_competition and f.division = p_division and f.stage = 'final' and f.home_source like 'P:%'
          union
          select f.away_source from public.fixtures f
           where f.competition_id = p_competition and f.division = p_division and f.stage = 'final' and f.away_source like 'P:%') s;
  v_drawn := coalesce(v_places, 0) > 0;
  if not v_drawn then
    v_places := greatest(coalesce(p_assumed, 4), 1);
  end if;

  with rows_ as (
    select l.entry_id, l.ord::integer as pos, l.points, l.played,
           (select count(*)::integer from public.fixtures f
             where f.competition_id = p_competition and f.division = p_division and f.stage = 'group'
               and (f.home_entry_id = l.entry_id or f.away_entry_id = l.entry_id)
               and f.status::text not in ('final', 'forfeit', 'bye', 'cancelled')) as games_left
      from app_private.ladder(p_competition, p_division) with ordinality as l(entry_id, team_name, group_label, played, won, drawn, lost, goals_for, goals_against, goal_difference, points, ord)
  ), me as (
    select * from rows_ where entry_id = p_entry
  )
  select me.entry_id, me.pos, me.points, me.played, me.games_left,
         (select count(*) from rows_)::integer,
         (select coalesce(sum(r.games_left), 0) from rows_ r)::integer,
         (select count(*) from rows_ o where o.entry_id <> p_entry and o.points + o.games_left * v_win >= me.points)::integer,
         (select count(*) from rows_ o where o.entry_id <> p_entry and o.points > me.points + me.games_left * v_win)::integer,
         (select r.points from rows_ r where r.pos = least(v_places, (select count(*) from rows_)::integer))
    into v_me_id, v_pos, v_points, v_played, v_left, v_total, v_left_all, v_catch, v_above, v_cut
    from me;
  if v_me_id is null then
    return null;
  end if;

  if v_total <= v_places then
    v_state := 'made';
  elsif v_left_all = 0 then
    v_state := case when v_pos <= v_places then 'made' else 'missed' end;
  elsif v_catch < v_places then
    v_state := 'made';
  elsif v_above >= v_places then
    v_state := 'cannot';
  elsif v_pos <= v_places then
    v_state := 'in_place';
  else
    v_state := 'can';
    v_needs := least(v_left, greatest(0, ceil((v_cut - v_points)::numeric / v_win)::integer));
  end if;

  return jsonb_build_object(
    'state', v_state, 'places', v_places, 'places_from', case when v_drawn then 'draw' else 'assumed' end,
    'position', v_pos, 'teams', v_total, 'points', v_points, 'played', v_played,
    'games_left', v_left, 'points_for_a_win', v_win,
    'best_possible', v_points + v_left * v_win,
    'last_place_points', v_cut, 'needs_wins', v_needs,
    'every_team_through', v_total <= v_places,
    'season_over', v_left_all = 0);
end;
$fn$;
revoke execute on function app_private.finals_outlook(uuid, text, uuid, integer) from public, anon, authenticated;

create or replace function public.season_analysis(p_academy uuid, p_places integer default 4)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_teams jsonb := '[]'::jsonb;
  t       record;
  e       record;
  v_comps jsonb;
  v_shown boolean;
  v_res   jsonb;
  v_att   jsonb;
begin
  if not app_private.may_see_season(p_academy) then
    return null;
  end if;
  if p_places is null or p_places < 1 or p_places > 16 then
    raise exception 'Finals places are between 1 and 16.' using errcode = '22023';
  end if;

  for t in
    select tm.id, tm.name, tm.age_group, tm.season
      from public.teams tm
     where tm.academy_id = p_academy and tm.status = 'active'
     order by app_private.age_number(tm.age_group) nulls last, tm.name
  loop
    v_shown := coalesce(app_private.scores_shown(t.id), true);
    -- A game's score is the squad's own result, or — for a league game — the league's final score for its entry.
    select jsonb_build_object(
             'played', count(*), 'won', count(*) filter (where g.ours > g.theirs),
             'drawn', count(*) filter (where g.ours = g.theirs), 'lost', count(*) filter (where g.ours < g.theirs),
             'gf', coalesce(sum(g.ours), 0), 'ga', coalesce(sum(g.theirs), 0))
      into v_res
      from (
        select coalesce(ev.our_score, fx.ours) as ours, coalesce(ev.their_score, fx.theirs) as theirs
          from public.events ev
          left join lateral (
            select case when ce.id = f.home_entry_id then f.home_score else f.away_score end as ours,
                   case when ce.id = f.home_entry_id then f.away_score else f.home_score end as theirs
              from public.fixtures f
              join public.competition_entries ce on ce.competition_id = f.competition_id and ce.team_id = t.id
                                                and ce.id in (f.home_entry_id, f.away_entry_id)
             where f.id = ev.fixture_id and f.status::text in ('final', 'forfeit')
             limit 1) fx on true
         where ev.team_id = t.id and ev.type in ('match', 'tournament') and ev.cancelled_at is null and ev.private_to is null) g
     where g.ours is not null and g.theirs is not null;
    select jsonb_build_object(
             'marked', count(a.id), 'there', count(a.id) filter (where a.status in ('present', 'late')),
             'rate', case when count(a.id) = 0 then null else round(100.0 * count(a.id) filter (where a.status in ('present', 'late')) / count(a.id)) end)
      into v_att
      from public.events ev
      join public.event_attendance a on a.event_id = ev.id
     where ev.team_id = t.id and ev.cancelled_at is null and ev.private_to is null and ev.starts_at < now();

    v_comps := '[]'::jsonb;
    if v_shown then
      for e in
        select ce.id as entry_id, ce.division, c.id as competition_id, c.name as competition, c.type::text as kind
          from public.competition_entries ce
          join public.competitions c on c.id = ce.competition_id
         where ce.team_id = t.id and ce.withdrawn_at is null
           and c.mode::text <> 'comms_only' and c.ended_at is null
           and coalesce((select d.ladder_enabled from public.competition_divisions d where d.competition_id = c.id and d.division = ce.division), true)
         order by c.created_at desc
      loop
        v_comps := v_comps || (jsonb_build_object(
          'competition_id', e.competition_id, 'competition', e.competition, 'kind', e.kind, 'division', e.division, 'entry_id', e.entry_id)
          || coalesce(app_private.finals_outlook(e.competition_id, e.division, e.entry_id, p_places), '{}'::jsonb));
      end loop;
    end if;

    v_teams := v_teams || jsonb_build_object(
      'id', t.id, 'name', t.name, 'age_group', t.age_group, 'season', t.season,
      'roster', (select count(*) from public.players pl where pl.team_id = t.id),
      'matches', (select count(*) from public.events ev where ev.team_id = t.id and ev.type in ('match', 'tournament') and ev.cancelled_at is null and ev.private_to is null and ev.starts_at < now()),
      'trainings', (select count(*) from public.events ev where ev.team_id = t.id and ev.type = 'training' and ev.cancelled_at is null and ev.private_to is null and ev.starts_at < now()),
      'attendance', v_att,
      'scores_shown', v_shown,
      'results', case when v_shown then v_res end,
      'competitions', v_comps);
  end loop;

  return jsonb_build_object(
    'club', (select a.name from public.academies a where a.id = p_academy),
    'places_assumed', p_places,
    'teams', v_teams);
end;
$fn$;
revoke execute on function public.season_analysis(uuid, integer) from public, anon;
grant execute on function public.season_analysis(uuid, integer) to authenticated;

/**
 * One "Rewrite with AI", counted: five a club in any 24 hours. Returns how
 * many are left; raises when there are none. The route calls this BEFORE it
 * spends anything.
 */
create or replace function public.season_ai_take(p_academy uuid)
returns integer
language plpgsql security definer set search_path = public as $fn$
declare
  v_used integer;
begin
  if not app_private.may_see_season(p_academy) then
    raise exception 'not authorised' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('season_ai_take:' || p_academy::text));
  select count(*) into v_used from public.season_ai_rewrites r where r.academy_id = p_academy and r.created_at > now() - interval '24 hours';
  if v_used >= 5 then
    raise exception 'The club has used its five AI rewrites for today. The written summary is always there.' using errcode = '22023';
  end if;
  insert into public.season_ai_rewrites (academy_id, profile_id) values (p_academy, auth.uid());
  return 4 - v_used;
end;
$fn$;
revoke execute on function public.season_ai_take(uuid) from public, anon;
grant execute on function public.season_ai_take(uuid) to authenticated;
