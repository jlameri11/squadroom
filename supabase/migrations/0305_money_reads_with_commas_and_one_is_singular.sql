-- 0305 — money with thousands separators, counts that can be one, plain
-- words, and notifications that land on the new Settings pages (Joey's
-- usability pass, 29 Nov 2026).
--
-- No behaviour changes: every function below is its definition as it stood
-- on squadroom-dev on 29 Nov 2026 with only the WORDS it prints changed.
--
--   · Money: to_char(x, 'FM999,999,990.00') — "$15,996.00", never
--     "$15996.00" — in Home's tiles (home_jobs), Needs you (needs_you), the
--     receipt push (payment_receipt_notify) and the two fee reminders. The
--     app's side is lib/money.ts.
--   · Plurals: "1 sheet missing", "1 game this weekend", "1 day overdue",
--     "expires in 1 day", "1 player, squad locked" …
--   · "Attendance to mark", not "registers to take"; the checklist says
--     "Mark attendance at kick-off"; Home's tile says "attendance open".
--   · Settings became a short menu, so a notification that pointed at the
--     one long page now points at the page its subject is on: consents →
--     /settings/family; a role request not approved, and a ban (whose text
--     sends the person to the Welfare officer) → /settings/help.
--
-- create or replace keeps each function's grants as they are.

