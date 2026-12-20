-- 0343 — every game today, by ground, live, for anyone (hiro item 2; Joey, 20 Dec 2026).
--
-- "League-wide live scores: a public page per league/tournament with every
--  game today by ground, live, no account."
--
-- One public function, `public_live_today(slug)`, in the manner of
-- `public_match_centre` (0079): a definer with the boundary built in, never a
-- table opened to anon. The page asks it every few seconds while it is open.
--
-- What it gives: the games of TODAY in the organiser's timezone — ground,
-- field, kick-off, the two teams' names, the score and a state. Clubs, teams
-- and scores only: no player, no scorer, no person of any kind is read into
-- the answer.
--
-- What it answers nothing for (null, the same as a wrong address):
--   * a competition that is not published (0330), or has no public address;
--   * an organiser who has not added `live_today` (off by default);
--   * a competition run elsewhere (`comms_only`): Squadroom holds only what
--     its clubs keep privately, and that is not the league's to publish.
--
-- Where a running score comes from. A game that is not final may have a score
-- being kept in three places, and each is counted per side:
--   * `fixture_tallies` (0317): the one-tap score of a tournament;
--   * `match_events` (0151): goals recorded on the league's match sheet as
--     they happen (an own goal counts for the other side);
--   * `event_ticker` (0203): a club's sideline ticker ON THE MIRROR OF THIS
--     FIXTURE (`events.fixture_id`). A club's own friendly has no fixture and
--     can never be read here.
-- The side's score is the highest any of them holds — the same rule the app's
-- own live panel uses ("the higher of the database's score and the taps") —
-- so two people keeping the same game never take a goal off the page.
-- A division that hides its scores (`scores_public`) shows states, no score.
--
-- States: not_started · live (with `half` 1 or 2 and `minute` in the first
-- half, where a kick-off was tapped) · half_time · full_time · called_off ·
-- postponed · result_due (the game's time has passed and no result is in; a
-- half-kept score is not passed off as a result). Byes are left out.

create or replace function public.public_live_today(p_slug text)
returns jsonb
language plpgsql stable security definer set search_path = public
as $fn$
declare
  c       public.competitions;
  v_tz    text;
  v_today date;
  v_from  timestamptz;
  v_to    timestamptz;
  v_games jsonb;
  v_next  date;
