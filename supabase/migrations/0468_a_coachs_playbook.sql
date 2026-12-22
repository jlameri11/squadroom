-- 0468 — the coaching playbook (hiro item 30; Joey, 20 Dec 2026).
--
-- "Coaching playbook: formations, set pieces, sessions and drills, reused
--  weekly, shared pre-match; a playbook formation loads onto the match
--  board."
--
-- A squad's library, and optionally the club's shared one:
--   formation   the board's own shapes (a named one, or free placement with
--               x/y and a role on each spot) — so one loads onto the match
--               board through `board_setup`
--   set_piece   a pitch diagram: markers, arrows drawn by drag (plain vector
--               strokes kept as JSON) and notes
--   drill       name, objective, minutes, players, equipment, a diagram,
--               coaching points
--   session     an ordered list of drills with minutes
--
-- WHAT A FAMILY SEES: nothing of the library, ever. `playbook_items` is
-- closed to every browser. The one thing a family reads is what the coach
-- chose to share for ONE game ("Share before the game"): a COPY made at that
-- moment (`event_playbook.snapshot`), so editing or deleting the library
-- item later changes nothing a family was shown, and the function a family
-- calls (`event_playbook`) reads no library row for them.
--
-- A session plan attaches to a training the same way (not shared: it is the
-- coach's), and "use last week's plan" is one call.
--
-- Gate: the squad's coach or manager, the club's switch `playbook` AND the
-- team's Coach Pro. A family's read needs both too.

select app_private.add_notification_kinds(array['game_plan']);

create table if not exists public.playbook_items (
  id          uuid primary key default gen_random_uuid(),
  academy_id  uuid not null references public.academies(id) on delete cascade,
  -- Null: the club's shared library, read by every squad's coach in the club.
  team_id     uuid,
  kind        text not null check (kind in ('formation', 'set_piece', 'drill', 'session')),
  name        text not null check (char_length(name) between 1 and 60),
  data        jsonb not null default '{}'::jsonb check (octet_length(data::text) <= 24000),
  -- Copied from the starter set: which one.
  starter_key text,
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, academy_id),
  foreign key (team_id, academy_id) references public.teams(id, academy_id) on delete cascade
);
create index if not exists playbook_items_team_idx on public.playbook_items (academy_id, team_id, kind);

create table if not exists public.event_playbook (
  id          uuid primary key default gen_random_uuid(),
  academy_id  uuid not null references public.academies(id) on delete cascade,
  event_id    uuid not null,
  item_id     uuid references public.playbook_items(id) on delete set null,
  kind        text not null check (kind in ('formation', 'set_piece', 'drill', 'session')),
  name        text not null,
  -- The item as it was when it was attached. What a family reads.
  snapshot    jsonb not null,
  -- Shared with the squad's families (a game). A training's plan is the coach's.
  shared      boolean not null default false,
  position    integer not null default 0,
  attached_by uuid references public.profiles(id) on delete set null,
  attached_at timestamptz not null default now(),
  foreign key (event_id, academy_id) references public.events(id, academy_id) on delete cascade
);
create index if not exists event_playbook_event_idx on public.event_playbook (event_id, position);

alter table public.playbook_items enable row level security;
alter table public.event_playbook enable row level security;
revoke all on public.playbook_items, public.event_playbook from anon, authenticated;
drop policy if exists playbook_items_functions_only on public.playbook_items;
create policy playbook_items_functions_only on public.playbook_items
  as restrictive for all to anon, authenticated using (false) with check (false);
drop policy if exists event_playbook_functions_only on public.event_playbook;
create policy event_playbook_functions_only on public.event_playbook
  as restrictive for all to anon, authenticated using (false) with check (false);

-- ---------------------------------------------------------------------------
-- Who may open a squad's playbook.
-- ---------------------------------------------------------------------------
create or replace function app_private.playbook_team_row(p_team uuid)
returns public.teams
language plpgsql stable security definer set search_path = public as $fn$
declare
  t public.teams;
