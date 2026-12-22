-- 0373: one compliance dashboard for the committee (hiro item 12; switch
-- `compliance`).
--
-- hiro: "Compliance dashboard: WWCC and coaching licences, expiring and
-- missing flagged, reminders sent."
--
-- What was there, and stays EXACTLY as it is (safeguarding is never behind a
-- switch): `staff_clearances` (0120, 0169–0170) and the Checks screen
-- (`clearance_board`, `record_clearance`), `staff_accreditations` (0253,
-- `accreditation_board`), and the two crons that tell the club's owners and
-- admins when a check or a certificate is running out
-- (`queue_clearance_warnings`, `queue_accreditation_warnings`).
--
-- What this adds — the dashboard only, behind the switch:
--
--   · `compliance_dashboard(club)` — every person who needs a check, by
--     team and role, each in one state: current, expiring within 30 days,
--     expiring within 60, expired, missing, not yet verified (an
--     application lodged, or a number the register did not find), barred.
--     Coaching licences the same way (missing = a coach with none on file),
--     where the club has added Coaching certificates.
--   · `compliance_remind(club, person, what)` and
--     `compliance_remind_all(club, what, states)` — a reminder to the PERSON
--     through the queue the crons already write (the same two notification
--     kinds, so nothing new can be muted or mis-routed), once a day a person
--     at most, and `compliance_reminders` records who was reminded, of
--     what, when and by whom.
--   · `compliance_export(club)` — the same people as rows for the
--     association's spreadsheet.
--
-- Who: the club's owners and admins, the President and the Secretary (the
-- 'club' area) and the Welfare officer. Nobody else, and no other club.
-- A check's NUMBER is in the export for those same people (it is what an
-- association asks for) and never on the dashboard itself.

