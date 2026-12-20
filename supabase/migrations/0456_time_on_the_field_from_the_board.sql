-- 0456 — automatic time on the field per player (hiro item 26; Joey, 20 Dec 2026).
--
-- "Automatic time-on-field per player."
--
-- Worked out from the board's rows (0453), which are the source of truth:
-- who was on at kick-off, every substitution, a red card, each period's
-- start and end, a stopped clock — and an undone row counts for nothing. A
-- player's time is PLAYING time: the clock's, so the half-time break is
-- nobody's minutes and added time is everybody's who was on.
--
-- `app_private.board_minutes` is this sum in the database. The phone does
-- the same sum for a game with no signal (`lib/match-board/derive.ts`), row
-- for row, and `scripts/test-hiro-26-time-on-field.mjs` fails if the two
-- differ by a millisecond on a scripted game with substitutions, a red
-- card, added time, extra time and an undo. A rule changed here is changed
-- there.
--
-- At full time the minutes go into `event_player_stats.minutes` — the
-- number a coach used to type — and say where they came from:
--   board   worked out from the board;
--   typed   typed by the coach, no board;
--   edited  the board's number, corrected by the coach afterwards. A
--           correction wins: saving the board again never writes over it.
-- Nothing is written for a game the board was not used on.

alter table public.event_player_stats
  add column if not exists minutes_source text check (minutes_source in ('typed', 'board', 'edited'));

-- Where a row's minutes came from, kept by the table itself: no screen sets it.
create or replace function app_private.stats_minutes_source()
returns trigger language plpgsql set search_path = public as $fn$
declare
  v_board boolean := coalesce(current_setting('squadroom.board_save', true), '') = '1';
begin
  if tg_op = 'INSERT' then
    new.minutes_source := case when new.minutes is null then null when v_board then 'board' else 'typed' end;
  elsif new.minutes is distinct from old.minutes then
    new.minutes_source := case when v_board then 'board'
                               when old.minutes_source in ('board', 'edited') then 'edited'
                               when new.minutes is null then null
                               else 'typed' end;
  else
    new.minutes_source := old.minutes_source;
  end if;
  return new;
end;
$fn$;
revoke execute on function app_private.stats_minutes_source() from public, anon, authenticated;
drop trigger if exists event_player_stats_minutes_source on public.event_player_stats;
create trigger event_player_stats_minutes_source
  before insert or update on public.event_player_stats
  for each row execute function app_private.stats_minutes_source();
update public.event_player_stats set minutes_source = 'typed' where minutes is not null and minutes_source is null;

-- ---------------------------------------------------------------------------
-- The sum. { "game_ms": …, "players": { "<player>": { "on_ms": …, "on": true } } }
-- ---------------------------------------------------------------------------
create or replace function app_private.board_minutes(p_event uuid, p_now timestamptz default now())
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_on      uuid[] := '{}';
  v_sent    uuid[] := '{}';
  v_squad   uuid[] := '{}';
  v_ms      jsonb := '{}'::jsonb;
  v_game    bigint := 0;
  v_running boolean := false;
  v_in      boolean := false;
  v_fin     boolean := false;
  v_last    bigint := 0;
  v_at      bigint;
  v_d       bigint;
  v_p       uuid;
  v_off     uuid;
  v_come    uuid;
  v_line    jsonb;
  r         record;
