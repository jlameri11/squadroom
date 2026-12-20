-- 0338: the Club desk (Joey's brief, 20 Dec 2026).
--
-- On a screen 1024px and wider the people who run a club or a league get a
-- desktop layout: a rail, a "Do anything" bar, the week as a board, the
-- club's pulse, where its teams play, and what needs them. Phones are
-- untouched. This migration is the desk's data and its one new action:
--
--   · `desk_club(academy)`    the week (Mon–Sun, plus two days so "tomorrow"
--                             is there on a Sunday), the pulse's numbers,
--                             the competitions the club's teams are in, and
--                             what is waiting. SECURITY INVOKER: every row
--                             is read under the caller's own policies, and
--                             the numbers that live behind a definer gate
--                             (who owes, the checks board, a ladder) are
--                             asked of the functions that already hold that
--                             gate — so nothing here is a second rule about
--                             who may see what. A number the caller may not
--                             see is NULL, never 0: the screen prints a dash.
--   · `desk_league(academy)`  the organiser's: results to enter and the
--                             clubs and teams entered. Also invoker.
--   · `competition_followers(competition)`
--                             how many phones follow the caller's own teams
--                             in a competition (all of them for the people
--                             who run it). A count and nothing else:
--                             `team_followers` has no policy on purpose
--                             (0328), so a definer is the only way to count.
--   · `remind_who_owes(academy)`
--                             "Send a reminder" on the desk. The nightly
--                             sweep (queue_fee_reminders) sends on fixed
--                             days; this is the Treasurer pressing the
--                             button: one notification to each guardian of a
--                             child who owes, once a day at most, never to a
--                             family whose promised day has not passed
--                             (0227). It changes nothing that is owed.

-- ---------------------------------------------------------------- followers
create or replace function public.competition_followers(p_competition uuid)
returns integer
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_me   uuid := auth.uid();
  v_runs boolean;
  v_n    integer;
begin
  if v_me is null or p_competition is null then
    return null;
  end if;
  if not coalesce(app_private.is_competition_participant(p_competition), false) then
    return null;
  end if;
  -- The people who run the competition count every follower; an entered club
  -- counts the followers of its own teams.
  select coalesce(app_private.is_academy_staff(c.organiser_id), false) into v_runs
    from public.competitions c where c.id = p_competition;
  select count(distinct f.endpoint)::integer into v_n
    from public.team_followers f
    join public.competition_entries e on e.id = f.entry_id
   where f.competition_id = p_competition
     and (coalesce(v_runs, false)
          or exists (select 1 from public.academy_members am
                      where am.academy_id = e.academy_id and am.profile_id = v_me and am.status = 'active'
                        and am.role in ('owner', 'admin', 'coach')));
  return coalesce(v_n, 0);
end;
$fn$;
revoke execute on function public.competition_followers(uuid) from public, anon;
grant execute on function public.competition_followers(uuid) to authenticated;

-- ------------------------------------------------------------- the club desk
create or replace function public.desk_club(p_academy uuid)
returns jsonb
language plpgsql stable security invoker set search_path = public as $fn$
declare
  v_me     uuid := auth.uid();
  v_tz     text;
  v_pf     boolean;
  v_day    date;
  v_mon    date;
  v_from   timestamptz;
  v_to     timestamptz;
  v_staff  boolean;
  v_coach  boolean;
  v_money  boolean;
  v_reg    boolean;
  v_week   jsonb;
  v_pfnum  jsonb;
  v_fees   jsonb;
  v_owes   jsonb;
  v_checks jsonb;
  v_comps  jsonb;
  v_appr   jsonb;
  v_prog   integer;
  v_res    jsonb;
  v_paid   bigint;
  v_out    bigint;
  v_kids   integer;
  v_old    integer;
begin
  if v_me is null or p_academy is null then
    return null;
  end if;
  -- Read under the caller's own policy: somebody who is not in the club gets nothing.
  select coalesce(a.timezone, 'Australia/Sydney'), a.requires_playfootball into v_tz, v_pf
    from public.academies a where a.id = p_academy and a.type <> 'league';
  if not found then
    return null;
  end if;

  v_staff := coalesce(app_private.is_academy_staff(p_academy), false);
  v_coach := coalesce(app_private.is_academy_coach(p_academy), false);
  v_money := coalesce(app_private.may_run_club(p_academy, 'money'), false);
  v_reg   := v_staff or coalesce(app_private.may_run_club(p_academy, 'registrations'), false);
  -- The desk is for the people who run the club (staff, or a committee seat).
  if not (v_staff or v_money or v_reg
          or coalesce(app_private.may_run_club(p_academy, 'club'), false)
          or coalesce(app_private.may_run_club(p_academy, 'teams'), false)
          or coalesce(app_private.may_run_club(p_academy, 'welfare'), false)
          or coalesce(app_private.may_run_club(p_academy, 'volunteers'), false)) then
    return null;
  end if;

  v_day  := (now() at time zone v_tz)::date;
  v_mon  := v_day - (extract(isodow from v_day)::integer - 1);
  v_from := v_mon::timestamp at time zone v_tz;
  v_to   := (v_mon + 9)::timestamp at time zone v_tz;

  -- ------------------------------------------------------------- the week
  -- "in / expected" is one answer a child (the latest, whoever gave it,
  -- 0283) over the squad's players, and only for somebody who may read the
  -- register (event_rsvps_select: staff and the squad's coaches). Anyone
  -- else gets NULLs, which the board leaves off.
  select coalesce(jsonb_agg(to_jsonb(x) order by x.starts_at, x.id), '[]'::jsonb) into v_week
    from (
      select e.id, e.type, e.title, e.starts_at, coalesce(v.name, e.venue) as venue,
             e.venue_id, v.lat, v.lng, e.team_id, t.name as team_name,
             (e.cancelled_at is not null) as called_off,
             (e.fixture_id is not null) as league_game,
             case when v_coach and e.team_id is not null then sq.expected end as expected,
             case when v_coach and e.team_id is not null then coalesce(rs.going, 0) end as going,
             case when v_coach and e.team_id is not null then coalesce(rs.answered, 0) end as answered
        from public.events e
        left join public.teams t on t.id = e.team_id
        left join public.venues v on v.id = e.venue_id
        left join lateral (
          select count(*)::integer as expected
            from public.players pl
           where pl.academy_id = p_academy and pl.team_id = e.team_id
        ) sq on true
        left join lateral (
          select count(*) filter (where a.status = 'yes')::integer as going, count(*)::integer as answered
            from (select distinct on (r.player_id) r.player_id, r.status
                    from public.event_rsvps r
                    join public.players pl on pl.id = r.player_id and pl.team_id = e.team_id
                   where r.event_id = e.id
                   order by r.player_id, r.updated_at desc) a
        ) rs on true
       where e.academy_id = p_academy and e.private_to is null
         and e.starts_at >= v_from and e.starts_at < v_to
       order by e.starts_at, e.id
       limit 300) x;

  -- ------------------------------------------------------------ the pulse
  -- On PlayFootball: only where the club requires it; otherwise there is
  -- nothing to measure and the screen says "Not required".
  if v_pf then
    select jsonb_build_object('registered', count(*) filter (where pl.official_status = 'registered'), 'total', count(*))
      into v_pfnum
      from public.players pl
      join public.teams t on t.id = pl.team_id and t.status = 'active'
     where pl.academy_id = p_academy and pl.official_status <> 'not_required';
  end if;

  -- Fees: what is still owed comes from the one function that prices a
  -- family's checkout (outstanding_fees: sibling discounts, vouchers, a bank
  -- debit clearing counted as settled), behind its own gate. Paid is the
  -- payments the webhook marked paid on the fees still open. Charged is the
  -- two together.
  if v_money then
    begin
      select coalesce(sum(o.outstanding_cents), 0), count(distinct o.player_id)::integer, coalesce(max(o.days_overdue), 0)
        into v_out, v_kids, v_old
        from public.outstanding_fees(p_academy) o;
      select coalesce(sum(p.amount_cents), 0) into v_paid
        from public.payments p
        join public.payment_requests r on r.id = p.request_id
       where r.academy_id = p_academy and r.archived_at is null and r.per_player
         and p.status = 'paid';
      v_fees := jsonb_build_object('paid_cents', v_paid, 'charged_cents', v_paid + v_out);
      v_owes := jsonb_build_object('children', v_kids, 'cents', v_out, 'oldest_days', v_old);
    exception when insufficient_privilege then
      v_fees := null;
      v_owes := null;
    end;
  end if;

  -- Coaches' checks: the board Admin → Checks draws, counted. "Current"
  -- is a check on file that has not lapsed (running out within sixty days
  -- still counts: it is current today).
  if v_staff then
    select jsonb_build_object('current', count(*) filter (where b.state in ('current', 'expiring')), 'total', count(*))
      into v_checks
      from public.clearance_board(p_academy) b;
  end if;

  -- ------------------------------------------------ where the teams play
  -- One card a team in a league or tournament (its place on the computed
  -- ladder, the gap to the top of its group, its next game); one card a gala
  -- day (teams entered, phones following). The ladder is competition_ladder,
  -- the one the competition screens draw, under its own rule.
  select coalesce(jsonb_agg(to_jsonb(c) order by c.sort_at nulls last, c.competition, c.team_name), '[]'::jsonb) into v_comps
    from (
      -- gala days: a card a competition
      select co.id as competition_id, co.name as competition, co.type::text as type, null::uuid as entry_id,
             null::text as division, null::text as team_name,
             count(*)::integer as teams, null::integer as place, null::integer as gap, null::integer as played,
             null::integer as in_group,
             (select min(f.starts_at) from public.fixtures f
               where f.competition_id = co.id and f.status in ('scheduled', 'in_progress') and f.starts_at >= now() - interval '2 hours') as next_at,
             null::text as next_opponent, null::text as round,
             (co.published_at is not null) as draw_out,
             public.competition_followers(co.id) as followers,
             coalesce((select min(f.starts_at) from public.fixtures f where f.competition_id = co.id and f.starts_at >= now() - interval '2 hours'),
                      co.starts_on::timestamptz) as sort_at
        from public.competition_entries ce
        join public.competitions co on co.id = ce.competition_id
       where ce.academy_id = p_academy and ce.withdrawn_at is null
         and co.status <> 'ended' and co.type = 'gala_day'
       group by co.id
      union all
      -- everything with a table: a card a team
      select co.id, co.name, co.type::text, ce.id, ce.division, coalesce(t.name, ce.display_name),
             null::integer, l.place, l.gap, l.played, l.in_group,
             n.starts_at, n.opponent, n.round,
             (co.published_at is not null), null::integer,
             n.starts_at
        from public.competition_entries ce
        join public.competitions co on co.id = ce.competition_id
        left join public.teams t on t.id = ce.team_id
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
        left join lateral (
          select f.starts_at, f.round,
                 coalesce(case when f.home_entry_id = ce.id then ae.display_name else he.display_name end,
                          case when f.home_entry_id = ce.id then f.away_source else f.home_source end) as opponent
            from public.fixtures f
            left join public.competition_entries he on he.id = f.home_entry_id
            left join public.competition_entries ae on ae.id = f.away_entry_id
           where f.competition_id = co.id and (f.home_entry_id = ce.id or f.away_entry_id = ce.id)
             and f.status in ('scheduled', 'in_progress') and f.starts_at >= now() - interval '2 hours'
           order by f.starts_at, f.id limit 1
        ) n on true
       where ce.academy_id = p_academy and ce.withdrawn_at is null
         and co.status <> 'ended' and co.type <> 'gala_day'
       limit 12) c;

  -- -------------------------------------------------------- what is waiting
  -- The families one tap approves: a request to join a squad and a sign-up
  -- from the club's link (the routes Admin → Waiting and Registrations use).
  -- A registration to a program needs a decision on its own screen (places,
  -- PlayFootball), so it is counted, never approved in bulk from here.
  if v_reg then
    select coalesce(jsonb_agg(jsonb_build_object('kind', w.kind, 'id', w.id, 'name', w.name, 'detail', w.detail) order by w.created_at, w.id), '[]'::jsonb)
      into v_appr
      from (
        select 'join'::text as kind, jr.id, jr.full_name as name, t.name as detail, jr.created_at
          from public.join_requests jr
          left join public.teams t on t.id = jr.team_id
         where jr.academy_id = p_academy and jr.status = 'pending'
        union all
        select 'signup', rr.id, rr.child_name, 'Signed up online', rr.created_at
          from public.registration_requests rr
         where rr.academy_id = p_academy and rr.status = 'pending'
         order by 5, 2
         limit 200) w;
    select count(*)::integer into v_prog
      from public.program_registrations pr
     where pr.academy_id = p_academy and pr.status = 'pending';
  end if;

  -- Played, and no score in: the club's own games (a league's game gets its
  -- score from the league), ninety minutes after kick-off, a fortnight back.
  if v_coach then
    select jsonb_build_object(
             'count', count(*),
             'games', coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'title', g.title, 'starts_at', g.starts_at) order by g.starts_at desc) filter (where g.rn <= 3), '[]'::jsonb))
      into v_res
      from (select e.id, e.title, e.starts_at, row_number() over (order by e.starts_at desc, e.id) as rn
              from public.events e
             where e.academy_id = p_academy and e.type = 'match' and e.private_to is null
               and e.cancelled_at is null and e.fixture_id is null and e.our_score is null
               and e.starts_at < now() - interval '90 minutes'
               and e.starts_at > now() - interval '14 days') g;
  end if;

  return jsonb_build_object(
    'academy_id', p_academy,
    'timezone', v_tz,
    'today', v_day,
    'monday', v_mon,
    'may', jsonb_build_object('staff', v_staff, 'coach', v_coach, 'money', v_money, 'registrations', v_reg),
    'week', v_week,
    'pulse', jsonb_build_object(
      'requires_playfootball', coalesce(v_pf, false),
      'playfootball', v_pfnum,
      'fees', v_fees,
      'checks', v_checks),
    'competitions', v_comps,
    'needs', jsonb_build_object(
      'approvable', v_appr,
      'program_waiting', v_prog,
      'owes', v_owes,
      'results', v_res));