begin
  select * into t from public.teams where id = p_team;
  if t.id is null or auth.uid() is null or not coalesce(app_private.is_team_coach(p_team), false) then
    raise exception 'only the squad''s coach or manager opens its playbook' using errcode = '42501';
  end if;
  if not coalesce(app_private.pro_feature_on(p_team, 'playbook'), false) then
    raise exception 'Coach Pro is not on for this team' using errcode = '42501';
  end if;
  return t;
end;
$fn$;
revoke execute on function app_private.playbook_team_row(uuid) from public, anon;
grant execute on function app_private.playbook_team_row(uuid) to authenticated;

create or replace function app_private.playbook_item_json(i public.playbook_items)
returns jsonb
language sql stable set search_path = public as $fn$
  select jsonb_build_object('id', i.id, 'kind', i.kind, 'name', i.name, 'data', i.data, 'club', i.team_id is null,
                            'starter_key', i.starter_key, 'updated_at', i.updated_at);
$fn$;
revoke execute on function app_private.playbook_item_json(public.playbook_items) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The starter set: a few generic shapes and drills per format, in our own
-- words, for a coach to copy and change. Markers and arrows are 0–100 on a
-- pitch drawn with our goal at the bottom.
-- ---------------------------------------------------------------------------
create or replace function app_private.playbook_starters(p_format integer)
returns jsonb
language sql immutable set search_path = public as $fn$
  select jsonb_build_array(
    jsonb_build_object('key', 'formation-balanced', 'kind', 'formation',
      'name', case p_format when 5 then 'Diamond (1-2-1)' when 7 then 'Balanced (2-3-1)' when 9 then 'Balanced (3-2-3)' else 'Balanced (4-3-3)' end,
      'data', jsonb_build_object('format', p_format,
        'formation', case p_format when 5 then '1-2-1' when 7 then '2-3-1' when 9 then '3-2-3' else '4-3-3' end,
        'notes', 'A shape with somebody in every part of the pitch. Wide players give the ball somewhere to go; the middle stays close enough to help both ways.')),
    jsonb_build_object('key', 'formation-solid', 'kind', 'formation',
      'name', case p_format when 5 then 'Two at the back (2-2)' when 7 then 'Three at the back (3-2-1)' when 9 then 'Three and three (3-3-2)' else 'Two banks of four (4-4-2)' end,
      'data', jsonb_build_object('format', p_format,
        'formation', case p_format when 5 then '2-2' when 7 then '3-2-1' when 9 then '3-3-2' else '4-4-2' end,
        'notes', 'An extra player behind the ball. Useful against a quick side, or to give newer defenders company.')),
    jsonb_build_object('key', 'setpiece-corner', 'kind', 'set_piece', 'name', 'Attacking corner: near and far',
      'data', jsonb_build_object('format', p_format,
        'markers', jsonb_build_array(
          jsonb_build_object('id', 'b', 'side', 'ball', 'x', 97, 'y', 4, 'label', ''),
          jsonb_build_object('id', 'a1', 'side', 'us', 'x', 96, 'y', 7, 'label', 'T'),
          jsonb_build_object('id', 'a2', 'side', 'us', 'x', 60, 'y', 24, 'label', '1'),
          jsonb_build_object('id', 'a3', 'side', 'us', 'x', 46, 'y', 26, 'label', '2'),
          jsonb_build_object('id', 'a4', 'side', 'us', 'x', 50, 'y', 42, 'label', 'S')),
        'strokes', jsonb_build_array(
          jsonb_build_object('kind', 'pass', 'points', jsonb_build_array(jsonb_build_array(96, 6), jsonb_build_array(78, 12), jsonb_build_array(58, 12))),
          jsonb_build_object('kind', 'run', 'points', jsonb_build_array(jsonb_build_array(60, 24), jsonb_build_array(58, 13))),
          jsonb_build_object('kind', 'run', 'points', jsonb_build_array(jsonb_build_array(46, 26), jsonb_build_array(38, 12)))),
        'notes', 'The taker (T) aims between the near post and the penalty spot. 1 runs to the near post, 2 to the far post, and S stays at the edge of the area for anything that comes out.')),
    jsonb_build_object('key', 'setpiece-goalkick', 'kind', 'set_piece', 'name', 'Goal kick: play out wide',
      'data', jsonb_build_object('format', p_format,
        'markers', jsonb_build_array(
          jsonb_build_object('id', 'b', 'side', 'ball', 'x', 50, 'y', 93, 'label', ''),
          jsonb_build_object('id', 'a1', 'side', 'us', 'x', 50, 'y', 96, 'label', 'GK'),
          jsonb_build_object('id', 'a2', 'side', 'us', 'x', 18, 'y', 84, 'label', 'L'),
          jsonb_build_object('id', 'a3', 'side', 'us', 'x', 82, 'y', 84, 'label', 'R'),
          jsonb_build_object('id', 'a4', 'side', 'us', 'x', 50, 'y', 70, 'label', 'M')),
        'strokes', jsonb_build_array(
          jsonb_build_object('kind', 'pass', 'points', jsonb_build_array(jsonb_build_array(50, 93), jsonb_build_array(20, 85))),
          jsonb_build_object('kind', 'run', 'points', jsonb_build_array(jsonb_build_array(50, 70), jsonb_build_array(34, 72)))),
        'notes', 'Two defenders split wide of the area before the kick. The keeper passes to whichever is free; the midfielder (M) moves towards that side to be the next pass.')),
    jsonb_build_object('key', 'drill-keep-away', 'kind', 'drill', 'name', 'Keep-away in a square',
      'data', jsonb_build_object('objective', 'Passing and moving to help the player on the ball.', 'minutes', 10, 'players', '5 or more', 'equipment', '4 cones, 1 ball',
        'points', jsonb_build_array('Open your body so you can see the whole square.', 'Pass, then move to a new side.', 'The defender swaps when they win the ball.'),
        'diagram', jsonb_build_object(
          'markers', jsonb_build_array(
            jsonb_build_object('id', 'c1', 'side', 'cone', 'x', 25, 'y', 30, 'label', ''), jsonb_build_object('id', 'c2', 'side', 'cone', 'x', 75, 'y', 30, 'label', ''),
            jsonb_build_object('id', 'c3', 'side', 'cone', 'x', 25, 'y', 70, 'label', ''), jsonb_build_object('id', 'c4', 'side', 'cone', 'x', 75, 'y', 70, 'label', ''),
            jsonb_build_object('id', 'a1', 'side', 'us', 'x', 50, 'y', 30, 'label', ''), jsonb_build_object('id', 'a2', 'side', 'us', 'x', 75, 'y', 50, 'label', ''),
            jsonb_build_object('id', 'a3', 'side', 'us', 'x', 50, 'y', 70, 'label', ''), jsonb_build_object('id', 'a4', 'side', 'us', 'x', 25, 'y', 50, 'label', ''),
            jsonb_build_object('id', 'd1', 'side', 'them', 'x', 50, 'y', 50, 'label', '')),
          'strokes', jsonb_build_array(jsonb_build_object('kind', 'pass', 'points', jsonb_build_array(jsonb_build_array(50, 31), jsonb_build_array(74, 49))))))),
    jsonb_build_object('key', 'drill-gates', 'kind', 'drill', 'name', 'Dribble through the gates',
      'data', jsonb_build_object('objective', 'Close control and looking up while running with the ball.', 'minutes', 8, 'players', 'Any number, a ball each', 'equipment', 'Pairs of cones as gates, a ball each',
        'points', jsonb_build_array('Small touches, the ball close to your feet.', 'Lift your head to find the next free gate.', 'How many gates in one minute? Try to beat it.'),
        'diagram', jsonb_build_object(
          'markers', jsonb_build_array(
            jsonb_build_object('id', 'c1', 'side', 'cone', 'x', 22, 'y', 28, 'label', ''), jsonb_build_object('id', 'c2', 'side', 'cone', 'x', 32, 'y', 28, 'label', ''),
            jsonb_build_object('id', 'c3', 'side', 'cone', 'x', 64, 'y', 40, 'label', ''), jsonb_build_object('id', 'c4', 'side', 'cone', 'x', 74, 'y', 40, 'label', ''),
            jsonb_build_object('id', 'c5', 'side', 'cone', 'x', 36, 'y', 66, 'label', ''), jsonb_build_object('id', 'c6', 'side', 'cone', 'x', 46, 'y', 66, 'label', ''),
            jsonb_build_object('id', 'a1', 'side', 'us', 'x', 50, 'y', 52, 'label', '')),
          'strokes', jsonb_build_array(jsonb_build_object('kind', 'run', 'points', jsonb_build_array(jsonb_build_array(50, 52), jsonb_build_array(40, 40), jsonb_build_array(27, 28))))))),
    jsonb_build_object('key', 'drill-one-v-one', 'kind', 'drill', 'name', 'One against one to a line',
      'data', jsonb_build_object('objective', 'Taking a defender on, and defending side-on.', 'minutes', 10, 'players', 'Pairs', 'equipment', 'A channel of cones about 10 by 15 metres, 1 ball a pair',
        'points', jsonb_build_array('Attacker: go at the defender, then change speed.', 'Defender: stay side-on and show them one way.', 'Stop the ball on the end line to score.'),
        'diagram', jsonb_build_object(
          'markers', jsonb_build_array(
            jsonb_build_object('id', 'c1', 'side', 'cone', 'x', 30, 'y', 25, 'label', ''), jsonb_build_object('id', 'c2', 'side', 'cone', 'x', 70, 'y', 25, 'label', ''),
            jsonb_build_object('id', 'c3', 'side', 'cone', 'x', 30, 'y', 75, 'label', ''), jsonb_build_object('id', 'c4', 'side', 'cone', 'x', 70, 'y', 75, 'label', ''),
            jsonb_build_object('id', 'a1', 'side', 'us', 'x', 50, 'y', 72, 'label', ''), jsonb_build_object('id', 'd1', 'side', 'them', 'x', 50, 'y', 40, 'label', '')),
          'strokes', jsonb_build_array(jsonb_build_object('kind', 'run', 'points', jsonb_build_array(jsonb_build_array(50, 72), jsonb_build_array(58, 50), jsonb_build_array(44, 27))))))),
    jsonb_build_object('key', 'drill-small-game', 'kind', 'drill', 'name', 'Small-sided game',
      'data', jsonb_build_object('objective', 'Everything from the session, in a game.', 'minutes', 15, 'players', case when p_format <= 7 then '3 or 4 a side' else '5 or 6 a side' end, 'equipment', '2 small goals, bibs, 1 ball',
        'points', jsonb_build_array('Let them play: step in only to restart quickly.', 'One thing to look for, taken from today''s drills.', 'Everybody plays; swap sides at half time.'),
        'diagram', jsonb_build_object('markers', '[]'::jsonb, 'strokes', '[]'::jsonb))));
