-- 0300 — the league's games say whether this person may enter a team (the
-- usability pass, 29 Nov 2026).
--
-- league_games (0298) answers anyone who runs part of a league: its owners
-- and admins, and the holders of a league role. "+ Enter a team" on the Team
-- tab is for the ones who may actually do it — entering a team is the
-- competition's (bulk_invite_clubs → is_competition_organiser: staff or a
-- competition manager), not a referee coordinator's or a discipline
-- officer's — and a button that ends in a refusal is one that should not be
-- drawn. So the answer carries `can_enter`, worked out by the same rule.
-- Nothing else changes; the function is re-made whole from 0298.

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
    'can_enter', coalesce(app_private.is_academy_staff(p_academy), false)
                 or 'competition_manager' = any (app_private.league_roles_of(p_academy)),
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
