-- The lean app is the app (Joey, 1 Dec 2026): "Lean app ON for everyone now.
-- Do the migration, make it the default."
--
-- Until today two lists said what an organisation has: 0242's switches
-- (a feature is on unless turned OFF) and 0307's extras (a feature is on
-- once ADDED). The screens of the lean app read the second; the database's
-- own gates (`app_private.feature_on`) still read the first, so a feature
-- the lean app hid was hidden on screen only. From here there is one list:
-- a feature outside the core is on when the organisation added it, on the
-- screen and in the database alike.
--
-- The old names keep working and say the same thing, for a phone still
-- running the screens of last week: `features_off` answers with everything
-- not added, and `set_feature` adds or removes.

-- The lean list is shorter than 0242's: some old switches ride with a lean
-- feature (lib/features.ts, RIDES_WITH — keep the two in step).
create or replace function app_private.lean_feature(p_feature text)
returns text
language sql immutable set search_path = public as $fn$
  select case p_feature
    when 'helpers' then 'rosters'
    when 'duty_roster' then 'rosters'
    when 'bans' then 'discipline'
    when 'blue_cards' then 'discipline'
    when 'training_slots' then 'venues'
    when 'referee_self_appoint' then 'referees'
    when 'trial_ratings' then 'programs'
    when 'digest' then 'scheduled_messages'
    else p_feature end;
$fn$;
revoke execute on function app_private.lean_feature(text) from public, anon;
grant execute on function app_private.lean_feature(text) to authenticated;

-- On when added. The registrations spreadsheet belongs to the core.
create or replace function app_private.feature_on(p_academy uuid, p_feature text)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select p_feature = 'registrations_csv' or exists (
    select 1 from public.academy_extras x
     where x.academy_id = p_academy and x.feature = app_private.lean_feature(p_feature));
$fn$;
grant execute on function app_private.feature_on(uuid, text) to authenticated;

-- Everything this organisation has not added, under every name a screen asks by.
create or replace function public.features_off(p_academy uuid)
returns text[]
language sql stable security definer set search_path = public as $fn$
  select case when auth.uid() is not null and app_private.is_academy_member(p_academy)
    then coalesce((
      select array_agg(k order by k)
        from unnest(array[
          'player_of_match','sponsors','fixture_flowing','development','referee_self_appoint','referee_pay',
          'training_slots','trial_ratings','duty_roster','team_creator','blue_cards','ladder_breakdown',
          'find_a_club','card_fee_passthrough','active_kids','scheduled_messages','digest',
          'helpers','match_photos','kit','match_video','respect_marks','polls','scan',
          'club_health','game_day','accreditations','role_requests','bans',
          'rosters','activity','discipline','past_seasons','head_to_head','programs','venues','imports','referees'
        ]) k
       where not app_private.feature_on(p_academy, k)), '{}')
    else '{}' end;
$fn$;
revoke execute on function public.features_off(uuid) from public, anon;
grant execute on function public.features_off(uuid) to authenticated;

-- The old switch adds or removes the lean feature it rides with.
create or replace function public.set_feature(p_academy uuid, p_feature text, p_enabled boolean)
returns boolean
language plpgsql volatile security definer set search_path = public as $fn$
begin
  if p_feature is null or p_feature !~ '^[a-z][a-z0-9_]{1,40}$' then
    raise exception 'no such feature' using errcode = '22023';
  end if;
  return public.set_extra(p_academy, app_private.lean_feature(p_feature), p_enabled);
end;
$fn$;
revoke execute on function public.set_feature(uuid, text, boolean) from public, anon;
grant execute on function public.set_feature(uuid, text, boolean) to authenticated;