begin
  select * into c from public.competitions
   where public_slug = p_slug and published_at is not null and public_slug is not null;
  if c.id is null or c.mode::text = 'comms_only'
     or not coalesce(app_private.feature_on(c.organiser_id, 'live_today'), false) then
    return null;
  end if;

  select coalesce(a.timezone, 'Australia/Sydney') into v_tz from public.academies a where a.id = c.organiser_id;
  v_today := (now() at time zone v_tz)::date;
  -- The day's two midnights in the organiser's zone, so the index on
  -- (competition_id, starts_at) finds today's games and reads no others.
  v_from := v_today::timestamp at time zone v_tz;
  v_to := (v_today + 1)::timestamp at time zone v_tz;

  with g as (
    select f.id, f.starts_at, f.status::text as status, f.division, f.round, f.field_label, f.cancel_reason,
           f.home_score, f.away_score, f.ended_at, f.home_entry_id, f.away_entry_id,
           coalesce(v.name, f.venue_label) as ground,
           he.display_name as home_name, ae.display_name as away_name,
           he.team_id as home_team, ae.team_id as away_team,
           r.scores_public,
           greatest(10, coalesce(f.duration_mins, r.match_length_mins, 90)) as mins
      from public.fixtures f
      left join public.venues v on v.id = f.venue_id
      left join public.competition_entries he on he.id = f.home_entry_id
      left join public.competition_entries ae on ae.id = f.away_entry_id
      cross join lateral app_private.division_rules(c.id, f.division) r
     where f.competition_id = c.id and f.starts_at >= v_from and f.starts_at < v_to and f.status <> 'bye'
  ), kept as (
    select g.*,
           t.home as tally_home, t.away as tally_away, (t.fixture_id is not null) as has_tally,
           coalesce(me.home, 0) as sheet_home, coalesce(me.away, 0) as sheet_away, coalesce(me.any, false) as has_sheet,
           coalesce(tk.home, 0) as tick_home, coalesce(tk.away, 0) as tick_away,
           tk.kick_off_at, tk.half_at, tk.last_at, coalesce(tk.full, false) as tick_full, coalesce(tk.goals, false) as tick_goals
      from g
      left join public.fixture_tallies t on t.fixture_id = g.id
      left join lateral (
        select count(*) filter (where (m.kind = 'goal' and m.entry_id = g.home_entry_id) or (m.kind = 'own_goal' and m.entry_id = g.away_entry_id))::integer as home,
               count(*) filter (where (m.kind = 'goal' and m.entry_id = g.away_entry_id) or (m.kind = 'own_goal' and m.entry_id = g.home_entry_id))::integer as away,
               count(*) > 0 as any
          from public.match_events m where m.fixture_id = g.id
      ) me on true
      left join lateral (
        -- Each club's own ticker on its mirror of this fixture, turned from
        -- "ours / theirs" into home / away by which side that club's team is.
        select max(s.home)::integer as home, max(s.away)::integer as away,
               min(s.kick_off_at) as kick_off_at, max(s.half_at) as half_at, max(s.last_at) as last_at,
               bool_or(s.full) as full, bool_or(s.goals > 0) as goals
          from (
            select case when e.team_id = g.home_team then count(*) filter (where k.kind = 'goal_for') else count(*) filter (where k.kind = 'goal_against') end as home,
                   case when e.team_id = g.home_team then count(*) filter (where k.kind = 'goal_against') else count(*) filter (where k.kind = 'goal_for') end as away,
                   count(*) filter (where k.kind in ('goal_for', 'goal_against')) as goals,
                   min(k.created_at) filter (where k.kind = 'kick_off') as kick_off_at,
                   max(k.created_at) filter (where k.kind = 'half_time') as half_at,
                   max(k.created_at) filter (where k.kind in ('kick_off', 'goal_for', 'goal_against', 'half_time', 'full_time')) as last_at,
                   bool_or(k.kind = 'full_time') as full
              from public.events e
              join public.event_ticker k on k.event_id = e.id and k.undone_at is null
             where e.fixture_id = g.id and e.cancelled_at is null
               and e.team_id is not null and e.team_id in (g.home_team, g.away_team)
             group by e.id, e.team_id
          ) s
      ) tk on true
  ), scored as (
    select k.*,
           greatest(coalesce(k.tally_home, 0), k.sheet_home, k.tick_home) as live_home,
           greatest(coalesce(k.tally_away, 0), k.sheet_away, k.tick_away) as live_away,
           (k.status = 'in_progress' or k.has_tally or k.has_sheet or k.kick_off_at is not null or k.tick_goals) as started,
           -- When the game should be over by: its length, and three quarters of an hour for a late start and the break.
           greatest(k.starts_at, coalesce(k.kick_off_at, k.starts_at)) + make_interval(mins => k.mins + 45) as over_by
      from kept k
  ), stated as (
    select s.*,
           case
             when s.status = 'cancelled' then 'called_off'
             when s.status = 'postponed' then 'postponed'
             when s.status in ('final', 'forfeit') then 'full_time'
             when s.ended_at is not null or s.tick_full then 'full_time'
             when s.started and now() < s.over_by then
               case when s.half_at is not null and s.last_at = s.half_at and s.half_at > now() - interval '20 minutes'
                    then 'half_time' else 'live' end
             when now() >= s.over_by then 'result_due'
             else 'not_started'
           end as state
      from scored s
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id,
           'starts_at', s.starts_at,
           'ground', coalesce(nullif(btrim(s.ground), ''), ''),
           'field', nullif(btrim(coalesce(s.field_label, '')), ''),
           'division', s.division,
           'round', s.round,
           'home', s.home_name,
           'away', s.away_name,
           'state', s.state,
           'scores_hidden', not s.scores_public,
           'home_score', case when not s.scores_public then null
                              when s.status in ('final', 'forfeit') then s.home_score
                              when s.state = 'full_time' then coalesce(s.home_score, s.live_home)
                              when s.state in ('live', 'half_time') then s.live_home end,
           'away_score', case when not s.scores_public then null
                              when s.status in ('final', 'forfeit') then s.away_score
                              when s.state = 'full_time' then coalesce(s.away_score, s.live_away)
                              when s.state in ('live', 'half_time') then s.live_away end,
           'forfeit', s.status = 'forfeit',
           'half', case when s.state = 'live' and s.kick_off_at is not null then case when s.half_at is null then 1 else 2 end end,
           -- The minute is only known in the first half: nobody taps the restart.
           'minute', case when s.state = 'live' and s.kick_off_at is not null and s.half_at is null
                               and now() - s.kick_off_at < make_interval(mins => (s.mins + 1) / 2)
                          then greatest(1, ceil(extract(epoch from (now() - s.kick_off_at)) / 60)::integer) end,
           'reason', case when s.status in ('cancelled', 'postponed') then nullif(btrim(coalesce(s.cancel_reason, '')), '') end
         ) order by s.ground nulls last, s.field_label nulls last, s.starts_at, s.id), '[]'::jsonb)
    into v_games
    from stated s;

  -- With nothing on today: the next day there is a game, for the one line the page says.
  if jsonb_array_length(v_games) = 0 then
    select min((f.starts_at at time zone v_tz)::date) into v_next
      from public.fixtures f
     where f.competition_id = c.id and f.starts_at >= v_to and f.status not in ('bye', 'cancelled', 'postponed');
  end if;

  return jsonb_build_object(
    'competition', jsonb_build_object('name', c.name, 'organiser', (select a.name from public.academies a where a.id = c.organiser_id)),
    'timezone', v_tz,
    'today', v_today,
    'next_day', v_next,
    'at', now(),
    'games', v_games);
end;
$fn$;
revoke execute on function public.public_live_today(text) from public, anon, authenticated;
grant execute on function public.public_live_today(text) to anon, authenticated;
insert into app_private.anon_callable (proname, why) values
  ('public_live_today', 'the public live-scores page of a published competition whose organiser added it: today''s games by ground — teams, kick-off, score and state — never a player, a scorer or any person')
on conflict (proname) do update set why = excluded.why;

-- The page's own read of the organiser's switches says whether there is a
-- Today entry to draw, so a competition without it makes no extra request.
create or replace function public.public_switches(p_slug text)
returns jsonb
language plpgsql stable security definer set search_path = public
as $fn$
declare
  v_org  uuid;
  v_mode text;
begin
  select organiser_id, mode::text into v_org, v_mode from public.competitions
   where public_slug = p_slug and published_at is not null and public_slug is not null;
  if v_org is null then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('ladder_breakdown', app_private.feature_on(v_org, 'ladder_breakdown'),
                            'team_creator', app_private.feature_on(v_org, 'team_creator'),
                            'live_today', app_private.feature_on(v_org, 'live_today') and v_mode <> 'comms_only');
end;
$fn$;
revoke execute on function public.public_switches(text) from public;
grant execute on function public.public_switches(text) to anon, authenticated;
