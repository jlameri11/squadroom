-- 0474 — the fitness testing battery (hiro item 32; Joey, 20 Dec 2026).
--
-- "Fitness testing battery (beep, Yo-Yo, 2km, Cooper, sprints, agility)
--  charted against squad and age-group percentiles."
--
-- A test session is a squad's, on a day, for the tests the coach picked; a
-- result is one player, one test, one number. Results over time are a
-- player's chart.
--
-- PERCENTILES ARE THE CLUB'S OWN. No outside norm is used or invented: a
-- player's standing is worked out against the latest result of each other
-- player in the SQUAD, and of each other player in the club's teams of the
-- same AGE GROUP — always said with its N ("of 14 players"), and not said at
-- all under five players (a percentile of three children is a ranking).
--
-- WHO READS. The squad's coach: everything for the squad. A family: its own
-- child's results and that child's standing as a number — never another
-- child's result, never a list or a ranking by name. A family's read goes
-- through `app_private.family_may_read` (0471).
--
-- Both tables are closed to every browser. Gate: the club's switch
-- `fitness_testing` AND the team's Coach Pro.

create table if not exists public.fitness_sessions (
  id          uuid primary key default gen_random_uuid(),
  academy_id  uuid not null references public.academies(id) on delete cascade,
  team_id     uuid not null,
  held_on     date not null,
  tests       text[] not null check (array_length(tests, 1) between 1 and 8),
  note        text check (note is null or char_length(note) <= 300),
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, academy_id),
  foreign key (team_id, academy_id) references public.teams(id, academy_id) on delete cascade
);
create index if not exists fitness_sessions_team_idx on public.fitness_sessions (team_id, held_on desc);

create table if not exists public.fitness_results (
  session_id  uuid not null,
  academy_id  uuid not null references public.academies(id) on delete cascade,
  player_id   uuid not null,
  test        text not null,
  value       numeric(8, 2) not null check (value > 0 and value < 100000),
  primary key (session_id, player_id, test),
  foreign key (session_id, academy_id) references public.fitness_sessions(id, academy_id) on delete cascade,
  foreign key (player_id, academy_id) references public.players(id, academy_id) on delete cascade
);
create index if not exists fitness_results_player_idx on public.fitness_results (player_id, test);

alter table public.fitness_sessions enable row level security;
alter table public.fitness_results enable row level security;
revoke all on public.fitness_sessions, public.fitness_results from anon, authenticated;
drop policy if exists fitness_sessions_functions_only on public.fitness_sessions;
create policy fitness_sessions_functions_only on public.fitness_sessions
  as restrictive for all to anon, authenticated using (false) with check (false);
drop policy if exists fitness_results_functions_only on public.fitness_results;
create policy fitness_results_functions_only on public.fitness_results
  as restrictive for all to anon, authenticated using (false) with check (false);

-- The battery: what each test is measured in and which way is better.
create or replace function app_private.fitness_tests()
returns jsonb
language sql immutable set search_path = public as $fn$
  select jsonb_build_array(
    jsonb_build_object('key', 'beep',      'label', 'Beep test',     'unit', 'level',   'better', 'higher', 'min', 1,   'max', 23),
    jsonb_build_object('key', 'yoyo',      'label', 'Yo-Yo test',    'unit', 'level',   'better', 'higher', 'min', 1,   'max', 23),
    jsonb_build_object('key', 'run_2km',   'label', '2 km run',      'unit', 'seconds', 'better', 'lower',  'min', 300, 'max', 3600),
    jsonb_build_object('key', 'cooper',    'label', 'Cooper 12 min', 'unit', 'metres',  'better', 'higher', 'min', 200, 'max', 5000),
    jsonb_build_object('key', 'sprint_10', 'label', '10 m sprint',   'unit', 'seconds', 'better', 'lower',  'min', 1,   'max', 10),
    jsonb_build_object('key', 'sprint_20', 'label', '20 m sprint',   'unit', 'seconds', 'better', 'lower',  'min', 2,   'max', 15),
    jsonb_build_object('key', 'sprint_40', 'label', '40 m sprint',   'unit', 'seconds', 'better', 'lower',  'min', 3,   'max', 25),
    jsonb_build_object('key', 'agility',   'label', 'Agility run',   'unit', 'seconds', 'better', 'lower',  'min', 3,   'max', 60));
$fn$;
revoke execute on function app_private.fitness_tests() from public, anon, authenticated;

create or replace function app_private.fitness_team_row(p_team uuid)
returns public.teams
language plpgsql stable security definer set search_path = public as $fn$
declare
  t public.teams;
begin
  select * into t from public.teams where id = p_team;
  if t.id is null or auth.uid() is null or not coalesce(app_private.is_team_coach(p_team), false) then
    raise exception 'only the squad''s coach or manager runs its fitness tests' using errcode = '42501';
  end if;
  if not coalesce(app_private.pro_feature_on(p_team, 'fitness_testing'), false) then
    raise exception 'Coach Pro is not on for this team' using errcode = '42501';
  end if;
  return t;
