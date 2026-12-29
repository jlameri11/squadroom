-- 0459 — the line-up planner, private by construction (hiro item 27; Joey, 20 Dec 2026).
--
-- "Private line-up planner; not selected / suspended marked privately; coach
--  controls how families are told."
--
-- WHAT IS PRIVATE, AND HOW. A plan is the coach's thinking: who starts, who
-- is on the bench, who is not selected and WHY, and a note. None of it is
-- any family's to read until the coach publishes, and the reason and the
-- note are nobody's but the staff's, ever. So the three tables here have
-- row-level security ON and NO policy at all, and no grant to a browser: a
-- parent, another club, a stranger and the coach's own browser all read
-- zero rows of them. They are reached only through the functions below,
-- which name their caller.
--
--   lineup_plans           the plan (a game may have several drafts; one published)
--   lineup_plan_players    a not-selected player's private reason and note
--   lineup_family_notes    the words a family was actually sent — a separate
--                          table with NO reason column, so the one function a
--                          family may call (`my_lineup_notes`) cannot leak a
--                          reason: there is none in what it reads.
--
-- PUBLISHING flows into what exists, so nothing downstream changes:
--   · `event_lineups` / `event_lineup_players` (0125): the family-facing
--     sheet, read by `event_lineup()` exactly as before. Only the selected
--     side goes there — a not-selected child is simply not listed, so no
--     other family learns who was left out.
--   · `board_setup(event, { format, formation, lineup })` (0453): the match
--     board opens with the planned side.
--
-- HOW FAMILIES ARE TOLD is the coach's choice per game (`p_options`):
--   squad         'tell'    the selected families are told (a push that names no child)
--                 'show'    the sheet becomes visible, nobody is told
--                 'private' the sheet stays staff-only (the board still gets the side)
--   not_selected  'tell'    each not-selected family privately, a kind line the coach may edit
--                 'silent'  nothing is said
--   suspended     'tell'    the family privately, in neutral words ("unavailable for selection")
--                 'silent'  nothing is said
-- Never the team chat. Never a child's name in a push. Never the reason,
-- unless the coach types words to share with that family.
--
-- Gate: the squad's coach or manager, the club's switch `lineup_planner` AND
-- the team's Coach Pro (`app_private.pro_feature_on`, 0450).

-- ---------------------------------------------------------------------------
-- 1. The tables. Closed to every browser.
-- ---------------------------------------------------------------------------
create table if not exists public.lineup_plans (
  id           uuid primary key default gen_random_uuid(),
  academy_id   uuid not null references public.academies(id) on delete cascade,
  event_id     uuid not null,
  name         text not null default 'Plan' check (char_length(name) between 1 and 40),
  format       smallint not null check (format in (5, 7, 9, 11)),
  formation    text not null check (formation ~ '^(free|[0-9](-[0-9]){0,4})$'),
  -- { "on": [{ "p": player, "slot": 0, "pos": "GK", "x": 50, "y": 90 }], "bench": [player, …] }
  lineup       jsonb not null default '{"on": [], "bench": []}'::jsonb,
  -- The coach's own note on the plan. Staff only, like everything here.
  note         text check (note is null or char_length(note) <= 500),
  published_at timestamptz,
  published_by uuid references public.profiles(id) on delete set null,
  -- What the coach chose when publishing: { squad, not_selected, suspended }.
  told         jsonb,
  created_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  foreign key (event_id, academy_id) references public.events(id, academy_id) on delete cascade,
  unique (id, academy_id)
);
create index if not exists lineup_plans_event_idx on public.lineup_plans (event_id, created_at);
-- One published plan a game.
create unique index if not exists lineup_plans_one_published on public.lineup_plans (event_id) where published_at is not null;

create table if not exists public.lineup_plan_players (
  plan_id    uuid not null,
  academy_id uuid not null references public.academies(id) on delete cascade,
  player_id  uuid not null,
  -- Why this player is not selected. Staff only.
  reason     text check (reason in ('rotation', 'coach', 'not_available', 'injured', 'suspended', 'stand_down', 'banned', 'pending', 'other')),
  note       text check (note is null or char_length(note) <= 500),
  primary key (plan_id, player_id),
  foreign key (plan_id, academy_id) references public.lineup_plans(id, academy_id) on delete cascade,
  foreign key (player_id, academy_id) references public.players(id, academy_id) on delete cascade
);