end;
$fn$;
revoke execute on function public.desk_club(uuid) from public, anon;
grant execute on function public.desk_club(uuid) to authenticated;

-- ----------------------------------------------------------- the league desk
create or replace function public.desk_league(p_academy uuid)
returns jsonb
language plpgsql stable security invoker set search_path = public as $fn$
declare
  v_me  uuid := auth.uid();
  v_tz  text;
begin
  if v_me is null or p_academy is null then
    return null;
  end if;
  select coalesce(a.timezone, 'Australia/Sydney') into v_tz
    from public.academies a where a.id = p_academy;
  if not found then
    return null;
  end if;
  -- The league's own people: its staff, or anyone it gave a league role (the rule league_games uses).
  if not coalesce(app_private.is_academy_staff(p_academy), false)
     and coalesce(cardinality(app_private.league_roles_of(p_academy)), 0) = 0 then
    return null;
  end if;

  return jsonb_build_object(
    'academy_id', p_academy,
    'timezone', v_tz,
    'today', (now() at time zone v_tz)::date,
    -- Played, and no score in (simple_home's rule: ninety minutes after kick-off), all of them.
    'results', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.starts_at desc)
        from (select f.id, f.competition_id, c.name as competition, f.division, f.round, f.starts_at, f.status,
                     coalesce(he.display_name, f.home_source, 'To be decided') as home,
                     coalesce(ae.display_name, f.away_source, 'To be decided') as away,
                     f.home_score, f.away_score, f.score_disputed as disputed,
                     coalesce(v.name, f.venue_label) as venue, f.field_label as field, true as has_referee
                from public.fixtures f
                join public.competitions c on c.id = f.competition_id
                left join public.competition_entries he on he.id = f.home_entry_id
                left join public.competition_entries ae on ae.id = f.away_entry_id
                left join public.venues v on v.id = f.venue_id
               where c.organiser_id = p_academy and c.status <> 'ended'
                 and f.status in ('scheduled', 'in_progress')
                 and f.starts_at < now() - interval '90 minutes'
                 and f.starts_at > now() - interval '120 days'
               order by f.starts_at desc, f.id
               limit 40) r), '[]'::jsonb),
    -- Clubs and teams entered, a line a competition.
    'entered', coalesce((
      select jsonb_agg(jsonb_build_object(
               'competition_id', c.id, 'competition', c.name, 'type', c.type,
               'clubs', (select count(*) from public.competition_clubs cc where cc.competition_id = c.id and cc.status = 'active'),
               'invited', (select count(*) from public.competition_clubs cc where cc.competition_id = c.id and cc.status <> 'active'),
               'teams', (select count(*) from public.competition_entries e where e.competition_id = c.id and e.withdrawn_at is null),
               'divisions', (select count(distinct e.division) from public.competition_entries e where e.competition_id = c.id and e.withdrawn_at is null),
               'followers', public.competition_followers(c.id))
             order by c.created_at desc)
        from public.competitions c
       where c.organiser_id = p_academy and c.status <> 'ended'), '[]'::jsonb));
