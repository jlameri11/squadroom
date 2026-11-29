-- 0298 — a league sees its own games (the usability pass, 29 Nov 2026).
--
-- Signed in as the league's organiser, Fixtures said "Nothing coming up for
-- your teams" and Home's "Coming up" said "Nothing in the next three weeks"
-- while the strip above it on the same screen counted nine games this
-- weekend. Both lists read the organisation's own `events`, and a league has
-- none: its games are `fixtures`, under the competitions it organises
-- (`competitions.organiser_id`), mirrored into the ENTERED clubs' calendars,
-- never its own.
--
-- One function for the league's Fixtures tab, Home's "Coming up" and the
-- league's Admin hub (so the three share one cached answer): every game of
-- every division of the competitions this organisation runs, from the start
-- of today in the organisation's timezone for p_days days, with the
-- competitions themselves and their divisions (what "Enter a team" needs)
-- and the current competition, picked the way Home's strip picks it.
--
-- SECURITY DEFINER, and it says who is asking: the organisation's owners and
-- admins (through is_academy_staff, so the two-step rule of 0231 holds) and
-- anyone holding one of its league roles (league_roles_of, the same rule).
-- Everybody else — a club entered in the competition, a referee, a family, a
-- stranger — gets null: they read the draw through the screens they already
-- have, and nothing here is a second way in.

create or replace function public.league_games(p_academy uuid, p_days integer default 60)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_tz      text;
  v_type    text;
  v_name    text;
  v_from    timestamptz;
  v_until   timestamptz;
  v_day     date;
  v_sun     date;
  v_current uuid;
  v_weekend integer := 0;
begin
  if auth.uid() is null or p_academy is null then
    return null;
  end if;
  if not coalesce(app_private.is_academy_staff(p_academy), false)
     and coalesce(cardinality(app_private.league_roles_of(p_academy)), 0) = 0 then
    return null;
  end if;

  select a.timezone, a.type::text, a.name into v_tz, v_type, v_name
    from public.academies a where a.id = p_academy;
  v_tz := coalesce(v_tz, 'Australia/Sydney');
  v_day := (now() at time zone v_tz)::date;
  v_sun := v_day + ((7 - extract(dow from v_day)::integer) % 7);
  v_from := v_day::timestamp at time zone v_tz;
  v_until := v_from + make_interval(days => least(greatest(coalesce(p_days, 60), 1), 120));

  -- The current competition, as home_jobs picks it for the strip: the one
  -- with the most games still to play this weekend, else the newest that has
  -- not ended, else the newest.
  select f.competition_id, count(*) into v_current, v_weekend
    from public.fixtures f
    join public.competitions c on c.id = f.competition_id
   where c.organiser_id = p_academy and f.status in ('scheduled', 'in_progress')
     and (f.starts_at at time zone v_tz)::date between v_day and v_sun
   group by f.competition_id order by count(*) desc limit 1;
  if v_current is null then
    select c.id into v_current from public.competitions c
     where c.organiser_id = p_academy
     order by (c.status = 'ended'), c.created_at desc limit 1;
  end if;

  return jsonb_build_object(
    'academy', jsonb_build_object('id', p_academy, 'name', v_name, 'type', v_type, 'timezone', v_tz),
    'current', v_current,
    'weekend', coalesce(v_weekend, 0),
    'days', least(greatest(coalesce(p_days, 60), 1), 120),
    'competitions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id, 'name', c.name, 'season', c.season,
               'divisions', coalesce((
                 select jsonb_agg(d.division order by d.division)
                   from (select e.division from public.competition_entries e
                          where e.competition_id = c.id and e.division is not null
                         union
                         select cd.division from public.competition_divisions cd
                          where cd.competition_id = c.id) d), '[]'::jsonb))
             order by c.created_at desc)
        from public.competitions c
       where c.organiser_id = p_academy and c.status <> 'ended'), '[]'::jsonb),
    'games', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', f.id,
               'competition_id', f.competition_id,
               'competition', c.name,
               'division', f.division,
               'round', f.round,
               'starts_at', f.starts_at,
               'status', f.status,
               'home', coalesce(he.display_name, f.home_source, 'To be decided'),
               'away', coalesce(ae.display_name, f.away_source, 'To be decided'),
               'home_score', f.home_score,
               'away_score', f.away_score,
               'disputed', f.score_disputed,
               'venue', coalesce(v.name, f.venue_label),
               'field', coalesce(p.name, f.field_label),
               'has_referee', exists (select 1 from public.referee_appointments ra
                                       where ra.fixture_id = f.id and ra.role = 'referee' and ra.status = 'accepted'))
             order by f.starts_at, f.division, coalesce(p.name, f.field_label), f.id)
        from public.fixtures f
        join public.competitions c on c.id = f.competition_id
        left join public.competition_entries he on he.id = f.home_entry_id
        left join public.competition_entries ae on ae.id = f.away_entry_id
        left join public.venues v on v.id = f.venue_id
        left join public.pitches p on p.id = f.pitch_id
       where c.organiser_id = p_academy and c.status <> 'ended'
         and f.starts_at >= v_from and f.starts_at < v_until), '[]'::jsonb));
end;
$fn$;

revoke execute on function public.league_games(uuid, integer) from public, anon;
grant execute on function public.league_games(uuid, integer) to authenticated;
