-- 0608: Coach Pro says when a failed card stops it (Joey, 30 Dec 2026:
-- "Coach Pro: 7-day grace on a failed card, cancel a deleted team's
-- subscription.").
--
-- The grace itself is 0521's: `team_coach_pro.past_due_since` is the day
-- the card first failed, `coach_pro_record` keeps it while the card stays
-- failed and clears it when Stripe says paid, and THE GATE
-- (`app_private.coach_pro_on`, which `pro_feature_on` asks) reads that
-- stored day by itself — seven days on, the team is off with no webhook, no
-- cron and no screen having to arrive.
--
-- What was missing is the telling: for seven days a team whose card had
-- failed looked exactly like a team that was paying. This file gives the
-- people who manage a team's Coach Pro the two dates to say it with.
--
--   app_private.coach_pro_grace()          the seven days, written once
--   app_private.coach_pro_stops_at(team)   the stored day + the grace, or null
--   app_private.coach_pro_on(team)         0521's gate, re-created to read the same one interval
--   public.coach_pro_state(academy)        0450's reader; each STAFF row gains
--                                          source, failed_at and stops_at
--
-- `coach_pro_state.teams` comes from `public.coach_pro`, which lists only
-- the teams the caller may manage Coach Pro for (an owner or admin every
-- team, a coach or manager their own): a parent's `teams` is empty, so a
-- parent never learns that a card failed. `on` (a yes or no per team) is
-- unchanged.

create or replace function app_private.coach_pro_grace()
returns interval
language sql immutable set search_path = public as $fn$
  select interval '7 days';
$fn$;
revoke execute on function app_private.coach_pro_grace() from public, anon;
grant execute on function app_private.coach_pro_grace() to authenticated, service_role;

-- When this team's Coach Pro stops unless it is paid: null for a team whose
-- card has not failed. In the past once the grace is over.
create or replace function app_private.coach_pro_stops_at(p_team uuid)
returns timestamptz
language sql stable security definer set search_path = public as $fn$
  select c.past_due_since + app_private.coach_pro_grace()
    from public.team_coach_pro c
   where c.team_id = p_team and c.status = 'past_due' and c.past_due_since is not null;
$fn$;
revoke execute on function app_private.coach_pro_stops_at(uuid) from public, anon;
grant execute on function app_private.coach_pro_stops_at(uuid) to authenticated, service_role;

-- THE GATE (0450, 0521), unchanged in what it answers: comped and not run
-- out; paid, with three days past the period's end for a late webhook; or a
-- card that failed less than the grace ago. It reads the stored day and the
-- clock, nothing else.
create or replace function app_private.coach_pro_on(p_team uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select exists (
    select 1 from public.team_coach_pro c
     where c.team_id = p_team
       and ((c.status = 'comped' and (c.current_period_end is null or c.current_period_end > now()))
         or (c.status = 'active' and (c.current_period_end is null or c.current_period_end + interval '3 days' > now()))
         or (c.status = 'past_due' and c.past_due_since is not null and c.past_due_since + app_private.coach_pro_grace() > now())));
$fn$;
revoke execute on function app_private.coach_pro_on(uuid) from public, anon;
grant execute on function app_private.coach_pro_on(uuid) to authenticated;

-- What a screen asks once per club (0450), with the three things the notice
-- needs on each row the caller may manage.
create or replace function public.coach_pro_state(p_academy uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_price jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_academy_member(p_academy), false) then
    return jsonb_build_object('price', null, 'on', '[]'::jsonb, 'teams', '[]'::jsonb);
  end if;
  select case when max(s.value #>> '{}') filter (where s.key = 'coach_pro_price_cents') is null then null
              else jsonb_build_object(
                'cents', (max(s.value #>> '{}') filter (where s.key = 'coach_pro_price_cents'))::int,
                'currency', coalesce(max(s.value #>> '{}') filter (where s.key = 'coach_pro_currency'), 'aud'),
                'interval', coalesce(max(s.value #>> '{}') filter (where s.key = 'coach_pro_interval'), 'month'),
                'placeholder', coalesce(max(s.value #>> '{}') filter (where s.key = 'coach_pro_price_placeholder'), 'false') = 'true')
         end
    into v_price
    from public.platform_settings s where s.key like 'coach_pro_%';
  return jsonb_build_object(
    'price', v_price,
    'on', coalesce((select jsonb_agg(t.id order by t.id) from public.teams t
                     where t.academy_id = p_academy and app_private.coach_pro_on(t.id)), '[]'::jsonb),
    'teams', coalesce((
      select jsonb_agg(to_jsonb(r) || jsonb_build_object(
               'source', c.source,
               'failed_at', case when c.status = 'past_due' then c.past_due_since end,
               'stops_at', app_private.coach_pro_stops_at(r.team_id)) order by r.team_name)
        from public.coach_pro(p_academy) r
        left join public.team_coach_pro c on c.team_id = r.team_id), '[]'::jsonb));
end;
$fn$;
revoke execute on function public.coach_pro_state(uuid) from public, anon;
grant execute on function public.coach_pro_state(uuid) to authenticated;
