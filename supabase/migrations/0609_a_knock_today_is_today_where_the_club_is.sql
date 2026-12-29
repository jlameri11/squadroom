-- 0609. A knock today is today where the club is.
--
-- `record_concussion` (0168) refused a date after `current_date`, which is the
-- database's day (UTC). In Sydney that is yesterday until 11 am in summer, so
-- a coach or parent on a Saturday morning could not record a concussion that
-- happened that morning: "when did it happen?". Found by the full suite run
-- at 1 am on 30 Dec 2026 (hiro 29 and 35 both stopped on it).
--
-- The day is now the club's own (`academies.timezone`). Nothing else in the
-- function changes; it is re-created whole because it is defined only in 0168.
-- No table, no policy, no data.

create or replace function public.record_concussion(p_player uuid, p_occurred_on date, p_note text default null)
returns uuid
language plpgsql security definer set search_path = public as $fn$
declare
  v_academy uuid;
  v_id uuid;
  v_today date;
begin
  select academy_id into v_academy from public.players where id = p_player;
  if v_academy is null or not (coalesce(app_private.is_guardian_of(p_player), false) or coalesce(app_private.is_academy_coach(v_academy), false)) then
    raise exception 'only the family or the club records a concussion' using errcode = '42501';
  end if;
  select (now() at time zone coalesce(nullif(a.timezone, ''), 'Australia/Sydney'))::date into v_today
    from public.academies a where a.id = v_academy;
  if p_occurred_on is null or p_occurred_on > coalesce(v_today, current_date) then
    raise exception 'when did it happen?' using errcode = '22023';
  end if;
  insert into public.player_concussions (academy_id, player_id, occurred_on, note, recorded_by)
  values (v_academy, p_player, p_occurred_on, nullif(btrim(coalesce(p_note, '')), ''), auth.uid())
  returning id into v_id;
  return v_id;
end;
$fn$;