create table if not exists public.compliance_reminders (
  id         uuid primary key default gen_random_uuid(),
  academy_id uuid not null references public.academies(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  what       text not null check (what in ('wwcc', 'licence')),
  sent_by    uuid references public.profiles(id) on delete set null,
  sent_at    timestamptz not null default now()
);
create index if not exists compliance_reminders_person_idx on public.compliance_reminders (academy_id, profile_id, what, sent_at desc);

-- Closed to every browser, and saying so (test-rls 249).
alter table public.compliance_reminders enable row level security;
revoke all on public.compliance_reminders from public, anon, authenticated;
drop policy if exists compliance_reminders_server_only on public.compliance_reminders;
create policy compliance_reminders_server_only on public.compliance_reminders
  as restrictive for all to anon, authenticated using (false) with check (false);

/** The committee: owners, admins, the President, the Secretary, the Welfare officer. */
create or replace function app_private.may_see_compliance(p_academy uuid)
returns boolean
language plpgsql stable security definer set search_path = public as $fn$
begin
  return auth.uid() is not null
     and (coalesce(app_private.is_academy_staff(p_academy), false)
       or coalesce(app_private.may_run_club(p_academy, 'club'), false)
       or coalesce(app_private.may_run_club(p_academy, 'welfare'), false));
end;
$fn$;
revoke execute on function app_private.may_see_compliance(uuid) from public, anon;

/**
 * Everyone at a club who needs a check: a staff hat (owner, admin, coach),
 * a place in front of a team (its coach), or a committee role. One row a
 * person, with the roles and teams as words, the state of their Working
 * With Children Check, their coaching licences, and when they were last
 * reminded of each.
 */
create or replace function app_private.compliance_people(p_academy uuid)
returns table (
  profile_id uuid, full_name text, roles text[], teams text[], team_ids uuid[], is_coach boolean,
  wwcc_state text, wwcc_kind text, wwcc_number text, wwcc_expires_on date, wwcc_days_left integer,
  wwcc_verified_at timestamptz, wwcc_verified_by text,
  licences jsonb, licence_state text,
  reminded_wwcc timestamptz, reminded_licence timestamptz
)
language sql stable security definer set search_path = public as $fn$
  with today as (select (now() at time zone coalesce((select a.timezone from public.academies a where a.id = p_academy), 'Australia/Sydney'))::date as d),
  who as (
    select am.profile_id
      from public.academy_members am
     where am.academy_id = p_academy and am.status = 'active'
       and (am.role in ('owner', 'admin', 'coach') or am.roles && array['owner', 'admin', 'coach']::public.academy_role[])
    union
    select tm.profile_id
      from public.team_members tm
      join public.teams t on t.id = tm.team_id and t.status = 'active'
      join public.academy_members am on am.academy_id = tm.academy_id and am.profile_id = tm.profile_id and am.status = 'active'
     where tm.academy_id = p_academy and tm.role = 'coach'
    union
    select cr.profile_id
      from public.club_roles cr
      join public.academy_members am on am.academy_id = cr.academy_id and am.profile_id = cr.profile_id and am.status = 'active'
     where cr.academy_id = p_academy
  ),
  person as (
    select w.profile_id, p.full_name,
           (select am.roles from public.academy_members am where am.academy_id = p_academy and am.profile_id = w.profile_id) as hats,
           (select array_agg(distinct cr.role::text) from public.club_roles cr where cr.academy_id = p_academy and cr.profile_id = w.profile_id) as seats,
           (select array_agg(t.name order by t.name) from (
              select distinct t.id, t.name
                from public.teams t
               where t.academy_id = p_academy and t.status = 'active'
                 and (exists (select 1 from public.team_members tm where tm.team_id = t.id and tm.profile_id = w.profile_id and tm.role = 'coach')
                   or exists (select 1 from public.club_roles cr where cr.team_id = t.id and cr.profile_id = w.profile_id))) t) as teams,
           (select array_agg(t.id) from (
              select distinct t.id
                from public.teams t
               where t.academy_id = p_academy and t.status = 'active'
                 and (exists (select 1 from public.team_members tm where tm.team_id = t.id and tm.profile_id = w.profile_id and tm.role = 'coach')
                   or exists (select 1 from public.club_roles cr where cr.team_id = t.id and cr.profile_id = w.profile_id))) t) as team_ids
      from who w
      join public.profiles p on p.id = w.profile_id
  )
  select
    x.profile_id, x.full_name,
    -- The roles as a committee says them, the strongest first.
    array(
      select r.label from (values
        (1, 'owner', 'Owner'), (2, 'admin', 'Admin'), (3, 'president', 'President'), (4, 'secretary', 'Secretary'),
        (5, 'treasurer', 'Treasurer'), (6, 'registrar', 'Registrar'), (7, 'welfare_officer', 'Welfare officer'),
        (8, 'coordinator', 'Coordinator'), (9, 'volunteer_coordinator', 'Volunteer coordinator'),
        (10, 'coach', 'Coach'), (11, 'team_manager', 'Team manager')) as r(ord, key, label)
       where r.key = any (coalesce(x.hats::text[], '{}') || coalesce(x.seats, '{}'))
          or (r.key = 'coach' and exists (select 1 from public.team_members tm join public.teams t on t.id = tm.team_id and t.status = 'active'
                                           where tm.academy_id = p_academy and tm.profile_id = x.profile_id and tm.role = 'coach'))
       order by r.ord),
    coalesce(x.teams, '{}'), coalesce(x.team_ids, '{}'),
    ('coach' = any (coalesce(x.hats::text[], '{}'))
      or exists (select 1 from public.team_members tm join public.teams t on t.id = tm.team_id and t.status = 'active'
                  where tm.academy_id = p_academy and tm.profile_id = x.profile_id and tm.role = 'coach')),
    case
      when c.id is null then 'missing'
      when c.outcome::text = 'barred' then 'barred'
      when c.expires_on < (select d from today) then 'expired'
      when c.outcome::text in ('applied', 'not_found') then 'unverified'
      when c.expires_on < (select d from today) + 30 then 'expiring_30'
      when c.expires_on < (select d from today) + 60 then 'expiring_60'
      else 'current'
    end,
    c.kind::text, c.number, c.expires_on,
    case when c.id is null then null else c.expires_on - (select d from today) end,
    c.verified_at,
    (select v.full_name from public.profiles v where v.id = c.verified_by),
    coalesce(l.list, '[]'::jsonb),
    case
      when l.n is null or l.n = 0 then 'missing'
      when l.soonest < (select d from today) then 'expired'
      when l.soonest < (select d from today) + 30 then 'expiring_30'
      when l.soonest < (select d from today) + 60 then 'expiring_60'
      else 'current'
    end,
    (select max(r.sent_at) from public.compliance_reminders r where r.academy_id = p_academy and r.profile_id = x.profile_id and r.what = 'wwcc'),
    (select max(r.sent_at) from public.compliance_reminders r where r.academy_id = p_academy and r.profile_id = x.profile_id and r.what = 'licence')
  from person x
  left join public.staff_clearances c on c.academy_id = p_academy and c.profile_id = x.profile_id
  left join lateral (
    select count(*) as n, min(a.expires_on) as soonest,
           jsonb_agg(jsonb_build_object(
             'title', a.title, 'expires_on', a.expires_on, 'days_left', a.expires_on - (select d from today),
             'state', case when a.expires_on < (select d from today) then 'expired'
                           when a.expires_on < (select d from today) + 30 then 'expiring_30'
                           when a.expires_on < (select d from today) + 60 then 'expiring_60'
                           else 'current' end) order by a.expires_on) as list
      from public.staff_accreditations a
     where a.academy_id = p_academy and a.profile_id = x.profile_id) l on true;
$fn$;
revoke execute on function app_private.compliance_people(uuid) from public, anon, authenticated;

create or replace function public.compliance_dashboard(p_academy uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_licences boolean;
begin
  if not app_private.feature_on(p_academy, 'compliance') or not app_private.may_see_compliance(p_academy) then
    return null;
  end if;
  v_licences := app_private.feature_on(p_academy, 'accreditations');
  return (
    with people as (select * from app_private.compliance_people(p_academy))
    select jsonb_build_object(
      'licences_on', v_licences,
      'people_count', (select count(*) from people),
      'wwcc', (select jsonb_build_object(
                 'current', count(*) filter (where wwcc_state = 'current'),
                 'expiring_30', count(*) filter (where wwcc_state = 'expiring_30'),
                 'expiring_60', count(*) filter (where wwcc_state = 'expiring_60'),
                 'expired', count(*) filter (where wwcc_state = 'expired'),
                 'missing', count(*) filter (where wwcc_state = 'missing'),
                 'unverified', count(*) filter (where wwcc_state = 'unverified'),
                 'barred', count(*) filter (where wwcc_state = 'barred')) from people),
      'licences', case when v_licences then (select jsonb_build_object(
                 'current', count(*) filter (where licence_state = 'current'),
                 'expiring_30', count(*) filter (where licence_state = 'expiring_30'),
                 'expiring_60', count(*) filter (where licence_state = 'expiring_60'),
                 'expired', count(*) filter (where licence_state = 'expired'),
                 'missing', count(*) filter (where licence_state = 'missing')) from people where is_coach) end,
      'people', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'profile_id', p.profile_id, 'name', p.full_name, 'roles', to_jsonb(p.roles), 'teams', to_jsonb(p.teams),
                 'team_ids', to_jsonb(p.team_ids), 'is_coach', p.is_coach, 'me', p.profile_id = auth.uid(),
                 'wwcc', jsonb_build_object('state', p.wwcc_state, 'exemption', p.wwcc_kind = 'exemption', 'expires_on', p.wwcc_expires_on,
                                            'days_left', p.wwcc_days_left, 'verified_at', p.wwcc_verified_at, 'reminded_at', p.reminded_wwcc),
                 'licence', case when v_licences and p.is_coach then jsonb_build_object('state', p.licence_state, 'list', p.licences, 'reminded_at', p.reminded_licence) end)
                 order by case p.wwcc_state when 'barred' then 0 when 'missing' then 1 when 'expired' then 2 when 'unverified' then 3
                                            when 'expiring_30' then 4 when 'expiring_60' then 5 else 6 end,
                          p.full_name)
          from people p), '[]'::jsonb),
      'teams', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', t.id, 'name', t.name, 'age_group', t.age_group,
                 'people', (select count(*) from people p where t.id = any (p.team_ids)),
                 'problems', (select count(*) from people p where t.id = any (p.team_ids) and p.wwcc_state in ('barred', 'missing', 'expired', 'unverified')))
                 order by t.name)
          from public.teams t
         where t.academy_id = p_academy and t.status = 'active'), '[]'::jsonb)
    )
  );