CREATE OR REPLACE FUNCTION public.home_jobs(p_academy uuid DEFAULT NULL::uuid, p_persona text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_me       uuid := auth.uid();
  v_academy  uuid;
  v_role     public.academy_role;
  v_type     text;
  v_tz       text;
  v_persona  text;
  v_personas text[];
  v_jobs     jsonb := '[]'::jsonb;
  v_today    jsonb;
  v_ann      jsonb;
  v_switch   jsonb;
  v_id       uuid;
  v_title    text;
  v_at       timestamptz;
  v_count    integer;
  v_count2   integer;
  v_count3   integer;
  v_cents    bigint;
  v_detail   text;
  v_comp     uuid;
  v_comp2    uuid;
  v_day      date;
  v_sun      date;
  v_upcoming jsonb := '[]'::jsonb;
  v_teams    uuid[];
begin
  if v_me is null then
    return null;
  end if;
  v_academy := app_private.my_academy(p_academy);
  if v_academy is null then
    return null;
  end if;

  select am.role into v_role
    from public.academy_members am
   where am.academy_id = v_academy and am.profile_id = v_me and am.status = 'active';
  select a.type::text, coalesce(a.timezone, 'Australia/Sydney') into v_type, v_tz
    from public.academies a where a.id = v_academy;
  v_personas := app_private.home_personas(v_academy, v_me);
  v_persona := case when p_persona is not null and p_persona = any (v_personas) then p_persona else v_personas[1] end;
  v_day := (now() at time zone v_tz)::date;
  v_sun := v_day + ((7 - extract(dow from v_day)::integer) % 7);

  -- The next three weeks, worked out ONCE (0216).
  if v_persona in ('parent', 'coach', 'player') then
    select coalesce(jsonb_agg(to_jsonb(e)), '[]'::jsonb) into v_upcoming
      from public.my_upcoming_events(v_academy, 21) e;
  end if;

  -- ------------------------------------------------------- parent / player
  if v_persona in ('parent', 'player') then
    select e.id, e.title, e.starts_at into v_id, v_title, v_at
      from jsonb_to_recordset(v_upcoming) as e(id uuid, type public.event_type, title text, starts_at timestamptz, cancelled_at timestamptz, my_replies integer, my_children integer, no_reply integer)
     where e.cancelled_at is null and coalesce(e.my_children, 0) > coalesce(e.my_replies, 0)
     order by e.starts_at, e.id limit 1;
    select count(*) into v_count
      from jsonb_to_recordset(v_upcoming) as e(id uuid, type public.event_type, title text, starts_at timestamptz, cancelled_at timestamptz, my_replies integer, my_children integer, no_reply integer)
     where e.cancelled_at is null and coalesce(e.my_children, 0) > coalesce(e.my_replies, 0);
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'rsvp', 'label', 'Answer',
      'detail', case when v_id is null then 'All answered'
                     else v_title || ' · ' || to_char(v_at at time zone v_tz, 'Dy') end,
      'href', case when v_id is null then '/calendar' else '/calendar/' || v_id end,
      'count', coalesce(v_count, 0));

    v_id := null; v_title := null; v_count := null;
    select c.channel_id, c.name, c.unread_count into v_id, v_title, v_count
      from public.my_channels(v_academy) c
     where c.status = 'active' and c.type = 'team'
     order by c.unread_count desc, c.last_message_at desc nulls last limit 1;
    if v_id is null then
      select c.channel_id, c.name, c.unread_count into v_id, v_title, v_count
        from public.my_channels(v_academy) c
       where c.status = 'active'
       order by c.unread_count desc, c.last_message_at desc nulls last limit 1;
    end if;
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'chat', 'label', 'Team chat',
      'detail', coalesce(v_title, 'No chats yet'),
      'href', case when v_id is null then '/chat' else '/chat/' || v_id end,
      'count', coalesce(v_count, 0));

    v_count := null; v_detail := null;
    select (x->>'count')::integer, x->>'detail' into v_count, v_detail
      from jsonb_array_elements(coalesce(public.needs_you(v_academy), '[]'::jsonb)) x
     where x->>'kind' = 'fees' limit 1;
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'pay', 'label', 'Pay',
      'detail', coalesce(v_detail, 'Nothing owing'),
      'href', '/payments',
      'count', coalesce(v_count, 0));

  -- ------------------------------------------------------------------- coach
  elsif v_persona = 'coach' then
    select c.channel_id, c.name, c.unread_count into v_id, v_title, v_count
      from public.my_channels(v_academy) c
     where c.status = 'active' and c.type = 'team'
     order by (c.my_role = 'host') desc, c.unread_count desc, c.last_message_at desc nulls last limit 1;
    if v_id is null then
      select c.channel_id, c.name, c.unread_count into v_id, v_title, v_count
        from public.my_channels(v_academy) c
       where c.status = 'active'
       order by c.unread_count desc, c.last_message_at desc nulls last limit 1;
    end if;
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'post', 'label', 'Post',
      'detail', coalesce(v_title, 'No chats yet'),
      'href', case when v_id is null then '/chat' else '/chat/' || v_id end,
      'count', coalesce(v_count, 0));

    v_id := null; v_title := null; v_count := null;
    select e.id, e.title, e.no_reply into v_id, v_title, v_count
      from jsonb_to_recordset(v_upcoming) as e(id uuid, type public.event_type, title text, starts_at timestamptz, cancelled_at timestamptz, my_replies integer, my_children integer, no_reply integer)
     where e.cancelled_at is null and e.type in ('match', 'tournament')
     order by e.starts_at, e.id limit 1;
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'squad', 'label', 'Squad',
      'detail', case when v_id is null then 'No game coming up'
                     when coalesce(v_count, 0) > 0 then v_count || ' no reply · ' || v_title
                     else v_title end,
      'href', case when v_id is null then '/calendar' else '/calendar/' || v_id end,
      'count', coalesce(v_count, 0));

    v_id := null; v_title := null; v_at := null;
    select e.id, e.title, e.starts_at into v_id, v_title, v_at
      from public.events e
     where e.academy_id = v_academy and e.type = 'training' and e.cancelled_at is null
       and e.private_to is null
       and e.starts_at between now() - interval '12 hours' and now()
       and (app_private.is_academy_coach(v_academy)
            or (e.team_id is not null and app_private.is_team_coach(e.team_id)))
     order by e.starts_at desc limit 1;
    if v_id is null then
      select e.id, e.title, e.starts_at into v_id, v_title, v_at
        from jsonb_to_recordset(v_upcoming) as e(id uuid, type public.event_type, title text, starts_at timestamptz, cancelled_at timestamptz, my_replies integer, my_children integer, no_reply integer)
       where e.starts_at < now() + interval '7 days'
         and e.cancelled_at is null and e.type = 'training'
       order by e.starts_at, e.id limit 1;
    end if;
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'attendance', 'label', 'Attendance',
      'detail', case when v_id is null then 'No training this week'
                     when v_at <= now() then v_title || ' · attendance open'
                     else v_title || ' · ' || to_char(v_at at time zone v_tz, 'Dy HH12:MI am') end,
      'href', case when v_id is null then '/calendar' else '/calendar/' || v_id end,
      'count', 0);

  -- ------------------------------------------------------------------- owner
  elsif v_persona = 'owner' then
    select (select count(*) from public.registration_requests rr
             where rr.academy_id = v_academy and rr.status = 'pending')
         + (select count(*) from public.program_registrations pr
             where pr.academy_id = v_academy and pr.status = 'pending')
      into v_count;
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'registrations', 'label', 'Registrations',
      'detail', case when coalesce(v_count, 0) = 0 then 'None waiting' else v_count || ' waiting' end,
      'href', '/admin/registrations',
      'count', coalesce(v_count, 0));

    select count(distinct o.player_id), coalesce(sum(o.outstanding_cents), 0) into v_count, v_cents
      from public.outstanding_fees(v_academy) o
     where o.outstanding_cents > 0;
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'owing', 'label', 'Who owes',
      'detail', case when coalesce(v_count, 0) = 0 then 'Nobody owes'
                     else '$' || to_char(v_cents / 100.0, 'FM999,999,990') || ' · ' || v_count
                          || case when v_count = 1 then ' child' else ' children' end end,
      'href', '/admin/payments',
      'count', coalesce(v_count, 0));

    v_id := null; v_title := null;
    select c.channel_id, c.name into v_id, v_title
      from public.my_channels(v_academy) c
     where c.status = 'active' and c.type = 'academy_wide' limit 1;
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'everyone', 'label', 'Message everyone',
      'detail', coalesce(v_title, 'Club-wide chat'),
      'href', case when v_id is null then '/chat' else '/chat/' || v_id end,
      'count', 0);

    select count(*) into v_count
      from public.events e
     where e.academy_id = v_academy and e.cancelled_at is null and e.private_to is null
       and (e.starts_at at time zone v_tz)::date = v_day;
    v_today := jsonb_build_object(
      'label', 'Today across all teams',
      'detail', case when coalesce(v_count, 0) = 0 then 'Nothing on today'
                     else v_count || case when v_count = 1 then ' session' else ' sessions' end end,
      'count', coalesce(v_count, 0),
      'href', '/calendar');

  -- --------------------------------------------------------------- president
  -- Club HQ (Big Club Mode item 12): needs a decision · this weekend · money.
  elsif v_persona = 'president' then
    select (select count(*) from public.registration_requests rr where rr.academy_id = v_academy and rr.status = 'pending')
         + (select count(*) from public.program_registrations pr where pr.academy_id = v_academy and pr.status = 'pending')
         + (select count(*) from public.join_requests jr where jr.academy_id = v_academy and jr.status = 'pending')
         + (select count(*) from public.refunds rf where rf.academy_id = v_academy and rf.status = 'requested')
      into v_count;
    -- 0256: role requests this person may decide.
    select count(*) into v_count2 from public.role_requests q
     where q.academy_id = v_academy and q.status = 'pending' and app_private.may_decide_role_request(q.id);
    v_count := coalesce(v_count, 0) + coalesce(v_count2, 0);
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'decisions', 'label', 'Needs a decision',
      'detail', case when v_count = 0 then 'Nothing waiting'
                     else v_count || ' waiting' || case when coalesce(v_count2, 0) > 0 then ' · ' || v_count2 || ' role request' || case when v_count2 = 1 then '' else 's' end else '' end end,
      'href', case when coalesce(v_count2, 0) > 0 then '/admin/requests' else '/admin/registrations' end,
      'count', v_count);

    select count(*), count(*) filter (where e.cancelled_at is not null) into v_count, v_count2
      from public.events e
     where e.academy_id = v_academy and e.private_to is null and e.type in ('match', 'tournament')
       and (e.starts_at at time zone v_tz)::date between v_day and v_sun;
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'weekend', 'label', 'This weekend',
      'detail', case when coalesce(v_count, 0) = 0 then 'No games'
                     else (v_count - v_count2) || case when v_count - v_count2 = 1 then ' game' else ' games' end || case when v_count2 > 0 then ' · ' || v_count2 || ' called off' else '' end end,
      'href', '/calendar',
      'count', coalesce(v_count, 0) - coalesce(v_count2, 0));

    select count(distinct o.player_id), coalesce(sum(o.outstanding_cents), 0) into v_count, v_cents
      from public.outstanding_fees(v_academy) o
     where o.outstanding_cents > 0;
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'money', 'label', 'Money',
      'detail', case when coalesce(v_count, 0) = 0 then 'Nobody owes'
                     else '$' || to_char(v_cents / 100.0, 'FM999,999,990') || ' owed · ' || v_count end,
      'href', '/admin/payments',
      'count', coalesce(v_count, 0));

    select count(*) into v_count
      from public.events e
     where e.academy_id = v_academy and e.cancelled_at is null and e.private_to is null
       and (e.starts_at at time zone v_tz)::date = v_day;
    v_today := jsonb_build_object(
      'label', 'Today across the club',
      'detail', case when coalesce(v_count, 0) = 0 then 'Nothing on today'
                     else v_count || case when v_count = 1 then ' session' else ' sessions' end end,
      'count', coalesce(v_count, 0),
      'href', '/calendar');

  -- --------------------------------------------------------------- treasurer
  elsif v_persona = 'treasurer' then
    select count(distinct o.player_id), coalesce(sum(o.outstanding_cents), 0) into v_count, v_cents
      from public.outstanding_fees(v_academy) o
     where o.outstanding_cents > 0;
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'owing', 'label', 'Who owes',
      'detail', case when coalesce(v_count, 0) = 0 then 'Nobody owes'
                     else '$' || to_char(v_cents / 100.0, 'FM999,999,990') || ' · ' || v_count end,
      'href', '/admin/payments',
      'count', coalesce(v_count, 0));

    select coalesce(sum(p.amount_cents), 0), count(*) into v_cents, v_count
      from public.payments p
     where p.academy_id = v_academy and p.status = 'paid'
       and coalesce(p.paid_at, p.created_at) >= date_trunc('month', now() at time zone v_tz);
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'collected', 'label', 'Collected',
      'detail', case when coalesce(v_count, 0) = 0 then 'Nothing yet this month'
                     else '$' || to_char(v_cents / 100.0, 'FM999,999,990') || ' this month' end,
      'href', '/admin/payments',
      'count', 0);

    select count(*) into v_count from public.refunds rf where rf.academy_id = v_academy and rf.status = 'requested';
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'refunds', 'label', 'Refunds',
      'detail', case when coalesce(v_count, 0) = 0 then 'None to issue' else v_count || ' to issue' end,
      'href', '/admin/payments',
      'count', coalesce(v_count, 0));

  -- --------------------------------------------------------------- registrar
  elsif v_persona = 'registrar' then
    select (select count(*) from public.registration_requests rr where rr.academy_id = v_academy and rr.status = 'pending')
         + (select count(*) from public.program_registrations pr where pr.academy_id = v_academy and pr.status = 'pending')
      into v_count;
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'registrations', 'label', 'Registrations',
      'detail', case when coalesce(v_count, 0) = 0 then 'None waiting' else v_count || ' waiting' end,
      'href', '/admin/registrations',
      'count', coalesce(v_count, 0));

    select count(*) into v_count from public.players p
     where p.academy_id = v_academy and p.official_status = 'pending';
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'playfootball', 'label', 'PlayFootball',
      'detail', case when coalesce(v_count, 0) = 0 then 'Everyone done' else v_count || ' not done' end,
      'href', '/admin/teams',
      'count', coalesce(v_count, 0));

    select count(*) into v_count from public.offers o
     where o.academy_id = v_academy and o.status = 'open' and o.expires_at > now();
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'offers', 'label', 'Offers',
      'detail', case when coalesce(v_count, 0) = 0 then 'None open' else v_count || ' open' end,
      'href', '/admin/season',
      'count', coalesce(v_count, 0));

  -- ------------------------------------------------------------- coordinator
  elsif v_persona = 'coordinator' then
    select coalesce(array_agg(t.id), '{}') into v_teams
      from public.teams t
     where t.academy_id = v_academy and t.status = 'active'
       and exists (select 1 from public.club_roles r
                    where r.academy_id = v_academy and r.profile_id = v_me and r.role = 'coordinator'
                      and ((r.scope_kind = 'stream' and r.stream_id = t.stream_id)
                           or (r.scope_kind = 'age_group' and r.age_group = t.age_group)));
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'teams', 'label', 'My teams',
      'detail', case when cardinality(v_teams) = 0 then 'No squads in your groups yet' else cardinality(v_teams) || case when cardinality(v_teams) = 1 then ' squad' else ' squads' end end,
      'href', '/admin/teams',
      'count', cardinality(v_teams));

    select count(*) into v_count
      from public.events e
     where e.academy_id = v_academy and e.cancelled_at is null and e.private_to is null
       and e.team_id = any (v_teams) and e.type in ('match', 'tournament')
       and (e.starts_at at time zone v_tz)::date between v_day and v_sun;
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'weekend', 'label', 'This weekend',
      'detail', case when coalesce(v_count, 0) = 0 then 'No games' else v_count || case when v_count = 1 then ' game' else ' games' end end,
      'href', '/calendar',
      'count', coalesce(v_count, 0));

    v_id := null; v_title := null; v_count := null;
    select c.channel_id, c.name, c.unread_count into v_id, v_title, v_count
      from public.my_channels(v_academy) c
     where c.status = 'active' and c.type = 'coaches' limit 1;
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'coaches', 'label', 'Coaches',
      'detail', coalesce(v_title, 'The coaches'' room'),
      'href', case when v_id is null then '/chat' else '/chat/' || v_id end,
      'count', coalesce(v_count, 0));

  -- ----------------------------------------------------------------- manager
  elsif v_persona = 'manager' then
    select coalesce(array_agg(r.team_id), '{}') into v_teams
      from public.club_roles r
     where r.academy_id = v_academy and r.profile_id = v_me and r.role = 'team_manager';

    v_id := null; v_title := null; v_at := null; v_count := null;
    select e.id, e.title, e.starts_at,
           -- Children nobody has answered for, whichever guardian answers (0283).
           (select count(*) from public.players pl
             where pl.team_id = e.team_id
               and not exists (select 1 from public.event_rsvps rs where rs.event_id = e.id and rs.player_id = pl.id))
      into v_id, v_title, v_at, v_count
      from public.events e
     where e.academy_id = v_academy and e.team_id = any (v_teams) and e.cancelled_at is null and e.private_to is null
       and e.type in ('match', 'tournament') and e.starts_at > now()
     order by e.starts_at limit 1;
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'availability', 'label', 'Availability',
      'detail', case when v_id is null then 'No game coming up'
                     when coalesce(v_count, 0) > 0 then v_count || ' not answered · ' || v_title
                     else v_title end,
      'href', case when v_id is null then '/calendar' else '/calendar/' || v_id end,
      'count', coalesce(v_count, 0));

    v_jobs := v_jobs || jsonb_build_object(
      'id', 'sheet', 'label', 'Team sheet',
      'detail', case when v_id is null then 'No game coming up' else v_title || ' · ' || to_char(v_at at time zone v_tz, 'Dy') end,
      'href', case when v_id is null then '/calendar' else '/calendar/' || v_id || '?tab=sheet' end,
      'count', 0);

    v_id := null; v_title := null; v_count := null;
    select c.channel_id, c.name, c.unread_count into v_id, v_title, v_count
      from public.my_channels(v_academy) c
     where c.status = 'active' and c.type = 'team' and c.team_id = any (v_teams)
     order by c.unread_count desc limit 1;
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'chat', 'label', 'Team chat',
      'detail', coalesce(v_title, 'The team''s chat'),
      'href', case when v_id is null then '/chat' else '/chat/' || v_id end,
      'count', coalesce(v_count, 0));

  -- ----------------------------------------------------------------- welfare
  elsif v_persona = 'welfare' then
    select count(*) into v_count from public.message_reports mr where mr.academy_id = v_academy and mr.status = 'open';
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'reports', 'label', 'Reports',
      'detail', case when coalesce(v_count, 0) = 0 then 'Nothing open' else v_count || ' open' end,
      'href', '/admin/safeguarding',
      'count', coalesce(v_count, 0));
    select count(*) into v_count from public.conduct_reports cr where cr.academy_id = v_academy and cr.status = 'open';
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'concerns', 'label', 'Concerns',
      'detail', case when coalesce(v_count, 0) = 0 then 'Nothing open' else v_count || ' open' end,
      'href', '/admin/safeguarding',
      'count', coalesce(v_count, 0));
    select count(*) into v_count
      from public.academy_members m
      left join public.staff_clearances c on c.academy_id = m.academy_id and c.profile_id = m.profile_id
     where m.academy_id = v_academy and m.status = 'active'
       and m.roles && array['coach', 'admin']::public.academy_role[]
       and (c.id is null or c.expires_on < current_date + 30 or c.outcome in ('barred', 'not_found'));
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'checks', 'label', 'Checks',
      'detail', case when coalesce(v_count, 0) = 0 then 'Everyone current' else v_count || ' to chase' end,
      'href', '/admin/clearances',
      'count', coalesce(v_count, 0));

  -- -------------------------------------------------------------- volunteers
  elsif v_persona = 'volunteers' then
    select count(*), coalesce(sum(j.spots - (select count(*) from public.event_job_helpers h where h.job_id = j.id)), 0)
      into v_count, v_count2
      from public.event_jobs j
      join public.events e on e.id = j.event_id
     where j.academy_id = v_academy and e.cancelled_at is null
       and e.starts_at between now() and now() + interval '7 days'
       and j.spots > (select count(*) from public.event_job_helpers h where h.job_id = j.id);
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'gaps', 'label', 'This weekend''s gaps',
      'detail', case when coalesce(v_count, 0) = 0 then 'Every job filled' else v_count2 || case when v_count2 = 1 then ' spot' else ' spots' end || ' across ' || v_count || case when v_count = 1 then ' job' else ' jobs' end end,
      'href', '/calendar',
      'count', coalesce(v_count2, 0));
    select count(*) into v_count
      from public.events e
     where e.academy_id = v_academy and e.cancelled_at is null and e.private_to is null
       and e.starts_at between now() and now() + interval '7 days'
       and not exists (select 1 from public.event_jobs j where j.event_id = e.id);
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'rosters', 'label', 'Rosters',
      'detail', case when coalesce(v_count, 0) = 0 then 'Every event has its jobs' else v_count || case when v_count = 1 then ' event' else ' events' end || ' with no jobs yet' end,
      'href', '/calendar',
      'count', coalesce(v_count, 0));
    v_id := null; v_title := null;
    select c.channel_id, c.name into v_id, v_title
      from public.my_channels(v_academy) c
     where c.status = 'active' and c.type = 'academy_wide' limit 1;
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'ask', 'label', 'Ask for help',
      'detail', coalesce(v_title, 'Club-wide chat'),
      'href', case when v_id is null then '/chat' else '/chat/' || v_id end,
      'count', 0);

  -- ------------------------------------------------------------------ league
  else
    select f.competition_id, count(*) into v_comp, v_count
      from public.fixtures f
      join public.competitions c on c.id = f.competition_id
     where c.organiser_id = v_academy and f.status in ('scheduled', 'in_progress')
       and (f.starts_at at time zone v_tz)::date between v_day and v_sun
     group by f.competition_id order by count(*) desc limit 1;
    if v_comp is null then
      select c.id into v_comp from public.competitions c
       where c.organiser_id = v_academy order by c.created_at desc limit 1;
    end if;
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'draw', 'label', 'The draw',
      'detail', case when coalesce(v_count, 0) = 0 then 'Nothing this weekend'
                     else v_count || case when v_count = 1 then ' game' else ' games' end || ' this weekend' end,
      'href', case when v_comp is null then '/competitions' else '/competitions/' || v_comp || '?tab=run' end,
      'count', coalesce(v_count, 0));
    v_today := jsonb_build_object(
      'label', 'This weekend',
      'detail', case when coalesce(v_count, 0) = 0 then 'No games drawn'
                     else v_count || case when v_count = 1 then ' game' else ' games' end || ', ' || to_char(v_day, 'Dy DD Mon') || ' to ' || to_char(v_sun, 'Dy DD Mon') end,
      'count', coalesce(v_count, 0),
      'href', case when v_comp is null then '/competitions' else '/competitions/' || v_comp || '?tab=run' end);

    v_comp2 := null; v_count2 := null;
    select f.competition_id, count(*) into v_comp2, v_count2
      from public.fixtures f
      join public.competitions c on c.id = f.competition_id
     where c.organiser_id = v_academy and f.status = 'scheduled'
       and f.starts_at between now() and now() + interval '7 days'
       and not exists (select 1 from public.referee_appointments ra
                        where ra.fixture_id = f.id and ra.role = 'referee' and ra.status = 'accepted')
     group by f.competition_id order by count(*) desc limit 1;
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'referees', 'label', 'Referees',
      'detail', case when coalesce(v_count2, 0) = 0 then 'Every game covered'
                     else v_count2 || case when v_count2 = 1 then ' game' else ' games' end || ' without a referee' end,
      'href', case when coalesce(v_comp2, v_comp) is null then '/competitions'
                   else '/competitions/' || coalesce(v_comp2, v_comp) || '?tab=referees' end,
      'count', coalesce(v_count2, 0));

    v_comp2 := null; v_count2 := null; v_count := null;
    select f.competition_id,
           count(*) filter (where f.score_disputed),
           count(*) filter (where not f.score_disputed)
      into v_comp2, v_count, v_count2
      from public.fixtures f
      join public.competitions c on c.id = f.competition_id
     where c.organiser_id = v_academy
       and (
         f.score_disputed
         or (f.starts_at between now() - interval '7 days' and now()
             and f.status in ('scheduled', 'in_progress', 'final')
             and (select count(*) from public.match_sheets ms where ms.fixture_id = f.id) < 2)
       )
     group by f.competition_id order by count(*) desc limit 1;
    v_jobs := v_jobs || jsonb_build_object(
      'id', 'results', 'label', 'Results',
      'detail', case when coalesce(v_count, 0) + coalesce(v_count2, 0) = 0 then 'Nothing to resolve'
                     else concat_ws(' · ',
                            case when coalesce(v_count, 0) > 0 then v_count || ' disputed' end,
                            case when coalesce(v_count2, 0) > 0 then v_count2 || case when v_count2 = 1 then ' sheet' else ' sheets' end || ' missing' end) end,
      'href', case when coalesce(v_comp2, v_comp) is null then '/competitions'
                   else '/competitions/' || coalesce(v_comp2, v_comp) || '?tab=run' end,
      'count', coalesce(v_count, 0) + coalesce(v_count2, 0));
  end if;

  -- The latest announcement in a channel this person is in.
  select jsonb_build_object(
           'id', m.id, 'channel_id', m.channel_id, 'channel_name', c.name,
           'body', left(m.body, 280), 'sender_name', p.full_name, 'created_at', m.created_at,
           'relevant_until', m.relevant_until,
           'reply_count', (select count(*) from public.messages x
                            where x.reply_to_id = m.id and x.status = 'published' and x.deleted_at is null))
    into v_ann
    from public.messages m
    join public.channel_members cm on cm.channel_id = m.channel_id and cm.profile_id = v_me
    join public.channels c on c.id = m.channel_id
    left join public.profiles p on p.id = m.sender_id
   where m.academy_id = v_academy and m.is_announcement
     and m.status = 'published' and m.deleted_at is null
     and (m.relevant_until is null or m.relevant_until > now())
   order by m.created_at desc limit 1;

  -- Everywhere else this person belongs, for the one-tap switch.
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', o.id, 'name', o.name, 'type', o.type, 'role', o.role,
           'persona', (app_private.home_personas(o.id, v_me))[1],
           'primary_colour', o.primary_colour) order by o.name), '[]'::jsonb)
    into v_switch
    from public.my_organisations() o
   where o.id <> v_academy;

  return jsonb_build_object(
    'academy_id', v_academy,
    'role', v_role,
    'persona', v_persona,
    'hats', to_jsonb(v_personas),
    'jobs', v_jobs,
    'today', v_today,
    'announcement', v_ann,
    'switch', v_switch);
