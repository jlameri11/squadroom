-- 0310 — the lean Home in one call (the simplicity rebuild, Joey 30 Nov 2026).
--
-- Joey's brief, Part 1.3: Home shows at most three blocks and fits about one
-- phone screen — the owner's registrations waiting, teams and next fixtures;
-- the coach's next game or training with who is coming; a parent's next game
-- or training per child with Going / Out, and "To do" only when something is
-- owed or needs signing; the organiser's weekend, results to enter and teams
-- entered. This is that Home's one request ("Feels instant": one function a
-- screen, through lib/hooks/use-screen).
--
-- SECURITY INVOKER, on purpose. Nothing here is a new rule about who may see
-- what: every table is read under the caller's own policies, and everything
-- else comes from the functions the app already calls (home_jobs for who is
-- looking, my_upcoming_events and my_rsvps_for_event for a family,
-- league_games for an organiser). A hat that may not read registrations gets
-- none because the policy gives it none — hidden, never greyed out.
--
-- Additive: no existing function, table or policy changes, so the app that is
-- live reads exactly what it read before.

create or replace function public.simple_home(p_academy uuid default null, p_persona text default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $fn$
declare
  v_me       uuid := auth.uid();
  v_jobs     jsonb;
  v_academy  uuid;
  v_persona  text;
  v_kind     text;
  v_tz       text;
  v_day      date;
  v_sun      date;
  v_from     timestamptz;
  v_off      jsonb;
  v_block    jsonb;
  v_may_reg  boolean;
  v_count    integer;
  v_rows     jsonb;
  v_teams    jsonb;
  v_fixtures jsonb;
  v_up       jsonb;
  v_todo     jsonb := '[]'::jsonb;
  v_lg       jsonb;
begin
  if v_me is null then
    return null;
  end if;

  -- Who is looking, and with which hat: the same answer Home has always used.
  v_jobs := public.home_jobs(p_academy, p_persona);
  if v_jobs is null then
    -- Signed in and a member of nothing: the screen sends them to /start.
    return jsonb_build_object('academy', null);
  end if;
  v_academy := (v_jobs->>'academy_id')::uuid;
  v_persona := v_jobs->>'persona';
  v_kind := case
    when v_persona in ('owner', 'president', 'registrar', 'treasurer', 'welfare', 'volunteers') then 'owner'
    when v_persona in ('coach', 'manager', 'coordinator') then 'coach'
    when v_persona = 'league' then 'organiser'
    else 'parent' end;

  select coalesce(a.timezone, 'Australia/Sydney') into v_tz from public.academies a where a.id = v_academy;
  v_tz := coalesce(v_tz, 'Australia/Sydney');
  v_day := (now() at time zone v_tz)::date;
  v_sun := v_day + ((7 - extract(dow from v_day)::integer) % 7);
  v_from := v_day::timestamp at time zone v_tz;

  -- A game of theirs called off today: the one thing worth a banner.
  select jsonb_build_object('id', e.id, 'title', e.title, 'starts_at', e.starts_at) into v_off
    from public.events e
   where e.academy_id = v_academy and e.cancelled_at is not null
     and e.type in ('match', 'tournament')
     and e.starts_at >= v_from and e.starts_at < v_from + interval '1 day'
   order by e.starts_at limit 1;

  -- ------------------------------------------------------------------ owner
  if v_kind = 'owner' then
    v_may_reg := v_persona in ('owner', 'president', 'registrar')
      and (coalesce(app_private.is_academy_staff(v_academy), false)
           or coalesce(app_private.may_run_club(v_academy, 'registrations'), false));

    if v_may_reg then
      -- Everyone waiting on the club, oldest first: a family asking to join
      -- (approved in place), a registration (decided on its program) and a
      -- sign-up from the public link (decided in its queue).
      with waiting as (
        select 'join'::text as kind, jr.id, jr.full_name as name,
               coalesce(t.name, nullif(array_to_string(jr.children_names, ', '), '')) as detail,
               '/admin/requests'::text as href, jr.created_at
          from public.join_requests jr
          left join public.teams t on t.id = jr.team_id
         where jr.academy_id = v_academy and jr.status = 'pending'
        union all
        select 'program', pr.id, coalesce(pl.full_name, 'A registration'), pg.name,
               '/admin/programs/' || pr.program_id, pr.created_at
          from public.program_registrations pr
          left join public.players pl on pl.id = pr.player_id
          left join public.programs pg on pg.id = pr.program_id
         where pr.academy_id = v_academy and pr.status = 'pending'
        union all
        select 'signup', rr.id, rr.child_name, 'Signed up online',
               '/admin/registrations', rr.created_at
          from public.registration_requests rr
         where rr.academy_id = v_academy and rr.status = 'pending'
      )
      select (select count(*) from waiting)::integer,
             coalesce((select jsonb_agg(jsonb_build_object('kind', w.kind, 'id', w.id, 'name', w.name, 'detail', w.detail, 'href', w.href)
                                        order by w.created_at, w.id)
                         from (select * from waiting order by created_at, id limit 3) w), '[]'::jsonb)
        into v_count, v_rows;
    end if;

    select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'age_group', t.age_group)
                              order by coalesce(nullif(regexp_replace(t.age_group, '\D', '', 'g'), '')::integer, 999), t.name), '[]'::jsonb)
      into v_teams
      from public.teams t
     where t.academy_id = v_academy and t.status = 'active';

    -- The next three games across the club; a club with no game drawn sees
    -- its next three sessions instead of an empty block.
    select coalesce(jsonb_agg(to_jsonb(x) order by x.starts_at), '[]'::jsonb) into v_fixtures
      from (select e.id, e.type, e.title, e.starts_at, e.venue, t.name as team_name
              from public.events e
              left join public.teams t on t.id = e.team_id
             where e.academy_id = v_academy and e.cancelled_at is null and e.private_to is null
               and e.type in ('match', 'tournament')
               and e.starts_at >= now() - interval '2 hours' and e.starts_at < now() + interval '60 days'
             order by e.starts_at, e.id limit 3) x;
    if jsonb_array_length(v_fixtures) = 0 then
      select coalesce(jsonb_agg(to_jsonb(x) order by x.starts_at), '[]'::jsonb) into v_fixtures
        from (select e.id, e.type, e.title, e.starts_at, e.venue, t.name as team_name
                from public.events e
                left join public.teams t on t.id = e.team_id
               where e.academy_id = v_academy and e.cancelled_at is null and e.private_to is null
                 and e.starts_at >= now() - interval '2 hours' and e.starts_at < now() + interval '60 days'
               order by e.starts_at, e.id limit 3) x;
    end if;

    v_block := jsonb_build_object(
      'may_register', v_may_reg,
      'waiting', case when v_may_reg then jsonb_build_object('count', coalesce(v_count, 0), 'rows', coalesce(v_rows, '[]'::jsonb)) end,
      -- A hat that does not decide registrations (Treasurer, Welfare,
      -- Volunteers) leads with its own first job instead.
      'top_job', case when v_may_reg then null else v_jobs->'jobs'->0 end,
      'access', public.my_club_access(v_academy),
      'team_count', jsonb_array_length(v_teams),
      'teams', v_teams,
      'fixtures', v_fixtures);

  -- ------------------------------------------------------------------ coach
  elsif v_kind = 'coach' then
    with mine as (
      select t.id, t.name, t.age_group
        from public.teams t
       where t.academy_id = v_academy and t.status = 'active'
         and (exists (select 1 from public.team_members tm
                       where tm.team_id = t.id and tm.profile_id = v_me and tm.role in ('coach', 'admin', 'owner'))
              or exists (select 1 from public.club_roles r
                          where r.academy_id = v_academy and r.profile_id = v_me
                            and ((r.role = 'team_manager' and r.team_id = t.id)
                                 or (r.role = 'coordinator' and r.scope_kind = 'team' and r.team_id = t.id)
                                 or (r.role = 'coordinator' and r.scope_kind = 'age_group' and r.age_group = t.age_group)
                                 or (r.role = 'coordinator' and r.stream_id is not null and r.stream_id = t.stream_id))))
    ),
    squads as (
      select * from mine
      union all
      -- Nobody's own squad on file (a club's only coach, say): the squads
      -- the database lets them coach.
      select t.id, t.name, t.age_group
        from public.teams t
       where not exists (select 1 from mine)
         and t.academy_id = v_academy and t.status = 'active'
         and coalesce(app_private.is_team_coach(t.id), false)
    )
    select coalesce(jsonb_agg(s.squad order by s.at nulls last, s.name), '[]'::jsonb) into v_rows
      from (
        select q.name, n.starts_at as at,
               jsonb_build_object(
                 'team_id', q.id, 'team_name', q.name,
                 'chat', (select c.id from public.channels c
                           where c.team_id = q.id and c.type = 'team' and c.status = 'active'
                           order by c.created_at limit 1),
                 'event', case when n.id is null then null else jsonb_build_object(
                   'id', n.id, 'type', n.type, 'title', n.title, 'starts_at', n.starts_at, 'venue', n.venue,
                   -- One answer a child: the latest, whoever gave it (0283).
                   'roster', coalesce((
                     select jsonb_agg(jsonb_build_object(
                              'name', coalesce(nullif(btrim(pl.preferred_name), ''), pl.full_name),
                              'status', a.status)
                            order by coalesce(nullif(btrim(pl.preferred_name), ''), pl.full_name))
                       from public.players pl
                       left join lateral (
                         select r.status from public.event_rsvps r
                          where r.event_id = n.id and r.player_id = pl.id
                          order by r.updated_at desc limit 1) a on true
                      where pl.academy_id = v_academy and pl.team_id = q.id), '[]'::jsonb)) end) as squad
          from (select * from squads order by name limit 12) q
          left join lateral (
            select e.id, e.type, e.title, e.starts_at, e.venue
              from public.events e
             where e.academy_id = v_academy and e.team_id = q.id
               and e.cancelled_at is null and e.private_to is null
               and e.type in ('match', 'training', 'tournament')
               and e.starts_at >= now() - interval '3 hours'
             order by e.starts_at, e.id limit 1) n on true
      ) s;

    v_block := jsonb_build_object('squads', v_rows);

  -- -------------------------------------------------------------- organiser
  elsif v_kind = 'organiser' then
    v_lg := public.league_games(v_academy, 7);
    if v_lg is null then
      v_block := jsonb_build_object('runs', false);
    else
      v_block := jsonb_build_object(
        'runs', true,
        'can_enter', coalesce((v_lg->>'can_enter')::boolean, false),
        'current', v_lg->'current',
        'competitions', coalesce(v_lg->'competitions', '[]'::jsonb),
        'weekend', (
          select jsonb_build_object(
                   'count', count(*),
                   'games', coalesce(jsonb_agg(g.game order by g.ord) filter (where g.rn <= 3), '[]'::jsonb))
            from (select x.game, x.ord, row_number() over (order by x.ord) as rn
                    from jsonb_array_elements(coalesce(v_lg->'games', '[]'::jsonb)) with ordinality as x(game, ord)
                   where ((x.game->>'starts_at')::timestamptz at time zone v_tz)::date between v_day and v_sun
                     and x.game->>'status' not in ('bye', 'cancelled', 'postponed')) g),
        -- Played, and no score in: the organiser's to enter (the same rule
        -- as the Fixtures tab's "Result needed": ninety minutes after kick-off).
        'results', (
          select jsonb_build_object(
                   'count', count(*),
                   'games', coalesce(jsonb_agg(to_jsonb(r) - 'rn' order by r.starts_at desc) filter (where r.rn <= 3), '[]'::jsonb))
            from (select f.id, f.competition_id, c.name as competition, f.division, f.round, f.starts_at, f.status,
                         coalesce(he.display_name, f.home_source, 'To be decided') as home,
                         coalesce(ae.display_name, f.away_source, 'To be decided') as away,
                         f.home_score, f.away_score, f.score_disputed as disputed,
                         f.venue_label as venue, f.field_label as field, true as has_referee,
                         row_number() over (order by f.starts_at desc, f.id) as rn
                    from public.fixtures f
                    join public.competitions c on c.id = f.competition_id
                    left join public.competition_entries he on he.id = f.home_entry_id
                    left join public.competition_entries ae on ae.id = f.away_entry_id
                   where c.organiser_id = v_academy and c.status <> 'ended'
                     and f.status in ('scheduled', 'in_progress')
                     and f.starts_at < now() - interval '90 minutes'
                     and f.starts_at > now() - interval '120 days') r),
        'divisions', coalesce((
          select jsonb_agg(jsonb_build_object('competition_id', c.id, 'competition', c.name, 'division', d.division, 'teams', d.teams)
                           order by c.created_at desc, d.division)
            from public.competitions c
            join lateral (
              select coalesce(e.division, 'No division yet') as division, count(*)::integer as teams
                from public.competition_entries e
               where e.competition_id = c.id and e.withdrawn_at is null
               group by 1) d on true
           where c.organiser_id = v_academy and c.status <> 'ended'), '[]'::jsonb));
    end if;

  -- ----------------------------------------------------------------- parent
  else
    select coalesce(jsonb_agg(to_jsonb(e)), '[]'::jsonb) into v_up
      from public.my_upcoming_events(v_academy, 30) e
     where e.cancelled_at is null and e.type in ('match', 'training', 'tournament');

    with kids as (
      select pl.id, pl.team_id,
             coalesce(nullif(btrim(pl.preferred_name), ''), split_part(pl.full_name, ' ', 1)) as short
        from public.players pl
       where pl.academy_id = v_academy
         and (pl.profile_id = v_me
              or exists (select 1 from public.player_guardians pg where pg.player_id = pl.id and pg.profile_id = v_me))
    ),
    nexts as (
      select k.id as player_id, k.short, n.*
        from kids k
        left join lateral (
          select e.id, e.type, e.title, e.starts_at, e.venue, e.team_name
            from jsonb_to_recordset(v_up) as e(id uuid, type text, title text, starts_at timestamptz, venue text, team_id uuid, team_name text)
           where e.team_id is null or e.team_id = k.team_id
           order by e.starts_at, e.id limit 1) n on true
    )
    select coalesce((
             select jsonb_agg(c.card order by c.starts_at, c.id)
               from (select x.id, x.starts_at,
                            jsonb_build_object(
                              'event', jsonb_build_object('id', x.id, 'type', x.type, 'title', x.title,
                                                          'starts_at', x.starts_at, 'venue', x.venue, 'team_name', x.team_name),
                              'kids', jsonb_agg(jsonb_build_object('player_id', x.player_id, 'name', x.short,
                                                                   'status', r.status, 'by_name', r.by_name)
                                                order by x.short)) as card
                       from nexts x
                       left join lateral (
                         select a.status, a.by_name from public.my_rsvps_for_event(x.id) a
                          where a.player_id = x.player_id limit 1) r on true
                      where x.id is not null
                      group by x.id, x.type, x.title, x.starts_at, x.venue, x.team_name) c), '[]'::jsonb),
           coalesce((select jsonb_agg(x.short order by x.short) from nexts x where x.id is null), '[]'::jsonb),
           (select count(*)::integer from kids k
             where exists (select 1 from public.outstanding_consents(k.id) c where c.required))
      into v_rows, v_teams, v_count;

    -- "To do" only when something is owed or needs signing. The fee line is
    -- home_jobs' own (needs_you: a payment clearing through the bank is not
    -- owed, 0226), so the two Homes can never disagree about what is owed.
    select coalesce(jsonb_agg(jsonb_build_object('kind', 'fees', 'count', (j->>'count')::integer,
                                                 'detail', j->>'detail', 'href', '/payments')), '[]'::jsonb)
      into v_todo
      from jsonb_array_elements(coalesce(v_jobs->'jobs', '[]'::jsonb)) j
     where j->>'id' = 'pay' and coalesce((j->>'count')::integer, 0) > 0;
    if coalesce(v_count, 0) > 0 then
      v_todo := v_todo || jsonb_build_object('kind', 'consents', 'count', v_count, 'detail', null, 'href', '/settings/family');
    end if;

    v_block := jsonb_build_object('cards', v_rows, 'idle', v_teams, 'todo', v_todo);
  end if;

  return jsonb_build_object(
    'academy', (select jsonb_build_object('id', a.id, 'name', a.name, 'type', a.type, 'logo_url', a.logo_url, 'timezone', v_tz)
                  from public.academies a where a.id = v_academy),
    'me', (select jsonb_build_object('name', p.full_name)
             from public.profiles p where p.id = v_me),
    'role', v_jobs->'role',
    'persona', v_persona,
    'hats', coalesce(v_jobs->'hats', '[]'::jsonb),
    'switch', coalesce(v_jobs->'switch', '[]'::jsonb),
    'kind', v_kind,
    'called_off', v_off,
    v_kind, v_block);
end;
$fn$;

revoke execute on function public.simple_home(uuid, text) from public, anon;
grant execute on function public.simple_home(uuid, text) to authenticated;