end;
$fn$;
revoke execute on function public.compliance_dashboard(uuid) from public, anon;
grant execute on function public.compliance_dashboard(uuid) to authenticated;

/** The words of a reminder to a person, by what it is about and where it stands. */
create or replace function app_private.compliance_words(p_what text, p_state text, p_days integer, p_club text)
returns table (title text, body text)
language sql immutable set search_path = public as $fn$
  select
    case when p_what = 'wwcc' then
           case p_state when 'missing' then 'Your Working With Children Check is needed'
                        when 'expired' then 'Your Working With Children Check has expired'
                        when 'unverified' then 'Your Working With Children Check is not verified yet'
                        else 'Your Working With Children Check is running out' end
         else
           case p_state when 'missing' then 'Your coaching certificate is needed'
                        when 'expired' then 'Your coaching certificate has expired'
                        else 'Your coaching certificate is running out' end
    end,
    case when p_what = 'wwcc' then
           case p_state when 'missing' then p_club || ' has no check on file for you. Give the club your number and its expiry so it can be verified.'
                        when 'expired' then 'Renew it with the Office of the Children''s Guardian, then give ' || p_club || ' the new expiry.'
                        when 'unverified' then p_club || ' could not verify it yet. Check the number and the expiry with the club.'
                        else 'It expires in ' || greatest(coalesce(p_days, 0), 0) || case when p_days = 1 then ' day' else ' days' end || '. Renew it and tell ' || p_club || '.' end
         else
           case p_state when 'missing' then p_club || ' has no coaching certificate on file for you. Tell the club which course you hold and when it expires.'
                        when 'expired' then 'Renew it and tell ' || p_club || ' the new date.'
                        else 'It expires in ' || greatest(coalesce(p_days, 0), 0) || case when p_days = 1 then ' day' else ' days' end || '. Renew it and tell ' || p_club || '.' end
    end;
