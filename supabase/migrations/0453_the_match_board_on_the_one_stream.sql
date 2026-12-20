-- 0453 — the live match board, on the one stream (hiro item 25; Joey, 20 Dec 2026).
--
-- "Live match board: formation, who's on and longest on, drag-and-drop subs
--  and swaps, one-tap goals/assists/cards for either side with minute and
--  half, smart clock (halves, extra time, penalties, undo), offline. Every
--  action is a match event; score live to parents, followers and the club
--  website; shareable timeline after."
--
-- THE DECISION: the board writes `event_ticker` (0203), the table the free
-- ticker writes, and no second table. A goal on the board IS a `goal_for`
-- row there, a kick-off a `kick_off`, full time a `full_time`. So every
-- reader that already exists — `event_live` (the squad's live block and the
-- hero), `app_private.live_score`, `public_live_today` (0343: the league's
-- public page and a follower's header), the club's game-day views (0251,
-- 0283) — reads the board's game with no change, and nothing can be counted
-- twice: there is one row per thing that happened. A second table beside it
-- would have needed every one of those readers taught to add or to choose.
--
-- What the board adds to the row: the period, the minutes over the period's
-- length, a `detail` (who came on and off, the formation, a penalty scored
-- or missed) and where it came from. And new kinds the free ticker never
-- writes: period_start, period_end, pause, resume, blue, sub, swap,
-- formation, pen_for, pen_against. An own goal is a `goal_for` or a
-- `goal_against` with `detail.own_goal` and nobody named, so the score is
-- still a count of two kinds.
--
-- The free ticker's readers show only the eight kinds they have always
-- known: a substitution is the coach's business on the board, not a line in
-- a family's timeline.
--
-- `created_at` is WHEN IT HAPPENED, by the phone that tapped it (the ticker
-- has done this for a kick-off since 0218). The clock and every player's
-- time on the field are worked out from these times, so they are the same
-- after a reload, on a locked phone, on another coach's phone, and for an
-- action that reached the database an hour late.
--
-- Gate: the club's switch `match_board` AND the team's Coach Pro
-- (`app_private.pro_feature_on`, 0450), and the squad's coach or manager
-- (`is_team_coach`). A parent can never write a row: there is no write
-- policy on the table, and every function here refuses them.

-- ---------------------------------------------------------------------------
-- 1. The row.
-- ---------------------------------------------------------------------------
alter table public.event_ticker
  add column if not exists period   smallint check (period is null or period between 1 and 8),
  add column if not exists stoppage smallint check (stoppage is null or stoppage between 1 and 60),
  add column if not exists detail   jsonb,
  add column if not exists source   text not null default 'ticker' check (source in ('ticker', 'board'));

alter table public.event_ticker drop constraint if exists event_ticker_kind_check;
alter table public.event_ticker add constraint event_ticker_kind_check check (kind in (
  'kick_off', 'goal_for', 'goal_against', 'half_time', 'full_time', 'yellow', 'red', 'note',
  'period_start', 'period_end', 'pause', 'resume', 'blue', 'sub', 'swap', 'formation', 'pen_for', 'pen_against'));

-- The kinds the free ticker and a family's timeline know.
create or replace function app_private.ticker_kinds()
returns text[] language sql immutable as $$
  select array['kick_off', 'goal_for', 'goal_against', 'half_time', 'full_time', 'yellow', 'red', 'note'];
$$;
revoke execute on function app_private.ticker_kinds() from public, anon;
grant execute on function app_private.ticker_kinds() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. The set-up: the size of game, the shape, the periods, who starts.
-- ---------------------------------------------------------------------------
create table if not exists public.match_boards (
  event_id        uuid primary key,
  academy_id      uuid not null references public.academies(id) on delete cascade,
  format          smallint not null check (format in (5, 7, 9, 11)),
  formation       text not null check (formation ~ '^(free|[0-9](-[0-9]){0,4})$'),
  periods         smallint not null default 2 check (periods in (2, 4)),
  period_minutes  smallint not null check (period_minutes between 5 and 60),
  extra_minutes   smallint not null default 5 check (extra_minutes between 1 and 30),
  -- { "on": [{ "p": player, "slot": 0, "x": 50, "y": 90 }], "bench": [player, …] }
  lineup          jsonb not null default '{"on": [], "bench": []}'::jsonb,
  -- Set by board_save_result (0454): the result, goals and minutes went into the game.
  result_saved_at timestamptz,
  -- The game's playing time when it was saved (0456), for a season's share of minutes.
  game_ms         bigint,
  updated_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  foreign key (event_id, academy_id) references public.events(id, academy_id) on delete cascade
);
alter table public.match_boards enable row level security;
revoke all on public.match_boards from anon, authenticated;
grant select on public.match_boards to authenticated;
drop policy if exists match_boards_read on public.match_boards;
-- The squad's coach or manager reads it; it is written only through board_setup.
create policy match_boards_read on public.match_boards for select to authenticated
  using ((select app_private.is_team_coach(app_private.event_team(event_id))));

-- ---------------------------------------------------------------------------
-- 3. Who may run a game's board.
-- ---------------------------------------------------------------------------
create or replace function app_private.board_event_row(p_event uuid)
returns public.events
language plpgsql stable security definer set search_path = public as $fn$
declare
  e public.events;
begin
  select * into e from public.events where id = p_event;
  if e.id is null or e.team_id is null or auth.uid() is null
     or not coalesce(app_private.is_team_coach(e.team_id), false) then
    raise exception 'only the squad''s coach or manager runs the match board' using errcode = '42501';
  end if;
  if not coalesce(app_private.pro_feature_on(e.team_id, 'match_board'), false) then
    raise exception 'Coach Pro is not on for this team' using errcode = '42501';
  end if;
  if e.type not in ('match', 'tournament') then
    raise exception 'only a game has a match board' using errcode = '22023';
  end if;
  return e;
end;
$fn$;
revoke execute on function app_private.board_event_row(uuid) from public, anon;
grant execute on function app_private.board_event_row(uuid) to authenticated;

-- The usual game for a squad: players a side and minutes a period from its
-- age group (MiniRoos and junior football in Australia), or the length the
-- competition gives a fixture.
create or replace function app_private.board_defaults(p_event uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  e        public.events;
  v_age    integer;
  v_format integer;
  v_mins   integer;
  v_len    integer;
begin
  select * into e from public.events where id = p_event;
  select app_private.age_number(t.age_group) into v_age from public.teams t where t.id = e.team_id;
  v_format := case when v_age is null then 11 when v_age <= 7 then 5 when v_age <= 9 then 7 when v_age <= 11 then 9 else 11 end;
  v_mins := case when v_age is null then 45 when v_age <= 7 then 15 when v_age <= 9 then 20 when v_age <= 11 then 25
                 when v_age <= 13 then 30 when v_age <= 14 then 35 when v_age <= 16 then 40 else 45 end;
  if e.fixture_id is not null then
    select coalesce(f.duration_mins, r.match_length_mins) into v_len
      from public.fixtures f cross join lateral app_private.division_rules(f.competition_id, f.division) r
     where f.id = e.fixture_id;
    if v_len is not null and v_len >= 10 then
      v_mins := greatest(5, least(60, v_len / 2));
    end if;
  end if;
  return jsonb_build_object(
    'format', v_format,
    'formation', case v_format when 5 then '1-2-1' when 7 then '2-3-1' when 9 then '3-2-3' else '4-3-3' end,
    'periods', 2, 'period_minutes', v_mins, 'extra_minutes', case when v_mins >= 40 then 15 when v_mins >= 30 then 10 else 5 end,
    'lineup', jsonb_build_object('on', '[]'::jsonb, 'bench', '[]'::jsonb));
end;
$fn$;
revoke execute on function app_private.board_defaults(uuid) from public, anon;

-- ---------------------------------------------------------------------------
-- 4. Reading the board: the set-up, the squad and every row of the game.
-- ---------------------------------------------------------------------------
create or replace function public.match_board(p_event uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  e     public.events;
  b     public.match_boards;
  t     public.teams;
  v_def jsonb;
begin
  e := app_private.board_event_row(p_event);
  select * into b from public.match_boards where event_id = p_event;
  select * into t from public.teams where id = e.team_id;
  v_def := app_private.board_defaults(p_event);
  return jsonb_build_object(
    'event', jsonb_build_object(
      'id', e.id, 'title', e.title, 'opponent', e.opponent, 'starts_at', e.starts_at, 'team_id', e.team_id,
      'team', t.name, 'academy_id', e.academy_id, 'in_competition', e.fixture_id is not null,
      'cancelled', e.cancelled_at is not null,
      'our_score', e.our_score, 'their_score', e.their_score),
    -- 0251: MiniRoos keep no score.
    'scores_shown', e.fixture_id is not null or app_private.scores_shown(e.team_id),
    -- A blue card is offered where the club keeps them.
    'blue_cards', coalesce(app_private.feature_on(e.academy_id, 'blue_cards'), false),
    'window_open', now() >= e.starts_at - interval '30 minutes' and e.cancelled_at is null,
    'saved', b.event_id is not null,
    'setup', case when b.event_id is null then v_def else jsonb_build_object(
      'format', b.format, 'formation', b.formation, 'periods', b.periods,
      'period_minutes', b.period_minutes, 'extra_minutes', b.extra_minutes, 'lineup', b.lineup) end,
    'result_saved_at', b.result_saved_at,
    -- The team sheet (0125), when there is one: who starts, in the coach's order.
    'sheet', coalesce((
      select jsonb_agg(jsonb_build_object('player_id', lp.player_id, 'role', lp.role, 'position', lp.position) order by lp.role, lp.sort_order)
        from public.event_lineups l join public.event_lineup_players lp on lp.lineup_id = l.id
       where l.event_id = p_event), '[]'::jsonb),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', pl.id, 'name', pl.full_name, 'first', coalesce(nullif(btrim(pl.preferred_name), ''), split_part(pl.full_name, ' ', 1)),
               'number', (select sn.number from public.squad_numbers sn where sn.player_id = pl.id and sn.season = t.season limit 1),
               'rsvp', (select r.status::text from public.event_rsvps r where r.event_id = p_event and r.player_id = pl.id limit 1))
             order by pl.full_name)
        from public.players pl where pl.team_id = e.team_id), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', coalesce(k.client_id, k.id), 'kind', k.kind, 'at', k.created_at, 'period', k.period, 'minute', k.minute,
               'stoppage', k.stoppage, 'player', k.player_id, 'assist', k.assist_id, 'note', k.note, 'detail', k.detail,
               'source', k.source, 'undone', k.undone_at is not null)
             order by k.created_at, (coalesce(k.client_id, k.id)::text collate "C"))
        from public.event_ticker k where k.event_id = p_event), '[]'::jsonb),
    'server_now', now());
