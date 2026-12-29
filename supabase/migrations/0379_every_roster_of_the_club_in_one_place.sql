-- Hiro item 14: club-wide volunteer and duty rosters in one place. The
-- existing switch `rosters` (helpers 0225 and duties 0252 ride with it).
--
-- What was there: a family puts its hand up and takes a duty on the game's own
-- page; a coach sets a squad's duties on the squad's page; and Rosters showed
-- the Volunteer coordinator the next fortnight's GAPS. What "in one place"
-- still lacked, and this adds as one read:
--
--   · every job and every duty of every squad, by day, for as far ahead as
--     asked (eight weeks unless told) — who is on what, not only what is short;
--   · who has done what this year: each adult's jobs and each family's duties,
--     done and coming, so the load can be seen to be shared;
--   · and how many families on an active squad have had neither.
--
-- Nothing is stored and nothing existing changes: `volunteer_gaps`,
-- `event_helpers`, `event_duties` and their writers are untouched. Names are
-- the club's own adults and players, to the people who run the club and its
-- volunteers (the same people `volunteer_gaps` answers) and nobody else.

create or replace function public.club_rosters(p_academy uuid, p_from date default null, p_to date default null)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_tz    text;
  v_today date;
  v_from  date;
  v_to    date;
  v_year  date;
begin
  if auth.uid() is null or not app_private.feature_on(p_academy, 'rosters') then
    return null;
  end if;
  if not (coalesce(app_private.is_academy_staff(p_academy), false)
          or coalesce(app_private.may_run_club(p_academy, 'volunteers'), false)) then
    return null;
  end if;
  select coalesce(timezone, 'Australia/Sydney') into v_tz from public.academies where id = p_academy;
  v_today := (now() at time zone v_tz)::date;
  v_from  := coalesce(p_from, v_today);
  v_to    := coalesce(p_to, v_from + 56);
  if v_to < v_from or v_to - v_from > 370 then
    raise exception 'Choose up to a year of days.' using errcode = '22023';
  end if;
  v_year := date_trunc('year', v_today)::date;

  return jsonb_build_object(
    'from', v_from, 'to', v_to, 'today', v_today, 'since', v_year,
    'teams', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) order by t.name)
                         from public.teams t where t.academy_id = p_academy and t.status = 'active'), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(x.row order by x.starts_at)
        from (
          select e.starts_at, jsonb_build_object(
                   'event_id', e.id, 'title', e.title, 'type', e.type, 'ground_day', coalesce(e.ground_day, false),
                   'date', (e.starts_at at time zone v_tz)::date, 'starts_at', e.starts_at,
                   'team_id', e.team_id, 'team', t.name, 'opponent', e.opponent, 'venue', e.venue,
                   'jobs', coalesce((
                     select jsonb_agg(jsonb_build_object(
                              'id', j.id, 'title', j.title, 'spots', j.spots, 'start', j.start_time, 'end', j.end_time,
                              'helpers', coalesce((select jsonb_agg(pr.full_name order by h.created_at)
                                                     from public.event_job_helpers h
                                                     join public.profiles pr on pr.id = h.profile_id
                                                    where h.job_id = j.id), '[]'::jsonb)) order by j.position, j.title)
                       from public.event_jobs j where j.event_id = e.id), '[]'::jsonb),
                   'duties', coalesce((
                     select jsonb_agg(jsonb_build_object(
                              'id', d.id, 'title', d.title, 'player', pl.full_name,
                              'family', (select string_agg(pr.full_name, ' & ' order by pg.is_primary desc, pr.full_name)
                                           from public.player_guardians pg join public.profiles pr on pr.id = pg.profile_id
                                          where pg.player_id = d.player_id),
                              'swap_asked', d.requested_swap_at is not null) order by d.title)
                       from public.event_duties d join public.players pl on pl.id = d.player_id
                      where d.event_id = e.id), '[]'::jsonb)) as row
            from public.events e
            left join public.teams t on t.id = e.team_id
           where e.academy_id = p_academy and e.cancelled_at is null and e.private_to is null
             and (e.starts_at at time zone v_tz)::date between v_from and v_to
             and (exists (select 1 from public.event_jobs j where j.event_id = e.id)
                  or exists (select 1 from public.event_duties d where d.event_id = e.id))
        ) x), '[]'::jsonb),
    -- Who has done what since the first of January: an adult's jobs, a family's duties.
    'helpers', coalesce((
      select jsonb_agg(jsonb_build_object('name', y.full_name, 'done', y.done, 'coming', y.coming) order by (y.done + y.coming) desc, y.full_name)
        from (
          select pr.full_name,
                 count(*) filter (where e.starts_at < now()) as done,
                 count(*) filter (where e.starts_at >= now()) as coming
            from public.event_job_helpers h
            join public.event_jobs j on j.id = h.job_id
            join public.events e on e.id = j.event_id and e.cancelled_at is null
            join public.profiles pr on pr.id = h.profile_id
           where j.academy_id = p_academy and (e.starts_at at time zone v_tz)::date >= v_year
           group by pr.id, pr.full_name
        ) y), '[]'::jsonb),
    'duty_families', coalesce((
      select jsonb_agg(jsonb_build_object('player', y.full_name, 'team', y.team, 'done', y.done, 'coming', y.coming)
                       order by (y.done + y.coming) desc, y.full_name)
        from (
          select pl.full_name, t.name as team,
                 count(*) filter (where e.starts_at < now()) as done,
                 count(*) filter (where e.starts_at >= now()) as coming
            from public.event_duties d
            join public.events e on e.id = d.event_id and e.cancelled_at is null
            join public.players pl on pl.id = d.player_id
            left join public.teams t on t.id = pl.team_id
           where d.academy_id = p_academy and (e.starts_at at time zone v_tz)::date >= v_year
           group by pl.id, pl.full_name, t.name
        ) y), '[]'::jsonb),
    -- Families on an active squad who have had neither a job nor a duty this year: a number.
    'families_yet_to_help', (
      select count(*) from (
        select pl.id
          from public.players pl
          join public.teams t on t.id = pl.team_id and t.status = 'active'
         where pl.academy_id = p_academy
           and exists (select 1 from public.player_guardians pg where pg.player_id = pl.id)
           and not exists (
             select 1 from public.event_duties d join public.events e on e.id = d.event_id
              where d.player_id = pl.id and (e.starts_at at time zone v_tz)::date >= v_year)
           and not exists (
             select 1 from public.event_job_helpers h
               join public.event_jobs j on j.id = h.job_id
               join public.events e on e.id = j.event_id
               join public.player_guardians pg on pg.profile_id = h.profile_id and pg.player_id = pl.id
              where (e.starts_at at time zone v_tz)::date >= v_year)
      ) z));
end;
$fn$;
revoke all on function public.club_rosters(uuid, date, date) from public, anon;
grant execute on function public.club_rosters(uuid, date, date) to authenticated;