end;
$function$;

CREATE OR REPLACE FUNCTION public.needs_you(p_academy uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_me       uuid := auth.uid();
  v_academy  uuid;
  v_items    jsonb := '[]'::jsonb;
  v_is_staff boolean;
  v_count    integer;
  v_cents    bigint;
  v_next     text;
  v_until    timestamptz;
  v_offer    uuid;
  v_tz       text;
begin
  if v_me is null then return null; end if;
  v_academy := app_private.my_academy(p_academy);
  if v_academy is null then return '[]'::jsonb; end if;

  v_is_staff := app_private.is_academy_coach(v_academy);
  select coalesce(a.timezone, 'Australia/Sydney') into v_tz from public.academies a where a.id = v_academy;

  -- ---------------------------------------------------------------- a parent

  -- Money first. It is the thing with a deadline attached and the thing a
  -- club is least comfortable chasing.
  select count(*), coalesce(sum(outstanding), 0)
    into v_count, v_cents
    from (
      select greatest(
               0,
               (r.amount_cents - round(
                  r.amount_cents::numeric
                  * coalesce(
                      case
                        when coalesce(array_length(a.sibling_discount_bps, 1), 0) = 0
                          or app_private.sibling_rank(r.id, pl.id, v_me) <= 1 then 0
                        else a.sibling_discount_bps[
                          least(app_private.sibling_rank(r.id, pl.id, v_me) - 1,
                                array_length(a.sibling_discount_bps, 1))]
                      end, 0) / 10000)::integer)
               - coalesce((
                   select sum(pay.amount_cents) from public.payments pay
                    where pay.request_id = r.id and pay.player_id = pl.id
                      -- 0226: a bank payment clearing is not owed.
                      and pay.status in ('paid', 'processing')
                 ), 0)
             ) as outstanding
        from public.payment_requests r
        join public.academies a on a.id = r.academy_id
        join public.players pl
          on pl.academy_id = r.academy_id
         and (r.team_id is null or pl.team_id = r.team_id)
        join public.player_guardians pg
          on pg.player_id = pl.id and pg.profile_id = v_me
       where r.academy_id = v_academy
         and r.archived_at is null
         and r.per_player
    ) owed
   where outstanding > 0;

  if v_count > 0 then
    v_items := v_items || jsonb_build_object(
      'kind', 'fees',
      'title', case when v_count = 1 then 'A fee to pay' else v_count || ' fees to pay' end,
      'detail', '$' || to_char(v_cents / 100.0, 'FM999,999,990.00') || ' outstanding',
      'href', '/payments',
      'count', v_count,
      'urgent', true
    );
  end if;

  -- Consents, which are the other thing with a legal edge to it.
  select count(*) into v_count
    from public.players pl
    join public.player_guardians pg
      on pg.player_id = pl.id and pg.profile_id = v_me
   where pl.academy_id = v_academy
     and exists (
       select 1 from public.outstanding_consents(pl.id) c where c.required
     );

  if v_count > 0 then
    v_items := v_items || jsonb_build_object(
      'kind', 'consents',
      'title', 'Something to agree to',
      'detail', case when v_count = 1 then 'For one child' else 'For ' || v_count || ' children' end,
      'href', '/settings/family',
      'count', v_count,
      'urgent', true
    );
  end if;

  -- 0222: a place offered to a child of theirs (0140 after a trial, 0221
  -- for next season), not yet answered. It has a date, and after the date
  -- the place can go to someone else — so it is urgent, and with one offer
  -- the row opens it.
  select count(*), min(o.expires_at),
         (array_agg(o.id order by o.expires_at))[1],
         (array_agg(split_part(pl.full_name, ' ', 1) || ' — ' || coalesce(t.name, sp.name) order by o.expires_at))[1]
    into v_count, v_until, v_offer, v_next
    from public.offers o
    join public.player_guardians pg
      on pg.player_id = o.player_id and pg.profile_id = v_me
    join public.players pl on pl.id = o.player_id
    join public.programs sp on sp.id = o.squad_program_id
    left join public.teams t on t.id = sp.team_id
   where o.academy_id = v_academy
     and o.status = 'open'
     and o.expires_at >= now();

  if v_count > 0 then
    v_items := v_items || jsonb_build_object(
      'kind', 'offers',
      'title', case when v_count = 1 then 'A place to accept' else v_count || ' places to accept' end,
      'detail', case when v_count = 1
                     then v_next || ' · by ' || to_char(v_until at time zone v_tz, 'FMDy FMDD Mon')
                     else 'The first by ' || to_char(v_until at time zone v_tz, 'FMDy FMDD Mon') end,
      'href', case when v_count = 1 then '/offer/' || v_offer else '/programs' end,
      'count', v_count,
      'urgent', true
    );
  end if;

  -- An unanswered fixture in the next week. Not every unanswered one ever:
  -- a coach wants Saturday's answer, and a list of forty is a list nobody
  -- acts on.
  select count(*), min(e.title)
    into v_count, v_next
    from public.players pl
    join public.player_guardians pg
      on pg.player_id = pl.id and pg.profile_id = v_me
    join public.events e
      on e.academy_id = pl.academy_id
     and (e.team_id is null or pl.team_id = e.team_id)
   where pl.academy_id = v_academy
     and e.cancelled_at is null
     and e.starts_at between now() and now() + interval '7 days'
     and (e.private_to is null or e.private_to = v_me)
     and not exists (
       select 1 from public.event_rsvps r
        where r.event_id = e.id and r.player_id = pl.id
     );

  if v_count > 0 then
    v_items := v_items || jsonb_build_object(
      'kind', 'rsvps',
      'title', case
                 when v_count = 1 then 'One game to answer'
                 else v_count || ' games to answer'
               end,
      'detail', v_next,
      'href', '/calendar',
      'count', v_count,
      'urgent', false
    );
  end if;

  -- Something open to sign up to, but only if a child is actually eligible
  -- and not already in it. An invitation to something they cannot join is
  -- noise.
  select count(distinct p.id) into v_count
    from public.programs p
    join public.players pl
      on pl.academy_id = p.academy_id
    join public.player_guardians pg
      on pg.player_id = pl.id and pg.profile_id = v_me
   where p.academy_id = v_academy
     and p.status = 'open'
     and (p.closes_at is null or p.closes_at > now())
     and (p.born_from_year is null
          or extract(year from pl.dob)::integer >= p.born_from_year)
     and (p.born_to_year is null
          or extract(year from pl.dob)::integer <= p.born_to_year)
     and not exists (
       select 1 from public.program_registrations pr
        where pr.program_id = p.id and pr.player_id = pl.id
     )
     -- 0222: nor one they have a place waiting in (the row above says so),
     -- or turned down.
     and not exists (
       select 1 from public.offers o
        where o.squad_program_id = p.id and o.player_id = pl.id
          and (o.status = 'declined' or (o.status = 'open' and o.expires_at >= now()))
     );

  if v_count > 0 then
    v_items := v_items || jsonb_build_object(
      'kind', 'programs',
      'title', case when v_count = 1 then 'Something to sign up to' else v_count || ' things to sign up to' end,
      'detail', 'Camps, trials and squads',
      'href', '/programs',
      'count', v_count,
      'urgent', false
    );
  end if;

  -- ----------------------------------------------------------------- a coach

  if v_is_staff then
    select count(*) into v_count
      from public.join_requests jr
     where jr.academy_id = v_academy and jr.status = 'pending';
    if v_count > 0 then
      v_items := v_items || jsonb_build_object(
        'kind', 'join_requests',
        'title', case when v_count = 1 then 'A family is waiting' else v_count || ' families are waiting' end,
        'detail', 'They see nothing until you approve them',
        'href', '/admin/requests',
        'count', v_count,
        'urgent', true
      );
    end if;

    select count(*) into v_count
      from public.program_registrations pr
     where pr.academy_id = v_academy and pr.status = 'pending';
    if v_count > 0 then
      v_items := v_items || jsonb_build_object(
        'kind', 'registrations',
        'title', case when v_count = 1 then 'A registration to decide' else v_count || ' registrations to decide' end,
        'detail', 'Families see “pending” until you do',
        'href', '/admin/programs',
        'count', v_count,
        'urgent', false
      );
    end if;

    -- Attendance nobody marked. Only sessions that have FINISHED, and only in
    -- the last fortnight — chasing a coach about a session from August is
    -- noise, and one that is still running is not late yet.
    select count(*) into v_count
      from public.events e
     where e.academy_id = v_academy
       and e.team_id is not null
       and e.cancelled_at is null
       and e.ends_at < now()
       and e.starts_at > now() - interval '14 days'
       and app_private.is_team_coach(e.team_id)
       and not exists (
         select 1 from public.event_attendance a where a.event_id = e.id
       );
    if v_count > 0 then
      v_items := v_items || jsonb_build_object(
        'kind', 'registers',
        'title', case when v_count = 1 then 'Attendance to mark' else 'Attendance to mark for ' || v_count || ' sessions' end,
        'detail', 'Sessions that have finished with nobody marked',
        'href', '/calendar',
        'count', v_count,
        'urgent', false
      );
    end if;
  end if;

  return v_items;
end;
$function$;

CREATE OR REPLACE FUNCTION app_private.payment_receipt_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_club  text;
  v_title text;
  v_child text;
  v_total integer := new.amount_cents + coalesce(new.card_fee_cents, 0);
  v_money text;
begin
  if new.profile_id is null then return new; end if;
  if not (new.status in ('paid', 'refunded') and new.status is distinct from old.status) then return new; end if;
  select name into v_club from public.academies where id = new.academy_id;
  select title into v_title from public.payment_requests where id = new.request_id;
  select full_name into v_child from public.players where id = new.player_id;
  v_money := '$' || to_char(v_total / 100.0, 'FM999,999,990.00');
  insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, dedupe_key)
  values (
    new.academy_id, new.profile_id, 'receipt',
    case when new.status = 'paid' then 'Receipt: ' || v_money || ' to ' || coalesce(v_club, 'the club')
         else 'Refunded: ' || v_money || ' from ' || coalesce(v_club, 'the club') end,
    coalesce(v_title, 'A fee') || case when v_child is not null then ' — ' || v_child else '' end
      || case when new.status = 'paid' then '. Tap for your receipt.' else '. Back to the card it was paid with in a few days.' end,
    '/receipts/' || new.id::text,
    jsonb_build_object('payment_id', new.id, 'status', new.status),
    'receipt:' || new.id::text || ':' || new.status
  )
  on conflict (dedupe_key) do nothing;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.queue_entry_fee_reminders()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_sent integer := 0;
