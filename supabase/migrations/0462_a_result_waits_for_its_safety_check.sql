-- 0462 — publishing a result runs the safety check first (hiro item 28; Joey, 20 Dec 2026).
--
-- "Publishing a result runs safety gates: concussion check, suspension
--  counts reduced."
--
-- WHAT THE GATE IS. With the club's switch `safety_gates` AND the team's
-- Coach Pro, a game's result is not final until the squad's coach has
-- answered one short check for that game (`answer_safety_check`):
--   1. Head knocks — "Any head knocks or suspected concussions today?" No,
--      or yes and who. Each one becomes a `player_concussions` row (0168),
--      so everything that already reads a concussion (the card, the league
--      sheet, the planner, item 29's stand-down) sees it. The answer is
--      kept: who, when, or "none reported".
--   2. Discipline — the cards of this game are confirmed (the board's rows
--      of `event_ticker`, or typed on the sheet); the club's OWN
--      suspensions are counted down by one for every suspended player who
--      took no part; a sending-off in a club game asks the coach what
--      happens next (1 game, another number, or nothing) — a club has no
--      rule of its own here and none is invented.
--   3. One line in the activity log.
--
-- THE DATABASE ENFORCES IT, AT THE TABLE. A result reaches `events.our_score`
-- by three roads: `set_event_result` (the form, and the match board through
-- it), the free ticker's full time (`live_tick`) and the results import
-- (`apply_imported_results`). A gate inside one function would miss two. So
-- the gate is a trigger on `events`:
--   · a person saving a result (the first road, or any write of their own):
--     REFUSED until the check is answered — the screen opens the check;
--   · the whistle and the file (the other two roads, recognised by the call
--     stack): the write is not refused — a full-time tap at a ground with
--     one bar must never fail, and one waiting check must not stop a whole
--     file — but the score is HELD in `result_safety_checks` and is written
--     the moment the check is answered. Until then the game has no result.
-- And a board's "result saved" mark (`match_boards.result_saved_at`), which
-- is written even where no score is kept (MiniRoos, a league game whose
-- score is the league's), is refused the same way.
-- With the switch off, or no Coach Pro, every road is exactly as before.
--
-- A CLUB'S OWN SUSPENSION. `suspensions` (0153) was the league's: a
-- competition, an entry, served by `serve_suspensions` when a FIXTURE goes
-- final. A club's own (scope 'club') has no competition and no entry, so
-- the league's trigger can never serve it (`s.competition_id =
-- new.competition_id` and `s.entry_id in (…)` are both false of nulls), and
-- this migration's serving reads only scope 'club' — nothing is served
-- twice. A league game's cards stay the league sheet's job.

-- ---------------------------------------------------------------------------
-- 0. A new kind of notification, added to the list rather than the list
--    rewritten (another builder's kinds must survive a replay).
-- ---------------------------------------------------------------------------
create or replace function app_private.add_notification_kinds(p_kinds text[])
returns void
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_def  text;
  v_have text[];
  v_all  text[];
begin
  select pg_get_constraintdef(c.oid) into v_def
    from pg_constraint c
   where c.conrelid = 'public.notification_queue'::regclass and c.conname = 'notification_queue_kind_check';
  if v_def is null then return; end if;
  -- Postgres prints the list as ARRAY['a'::text, …] or as '{a,b}'::text[]: read either.
  if v_def ~ '''\{[^}]*\}''' then
    v_have := string_to_array(replace((regexp_match(v_def, '''\{([^}]*)\}'''))[1], '"', ''), ',');
  else
    select array_agg(m[1]) into v_have from regexp_matches(v_def, '''([a-z0-9_]+)''', 'g') m;
  end if;
  if coalesce(array_length(v_have, 1), 0) = 0 then
    raise exception 'could not read the kinds of notification already allowed';
  end if;
  select array_agg(distinct k) into v_all from unnest(coalesce(v_have, '{}'::text[]) || p_kinds) k;
  if v_all <@ coalesce(v_have, '{}'::text[]) then return; end if;
  alter table public.notification_queue drop constraint notification_queue_kind_check;
  execute 'alter table public.notification_queue add constraint notification_queue_kind_check check (kind = any (array['
          || (select string_agg(quote_literal(k), ', ' order by k) from unnest(v_all) k) || ']))';
end;
$fn$;
revoke execute on function app_private.add_notification_kinds(text[]) from public, anon, authenticated;

select app_private.add_notification_kinds(array['head_knock', 'safety_check_waiting']);

-- ---------------------------------------------------------------------------
-- 1. A club's own suspension.
-- ---------------------------------------------------------------------------
alter table public.suspensions alter column competition_id drop not null;
alter table public.suspensions
  add column if not exists scope text not null default 'league' check (scope in ('league', 'club')),
  add column if not exists from_club_event_id uuid references public.events(id) on delete set null;
do $$ begin
  alter table public.suspensions add constraint suspensions_scope_shape
    check ((scope = 'league' and competition_id is not null) or (scope = 'club' and competition_id is null and entry_id is null));
exception when duplicate_object then null; end $$;
create index if not exists suspensions_club_idx on public.suspensions (academy_id, player_id) where scope = 'club';

-- The league's rows keep their rule (the competition's people). A club's own
-- is read by the club's coaches and the child's own family, nobody else.
drop policy if exists suspensions_select_club on public.suspensions;
create policy suspensions_select_club on public.suspensions for select to authenticated
  using (suspensions.scope = 'club'
         and ((select app_private.is_academy_coach(suspensions.academy_id))
              or (select app_private.is_guardian_of(suspensions.player_id))));

-- ---------------------------------------------------------------------------
-- 2. What the check kept. Closed to every browser; reached through the
--    functions below.
-- ---------------------------------------------------------------------------
create table if not exists public.result_safety_checks (
  event_id     uuid primary key,
  academy_id   uuid not null references public.academies(id) on delete cascade,
  team_id      uuid not null references public.teams(id) on delete cascade,
  state        text not null default 'waiting' check (state in ('waiting', 'done')),
  -- A score that arrived by the whistle or a file before the check: held, not a result.
  held_ours    integer,
  held_theirs  integer,
  held_by      uuid references public.profiles(id) on delete set null,
  held_at      timestamptz,
  -- [{ "player": uuid, "concussion": uuid }]; empty with state done = "none reported".
  head_knocks  jsonb not null default '[]'::jsonb,
  -- [{ "player": uuid, "kind": "yellow" | "red" | "blue", "minute": int, "from": "board" | "typed" }]
  cards        jsonb not null default '[]'::jsonb,
  -- [{ "id": uuid, "player": uuid, "games": int }] made by this check
  suspensions  jsonb not null default '[]'::jsonb,
  -- [{ "id": uuid, "player": uuid, "left": int }] counted down by this check
  served       jsonb not null default '[]'::jsonb,
  answered_by  uuid references public.profiles(id) on delete set null,
  answered_at  timestamptz,
  created_at   timestamptz not null default now(),
  foreign key (event_id, academy_id) references public.events(id, academy_id) on delete cascade
);
alter table public.result_safety_checks enable row level security;
revoke all on public.result_safety_checks from anon, authenticated;
drop policy if exists result_safety_checks_functions_only on public.result_safety_checks;
create policy result_safety_checks_functions_only on public.result_safety_checks
  as restrictive for all to anon, authenticated using (false) with check (false);

-- ---------------------------------------------------------------------------
-- 3. Is this game gated, and has it been answered?
-- ---------------------------------------------------------------------------
create or replace function app_private.safety_gate_on(p_team uuid, p_type text)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select p_team is not null and p_type in ('match', 'tournament')
         and coalesce(app_private.pro_feature_on(p_team, 'safety_gates'), false);
$fn$;
revoke execute on function app_private.safety_gate_on(uuid, text) from public, anon, authenticated;

create or replace function app_private.safety_check_done(p_event uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select exists (select 1 from public.result_safety_checks c where c.event_id = p_event and c.state = 'done');
$fn$;
revoke execute on function app_private.safety_check_done(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. The gate at the table.
-- ---------------------------------------------------------------------------
create or replace function app_private.events_result_waits_for_safety()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  v_stack text;
begin
  -- Only a result being written for the first time. A correction to a
  -- result that is already there was gated when it was first saved.
  if new.our_score is null or old.our_score is not null or new.fixture_id is not null then
    return new;
  end if;
  if not app_private.safety_gate_on(new.team_id, new.type::text) or app_private.safety_check_done(new.id) then
    return new;
  end if;
  get diagnostics v_stack = pg_context;
  if v_stack ~ 'function (public\.)?(live_tick|apply_imported_results)\(' then
    -- The whistle, or a file: never refused. The score is held, not written.
    insert into public.result_safety_checks (event_id, academy_id, team_id, held_ours, held_theirs, held_by, held_at)
    values (new.id, new.academy_id, new.team_id, new.our_score, new.their_score, auth.uid(), now())
    on conflict (event_id) do update
      set held_ours = excluded.held_ours, held_theirs = excluded.held_theirs, held_by = excluded.held_by, held_at = now();
    new.our_score := old.our_score;
    new.their_score := old.their_score;
    new.score_entered_by := old.score_entered_by;
    new.score_entered_at := old.score_entered_at;
    return new;
  end if;
  raise exception 'Do the safety check first: any head knocks, and the cards. Then the result is saved.' using errcode = 'P0001';
end;
$fn$;
revoke execute on function app_private.events_result_waits_for_safety() from public, anon, authenticated;

drop trigger if exists events_result_waits_for_safety on public.events;
create trigger events_result_waits_for_safety
  before update of our_score, their_score on public.events
  for each row execute function app_private.events_result_waits_for_safety();

-- The board's "saved" mark, written even where no score is kept.
create or replace function app_private.board_result_waits_for_safety()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  e public.events;
begin
  if new.result_saved_at is null or (tg_op = 'UPDATE' and old.result_saved_at is not null) then
    return new;
  end if;
  select * into e from public.events where id = new.event_id;
  if e.id is null or not app_private.safety_gate_on(e.team_id, e.type::text) or app_private.safety_check_done(e.id) then
    return new;
  end if;
  raise exception 'Do the safety check first: any head knocks, and the cards. Then the result is saved.' using errcode = 'P0001';
end;
$fn$;
revoke execute on function app_private.board_result_waits_for_safety() from public, anon, authenticated;

drop trigger if exists match_boards_result_waits_for_safety on public.match_boards;
create trigger match_boards_result_waits_for_safety
  before insert or update of result_saved_at on public.match_boards
  for each row execute function app_private.board_result_waits_for_safety();

-- ---------------------------------------------------------------------------
-- 5. Who cannot be selected: now a club's own suspension too (0459's hook).
--    The planner and `selection_refusal` pick it up with no other change.
-- ---------------------------------------------------------------------------
create or replace function app_private.suspension_now(p_event uuid, p_player uuid)
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select x.j from (
    -- The league's, in the competition the game belongs to (0153).
    select jsonb_build_object('id', s.id, 'games_left', s.games - s.served, 'reason', s.reason, 'scope', 'league',
                              'where', (select c.name from public.competitions c where c.id = s.competition_id)) as j,
           0 as ord, s.issued_at
      from public.suspensions s
      join public.events e on e.id = p_event
     where s.player_id = p_player and s.status = 'active' and s.served < s.games and s.scope = 'league'
       and e.competition_id is not null and s.competition_id = e.competition_id
    union all
    -- The club's own: its own games only (a league fixture is the league's),
    -- and never the game it was given in.
    select jsonb_build_object('id', s.id, 'games_left', s.games - s.served, 'reason', s.reason, 'scope', 'club',
                              'where', (select a.name from public.academies a where a.id = s.academy_id)),
           1, s.issued_at
      from public.suspensions s
      join public.events e on e.id = p_event
     where s.player_id = p_player and s.status = 'active' and s.served < s.games and s.scope = 'club'
       and e.fixture_id is null and e.academy_id = s.academy_id
       and s.from_club_event_id is distinct from e.id
       and coalesce(app_private.pro_feature_on(e.team_id, 'safety_gates'), false)
  ) x
  order by x.ord, x.issued_at
  limit 1;
$fn$;
revoke execute on function app_private.suspension_now(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Who may run the check: the squad's coach or manager, or the club's staff.
-- ---------------------------------------------------------------------------
create or replace function app_private.safety_event_row(p_event uuid)
returns public.events
language plpgsql stable security definer set search_path = public as $fn$
declare
  e public.events;
begin
  select * into e from public.events where id = p_event;
  if e.id is null or e.team_id is null or auth.uid() is null
     or not (coalesce(app_private.is_team_coach(e.team_id), false) or coalesce(app_private.is_academy_staff(e.academy_id), false)) then
    raise exception 'only the squad''s coach or manager does the safety check' using errcode = '42501';
  end if;
  if not coalesce(app_private.pro_feature_on(e.team_id, 'safety_gates'), false) then
    raise exception 'Coach Pro is not on for this team' using errcode = '42501';
  end if;
  if e.type not in ('match', 'tournament') then
    raise exception 'only a game has a safety check' using errcode = '22023';
  end if;
  return e;
end;
$fn$;
revoke execute on function app_private.safety_event_row(uuid) from public, anon;
grant execute on function app_private.safety_event_row(uuid) to authenticated;

-- Did this player take part in this game? On the board's side or bench,
-- brought on, or on the team sheet.
create or replace function app_private.took_part(p_event uuid, p_player uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select exists (select 1 from public.match_boards b
                  where b.event_id = p_event
                    and (exists (select 1 from jsonb_array_elements(coalesce(b.lineup -> 'on', '[]'::jsonb)) o where o ->> 'p' = p_player::text)
                         or exists (select 1 from jsonb_array_elements(coalesce(b.lineup -> 'bench', '[]'::jsonb)) x where x #>> '{}' = p_player::text)))
      or exists (select 1 from public.event_ticker k
                  where k.event_id = p_event and k.undone_at is null and k.kind = 'sub' and k.detail ->> 'on' = p_player::text)
      or exists (select 1 from public.event_lineup_players lp
                  join public.event_lineups l on l.id = lp.lineup_id
                 where l.event_id = p_event and lp.player_id = p_player and lp.role::text in ('starting', 'bench'));
$fn$;
revoke execute on function app_private.took_part(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7. The check as the sheet reads it.
-- ---------------------------------------------------------------------------
create or replace function public.safety_check(p_event uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  e public.events;
  c public.result_safety_checks;
  t public.teams;
begin
  e := app_private.safety_event_row(p_event);
  select * into c from public.result_safety_checks where event_id = p_event;
  select * into t from public.teams where id = e.team_id;
  return jsonb_build_object(
    'event_id', e.id, 'team_id', e.team_id, 'opponent', e.opponent, 'starts_at', e.starts_at,
    'played', e.starts_at <= now(),
    'in_competition', e.fixture_id is not null,
    'state', coalesce(c.state, 'none'),
    'held', case when c.held_ours is not null and c.state = 'waiting' then jsonb_build_object('ours', c.held_ours, 'theirs', c.held_theirs) end,
    'standdown', coalesce(app_private.pro_feature_on(e.team_id, 'concussion_standdown'), false),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', pl.id, 'name', pl.full_name,
               'first', coalesce(nullif(btrim(pl.preferred_name), ''), split_part(pl.full_name, ' ', 1)),
               'number', (select sn.number from public.squad_numbers sn where sn.player_id = pl.id and sn.season = t.season limit 1))
             order by pl.full_name)
        from public.players pl where pl.team_id = e.team_id), '[]'::jsonb),
    -- The board's cards for our own players, as it has them now.
    'cards', coalesce((
      select jsonb_agg(jsonb_build_object('player', k.player_id, 'kind', k.kind, 'minute', k.minute, 'from', 'board') order by k.created_at)
        from public.event_ticker k
       where k.event_id = p_event and k.undone_at is null and k.kind in ('yellow', 'red', 'blue')
         and k.player_id is not null and coalesce(k.detail ->> 'side', 'us') <> 'them'), '[]'::jsonb),
    -- The club's own suspensions this game would count down.
    'serving', case when e.fixture_id is not null then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id, 'player', s.player_id, 'reason', s.reason, 'games', s.games, 'left', s.games - s.served,
               'took_part', app_private.took_part(p_event, s.player_id)) order by s.issued_at)
        from public.suspensions s
        join public.players pl on pl.id = s.player_id and pl.team_id = e.team_id
       where s.scope = 'club' and s.academy_id = e.academy_id and s.status = 'active' and s.served < s.games
         and s.from_club_event_id is distinct from e.id and coalesce((select f.starts_at from public.events f where f.id = s.from_club_event_id), s.issued_at) < e.starts_at), '[]'::jsonb) end,
    'answer', case when c.state = 'done' then jsonb_build_object(
      'head_knocks', c.head_knocks, 'cards', c.cards, 'suspensions', c.suspensions, 'served', c.served,
      'at', c.answered_at, 'by', (select p.full_name from public.profiles p where p.id = c.answered_by)) end);
end;
$fn$;
revoke execute on function public.safety_check(uuid) from public, anon;
grant execute on function public.safety_check(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Answering it.
-- ---------------------------------------------------------------------------
-- p_answers: { head_knocks: [player, …]            — empty = "none reported"
--              cards: [{ player, kind, minute? }]  — the confirmed list (a club game)
--              suspensions: [{ player, games }]    — one per sending-off; games 0 = none recorded }
create or replace function public.answer_safety_check(p_event uuid, p_answers jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  e        public.events;
  c        public.result_safety_checks;
  v_tz     text;
  v_day    date;
  v_heads  jsonb := '[]'::jsonb;
  v_cards  jsonb := '[]'::jsonb;
  v_susp   jsonb := '[]'::jsonb;
  v_served jsonb := '[]'::jsonb;
  v_item   jsonb;
  v_p      uuid;
  v_id     uuid;
  v_games  integer;
  v_club   boolean;
  v_std    boolean;
  r        record;
begin
  e := app_private.safety_event_row(p_event);
  if e.cancelled_at is not null then
    raise exception 'that game is off' using errcode = '22023';
  end if;
  if e.starts_at > now() then
    raise exception 'that game has not been played yet' using errcode = '22023';
  end if;
  select * into c from public.result_safety_checks where event_id = p_event for update;
  if c.state = 'done' then
    -- Sent twice (a double tap, a kept write): one answer.
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  if jsonb_typeof(coalesce(p_answers -> 'head_knocks', '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_answers -> 'cards', '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_answers -> 'suspensions', '[]'::jsonb)) <> 'array'
     or not (p_answers ? 'head_knocks') then
    raise exception 'answer the head-knock question first' using errcode = '22023';
  end if;

  select coalesce(a.timezone, 'Australia/Sydney') into v_tz from public.academies a where a.id = e.academy_id;
  v_day := least((e.starts_at at time zone v_tz)::date, current_date);
  v_club := e.fixture_id is null;
  v_std := coalesce(app_private.pro_feature_on(e.team_id, 'concussion_standdown'), false);

  -- 1. Head knocks: each a concussion record, by the road every reader knows.
  for v_item in select * from jsonb_array_elements(coalesce(p_answers -> 'head_knocks', '[]'::jsonb)) loop
    v_p := (v_item #>> '{}')::uuid;
    if not exists (select 1 from public.players pl where pl.id = v_p and pl.team_id = e.team_id) then
      raise exception 'that player is not on this squad' using errcode = '22023';
    end if;
    select pc.id into v_id from public.player_concussions pc
     where pc.player_id = v_p and pc.status <> 'cleared' and pc.occurred_on = v_day limit 1;
    if v_id is null then
      insert into public.player_concussions (academy_id, player_id, occurred_on, note, recorded_by)
      values (e.academy_id, v_p, v_day, 'Reported at the result check' || coalesce(' — v ' || e.opponent, ''), auth.uid())
      returning id into v_id;
      -- The family hears (no child is named). With the stand-down on, its
      -- own message says more and this one is not sent.
      if not v_std then
        insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, dedupe_key)
        select e.academy_id, who, 'head_knock', 'A possible head knock was reported today',
               'The coach reported a possible head knock for your child at today''s game. Open their card to see what happens next.',
               '/card/' || v_p, jsonb_build_object('event_id', e.id, 'player_id', v_p), 'head-knock:' || v_id || ':' || who
          from app_private.lineup_recipients(v_p) who
        on conflict (dedupe_key) do nothing;
      end if;
    end if;
    v_heads := v_heads || jsonb_build_object('player', v_p, 'concussion', v_id);
  end loop;

  -- 2a. The cards, confirmed. A league game's are the league sheet's: the
  --     board's own are kept for the record and nothing hangs on them here.
  if v_club then
    for v_item in select * from jsonb_array_elements(coalesce(p_answers -> 'cards', '[]'::jsonb)) loop
      v_p := (v_item ->> 'player')::uuid;
      if not exists (select 1 from public.players pl where pl.id = v_p and pl.team_id = e.team_id) then
        raise exception 'that player is not on this squad' using errcode = '22023';
      end if;
      if coalesce(v_item ->> 'kind', '') not in ('yellow', 'red', 'blue') then
        raise exception 'a card is yellow, red or blue' using errcode = '22023';
      end if;
      v_cards := v_cards || jsonb_build_object('player', v_p, 'kind', v_item ->> 'kind',
                                               'minute', nullif(v_item ->> 'minute', '')::integer,
                                               'from', coalesce(nullif(v_item ->> 'from', ''), 'typed'));
    end loop;
  else
    select coalesce(jsonb_agg(jsonb_build_object('player', k.player_id, 'kind', k.kind, 'minute', k.minute, 'from', 'board') order by k.created_at), '[]'::jsonb)
      into v_cards
      from public.event_ticker k
     where k.event_id = p_event and k.undone_at is null and k.kind in ('yellow', 'red', 'blue')
       and k.player_id is not null and coalesce(k.detail ->> 'side', 'us') <> 'them';
  end if;

  if v_club then
    -- 2b. Suspensions served: the club's own, for a suspended player who
    --     took no part. Read BEFORE today's are made, so a sending-off today
    --     is never served today.
    for r in
      select s.id, s.player_id, s.games, s.served
        from public.suspensions s
        join public.players pl on pl.id = s.player_id and pl.team_id = e.team_id
       where s.scope = 'club' and s.academy_id = e.academy_id and s.status = 'active' and s.served < s.games
         and s.from_club_event_id is distinct from e.id and coalesce((select f.starts_at from public.events f where f.id = s.from_club_event_id), s.issued_at) < e.starts_at
         and not app_private.took_part(p_event, s.player_id)
       order by s.issued_at
       for update of s
    loop
      -- One suspension a player a game: two running at once are served one after the other.
      if exists (select 1 from jsonb_array_elements(v_served) x where x ->> 'player' = r.player_id::text) then continue; end if;
      update public.suspensions
         set served = served + 1,
             status = (case when served + 1 >= games then 'served' else 'active' end)::public.suspension_status
       where id = r.id;
      v_served := v_served || jsonb_build_object('id', r.id, 'player', r.player_id, 'left', r.games - r.served - 1);
    end loop;

    -- 2c. A sending-off today: the coach says what happens next. Every red
    --     needs an answer; 0 games is an answer ("none recorded").
    for v_item in select x from jsonb_array_elements(v_cards) x where x ->> 'kind' = 'red' loop
      v_p := (v_item ->> 'player')::uuid;
      select (s ->> 'games')::integer into v_games
        from jsonb_array_elements(coalesce(p_answers -> 'suspensions', '[]'::jsonb)) s where s ->> 'player' = v_p::text limit 1;
      if v_games is null then
        raise exception 'say what happens after the sending-off: 1 game, another number, or none' using errcode = '22023';
      end if;
      if v_games < 0 or v_games > 20 then
        raise exception 'a suspension is 1 to 20 games' using errcode = '22023';
      end if;
      if v_games > 0 and not exists (select 1 from jsonb_array_elements(v_susp) x where x ->> 'player' = v_p::text) then
        insert into public.suspensions (competition_id, player_id, academy_id, entry_id, reason, games, scope, from_club_event_id, issued_by, note)
        values (null, v_p, e.academy_id, null, 'red card', v_games, 'club', e.id, auth.uid(),
                'Recorded at the result check' || coalesce(' — v ' || e.opponent, ''))
        returning id into v_id;
        v_susp := v_susp || jsonb_build_object('id', v_id, 'player', v_p, 'games', v_games);
      end if;
      v_games := null;
    end loop;
  end if;

  -- Kept: who, when, or "none reported".
  insert into public.result_safety_checks (event_id, academy_id, team_id, state, head_knocks, cards, suspensions, served, answered_by, answered_at)
  values (p_event, e.academy_id, e.team_id, 'done', v_heads, v_cards, v_susp, v_served, auth.uid(), now())
  on conflict (event_id) do update
    set state = 'done', head_knocks = excluded.head_knocks, cards = excluded.cards, suspensions = excluded.suspensions,
        served = excluded.served, answered_by = excluded.answered_by, answered_at = excluded.answered_at;

  -- 3. One line in the activity log. Counts, never a child's name.
  perform app_private.log_activity(e.academy_id, 'result.safety_check', 'event', e.id,
    coalesce((select t.name from public.teams t where t.id = e.team_id), 'A team') || coalesce(' v ' || e.opponent, ''),
    jsonb_build_object('head_knocks', jsonb_array_length(v_heads), 'cards', jsonb_array_length(v_cards),
                       'suspensions', jsonb_array_length(v_susp), 'served', jsonb_array_length(v_served)));

  -- A score the whistle or a file left waiting is the result now.
  if c.held_ours is not null and v_club then
    update public.events
       set our_score = c.held_ours, their_score = c.held_theirs,
           score_entered_by = coalesce(c.held_by, auth.uid()), score_entered_at = now(), updated_at = now()
     where id = p_event and our_score is null;
  end if;

  return jsonb_build_object('ok', true, 'head_knocks', jsonb_array_length(v_heads), 'cards', jsonb_array_length(v_cards),
                            'suspensions', v_susp, 'served', v_served,
                            'result_written', c.held_ours is not null and v_club);
end;
$fn$;
revoke execute on function public.answer_safety_check(uuid, jsonb) from public, anon;
grant execute on function public.answer_safety_check(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 9. A club's own suspensions for a squad, and lifting one.
-- ---------------------------------------------------------------------------
create or replace function public.club_suspensions(p_team uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_acad uuid;
begin
  select t.academy_id into v_acad from public.teams t where t.id = p_team;
  if v_acad is null or auth.uid() is null
     or not (coalesce(app_private.is_team_coach(p_team), false) or coalesce(app_private.is_academy_staff(v_acad), false)) then
    raise exception 'only the squad''s coach or manager sees its suspensions' using errcode = '42501';
  end if;
  if not coalesce(app_private.pro_feature_on(p_team, 'safety_gates'), false) then
    raise exception 'Coach Pro is not on for this team' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', s.id, 'player', s.player_id, 'name', pl.full_name, 'reason', s.reason, 'games', s.games, 'served', s.served,
             'left', s.games - s.served, 'status', s.status, 'issued_at', s.issued_at, 'note', s.note)
           order by (s.status = 'active') desc, s.issued_at desc)
      from public.suspensions s
      join public.players pl on pl.id = s.player_id
     where s.scope = 'club' and s.academy_id = v_acad and pl.team_id = p_team), '[]'::jsonb);
end;
$fn$;
revoke execute on function public.club_suspensions(uuid) from public, anon;
grant execute on function public.club_suspensions(uuid) to authenticated;

create or replace function public.lift_club_suspension(p_suspension uuid, p_note text default null)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  s      public.suspensions;
  v_team uuid;
begin
  select * into s from public.suspensions where id = p_suspension and scope = 'club';
  if s.id is null or auth.uid() is null then
    raise exception 'only the squad''s coach or manager lifts a suspension' using errcode = '42501';
  end if;
  select pl.team_id into v_team from public.players pl where pl.id = s.player_id;
  if not (coalesce(app_private.is_team_coach(v_team), false) or coalesce(app_private.is_academy_staff(s.academy_id), false)) then
    raise exception 'only the squad''s coach or manager lifts a suspension' using errcode = '42501';
  end if;
  if not coalesce(app_private.pro_feature_on(v_team, 'safety_gates'), false) then
    raise exception 'Coach Pro is not on for this team' using errcode = '42501';
  end if;
  if s.status <> 'active' then
    raise exception 'that suspension is already over' using errcode = '22023';
  end if;
  update public.suspensions
     set status = 'overturned', decided_by = auth.uid(), decided_at = now(),
         appeal_note = left(nullif(btrim(coalesce(p_note, '')), ''), 300)
   where id = s.id;
  perform app_private.log_activity(s.academy_id, 'result.suspension_lifted', 'team', v_team,
    (select t.name from public.teams t where t.id = v_team), jsonb_build_object('games_left', s.games - s.served));
  return jsonb_build_object('ok', true);
end;
$fn$;
revoke execute on function public.lift_club_suspension(uuid, text) from public, anon;
grant execute on function public.lift_club_suspension(uuid, text) to authenticated;