$fn$;
revoke execute on function app_private.compliance_words(text, text, integer, text) from public, anon;

/**
 * Remind one person, now. Through the queue the crons write, with their own
 * two kinds; once a day a person for each thing at most; recorded. Returns
 * what happened: 'sent', 'today' (already reminded in the last day) or
 * 'fine' (nothing to remind them of).
 */
create or replace function app_private.compliance_send(p_academy uuid, p_profile uuid, p_what text)
returns text
language plpgsql security definer set search_path = public as $fn$
declare
  v       record;
  v_state text;
  v_days  integer;
  v_club  text;
  v_words record;
begin
  select * into v from app_private.compliance_people(p_academy) where profile_id = p_profile;
  if v.profile_id is null then
    return 'fine';
  end if;
  if p_what = 'wwcc' then
    v_state := v.wwcc_state;
    v_days := v.wwcc_days_left;
  else
    if not v.is_coach then
      return 'fine';
    end if;
    v_state := v.licence_state;
    v_days := (select min((l->>'days_left')::integer) from jsonb_array_elements(v.licences) l);
  end if;
  -- Nobody is reminded of a check that is in order, and a barred person is a conversation, not a notification.
  if v_state in ('current', 'barred') then
    return 'fine';
  end if;
  if exists (select 1 from public.compliance_reminders r
              where r.academy_id = p_academy and r.profile_id = p_profile and r.what = p_what and r.sent_at > now() - interval '1 day') then
    return 'today';
  end if;
  select name into v_club from public.academies where id = p_academy;
  select * into v_words from app_private.compliance_words(p_what, v_state, v_days, v_club);
  insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload)
  values (p_academy, p_profile, case when p_what = 'wwcc' then 'wwcc_expiring' else 'accreditation_expiring' end,
          v_words.title, v_words.body, '/settings',
          jsonb_build_object('subject_id', p_profile, 'reminder', true, 'state', v_state));
  insert into public.compliance_reminders (academy_id, profile_id, what, sent_by) values (p_academy, p_profile, p_what, auth.uid());
  return 'sent';
end;
$fn$;
revoke execute on function app_private.compliance_send(uuid, uuid, text) from public, anon, authenticated;

create or replace function public.compliance_remind(p_academy uuid, p_profile uuid, p_what text default 'wwcc')
returns jsonb
language plpgsql security definer set search_path = public as $fn$
declare
  v_result text;