$fn$;
revoke execute on function app_private.playbook_starters(integer) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The library, as the playbook reads it.
-- ---------------------------------------------------------------------------
create or replace function public.playbook(p_team uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  t     public.teams;
  v_age integer;
  v_fmt integer;
begin
  t := app_private.playbook_team_row(p_team);
  v_age := app_private.age_number(t.age_group);
  v_fmt := case when v_age is null then 11 when v_age <= 7 then 5 when v_age <= 9 then 7 when v_age <= 11 then 9 else 11 end;
  return jsonb_build_object(
    'team', jsonb_build_object('id', t.id, 'name', t.name, 'academy_id', t.academy_id),
    'format', v_fmt,
    'can_share_club', coalesce(app_private.is_academy_staff(t.academy_id), false),
    'items', coalesce((
      select jsonb_agg(app_private.playbook_item_json(i) order by i.kind, lower(i.name))
        from public.playbook_items i
       where i.academy_id = t.academy_id and (i.team_id = p_team or i.team_id is null)), '[]'::jsonb),
    'starters', app_private.playbook_starters(v_fmt));
end;
$fn$;
revoke execute on function public.playbook(uuid) from public, anon;
grant execute on function public.playbook(uuid) to authenticated;

-- What an item's data must look like. Loose on purpose (it is a drawing),
-- strict where another screen reads it (a formation goes to the board).
create or replace function app_private.playbook_check(p_kind text, p_data jsonb)
returns void
language plpgsql immutable set search_path = public as $fn$
declare
  v_fmt   integer;
  v_shape text;
  v_d     jsonb;
begin
  if jsonb_typeof(p_data) <> 'object' then
    raise exception 'that is not something the playbook keeps' using errcode = '22023';
  end if;
  if p_kind = 'formation' then
    v_fmt := (p_data ->> 'format')::integer;
    v_shape := p_data ->> 'formation';
    if v_fmt is null or v_fmt not in (5, 7, 9, 11) then
      raise exception 'a game is 5, 7, 9 or 11 a side' using errcode = '22023';
    end if;
    if v_shape is null or (v_shape <> 'free' and (v_shape !~ '^[0-9](-[0-9]){0,4}$'
       or (select sum(x::integer) from unnest(string_to_array(v_shape, '-')) x) <> v_fmt - 1)) then
      raise exception 'that shape does not fit % a side', v_fmt using errcode = '22023';
    end if;
    if v_shape = 'free' and (jsonb_typeof(p_data -> 'slots') <> 'array' or jsonb_array_length(p_data -> 'slots') <> v_fmt
       or exists (select 1 from jsonb_array_elements(p_data -> 'slots') s
                   where not ((s ->> 'x')::numeric between 0 and 100 and (s ->> 'y')::numeric between 0 and 100))) then
      raise exception 'free placement needs a spot for each of the % players', v_fmt using errcode = '22023';
    end if;
  elsif p_kind in ('set_piece', 'drill') then
    v_d := case when p_kind = 'drill' then coalesce(p_data -> 'diagram', '{}'::jsonb) else p_data end;
    if jsonb_typeof(coalesce(v_d -> 'markers', '[]'::jsonb)) <> 'array' or jsonb_typeof(coalesce(v_d -> 'strokes', '[]'::jsonb)) <> 'array'
       or jsonb_array_length(coalesce(v_d -> 'markers', '[]'::jsonb)) > 40 or jsonb_array_length(coalesce(v_d -> 'strokes', '[]'::jsonb)) > 40 then
      raise exception 'a diagram holds up to 40 markers and 40 arrows' using errcode = '22023';
    end if;
    if p_kind = 'drill' and p_data ? 'minutes' and not ((p_data ->> 'minutes')::integer between 1 and 180) then
      raise exception 'a drill runs 1 to 180 minutes' using errcode = '22023';
    end if;
  elsif p_kind = 'session' then
    if jsonb_typeof(coalesce(p_data -> 'drills', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_data -> 'drills', '[]'::jsonb)) > 20 then
      raise exception 'a session holds up to 20 drills' using errcode = '22023';
    end if;
  end if;
end;
$fn$;
revoke execute on function app_private.playbook_check(text, jsonb) from public, anon, authenticated;

create or replace function public.save_playbook_item(p_team uuid, p_item uuid, p_kind text, p_name text, p_data jsonb, p_club boolean default false)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  t      public.teams;
  i      public.playbook_items;
  v_name text := left(btrim(coalesce(p_name, '')), 60);
  v_data jsonb := coalesce(p_data, '{}'::jsonb);
begin
  t := app_private.playbook_team_row(p_team);
  if v_name = '' then
    raise exception 'give it a name' using errcode = '22023';
  end if;
  if p_kind not in ('formation', 'set_piece', 'drill', 'session') then
    raise exception 'the playbook keeps formations, set pieces, drills and sessions' using errcode = '22023';
  end if;
  if octet_length(v_data::text) > 24000 then
    raise exception 'that is too big to keep — fewer arrows' using errcode = '22023';
  end if;
  perform app_private.playbook_check(p_kind, v_data);
  if coalesce(p_club, false) and not coalesce(app_private.is_academy_staff(t.academy_id), false) then
    raise exception 'only the club''s owners and admins add to the club''s shared playbook' using errcode = '42501';
  end if;
  -- A session's drills are this club's own.
  if p_kind = 'session' and exists (
       select 1 from jsonb_array_elements(coalesce(v_data -> 'drills', '[]'::jsonb)) d
        where nullif(d ->> 'drill', '') is not null
          and not exists (select 1 from public.playbook_items x where x.id = (d ->> 'drill')::uuid and x.academy_id = t.academy_id and x.kind = 'drill')) then
    raise exception 'a drill in that session is not in your playbook' using errcode = '22023';
  end if;

  if p_item is null then
    if (select count(*) from public.playbook_items x where x.academy_id = t.academy_id and x.team_id is not distinct from (case when p_club then null else p_team end)) >= 300 then
      raise exception 'that is a full playbook — delete something first' using errcode = '22023';
    end if;
    insert into public.playbook_items (academy_id, team_id, kind, name, data, created_by)
    values (t.academy_id, case when coalesce(p_club, false) then null else p_team end, p_kind, v_name, v_data, auth.uid())
    returning * into i;
  else
    select * into i from public.playbook_items where id = p_item and academy_id = t.academy_id and (team_id = p_team or team_id is null);
    if i.id is null then
      raise exception 'that is not in this squad''s playbook' using errcode = '22023';
    end if;
    if i.team_id is null and not coalesce(app_private.is_academy_staff(t.academy_id), false) then
      raise exception 'the club''s shared playbook is changed by its owners and admins — copy it to change your own' using errcode = '42501';
    end if;
    if i.kind <> p_kind then
      raise exception 'that would turn it into something else' using errcode = '22023';
    end if;
    update public.playbook_items set name = v_name, data = v_data, updated_at = now() where id = i.id returning * into i;
  end if;
  return app_private.playbook_item_json(i);
end;
$fn$;
revoke execute on function public.save_playbook_item(uuid, uuid, text, text, jsonb, boolean) from public, anon;
grant execute on function public.save_playbook_item(uuid, uuid, text, text, jsonb, boolean) to authenticated;

create or replace function public.delete_playbook_item(p_team uuid, p_item uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  t public.teams;
  i public.playbook_items;
begin
  t := app_private.playbook_team_row(p_team);
  select * into i from public.playbook_items where id = p_item and academy_id = t.academy_id and (team_id = p_team or team_id is null);
  if i.id is null then
    raise exception 'that is not in this squad''s playbook' using errcode = '22023';
  end if;
  if i.team_id is null and not coalesce(app_private.is_academy_staff(t.academy_id), false) then
    raise exception 'the club''s shared playbook is changed by its owners and admins' using errcode = '42501';
  end if;
  delete from public.playbook_items where id = i.id;
  return jsonb_build_object('ok', true);
end;
$fn$;
revoke execute on function public.delete_playbook_item(uuid, uuid) from public, anon;
grant execute on function public.delete_playbook_item(uuid, uuid) to authenticated;

-- Copy one from the starter set (or an existing item) into the squad's own.
create or replace function public.copy_playbook_item(p_team uuid, p_starter text default null, p_item uuid default null)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  t     public.teams;
  v_age integer;
  v_fmt integer;
  v_s   jsonb;
  i     public.playbook_items;
  n     public.playbook_items;
begin
  t := app_private.playbook_team_row(p_team);
  if p_item is not null then
    select * into i from public.playbook_items where id = p_item and academy_id = t.academy_id and (team_id = p_team or team_id is null);
    if i.id is null then
      raise exception 'that is not in this squad''s playbook' using errcode = '22023';
    end if;
    insert into public.playbook_items (academy_id, team_id, kind, name, data, starter_key, created_by)
    values (t.academy_id, p_team, i.kind, left(i.name || ' (copy)', 60), i.data, i.starter_key, auth.uid())
    returning * into n;
    return app_private.playbook_item_json(n);
  end if;
  v_age := app_private.age_number(t.age_group);
  v_fmt := case when v_age is null then 11 when v_age <= 7 then 5 when v_age <= 9 then 7 when v_age <= 11 then 9 else 11 end;
  select s into v_s from jsonb_array_elements(app_private.playbook_starters(v_fmt)) s where s ->> 'key' = p_starter;
  if v_s is null then
    raise exception 'that is not in the starter set' using errcode = '22023';
  end if;
  insert into public.playbook_items (academy_id, team_id, kind, name, data, starter_key, created_by)
  values (t.academy_id, p_team, v_s ->> 'kind', v_s ->> 'name', v_s -> 'data', p_starter, auth.uid())
  returning * into n;
  return app_private.playbook_item_json(n);
end;
$fn$;
revoke execute on function public.copy_playbook_item(uuid, text, uuid) from public, anon;
grant execute on function public.copy_playbook_item(uuid, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- On an event: a game's shared plan, a training's session plan.
-- ---------------------------------------------------------------------------
-- A session as it is attached: its drills written out in full, so the copy
-- stands on its own.
create or replace function app_private.playbook_snapshot(i public.playbook_items)
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select case when i.kind <> 'session' then i.data else
    i.data || jsonb_build_object('drills', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', coalesce(x.name, d.v ->> 'name', 'Drill'),
               'minutes', coalesce(nullif(d.v ->> 'minutes', '')::integer, (x.data ->> 'minutes')::integer),
               'data', x.data) order by d.ord)
        from jsonb_array_elements(coalesce(i.data -> 'drills', '[]'::jsonb)) with ordinality d(v, ord)
        left join public.playbook_items x on x.id = nullif(d.v ->> 'drill', '')::uuid and x.academy_id = i.academy_id), '[]'::jsonb)) end;
