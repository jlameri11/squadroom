-- 0382: the squad-wide view (hiro item 15; switch `squad_view`).
--
-- hiro: "Squad-wide view: all teams' fixtures, rosters, attendance and
-- suspensions together."
--
-- What was there, each on a screen of its own: Game day (`saturday_view`,
-- 0251/0283 — today's games by ground), Club health (`club_health`, 0247),
-- attendance per team (`attendance_summary`, 0099), suspensions (0153) and
-- head knocks (`player_concussions`, 0168).
--
-- What this adds: ONE read, `squad_view(club)`, a row a squad —
--
--   · the next fixture (when, who, where);
--   · the roster: how many, of how many places, and the gaps — nobody
--     coaching, no team manager, fewer players than a side needs (the same
--     rule Game day uses: 4 a side to U7, 7 to U9, 9 to U11, 11 above);
--   · attendance this month: of the marks made at this month's past
--     sessions, how many were present or late; null where nobody has marked
--     a register (never a made-up rate);
--   · who cannot play right now: suspensions still being served, and head
--     knocks not yet cleared.
--
-- Who: the club's owners and admins, the President and the Secretary, and
-- the people who run teams (coordinators). Names of suspended or stood-down
-- children go only to owners and admins — a child's discipline and medical
-- flags are theirs to see; everyone else who may open the view gets the
-- COUNT and no name. A coach, a parent, the Treasurer and another club get
-- nothing.

create or replace function public.squad_view(p_academy uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_tz     text;
  v_names  boolean;
  v_month  timestamptz;
begin
  if auth.uid() is null or not app_private.feature_on(p_academy, 'squad_view') then
    return null;
  end if;
  if not (coalesce(app_private.is_academy_staff(p_academy), false)
          or coalesce(app_private.may_run_club(p_academy, 'club'), false)
          or coalesce(app_private.may_run_club(p_academy, 'teams'), false)) then
    return null;
  end if;
  v_names := coalesce(app_private.is_academy_staff(p_academy), false);
  select coalesce(a.timezone, 'Australia/Sydney') into v_tz from public.academies a where a.id = p_academy;
  v_month := date_trunc('month', now() at time zone v_tz) at time zone v_tz;

  return jsonb_build_object(
    'names', v_names,
    'month', to_char(now() at time zone v_tz, 'FMMonth'),
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'name', t.name, 'age_group', t.age_group, 'season', t.season,
               'next', (select jsonb_build_object('event_id', e.id, 'starts_at', e.starts_at, 'type', e.type, 'opponent', e.opponent, 'was_home', e.was_home,
                                                  'venue', coalesce((select v.name from public.venues v where v.id = e.venue_id), e.venue))
                          from public.events e
                         where e.team_id = t.id and e.type in ('match', 'tournament') and e.private_to is null
                           and e.cancelled_at is null and e.starts_at >= now()
                         order by e.starts_at limit 1),
               'roster', r.n, 'capacity', t.capacity, 'min_players', m.min_players,
               'coaches', c.n, 'managers', mg.n,
               'gaps', to_jsonb(array_remove(array[
                 case when c.n = 0 then 'no_coach' end,
                 case when mg.n = 0 then 'no_manager' end,
                 case when m.min_players is not null and r.n < m.min_players then 'under_strength' end], null)),
               'attendance', (
                 select jsonb_build_object(
                          'sessions', count(distinct e.id),
                          'marked', count(a.id),
                          'there', count(a.id) filter (where a.status in ('present', 'late')),
                          'rate', case when count(a.id) = 0 then null
                                       else round(100.0 * count(a.id) filter (where a.status in ('present', 'late')) / count(a.id)) end)
                   from public.events e
                   left join public.event_attendance a on a.event_id = e.id
                  where e.team_id = t.id and e.cancelled_at is null and e.private_to is null
                    and e.starts_at >= v_month and e.starts_at < now()),
               'suspended', s.n,
               'suspended_names', case when v_names then s.names end,
               'stood_down', k.n,
               'stood_down_names', case when v_names then k.names end)
               order by app_private.age_number(t.age_group) nulls last, t.name)
        from public.teams t
        cross join lateral (select count(*)::integer as n from public.players pl where pl.team_id = t.id) r
        cross join lateral (select count(*)::integer as n from public.team_members tm where tm.team_id = t.id and tm.role = 'coach') c
        cross join lateral (select count(*)::integer as n from public.club_roles cr where cr.team_id = t.id and cr.role = 'team_manager') mg
        cross join lateral (select case when app_private.age_number(t.age_group) is null then null
                                        when app_private.age_number(t.age_group) <= 7 then 4
                                        when app_private.age_number(t.age_group) <= 9 then 7
                                        when app_private.age_number(t.age_group) <= 11 then 9
                                        else 11 end as min_players) m
        cross join lateral (
          select count(distinct su.player_id)::integer as n,
                 jsonb_agg(distinct jsonb_build_object('name', pl.full_name, 'games_left', su.games - su.served, 'reason', su.reason)) as names
            from public.suspensions su
            join public.players pl on pl.id = su.player_id
           where pl.team_id = t.id and su.academy_id = p_academy and su.status = 'active' and su.served < su.games) s
        cross join lateral (
          select count(distinct pc.player_id)::integer as n,
                 jsonb_agg(distinct jsonb_build_object('name', pl.full_name, 'since', pc.occurred_on)) as names
            from public.player_concussions pc
            join public.players pl on pl.id = pc.player_id
           where pl.team_id = t.id and pc.academy_id = p_academy and pc.status::text <> 'cleared') k
       where t.academy_id = p_academy and t.status = 'active'), '[]'::jsonb)
  );
end;
$fn$;
revoke execute on function public.squad_view(uuid) from public, anon;
grant execute on function public.squad_view(uuid) to authenticated;
