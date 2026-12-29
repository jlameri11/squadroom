-- 0400 — season leaderboards (hiro item 21; Joey, 20 Dec 2026).
--
-- "Season leaderboards: golden boot, assists, minutes, live."
--
-- A club's switch, `leaderboards` — free, not Coach Pro. Goals, assists and
-- minutes per squad, and club-wide per age group, from what is already kept:
-- `event_player_stats` (typed in, or saved by the match board at full time)
-- plus the goals of a game still being played (`event_ticker`), so a board
-- moves as the goals go in. Nothing new is stored but two settings.
--
-- WHO SEES ONE. The club's staff and the squad's coach. A squad's families
-- see THEIR OWN squad's board only if the club chooses (`leaderboards_
-- audience` = 'team'; the default is 'staff'). Never anybody outside the
-- club, never a stranger, never another squad's families, never public.
--
-- THE YOUNGEST DO NOT HAVE ONE unless the club says so. Under the age the
-- club sets (`leaderboards_min_age`, default 10: so U6–U9 have none) a squad
-- has no leaderboard at all, for staff or families: at those ages the game
-- is about taking part, not about who scored most. The staff's screen says
-- that sentence and offers the setting.

alter table public.academies
  add column if not exists leaderboards_audience text not null default 'staff' check (leaderboards_audience in ('staff', 'team')),
  add column if not exists leaderboards_min_age integer not null default 10 check (leaderboards_min_age between 5 and 19);
comment on column public.academies.leaderboards_min_age is
  'Season leaderboards exist only for age groups from this age up (default 10: none for U6–U9). 5 means every age group.';

-- Is a squad old enough for a leaderboard, by the club's setting? A squad
-- with no age group (seniors, a mixed squad) is.
create or replace function app_private.leaderboard_age_ok(p_team uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select coalesce((select app_private.age_number(t.age_group) is null or app_private.age_number(t.age_group) >= a.leaderboards_min_age
                     from public.teams t join public.academies a on a.id = t.academy_id where t.id = p_team), false);
$fn$;
revoke execute on function app_private.leaderboard_age_ok(uuid) from public, anon, authenticated;

-- The numbers for a set of squads: every player with a goal, an assist or a
-- minute. Saved stats, plus the goals of games the board or the ticker is
-- still running (a game whose stats are not saved yet).
create or replace function app_private.leaderboard_rows(p_teams uuid[])
returns table (player_id uuid, name text, team_id uuid, team text, goals integer, assists integer, minutes integer, games integer)
language sql stable security definer set search_path = public as $fn$
  with ev as (
    select e.id, e.team_id from public.events e
     where e.team_id = any (p_teams) and e.type in ('match', 'tournament') and e.cancelled_at is null and e.starts_at <= now()
  ), saved as (
    select s.player_id, sum(s.goals)::integer as goals, sum(s.assists)::integer as assists, sum(coalesce(s.minutes, 0))::integer as minutes,
           count(*) filter (where s.goals > 0 or s.assists > 0 or coalesce(s.minutes, 0) > 0)::integer as games
      from public.event_player_stats s join ev on ev.id = s.event_id
     group by s.player_id
  ), live as (
    -- A game with taps and nothing saved yet: its goals count now.
    select x.player_id, sum(x.g)::integer as goals, sum(x.a)::integer as assists
      from (
        select k.player_id, 1 as g, 0 as a from public.event_ticker k join ev on ev.id = k.event_id
         where k.kind = 'goal_for' and k.undone_at is null and k.player_id is not null
           and not exists (select 1 from public.event_player_stats s where s.event_id = k.event_id)
        union all
        select k.assist_id, 0, 1 from public.event_ticker k join ev on ev.id = k.event_id
         where k.kind = 'goal_for' and k.undone_at is null and k.assist_id is not null
           and not exists (select 1 from public.event_player_stats s where s.event_id = k.event_id)) x
     group by x.player_id
  )
  select pl.id, pl.full_name, pl.team_id, t.name,
         coalesce(s.goals, 0) + coalesce(l.goals, 0), coalesce(s.assists, 0) + coalesce(l.assists, 0), coalesce(s.minutes, 0), coalesce(s.games, 0)
    from public.players pl
    join public.teams t on t.id = pl.team_id
    left join saved s on s.player_id = pl.id
    left join live l on l.player_id = pl.id
   where pl.team_id = any (p_teams)
     and (coalesce(s.goals, 0) + coalesce(l.goals, 0) > 0 or coalesce(s.assists, 0) + coalesce(l.assists, 0) > 0 or coalesce(s.minutes, 0) > 0);
$fn$;
revoke execute on function app_private.leaderboard_rows(uuid[]) from public, anon, authenticated;

create or replace function app_private.leaderboard_json(p_teams uuid[], p_with_team boolean)
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object(
    'goals', coalesce((select jsonb_agg(x.j) from (
       select jsonb_build_object('player', r.player_id, 'name', r.name, 'team', case when p_with_team then r.team end, 'value', r.goals) as j
         from app_private.leaderboard_rows(p_teams) r where r.goals > 0 order by r.goals desc, r.name limit 10) x), '[]'::jsonb),
    'assists', coalesce((select jsonb_agg(x.j) from (
       select jsonb_build_object('player', r.player_id, 'name', r.name, 'team', case when p_with_team then r.team end, 'value', r.assists) as j
         from app_private.leaderboard_rows(p_teams) r where r.assists > 0 order by r.assists desc, r.name limit 10) x), '[]'::jsonb),
    'minutes', coalesce((select jsonb_agg(x.j) from (
       select jsonb_build_object('player', r.player_id, 'name', r.name, 'team', case when p_with_team then r.team end, 'value', r.minutes) as j
         from app_private.leaderboard_rows(p_teams) r where r.minutes > 0 order by r.minutes desc, r.name limit 10) x), '[]'::jsonb),
    'live', exists (select 1 from public.events e
                     where e.team_id = any (p_teams) and e.cancelled_at is null and e.starts_at <= now() and e.starts_at > now() - interval '4 hours'
                       and exists (select 1 from public.event_ticker k where k.event_id = e.id and k.kind = 'kick_off' and k.undone_at is null)
                       and not exists (select 1 from public.event_ticker k where k.event_id = e.id and k.kind = 'full_time' and k.undone_at is null)));
$fn$;
revoke execute on function app_private.leaderboard_json(uuid[], boolean) from public, anon, authenticated;

-- One squad's board. Staff and the squad's coach; the squad's own families
-- only where the club chose 'team'. Anybody else is refused.
create or replace function public.team_leaderboard(p_team uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  t       public.teams;
  a       public.academies;
  v_staff boolean;
  v_fam   boolean;
begin
  select * into t from public.teams where id = p_team;
  if t.id is null or auth.uid() is null then
    raise exception 'that squad''s leaderboard is not yours to see' using errcode = '42501';
  end if;
  select * into a from public.academies where id = t.academy_id;
  v_staff := coalesce(app_private.is_academy_staff(t.academy_id), false) or coalesce(app_private.is_team_coach(p_team), false);
  v_fam := coalesce(app_private.is_team_member(p_team), false)
           or exists (select 1 from public.players pl where pl.team_id = p_team and app_private.is_guardian_of(pl.id));
  if not (v_staff or v_fam) then
    raise exception 'that squad''s leaderboard is not yours to see' using errcode = '42501';
  end if;
  if not coalesce(app_private.feature_on(t.academy_id, 'leaderboards'), false) then
    if v_staff then raise exception 'the club has not added leaderboards' using errcode = '42501'; end if;
    return jsonb_build_object('shown', false);
  end if;
  if not v_staff and a.leaderboards_audience <> 'team' then
    return jsonb_build_object('shown', false);
  end if;
  if not app_private.leaderboard_age_ok(p_team) then
    -- Staff are told why there is none; a family is told nothing.
    return case when v_staff then jsonb_build_object('shown', false, 'young', true, 'min_age', a.leaderboards_min_age, 'team', t.name, 'age_group', t.age_group)
                else jsonb_build_object('shown', false) end;
  end if;
  return jsonb_build_object('shown', true, 'staff', v_staff, 'team', t.name, 'age_group', t.age_group, 'audience', a.leaderboards_audience)
         || app_private.leaderboard_json(array[p_team], false);
end;
$fn$;
revoke execute on function public.team_leaderboard(uuid) from public, anon;
grant execute on function public.team_leaderboard(uuid) to authenticated;

-- The club's boards, an age group each, and its two settings. Staff and coaches of the club.
create or replace function public.club_leaderboards(p_academy uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  a public.academies;
begin
  select * into a from public.academies where id = p_academy;
  if a.id is null or auth.uid() is null
     or not (coalesce(app_private.is_academy_staff(p_academy), false) or coalesce(app_private.is_academy_coach(p_academy), false)) then
    raise exception 'the club''s leaderboards are for its staff and coaches' using errcode = '42501';
  end if;
  if not coalesce(app_private.feature_on(p_academy, 'leaderboards'), false) then
    raise exception 'the club has not added leaderboards' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'audience', a.leaderboards_audience, 'min_age', a.leaderboards_min_age,
    'can_set', coalesce(app_private.is_academy_staff(p_academy), false),
    'why_young', 'For the youngest age groups the game is about taking part, not about who scored most, so they have no leaderboard unless your club changes this.',
    'age_groups', coalesce((
      select jsonb_agg(jsonb_build_object('age_group', g.age_group, 'teams', g.names, 'young', not g.ok)
                       || case when g.ok then app_private.leaderboard_json(g.ids, true) else '{}'::jsonb end
                       order by app_private.age_number(g.age_group) nulls last, g.age_group)
        from (select coalesce(t.age_group, 'Open') as age_group, array_agg(t.id) as ids, jsonb_agg(t.name order by t.name) as names,
                     bool_and(app_private.leaderboard_age_ok(t.id)) as ok
                from public.teams t where t.academy_id = p_academy and t.status = 'active'
               group by coalesce(t.age_group, 'Open')) g), '[]'::jsonb));
end;
$fn$;
revoke execute on function public.club_leaderboards(uuid) from public, anon;
grant execute on function public.club_leaderboards(uuid) to authenticated;

create or replace function public.set_leaderboards(p_academy uuid, p_audience text, p_min_age integer)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
begin
  if auth.uid() is null or not coalesce(app_private.is_academy_staff(p_academy), false) then
    raise exception 'only the club''s owners and admins set who sees leaderboards' using errcode = '42501';
  end if;
  if not coalesce(app_private.feature_on(p_academy, 'leaderboards'), false) then
    raise exception 'the club has not added leaderboards' using errcode = '42501';
  end if;
  if p_audience not in ('staff', 'team') or p_min_age is null or p_min_age < 5 or p_min_age > 19 then
    raise exception 'staff only or each team''s families, from an age of 5 to 19' using errcode = '22023';
  end if;
  update public.academies set leaderboards_audience = p_audience, leaderboards_min_age = p_min_age where id = p_academy;
  perform app_private.log_activity(p_academy, 'leaderboards.set', 'club', p_academy, 'Leaderboards', jsonb_build_object('audience', p_audience, 'min_age', p_min_age));
  return jsonb_build_object('ok', true);
end;
$fn$;
revoke execute on function public.set_leaderboards(uuid, text, integer) from public, anon;
grant execute on function public.set_leaderboards(uuid, text, integer) to authenticated;

-- The squads whose board the caller may open as a family: for the line on Home.
create or replace function public.my_leaderboards(p_academy uuid)
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select coalesce(jsonb_agg(jsonb_build_object('team_id', t.id, 'team', t.name) order by t.name), '[]'::jsonb)
    from public.teams t
    join public.academies a on a.id = t.academy_id
   where t.academy_id = p_academy and auth.uid() is not null
     and app_private.feature_on(p_academy, 'leaderboards') and a.leaderboards_audience = 'team'
     and app_private.leaderboard_age_ok(t.id)
     and (app_private.is_team_member(t.id) or exists (select 1 from public.players pl where pl.team_id = t.id and app_private.is_guardian_of(pl.id)));
$fn$;
revoke execute on function public.my_leaderboards(uuid) from public, anon;
grant execute on function public.my_leaderboards(uuid) to authenticated;