begin
  if not app_private.may_see_compliance(p_academy) then
    raise exception 'not authorised' using errcode = '42501';
  end if;
  if not app_private.feature_on(p_academy, 'compliance') then
    raise exception 'Add the Compliance dashboard first (More → Add features).' using errcode = '42501';
  end if;
  if p_what not in ('wwcc', 'licence') or (p_what = 'licence' and not app_private.feature_on(p_academy, 'accreditations')) then
    raise exception 'That is not something to remind about.' using errcode = '22023';
  end if;
  v_result := app_private.compliance_send(p_academy, p_profile, p_what);
  return jsonb_build_object('result', v_result,
    'reminded_at', (select max(r.sent_at) from public.compliance_reminders r where r.academy_id = p_academy and r.profile_id = p_profile and r.what = p_what));
end;
$fn$;
revoke execute on function public.compliance_remind(uuid, uuid, text) from public, anon;
grant execute on function public.compliance_remind(uuid, uuid, text) to authenticated;

/**
 * Remind everyone in the states given (default: missing). Returns how many
 * were sent and how many had already been reminded today.
 */
create or replace function public.compliance_remind_all(p_academy uuid, p_what text default 'wwcc', p_states text[] default array['missing'])
returns jsonb
language plpgsql security definer set search_path = public as $fn$
declare
  r        record;
  v_sent   integer := 0;
  v_today  integer := 0;
  v_result text;
begin
  if not app_private.may_see_compliance(p_academy) then
    raise exception 'not authorised' using errcode = '42501';
  end if;
  if not app_private.feature_on(p_academy, 'compliance') then
    raise exception 'Add the Compliance dashboard first (More → Add features).' using errcode = '42501';
  end if;
  if p_what not in ('wwcc', 'licence') or (p_what = 'licence' and not app_private.feature_on(p_academy, 'accreditations')) then
    raise exception 'That is not something to remind about.' using errcode = '22023';
  end if;
  for r in
    select p.profile_id from app_private.compliance_people(p_academy) p
     where case when p_what = 'wwcc' then p.wwcc_state else p.licence_state end = any (coalesce(p_states, array['missing']))
       and (p_what = 'wwcc' or p.is_coach)
  loop
    v_result := app_private.compliance_send(p_academy, r.profile_id, p_what);
    if v_result = 'sent' then v_sent := v_sent + 1; elsif v_result = 'today' then v_today := v_today + 1; end if;
  end loop;
  return jsonb_build_object('sent', v_sent, 'already_today', v_today);
end;
$fn$;
revoke execute on function public.compliance_remind_all(uuid, text, text[]) from public, anon;
grant execute on function public.compliance_remind_all(uuid, text, text[]) to authenticated;

/** The same people as rows, for the association's spreadsheet. The check's number is here and nowhere else. */
create or replace function public.compliance_export(p_academy uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
begin
  if not app_private.may_see_compliance(p_academy) then
    raise exception 'not authorised' using errcode = '42501';
  end if;
  if not app_private.feature_on(p_academy, 'compliance') then
    raise exception 'Add the Compliance dashboard first (More → Add features).' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'club', (select name from public.academies where id = p_academy),
    'licences_on', app_private.feature_on(p_academy, 'accreditations'),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', p.full_name, 'roles', array_to_string(p.roles, ', '), 'teams', array_to_string(p.teams, ', '),
               'wwcc_state', p.wwcc_state, 'wwcc_kind', p.wwcc_kind, 'wwcc_number', p.wwcc_number, 'wwcc_expires_on', p.wwcc_expires_on,
               'wwcc_verified_on', (p.wwcc_verified_at at time zone 'Australia/Sydney')::date, 'wwcc_verified_by', p.wwcc_verified_by,
               'is_coach', p.is_coach, 'licence_state', p.licence_state,
               'licences', (select string_agg((l->>'title') || ' (expires ' || (l->>'expires_on') || ')', '; ') from jsonb_array_elements(p.licences) l),
               'reminded_wwcc', (p.reminded_wwcc at time zone 'Australia/Sydney')::date,
               'reminded_licence', (p.reminded_licence at time zone 'Australia/Sydney')::date)
               order by p.full_name)
        from app_private.compliance_people(p_academy) p), '[]'::jsonb)
  );
end;
$fn$;
revoke execute on function public.compliance_export(uuid) from public, anon;
grant execute on function public.compliance_export(uuid) to authenticated;
