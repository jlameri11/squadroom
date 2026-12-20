-- 0454 — full time on the board: the result with one tap, the timeline to
-- share, and the live score a club's own website will read (hiro item 25).
--
-- 1. `board_save_result(event)`: "Full time 3–1. Save the result?" The
--    result goes through `set_event_result` (0251) — the one road a club
--    game's result takes, so whatever is hung on publishing a result later
--    (item 28's safety checks) is met by the board too — and the goals and
--    assists of the stream go into `event_player_stats`, where the stats
--    screens and a child's card read them. A game in a competition keeps its
--    official score on the league's sheet; its goals and assists are still
--    the club's own to keep. Safe to send twice.
--
-- 2. `board_share_timeline(event)`: the game as minutes and score changes
--    with the cards as counts, and no name of any child — for the share card
--    (`/api/share/timeline/{event}`). Inside the squad the timeline with
--    names is the live block on the game's page, as it has always been.
--
-- 3. The score for anyone. `app_private.live_games(competition, from, to)`
--    is 0343's sum, lifted out so two public functions share it:
--      · `public_live_today(slug)` — the league's page (0343), unchanged in
--        what it answers, except that a restart tapped on a board ends
--        "half time" at once instead of at the next goal;
--      · `public_club_live_today(slug)` — NEW, for the club website (item
--        36): today's games of ONE club's teams that are fixtures of a
--        published competition, with the same score and state. A club's own
--        friendly has no fixture and is never in it. It answers null until
--        the club adds its website (`club_site`), which is item 36's switch.
--    Both give teams, times, scores and states. No player is read.

-- ---------------------------------------------------------------------------
-- 1. Save the result.
-- ---------------------------------------------------------------------------
create or replace function public.board_save_result(p_event uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  e        public.events;
  v_ours   integer;
  v_theirs integer;
  v_show   boolean;
  v_result boolean := false;
  v_def    jsonb;
begin
  e := app_private.board_event_row(p_event);
  if not exists (select 1 from public.event_ticker k where k.event_id = p_event and k.kind = 'full_time' and k.undone_at is null) then
    raise exception 'blow full time first' using errcode = '22023';
  end if;
  select ours, theirs into v_ours, v_theirs from app_private.live_score(p_event);
  v_show := e.fixture_id is not null or app_private.scores_shown(e.team_id);

  -- The result, on a club's own game that keeps a score: the existing road.
  if e.fixture_id is null and v_show
     and (e.our_score is distinct from v_ours or e.their_score is distinct from v_theirs) then
    perform public.set_event_result(p_event, v_ours, v_theirs, e.result_note, null);
    v_result := true;
  end if;

  -- Goals and assists as the stream has them. Once a scorer is named on the
  -- board, the board is the count for everyone in this game.
  if exists (select 1 from public.event_ticker k where k.event_id = p_event and k.undone_at is null and k.kind = 'goal_for'
                and (k.player_id is not null or k.assist_id is not null)) then
    insert into public.event_player_stats (academy_id, event_id, player_id, goals, assists, entered_by)
    select e.academy_id, p_event, pl.id,
           (select count(*) from public.event_ticker k where k.event_id = p_event and k.kind = 'goal_for' and k.player_id = pl.id and k.undone_at is null),
           (select count(*) from public.event_ticker k where k.event_id = p_event and k.kind = 'goal_for' and k.assist_id = pl.id and k.undone_at is null),
           auth.uid()
      from public.players pl
     where pl.academy_id = e.academy_id
       and (pl.id in (select k.player_id from public.event_ticker k where k.event_id = p_event and k.undone_at is null and k.kind = 'goal_for' and k.player_id is not null
                      union select k.assist_id from public.event_ticker k where k.event_id = p_event and k.undone_at is null and k.kind = 'goal_for' and k.assist_id is not null)
            or pl.id in (select s.player_id from public.event_player_stats s where s.event_id = p_event and (s.goals > 0 or s.assists > 0)))
    on conflict (event_id, player_id) do update
      set goals = excluded.goals, assists = excluded.assists, entered_by = excluded.entered_by, updated_at = now();
  end if;

  v_def := app_private.board_defaults(p_event);
  insert into public.match_boards (event_id, academy_id, format, formation, periods, period_minutes, extra_minutes, result_saved_at, updated_by)
  values (p_event, e.academy_id, (v_def ->> 'format')::smallint, v_def ->> 'formation', 2,
          (v_def ->> 'period_minutes')::smallint, (v_def ->> 'extra_minutes')::smallint, now(), auth.uid())
  on conflict (event_id) do update set result_saved_at = coalesce(public.match_boards.result_saved_at, now()), updated_at = now();

  return jsonb_build_object('ok', true, 'ours', v_ours, 'theirs', v_theirs, 'result_written', v_result,
                            'in_competition', e.fixture_id is not null, 'scores_shown', v_show);
end;
$fn$;
revoke execute on function public.board_save_result(uuid) from public, anon;
grant execute on function public.board_save_result(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. The timeline to share: minutes, score changes, cards as counts. No name.
-- ---------------------------------------------------------------------------
create or replace function public.board_share_timeline(p_event uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  e      public.events;
  v_show boolean;
begin
  select * into e from public.events where id = p_event;
  if e.id is null or e.team_id is null or auth.uid() is null
     or not (coalesce(app_private.is_team_coach(e.team_id), false) or coalesce(app_private.is_team_member(e.team_id), false)) then
    raise exception 'that game is another squad''s' using errcode = '42501';
  end if;
  if not coalesce(app_private.pro_feature_on(e.team_id, 'match_board'), false) then
    raise exception 'Coach Pro is not on for this team' using errcode = '42501';
  end if;
  v_show := e.fixture_id is not null or app_private.scores_shown(e.team_id);
  return (
    with rows as (
      select k.kind, k.minute, k.stoppage, k.period, k.created_at, k.detail,
             coalesce(k.client_id, k.id)::text collate "C" as ord
        from public.event_ticker k where k.event_id = p_event and k.undone_at is null
    ), scored as (
      select r.*,
             count(*) filter (where r.kind = 'goal_for') over w as ours,
             count(*) filter (where r.kind = 'goal_against') over w as theirs
        from rows r window w as (order by r.created_at, r.ord)
    )
    select jsonb_build_object(
      'team', (select t.name from public.teams t where t.id = e.team_id),
      'opponent', e.opponent, 'starts_at', e.starts_at, 'scores_shown', v_show,
      'kicked_off', exists (select 1 from rows where kind = 'kick_off'),
      'finished', exists (select 1 from rows where kind = 'full_time'),
      'score', case when v_show then jsonb_build_object(
                 'ours', (select count(*) from rows where kind = 'goal_for'),
                 'theirs', (select count(*) from rows where kind = 'goal_against')) end,
      'pens', case when exists (select 1 from rows where kind in ('pen_for', 'pen_against')) then jsonb_build_object(
                 'ours', (select count(*) from rows where kind = 'pen_for' and (detail ->> 'scored')::boolean),
                 'theirs', (select count(*) from rows where kind = 'pen_against' and (detail ->> 'scored')::boolean)) end,
      'cards', jsonb_build_object(
        'ours', jsonb_build_object(
          'yellow', (select count(*) from rows where kind = 'yellow' and coalesce(detail ->> 'side', 'us') <> 'them'),
          'red', (select count(*) from rows where kind = 'red' and coalesce(detail ->> 'side', 'us') <> 'them'),
          'blue', (select count(*) from rows where kind = 'blue' and coalesce(detail ->> 'side', 'us') <> 'them')),
        'theirs', jsonb_build_object(
          'yellow', (select count(*) from rows where kind = 'yellow' and detail ->> 'side' = 'them'),
          'red', (select count(*) from rows where kind = 'red' and detail ->> 'side' = 'them'),
          'blue', (select count(*) from rows where kind = 'blue' and detail ->> 'side' = 'them'))),
      'subs', (select count(*) from rows where kind = 'sub'),
      'moments', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'kind', s.kind, 'minute', s.minute, 'stoppage', s.stoppage, 'period', s.period,
                 'ours', case when v_show then s.ours end, 'theirs', case when v_show then s.theirs end)
               order by s.created_at, s.ord)
          from scored s
         where s.kind in ('kick_off', 'goal_for', 'goal_against', 'half_time', 'full_time')), '[]'::jsonb))
  );