end;
$fn$;
revoke execute on function app_private.fitness_team_row(uuid) from public, anon;
grant execute on function app_private.fitness_team_row(uuid) to authenticated;

-- Each player's latest result in a test, among a set of teams.
create or replace function app_private.fitness_latest(p_academy uuid, p_teams uuid[], p_test text)
returns table (player_id uuid, value numeric, held_on date)
language sql stable security definer set search_path = public as $fn$
  select distinct on (r.player_id) r.player_id, r.value, s.held_on
    from public.fitness_results r
    join public.fitness_sessions s on s.id = r.session_id
    join public.players pl on pl.id = r.player_id
   where r.academy_id = p_academy and r.test = p_test and pl.team_id = any (p_teams)
   order by r.player_id, s.held_on desc, s.created_at desc;
$fn$;
revoke execute on function app_private.fitness_latest(uuid, uuid[], text) from public, anon, authenticated;

-- A player's standing in a test among a set of teams: the share of the
-- OTHER players whose latest result theirs is as good as or better than.
-- Null under five players.
create or replace function app_private.fitness_standing(p_player uuid, p_academy uuid, p_teams uuid[], p_test text)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_mine   numeric;
  v_n      integer;
  v_beaten integer;
  v_lower  boolean;
begin
  select (t ->> 'better') = 'lower' into v_lower from jsonb_array_elements(app_private.fitness_tests()) t where t ->> 'key' = p_test;
  select l.value into v_mine from app_private.fitness_latest(p_academy, p_teams, p_test) l where l.player_id = p_player;
  select count(*), count(*) filter (where l.player_id <> p_player and case when v_lower then l.value >= v_mine else l.value <= v_mine end)
    into v_n, v_beaten from app_private.fitness_latest(p_academy, p_teams, p_test) l;
  if v_mine is null or v_n < 5 then
    return jsonb_build_object('n', v_n, 'percentile', null);
  end if;
  return jsonb_build_object('n', v_n, 'percentile', round(100.0 * v_beaten / (v_n - 1)));
end;
$fn$;
revoke execute on function app_private.fitness_standing(uuid, uuid, uuid[], text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The squad's screen.
-- ---------------------------------------------------------------------------
create or replace function public.fitness_team(p_team uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  t public.teams;
begin
  t := app_private.fitness_team_row(p_team);
  return jsonb_build_object(
    'team', jsonb_build_object('id', t.id, 'name', t.name, 'age_group', t.age_group, 'academy_id', t.academy_id),
    'tests', app_private.fitness_tests(),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object('id', pl.id, 'name', pl.full_name,
               'number', (select sn.number from public.squad_numbers sn where sn.player_id = pl.id and sn.season = t.season limit 1)) order by pl.full_name)
        from public.players pl where pl.team_id = p_team), '[]'::jsonb),
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id, 'held_on', s.held_on, 'tests', s.tests, 'note', s.note,
               'results', coalesce((select jsonb_agg(jsonb_build_object('player', r.player_id, 'test', r.test, 'value', r.value))
                                      from public.fitness_results r where r.session_id = s.id), '[]'::jsonb))
             order by s.held_on desc, s.created_at desc)
        from public.fitness_sessions s where s.team_id = p_team), '[]'::jsonb));
end;
$fn$;
revoke execute on function public.fitness_team(uuid) from public, anon;
grant execute on function public.fitness_team(uuid) to authenticated;

-- One call saves a session and the whole squad's numbers.
-- p_results: [{ player, test, value }] — a null or empty value removes that result.
create or replace function public.save_fitness_session(p_team uuid, p_session uuid, p_held_on date, p_tests text[], p_results jsonb, p_note text default null)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  t      public.teams;
  s      public.fitness_sessions;
  v_r    jsonb;
  v_p    uuid;
  v_test text;
  v_val  numeric;
  v_def  jsonb;
  v_n    integer := 0;