$fn$;
revoke execute on function app_private.playbook_snapshot(public.playbook_items) from public, anon, authenticated;

-- Set what is attached to an event, wholesale. p_share: tell the squad (a game).
create or replace function public.attach_playbook(p_event uuid, p_items uuid[], p_share boolean default false)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  e       public.events;
  t       public.teams;
  i       public.playbook_items;
  v_id    uuid;
  v_pos   integer := 0;
  v_game  boolean;
  v_tz    text;
  v_told  integer := 0;
  v_n     integer;
begin
  select * into e from public.events where id = p_event;
  if e.id is null or e.team_id is null then
    raise exception 'only the squad''s coach or manager opens its playbook' using errcode = '42501';
  end if;
  t := app_private.playbook_team_row(e.team_id);
  if e.cancelled_at is not null then
    raise exception 'that event is off' using errcode = '22023';
  end if;
  v_game := e.type in ('match', 'tournament');
  if coalesce(array_length(p_items, 1), 0) > 8 then
    raise exception 'eight things on one event is the most' using errcode = '22023';
  end if;
  delete from public.event_playbook where event_id = p_event;
  foreach v_id in array coalesce(p_items, '{}'::uuid[]) loop
    select * into i from public.playbook_items where id = v_id and academy_id = e.academy_id and (team_id = e.team_id or team_id is null);
    if i.id is null then
      raise exception 'that is not in this squad''s playbook' using errcode = '22023';
    end if;
    if v_game and i.kind not in ('formation', 'set_piece') then
      raise exception 'a game''s plan is a formation and set pieces' using errcode = '22023';
    end if;
    if not v_game and i.kind not in ('session', 'drill') then
      raise exception 'a training''s plan is a session or drills' using errcode = '22023';
    end if;
    v_pos := v_pos + 1;
    insert into public.event_playbook (academy_id, event_id, item_id, kind, name, snapshot, shared, position, attached_by)
    values (e.academy_id, p_event, i.id, i.kind, i.name, app_private.playbook_snapshot(i), v_game and coalesce(p_share, false), v_pos, auth.uid());
  end loop;

  -- Shared before the game: the squad's families are told. No child is named.
  if v_game and coalesce(p_share, false) and v_pos > 0 then
    select coalesce(a.timezone, 'Australia/Sydney') into v_tz from public.academies a where a.id = e.academy_id;
    insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, dedupe_key)
    select distinct on (who) e.academy_id, who, 'game_plan',
           'The plan for ' || to_char(e.starts_at at time zone v_tz, 'Dy FMDD Mon') || coalesce(' v ' || e.opponent, ''),
           'The coach shared how the team will set up. Open the game to see it.',
           '/calendar/' || e.id, jsonb_build_object('event_id', e.id),
           'game-plan:' || e.id || ':' || who
      from public.players pl
      cross join lateral app_private.lineup_recipients(pl.id) who
     where pl.team_id = e.team_id and who is distinct from auth.uid()
    on conflict (dedupe_key) do nothing;
    get diagnostics v_told = row_count;
  end if;
  return jsonb_build_object('ok', true, 'attached', v_pos, 'shared', v_game and coalesce(p_share, false) and v_pos > 0, 'told', v_told);
