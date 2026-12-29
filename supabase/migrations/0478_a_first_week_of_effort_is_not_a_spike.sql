-- 0478 — a first week of effort is not a spike (hiro item 33).
--
-- 0477 compared the last 7 days with the weekly average of the last 28,
-- which INCLUDES those 7 days: a player whose very first answer was this
-- week read as "4.0 times the usual week — a spike". Seen on the squad's
-- screen the first time the suite's screenshots were looked at. A flag now
-- needs something in the three weeks before to compare with; without it the
-- player is 'starting'. The same function otherwise.

create or replace function app_private.load_summary(p_player uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_tz      text;
  v_acute   integer;
  v_chronic numeric;
  v_last    timestamptz;
  v_prior   integer;
  v_ratio   numeric;
  v_flag    text;
begin
  select coalesce(a.timezone, 'Australia/Sydney') into v_tz
    from public.players pl join public.academies a on a.id = pl.academy_id where pl.id = p_player;
  select coalesce(sum(l.load) filter (where l.session_at > now() - interval '7 days'), 0),
         coalesce(sum(l.load) filter (where l.session_at > now() - interval '28 days'), 0) / 4.0,
         max(l.session_at),
         coalesce(sum(l.load) filter (where l.session_at <= now() - interval '7 days'), 0)
    into v_acute, v_chronic, v_last, v_prior
    from public.training_loads l where l.player_id = p_player and l.session_at > now() - interval '28 days';
  v_ratio := case when v_chronic > 0 then round(v_acute / v_chronic, 2) end;
  v_flag := case when v_last is null or v_last < now() - interval '14 days' then 'nothing_logged'
                 when v_ratio is null then 'steady'
                 -- Nothing before this week to compare with: a first week is not a spike.
                 when v_prior = 0 then 'starting'
                 when v_ratio >= 1.5 then 'spike'
                 when v_ratio <= 0.5 then 'drop'
                 else 'steady' end;
  return jsonb_build_object(
    'acute', v_acute, 'chronic', round(v_chronic), 'ratio', v_ratio, 'flag', v_flag,
    'weeks', (
      select jsonb_agg(jsonb_build_object('week_of', w.d, 'load', coalesce(x.load, 0), 'sessions', coalesce(x.n, 0)) order by w.d)
        from (select (date_trunc('week', now() at time zone v_tz)::date - (7 * g))::date as d from generate_series(0, 5) g) w
        left join lateral (
          select sum(l.load) as load, count(*) as n from public.training_loads l
           where l.player_id = p_player and (l.session_at at time zone v_tz)::date >= w.d and (l.session_at at time zone v_tz)::date < w.d + 7) x on true));
end;
$fn$;
revoke execute on function app_private.load_summary(uuid) from public, anon, authenticated;