end;
$fn$;
revoke execute on function public.desk_league(uuid) from public, anon;
grant execute on function public.desk_league(uuid) to authenticated;

-- ------------------------------------------------------- "Send a reminder"
create or replace function public.remind_who_owes(p_academy uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_me    uuid := auth.uid();
  v_sent  integer := 0;
  v_owing integer := 0;
  v_held  integer := 0;
begin
  if v_me is null or not coalesce(app_private.may_run_club(p_academy, 'money'), false) then
    raise exception 'only the people who run the club''s money can send a reminder' using errcode = '42501';
  end if;

  -- The same list the Treasurer reads (sibling discounts and vouchers
  -- applied, a clearing bank debit owed by nobody).
  select count(*) filter (where o.promised_by is null or o.promised_by < current_date),
         count(*) filter (where o.promised_by is not null and o.promised_by >= current_date)
    into v_owing, v_held
    from public.outstanding_fees(p_academy) o;

  with owing as (
    select o.* from public.outstanding_fees(p_academy) o
     -- A family that named a day is not chased until it has passed (0227).
     where o.promised_by is null or o.promised_by < current_date
  ),
  people as (
    select w.*, pg.profile_id
      from owing w
      join public.player_guardians pg on pg.player_id = w.player_id
    union
    -- An adult player is their own payer (0236).
    select w.*, pl.profile_id
      from owing w
      join public.players pl on pl.id = w.player_id
     where pl.profile_id is not null
       and not exists (select 1 from public.player_guardians g where g.player_id = w.player_id)
  ),
  queued as (
    insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, dedupe_key)
    select p_academy, p.profile_id,
           case when p.days_overdue > 0 then 'fee_overdue' else 'fee_due' end,
           case when p.days_overdue > 0 then p.title || ' is ' || p.days_overdue || ' days overdue'
                else p.title || ' is due ' || to_char(p.next_due, 'FMDay FMDD FMMon') end,
           p.player_name || ' — $' || to_char(p.outstanding_cents / 100.0, 'FM999999990.00')
             || ' to pay. Pay in the app, or tell the club if there is a problem.',
           '/payments',
           jsonb_build_object('request_id', p.request_id, 'player_id', p.player_id, 'days', p.days_overdue, 'from_desk', true),
           -- Once a day a fee, a child and a person, however often the button is pressed.
           'fee-desk:' || p.request_id || ':' || p.player_id || ':' || p.profile_id || ':' || current_date
      from people p
    on conflict (dedupe_key) do nothing
    returning 1
  )
  select count(*)::integer into v_sent from queued;

  return jsonb_build_object('sent', v_sent, 'owing', v_owing, 'held', v_held);
end;
$fn$;
revoke execute on function public.remind_who_owes(uuid) from public, anon;
grant execute on function public.remind_who_owes(uuid) to authenticated;