begin
  with owed as (
    select ef.id, ef.competition_id, ef.amount_cents, ef.created_at,
           coalesce(ef.club_academy_id, ef.academy_id) as club_id,
           e.display_name as team, c.name as competition, c.organiser_id,
           ((current_date - ef.created_at::date) / 14)::integer as fortnight
      from public.entry_fees ef
      join public.competition_entries e on e.id = ef.entry_id
      join public.competitions c on c.id = ef.competition_id
     where ef.status = 'owed'
       and ef.created_at < now() - interval '14 days'
       and c.status = 'active'
  ),
  people as (
    select o.*, am.profile_id
      from owed o
      join public.academy_members am on am.academy_id = o.club_id and am.status = 'active' and am.role in ('owner', 'admin')
    union
    select o.*, cr.profile_id
      from owed o
      join public.club_roles cr on cr.academy_id = o.club_id and cr.role = 'treasurer'
  ),
  queued as (
    insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, dedupe_key)
    select p.organiser_id, p.profile_id, 'entry_fee_owed',
           left(p.competition || ': entry fee owed for ' || p.team, 120),
           '$' || to_char(p.amount_cents / 100.0, 'FM999,999,990.00') || ' still to pay the league. The details are under the competition''s Entries.',
           '/competitions/' || p.competition_id || '?tab=entries',
           jsonb_build_object('entry_fee_id', p.id, 'competition_id', p.competition_id, 'amount_cents', p.amount_cents),
           'entry_fee:' || p.id || ':' || p.profile_id || ':' || p.fortnight
      from people p
    on conflict (dedupe_key) do nothing
    returning 1
  )
  select count(*)::integer into v_sent from queued;
  return v_sent;