create table if not exists public.lineup_family_notes (
  id         uuid primary key default gen_random_uuid(),
  academy_id uuid not null references public.academies(id) on delete cascade,
  event_id   uuid not null,
  player_id  uuid not null,
  kind       text not null check (kind in ('not_selected', 'unavailable')),
  -- The words the family was sent. Never the private reason.
  body       text not null check (char_length(body) between 1 and 600),
  sent_by    uuid references public.profiles(id) on delete set null,
  sent_at    timestamptz not null default now(),
  unique (event_id, player_id),
  foreign key (event_id, academy_id) references public.events(id, academy_id) on delete cascade,
  foreign key (player_id, academy_id) references public.players(id, academy_id) on delete cascade
);

alter table public.lineup_plans enable row level security;
alter table public.lineup_plan_players enable row level security;
alter table public.lineup_family_notes enable row level security;
-- No policy on purpose: nobody reads or writes these from a browser.
revoke all on public.lineup_plans, public.lineup_plan_players, public.lineup_family_notes from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Who may plan a game's side.
-- ---------------------------------------------------------------------------
create or replace function app_private.planner_event_row(p_event uuid)
returns public.events
language plpgsql stable security definer set search_path = public as $fn$
declare
  e public.events;
begin
  select * into e from public.events where id = p_event;
  if e.id is null or e.team_id is null or auth.uid() is null
     or not coalesce(app_private.is_team_coach(e.team_id), false) then
    raise exception 'only the squad''s coach or manager plans the side' using errcode = '42501';
  end if;
  if not coalesce(app_private.pro_feature_on(e.team_id, 'lineup_planner'), false) then
    raise exception 'Coach Pro is not on for this team' using errcode = '42501';
  end if;
  if e.type not in ('match', 'tournament') then
    raise exception 'only a game has a line-up' using errcode = '22023';
  end if;
  return e;
