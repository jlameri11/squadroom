-- 0483 — the coach development dashboard (hiro item 35; Joey, 20 Dec 2026).
--
-- "Coach development dashboard: attendance, testing, RPE, IDPs in one view."
--
-- One read for one screen, and nothing written: a row a player with
-- attendance, the share of minutes, the latest test results and which way
-- they moved, the load flag, where the development plan is up to, and
-- whether the player is standing down or suspended — each from the
-- functions and tables its own feature already keeps, and each present only
-- where the club has that feature on for the team (a column the club has
-- not added is not there, not empty).
--
-- For the squad's coach or manager. Gate: the club's switch
-- `coach_dashboard` AND the team's Coach Pro.

create or replace function public.coach_dashboard(p_team uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  t       public.teams;
  v_on    jsonb;
  v_mins  jsonb;
begin
  select * into t from public.teams where id = p_team;
  if t.id is null or auth.uid() is null or not coalesce(app_private.is_team_coach(p_team), false) then
    raise exception 'only the squad''s coach or manager opens its dashboard' using errcode = '42501';
  end if;
  if not coalesce(app_private.pro_feature_on(p_team, 'coach_dashboard'), false) then
    raise exception 'Coach Pro is not on for this team' using errcode = '42501';
  end if;
  -- Which of the other features this team has: a column exists only for those.
  v_on := jsonb_build_object(
    'minutes', coalesce(app_private.pro_feature_on(p_team, 'match_board'), false),
    'fitness', coalesce(app_private.pro_feature_on(p_team, 'fitness_testing'), false),
    'load', coalesce(app_private.pro_feature_on(p_team, 'training_load'), false),
    'idp', coalesce(app_private.pro_feature_on(p_team, 'idp'), false),
    'standdown', coalesce(app_private.pro_feature_on(p_team, 'concussion_standdown'), false),
    'suspensions', coalesce(app_private.pro_feature_on(p_team, 'safety_gates'), false),
    'playbook', coalesce(app_private.pro_feature_on(p_team, 'playbook'), false));
  if (v_on ->> 'minutes')::boolean then
    v_mins := public.team_minutes(p_team);
  end if;

  return (
    with rows as (
      select pl.id, pl.full_name,
             -- Attendance: of the sessions the register was taken at this season, how many the player was at.
             (select jsonb_build_object('marked', count(*), 'there', count(*) filter (where a.status in ('present', 'late')))
                from public.event_attendance a join public.events e on e.id = a.event_id
               where a.player_id = pl.id and e.team_id = p_team and e.cancelled_at is null) as att,
             case when (v_on ->> 'minutes')::boolean then
               (select jsonb_build_object('minutes', m -> 'minutes', 'available', m -> 'available', 'share', m -> 'share')
                  from jsonb_array_elements(coalesce(v_mins -> 'players', '[]'::jsonb)) m where m ->> 'id' = pl.id::text) end as mins,
             case when (v_on ->> 'fitness')::boolean then (
               select jsonb_agg(x.j order by x.ord) from (
                 select d.ord, jsonb_build_object('key', d.v ->> 'key', 'label', d.v ->> 'label', 'unit', d.v ->> 'unit',
                          'value', h.vals -> 0, 'held_on', h.days -> 0,
                          -- Better, worse or the same as the time before, by which way the test runs.
                          'trend', case when jsonb_array_length(h.vals) < 2 then null
                                        when (h.vals ->> 0)::numeric = (h.vals ->> 1)::numeric then 'same'
                                        when ((h.vals ->> 0)::numeric > (h.vals ->> 1)::numeric) = (d.v ->> 'better' = 'higher') then 'better' else 'worse' end) as j
                   from jsonb_array_elements(app_private.fitness_tests()) with ordinality d(v, ord)
                   cross join lateral (
                     select jsonb_agg(z.value order by z.held_on desc, z.created_at desc) as vals, jsonb_agg(z.held_on order by z.held_on desc, z.created_at desc) as days
                       from (select r.value, s.held_on, s.created_at from public.fitness_results r join public.fitness_sessions s on s.id = r.session_id
                              where r.player_id = pl.id and r.test = d.v ->> 'key' order by s.held_on desc, s.created_at desc limit 2) z) h
                  where h.vals is not null) x) end as tests,
             case when (v_on ->> 'load')::boolean then (select jsonb_build_object('flag', l ->> 'flag', 'acute', l -> 'acute', 'ratio', l -> 'ratio') from app_private.load_summary(pl.id) l) end as load,
             case when (v_on ->> 'idp')::boolean then (
               select jsonb_build_object(
                        'status', case when exists (select 1 from public.development_plans p where p.player_id = pl.id and p.status = 'shared') then 'shared'
                                       when exists (select 1 from public.development_plans p where p.player_id = pl.id and p.status = 'draft') then 'draft'
                                       when exists (select 1 from public.development_plans p where p.player_id = pl.id and p.status = 'agreed') then 'agreed'
                                       else 'none' end,
                        'agreed', exists (select 1 from public.development_plans p where p.player_id = pl.id and p.status = 'agreed'),
                        'next_review_on', (select app_private.development_plan_json(p) ->> 'next_review_on' from public.development_plans p
                                            where p.player_id = pl.id and p.status = 'agreed' order by p.version desc limit 1))) end as plan,
             case when (v_on ->> 'standdown')::boolean then (select jsonb_build_object('until', h -> 'until', 'status', h ->> 'status') from app_private.standdown_of(pl.id, current_date) h) end as standdown,
             case when (v_on ->> 'suspensions')::boolean then (
               select jsonb_build_object('id', s.id, 'left', s.games - s.served, 'reason', s.reason)
                 from public.suspensions s where s.player_id = pl.id and s.scope = 'club' and s.status = 'active' and s.served < s.games
                order by s.issued_at limit 1) end as suspended
        from public.players pl where pl.team_id = p_team
    )
    select jsonb_build_object(
      'team', jsonb_build_object('id', t.id, 'name', t.name, 'academy_id', t.academy_id),
      'has', v_on,
      'squad', jsonb_build_object(
        'players', (select count(*) from rows),
        'attendance', (select case when sum((att ->> 'marked')::integer) > 0 then round(100.0 * sum((att ->> 'there')::integer) / sum((att ->> 'marked')::integer)) end from rows),
        'games_on_board', v_mins -> 'games',
        'tested', (select count(*) from rows where tests is not null),
        'load_flags', (select count(*) from rows where load ->> 'flag' in ('spike', 'drop')),
        'nothing_logged', (select count(*) from rows where load ->> 'flag' = 'nothing_logged'),
        'plans_agreed', (select count(*) from rows where (plan ->> 'agreed')::boolean),
        'plans_waiting', (select count(*) from rows where plan ->> 'status' in ('draft', 'shared')),
        'standing_down', (select count(*) from rows where standdown is not null),
        'suspended', (select count(*) from rows where suspended is not null)),
      'players', coalesce((
        select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                 'id', r.id, 'name', r.full_name,
                 'attendance', case when (r.att ->> 'marked')::integer > 0 then jsonb_build_object('marked', r.att -> 'marked', 'there', r.att -> 'there',
                                         'pct', round(100.0 * (r.att ->> 'there')::integer / (r.att ->> 'marked')::integer)) end,
                 'minutes', r.mins, 'tests', r.tests, 'load', r.load, 'plan', r.plan, 'standdown', r.standdown, 'suspended', r.suspended)) order by r.full_name)
          from rows r), '[]'::jsonb))
  );
end;
$fn$;
revoke execute on function public.coach_dashboard(uuid) from public, anon;
grant execute on function public.coach_dashboard(uuid) to authenticated;