end;
$function$;

CREATE OR REPLACE FUNCTION public.queue_fee_reminders()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_sent integer := 0;
begin
  with charged as (
    select r.id as request_id, r.academy_id, r.title,
           coalesce(r.due_on, r.created_at::date) as due_on,
           pl.id as player_id, pl.full_name,
           app_private.fee_base_cents(r.id, pl.id, null) - app_private.voucher_cents(r.id, pl.id)
             - coalesce((select sum(p.amount_cents) from public.payments p
                          where p.request_id = r.id and p.player_id = pl.id and p.status in ('paid', 'processing')), 0) as outstanding
      from public.payment_requests r
      join public.academies a on a.id = r.academy_id and a.fee_reminders
      join public.players pl
        on pl.academy_id = r.academy_id
       and (r.team_id is null or pl.team_id = r.team_id)
       and (r.program_id is null or app_private.is_in_program(r.program_id, pl.id))
     where r.archived_at is null and r.per_player
       and (r.closes_at is null or r.closes_at > now())
  ),
  due as (
    select c.*, (current_date - c.due_on) as days, pp.id as promise_id, pp.by_date,
           case
             -- 0227: the family named a day. A nudge the day before it, and
             -- no chase until it has passed.
             when pp.by_date is not null and pp.by_date >= current_date then
               case when pp.by_date - current_date = 1 then 'promise' end
             when current_date - c.due_on = -3 then 'due3'
             when current_date - c.due_on in (3, 7, 14) then 'late' || (current_date - c.due_on)
             when current_date - c.due_on > 14 and (current_date - c.due_on) % 14 = 0 then 'late' || (current_date - c.due_on)
           end as bucket
      from charged c
      left join public.payment_promises pp
        on pp.request_id = c.request_id and pp.player_id is not distinct from c.player_id
     where c.outstanding > 0
  ),
  queued as (
    insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, dedupe_key)
    select d.academy_id, pg.profile_id,
           case when d.bucket = 'promise' or d.days < 0 then 'fee_due' else 'fee_overdue' end,
           case when d.bucket = 'promise' then d.title || ' — you said you''d pay by tomorrow'
                when d.days < 0 then d.title || ' is due ' || to_char(d.due_on, 'FMDay')
                else d.title || ' is ' || d.days || case when d.days = 1 then ' day' else ' days' end || ' overdue' end,
           d.full_name || ' — $' || to_char(d.outstanding / 100.0, 'FM999,999,990.00') || ' to pay'
             || case when d.bucket = 'promise' then '. Pay in the app, or pick another day if you need to.'
                     when d.days < 0 then '. Pay in the app, or tell the club if there is a problem.'
                     else '. The club chases what is overdue; pay in the app or talk to them.' end,
           '/payments',
           jsonb_build_object('request_id', d.request_id, 'player_id', d.player_id, 'days', d.days)
             || case when d.bucket = 'promise' then jsonb_build_object('promise_id', d.promise_id, 'by_date', d.by_date) else '{}'::jsonb end,
           case when d.bucket = 'promise' then 'promise:' || d.promise_id || ':' || d.by_date || ':' || pg.profile_id
                else 'fee:' || d.request_id || ':' || d.player_id || ':' || pg.profile_id || ':' || d.bucket end
      from due d
      join public.player_guardians pg on pg.player_id = d.player_id
     where d.bucket is not null
    on conflict (dedupe_key) do nothing
    returning 1
  )
  select count(*)::integer into v_sent from queued;
  return v_sent;
end;
$function$;

CREATE OR REPLACE FUNCTION app_private.on_role_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_name  text;
  v_words text;
