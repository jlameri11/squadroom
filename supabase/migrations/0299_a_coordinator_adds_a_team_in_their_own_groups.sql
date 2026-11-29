-- 0299 — a coordinator adds a team in their own age groups (the usability
-- pass, 29 Nov 2026).
--
-- "+ Add team" is now on the Team tab for the people who run squads: owners,
-- admins and coordinators. Until now only the first two (and the President
-- and Secretary, 'club') could insert a `teams` row; a coordinator, who
-- already changes every team in their stream or age group (teams_update,
-- runs_team, 0236), could not start one — the button would have been a
-- refusal.
--
-- The widening is exactly the coordinator's existing scope and no more: a
-- team whose age group is one they coordinate, or whose stream is one they
-- coordinate. A U9–U12 coordinator cannot make a U14 team, a team manager
-- (scoped to one existing team) cannot make any, and a Treasurer, Registrar,
-- coach or parent is where they were. The two-step rule holds through
-- club_roles_of, as it does for runs_team.

create or replace function app_private.may_add_team(p_academy uuid, p_stream uuid, p_age_group text)
returns boolean
language plpgsql stable security definer set search_path = public as $fn$
begin
  if auth.uid() is null or p_academy is null then
    return false;
  end if;
  if coalesce(app_private.may_run_club(p_academy, 'club'), false) then
    return true;
  end if;
  if coalesce(array_length(app_private.club_roles_of(p_academy), 1), 0) = 0 then
    return false;
  end if;
  return exists (
    select 1 from public.club_roles r
     where r.academy_id = p_academy and r.profile_id = auth.uid()
       and r.role = 'coordinator'
       and (
         (r.scope_kind = 'age_group' and p_age_group is not null and r.age_group = p_age_group)
         or (r.scope_kind = 'stream' and p_stream is not null and r.stream_id = p_stream)));
end;
$fn$;
-- It sits inside a policy, which runs as the signed-in role.
revoke execute on function app_private.may_add_team(uuid, uuid, text) from public, anon;
grant execute on function app_private.may_add_team(uuid, uuid, text) to authenticated;

drop policy if exists teams_insert on public.teams;
create policy teams_insert on public.teams for insert to authenticated
  with check ((select app_private.may_add_team(academy_id, stream_id, age_group)));