end;
$fn$;
revoke execute on function public.board_share_timeline(uuid) from public, anon;
grant execute on function public.board_share_timeline(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. The score for anyone: 0343's sum, in one place.
-- ---------------------------------------------------------------------------
-- The games of one competition between two moments, each as the public sees
-- it (teams, kick-off, score, state), with the two teams' ids beside it for
-- the caller to choose by. Never called by a browser.
create or replace function app_private.live_games(p_competition uuid, p_from timestamptz, p_to timestamptz)
returns table (id uuid, starts_at timestamptz, ground text, field_label text, home_team uuid, away_team uuid, game jsonb)
language sql stable security definer set search_path = public as $fn$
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
      cross join lateral app_private.division_rules(f.competition_id, f.division) r
     where f.competition_id = p_competition and f.starts_at >= p_from and f.starts_at < p_to and f.status <> 'bye'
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
        -- Each club's own ticker — or its match board, which writes the same
        -- rows (0453) — on its mirror of this fixture, turned from "ours /
        -- theirs" into home / away by which side that club's team is.
        select max(s.home)::integer as home, max(s.away)::integer as away,
               min(s.kick_off_at) as kick_off_at, max(s.half_at) as half_at, max(s.last_at) as last_at,
               bool_or(s.full) as full, bool_or(s.goals > 0) as goals
          from (
            select case when e.team_id = g.home_team then count(*) filter (where k.kind = 'goal_for') else count(*) filter (where k.kind = 'goal_against') end as home,
                   case when e.team_id = g.home_team then count(*) filter (where k.kind = 'goal_against') else count(*) filter (where k.kind = 'goal_for') end as away,
                   count(*) filter (where k.kind in ('goal_for', 'goal_against')) as goals,
                   min(k.created_at) filter (where k.kind = 'kick_off') as kick_off_at,
                   max(k.created_at) filter (where k.kind = 'half_time') as half_at,
                   -- 0454: a restart tapped on a board is the end of half time.
                   max(k.created_at) filter (where k.kind in ('kick_off', 'goal_for', 'goal_against', 'half_time', 'full_time', 'period_start')) as last_at,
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
  select s.id, s.starts_at, s.ground, s.field_label, s.home_team, s.away_team,
         jsonb_build_object(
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
           -- The minute is only known in the first half: a free ticker has no restart.
           'minute', case when s.state = 'live' and s.kick_off_at is not null and s.half_at is null
                               and now() - s.kick_off_at < make_interval(mins => (s.mins + 1) / 2)
                          then greatest(1, ceil(extract(epoch from (now() - s.kick_off_at)) / 60)::integer) end,
           'reason', case when s.status in ('cancelled', 'postponed') then nullif(btrim(coalesce(s.cancel_reason, '')), '') end)
    from stated s;
$fn$;
revoke execute on function app_private.live_games(uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- The league's page (0343): the same answer, from the shared sum.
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
  v_from := v_today::timestamp at time zone v_tz;
  v_to := (v_today + 1)::timestamp at time zone v_tz;

  select coalesce(jsonb_agg(l.game order by l.ground nulls last, l.field_label nulls last, l.starts_at, l.id), '[]'::jsonb)
    into v_games
    from app_private.live_games(c.id, v_from, v_to) l;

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

-- A club's own games today, for its website (item 36). Only fixtures of a
-- published competition that Squadroom runs: what the league's own public
-- pages already show. Null until the club adds its website.
create or replace function public.public_club_live_today(p_slug text)
returns jsonb
language plpgsql stable security definer set search_path = public
as $fn$
declare
  a       public.academies;
  v_tz    text;
  v_today date;
  v_from  timestamptz;
  v_to    timestamptz;
  v_games jsonb;
begin
  select * into a from public.academies where slug = lower(btrim(p_slug));
  if a.id is null or not coalesce(app_private.feature_on(a.id, 'club_site'), false) then
    return null;
  end if;
  v_tz := coalesce(a.timezone, 'Australia/Sydney');
  v_today := (now() at time zone v_tz)::date;
  v_from := v_today::timestamp at time zone v_tz;
  v_to := (v_today + 1)::timestamp at time zone v_tz;

  select coalesce(jsonb_agg(
           l.game || jsonb_build_object(
             'competition', c.name, 'competition_slug', c.public_slug,
             'our_side', case when ht.academy_id = a.id then 'home' else 'away' end,
             'our_team', case when ht.academy_id = a.id then ht.name else awt.name end)
           order by l.starts_at, l.id), '[]'::jsonb)
    into v_games
    from public.competitions c
    cross join lateral app_private.live_games(c.id, v_from, v_to) l
    left join public.teams ht on ht.id = l.home_team
    left join public.teams awt on awt.id = l.away_team
   where c.published_at is not null and c.public_slug is not null and c.mode::text <> 'comms_only'
     and (ht.academy_id = a.id or awt.academy_id = a.id)
     and exists (select 1 from public.fixtures f
                   join public.competition_entries ce on ce.id in (f.home_entry_id, f.away_entry_id)
                   join public.teams t on t.id = ce.team_id
                  where f.competition_id = c.id and f.starts_at >= v_from and f.starts_at < v_to and t.academy_id = a.id);

  return jsonb_build_object('club', a.name, 'timezone', v_tz, 'today', v_today, 'at', now(), 'games', v_games);
end;
$fn$;
revoke execute on function public.public_club_live_today(text) from public, anon, authenticated;
grant execute on function public.public_club_live_today(text) to anon, authenticated;
insert into app_private.anon_callable (proname, why) values
  ('public_club_live_today', 'a club''s website (its club_site switch): today''s games of its teams that are fixtures of a published competition — teams, kick-off, score and state, the league''s own public answer — never a friendly, a player or any person')
on conflict (proname) do update set why = excluded.why;