begin
  select coalesce(nullif(btrim(p.full_name), ''), 'Someone') into v_name from public.profiles p where p.id = new.profile_id;
  v_words := app_private.role_request_words(new.id);
  if tg_op = 'INSERT' then
    perform app_private.log_activity(new.academy_id, 'role_request.made', 'role_request', new.id, v_name,
      jsonb_build_object('kind', new.kind, 'teams', new.team_ids, 'area', new.area, 'words', v_words));
    insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, scheduled_for, dedupe_key)
    select new.academy_id, a.profile_id, 'role_request', 'A role request',
           v_name || ' asks to be ' || v_words || '. Approve or decline under Requests.',
           '/admin/requests', jsonb_build_object('role_request_id', new.id, 'kind', new.kind), now(),
           'role_request:' || new.id::text || ':' || a.profile_id::text
      from app_private.role_request_approvers(new.id) a
    on conflict (dedupe_key) do nothing;
    return new;
  end if;
  if new.status is distinct from old.status and new.status in ('approved', 'declined', 'withdrawn') then
    perform app_private.log_activity(new.academy_id, 'role_request.' || new.status::text, 'role_request', new.id, v_name,
      jsonb_build_object('kind', new.kind, 'teams', new.team_ids, 'words', v_words, 'note', new.decision_note));
    if new.status in ('approved', 'declined') then
      insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, scheduled_for, dedupe_key)
      values (new.academy_id, new.profile_id, 'role_decided',
              case when new.status = 'approved' then 'You''re in: ' || v_words else 'Your request to be ' || v_words end,
              case when new.status = 'approved' then 'Approved' else 'Not approved' end
                || case when new.decision_note is not null then ' — ' || new.decision_note else '.' end,
              case when new.status = 'approved' then '/' else '/settings/help' end,
              jsonb_build_object('role_request_id', new.id, 'kind', new.kind, 'status', new.status), now(),
              'role_decided:' || new.id::text)
      on conflict (dedupe_key) do nothing;
    end if;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.ban_person(p_academy uuid, p_reason text, p_profile uuid DEFAULT NULL::uuid, p_player uuid DEFAULT NULL::uuid, p_name text DEFAULT NULL::text, p_ends_on date DEFAULT NULL::date, p_note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_id     uuid;
  v_name   text;
  v_club   text;
  v_have   public.bans;
  v_until  text;
begin
  if auth.uid() is null or not app_private.may_ban(p_academy) then
    raise exception 'only the club''s staff, its President or Welfare officer — or the league''s — ban someone' using errcode = '42501';
  end if;
  if p_profile is null and p_player is null and nullif(btrim(coalesce(p_name, '')), '') is null then
    raise exception 'who?' using errcode = '22023';
  end if;
  if p_profile is not null and p_profile = auth.uid() then
    raise exception 'not yourself' using errcode = '22023';
  end if;
  if p_player is not null and not exists (select 1 from public.players pl where pl.id = p_player) then
    raise exception 'no such player' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'say why — the person reads it' using errcode = '22023';
  end if;
  if p_ends_on is not null and p_ends_on < (now() at time zone 'Australia/Sydney')::date then
    raise exception 'that end date has passed' using errcode = '22023';
  end if;
  if p_profile is not null or p_player is not null then
    v_have := app_private.ban_now(p_academy, p_profile, p_player);
    if v_have.id is not null then
      raise exception 'already banned%', case when v_have.ends_on is not null then ' until ' || to_char(v_have.ends_on, 'FMDD Mon') else '' end
        using errcode = '23505';
    end if;
  end if;

  v_name := coalesce(
    (select nullif(btrim(p.full_name), '') from public.profiles p where p.id = p_profile),
    (select pl.full_name from public.players pl where pl.id = p_player),
    btrim(p_name));
  select name into v_club from public.academies where id = p_academy;

  insert into public.bans (academy_id, profile_id, player_id, person_name, reason, ends_on, note, issued_by)
  values (p_academy, p_profile, p_player, case when p_profile is null and p_player is null then btrim(p_name) end,
          btrim(p_reason), p_ends_on, nullif(btrim(coalesce(p_note, '')), ''), auth.uid())
  returning id into v_id;

  perform app_private.log_activity(p_academy, 'ban.issued', 'ban', v_id, v_name,
    jsonb_build_object('reason', btrim(p_reason), 'until', p_ends_on, 'profile_id', p_profile, 'player_id', p_player));

  v_until := case when p_ends_on is not null then ' until ' || to_char(p_ends_on, 'FMDD FMMonth') else ' until further notice' end;
  insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, scheduled_for, dedupe_key)
  select p_academy, x.profile_id, 'ban',
         case when p_player is not null then v_name || ' cannot take part at ' || v_club || v_until
              else 'You cannot take part at ' || v_club || v_until end,
         btrim(p_reason) || '. No answering for games or training, no posting, no team sheet while it runs. Questions to the club''s Welfare officer.',
         '/settings/help', jsonb_build_object('ban_id', v_id), now(), 'ban:' || v_id::text || ':' || x.profile_id::text
    from (
      select p_profile as profile_id where p_profile is not null
      union
      select g.profile_id from public.player_guardians g where p_player is not null and g.player_id = p_player
    ) x
  on conflict (dedupe_key) do nothing;
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION app_private.event_checklist_items(p_event uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  e        public.events;
  v_entry  uuid;
  v_sheet  public.match_sheets;
  v_ours   boolean;
  v_lineup timestamptz;
  v_reg    boolean;
  v_score  boolean;
  tick     record;
  v_items  jsonb := '[]'::jsonb;
  v_done   boolean;
  v_label  text;
  v_href   text;
  v_hint   text;
begin
  select * into e from public.events where id = p_event;
  if e.id is null or e.type <> 'match' then return '[]'::jsonb; end if;
  v_ours := e.fixture_id is not null;
  if v_ours then
    select ce.id into v_entry from public.competition_entries ce
     where ce.competition_id = e.competition_id and ce.team_id = e.team_id limit 1;
    select * into v_sheet from public.match_sheets s where s.fixture_id = e.fixture_id and s.entry_id = v_entry;
  end if;
  select l.published_at into v_lineup from public.event_lineups l where l.event_id = p_event;
  v_reg := exists (select 1 from public.event_attendance a where a.event_id = p_event);
  v_score := e.our_score is not null or (v_sheet.id is not null and v_sheet.our_score is not null);

  for tick in
    select * from (values
      ('sheet', 1), ('lineup', 2), ('kit', 3), ('register', 4), ('score', 5)
    ) as t(item, ord) order by ord
  loop
    v_href := null; v_hint := null;
    case tick.item
      when 'sheet' then
        if v_ours then
          v_label := 'Submit the team sheet';
          v_done := v_sheet.submitted_at is not null;
          v_href := '/competitions/' || e.competition_id || '/match/' || e.fixture_id;
          v_hint := case when v_done then 'Submitted ' || to_char(v_sheet.submitted_at at time zone 'Australia/Sydney', 'FMHH12:MI am') else 'Before the sheet locks' end;
        else
          v_label := 'Submit the team sheet at the league';
          v_done := null;   -- the coach ticks it; we never reach into Dribl
          v_hint := 'A late sheet is fined. Tick it here once it is in.';
        end if;
      when 'lineup' then
        v_label := 'Publish the side';
        v_done := v_lineup is not null;
        v_hint := case when v_done then 'The families have been told' else 'Tells each selected family their spot, meet time and kit' end;
      when 'kit' then
        v_label := 'Kit, balls, bibs, first-aid bag';
        v_done := null;
      when 'register' then
        v_label := 'Mark attendance at kick-off';
        v_done := v_reg;
        v_hint := case when v_done then 'Taken' else 'Who actually came — the register opens at kick-off' end;
      when 'score' then
        v_label := 'Enter the score';
        v_done := v_score;
        v_href := case when v_ours then '/competitions/' || e.competition_id || '/match/' || e.fixture_id end;
    end case;
    v_items := v_items || jsonb_build_object(
      'item', tick.item, 'label', v_label, 'hint', v_hint, 'href', v_href,
      'auto', v_done is not null,
      'done', coalesce(v_done, exists (select 1 from public.event_checklist_ticks t where t.event_id = p_event and t.item = tick.item)),
      'ticked_by', (select pr.full_name from public.event_checklist_ticks t join public.profiles pr on pr.id = t.ticked_by where t.event_id = p_event and t.item = tick.item),
      'ticked_at', (select t.ticked_at from public.event_checklist_ticks t where t.event_id = p_event and t.item = tick.item));
  end loop;
  return v_items;
end;
$function$;

CREATE OR REPLACE FUNCTION public.take_register(p_event uuid, p_marks jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_academy uuid;
  v_team    uuid;
  v_count   integer := 0;
  v_mark    jsonb;
begin
  select academy_id, team_id into v_academy, v_team
    from public.events where id = p_event;

  if v_academy is null then
    raise exception 'no such event' using errcode = '22023';
  end if;
  if not app_private.is_academy_coach(v_academy) then
    raise exception 'only a coach can mark attendance' using errcode = '42501';
  end if;
  if jsonb_typeof(p_marks) <> 'array' then
    raise exception 'marks must be an array' using errcode = '22023';
  end if;

  for v_mark in select * from jsonb_array_elements(p_marks) loop
    -- Every child must be in this academy, and in this event's team if it has
    -- one. Without this a coach could mark a child from another squad — or,
    -- with a crafted call, another academy — into this register.
    if not exists (
      select 1 from public.players pl
       where pl.id = (v_mark->>'player_id')::uuid
         and pl.academy_id = v_academy
         and (v_team is null or pl.team_id = v_team)
    ) then
      raise exception 'player % is not in this squad', v_mark->>'player_id'
        using errcode = '42501';
    end if;

    insert into public.event_attendance (
      academy_id, event_id, player_id, status, note, marked_by
    ) values (
      v_academy, p_event,
      (v_mark->>'player_id')::uuid,
      (v_mark->>'status')::public.attendance_status,
      nullif(btrim(coalesce(v_mark->>'note', '')), ''),
      auth.uid()
    )
    on conflict (event_id, player_id) do update
      set status = excluded.status,
          note = excluded.note,
          marked_by = excluded.marked_by,
          marked_at = now(),
          updated_at = now();

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$function$;

CREATE OR REPLACE FUNCTION public.queue_accreditation_warnings()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_sent integer := 0;
  v_today date := (current_date at time zone 'utc')::date;
begin
  with due as (
    select a.id, a.academy_id, a.profile_id, a.title, a.expires_on, p.full_name,
           (a.expires_on - v_today) as days_left
      from public.staff_accreditations a
      join public.profiles p on p.id = a.profile_id
      join public.academy_members am
        on am.academy_id = a.academy_id and am.profile_id = a.profile_id
       and am.status = 'active' and am.role in ('owner', 'admin', 'coach')
     where a.expires_on <= v_today + 30
  ),
  recipients as (
    select d.*, d.profile_id as tell, true as own from due d
    union all
    select d.*, am.profile_id as tell, false as own
      from due d
      join public.academy_members am
        on am.academy_id = d.academy_id and am.status = 'active' and am.role in ('owner', 'admin')
       and am.profile_id <> d.profile_id
  ),
  fresh as (
    select r.* from recipients r
     where not exists (
       select 1 from public.notification_queue n
        where n.kind = 'accreditation_expiring'
          and n.profile_id = r.tell
          and n.payload->>'accreditation_id' = r.id::text
          and n.created_at > now() - interval '14 days'
     )
  ),
  queued as (
    insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload)
    select f.academy_id, f.tell, 'accreditation_expiring',
           case when f.own then
                  case when f.days_left < 0 then 'Your ' || f.title || ' has expired' else 'Your ' || f.title || ' is running out' end
                else
                  case when f.days_left < 0 then 'A coach''s accreditation has expired' else 'A coach''s accreditation is running out' end
           end,
           case when f.own then '' else f.full_name || ' — ' || f.title || ' ' end ||
           case when f.days_left < 0 then 'expired ' || abs(f.days_left) || case when abs(f.days_left) = 1 then ' day ago' else ' days ago' end
                when f.days_left = 0 then 'expires today'
                else 'expires in ' || f.days_left || case when f.days_left = 1 then ' day' else ' days' end end
           || case when f.own then '. Renew it and tell the club.' else '.' end,
           case when f.own then '/settings' else '/admin/clearances' end,
           jsonb_build_object('accreditation_id', f.id, 'subject_id', f.profile_id, 'expires_on', f.expires_on)
      from fresh f
    returning 1
  )
  select count(*)::integer into v_sent from queued;
  return v_sent;
end;
$function$;

CREATE OR REPLACE FUNCTION public.queue_clearance_warnings()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_sent integer := 0;
begin
  with due as (
    select c.academy_id, c.profile_id, c.expires_on, p.full_name,
           (c.expires_on - (current_date at time zone 'utc')::date) as days_left
      from public.staff_clearances c
      join public.profiles p on p.id = c.profile_id
      join public.academy_members am
        on am.academy_id = c.academy_id and am.profile_id = c.profile_id
       and am.status = 'active' and am.role in ('owner', 'admin', 'coach')
     where c.outcome in ('cleared', 'applied')
       and c.expires_on <= (current_date at time zone 'utc')::date + 60
  ),
  recipients as (
    select d.*, am.profile_id as tell
      from due d
      join public.academy_members am
        on am.academy_id = d.academy_id
       and am.status = 'active'
       and am.role in ('owner', 'admin')
  ),
  fresh as (
    select r.* from recipients r
     where not exists (
       select 1 from public.notification_queue n
        where n.kind = 'wwcc_expiring'
          and n.profile_id = r.tell
          and n.payload->>'subject_id' = r.profile_id::text
          and n.created_at > now() - interval '14 days'
     )
  ),
  queued as (
    insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload)
    select
      f.academy_id,
      f.tell,
      'wwcc_expiring',
      case when f.days_left < 0 then 'A coach''s check has expired'
           else 'A coach''s check is running out' end,
      f.full_name || ' — ' ||
      case when f.days_left < 0 then 'expired ' || abs(f.days_left) || case when abs(f.days_left) = 1 then ' day ago' else ' days ago' end
           when f.days_left = 0 then 'expires today'
           else 'expires in ' || f.days_left || case when f.days_left = 1 then ' day' else ' days' end end,
      '/admin/clearances',
      jsonb_build_object('subject_id', f.profile_id, 'expires_on', f.expires_on)
    from fresh f
    returning 1
  )
  select count(*)::integer into v_sent from queued;

  return v_sent;