begin
  -- Before kick-off the side is the set-up's; a kick-off from the board carries its own.
  select b.lineup into v_line from public.match_boards b where b.event_id = p_event;
  if v_line is not null then
    select coalesce(array_agg(distinct (o ->> 'p')::uuid), '{}') into v_on
      from jsonb_array_elements(coalesce(v_line -> 'on', '[]'::jsonb)) o where o ->> 'p' is not null;
    select v_on || coalesce(array_agg((x #>> '{}')::uuid), '{}') into v_squad
      from jsonb_array_elements(coalesce(v_line -> 'bench', '[]'::jsonb)) x;
  end if;

  for r in
    select k.kind, k.player_id, k.detail, floor(extract(epoch from k.created_at) * 1000)::bigint as at
      from public.event_ticker k
     where k.event_id = p_event and k.undone_at is null
     order by floor(extract(epoch from k.created_at) * 1000), (coalesce(k.client_id, k.id)::text collate "C")
  loop
    v_at := r.at;
    if v_running then
      v_d := greatest(0, v_at - v_last);
      v_game := v_game + v_d;
      foreach v_p in array v_on loop
        v_ms := jsonb_set(v_ms, array[v_p::text], to_jsonb(coalesce((v_ms ->> v_p::text)::bigint, 0) + v_d));
      end loop;
    end if;
    v_last := v_at;

    if r.kind = 'kick_off' then
      v_in := true; v_running := true;
      if jsonb_typeof(r.detail -> 'on') = 'array' then
        select coalesce(array_agg(distinct (o ->> 'p')::uuid), '{}') into v_on
          from jsonb_array_elements(r.detail -> 'on') o where o ->> 'p' is not null;
        v_squad := v_squad || v_on;
        if jsonb_typeof(r.detail -> 'bench') = 'array' then
          select v_squad || coalesce(array_agg((x #>> '{}')::uuid), '{}') into v_squad
            from jsonb_array_elements(r.detail -> 'bench') x where jsonb_typeof(x) = 'string';
        end if;
      end if;
    elsif r.kind = 'period_start' then
      v_in := true; v_running := true;
    elsif r.kind in ('half_time', 'period_end') then
      v_in := false; v_running := false;
    elsif r.kind = 'full_time' then
      v_fin := true; v_in := false; v_running := false;
    elsif r.kind = 'pause' then
      if v_in then v_running := false; end if;
    elsif r.kind = 'resume' then
      if v_in then v_running := true; end if;
    elsif r.kind = 'red' then
      -- Sent off: off the field from this moment.
      if r.player_id is not null and coalesce(r.detail ->> 'side', '') <> 'them' then
        v_on := array_remove(v_on, r.player_id);
        if not r.player_id = any (v_sent) then v_sent := v_sent || r.player_id; end if;
        v_squad := v_squad || r.player_id;
      end if;
    elsif r.kind = 'sub' then
      v_off := case when jsonb_typeof(r.detail -> 'off') = 'string' and r.detail ->> 'off' <> '' then (r.detail ->> 'off')::uuid end;
      v_come := case when jsonb_typeof(r.detail -> 'on') = 'string' and r.detail ->> 'on' <> '' then (r.detail ->> 'on')::uuid end;
      if v_off is not null then v_on := array_remove(v_on, v_off); end if;
      if v_come is not null and not v_come = any (v_on) and not v_come = any (v_sent) then
        v_on := v_on || v_come;
        v_squad := v_squad || v_come;
      end if;
    end if;
  end loop;

  if v_running and not v_fin then
    v_d := greatest(0, floor(extract(epoch from p_now) * 1000)::bigint - v_last);
    v_game := v_game + v_d;
    foreach v_p in array v_on loop
      v_ms := jsonb_set(v_ms, array[v_p::text], to_jsonb(coalesce((v_ms ->> v_p::text)::bigint, 0) + v_d));
    end loop;
  end if;

  return jsonb_build_object(
    'game_ms', v_game, 'finished', v_fin,
    'players', coalesce((
      select jsonb_object_agg(s.p::text, jsonb_build_object('on_ms', coalesce((v_ms ->> s.p::text)::bigint, 0), 'on', s.p = any (v_on)))
        from (select distinct x as p from unnest(v_squad) x) s), '{}'::jsonb));
end;
$fn$;
revoke execute on function app_private.board_minutes(uuid, timestamptz) from public, anon, authenticated;

-- Whole minutes from playing time: to the nearest, a half going up.
create or replace function app_private.whole_minutes(p_ms bigint)
returns integer language sql immutable as $$
  select ((coalesce(p_ms, 0) + 30000) / 60000)::integer;
$$;
revoke execute on function app_private.whole_minutes(bigint) from public, anon;

-- For the coach's board: each player's time now, and what was saved.
create or replace function public.board_minutes(p_event uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  e public.events;
  m jsonb;
begin
  e := app_private.board_event_row(p_event);
  m := app_private.board_minutes(p_event, now());
  return jsonb_build_object(
    'game_ms', (m ->> 'game_ms')::bigint, 'finished', (m ->> 'finished')::boolean,
    'saved', exists (select 1 from public.match_boards b where b.event_id = p_event and b.result_saved_at is not null),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', pl.id, 'name', pl.full_name,
               'on_ms', (x.value ->> 'on_ms')::bigint, 'on', (x.value ->> 'on')::boolean,
               'minutes', app_private.whole_minutes((x.value ->> 'on_ms')::bigint),
               'saved_minutes', s.minutes, 'source', s.minutes_source)
             order by (x.value ->> 'on_ms')::bigint desc, pl.full_name)
        from jsonb_each(m -> 'players') x
        join public.players pl on pl.id = x.key::uuid
        left join public.event_player_stats s on s.event_id = p_event and s.player_id = pl.id), '[]'::jsonb));
end;
$fn$;
revoke execute on function public.board_minutes(uuid) from public, anon;
grant execute on function public.board_minutes(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Full time: the result, the goals and now the minutes (0454's function, whole).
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
  v_m      jsonb;
  v_n      integer := 0;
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

  -- 0456: time on the field, for everyone in the squad on the day (an
  -- unused substitute's 0 is what makes "share of available minutes" fair).
  -- Only when the board held a side; never over a coach's own correction.
  v_m := app_private.board_minutes(p_event, now());
  if (v_m ->> 'game_ms')::bigint > 0 and v_m -> 'players' <> '{}'::jsonb then
    perform set_config('squadroom.board_save', '1', true);
    insert into public.event_player_stats (academy_id, event_id, player_id, minutes, entered_by)
    select e.academy_id, p_event, pl.id, least(150, app_private.whole_minutes((x.value ->> 'on_ms')::bigint)), auth.uid()
      from jsonb_each(v_m -> 'players') x
      join public.players pl on pl.id = x.key::uuid and pl.academy_id = e.academy_id
    on conflict (event_id, player_id) do update
      set minutes = excluded.minutes, updated_at = now()
      where public.event_player_stats.minutes_source is distinct from 'edited';
    get diagnostics v_n = row_count;
    perform set_config('squadroom.board_save', '', true);
  end if;

  v_def := app_private.board_defaults(p_event);
  insert into public.match_boards (event_id, academy_id, format, formation, periods, period_minutes, extra_minutes, result_saved_at, game_ms, updated_by)
  values (p_event, e.academy_id, (v_def ->> 'format')::smallint, v_def ->> 'formation', 2,
          (v_def ->> 'period_minutes')::smallint, (v_def ->> 'extra_minutes')::smallint, now(),
          -- The game's playing time is kept only where the board held a side: a season's minutes count those games.
          case when v_n > 0 then (v_m ->> 'game_ms')::bigint end, auth.uid())
  on conflict (event_id) do update
    set result_saved_at = coalesce(public.match_boards.result_saved_at, now()),
        game_ms = coalesce(excluded.game_ms, public.match_boards.game_ms), updated_at = now();

  return jsonb_build_object('ok', true, 'ours', v_ours, 'theirs', v_theirs, 'result_written', v_result,
                            'in_competition', e.fixture_id is not null, 'scores_shown', v_show, 'minutes_written', v_n);
end;
$fn$;
revoke execute on function public.board_save_result(uuid) from public, anon;
grant execute on function public.board_save_result(uuid) to authenticated;