end;
$fn$;
revoke execute on function public.match_board(uuid) from public, anon;
grant execute on function public.match_board(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. The set-up, before kick-off. Only the keys given are changed, so the
--    line-up planner (item 27) and a playbook formation (item 30) can each
--    hand over their part.
-- ---------------------------------------------------------------------------
create or replace function public.board_setup(p_event uuid, p_setup jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  e       public.events;
  v_now   jsonb;
  v_new   jsonb;
  v_ids   uuid[];
  v_fmt   integer;
  v_shape text;
begin
  e := app_private.board_event_row(p_event);
  if e.cancelled_at is not null then
    raise exception 'that game is off' using errcode = '22023';
  end if;
  if exists (select 1 from public.event_ticker k where k.event_id = p_event and k.kind = 'kick_off' and k.undone_at is null) then
    raise exception 'the game has started — changes now go on the board' using errcode = '22023';
  end if;
  select jsonb_build_object('format', b.format, 'formation', b.formation, 'periods', b.periods,
                            'period_minutes', b.period_minutes, 'extra_minutes', b.extra_minutes, 'lineup', b.lineup)
    into v_now from public.match_boards b where b.event_id = p_event;
  v_new := coalesce(v_now, app_private.board_defaults(p_event))
           || (coalesce(p_setup, '{}'::jsonb) - array(select k from jsonb_object_keys(coalesce(p_setup, '{}'::jsonb)) k
                                                      where k not in ('format', 'formation', 'periods', 'period_minutes', 'extra_minutes', 'lineup')));
  v_fmt := (v_new ->> 'format')::integer;
  v_shape := v_new ->> 'formation';
  if v_fmt not in (5, 7, 9, 11) then
    raise exception 'a game is 5, 7, 9 or 11 a side' using errcode = '22023';
  end if;
  -- A shape is "free", or lines that add up to the outfield players.
  if v_shape <> 'free' and (v_shape !~ '^[0-9](-[0-9]){0,4}$'
     or (select sum(x::integer) from unnest(string_to_array(v_shape, '-')) x) <> v_fmt - 1) then
    raise exception 'that shape does not fit % a side', v_fmt using errcode = '22023';
  end if;
  if jsonb_typeof(v_new -> 'lineup') <> 'object'
     or jsonb_typeof(coalesce(v_new -> 'lineup' -> 'on', '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(v_new -> 'lineup' -> 'bench', '[]'::jsonb)) <> 'array' then
    raise exception 'that is not a line-up' using errcode = '22023';
  end if;
  select array_agg(x) into v_ids from (
    select (o ->> 'p')::uuid as x from jsonb_array_elements(coalesce(v_new -> 'lineup' -> 'on', '[]'::jsonb)) o
    union all
    select (b #>> '{}')::uuid from jsonb_array_elements(coalesce(v_new -> 'lineup' -> 'bench', '[]'::jsonb)) b) s;
  if jsonb_array_length(coalesce(v_new -> 'lineup' -> 'on', '[]'::jsonb)) > v_fmt then
    raise exception 'that is more than % on the pitch', v_fmt using errcode = '22023';
  end if;
  if exists (select 1 from unnest(coalesce(v_ids, '{}'::uuid[])) x
              where not exists (select 1 from public.players pl where pl.id = x and pl.team_id = e.team_id)) then
    raise exception 'that player is not on this squad' using errcode = '22023';
  end if;
  if (select count(*) <> count(distinct x) from unnest(coalesce(v_ids, '{}'::uuid[])) x) then
    raise exception 'a player is in the line-up twice' using errcode = '22023';
  end if;

  insert into public.match_boards (event_id, academy_id, format, formation, periods, period_minutes, extra_minutes, lineup, updated_by)
  values (p_event, e.academy_id, v_fmt, v_shape, (v_new ->> 'periods')::smallint, (v_new ->> 'period_minutes')::smallint,
          (v_new ->> 'extra_minutes')::smallint,
          jsonb_build_object('on', coalesce(v_new -> 'lineup' -> 'on', '[]'::jsonb), 'bench', coalesce(v_new -> 'lineup' -> 'bench', '[]'::jsonb)),
          auth.uid())
  on conflict (event_id) do update
    set format = excluded.format, formation = excluded.formation, periods = excluded.periods,
        period_minutes = excluded.period_minutes, extra_minutes = excluded.extra_minutes,
        lineup = excluded.lineup, updated_by = excluded.updated_by, updated_at = now();
  return jsonb_build_object('ok', true);
end;
$fn$;
revoke execute on function public.board_setup(uuid, jsonb) from public, anon;
grant execute on function public.board_setup(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. An action on the board: one row, once.
-- ---------------------------------------------------------------------------
-- p_client_id is made on the phone: the same action sent twice (its answer
-- lost to a bad signal, or replayed from the phone's queue) is one row.
-- p_at is when it was tapped. The lines that go to the squad's chat (and so
-- to a push) name no child: the timeline inside the squad does.
create or replace function public.board_event(
  p_event     uuid,
  p_client_id uuid,
  p_kind      text,
  p_at        timestamptz default null,
  p_period    integer default null,
  p_minute    integer default null,
  p_stoppage  integer default null,
  p_player    uuid default null,
  p_assist    uuid default null,
  p_note      text default null,
  p_detail    jsonb default null
) returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  e        public.events;
  v_at     timestamptz;
  v_id     uuid;
  v_ours   integer;
  v_theirs integer;
  v_show   boolean;
  v_tally  text;
  v_min    text;
  v_body   text;
  v_chan   uuid;
  v_msg    uuid;
  v_opp    text;
  v_them   boolean;
  v_pf     integer;
  v_pa     integer;
  v_x      uuid;
  v_note   text := nullif(btrim(coalesce(p_note, '')), '');
begin
  e := app_private.board_event_row(p_event);
  if e.cancelled_at is not null then
    raise exception 'that game is off' using errcode = '22023';
  end if;
  if p_client_id is null then
    raise exception 'an action needs its own id' using errcode = '22023';
  end if;
  -- Sent before: already in. Not a second goal, and not a refusal either.
  if exists (select 1 from public.event_ticker k where k.event_id = p_event and k.client_id = p_client_id) then
    return jsonb_build_object('ok', true, 'again', true);
  end if;
  if p_kind not in ('kick_off', 'goal_for', 'goal_against', 'half_time', 'full_time', 'yellow', 'red', 'note',
                    'period_start', 'period_end', 'pause', 'resume', 'blue', 'sub', 'swap', 'formation', 'pen_for', 'pen_against') then
    raise exception 'that is not a thing that happens in a game' using errcode = '22023';
  end if;
  if now() < e.starts_at - interval '30 minutes' then
    raise exception 'the board opens half an hour before kick-off' using errcode = '22023';
  end if;
  if exists (select 1 from public.event_ticker k where k.event_id = p_event and k.kind = 'full_time' and k.undone_at is null) then
    raise exception 'the game is over — undo full time if it was a slip' using errcode = '22023';
  end if;
  if p_kind = 'kick_off' and exists (select 1 from public.event_ticker k where k.event_id = p_event and k.kind = 'kick_off' and k.undone_at is null) then
    raise exception 'kick-off is already in' using errcode = '22023';
  end if;
  if p_kind <> 'kick_off' and not exists (select 1 from public.event_ticker k where k.event_id = p_event and k.kind = 'kick_off' and k.undone_at is null) then
    raise exception 'kick off first' using errcode = '22023';
  end if;
  if p_kind = 'blue' and not coalesce(app_private.feature_on(e.academy_id, 'blue_cards'), false) then
    raise exception 'this club does not keep blue cards' using errcode = '22023';
  end if;
  -- Every player named, in the row or its detail, is on this squad.
  for v_x in
    select x from unnest(array[p_player, p_assist]) x where x is not null
    union select (p_detail ->> k)::uuid from unnest(array['on', 'off', 'a', 'b', 'p']) k
           where jsonb_typeof(p_detail -> k) = 'string'
    union select (o ->> 'p')::uuid from jsonb_array_elements(case when jsonb_typeof(p_detail -> 'on') = 'array' then p_detail -> 'on' else '[]'::jsonb end) o
    union select (b #>> '{}')::uuid from jsonb_array_elements(case when jsonb_typeof(p_detail -> 'bench') = 'array' then p_detail -> 'bench' else '[]'::jsonb end) b
  loop
    if not exists (select 1 from public.players pl where pl.id = v_x and pl.team_id = e.team_id) then
      raise exception 'that player is not on this squad' using errcode = '22023';
    end if;
  end loop;

  -- When it happened: the phone's word, unless it is in the future or from
  -- before the game could have begun.
  v_at := coalesce(p_at, now());
  if v_at > now() + interval '2 minutes' or v_at < e.starts_at - interval '2 hours' then
    v_at := now();
  end if;

  insert into public.event_ticker (academy_id, event_id, kind, player_id, assist_id, minute, note, created_by, client_id, created_at,
                                   period, stoppage, detail, source)
  values (e.academy_id, p_event, p_kind, p_player, p_assist,
          case when p_minute is null then null else greatest(0, least(130, p_minute)) end,
          v_note, auth.uid(), p_client_id, v_at,
          case when p_period between 1 and 8 then p_period end,
          case when p_stoppage between 1 and 60 then p_stoppage end,
          p_detail, 'board')
  on conflict (event_id, client_id) where client_id is not null do nothing
  returning id into v_id;
  if v_id is null then
    return jsonb_build_object('ok', true, 'again', true);
  end if;

  -- The line in the squad's chat, for what a family follows: the whistle,
  -- a goal, a card. Never a name (it is pushed), never a substitution.
  -- Full time on a club's own game says nothing here: saving the result
  -- does (set_event_result), once.
  select ours, theirs into v_ours, v_theirs from app_private.live_score(p_event);
  v_show := e.fixture_id is not null or app_private.scores_shown(e.team_id);
  v_tally := case when v_show then ' — ' || v_ours || '–' || v_theirs else '' end;
  v_opp := coalesce(e.opponent, 'the opposition');
  v_them := coalesce(p_detail ->> 'side', '') = 'them';
  v_min := case when p_minute is null then '' else ' (' || greatest(0, least(130, p_minute))
           || case when p_stoppage between 1 and 60 then '+' || p_stoppage else '' end || '''' || ')' end;
  v_body := case p_kind
    when 'kick_off'     then '🟢 Kick-off' || coalesce(' v ' || e.opponent, '') || '. Follow the game here.'
    when 'goal_for'     then '⚽ GOAL!' || v_min || v_tally
    when 'goal_against' then '⚽ ' || v_opp || ' score' || v_min || v_tally
    when 'half_time'    then '⏸ Half time' || case when v_show then ': ' || v_ours || '–' || v_theirs else '' end
    when 'yellow'       then '🟨 Yellow card' || case when v_them then ': ' || v_opp else '' end || v_min
    when 'red'          then '🟥 Red card' || case when v_them then ': ' || v_opp else '' end || v_min
    when 'blue'         then '🟦 Blue card' || case when v_them then ': ' || v_opp else '' end || v_min
    when 'note'         then '📣 ' || coalesce(v_note, 'From the sideline')
    when 'full_time'    then case
      when e.fixture_id is null and v_show then null
      when v_show then '🏁 Full time: ' || v_ours || '–' || v_theirs || coalesce(' v ' || e.opponent, '')
      else '🏁 Full time' || coalesce(' v ' || e.opponent, '') || '. Well played, everyone.' end
    else null
  end;
  if p_kind = 'full_time' and v_body is not null and v_show then
    select count(*) filter (where k.kind = 'pen_for' and (k.detail ->> 'scored')::boolean),
           count(*) filter (where k.kind = 'pen_against' and (k.detail ->> 'scored')::boolean)
      into v_pf, v_pa
      from public.event_ticker k where k.event_id = p_event and k.undone_at is null and k.kind in ('pen_for', 'pen_against');
    if v_pf + v_pa > 0 then
      v_body := v_body || ' (' || v_pf || '–' || v_pa || ' on penalties)';
    end if;
  end if;
  if v_body is not null then
    select c.id into v_chan from public.channels c where c.team_id = e.team_id and c.type = 'team' and c.status = 'active' limit 1;
    if v_chan is not null then
      insert into public.messages (academy_id, channel_id, sender_id, body, event_id)
      values (e.academy_id, v_chan, auth.uid(), v_body, p_event)
      returning id into v_msg;
      update public.event_ticker set message_id = v_msg where id = v_id;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$fn$;
revoke execute on function public.board_event(uuid, uuid, text, timestamptz, integer, integer, integer, uuid, uuid, text, jsonb) from public, anon;
grant execute on function public.board_event(uuid, uuid, text, timestamptz, integer, integer, integer, uuid, uuid, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Undo: the last action stands aside. Kept in the history, counted in
--    nothing; its chat line comes down. No minute's limit on the board: the
--    coach is looking at the game, not at a clock.
-- ---------------------------------------------------------------------------
create or replace function public.board_undo(p_event uuid, p_client_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  e      public.events;
  v_row  public.event_ticker;
  v_last public.event_ticker;
begin
  e := app_private.board_event_row(p_event);
  select * into v_row from public.event_ticker k
   where k.event_id = p_event and (k.client_id = p_client_id or k.id = p_client_id);
  -- Never arrived (taken back on the phone first), or undone already: done.
  if v_row.id is null or v_row.undone_at is not null then
    return jsonb_build_object('ok', true, 'again', true);
  end if;
  select * into v_last from public.event_ticker k
   where k.event_id = p_event and k.undone_at is null
   order by k.created_at desc, (coalesce(k.client_id, k.id)::text collate "C") desc limit 1;
  if v_last.id <> v_row.id then
    raise exception 'only the last thing on the board can be undone' using errcode = '22023';
  end if;
  if v_row.kind = 'full_time' and exists (select 1 from public.match_boards b where b.event_id = p_event and b.result_saved_at is not null) then
    raise exception 'the result is saved — change it on the game''s page' using errcode = '22023';
  end if;
  update public.event_ticker set undone_at = now() where id = v_row.id;
  if v_row.message_id is not null then
    update public.messages set deleted_at = now(), deleted_by = auth.uid() where id = v_row.message_id and deleted_at is null;
  end if;
  return jsonb_build_object('ok', true);
end;
$fn$;
revoke execute on function public.board_undo(uuid, uuid) from public, anon;
grant execute on function public.board_undo(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. The free ticker keeps to the kinds it has always known.
--    event_live as 0251 left it, and undo_last_tick as 0203 did: the
--    timeline a family reads and the ticker's own undo see the eight kinds,
--    so a substitution is neither a blank line nor the thing "Undo the last
--    one" takes back. An opposition card says whose it was.
-- ---------------------------------------------------------------------------
create or replace function public.event_live(p_event uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $fn$
declare
  e        public.events;
  v_coach  boolean;
  v_member boolean;
  v_ours   integer;
  v_theirs integer;
  v_last   public.event_ticker;
  v_show   boolean;
begin
  select * into e from public.events where id = p_event;
  if e.id is null then return null; end if;
  v_coach := coalesce(app_private.is_team_coach(e.team_id), false);
  v_member := coalesce(app_private.is_team_member(e.team_id), false);
  if not (v_coach or v_member) then
    raise exception 'that game is another squad''s' using errcode = '42501';
  end if;
  v_show := e.fixture_id is not null or app_private.scores_shown(e.team_id);
  select ours, theirs into v_ours, v_theirs from app_private.live_score(p_event);
  select * into v_last from public.event_ticker t
   where t.event_id = p_event and t.undone_at is null and t.kind = any (app_private.ticker_kinds())
   order by t.created_at desc limit 1;
  return jsonb_build_object(
    'taps_have_ids', true,
    'event_id', e.id, 'can_tap', v_coach, 'opponent', e.opponent,
    'window_open', now() >= e.starts_at - interval '30 minutes' and e.cancelled_at is null,
    'over', now() > coalesce(e.ends_at, e.starts_at + interval '2 hours') + interval '3 hours',
    'kicked_off', exists (select 1 from public.event_ticker t where t.event_id = p_event and t.kind = 'kick_off' and t.undone_at is null),
    'kick_off_at', (select min(t.created_at) from public.event_ticker t where t.event_id = p_event and t.kind = 'kick_off' and t.undone_at is null),
    'finished', exists (select 1 from public.event_ticker t where t.event_id = p_event and t.kind = 'full_time' and t.undone_at is null),
    'in_competition', e.fixture_id is not null,
    'scores_shown', v_show,
    'score', case when v_show then jsonb_build_object('ours', v_ours, 'theirs', v_theirs) else null end,
    'undoable', case when v_coach and v_last.id is not null and v_last.created_at > now() - interval '60 seconds' then v_last.id end,
    'ticks', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'kind', t.kind, 'minute', t.minute,
               'note', case when t.detail ->> 'side' = 'them' then coalesce(e.opponent, 'The opposition')
                            when t.detail ->> 'own_goal' = 'true' then 'Own goal'
                            else t.note end,
               'at', t.created_at,
               'player', (select pl.full_name from public.players pl where pl.id = t.player_id),
               'assist', (select pl.full_name from public.players pl where pl.id = t.assist_id))
             order by t.created_at)
        from public.event_ticker t
       where t.event_id = p_event and t.undone_at is null and t.kind = any (app_private.ticker_kinds())), '[]'::jsonb),
    'players', case when v_coach then coalesce((
      select jsonb_agg(jsonb_build_object('id', pl.id, 'name', pl.full_name, 'preferred_name', pl.preferred_name) order by pl.full_name)
        from public.players pl where pl.team_id = e.team_id), '[]'::jsonb) else '[]'::jsonb end
  );
end;
$fn$;
revoke execute on function public.event_live(uuid) from public, anon;
grant execute on function public.event_live(uuid) to authenticated;

create or replace function public.undo_last_tick(p_event uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $fn$
declare
  e      public.events;
  v_last public.event_ticker;
begin
  select * into e from public.events where id = p_event;
  if e.id is null or not coalesce(app_private.is_team_coach(e.team_id), false) then
    raise exception 'only the squad''s coach keeps the ticker' using errcode = '42501';
  end if;
  select * into v_last from public.event_ticker t
   where t.event_id = p_event and t.undone_at is null and t.kind = any (app_private.ticker_kinds())
   order by t.created_at desc limit 1;
  if v_last.id is null then
    raise exception 'nothing to undo' using errcode = '22023';
  end if;
  if v_last.created_at < now() - interval '60 seconds' then
    raise exception 'that was more than a minute ago — it stands; add a note if it was wrong' using errcode = '22023';
  end if;
  update public.event_ticker set undone_at = now() where id = v_last.id;
  if v_last.message_id is not null then
    update public.messages set deleted_at = now(), deleted_by = auth.uid() where id = v_last.message_id and deleted_at is null;
  end if;
  if v_last.kind = 'full_time' and e.fixture_id is null then
    update public.events set our_score = null, their_score = null, score_entered_by = null, score_entered_at = null, updated_at = now() where id = p_event;
  end if;
  return public.event_live(p_event);
end;
$fn$;
revoke execute on function public.undo_last_tick(uuid) from public, anon;
grant execute on function public.undo_last_tick(uuid) to authenticated;
