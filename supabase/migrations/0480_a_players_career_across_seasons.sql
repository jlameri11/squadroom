-- 0480 — the career record (hiro item 34; Joey, 20 Dec 2026).
--
-- "Career record across seasons: minutes, goals, assists, Player of the
--  Match."
--
-- Nothing new is stored. A player's row follows them through a rollover and
-- a change of squad (0139, 0197: `players.team_id` moves, the player does
-- not), and every game's numbers are already kept against the game
-- (`event_player_stats`), which knows its squad, which knows its season. So
-- a career is one read: a row a season and squad — games, minutes, goals,
-- assists, Player of the Match, cards — and the totals, within the club.
--
-- Cards: a league game's are the league sheet's (`match_events`); a club
-- game's are the match board's (`event_ticker`) or the ones confirmed at the
-- result's safety check (0462), whichever holds more — never both added.
--
-- For the player's coach and the child's own family, through the same
-- helper as a development plan (`app_private.family_may_read`, 0471). Gate:
-- the club's switch `career_record` AND the team's Coach Pro.

create or replace function app_private.career_rows(p_player uuid)
returns table (season text, team_id uuid, team text, first_game timestamptz, games integer, minutes integer, goals integer, assists integer, potm integer, yellows integer, reds integer)
language sql stable security definer set search_path = public as $fn$
  with ev as (
    -- Every game the player took part in: a number kept for them, on the
    -- published team sheet, or marked present.
    select e.id, e.team_id, e.fixture_id, e.starts_at
      from public.events e
      join public.players pl on pl.id = p_player and pl.academy_id = e.academy_id
     where e.type in ('match', 'tournament') and e.cancelled_at is null and e.starts_at <= now() and e.team_id is not null
       and (exists (select 1 from public.event_player_stats s where s.event_id = e.id and s.player_id = p_player
                       and (s.goals > 0 or s.assists > 0 or coalesce(s.minutes, 0) > 0 or s.potm))
            or exists (select 1 from public.event_lineups l join public.event_lineup_players lp on lp.lineup_id = l.id
                        where l.event_id = e.id and l.published_at is not null and lp.player_id = p_player and lp.role::text in ('starting', 'bench'))
            or exists (select 1 from public.event_attendance a where a.event_id = e.id and a.player_id = p_player and a.status::text in ('present', 'late')))
  ), per as (
    select ev.id, ev.team_id, ev.starts_at,
           coalesce(s.minutes, 0) as minutes, coalesce(s.goals, 0) as goals, coalesce(s.assists, 0) as assists, coalesce(s.potm, false) as potm,
           case when ev.fixture_id is not null
                then (select count(*) from public.match_events m where m.fixture_id = ev.fixture_id and m.player_id = p_player and m.kind = 'yellow')
                else greatest((select count(*) from public.event_ticker k where k.event_id = ev.id and k.undone_at is null and k.kind = 'yellow' and k.player_id = p_player),
                              (select count(*) from public.result_safety_checks c, jsonb_array_elements(c.cards) x
                                where c.event_id = ev.id and x ->> 'player' = p_player::text and x ->> 'kind' = 'yellow')) end as yellows,
           case when ev.fixture_id is not null
                then (select count(*) from public.match_events m where m.fixture_id = ev.fixture_id and m.player_id = p_player and m.kind = 'red')
                else greatest((select count(*) from public.event_ticker k where k.event_id = ev.id and k.undone_at is null and k.kind = 'red' and k.player_id = p_player),
                              (select count(*) from public.result_safety_checks c, jsonb_array_elements(c.cards) x
                                where c.event_id = ev.id and x ->> 'player' = p_player::text and x ->> 'kind' = 'red')) end as reds
      from ev left join public.event_player_stats s on s.event_id = ev.id and s.player_id = p_player
  )
  select coalesce(t.season, 'No season'), t.id, t.name, min(per.starts_at), count(*)::integer, sum(per.minutes)::integer, sum(per.goals)::integer,
         sum(per.assists)::integer, (count(*) filter (where per.potm))::integer, sum(per.yellows)::integer, sum(per.reds)::integer
    from per join public.teams t on t.id = per.team_id
   group by t.season, t.id, t.name;
$fn$;
revoke execute on function app_private.career_rows(uuid) from public, anon, authenticated;

create or replace function public.player_career(p_player uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  pl public.players;
begin
  select * into pl from public.players where id = p_player;
  if pl.id is null or not (coalesce(app_private.staff_may_develop(p_player, 'career_record'), false) or coalesce(app_private.family_may_read(p_player, 'career_record'), false)) then
    raise exception 'that player''s career record is not yours to see' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'first', coalesce(nullif(btrim(pl.preferred_name), ''), split_part(pl.full_name, ' ', 1)),
    'club', (select a.name from public.academies a where a.id = pl.academy_id),
    'seasons', coalesce((
      select jsonb_agg(jsonb_build_object('season', r.season, 'team_id', r.team_id, 'team', r.team, 'games', r.games, 'minutes', r.minutes, 'goals', r.goals,
                                          'assists', r.assists, 'potm', r.potm, 'yellows', r.yellows, 'reds', r.reds,
                                          'current', r.team_id = pl.team_id) order by r.season desc, r.first_game desc)
        from app_private.career_rows(p_player) r), '[]'::jsonb),
    'totals', (
      select jsonb_build_object('seasons', count(distinct r.season), 'teams', count(distinct r.team_id), 'games', coalesce(sum(r.games), 0), 'minutes', coalesce(sum(r.minutes), 0),
                                'goals', coalesce(sum(r.goals), 0), 'assists', coalesce(sum(r.assists), 0), 'potm', coalesce(sum(r.potm), 0),
                                'yellows', coalesce(sum(r.yellows), 0), 'reds', coalesce(sum(r.reds), 0))
        from app_private.career_rows(p_player) r));
end;
$fn$;
revoke execute on function public.player_career(uuid) from public, anon;
grant execute on function public.player_career(uuid) to authenticated;