end;
$fn$;
revoke execute on function public.attach_playbook(uuid, uuid[], boolean) from public, anon;
grant execute on function public.attach_playbook(uuid, uuid[], boolean) to authenticated;

-- An event's plan. The coach: everything attached, and (a training) the last
-- training's plan to reuse in one tap. A family of the squad: only what was
-- shared, as the copy made then. Anybody else: refused.
create or replace function public.event_playbook(p_event uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  e       public.events;
  v_coach boolean;
  v_fam   boolean;
  v_prev  uuid;
begin
  select * into e from public.events where id = p_event;
  if e.id is null or e.team_id is null or auth.uid() is null then
    raise exception 'that event is another squad''s' using errcode = '42501';
  end if;
  v_coach := coalesce(app_private.is_team_coach(e.team_id), false);
  v_fam := coalesce(app_private.is_team_member(e.team_id), false)
           or exists (select 1 from public.players pl where pl.team_id = e.team_id and app_private.is_guardian_of(pl.id));
  if not (v_coach or v_fam) then
    raise exception 'that event is another squad''s' using errcode = '42501';
  end if;
  if not coalesce(app_private.pro_feature_on(e.team_id, 'playbook'), false) then
    if v_coach then
      raise exception 'Coach Pro is not on for this team' using errcode = '42501';
    end if;
    return jsonb_build_object('items', '[]'::jsonb);
  end if;
  if not v_coach then
    return jsonb_build_object('items', coalesce((
      select jsonb_agg(jsonb_build_object('kind', x.kind, 'name', x.name, 'data', x.snapshot) order by x.position)
        from public.event_playbook x where x.event_id = p_event and x.shared), '[]'::jsonb));
  end if;
  if e.type not in ('match', 'tournament') then
    select p.id into v_prev
      from public.events p
     where p.team_id = e.team_id and p.type = e.type and p.starts_at < e.starts_at and p.id <> e.id
       and exists (select 1 from public.event_playbook x where x.event_id = p.id)
     order by p.starts_at desc limit 1;
  end if;
  return jsonb_build_object(
    'coach', true, 'game', e.type in ('match', 'tournament'), 'team_id', e.team_id,
    'shared', exists (select 1 from public.event_playbook x where x.event_id = p_event and x.shared),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.item_id, 'kind', x.kind, 'name', x.name, 'data', x.snapshot, 'shared', x.shared) order by x.position)
        from public.event_playbook x where x.event_id = p_event), '[]'::jsonb),
    'previous', case when v_prev is not null then (
      select jsonb_build_object('event_id', p.id, 'starts_at', p.starts_at,
               'names', (select jsonb_agg(x.name order by x.position) from public.event_playbook x where x.event_id = p.id),
               'items', (select jsonb_agg(x.item_id order by x.position) from public.event_playbook x where x.event_id = p.id and x.item_id is not null))
        from public.events p where p.id = v_prev) end);
end;
$fn$;
revoke execute on function public.event_playbook(uuid) from public, anon;
grant execute on function public.event_playbook(uuid) to authenticated;
