-- The desk's KPI row (the look brief, Joey 22 Dec 2026; the club design of
-- 23 Dec adds a row under the band: Active players, Answered this week, Fees
-- collected, Training attendance, each against last week or last month; the
-- organiser's adds Results in and Entry fees paid).
--
-- ONE reader, `desk_kpis`, SECURITY INVOKER like `desk_club`: every number is
-- counted under the caller's own policies, and a number the caller may not
-- see is NULL — the screen draws a dash. It answers only the people who run
-- the organisation (the same gate as `desk_club` / `desk_league`). Each
-- figure comes with the SAME figure for the period before, so the screen can
-- show a trend only when both can be measured; nothing here is estimated.
--
--   players     children in an active squad now, and how many of them were
--               added in the last 30 days (a player who left is gone from
--               the table, so "a month ago" itself cannot be counted: the
--               honest trend is "N new this month");
--   answered    this week (Monday to Sunday, the club's time) and last:
--               children answered for / children expected, as the week's
--               board counts them (one answer a child, 0283);
--   fees        paid this calendar month so far, and paid in the same number
--               of days of last month (the webhook's `paid_at`; 0065: a
--               family's payment is the club's in full);
--   attendance  training sessions marked this week so far and last week:
--               present or late / marked (0099). A session nobody marked is
--               not counted as anything.
--   results     (league) games that finished in the last seven days and the
--               seven before: with a result / played;
--   entry_fees  (league) entries with a fee, paid / owed-or-paid, and what
--               is still to come.
create or replace function public.desk_kpis(p_academy uuid)
returns jsonb
language plpgsql stable security invoker set search_path = public as $fn$
declare
  v_me     uuid := auth.uid();
  v_tz     text;
  v_type   text;
  v_day    date;
  v_mon    date;
  v_month  date;
  v_staff  boolean;
  v_coach  boolean;
  v_money  boolean;
  v_people boolean;
  v_players jsonb;
  v_answered jsonb;
  v_fees   jsonb;
  v_att    jsonb;
  v_results jsonb;
  v_entry  jsonb;
  v_a      bigint;
  v_b      bigint;
  v_span   interval;
begin
  if v_me is null or p_academy is null then
    return null;
  end if;
  select coalesce(a.timezone, 'Australia/Sydney'), a.type::text into v_tz, v_type
    from public.academies a where a.id = p_academy;
  if not found then
    return null;
  end if;
  v_staff := coalesce(app_private.is_academy_staff(p_academy), false);

  -- ---------------------------------------------------------------- a league
  if v_type = 'league' then
    if not v_staff and coalesce(cardinality(app_private.league_roles_of(p_academy)), 0) = 0 then
      return null;
    end if;
    select jsonb_build_object(
             'this', jsonb_build_object('in', count(*) filter (where w.wk = 0 and w.done), 'total', count(*) filter (where w.wk = 0)),
             'last', jsonb_build_object('in', count(*) filter (where w.wk = 1 and w.done), 'total', count(*) filter (where w.wk = 1)))
      into v_results
      from (select (f.status in ('final', 'forfeit')) as done,
                   case when f.starts_at >= now() - interval '7 days 90 minutes' then 0 else 1 end as wk
              from public.fixtures f
              join public.competitions co on co.id = f.competition_id
             where co.organiser_id = p_academy and co.status <> 'ended'
               and f.status not in ('bye', 'cancelled', 'postponed')
               and f.starts_at < now() - interval '90 minutes'
               and f.starts_at >= now() - interval '14 days 90 minutes') w;
    begin
      select jsonb_build_object(
               'paid', count(*) filter (where ef.status = 'paid'),
               'total', count(*) filter (where ef.status in ('owed', 'paid')),
               'owed_cents', coalesce(sum(ef.amount_cents) filter (where ef.status = 'owed'), 0))
        into v_entry
        from public.entry_fees ef
        join public.competitions co on co.id = ef.competition_id
       where co.organiser_id = p_academy and co.status <> 'ended';
    exception when insufficient_privilege then
      v_entry := null;
    end;
    return jsonb_build_object('kind', 'league', 'academy_id', p_academy, 'results', v_results, 'entry_fees', v_entry);
  end if;

  -- ------------------------------------------------------------------ a club
  v_coach  := coalesce(app_private.is_academy_coach(p_academy), false);
  v_money  := coalesce(app_private.may_run_club(p_academy, 'money'), false);
  v_people := v_staff
              or coalesce(app_private.may_run_club(p_academy, 'registrations'), false)
              or coalesce(app_private.may_run_club(p_academy, 'teams'), false);
  if not (v_staff or v_money or v_people
          or coalesce(app_private.may_run_club(p_academy, 'club'), false)
          or coalesce(app_private.may_run_club(p_academy, 'welfare'), false)
          or coalesce(app_private.may_run_club(p_academy, 'volunteers'), false)) then
    return null;
  end if;

  v_day   := (now() at time zone v_tz)::date;
  v_mon   := v_day - (extract(isodow from v_day)::integer - 1);
  v_month := date_trunc('month', v_day)::date;

  if v_people then
    select jsonb_build_object('now', count(*), 'new_30d', count(*) filter (where pl.created_at >= now() - interval '30 days'))
      into v_players
      from public.players pl
      join public.teams t on t.id = pl.team_id and t.status = 'active'
     where pl.academy_id = p_academy;
  end if;

  if v_coach then
    -- Children expected and answered, a week: the board's own count (desk_club), over a whole week.
    select jsonb_object_agg(w.label, jsonb_build_object('answered', w.answered, 'expected', w.expected)) into v_answered
      from (
        select k.label,
               coalesce(sum(least(coalesce(rs.answered, 0), sq.expected)), 0) as answered,
               coalesce(sum(sq.expected), 0) as expected
          from (values ('this', v_mon), ('last', v_mon - 7)) k(label, monday)
          left join public.events e
            on e.academy_id = p_academy and e.private_to is null and e.cancelled_at is null and e.team_id is not null
           and e.starts_at >= (k.monday::timestamp at time zone v_tz)
           and e.starts_at < ((k.monday + 7)::timestamp at time zone v_tz)
          left join lateral (
            select count(*)::integer as expected
              from public.players pl
             where pl.academy_id = p_academy and pl.team_id = e.team_id
          ) sq on e.id is not null
          left join lateral (
            select count(distinct r.player_id)::integer as answered
              from public.event_rsvps r
              join public.players pl on pl.id = r.player_id and pl.team_id = e.team_id
             where r.event_id = e.id
          ) rs on e.id is not null
         group by k.label) w;

    -- Training attendance: sessions already held, of the children marked.
    select jsonb_object_agg(w.label, jsonb_build_object('here', w.here, 'marked', w.marked)) into v_att
      from (
        select k.label,
               count(a.id) filter (where a.status in ('present', 'late')) as here,
               count(a.id) as marked
          from (values ('this', v_mon), ('last', v_mon - 7)) k(label, monday)
          left join public.events e
            on e.academy_id = p_academy and e.type = 'training' and e.private_to is null and e.cancelled_at is null
           and e.starts_at >= (k.monday::timestamp at time zone v_tz)
           and e.starts_at < least(((k.monday + 7)::timestamp at time zone v_tz), now())
          left join public.event_attendance a on a.event_id = e.id
         group by k.label) w;
  end if;

  if v_money then
    begin
      -- This month so far, and the same stretch of last month: like against like.
      v_span := now() - (v_month::timestamp at time zone v_tz);
      select coalesce(sum(p.amount_cents), 0) into v_a
        from public.payments p
       where p.academy_id = p_academy and p.status = 'paid'
         and p.paid_at >= (v_month::timestamp at time zone v_tz);
      select coalesce(sum(p.amount_cents), 0) into v_b
        from public.payments p
       where p.academy_id = p_academy and p.status = 'paid'
         and p.paid_at >= ((v_month - interval '1 month')::timestamp at time zone v_tz)
         and p.paid_at < ((v_month - interval '1 month')::timestamp at time zone v_tz) + v_span;
      v_fees := jsonb_build_object('this_cents', v_a, 'last_cents', v_b);
    exception when insufficient_privilege then
      v_fees := null;
    end;
  end if;

  return jsonb_build_object(
    'kind', 'club',
    'academy_id', p_academy,
    'players', v_players,
    'answered', v_answered,
    'fees', v_fees,
    'attendance', v_att);
end;
$fn$;
revoke execute on function public.desk_kpis(uuid) from public, anon;
grant execute on function public.desk_kpis(uuid) to authenticated;
