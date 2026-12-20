-- 0457 — a season's minutes per player, for the people who run the team
-- (hiro item 26).
--
-- Minutes per player, their share of the minutes they were there for, and
-- who has had least — "fair play". From the games the board was used on and
-- saved (0456): a player's available minutes are the playing time of the
-- games they were in the squad for (on the pitch or on the bench), so a
-- child who missed three games is not shown as short-changed in them.
--
-- STAFF ONLY: the squad's coach or manager, the club's staff. A family is
-- shown nothing here — a table that ranks children by minutes is the
-- coach's tool, not a noticeboard. What a family may see of their own
-- child's season is the card's (`player_season_stats`, 0202), unchanged.
-- Behind the club's switch `match_board` and the team's Coach Pro.

create or replace function public.team_minutes(p_team uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_rows jsonb;
  v_games integer;
  v_least numeric;
begin
  if auth.uid() is null or not coalesce(app_private.is_team_coach(p_team), false) then
    raise exception 'a team''s minutes are for the people who run it' using errcode = '42501';
  end if;
  if not coalesce(app_private.pro_feature_on(p_team, 'match_board'), false) then
    raise exception 'Coach Pro is not on for this team' using errcode = '42501';
  end if;

  with games as (
    select e.id, app_private.whole_minutes(b.game_ms) as mins
      from public.events e join public.match_boards b on b.event_id = e.id
     where e.team_id = p_team and e.type in ('match', 'tournament') and e.cancelled_at is null
       and b.result_saved_at is not null and coalesce(b.game_ms, 0) > 0
  ), per as (
    select s.player_id, count(*) as games, sum(s.minutes) as minutes, sum(g.mins) as available,
           count(*) filter (where s.minutes_source = 'edited') as edited
      from games g join public.event_player_stats s on s.event_id = g.id and s.minutes is not null
                                                    and s.minutes_source in ('board', 'edited')
     group by s.player_id
  )
  select (select count(*) from games),
         coalesce(jsonb_agg(jsonb_build_object(
           'id', pl.id, 'name', pl.full_name,
           'first', coalesce(nullif(btrim(pl.preferred_name), ''), split_part(pl.full_name, ' ', 1)),
           'games', coalesce(p.games, 0), 'minutes', coalesce(p.minutes, 0), 'available', coalesce(p.available, 0),
           'share', case when coalesce(p.available, 0) > 0 then round(p.minutes::numeric / p.available, 4) end,
           'edited', coalesce(p.edited, 0))
           order by case when coalesce(p.available, 0) > 0 then p.minutes::numeric / p.available end nulls last, pl.full_name), '[]'::jsonb),
         min(case when coalesce(p.available, 0) > 0 then round(p.minutes::numeric / p.available, 4) end)
    into v_games, v_rows, v_least
    from public.players pl left join per p on p.player_id = pl.id
   where pl.team_id = p_team or p.player_id is not null;

  return jsonb_build_object(
    'games', v_games, 'players', v_rows,
    -- Who has had least of the minutes they were there for.
    'least', coalesce((select jsonb_agg(r ->> 'id') from jsonb_array_elements(v_rows) r where (r ->> 'share')::numeric = v_least), '[]'::jsonb),
    'least_share', v_least);
end;
$fn$;
revoke execute on function public.team_minutes(uuid) from public, anon;
grant execute on function public.team_minutes(uuid) to authenticated;