end;
$function$;

CREATE OR REPLACE FUNCTION public.queue_official_rego_reminders()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_sent integer := 0;
begin
  with first_match as (
    select e.team_id, min(e.starts_at) as kick_off
      from public.events e
     where e.type = 'match'
       and e.cancelled_at is null
       and e.team_id is not null
       and e.starts_at > now()
     group by e.team_id
  ),
  -- A pending child with a game inside a fortnight, as before — and, at a club
  -- that requires PlayFootball, every pending child, weekly, game or no game (0284).
  due as (
    select pl.id as player_id, pl.academy_id, pl.full_name, fm.kick_off,
           case when fm.kick_off is null then null else greatest(0, (fm.kick_off::date - current_date)) end as days_left,
           a.name as club
      from public.players pl
      join public.academies a on a.id = pl.academy_id
      left join first_match fm on fm.team_id = pl.team_id
     where pl.official_status = 'pending'
       and (fm.kick_off <= now() + interval '14 days' or a.requires_playfootball)
  ),
  recipients as (
    select d.*, pg.profile_id as tell
      from due d
      join public.player_guardians pg on pg.player_id = d.player_id
  ),
  fresh as (
    select r.* from recipients r
     where not exists (
       select 1 from public.notification_queue n
        where n.kind = 'official_rego_pending'
          and n.profile_id = r.tell
          and n.payload->>'player_id' = r.player_id::text
          and n.created_at > now() - interval '7 days'
     )
  ),
  queued as (
    insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload)
    select
      f.academy_id,
      f.tell,
      'official_rego_pending',
      'Not yet registered with PlayFootball',
      case when f.days_left is null or f.days_left > 14
           then f.full_name || ' is PlayFootball pending at ' || f.club || '. Register them at playfootball.com.au — the club''s next import clears them for team sheets.'
           else f.full_name || ' plays ' ||
                case when f.days_left = 0 then 'today'
                     when f.days_left = 1 then 'tomorrow'
                     else 'in ' || f.days_left || case when f.days_left = 1 then ' day' else ' days' end end ||
                ' and the club has no PlayFootball registration for them. Without one they cannot take the field.' end,
      '/settings/family',
      jsonb_build_object('player_id', f.player_id, 'kick_off', f.kick_off)
    from fresh f
    returning 1
  )
  select count(*)::integer into v_sent from queued;

  return v_sent;
end;
$function$;