end;
$fn$;
revoke execute on function app_private.planner_event_row(uuid) from public, anon;
grant execute on function app_private.planner_event_row(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. A player's private status for a game. Staff only: nothing a family may
--    call reads these.
-- ---------------------------------------------------------------------------
-- The suspension that keeps this player out of THIS game: one in the
-- competition the game belongs to (0153). (0462 adds a club's own.)
create or replace function app_private.suspension_now(p_event uuid, p_player uuid)
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object('id', s.id, 'games_left', s.games - s.served, 'reason', s.reason, 'scope', 'league',
                            'where', (select c.name from public.competitions c where c.id = s.competition_id))
    from public.suspensions s
    join public.events e on e.id = p_event
   where s.player_id = p_player and s.status = 'active' and s.served < s.games
     and e.competition_id is not null and s.competition_id = e.competition_id
   order by s.issued_at
   limit 1;
$fn$;
revoke execute on function app_private.suspension_now(uuid, uuid) from public, anon, authenticated;

-- A head knock that keeps this player out: a recorded concussion the club
-- has not cleared (0168). (0465 adds the stand-down and its return date.)
create or replace function app_private.standdown_now(p_event uuid, p_player uuid)
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object('id', c.id, 'occurred_on', c.occurred_on, 'status', c.status, 'until', null)
    from public.player_concussions c
   where c.player_id = p_player and c.status <> 'cleared'
   order by c.occurred_on desc
   limit 1;
$fn$;
revoke execute on function app_private.standdown_now(uuid, uuid) from public, anon, authenticated;

-- Why this player cannot be put in the side for this game, as a sentence for
-- the coach, or null.
create or replace function app_private.selection_refusal(p_event uuid, p_player uuid)
returns text
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_first text;
  v_acad  uuid;
  v_ban   text;
  v_head  jsonb;
  v_susp  jsonb;
begin
  select coalesce(nullif(btrim(pl.preferred_name), ''), split_part(pl.full_name, ' ', 1)), pl.academy_id
    into v_first, v_acad from public.players pl where pl.id = p_player;
  if v_first is null then return 'that player is not on this squad'; end if;
  v_head := app_private.standdown_now(p_event, p_player);
  if v_head is not null then
    return v_first || case when v_head ->> 'until' is not null
      then ' is standing down until ' || to_char((v_head ->> 'until')::date, 'FMDD Mon') || ' after a head knock and cannot be selected'
           || case when v_head ->> 'status' <> 'cleared' then ' until the club accepts a medical clearance' else '' end
      else ' has a recorded concussion (' || to_char((v_head ->> 'occurred_on')::date, 'FMDD Mon') || ') and cannot be selected until the club accepts a medical clearance' end;
  end if;
  v_ban := app_private.ban_words(v_acad, null, p_player);
  if v_ban is not null then
    return v_first || ' is ' || v_ban;
  end if;
  v_susp := app_private.suspension_now(p_event, p_player);
  if v_susp is not null then
    return v_first || ' is suspended (' || (v_susp ->> 'games_left') || case when (v_susp ->> 'games_left')::integer = 1 then ' game' else ' games' end || ' to serve) and cannot be selected';
  end if;
  return null;
end;
$fn$;
revoke execute on function app_private.selection_refusal(uuid, uuid) from public, anon, authenticated;

create or replace function app_private.player_private_status(p_event uuid, p_player uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_pl   public.players;
  v_rsvp record;
begin
  select * into v_pl from public.players where id = p_player;
  select r.status::text as status, r.note into v_rsvp
    from public.event_rsvps r where r.event_id = p_event and r.player_id = p_player
   order by r.updated_at desc limit 1;
  return jsonb_strip_nulls(jsonb_build_object(
    'rsvp', v_rsvp.status,
    -- Why a family said no (E-02 made the reason compulsory): "injured", "away".
    'rsvp_note', case when v_rsvp.status = 'no' then nullif(btrim(coalesce(v_rsvp.note, '')), '') end,
    'suspended', app_private.suspension_now(p_event, p_player),
    'head', app_private.standdown_now(p_event, p_player),
    'banned', app_private.ban_words(v_pl.academy_id, null, p_player),
    'pending', case when v_pl.official_status = 'pending' then true end,
    'refusal', app_private.selection_refusal(p_event, p_player)));
end;
$fn$;
revoke execute on function app_private.player_private_status(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. A plan as the planner reads it.
-- ---------------------------------------------------------------------------
create or replace function app_private.lineup_plan_json(p public.lineup_plans)
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object(
    'id', p.id, 'name', p.name, 'format', p.format, 'formation', p.formation, 'lineup', p.lineup, 'note', p.note,
    'published_at', p.published_at, 'updated_at', p.updated_at, 'told', p.told,
    'not_selected', coalesce((
      select jsonb_agg(jsonb_build_object('player', pp.player_id, 'reason', pp.reason, 'note', pp.note))
        from public.lineup_plan_players pp where pp.plan_id = p.id), '[]'::jsonb));
$fn$;
revoke execute on function app_private.lineup_plan_json(public.lineup_plans) from public, anon, authenticated;

-- The planner's one read: the game, the squad with each player's private
-- status and season minutes, every plan, and what was told.
create or replace function public.lineup_planner(p_event uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  e       public.events;
  t       public.teams;
  b       public.match_boards;
  v_def   jsonb;
  v_board boolean;
  v_mins  jsonb;
begin
  e := app_private.planner_event_row(p_event);
  select * into t from public.teams where id = e.team_id;
  select * into b from public.match_boards where event_id = p_event;
  v_def := app_private.board_defaults(p_event);
  v_board := coalesce(app_private.pro_feature_on(e.team_id, 'match_board'), false);
  -- Season minutes so far (0457), so fair play is in view while picking.
  if v_board then
    v_mins := public.team_minutes(e.team_id);
  end if;
  return jsonb_build_object(
    'event', jsonb_build_object(
      'id', e.id, 'title', e.title, 'opponent', e.opponent, 'starts_at', e.starts_at, 'team_id', e.team_id,
      'team', t.name, 'academy_id', e.academy_id, 'in_competition', e.fixture_id is not null,
      'cancelled', e.cancelled_at is not null),
    'timezone', (select coalesce(a.timezone, 'Australia/Sydney') from public.academies a where a.id = e.academy_id),
    'defaults', jsonb_build_object(
      'format', coalesce(b.format, (v_def ->> 'format')::smallint),
      'formation', coalesce(b.formation, v_def ->> 'formation')),
    'board', v_board,
    'started', exists (select 1 from public.event_ticker k where k.event_id = p_event and k.kind = 'kick_off' and k.undone_at is null),
    'sheet_published_at', (select l.published_at from public.event_lineups l where l.event_id = p_event),
    'plans', coalesce((
      select jsonb_agg(app_private.lineup_plan_json(p) order by p.created_at)
        from public.lineup_plans p where p.event_id = p_event), '[]'::jsonb),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', pl.id, 'name', pl.full_name,
               'first', coalesce(nullif(btrim(pl.preferred_name), ''), split_part(pl.full_name, ' ', 1)),
               'number', (select sn.number from public.squad_numbers sn where sn.player_id = pl.id and sn.season = t.season limit 1),
               'status', app_private.player_private_status(p_event, pl.id),
               'minutes', (select jsonb_build_object('minutes', m -> 'minutes', 'available', m -> 'available', 'share', m -> 'share', 'games', m -> 'games')
                             from jsonb_array_elements(coalesce(v_mins -> 'players', '[]'::jsonb)) m where m ->> 'id' = pl.id::text))
             order by pl.full_name)
        from public.players pl where pl.team_id = e.team_id), '[]'::jsonb),
    'season_games', v_mins -> 'games',
    'least', coalesce(v_mins -> 'least', '[]'::jsonb),
    'notes', coalesce((
      select jsonb_agg(jsonb_build_object('player', n.player_id, 'kind', n.kind, 'body', n.body, 'sent_at', n.sent_at))
        from public.lineup_family_notes n where n.event_id = p_event), '[]'::jsonb),
    -- The standard lines. The coach may edit the first before sending.
    'lines', jsonb_build_object(
      'not_selected', 'Your child is not in the side for this game. Everyone gets their turn. Please still come along and support if you can, and we will see you at training.',
      'unavailable', 'Your child is unavailable for selection for this game. Please talk to the coach if you have any questions.'));
end;
$fn$;
revoke execute on function public.lineup_planner(uuid) from public, anon;
grant execute on function public.lineup_planner(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Saving a plan (a draft, or the published one edited).
-- ---------------------------------------------------------------------------
-- p_data: { name, format, formation, lineup: { on: [{p, slot, pos?, x?, y?}], bench: [p] },
--           not_selected: [{ player, reason?, note? }], note }
create or replace function public.save_lineup_plan(p_event uuid, p_plan uuid, p_data jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  e       public.events;
  v_plan  public.lineup_plans;
  v_fmt   integer;
  v_shape text;
  v_on    jsonb;
  v_bench jsonb;
  v_ids   uuid[];
  v_x     uuid;
  v_why   text;
  v_item  jsonb;
  v_name  text;
begin
  e := app_private.planner_event_row(p_event);
  if e.cancelled_at is not null then
    raise exception 'that game is off' using errcode = '22023';
  end if;
  if p_plan is not null then
    select * into v_plan from public.lineup_plans where id = p_plan and event_id = p_event;
    if v_plan.id is null then
      raise exception 'no such plan for this game' using errcode = '22023';
    end if;
  elsif (select count(*) from public.lineup_plans where event_id = p_event) >= 6 then
    raise exception 'six plans a game is the most — delete one first' using errcode = '22023';
  end if;

  v_fmt := coalesce((p_data ->> 'format')::integer, v_plan.format, (app_private.board_defaults(p_event) ->> 'format')::integer);
  v_shape := coalesce(p_data ->> 'formation', v_plan.formation, app_private.board_defaults(p_event) ->> 'formation');
  v_on := coalesce(p_data -> 'lineup' -> 'on', v_plan.lineup -> 'on', '[]'::jsonb);
  v_bench := coalesce(p_data -> 'lineup' -> 'bench', v_plan.lineup -> 'bench', '[]'::jsonb);
  if v_fmt not in (5, 7, 9, 11) then
    raise exception 'a game is 5, 7, 9 or 11 a side' using errcode = '22023';
  end if;
  if v_shape <> 'free' and (v_shape !~ '^[0-9](-[0-9]){0,4}$'
     or (select sum(x::integer) from unnest(string_to_array(v_shape, '-')) x) <> v_fmt - 1) then
    raise exception 'that shape does not fit % a side', v_fmt using errcode = '22023';
  end if;
  if jsonb_typeof(v_on) <> 'array' or jsonb_typeof(v_bench) <> 'array' then
    raise exception 'that is not a line-up' using errcode = '22023';
  end if;
  if jsonb_array_length(v_on) > v_fmt then
    raise exception 'that is more than % on the pitch', v_fmt using errcode = '22023';
  end if;
  select array_agg(x) into v_ids from (
    select (o ->> 'p')::uuid as x from jsonb_array_elements(v_on) o
    union all
    select (b #>> '{}')::uuid from jsonb_array_elements(v_bench) b) s;
  if (select count(*) <> count(distinct x) from unnest(coalesce(v_ids, '{}'::uuid[])) x) then
    raise exception 'a player is in the line-up twice' using errcode = '22023';
  end if;
  foreach v_x in array coalesce(v_ids, '{}'::uuid[]) loop
    if not exists (select 1 from public.players pl where pl.id = v_x and pl.team_id = e.team_id) then
      raise exception 'that player is not on this squad' using errcode = '22023';
    end if;
    -- Suspended, standing down, banned: refused here, by name, to the coach.
    v_why := app_private.selection_refusal(p_event, v_x);
    if v_why is not null then
      raise exception '%', v_why using errcode = '22023';
    end if;
  end loop;

  v_name := left(coalesce(nullif(btrim(coalesce(p_data ->> 'name', '')), ''), v_plan.name,
                          'Plan ' || ((select count(*) from public.lineup_plans where event_id = p_event) + 1)), 40);
  if v_plan.id is null then
    insert into public.lineup_plans (academy_id, event_id, name, format, formation, lineup, note, created_by)
    values (e.academy_id, p_event, v_name, v_fmt, v_shape, jsonb_build_object('on', v_on, 'bench', v_bench),
            nullif(btrim(coalesce(p_data ->> 'note', '')), ''), auth.uid())
    returning * into v_plan;
  else
    update public.lineup_plans
       set name = v_name, format = v_fmt, formation = v_shape, lineup = jsonb_build_object('on', v_on, 'bench', v_bench),
           note = case when p_data ? 'note' then nullif(btrim(coalesce(p_data ->> 'note', '')), '') else note end,
           updated_at = now()
     where id = v_plan.id
    returning * into v_plan;
  end if;

  -- The private reasons, wholesale when given. A reason on somebody who is
  -- in the side is dropped: it is for the not selected.
  if p_data ? 'not_selected' then
    if jsonb_typeof(p_data -> 'not_selected') <> 'array' then
      raise exception 'that is not a list of players' using errcode = '22023';
    end if;
    delete from public.lineup_plan_players where plan_id = v_plan.id;
    for v_item in select * from jsonb_array_elements(p_data -> 'not_selected') loop
      v_x := (v_item ->> 'player')::uuid;
      if v_x = any (coalesce(v_ids, '{}'::uuid[])) then continue; end if;
      if not exists (select 1 from public.players pl where pl.id = v_x and pl.team_id = e.team_id) then
        raise exception 'that player is not on this squad' using errcode = '22023';
      end if;
      if nullif(v_item ->> 'reason', '') is null and nullif(btrim(coalesce(v_item ->> 'note', '')), '') is null then continue; end if;
      insert into public.lineup_plan_players (plan_id, academy_id, player_id, reason, note)
      values (v_plan.id, e.academy_id, v_x, nullif(v_item ->> 'reason', ''), left(nullif(btrim(coalesce(v_item ->> 'note', '')), ''), 500))
      on conflict (plan_id, player_id) do update set reason = excluded.reason, note = excluded.note;
    end loop;
  else
    delete from public.lineup_plan_players pp where pp.plan_id = v_plan.id and pp.player_id = any (coalesce(v_ids, '{}'::uuid[]));
  end if;

  return jsonb_build_object('ok', true, 'plan', app_private.lineup_plan_json(v_plan));
end;
$fn$;
revoke execute on function public.save_lineup_plan(uuid, uuid, jsonb) from public, anon;
grant execute on function public.save_lineup_plan(uuid, uuid, jsonb) to authenticated;

create or replace function public.delete_lineup_plan(p_plan uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_plan public.lineup_plans;
  e      public.events;
begin
  select * into v_plan from public.lineup_plans where id = p_plan;
  if v_plan.id is null or auth.uid() is null then
    raise exception 'only the squad''s coach or manager plans the side' using errcode = '42501';
  end if;
  e := app_private.planner_event_row(v_plan.event_id);
  if v_plan.published_at is not null then
    raise exception 'that plan is published — take it back first' using errcode = '22023';
  end if;
  delete from public.lineup_plans where id = p_plan;
  return jsonb_build_object('ok', true);
end;
$fn$;
revoke execute on function public.delete_lineup_plan(uuid) from public, anon;
grant execute on function public.delete_lineup_plan(uuid) to authenticated;