begin
  t := app_private.fitness_team_row(p_team);
  if p_held_on is null or p_held_on > current_date + 1 or p_held_on < current_date - 3650 then
    raise exception 'when was the testing?' using errcode = '22023';
  end if;
  if coalesce(array_length(p_tests, 1), 0) = 0
     or exists (select 1 from unnest(p_tests) x where not exists (select 1 from jsonb_array_elements(app_private.fitness_tests()) d where d ->> 'key' = x)) then
    raise exception 'pick the tests from the list' using errcode = '22023';
  end if;
  if p_session is null then
    insert into public.fitness_sessions (academy_id, team_id, held_on, tests, note, created_by)
    values (t.academy_id, p_team, p_held_on, p_tests, nullif(left(btrim(coalesce(p_note, '')), 300), ''), auth.uid())
    returning * into s;
  else
    update public.fitness_sessions
       set held_on = p_held_on, tests = p_tests, note = nullif(left(btrim(coalesce(p_note, '')), 300), ''), updated_at = now()
     where id = p_session and team_id = p_team returning * into s;
    if s.id is null then
      raise exception 'that is not one of this squad''s test sessions' using errcode = '22023';
    end if;
    delete from public.fitness_results where session_id = s.id and not (test = any (p_tests));
  end if;
  for v_r in select * from jsonb_array_elements(coalesce(p_results, '[]'::jsonb)) loop
    v_p := (v_r ->> 'player')::uuid;
    v_test := v_r ->> 'test';
    v_val := nullif(btrim(coalesce(v_r ->> 'value', '')), '')::numeric;
    if not (v_test = any (p_tests)) then continue; end if;
    if not exists (select 1 from public.players pl where pl.id = v_p and pl.academy_id = t.academy_id and pl.team_id = p_team) then
      raise exception 'that player is not on this squad' using errcode = '22023';
    end if;
    if v_val is null then
      delete from public.fitness_results where session_id = s.id and player_id = v_p and test = v_test;
      continue;
    end if;
    select d into v_def from jsonb_array_elements(app_private.fitness_tests()) d where d ->> 'key' = v_test;
    if v_val < (v_def ->> 'min')::numeric or v_val > (v_def ->> 'max')::numeric then
      raise exception '% is not a % result (% to % %)', v_val, v_def ->> 'label', v_def ->> 'min', v_def ->> 'max', v_def ->> 'unit' using errcode = '22023';
    end if;
    insert into public.fitness_results (session_id, academy_id, player_id, test, value)
    values (s.id, t.academy_id, v_p, v_test, v_val)
    on conflict (session_id, player_id, test) do update set value = excluded.value;
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'session', s.id, 'results', v_n);
end;
$fn$;
revoke execute on function public.save_fitness_session(uuid, uuid, date, text[], jsonb, text) from public, anon;
grant execute on function public.save_fitness_session(uuid, uuid, date, text[], jsonb, text) to authenticated;

create or replace function public.delete_fitness_session(p_session uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  s public.fitness_sessions;
  t public.teams;
begin
  select * into s from public.fitness_sessions where id = p_session;
  if s.id is null or auth.uid() is null then
    raise exception 'only the squad''s coach or manager runs its fitness tests' using errcode = '42501';
  end if;
  t := app_private.fitness_team_row(s.team_id);
  delete from public.fitness_sessions where id = s.id;
  return jsonb_build_object('ok', true);
end;
$fn$;
revoke execute on function public.delete_fitness_session(uuid) from public, anon;
grant execute on function public.delete_fitness_session(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- One player: every result over time, and where the latest stands in the
-- squad and in the club's age group. For the player's coach, and the child's
-- own family (who get their own child's numbers and nobody else's).
-- ---------------------------------------------------------------------------
create or replace function public.player_fitness(p_player uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  pl      public.players;
  t       public.teams;
  v_staff boolean;
  v_age   uuid[];
begin
  select * into pl from public.players where id = p_player;
  v_staff := app_private.staff_may_develop(p_player, 'fitness_testing');
  if pl.id is null or not (coalesce(v_staff, false) or coalesce(app_private.family_may_read(p_player, 'fitness_testing'), false)) then
    raise exception 'that player''s fitness results are not yours to see' using errcode = '42501';
  end if;
  select * into t from public.teams where id = pl.team_id;
  -- The club's teams of the same age group, this season.
  select array_agg(x.id) into v_age from public.teams x
   where x.academy_id = pl.academy_id and x.age_group is not distinct from t.age_group and x.season is not distinct from t.season and x.status = 'active';
  return jsonb_build_object(
    'first', coalesce(nullif(btrim(pl.preferred_name), ''), split_part(pl.full_name, ' ', 1)),
    'team', t.name, 'age_group', t.age_group, 'min_n', 5,
    'tests', coalesce((
      select jsonb_agg(d.v || jsonb_build_object(
               'results', h.rows,
               'squad', app_private.fitness_standing(p_player, pl.academy_id, array[pl.team_id], d.v ->> 'key'),
               'age', app_private.fitness_standing(p_player, pl.academy_id, coalesce(v_age, array[pl.team_id]), d.v ->> 'key')) order by d.ord)
        from jsonb_array_elements(app_private.fitness_tests()) with ordinality d(v, ord)
        cross join lateral (
          select jsonb_agg(jsonb_build_object('held_on', s.held_on, 'value', r.value) order by s.held_on, s.created_at) as rows
            from public.fitness_results r join public.fitness_sessions s on s.id = r.session_id
           where r.player_id = p_player and r.test = d.v ->> 'key') h
       where h.rows is not null), '[]'::jsonb));
end;
$fn$;
revoke execute on function public.player_fitness(uuid) from public, anon;
grant execute on function public.player_fitness(uuid) to authenticated;