CREATE OR REPLACE FUNCTION public.setup_progress(p_academy uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_academy   uuid;
  a           public.academies;
  v_brand     boolean;
  v_squads    boolean;
  v_roster    boolean;
  v_programs  boolean;
  v_coaches   boolean;
  v_session   boolean;
  v_streams   boolean;
  v_committee boolean;
  v_grounds   boolean;
  v_teams     integer;
  v_covered   integer;
  v_players   integer;
  v_joined    integer;
  v_core_done boolean;
  v_steps     jsonb;
  v_done      integer;
begin
  v_academy := app_private.my_academy(p_academy);
  -- The owners and admins, and the committee that runs the club (0236:
  -- President, Secretary) — Home shows the checklist to a President's hat,
  -- and a null here read as "signed out" to the screen hook (16 Nov 2026).
  if v_academy is null or not (coalesce(app_private.is_academy_staff(v_academy), false) or coalesce(app_private.may_run_club(v_academy, 'club'), false)) then
    return null;
  end if;
  select * into a from public.academies where id = v_academy;
  -- 0287: a league has its own list — the competition, not squads and rosters.
  if a.type = 'league' then
    return app_private.league_setup_progress(v_academy);
  end if;

  v_brand    := a.logo_url is not null or lower(coalesce(a.primary_colour, '')) <> '#202842';
  v_squads   := exists (select 1 from public.teams t where t.academy_id = v_academy and t.status = 'active');
  v_roster   := exists (select 1 from public.players p where p.academy_id = v_academy);
  v_programs := exists (select 1 from public.programs p where p.academy_id = v_academy);
  v_coaches  := exists (select 1 from public.academy_members m where m.academy_id = v_academy and m.role in ('coach', 'admin') and m.status = 'active')
             or exists (select 1 from public.invites i where i.academy_id = v_academy and i.role in ('coach', 'admin'))
             or exists (select 1 from public.join_links j where j.academy_id = v_academy and j.role in ('coach', 'admin'));
  v_session  := exists (select 1 from public.events e where e.academy_id = v_academy);
  v_streams  := exists (select 1 from public.streams s where s.academy_id = v_academy);
  v_committee := exists (select 1 from public.club_roles r where r.academy_id = v_academy and r.role in ('president', 'secretary'));
  v_grounds  := exists (select 1 from public.venues v where v.academy_id = v_academy);

  -- Every squad with someone in front of it: a coach on the team, or a
  -- team manager over it.
  select count(*),
         count(*) filter (where exists (select 1 from public.team_members tm where tm.team_id = t.id and tm.role = 'coach')
                             or exists (select 1 from public.club_roles r where r.team_id = t.id and r.role = 'team_manager'))
    into v_teams, v_covered
    from public.teams t where t.academy_id = v_academy and t.status = 'active';

  -- Families in the app: players with a guardian who is an active member,
  -- or an adult who is their own.
  select count(*),
         count(*) filter (where p.profile_id is not null
                             or exists (select 1 from public.player_guardians g
                                          join public.academy_members am on am.profile_id = g.profile_id and am.academy_id = p.academy_id and am.status = 'active'
                                         where g.player_id = p.id))
    into v_players, v_joined
    from public.players p where p.academy_id = v_academy;

  v_core_done := v_brand and v_squads and v_roster and v_programs and v_coaches;
  if v_core_done and a.setup_completed_at is null then
    update public.academies set setup_completed_at = now() where id = v_academy;
    a.setup_completed_at := now();
  end if;

  v_steps := jsonb_build_array(
    jsonb_build_object('id', 'brand', 'label', 'Crest and colours', 'done', v_brand, 'href', '/start/setup#brand',
      'detail', case when v_brand then coalesce(nullif(a.primary_colour, ''), '') || case when a.logo_url is not null then ' · crest' else ' · no crest yet' end else 'Pick your colour; add the crest' end),
    jsonb_build_object('id', 'squads', 'label', 'Squads', 'done', v_squads, 'href', '/admin/teams',
      'detail', v_teams || ' active'));
  if coalesce(a.club_mode, false) then
    v_steps := v_steps || jsonb_build_object('id', 'streams', 'label', 'Streams and age groups', 'done', v_streams, 'href', '/admin/teams',
      'detail', case when v_streams then (select count(*) from public.streams s where s.academy_id = v_academy) || ' streams' else 'Juniors, Seniors, Women, Over-35s — the parts of the club, each with its age groups' end);
  end if;
  v_steps := v_steps
    || jsonb_build_object('id', 'coaches', 'label', 'Coaches', 'done', v_coaches, 'href', '/admin/invites',
      'detail', case when v_coaches then 'Invited' else 'A link or a code for each coach; they need a WWCC on file to be given a squad' end)
    || jsonb_build_object('id', 'managers', 'label', 'Someone in front of every squad', 'done', v_teams > 0 and v_covered = v_teams, 'href', '/admin/teams',
      'detail', case when v_teams = 0 then 'A coach or a team manager per squad'
                     when v_covered = v_teams then 'Every squad has a coach or a manager'
                     else (v_teams - v_covered) || ' of ' || v_teams || case when v_teams = 1 then ' squad' else ' squads' end || ' with nobody yet' end)
    || jsonb_build_object('id', 'roster', 'label', 'Roster', 'done', v_roster, 'href', '/admin/import/players',
      'detail', v_players || case when v_players = 1 then ' player' else ' players' end || ' — import a spreadsheet, or add them by hand')
    || jsonb_build_object('id', 'programs', 'label', 'Programs', 'done', v_programs, 'href', '/admin/programs',
      'detail', case when v_programs then (select count(*) from public.programs p where p.academy_id = v_academy) || ' set up' else 'The squad season, a camp, trials — what families register for' end);
  if coalesce(a.club_mode, false) then
    v_steps := v_steps || jsonb_build_object('id', 'committee', 'label', 'Committee roles', 'done', v_committee, 'href', '/admin/roles',
      'detail', case when v_committee then 'President or Secretary named' else 'President, Secretary, Registrar, Treasurer, Welfare officer' end);
  end if;
  v_steps := v_steps
    || jsonb_build_object('id', 'grounds', 'label', 'Grounds', 'done', v_grounds, 'href', '/admin/venues',
      'detail', case when v_grounds then (select count(*) from public.venues v where v.academy_id = v_academy) || ' grounds' else 'Where you play and train, and the pitches on each' end)
    || jsonb_build_object('id', 'families', 'label', 'Invite families', 'done', v_joined > 0, 'href', '/admin/teams',
      'detail', case when v_players = 0 then 'Each squad has a code and a QR for its families'
                     else v_joined || ' of ' || v_players || case when v_players = 1 then ' player has' else ' players have' end || ' a family in the app' end)
    || jsonb_build_object('id', 'session', 'label', 'First training', 'done', v_session, 'href', '/calendar',
      'detail', case when v_session then 'In the calendar' else 'Weekly training, set once' end);
  select count(*) into v_done from jsonb_array_elements(v_steps) s where (s->>'done')::boolean;

  return jsonb_build_object(
    'academy_id', v_academy,
    'name', a.name,
    'slug', a.slug,
    'primary_colour', a.primary_colour,
    'logo_url', a.logo_url,
    'started_at', a.setup_started_at,
    'completed_at', a.setup_completed_at,
    'minutes', round(extract(epoch from (coalesce(a.setup_completed_at, now()) - a.setup_started_at)) / 60),
    'grandfathered', a.setup_completed_at is not null and a.setup_completed_at <= a.setup_started_at + interval '1 minute',
    'steps', v_steps,
    'done', v_done,
    'total', jsonb_array_length(v_steps),
    'type', a.type::text,
    'complete', v_core_done);
end;
$function$;

CREATE OR REPLACE FUNCTION public.nominate_entry(p_entry uuid, p_division text, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  e     public.competition_entries;
  v_who uuid;
  v_n   integer;
begin
  select * into e from public.competition_entries where id = p_entry;
  if e.id is null or not coalesce(app_private.can_manage_entry(p_entry), false) then
    raise exception 'only the club nominates its team' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_division, ''))) = 0 then
    raise exception 'propose a division' using errcode = '22023';
  end if;
  select count(*) into v_n from public.entry_squads s where s.entry_id = p_entry;
  if v_n = 0 then
    raise exception 'put the squad together first — a nomination locks it' using errcode = '22023';
  end if;
  update public.competition_entries
     set proposed_division = btrim(p_division), nomination_note = nullif(btrim(coalesce(p_note, '')), ''),
         nominated_at = now(), squad_locked_at = coalesce(squad_locked_at, now())
   where id = p_entry;
  for v_who in select * from app_private.area_holders(e.competition_id, 'competition') loop
    insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, dedupe_key)
    select c.organiser_id, v_who, 'nomination',
           e.display_name || ' nominated for ' || btrim(p_division),
           v_n || case when v_n = 1 then ' player' else ' players' end || ', squad locked' || coalesce(' — ' || nullif(btrim(coalesce(p_note, '')), ''), ''),
           '/competitions/' || e.competition_id || '?tab=clubs',
           jsonb_build_object('entry_id', p_entry),
           'nom-' || p_entry || '-' || v_who || '-' || extract(epoch from now())::bigint
      from public.competitions c where c.id = e.competition_id
    on conflict (dedupe_key) do nothing;
  end loop;
end;
$function$;

CREATE OR REPLACE FUNCTION public.teams_refuse_delete_with_history()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_players integer; v_games integer; v_members integer; v_money integer; v_entries integer;
begin
  -- The service role: a script or an operator, never a person in the app.
  if coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '') = 'service_role' then
    return old;
  end if;
  select count(*) into v_players from public.players where team_id = old.id;
  select count(*) into v_games from public.events where team_id = old.id;
  select count(*) into v_members from public.team_members where team_id = old.id;
  select count(*) into v_money from public.payments pm join public.payment_requests pr on pr.id = pm.request_id where pr.team_id = old.id;
  select count(*) into v_entries from public.competition_entries where team_id = old.id;
  if v_players + v_games + v_members + v_money + v_entries > 0 then
    raise exception 'This squad has % on record — end its season instead (Admin → Teams → End the season); nothing is lost. A squad can only be deleted while it is empty.',
      concat_ws(', ',
        case when v_players > 0 then v_players || case when v_players = 1 then ' player' else ' players' end end,
        case when v_games > 0 then v_games || case when v_games = 1 then ' game' else ' games' end end,
        case when v_members > 0 then v_members || case when v_members = 1 then ' member' else ' members' end end,
        case when v_money > 0 then v_money || ' payments' end,
        case when v_entries > 0 then v_entries || ' competition entries' end)
      using errcode = '23503';
  end if;
  return old;
end;
$function$;
