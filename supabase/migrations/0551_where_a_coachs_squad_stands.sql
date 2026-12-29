-- The coach's desktop Home says where their squad stands (the coach dashboard
-- design of 23 Dec 2026: "League position · 2nd · 1 point off top").
--
-- `desk_club` computes exactly this for the people who run the club, and it
-- answers nobody else; a coach had no reader for it. ONE small function:
-- `coach_team_places(team)` — for the squad's coach or manager only
-- (`is_team_coach`, which is true for a coordinator over it too), SECURITY
-- INVOKER like `desk_club`, so the entries, competitions and the ladder are
-- read under the coach's own policies and a row they may not see is simply
-- not there. The ladder is `competition_ladder`, the one every competition
-- screen draws, ranked the way `desk_club` ranks it (points, goal
-- difference, goals for; head to head is never applied). A division that
-- keeps no table has a null place: the screen shows a dash.
create or replace function public.coach_team_places(p_team uuid)
returns jsonb
language plpgsql stable security invoker set search_path = public as $fn$
begin
  if auth.uid() is null or p_team is null or not coalesce(app_private.is_team_coach(p_team), false) then
    return null;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'competition_id', co.id, 'competition', co.name, 'division', ce.division,
             'place', l.place, 'of', l.in_group, 'gap', l.gap, 'played', l.played)
           order by co.starts_on desc nulls last, co.name)
      from public.competition_entries ce
      join public.competitions co on co.id = ce.competition_id
      left join lateral (
        select x.place, x.gap, x.played, x.in_group
          from (select r.entry_id,
                       row_number() over (partition by r.group_label order by r.points desc, r.goal_difference desc, r.goals_for desc, r.team_name)::integer as place,
                       (max(r.points) over (partition by r.group_label) - r.points)::integer as gap,
                       (max(r.played) over (partition by r.group_label))::integer as played,
                       (count(*) over (partition by r.group_label))::integer as in_group
                  from public.competition_ladder(co.id, ce.division) r) x
         where x.entry_id = ce.id
      ) l on true
     where ce.team_id = p_team and ce.withdrawn_at is null
       and co.status <> 'ended' and co.type <> 'gala_day'), '[]'::jsonb);
end;
$fn$;
revoke execute on function public.coach_team_places(uuid) from public, anon;
grant execute on function public.coach_team_places(uuid) to authenticated;
