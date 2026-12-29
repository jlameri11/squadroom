-- test-rls.sql — proves tenant isolation and the permission model.
--
-- Run against a seeded dev database:
--   psql "$SUPABASE_DB_URL" -f scripts/test-rls.sql
--
-- It impersonates real users by setting request.jwt.claims and switching to
-- the `authenticated` role — exactly what PostgREST does for a logged-in
-- request. Table owners bypass RLS, so without that role switch this test
-- would prove nothing at all.
--
-- Every check writes a row. Any FAIL in the output is a real defect.

create temp table if not exists rls_results(n int, check_name text, result text);
grant insert, select on rls_results to authenticated;
truncate rls_results;

do $$
declare
  ACAD_A   constant uuid := '00000000-0000-0000-0000-0000000a0001'; -- NRIFA
  ACAD_B   constant uuid := '00000000-0000-0000-0000-0000000a0002'; -- Ravens FC
  COACH    constant uuid := '00000000-0000-0000-0000-0000000000a1'; -- owner
  MARCUS   constant uuid := '00000000-0000-0000-0000-0000000000a2'; -- coach
  PARENT   constant uuid := '00000000-0000-0000-0000-0000000000b1'; -- U8 parent
  OUTSIDER constant uuid := '00000000-0000-0000-0000-0000000000c2'; -- other tenant
  ANNO     constant uuid := '00000000-0000-0000-0000-00000000c001';
  v_u8 uuid; v_rv uuid; n int; b bool; b2 bool; foreign_rows int;
  v_lent_spl bool := false;
  v_kid uuid; v_g1 uuid; v_g2 uuid; v_ev114 uuid; v_grid jsonb; v_going int; v_maybe int; v_total int; v_roster int;
  v_ev uuid; v_ev_total int; v_msg uuid; v_comp uuid;
begin
  -- For checks 44–45. Read here, before any role switch, so it is a real id.
  select id into v_comp from public.competitions limit 1;
  -- 16 Nov 2026: Joey (COACH) owns NRIFA only — the League organiser account owns the
  -- Sydney Premier League (scripts/demo-spl-ownership.mjs). The league checks below were
  -- written when one account owned both, so for this run the account is lent the SPL's
  -- owner seat, and gives it back at the end.
  if exists (select 1 from public.academies where id = '00000000-0000-0000-0000-0000000a0003')
     and not exists (select 1 from public.academy_members where academy_id = '00000000-0000-0000-0000-0000000a0003' and profile_id = COACH) then
    insert into public.academy_members (academy_id, profile_id, role, roles, status, invited_by)
    values ('00000000-0000-0000-0000-0000000a0003', COACH, 'owner', array['owner']::public.academy_role[], 'active', null);
    v_lent_spl := true;
  end if;
  -- 1 Dec 2026 (0321): a feature outside the core is on only once added, in the
  -- database's own gates too. The checks below were written when every feature
  -- was on, so for this run the demo organisations are lent every feature, and
  -- give back what they were lent at the end. 310 looks first, at the bare club.
  create temp table if not exists rls_extras_lent(academy_id uuid, feature text);
  truncate rls_extras_lent;
  declare r310 text; v_bare boolean; v_core boolean; v_ride_off boolean; v_ride_on boolean; v_listed boolean;
  begin
    begin
      delete from public.academy_extras where academy_id = ACAD_A;
      v_bare := app_private.feature_on(ACAD_A, 'sponsors') or app_private.feature_on(ACAD_A, 'polls') or app_private.feature_on(ACAD_A, 'team_creator');
      v_core := app_private.feature_on(ACAD_A, 'registrations_csv');
      v_ride_off := app_private.feature_on(ACAD_A, 'blue_cards') or app_private.feature_on(ACAD_A, 'helpers');
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'discipline'), (ACAD_A, 'rosters');
      v_ride_on := app_private.feature_on(ACAD_A, 'blue_cards') and app_private.feature_on(ACAD_A, 'bans')
               and app_private.feature_on(ACAD_A, 'helpers') and app_private.feature_on(ACAD_A, 'duty_roster');
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_listed := 'sponsors' = any (public.features_off(ACAD_A)) and not ('blue_cards' = any (public.features_off(ACAD_A)));
      execute 'reset role';
      r310 := case when not v_bare and v_core and not v_ride_off and v_ride_on and v_listed then 'PASS'
                   else 'FAIL (bare club on '||v_bare||', core on '||v_core||', rides off '||(not v_ride_off)||', rides on '||v_ride_on||', old list '||v_listed||')' end;
      raise exception 'rls-probe-rollback';
    exception when others then
      if sqlerrm <> 'rls-probe-rollback' then r310 := coalesce(r310, 'FAIL (stopped: '||sqlerrm||')'); end if;
    end;
    execute 'reset role';
    insert into rls_results values (310, 'a club that added nothing has nothing outside the core, in the database''s own gate; an old switch follows the lean feature it rides with (0321)', r310);
  end;
  -- 0322: two-step, once required, is not switched off by the owner's own update.
  declare r311 text; v_rows int; v_still boolean; v_on_ok boolean;
  begin
    begin
      update public.academies set two_step_required = true where id = ACAD_A;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      update public.academies set two_step_required = false where id = ACAD_A;
      get diagnostics v_rows = row_count;
      execute 'reset role';
      select two_step_required into v_still from public.academies where id = ACAD_A;
      update public.academies set two_step_required = false where id = ACAD_B;
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      update public.academies set two_step_required = true where id = ACAD_B;
      execute 'reset role';
      select two_step_required into v_on_ok from public.academies where id = ACAD_B;
      r311 := case when v_rows = 1 and v_still then 'PASS'
                   else 'FAIL (the owner''s update reached '||v_rows||' row, still required '||coalesce(v_still::text,'null')||')' end;
      raise exception 'rls-probe-rollback';
    exception when others then
      if sqlerrm <> 'rls-probe-rollback' then r311 := coalesce(r311, 'FAIL (stopped: '||sqlerrm||')'); end if;
    end;
    execute 'reset role';
    insert into rls_results values (311, 'an owner''s own update cannot take the two-step requirement off their club (0322)', r311);
  end;
  with lent as (
    insert into public.academy_extras (academy_id, feature)
    select a.id, k from public.academies a
     cross join unnest(array['kit','sponsors','rosters','programs','club_health','activity','discipline','referees','referee_pay',
       'past_seasons','head_to_head','venues','imports','game_day','match_photos','match_video','player_of_match','development',
       'polls','scheduled_messages','scan','active_kids','card_fee_passthrough','find_a_club','role_requests','accreditations',
       'team_creator','fixture_flowing','ladder_breakdown','respect_marks']) k
     where a.id in (ACAD_A, ACAD_B, '00000000-0000-0000-0000-0000000a0003')
    on conflict do nothing
    returning academy_id, feature)
  insert into rls_extras_lent select academy_id, feature from lent;
  select id into v_u8 from public.channels where team_id = '00000000-0000-0000-0000-0000000d0008' and type='team';
  select id into v_rv from public.channels where team_id = '00000000-0000-0000-0000-0000000d0099' and type='team';

  -- Check 22 needs a fixture that HAS a register, and it used to name one by
  -- id. That id was a seeded event, the event was deleted at some point in a
  -- demo, and the check then failed reporting 0 of an expected 5 — which
  -- reads exactly like a coach losing sight of their own team sheet. A
  -- policy test must fail for policy reasons only.
  --
  -- So the fixture is chosen, and the truth is read HERE, before any role
  -- switch, where RLS is bypassed and the count is the real one.
  select r.event_id, count(*) into v_ev, v_ev_total
    from public.event_rsvps r
    join public.events e on e.id = r.event_id
   where e.academy_id = ACAD_A
     and e.team_id = '00000000-0000-0000-0000-0000000d0008'
   group by r.event_id
   order by count(*) desc, r.event_id
   limit 1;

  select id into v_msg from public.messages
   where channel_id = v_u8 and status = 'published'
   order by created_at limit 1;

  -- ======================= tenant isolation, reads =======================
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';

  select count(*) into n from public.academies where id = ACAD_B;
  insert into rls_results values (1,'academy B invisible', case when n=0 then 'PASS' else 'FAIL ('||n||')' end);

  select count(*) into n from public.messages where academy_id = ACAD_B;
  insert into rls_results values (2,'academy B messages unreadable', case when n=0 then 'PASS' else 'FAIL ('||n||')' end);

  select count(*) into n from public.channels where academy_id = ACAD_B;
  insert into rls_results values (3,'academy B channels invisible', case when n=0 then 'PASS' else 'FAIL ('||n||')' end);

  select count(*) into n from public.players where academy_id = ACAD_B;
  insert into rls_results values (4,'academy B players invisible', case when n=0 then 'PASS' else 'FAIL ('||n||')' end);

  select count(*) into n from public.events where academy_id = ACAD_B;
  insert into rls_results values (5,'academy B events invisible', case when n=0 then 'PASS' else 'FAIL ('||n||')' end);

  select count(*) into n from public.messages where channel_id = v_u8;
  insert into rls_results values (6,'own team channel readable', case when n>=5 then 'PASS ('||n||')' else 'FAIL ('||n||')' end);

  -- ======================= asymmetric visibility =======================
  select count(*) into n from public.event_rsvps where profile_id <> PARENT;
  insert into rls_results values (7,'parent sees no one else''s RSVP', case when n=0 then 'PASS' else 'FAIL ('||n||')' end);

  -- Count-free assertion: whatever is visible must belong to me.
  select count(*) into foreign_rows from public.message_reactions where profile_id <> PARENT;
  insert into rls_results values (8,'parent sees no one else''s reaction identity',
    case when foreign_rows=0 then 'PASS' else 'FAIL ('||foreign_rows||' foreign rows)' end);

  select reaction_count into n from public.reaction_counts(array[ANNO]) where emoji='👍';
  insert into rls_results values (9,'reaction counts are complete', case when n=3 then 'PASS (3)' else 'FAIL ('||coalesce(n::text,'null')||')' end);

  b:=false; begin perform * from public.get_reaction_voters(ANNO,'👍'); exception when others then b:=true; end;
  insert into rls_results values (10,'parent denied voter names', case when b then 'PASS' else 'FAIL' end);

  select count(*) into n from public.member_directory(ACAD_A) where role='parent' and phone is not null;
  insert into rls_results values (11,'parent phone numbers withheld', case when n=0 then 'PASS' else 'FAIL ('||n||' exposed)' end);

  b:=false;
  begin execute 'select phone from public.profiles where id='''||MARCUS||'''::uuid';
  exception when others then b:=true; end;
  insert into rls_results values (12,'profiles.phone unreachable directly', case when b then 'PASS' else 'FAIL' end);

  -- ======================= tenant isolation, writes =======================
  b:=false;
  begin
    insert into public.messages (academy_id, channel_id, sender_id, body)
    values (ACAD_B, v_rv, PARENT, 'cross-tenant write');
  exception when others then b:=true; end;
  insert into rls_results values (13,'cross-tenant write refused', case when b then 'PASS' else 'FAIL' end);

  b:=false;
  begin
    insert into public.messages (academy_id, channel_id, sender_id, body, is_announcement)
    values (ACAD_A, v_u8, PARENT, 'fake', true);
  exception when others then b:=true; end;
  insert into rls_results values (14,'parent cannot post announcement', case when b then 'PASS' else 'FAIL' end);

  b:=false;
  begin
    insert into public.channel_members (academy_id, channel_id, profile_id) values (ACAD_A, v_u8, MARCUS);
  exception when others then b:=true; end;
  insert into rls_results values (15,'parent cannot add channel members', case when b then 'PASS' else 'FAIL' end);

  execute 'reset role';

  -- ======================= posting modes =======================
  perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  update public.channels set posting_mode='hosts_only' where id=v_u8;
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';

  b:=false;
  begin insert into public.messages (academy_id, channel_id, sender_id, body)
        values (ACAD_A, v_u8, PARENT, 'blocked by hosts_only');
  exception when others then b:=true; end;
  insert into rls_results values (16,'hosts_only blocks parent posts', case when b then 'PASS' else 'FAIL' end);

  b:=true;
  begin insert into public.message_reactions (academy_id, message_id, profile_id, emoji)
        values (ACAD_A, ANNO, PARENT, '🎉');
  exception when others then b:=false; end;
  insert into rls_results values (17,'reactions still work in hosts_only', case when b then 'PASS' else 'FAIL' end);

  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  update public.channels set posting_mode='replies_only' where id=v_u8;
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';

  b:=false;
  begin insert into public.messages (academy_id, channel_id, sender_id, body)
        values (ACAD_A, v_u8, PARENT, 'new thread');
  exception when others then b:=true; end;
  insert into rls_results values (18,'replies_only blocks new threads', case when b then 'PASS' else 'FAIL' end);

  b:=true;
  begin insert into public.messages (academy_id, channel_id, sender_id, body, reply_to_id)
        values (ACAD_A, v_u8, PARENT, 'a reply', ANNO);
  exception when others then b:=false; end;
  insert into rls_results values (19,'replies_only allows replies', case when b then 'PASS' else 'FAIL' end);

  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  update public.channels set posting_mode='open' where id=v_u8;
  execute 'reset role';

  -- ======================= delegated invites =======================
  perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
  execute 'set local role authenticated';

  b:=false;
  begin insert into public.invites (academy_id, phone, role, invited_by)
        values (ACAD_A, '+61400009001', 'coach', MARCUS);
  exception when others then b:=true; end;
  insert into rls_results values (20,'coach cannot invite a coach', case when b then 'PASS' else 'FAIL' end);

  b:=true;
  begin insert into public.invites (academy_id, phone, role, invited_by)
        values (ACAD_A, '+61400009002', 'parent', MARCUS);
  exception when others then b:=false; end;
  insert into rls_results values (21,'coach can invite a parent', case when b then 'PASS' else 'FAIL' end);

  execute 'reset role';

  -- ======================= the coach's own view =======================
  perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
  execute 'set local role authenticated';

  -- No fixture with a register at all is a FAIL, not a pass: a check that
  -- quietly stops checking is worse than one that breaks loudly.
  if v_ev is null then
    insert into rls_results values (22,'coach sees the full register',
      'FAIL (no U8 fixture has a register — reseed)');
  else
    select count(*) into n from public.event_rsvps where event_id = v_ev;
    insert into rls_results values (22,'coach sees the full register',
      case when n = v_ev_total then 'PASS ('||n||' of '||v_ev_total||')'
           else 'FAIL ('||n||' of '||v_ev_total||')' end);
  end if;

  select count(*) into n from public.messages where academy_id = ACAD_B;
  insert into rls_results values (23,'even an owner cannot cross tenants', case when n=0 then 'PASS' else 'FAIL ('||n||')' end);

  execute 'reset role';

  -- ================== safeguarding reports (0108) ==================
  -- A report is the one record in the product that is deliberately readable
  -- by almost nobody: the person who made it, so they know it arrived, and
  -- the appointed officer. Not a coach, and not an owner who has not
  -- appointed themselves — a club where the person complained about can read
  -- the complaint has no reporting channel at all.
  insert into public.message_reports (academy_id, channel_id, message_id, reported_by, reason, note)
  values (ACAD_A, v_u8, v_msg, PARENT, 'other', 'rls probe');

  perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
  execute 'set local role authenticated';

  select count(*) into n from public.message_reports where note = 'rls probe';
  insert into rls_results values (24,'a coach cannot read a safeguarding report',
    case when n=0 then 'PASS' else 'FAIL ('||n||' visible)' end);

  -- Insert is `with check (false)` for everyone: reports are written by the
  -- RPC, which takes the channel and academy from the MESSAGE rather than
  -- from the caller, so one cannot be filed against another academy's.
  -- Literal values, not an insert..select. A select that returns no rows
  -- inserts nothing and raises nothing, so the first version of this check
  -- passed on a coach who simply could not read the message — it was
  -- measuring its own setup, not the policy.
  b := false;
  begin
    insert into public.message_reports (academy_id, channel_id, message_id, reported_by, reason, note)
    values (ACAD_A, v_u8, v_msg, MARCUS, 'other', 'direct insert');
  exception when others then b := true;
  end;
  insert into rls_results values (25,'reports cannot be inserted directly',
    case when b then 'PASS' else 'FAIL' end);

  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';

  select count(*) into n from public.message_reports where note = 'rls probe';
  insert into rls_results values (26,'the person who reported can see their own report',
    case when n=1 then 'PASS' else 'FAIL ('||n||')' end);

  -- A record a club can delete is not a record.
  delete from public.message_reports where note = 'rls probe';
  select count(*) into n from public.message_reports where note = 'rls probe';
  insert into rls_results values (27,'nobody can delete a report',
    case when n=1 then 'PASS' else 'FAIL (deleted)' end);

  select count(*) into n from public.safeguarding_officers where academy_id = ACAD_B;
  insert into rls_results values (28,'another academy''s officers are invisible',
    case when n=0 then 'PASS' else 'FAIL ('||n||')' end);

  b := false;
  begin
    insert into public.safeguarding_officers (academy_id, profile_id) values (ACAD_A, PARENT);
  exception when others then b := true;
  end;
  insert into rls_results values (29,'a parent cannot appoint a safeguarding officer',
    case when b then 'PASS' else 'FAIL' end);

  execute 'reset role';

  -- ================== clearances (0120) ==================
  -- A clearance number is a government identifier attached to a named adult.
  -- Club OWNERS and ADMINS need it to do the verification; a coach does not,
  -- and a parent certainly does not — "the coach is verified" is a fact the
  -- directory can show without the number.
  -- (The seed now records the demo coach's own check, so the probe row is
  -- only added where there is none; the checks below read the same either way.)
  insert into public.staff_clearances
    (academy_id, profile_id, kind, number, outcome, expires_on, verified_by)
  values (ACAD_A, MARCUS, 'wwcc', 'RLSPROBE', 'cleared', current_date + 200, COACH)
  on conflict (academy_id, profile_id) do nothing;

  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.staff_clearances where number = 'RLSPROBE';
  insert into rls_results values (30,'a parent cannot read a clearance number',
    case when n=0 then 'PASS' else 'FAIL ('||n||' visible)' end);

  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  -- The subject of the record is a coach, not an admin. Even their own row is
  -- not theirs to read, which is the same reasoning as the safeguarding
  -- queue: the person a check protects children from must not be the person
  -- who can see or change it.
  select count(*) into n from public.staff_clearances where number = 'RLSPROBE';
  insert into rls_results values (31,'nor can a coach, not even their own',
    case when n=0 then 'PASS' else 'FAIL ('||n||' visible)' end);

  b := false;
  begin
    insert into public.staff_clearances
      (academy_id, profile_id, kind, number, outcome, expires_on, verified_by)
    values (ACAD_A, MARCUS, 'wwcc', 'SELF', 'cleared', current_date + 900, MARCUS);
  exception when others then b := true;
  end;
  insert into rls_results values (32,'and cannot write one directly',
    case when b then 'PASS' else 'FAIL' end);

  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.staff_clearances where number = 'RLSPROBE';
  insert into rls_results values (33,'an owner can read it, which is the point',
    case when n=1 then 'PASS' else 'FAIL ('||n||')' end);

  select count(*) into n from public.staff_clearances where academy_id = ACAD_B;
  insert into rls_results values (34,'another academy''s clearances are invisible',
    case when n=0 then 'PASS' else 'FAIL ('||n||')' end);

  execute 'reset role';

  -- ================== public registrations (0122) ==================
  -- The only table in the schema written by anonymous strangers. A row holds
  -- a child's date of birth and a family's phone number before anybody has
  -- agreed to anything, and before a club has decided whether it wants them.
  insert into public.registration_requests
    (academy_id, program_id, guardian_name, guardian_phone,
     child_name, child_dob, secret_hash)
  select ACAD_A, p.id, 'RLS Probe Parent', '+61400009999',
         'RLS Probe Child', '2016-06-15', 'nothashedreally'
    from public.programs p where p.academy_id = ACAD_A limit 1;

  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.registration_requests where child_name = 'RLS Probe Child';
  insert into rls_results values (35,'a parent cannot read another family''s registration',
    case when n=0 then 'PASS' else 'FAIL ('||n||' visible)' end);

  -- Insert is `with check (false)` for everyone: submission goes through the
  -- route that holds the rate limit, the eligibility rules and the consent
  -- check. A policy allowing it would be a policy skipping all three.
  b := false;
  begin
    insert into public.registration_requests
      (academy_id, program_id, guardian_name, child_name, child_dob, secret_hash)
    select ACAD_A, p.id, 'Direct', 'Direct', '2016-01-01', 'x'
      from public.programs p where p.academy_id = ACAD_A limit 1;
  exception when others then b := true;
  end;
  insert into rls_results values (36,'and cannot submit one directly',
    case when b then 'PASS' else 'FAIL' end);

  -- Hashed addresses. Nobody but the service role has any business here.
  select count(*) into n from public.registration_attempts;
  insert into rls_results values (37,'the rate-limit table is invisible',
    case when n=0 then 'PASS' else 'FAIL ('||n||' rows)' end);

  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.registration_requests where child_name = 'RLS Probe Child';
  insert into rls_results values (38,'a coach at the club can, which is the point',
    case when n=1 then 'PASS' else 'FAIL ('||n||')' end);

  -- A decision has to go through the route that creates the account, so even
  -- a coach cannot move the status by hand.
  update public.registration_requests set status = 'approved'
   where child_name = 'RLS Probe Child';
  select count(*) into n from public.registration_requests
   where child_name = 'RLS Probe Child' and status = 'pending';
  insert into rls_results values (39,'nor decide one by hand',
    case when n=1 then 'PASS' else 'FAIL (status moved)' end);

  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.registration_requests where academy_id = ACAD_A;
  insert into rls_results values (40,'another academy''s registrations are invisible',
    case when n=0 then 'PASS' else 'FAIL ('||n||')' end);

  execute 'reset role';

  -- ================== team sheets (0125) ==================
  -- A team sheet is a list of children's names with their positions. The
  -- draft rule lives in `event_lineup()`, so the TABLES must be unreadable
  -- to a parent — otherwise a published-only rule is a rule anybody can read
  -- around by querying the table instead of calling the function.
  select id into v_ev from public.events
   where academy_id = ACAD_A and type = 'match' and team_id = '00000000-0000-0000-0000-0000000d0008'
   limit 1;

  if v_ev is not null then
    insert into public.event_lineups (academy_id, event_id, created_by)
    values (ACAD_A, v_ev, COACH)
    on conflict (event_id) do update set updated_at = now();

    insert into public.event_lineup_players (academy_id, lineup_id, player_id, role)
    select ACAD_A, l.id, pl.id, 'starting'
      from public.event_lineups l, public.players pl
     where l.event_id = v_ev and pl.id = '00000000-0000-0000-0000-0000000e0001'
    on conflict (lineup_id, player_id) do nothing;

    perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
    execute 'set local role authenticated';

    select count(*) into n from public.event_lineups where event_id = v_ev;
    insert into rls_results values (41,'a parent cannot read a team sheet directly',
      case when n=0 then 'PASS' else 'FAIL ('||n||' visible)' end);

    select count(*) into n from public.event_lineup_players;
    insert into rls_results values (42,'nor the names on one',
      case when n=0 then 'PASS' else 'FAIL ('||n||' visible)' end);

    b := false;
    begin
      insert into public.event_lineups (academy_id, event_id, created_by)
      values (ACAD_A, v_ev, PARENT);
    exception when others then b := true;
    end;
    insert into rls_results values (43,'and cannot write one',
      case when b then 'PASS' else 'FAIL' end);

    execute 'reset role';
    delete from public.event_lineups where event_id = v_ev;
  end if;

  -- 0136. A parent sees only their own children, and answers only for them.
  -- 46. my_family returns nothing that is not theirs.
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n
    from jsonb_array_elements(public.my_family()) c
   where not exists (
     select 1 from public.player_guardians pg
      where pg.player_id = (c->>'id')::uuid and pg.profile_id = PARENT
   );
  insert into rls_results values (46,'my_family lists only the caller''s own children',
    case when n=0 then 'PASS' else 'FAIL ('||n||' not theirs)' end);
  -- 47. and cannot answer an agreement for somebody else's child.
  b := false;
  begin
    perform public.set_consent(
      (select id from public.players where academy_id = ACAD_B limit 1),
      gen_random_uuid(), false);
  exception when others then b := true;
  end;
  insert into rls_results values (47,'a parent cannot answer for another family''s child',
    case when b then 'PASS' else 'FAIL' end);
  execute 'reset role';

  -- 0140. Offers: nobody writes the table directly, and another club's are
  -- invisible.
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  b := false;
  begin
    insert into public.offers (academy_id, trial_registration_id, player_id, squad_program_id, expires_at)
    values (ACAD_A, gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), now() + interval '7 days');
  exception when others then b := true;
  end;
  insert into rls_results values (48,'an offer cannot be written directly',
    case when b then 'PASS' else 'FAIL' end);
  select count(*) into n from public.offers where academy_id = ACAD_B;
  insert into rls_results values (49,'academy B offers invisible',
    case when n=0 then 'PASS' else 'FAIL ('||n||')' end);
  execute 'reset role';

  -- 0145. Refunds: nobody writes the table directly; another club's are
  -- invisible.
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  b := false;
  begin
    insert into public.refunds (academy_id, registration_id, player_id, payment_id, amount_cents)
    values (ACAD_A, gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 100);
  exception when others then b := true;
  end;
  insert into rls_results values (50,'a refund cannot be written directly',
    case when b then 'PASS' else 'FAIL' end);
  select count(*) into n from public.refunds where academy_id = ACAD_B;
  insert into rls_results values (51,'academy B refunds invisible',
    case when n=0 then 'PASS' else 'FAIL ('||n||')' end);
  execute 'reset role';

  -- 0146. A player photo cannot be put under another club's name, and
  -- another club's cannot be listed.
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  b := false;
  begin
    insert into storage.objects (bucket_id, name, owner)
    values ('player-photos', ACAD_B::text || '/' || gen_random_uuid()::text || '/x.jpg', PARENT);
  exception when others then b := true;
  end;
  insert into rls_results values (52,'a photo cannot be written under another club',
    case when b then 'PASS' else 'FAIL' end);
  select count(*) into n from storage.objects
   where bucket_id = 'player-photos' and (storage.foldername(name))[1] = ACAD_B::text;
  insert into rls_results values (53,'academy B player photos invisible',
    case when n=0 then 'PASS' else 'FAIL ('||n||')' end);
  execute 'reset role';

  -- 0148. Division rules: only the organiser writes them; a competition
  -- you are not in shows none.
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  b := false;
  begin
    insert into public.competition_divisions (competition_id, division, points_win)
    values (v_comp, 'RLS probe', 9);
  exception when others then b := true;
  end;
  insert into rls_results values (54,'a parent cannot write division rules',
    case when b then 'PASS' else 'FAIL' end);
  select count(*) into n from public.competition_divisions d
   where not exists (select 1 from public.competition_clubs cc
                      where cc.competition_id = d.competition_id and cc.academy_id = ACAD_A)
     and not exists (select 1 from public.competitions c
                      where c.id = d.competition_id and c.organiser_id = ACAD_A);
  insert into rls_results values (55,'another competition''s division rules invisible',
    case when n=0 then 'PASS' else 'FAIL ('||n||')' end);
  execute 'reset role';

  -- 0151. Match sheets, squads, events and the log: written by functions
  -- only, and a competition you are not in shows nothing.
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  b := false;
  begin
    insert into public.match_sheets (competition_id, fixture_id, entry_id)
    values (v_comp, gen_random_uuid(), gen_random_uuid());
  exception when others then b := true;
  end;
  insert into rls_results values (56,'a match sheet cannot be written directly',
    case when b then 'PASS' else 'FAIL' end);
  b := false;
  begin
    insert into public.match_events (competition_id, fixture_id, entry_id, kind)
    values (v_comp, gen_random_uuid(), gen_random_uuid(), 'goal');
  exception when others then b := true;
  end;
  insert into rls_results values (57,'a match event cannot be written directly',
    case when b then 'PASS' else 'FAIL' end);
  b := false;
  begin
    insert into public.entry_squads (competition_id, entry_id, academy_id, player_id)
    values (v_comp, gen_random_uuid(), ACAD_B, gen_random_uuid());
  exception when others then b := true;
  end;
  insert into rls_results values (58,'a parent cannot write a season squad',
    case when b then 'PASS' else 'FAIL' end);
  select count(*) into n from public.match_sheets s
   where not exists (select 1 from public.competition_clubs cc
                      where cc.competition_id = s.competition_id and cc.academy_id = ACAD_A)
     and not exists (select 1 from public.competitions c
                      where c.id = s.competition_id and (c.organiser_id = ACAD_A or c.visibility = 'public'));
  insert into rls_results values (59,'another competition''s sheets invisible',
    case when n=0 then 'PASS' else 'FAIL ('||n||')' end);
  execute 'reset role';

  -- 0153. Suspensions are written by triggers and the organiser's
  -- functions; discipline rules by the organiser; both invisible outside.
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  b := false;
  begin
    insert into public.suspensions (competition_id, player_id, academy_id, reason, games)
    values (v_comp, gen_random_uuid(), ACAD_A, 'probe', 1);
  exception when others then b := true;
  end;
  insert into rls_results values (60,'a suspension cannot be written directly',
    case when b then 'PASS' else 'FAIL' end);
  b := false;
  begin
    insert into public.competition_discipline_rules (competition_id, games_per_red) values (v_comp, 9);
  exception when others then b := true;
  end;
  insert into rls_results values (61,'a parent cannot write discipline rules',
    case when b then 'PASS' else 'FAIL' end);
  execute 'reset role';

  -- 0158. Ladder adjustments: organiser only, and invisible outside.
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  b := false;
  begin
    insert into public.ladder_adjustments (competition_id, division, entry_id, points, reason)
    values (v_comp, 'probe', gen_random_uuid(), -1, 'probe');
  exception when others then b := true;
  end;
  insert into rls_results values (62,'a parent cannot adjust a ladder',
    case when b then 'PASS' else 'FAIL' end);
  select count(*) into n from public.ladder_adjustments a
   where not exists (select 1 from public.competition_clubs cc
                      where cc.competition_id = a.competition_id and cc.academy_id = ACAD_A)
     and not exists (select 1 from public.competitions c
                      where c.id = a.competition_id and (c.organiser_id = ACAD_A or c.visibility = 'public'));
  insert into rls_results values (63,'another competition''s adjustments invisible',
    case when n=0 then 'PASS' else 'FAIL ('||n||')' end);
  execute 'reset role';

  -- 0161. Referees: the pool is the league's; a parent at a club can
  -- neither read it nor appoint from it.
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.referees;
  insert into rls_results values (64,'a parent sees no referee pool (no phone numbers)',
    case when n=0 then 'PASS' else 'FAIL ('||n||')' end);
  b := false;
  begin
    perform public.appoint_referee(gen_random_uuid(), gen_random_uuid());
  exception when others then b := true;
  end;
  insert into rls_results values (65,'a parent cannot appoint a referee',
    case when b then 'PASS' else 'FAIL' end);
  -- 0162. A parent cannot confirm a PlayFootball registration, and cannot
  -- import an export.
  b := false;
  begin
    perform public.confirm_official_rego(gen_random_uuid(), true);
  exception when others then b := true;
  end;
  insert into rls_results values (66,'a parent cannot confirm a PlayFootball registration',
    case when b then 'PASS' else 'FAIL' end);
  b := false;
  begin
    perform public.import_official_status(ACAD_A, '[]'::jsonb);
  exception when others then b := true;
  end;
  insert into rls_results values (67,'a parent cannot import a PlayFootball export',
    case when b then 'PASS' else 'FAIL' end);
  -- 0163. Referee money is the league's: a parent neither sets a fee nor
  -- builds a run, and sees no payment item.
  b := false;
  begin
    perform public.set_referee_fee(v_comp, 'referee', 5000);
  exception when others then b := true;
  end;
  insert into rls_results values (68,'a parent cannot set a referee fee',
    case when b then 'PASS' else 'FAIL' end);
  select count(*) into n from public.referee_payment_items;
  insert into rls_results values (69,'a parent sees no referee payment items',
    case when n=0 then 'PASS' else 'FAIL ('||n||')' end);
  -- 0164. League roles are handed out by the league's staff and nobody else.
  b := false;
  begin
    insert into public.league_roles (academy_id, profile_id, role) values (ACAD_A, PARENT, 'competition_manager');
  exception when others then b := true;
  end;
  insert into rls_results values (70,'a parent cannot give themselves a league role',
    case when b then 'PASS' else 'FAIL' end);
  b := false;
  begin
    perform public.grant_league_role(v_comp, PARENT, 'competition_manager');
  exception when others then b := true;
  end;
  insert into rls_results values (71,'a parent cannot grant a league role by function',
    case when b then 'PASS' else 'FAIL' end);
  -- 0166. A parent cannot import a league's draw.
  b := false;
  begin
    perform public.import_league_draw(v_comp, '[]'::jsonb);
  exception when others then b := true;
  end;
  insert into rls_results values (72,'a parent cannot import a league draw',
    case when b then 'PASS' else 'FAIL' end);
  -- 0167. Entry fees and entry requests are the league's.
  b := false;
  begin
    perform public.set_competition_fee(v_comp, '', 5000, null);
  exception when others then b := true;
  end;
  insert into rls_results values (73,'a parent cannot set an entry fee',
    case when b then 'PASS' else 'FAIL' end);
  select count(*) into n from public.competition_entry_requests;
  insert into rls_results values (74,'a parent sees no entry requests (no contacts)',
    case when n=0 then 'PASS' else 'FAIL ('||n||')' end);
  execute 'reset role';

  -- 0168. A concussion is the family's and the club's; another tenant sees
  -- none, and a parent cannot clear their own child.
  perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.player_concussions c
   where c.academy_id = ACAD_A;
  insert into rls_results values (75,'another tenant sees no concussion records',
    case when n=0 then 'PASS' else 'FAIL ('||n||')' end);
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  b := false;
  begin
    perform public.decide_concussion_clearance(gen_random_uuid(), true);
  exception when others then b := true;
  end;
  insert into rls_results values (76,'a parent cannot clear a concussion',
    case when b then 'PASS' else 'FAIL' end);
  -- 0169. The conduct register is the officers'.
  perform public.conduct_register(ACAD_A);
  select count(*) into n from public.conduct_reports r
   where r.academy_id = ACAD_A and r.reported_by <> PARENT;
  insert into rls_results values (77,'a parent sees nobody else''s conduct reports',
    case when n=0 then 'PASS' else 'FAIL ('||n||')' end);
  b := false;
  begin
    perform public.review_conduct_report(gen_random_uuid(), 'closed', 'x', null);
  exception when others then b := true;
  end;
  insert into rls_results values (78,'a parent cannot review a conduct report',
    case when b then 'PASS' else 'FAIL' end);
  execute 'reset role';
  -- 0171. A child's privacy facts are the family's and the club's.
  perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  b := false;
  begin
    perform public.child_privacy((select id from public.players where academy_id = ACAD_A limit 1));
  exception when others then b := true;
  end;
  insert into rls_results values (79,'another tenant cannot read a child''s privacy facts',
    case when b then 'PASS' else 'FAIL' end);
  execute 'reset role';
  -- 0172. Proposing a day's appointments is the coordinator's.
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  b := false;
  begin
    perform public.propose_referee_allocation(v_comp, current_date, null);
  exception when others then b := true;
  end;
  insert into rls_results values (80,'a parent cannot propose referee appointments',
    case when b then 'PASS' else 'FAIL' end);
  -- 0174. A change to a game is the clubs' and the league's.
  b := false;
  begin
    perform public.decide_fixture_change(gen_random_uuid(), true, null);
  exception when others then b := true;
  end;
  insert into rls_results values (81,'a parent cannot decide a game change',
    case when b then 'PASS' else 'FAIL' end);
  select count(*) into n from public.fixture_change_requests;
  insert into rls_results values (82,'a parent sees no game-change requests',
    case when n=0 then 'PASS' else 'FAIL ('||n||')' end);
  -- 0175. Respect marks are read through the dashboard, never the table.
  select count(*) into n from public.respect_marks;
  insert into rls_results values (83,'a parent reads no respect marks',
    case when n=0 then 'PASS' else 'FAIL ('||n||')' end);
  b := false;
  begin
    perform public.give_respect_marks(gen_random_uuid(), gen_random_uuid(), 1, 1, 1, null);
  exception when others then b := true;
  end;
  insert into rls_results values (84,'a parent cannot give respect marks',
    case when b then 'PASS' else 'FAIL' end);
  -- 0176. The check-in code is for the game's managers and the league.
  b := (select public.fixture_checkin_key(f.id) is null from public.fixtures f where f.competition_id = v_comp limit 1);
  insert into rls_results values (85,'a parent is not handed a check-in code',
    case when coalesce(b, true) then 'PASS' else 'FAIL' end);
  execute 'reset role';
  -- 0177. A translation is the channel's; the budget is the server's.
  perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.message_translations t
   where exists (select 1 from public.messages m where m.id = t.message_id and m.academy_id = ACAD_A);
  insert into rls_results values (86,'another tenant reads no translations of our messages',
    case when n=0 then 'PASS' else 'FAIL ('||n||')' end);
  b := false;
  begin
    perform public.translation_budget_take(OUTSIDER, ACAD_A, 1);
  exception when others then b := true;
  end;
  insert into rls_results values (87,'a person cannot spend the translation budget directly',
    case when b then 'PASS' else 'FAIL' end);
  -- 0179. Who can be named in a channel is the channel's business.
  perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from jsonb_array_elements(public.channel_mentionables(
    (select c.id from public.channels c where c.academy_id = ACAD_A and c.status = 'active' limit 1)));
  insert into rls_results values (88,'another tenant cannot list who is in our channel',
    case when n=0 then 'PASS' else 'FAIL ('||n||')' end);
  execute 'reset role';
  -- 0180. A scheduled message is the sender's alone until it goes — not
  -- even a host reads it.
  perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.messages m
   where m.status = 'scheduled' and m.sender_id <> COACH;
  insert into rls_results values (89,'a host reads nobody else''s scheduled messages',
    case when n=0 then 'PASS' else 'FAIL ('||n||')' end);
  execute 'reset role';
  -- 0183 recreated channel_messages with the thread columns. The feed is
  -- still the channel's: another tenant reads nothing from it.
  perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.channel_messages(
    (select c.id from public.channels c where c.academy_id = ACAD_A and c.status = 'active' limit 1), null, 50);
  insert into rls_results values (90,'another tenant reads none of our feed, threads included',
    case when n=0 then 'PASS' else 'FAIL ('||n||')' end);
  execute 'reset role';
  -- 0184 widened what the attachments bucket accepts. It is still private:
  -- a voice note of a coach or a clip of somebody's child is never a
  -- permanent public link.
  select count(*) into n from storage.buckets b where b.id = 'attachments' and b.public;
  insert into rls_results values (91,'the attachments bucket stays private with voice and video in it',
    case when n=0 then 'PASS' else 'FAIL' end);
  -- 0185. A stranger can call exactly the functions on the allow-list and
  -- nothing else. This fails the day a migration adds an anon-callable
  -- function without adding it to app_private.anon_callable with a reason.
  -- (Trigger functions are left out: PostgREST cannot call one whatever its grant.)
  select count(*) into n
    from pg_proc p
    join pg_namespace ns on ns.oid = p.pronamespace
   where ns.nspname = 'public'
     and p.prokind = 'f'
     and p.prorettype <> 'trigger'::regtype
     and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
     and has_function_privilege('anon', p.oid, 'execute')
     and p.proname not in (select proname from app_private.anon_callable);
  insert into rls_results values (92,'no function outside the allow-list is callable by a stranger',
    case when n=0 then 'PASS' else 'FAIL ('||n||' off-list: '||(
      select string_agg(p.proname, ', ') from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
       where ns.nspname = 'public' and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype
         and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
         and has_function_privilege('anon', p.oid, 'execute')
         and p.proname not in (select proname from app_private.anon_callable))||')' end);
  -- And every security-definer function a signed-in person can call names
  -- its caller somewhere in its body, bar the public five.
  select count(*) into n
    from pg_proc p
    join pg_namespace ns on ns.oid = p.pronamespace
   where ns.nspname = 'public' and p.prokind = 'f' and p.prosecdef
     and p.prorettype <> 'trigger'::regtype
     and has_function_privilege('authenticated', p.oid, 'execute')
     and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
     and p.proname not in (select proname from app_private.anon_callable)
     and pg_get_functiondef(p.oid) !~ '(auth\.uid|app_private\.|is_platform_admin|may_run|is_competition_organiser|is_academy_|is_team_|is_channel_|is_guardian|current_setting\(.request)';
  insert into rls_results values (93,'every security-definer function a member can call checks who is calling',
    case when n=0 then 'PASS' else 'FAIL ('||n||')' end);
  -- 0186. Home's jobs strip is resolved to the caller's own organisation:
  -- asking for ours from another club answers about theirs, never ours.
  perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from (select public.home_jobs(ACAD_A) as j) x
   where (x.j->>'academy_id')::uuid = ACAD_A;
  insert into rls_results values (94,'another tenant asking for our home jobs gets their own',
    case when n=0 then 'PASS' else 'FAIL' end);
  execute 'reset role';
  -- 0187. A parent can neither end a game nor read the corrections table.
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  b := false;
  begin
    perform public.end_match((select f.id from public.fixtures f order by f.created_at limit 1));
  exception when others then b := true;
  end;
  select count(*) into n from public.match_corrections;
  execute 'reset role';
  insert into rls_results values (95,'a parent cannot end a game and sees no correction requests',
    case when b and n=0 then 'PASS' else 'FAIL' end);
  -- 0189. The draw check and the match-day list are the league's: a parent
  -- gets nothing, and cannot open fixture flowing.
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from (select public.match_day_ops(v_comp) as o) x where x.o is not null;
  select n + count(*) into n from (select public.draw_quality(v_comp, 'U8s') as q) x where x.q is not null;
  b := false;
  begin
    perform public.set_fixture_flowing(v_comp, now() + interval '7 days', 3);
  exception when others then b := true;
  end;
  execute 'reset role';
  insert into rls_results values (96,'the draw check, the match-day list and fixture flowing are the league''s alone',
    case when n=0 and b then 'PASS' else 'FAIL' end);
  -- 0190. A parent can neither ask for a forfeit nor verify a game as the
  -- referee, and reads no forfeit requests.
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  b := false;
  begin
    perform public.request_forfeit((select f.id from public.fixtures f where f.home_entry_id is not null order by f.created_at limit 1),
                                   (select f.home_entry_id from public.fixtures f where f.home_entry_id is not null order by f.created_at limit 1), 'rls probe');
  exception when others then b := true;
  end;
  b2 := false;
  begin
    perform public.referee_verify_by_phone((select f.id from public.fixtures f order by f.created_at limit 1), '0400000000', 'Confirm');
  exception when others then b2 := true;
  end;
  select count(*) into n from public.forfeit_requests;
  execute 'reset role';
  insert into rls_results values (97,'a parent cannot ask for a forfeit, verify a game, or read forfeit requests',
    case when b and b2 and n=0 then 'PASS' else 'FAIL' end);
  -- 0191. The referee rules, a nomination, a bulk score and a round's move
  -- are all refused to a parent; the nominations list is empty for them.
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  n := 0;
  begin
    perform public.set_referee_rules(v_comp, 12, true, null, 24);
  exception when others then n := n + 1;
  end;
  begin
    perform public.bulk_scores(v_comp, '[]'::jsonb);
  exception when others then n := n + 1;
  end;
  begin
    perform public.shift_round(v_comp, 'U8s', 'Round 1', 7);
  exception when others then n := n + 1;
  end;
  begin
    perform public.nominate_entry((select e.id from public.competition_entries e where e.competition_id = v_comp limit 1), 'Division 1', null);
  exception when others then n := n + 1;
  end;
  b := public.entry_nominations(v_comp) is null;
  execute 'reset role';
  insert into rls_results values (98,'referee rules, nominations, bulk scores and round moves are the league''s',
    case when n=4 and b then 'PASS' else 'FAIL ('||n||')' end);
  -- 0192. The setup checklist is the club's staff's: a parent gets nothing,
  -- another tenant asking for ours gets their own, and neither sets a crest.
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  b := public.setup_progress(ACAD_A) is null;
  b2 := false;
  begin
    perform public.set_academy_logo(ACAD_A, 'https://x/storage/v1/object/public/club-logos/' || ACAD_A || '/crest.png');
  exception when others then b2 := true;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from (select public.setup_progress(ACAD_A) as s) x where (x.s->>'academy_id')::uuid = ACAD_A;
  execute 'reset role';
  insert into rls_results values (99,'the setup checklist and the crest are the club''s staff''s alone',
    case when b and b2 and n=0 then 'PASS' else 'FAIL' end);
  -- 0193. Vouchers are the club's: a parent lists none and cannot make one;
  -- another tenant's staff see none of ours.
  insert into public.vouchers (academy_id, code, label, kind, amount_cents) values (ACAD_A, 'RLSPROBE', 'rls probe', 'club', 1000);
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.vouchers;
  b := false;
  begin
    insert into public.vouchers (academy_id, code, label, kind, amount_cents) values (ACAD_A, 'PARENTPROBE', 'nope', 'club', 1000);
  exception when others then b := true;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select n + count(*) into n from public.vouchers where academy_id = ACAD_A;
  execute 'reset role';
  delete from public.vouchers where code in ('RLSPROBE', 'PARENTPROBE');
  insert into rls_results values (100,'vouchers are the club''s staff''s: a parent sees and makes none, another tenant sees none of ours',
    case when n=0 and b then 'PASS' else 'FAIL ('||n||')' end);
  -- 0194. A channel's members may say they are typing on their own topic and
  -- nobody else's; link previews are read by anyone signed in and written
  -- by nobody but the server; a parent reads receipts for their own
  -- messages only.
  b := exists (select 1 from pg_policies where schemaname = 'realtime' and tablename = 'messages'
                 and policyname = 'channel_members_may_say_they_are_typing' and cmd = 'INSERT');
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  b2 := false;
  begin
    insert into public.link_previews (url, ok, title) values ('https://example.invalid/rls', true, 'rls probe');
  exception when others then b2 := true;
  end;
  select count(*) into n from public.read_receipts(
    (select m.channel_id from public.messages m where m.sender_id = COACH and m.status = 'published' order by m.created_at desc limit 1),
    array[(select m.id from public.messages m where m.sender_id = COACH and m.status = 'published' order by m.created_at desc limit 1)]);
  execute 'reset role';
  insert into rls_results values (101,'typing is a member''s own topic; previews are read-only; receipts are the sender''s or a host''s',
    case when b and b2 and n=0 then 'PASS' else 'FAIL' end);
  -- 0195. Every poll option is an object with an id and a label; a plain
  -- string renders as a blank option with no votes.
  select count(*) into n from public.polls p
   where exists (select 1 from jsonb_array_elements(case when jsonb_typeof(p.options) = 'array' then p.options else '[]'::jsonb end) o
                  where jsonb_typeof(o) <> 'object' or o ->> 'id' is null or o ->> 'label' is null);
  insert into rls_results values (102,'every poll option is an object with an id and a label',
    case when n=0 then 'PASS' else 'FAIL ('||n||')' end);
  -- 0196. A coach's note never reaches the family; a shared report does; an
  -- unshared clip does not; a parent writes none; a stranger sees none.
  insert into public.player_reports (id, academy_id, player_id, author_id, kind, body)
    values ('00000000-0000-0000-0000-00000000ee01', '00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-0000000e0001', COACH, 'note', 'rls probe note');
  insert into public.player_reports (id, academy_id, player_id, author_id, kind, body, shared_with_family, published_at)
    values ('00000000-0000-0000-0000-00000000ee02', '00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-0000000e0001', COACH, 'report', 'rls probe report', true, now());
  insert into public.player_clips (id, academy_id, player_id, added_by, url, title, shared_with_family)
    values ('00000000-0000-0000-0000-00000000ee03', '00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-0000000e0001', COACH, 'https://example.com/rls-clip', 'rls probe clip', false);
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.player_reports where body like 'rls probe%';
  b := (n = 1);
  select count(*) into n from public.player_clips where title = 'rls probe clip';
  b := b and n = 0;
  b2 := false;
  begin
    insert into public.player_reports (academy_id, player_id, author_id, kind, body)
      values ('00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-0000000e0001', PARENT, 'note', 'rls parent note');
  exception when others then b2 := true;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub','00000000-0000-0000-0000-0000000000c2','role','authenticated')::text, true);
  select count(*) into n from public.player_reports where body like 'rls probe%';
  execute 'reset role';
  delete from public.player_reports where id in ('00000000-0000-0000-0000-00000000ee01', '00000000-0000-0000-0000-00000000ee02');
  delete from public.player_clips where id = '00000000-0000-0000-0000-00000000ee03';
  insert into rls_results values (103,'a coach''s note never reaches the family, a shared report does, a parent writes none, a stranger sees none',
    case when b and b2 and n=0 then 'PASS' else 'FAIL' end);
  -- 0198. A ground's layout: the club's members read it, its staff draw it,
  -- another club sees none of it through the tables and a parent cannot
  -- draw on it.
  insert into public.venues (id, academy_id, name) values ('00000000-0000-0000-0000-00000000ee10', '00000000-0000-0000-0000-0000000a0001', 'rls probe ground')
    on conflict (id) do nothing;
  insert into public.pitches (id, academy_id, venue_id, name) values ('00000000-0000-0000-0000-00000000ee11', '00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-00000000ee10', 'rls probe pitch');
  insert into public.pitch_availability (academy_id, pitch_id, weekday, opens, closes) values ('00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-00000000ee11', 6, '08:00', '12:00');
  insert into public.pitch_size_rules (academy_id, age_group, size) values ('00000000-0000-0000-0000-0000000a0001', 'U99', 'third') on conflict do nothing;
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.pitches where id = '00000000-0000-0000-0000-00000000ee11';
  b := (n = 1);
  select count(*) into n from public.pitch_availability where pitch_id = '00000000-0000-0000-0000-00000000ee11';
  b := b and n = 1;
  b2 := false;
  begin
    insert into public.pitches (academy_id, venue_id, name) values ('00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-00000000ee10', 'rls parent pitch');
  exception when others then b2 := true;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub','00000000-0000-0000-0000-0000000000c1','role','authenticated')::text, true);
  select count(*) into n from public.pitches where venue_id = '00000000-0000-0000-0000-00000000ee10';
  select n + count(*) into n from public.pitch_size_rules where academy_id = '00000000-0000-0000-0000-0000000a0001' and age_group = 'U99';
  execute 'reset role';
  delete from public.pitch_size_rules where academy_id = '00000000-0000-0000-0000-0000000a0001' and age_group = 'U99';
  delete from public.pitches where id = '00000000-0000-0000-0000-00000000ee11';
  delete from public.venues where id = '00000000-0000-0000-0000-00000000ee10';
  insert into rls_results values (104,'a ground''s layout: members read it, staff draw it, a parent cannot, another club sees none',
    case when b and b2 and n=0 then 'PASS' else 'FAIL' end);
  -- 0200. The match-day list's ticks are the squad's coaches'; a parent
  -- neither reads nor makes one.
  insert into public.events (id, academy_id, team_id, type, title, starts_at, created_by)
    values ('00000000-0000-0000-0000-00000000ee20', '00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-0000000d0008', 'match', 'rls probe match', now() + interval '2 days', COACH);
  insert into public.event_checklist_ticks (academy_id, event_id, item, ticked_by)
    values ('00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-00000000ee20', 'kit', COACH);
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.event_checklist_ticks where event_id = '00000000-0000-0000-0000-00000000ee20';
  b2 := false;
  begin
    insert into public.event_checklist_ticks (academy_id, event_id, item, ticked_by)
      values ('00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-00000000ee20', 'sheet', PARENT);
  exception when others then b2 := true;
  end;
  execute 'reset role';
  delete from public.events where id = '00000000-0000-0000-0000-00000000ee20';
  insert into rls_results values (105,'the match-day list''s ticks are the coaches'': a parent neither reads nor makes one',
    case when n=0 and b2 then 'PASS' else 'FAIL ('||n||')' end);
  -- 0202. A game's stats are the squad's: its parent reads them, cannot
  -- write them, and another club sees none; a vote is the voter's own.
  insert into public.events (id, academy_id, team_id, type, title, starts_at, created_by)
    values ('00000000-0000-0000-0000-00000000ee30', '00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-0000000d0008', 'match', 'rls probe stats', now() - interval '1 day', COACH);
  insert into public.event_player_stats (academy_id, event_id, player_id, goals, entered_by)
    values ('00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-00000000ee30', '00000000-0000-0000-0000-0000000e0001', 2, COACH);
  insert into public.potm_votes (academy_id, event_id, voter_id, player_id)
    values ('00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-00000000ee30', COACH, '00000000-0000-0000-0000-0000000e0001');
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.event_player_stats where event_id = '00000000-0000-0000-0000-00000000ee30';
  b := (n = 1);
  select count(*) into n from public.potm_votes where event_id = '00000000-0000-0000-0000-00000000ee30';
  b := b and n = 0;   -- the coach's vote is not the parent's to see
  b2 := false;
  begin
    update public.event_player_stats set goals = 9 where event_id = '00000000-0000-0000-0000-00000000ee30';
    if not found then b2 := true; end if;
  exception when others then b2 := true;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub','00000000-0000-0000-0000-0000000000c1','role','authenticated')::text, true);
  select count(*) into n from public.event_player_stats where event_id = '00000000-0000-0000-0000-00000000ee30';
  execute 'reset role';
  delete from public.events where id = '00000000-0000-0000-0000-00000000ee30';
  insert into rls_results values (106,'a game''s stats are the squad''s: its parent reads, cannot write, another club sees none; a vote is the voter''s',
    case when b and b2 and n=0 then 'PASS' else 'FAIL ('||n||')' end);
  -- 0203. The ticker is the squad's to read and nobody's to write directly.
  insert into public.events (id, academy_id, team_id, type, title, starts_at, created_by)
    values ('00000000-0000-0000-0000-00000000ee40', '00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-0000000d0008', 'match', 'rls probe live', now() - interval '1 hour', COACH);
  insert into public.event_ticker (academy_id, event_id, kind, created_by)
    values ('00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-00000000ee40', 'kick_off', COACH);
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.event_ticker where event_id = '00000000-0000-0000-0000-00000000ee40';
  b := (n = 1);
  b2 := false;
  begin
    insert into public.event_ticker (academy_id, event_id, kind, created_by)
      values ('00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-00000000ee40', 'goal_for', PARENT);
  exception when others then b2 := true;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub','00000000-0000-0000-0000-0000000000c1','role','authenticated')::text, true);
  select count(*) into n from public.event_ticker where event_id = '00000000-0000-0000-0000-00000000ee40';
  execute 'reset role';
  delete from public.events where id = '00000000-0000-0000-0000-00000000ee40';
  insert into rls_results values (107,'the ticker is the squad''s to read and nobody''s to write directly; another club sees none',
    case when b and b2 and n=0 then 'PASS' else 'FAIL ('||n||')' end);
  -- 0204. A family's pulse is its own; a parent sees nobody else's and
  -- cannot write one directly.
  insert into public.events (id, academy_id, team_id, type, title, starts_at, created_by)
    values ('00000000-0000-0000-0000-00000000ee50', '00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-0000000d0008', 'match', 'rls probe pulse', now() - interval '1 day', COACH);
  insert into public.event_pulse (academy_id, event_id, profile_id, mood)
    values ('00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-00000000ee50', '00000000-0000-0000-0000-0000000000b2', 1);
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.event_pulse where event_id = '00000000-0000-0000-0000-00000000ee50';
  b2 := false;
  begin
    insert into public.event_pulse (academy_id, event_id, profile_id, mood)
      values ('00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-00000000ee50', PARENT, 3);
  exception when others then b2 := true;
  end;
  execute 'reset role';
  delete from public.events where id = '00000000-0000-0000-0000-00000000ee50';
  insert into rls_results values (108,'a family''s pulse is its own: another parent sees none and cannot write one directly',
    case when n=0 and b2 then 'PASS' else 'FAIL ('||n||')' end);
  -- 0205. A support request is its writer's and Squadroom's; a club's
  -- sponsors are its members' to see, its staff's to keep.
  insert into public.support_requests (id, academy_id, profile_id, subject, body)
    values ('00000000-0000-0000-0000-00000000ee60', '00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-0000000000b2', 'rls probe', 'rls probe');
  insert into public.academy_sponsors (id, academy_id, name)
    values ('00000000-0000-0000-0000-00000000ee61', '00000000-0000-0000-0000-0000000a0001', 'rls probe sponsor');
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.support_requests where id = '00000000-0000-0000-0000-00000000ee60';
  b := (n = 0);   -- another family's request
  select count(*) into n from public.academy_sponsors where id = '00000000-0000-0000-0000-00000000ee61';
  b := b and n = 1;   -- the club's sponsor, readable
  b2 := false;
  begin
    insert into public.academy_sponsors (academy_id, name) values ('00000000-0000-0000-0000-0000000a0001', 'rls parent sponsor');
  exception when others then b2 := true;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub','00000000-0000-0000-0000-0000000000c1','role','authenticated')::text, true);
  select count(*) into n from public.academy_sponsors where id = '00000000-0000-0000-0000-00000000ee61';
  execute 'reset role';
  delete from public.support_requests where id = '00000000-0000-0000-0000-00000000ee60';
  delete from public.academy_sponsors where id = '00000000-0000-0000-0000-00000000ee61';
  insert into rls_results values (109,'a support request is its writer''s; a club''s sponsors are its members'' to see, its staff''s to keep, nobody else''s',
    case when b and b2 and n=0 then 'PASS' else 'FAIL ('||n||')' end);
  -- 0206. A game's video is the squad's to see, the coach's to add, and
  -- nobody's to write directly.
  insert into public.events (id, academy_id, team_id, type, title, starts_at, created_by)
    values ('00000000-0000-0000-0000-00000000ee70', '00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-0000000d0008', 'match', 'rls probe video', now() - interval '1 day', COACH);
  insert into public.event_videos (academy_id, event_id, kind, url, added_by)
    values ('00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-00000000ee70', 'link', 'https://example.com/rls', COACH);
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.event_videos where event_id = '00000000-0000-0000-0000-00000000ee70';
  b := (n = 1);
  b2 := false;
  begin
    insert into public.event_videos (academy_id, event_id, kind, url, added_by)
      values ('00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-00000000ee70', 'link', 'https://example.com/parent', PARENT);
  exception when others then b2 := true;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub','00000000-0000-0000-0000-0000000000c1','role','authenticated')::text, true);
  select count(*) into n from public.event_videos where event_id = '00000000-0000-0000-0000-00000000ee70';
  execute 'reset role';
  delete from public.events where id = '00000000-0000-0000-0000-00000000ee70';
  insert into rls_results values (110,'a game''s video is the squad''s to see, nobody''s to write directly, and another club sees none',
    case when b and b2 and n=0 then 'PASS' else 'FAIL ('||n||')' end);

  -- 0208. A coach runs their squad, not the club: starting a competition
  -- is the staff's. (0022 let any coach of the organisation do it, and the
  -- Admin hub offered it; both changed on 4 Nov 2026.)
  perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  b := false;
  begin
    insert into public.competitions (organiser_id, name, type, season, status, mode, visibility, created_by)
      values (ACAD_A, 'rls probe coach cup', 'tournament', '2026', 'active', 'managed', 'participants', MARCUS);
  exception when others then b := true;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
  b2 := false;
  begin
    insert into public.competitions (organiser_id, name, type, season, status, mode, visibility, created_by)
      values (ACAD_A, 'rls probe owner cup', 'tournament', '2026', 'active', 'managed', 'participants', COACH);
    b2 := true;
  exception when others then b2 := false;
  end;
  execute 'reset role';
  delete from public.competitions where name in ('rls probe coach cup', 'rls probe owner cup');
  insert into rls_results values (111,'a coach cannot start a competition under the club''s name; its owner can',
    case when b and b2 then 'PASS' else 'FAIL (coach refused '||b||', owner allowed '||b2||')' end);

  -- 0209. A club's colours and logo are its owner's and admins' to change:
  -- not a coach's, not a family's. Tried as each of them, on every branding
  -- column — each write a self-assignment, so a broken rule is reported
  -- without changing anybody's colours.
  -- 112.
  perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  with u as (update public.academies set primary_colour = primary_colour, secondary_colour = secondary_colour, logo_url = logo_url
              where id = ACAD_A returning 1)
  select count(*) into n from u;
  b := (n = 0);
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  with u as (update public.academies set secondary_colour = secondary_colour where id = ACAD_A returning 1)
  select count(*) into n from u;
  b := b and (n = 0);
  perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
  with u as (update public.academies set secondary_colour = secondary_colour where id = ACAD_A returning 1)
  select count(*) into n from u;
  b2 := (n = 1);
  execute 'reset role';
  insert into rls_results values (112,'a club''s colours and logo: its owner can change them; its coach and its families cannot',
    case when b and b2 then 'PASS' else 'FAIL (coach and parent refused '||b||', owner allowed '||b2||')' end);

  -- 113. Appearance is a person's own: they can change theirs, and nobody
  -- else's.
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  with u as (update public.profiles set appearance = appearance, colour_mode = colour_mode where id = PARENT returning 1)
  select count(*) into n from u;
  b := (n = 1);
  with u as (update public.profiles set appearance = appearance where id = MARCUS returning 1)
  select count(*) into n from u;
  b2 := (n = 0);
  execute 'reset role';
  insert into rls_results values (113,'a parent can change their own appearance and nobody else''s',
    case when b and b2 then 'PASS' else 'FAIL (own allowed '||b||', another refused '||b2||')' end);

  -- 0211. A child is counted once. Two guardians answer the same game
  -- differently (yes an hour ago, maybe now): the coach's tally counts the
  -- child once, as their latest answer, and the availability grid agrees.
  -- 114.
  select pg.player_id, min(pg.profile_id::text)::uuid, max(pg.profile_id::text)::uuid
    into v_kid, v_g1, v_g2
    from public.player_guardians pg
    join public.players pl on pl.id = pg.player_id and pl.team_id = '00000000-0000-0000-0000-0000000d0008'
   group by pg.player_id having count(*) >= 2 limit 1;
  if v_kid is null then
    insert into rls_results values (114, 'a child with two guardians is counted once', 'SKIP (no U8 child with two guardians in the seed)');
  else
    insert into public.events (academy_id, team_id, type, title, starts_at, ends_at)
      values (ACAD_A, '00000000-0000-0000-0000-0000000d0008', 'match', 'rls probe 114', now() + interval '3 days', now() + interval '3 days 1 hour')
      returning id into v_ev114;
    insert into public.event_rsvps (academy_id, event_id, profile_id, player_id, status, updated_at)
      values (ACAD_A, v_ev114, v_g1, v_kid, 'yes', now() - interval '1 hour'),
             (ACAD_A, v_ev114, v_g2, v_kid, 'maybe', now());
    select count(*) into v_roster from public.players where team_id = '00000000-0000-0000-0000-0000000d0008';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    select s.going, s.maybe, s.going + s.maybe + s.out_count + s.no_reply into v_going, v_maybe, v_total
      from public.event_rsvp_summary(v_ev114) s;
    begin
      -- A wide window: other suites' events can sit before the probe's (22 Nov 2026: a full run left several).
      v_grid := public.availability_grid('00000000-0000-0000-0000-0000000d0008', 50, 0);
    exception when others then
      v_grid := jsonb_build_object('refused', sqlerrm);
    end;
    execute 'reset role';
    b := v_going = 0 and v_maybe = 1 and v_total = v_roster;
    b2 := coalesce((select (x->>'going')::int from jsonb_array_elements(v_grid->'events') x where x->>'id' = v_ev114::text), -1) = 0;
    delete from public.events where id = v_ev114;
    insert into rls_results values (114, 'a child with two guardians is counted once, as their latest answer (tally and grid)',
      case when b and b2 then 'PASS' else 'FAIL (tally going '||v_going||' maybe '||v_maybe||' total '||v_total||' of '||v_roster||'; grid ok '||b2||coalesce(' — grid refused: '||(v_grid->>'refused'), '')||')' end);
  end if;

  -- 0213. A competition's Notices (Joey, 5 Nov 2026). In SPL Season 3 the
  -- league is COACH (who owns the SPL's organisation); NRIFA's U8 and Ravens'
  -- U8 are entered, so PARENT (Sam) and OUTSIDER (a Ravens U8 parent) are
  -- families in it, MARCUS and Ravens' U8 coach are club staff. NRIFA's own
  -- Spring Gala Day has NRIFA's teams and no Ravens team.
  declare
    RAVENS_COACH constant uuid := '00000000-0000-0000-0000-0000000000c1';
    v_spl uuid; v_gala uuid; v_nch uuid; v_gch uuid; v_norg uuid; v_gorg uuid;
    v_all uuid; v_staff uuid; v_gmsg uuid;
    s_all int; s_staff int; m_all int; m_staff int; o_all int; o_staff int; rc_staff int; o_gala int; p_gala int;
  begin
    select id into v_spl from public.competitions where name = 'SPL Season 4' limit 1;
    select id into v_gala from public.competitions where name = 'Spring Gala Day' limit 1;
    select id, academy_id into v_nch, v_norg from public.channels where type = 'notices' and competition_id = v_spl;
    select id, academy_id into v_gch, v_gorg from public.channels where type = 'notices' and competition_id = v_gala;

    if v_nch is null or v_gch is null then
      insert into rls_results values (115, 'every competition has its Notices', 'FAIL (SPL '||coalesce(v_nch::text,'none')||', Gala '||coalesce(v_gch::text,'none')||')');
    else
      insert into rls_results values (115, 'every competition has its Notices',
        case when (select count(*) from public.competitions c
                    where not exists (select 1 from public.channels ch where ch.type = 'notices' and ch.competition_id = c.id)) = 0
             then 'PASS' else 'FAIL (a competition without Notices)' end);

      -- The league posts one of each, and one in the Gala.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      insert into public.messages (academy_id, channel_id, sender_id, body, audience)
      values (v_norg, v_nch, COACH, 'RLS notice: everyone', 'everyone') returning id into v_all;
      insert into public.messages (academy_id, channel_id, sender_id, body, audience)
      values (v_norg, v_nch, COACH, 'RLS notice: club staff', 'club_staff') returning id into v_staff;
      insert into public.messages (academy_id, channel_id, sender_id, body, audience)
      values (v_gorg, v_gch, COACH, 'RLS notice: the gala', 'everyone') returning id into v_gmsg;
      execute 'reset role';

      -- 116. Everyone in the competition reads it; club staff only is club staff only.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into s_all from public.messages where id = v_all;
      select count(*) into s_staff from public.messages where id = v_staff;
      select count(*) into p_gala from public.messages where id = v_gmsg;
      -- And through the chat screen's own reader, which runs as its definer.
      select s_staff + count(*) into s_staff from public.channel_messages(v_nch, null, 100) cm where cm.id = v_staff;
      select s_all * (select count(*) from public.channel_messages(v_nch, null, 100) cm where cm.id = v_all) into s_all;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into m_all from public.messages where id = v_all;
      select count(*) into m_staff from public.messages where id = v_staff;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into o_all from public.messages where id = v_all;
      select count(*) into o_staff from public.messages where id = v_staff;
      select count(*) into o_gala from public.messages where id = v_gmsg;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',RAVENS_COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into rc_staff from public.messages where id = v_staff;
      execute 'reset role';
      insert into rls_results values (116, 'a notice reaches everyone in its competition — families of both clubs, club staff — and club staff only reaches staff only',
        case when s_all = 1 and s_staff = 0 and m_all = 1 and m_staff = 1 and o_all = 1 and o_staff = 0 and rc_staff = 1 and p_gala = 1
             then 'PASS'
             else 'FAIL (Sam '||s_all||'/'||s_staff||', Marcus '||m_all||'/'||m_staff||', Ravens parent '||o_all||'/'||o_staff||', Ravens coach staff '||rc_staff||', Sam gala '||p_gala||')' end);
      -- 117. And nobody outside it: the Ravens parent is in the SPL, not in NRIFA's gala.
      insert into rls_results values (117, 'a notice reaches only that competition''s people',
        case when o_gala = 0 then 'PASS' else 'FAIL (a Ravens parent reads the NRIFA gala''s notice)' end);

      -- 118. A club cannot post: not its coach, not the other club's coach, not a parent.
      b := true;
      foreach v_kid in array array[MARCUS, RAVENS_COACH, PARENT] loop
        perform set_config('request.jwt.claims', json_build_object('sub',v_kid,'role','authenticated')::text, true);
        execute 'set local role authenticated';
        begin
          insert into public.messages (academy_id, channel_id, sender_id, body)
          values (v_norg, v_nch, v_kid, 'RLS notice: a club tries');
          b := false;
        exception when others then null;
        end;
        execute 'reset role';
      end loop;
      -- Nor in the organiser's own gala, as one of its coaches.
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        insert into public.messages (academy_id, channel_id, sender_id, body)
        values (v_gorg, v_gch, MARCUS, 'RLS notice: a club tries');
        b := false;
      exception when others then null;
      end;
      execute 'reset role';
      insert into rls_results values (118, 'only the league posts in a competition''s Notices (no club coach, no parent)',
        case when b then 'PASS' else 'FAIL' end);

      -- 119. Nobody sees who else is in it: no member rows to read, none can
      -- be added (even by the league), no reactions, no replies.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into n from public.channel_members where channel_id = v_nch;
      b := n = 0;
      begin
        insert into public.channel_members (academy_id, channel_id, profile_id, role)
        values (v_norg, v_nch, OUTSIDER, 'member');
        b := false;
      exception when others then null;
      end;
      begin
        insert into public.messages (academy_id, channel_id, sender_id, body, reply_to_id)
        values (v_norg, v_nch, COACH, 'RLS notice: a reply', v_all);
        b := false;
      exception when others then null;
      end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        insert into public.message_reactions (message_id, profile_id, emoji) values (v_all, PARENT, '🎉');
        b := false;
      exception when others then null;
      end;
      select count(*) into n from jsonb_array_elements(public.channel_mentionables(v_nch));
      b := b and n = 0;
      execute 'reset role';
      insert into rls_results values (119, 'nobody in a competition''s Notices can see anybody else in them (no members, mentions, reactions or replies)',
        case when b then 'PASS' else 'FAIL' end);

      -- 120. Seen by: the league gets counts, never names; nobody else gets anything.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select coalesce(sum(r.total), 0) into n from public.notices_reach(v_nch, array[v_all, v_staff]) r;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into foreign_rows from public.notices_reach(v_nch, array[v_all, v_staff]);
      execute 'reset role';
      insert into rls_results values (120, 'seen-by on a notice is a count, for the league only',
        case when n > 0 and foreign_rows = 0 then 'PASS' else 'FAIL (league total '||n||', a club coach got '||foreign_rows||' rows)' end);

      -- 121. The per-person rule and the everyone-at-once rule agree, for
      -- every member of the clubs involved.
      select count(*) into n
        from (select distinct am.profile_id from public.academy_members am
               where am.academy_id in (ACAD_A, ACAD_B, v_norg)) people
       where app_private.notices_standing(v_spl, people.profile_id) is distinct from
             (select np.standing from app_private.notices_people(v_spl) np where np.profile_id = people.profile_id);
      insert into rls_results values (121, 'who is in a competition''s Notices is the same answer one at a time and all at once',
        case when n = 0 then 'PASS' else 'FAIL ('||n||' disagree)' end);

      -- 122. The push follows the audience: club staff only buzzes no parent.
      select count(*) into s_staff from public.notification_queue where dedupe_key = v_staff::text || ':' || PARENT::text;
      select count(*) into m_staff from public.notification_queue where dedupe_key = v_staff::text || ':' || MARCUS::text;
      select count(*) into s_all from public.notification_queue where dedupe_key = v_all::text || ':' || PARENT::text;
      insert into rls_results values (122, 'a notice''s push goes to whom it is for (everyone: Sam; club staff: Marcus, not Sam)',
        case when s_all = 1 and m_staff = 1 and s_staff = 0 then 'PASS'
             else 'FAIL (Sam everyone '||s_all||', Marcus staff '||m_staff||', Sam staff '||s_staff||')' end);

      -- 123. The league cannot open its Notices up, delete them, or make another.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      b := true;
      begin
        update public.channels set posting_mode = 'open' where id = v_nch;
        b := false;
      exception when others then null;
      end;
      delete from public.channels where id = v_nch;
      get diagnostics n = row_count;
      b := b and n = 0;
      begin
        insert into public.channels (academy_id, type, competition_id, name, posting_mode)
        values (v_norg, 'notices', v_spl, 'Another notices', 'hosts_only');
        b := false;
      exception when others then null;
      end;
      execute 'reset role';
      insert into rls_results values (123, 'a competition''s Notices stay one-way: not opened up, deleted or duplicated by hand',
        case when b then 'PASS' else 'FAIL' end);

      delete from public.notification_queue
       where payload->>'message_id' in (v_all::text, v_staff::text, v_gmsg::text);
      delete from public.messages where id in (v_all, v_staff, v_gmsg);
      delete from public.messages where body = 'RLS notice: a club tries';
    end if;
  end;

  -- 0214. Every account has an email — and nobody sees anybody else's but
  -- their own organisation's owners and admins.
  declare
    LEAGUE_OWNER constant uuid := '00000000-0000-0000-0000-0000000000e1';
    had_sam bool; had_marcus bool; had_out bool; v_j jsonb; r126 text; v_out public.account_emails;
  begin
    had_sam := exists (select 1 from public.account_emails where profile_id = PARENT);
    had_marcus := exists (select 1 from public.account_emails where profile_id = MARCUS);
    select * into v_out from public.account_emails where profile_id = OUTSIDER;
    had_out := v_out.profile_id is not null;
    insert into public.account_emails (profile_id, email) values (PARENT, 'sam.rls-probe@example.com') on conflict do nothing;
    insert into public.account_emails (profile_id, email) values (MARCUS, 'marcus.rls-probe@example.com') on conflict do nothing;

    -- 124. Your own, and nobody else's.
    perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    select count(*) into n from public.account_emails where profile_id = PARENT;
    select count(*) into foreign_rows from public.account_emails where profile_id <> PARENT;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',LEAGUE_OWNER,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    select count(*) into v_total from public.account_emails where profile_id in (PARENT, MARCUS);
    execute 'reset role';
    insert into rls_results values (124, 'a person reads their own email and nobody else''s (a league reads none)',
      case when n = 1 and foreign_rows = 0 and v_total = 0 then 'PASS'
           else 'FAIL (own '||n||', others '||foreign_rows||', league '||v_total||')' end);

    -- 125. Staff see their own members' emails, only: NRIFA's owner sees Sam's;
    -- not Ravens'; NRIFA's coach, Ravens' coach and the league see none of NRIFA's.
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    -- A coach who is not staff is refused outright (42501) rather than handed an empty list: either reads as "none".
    begin
      select count(*) into n from public.member_emails(ACAD_A) where profile_id = PARENT;
    exception when others then n := 0;
    end;
    b := false;
    begin perform * from public.member_emails(ACAD_B); exception when others then b := true; end;
    execute 'reset role';
    b2 := true;
    foreach v_kid in array array[MARCUS, '00000000-0000-0000-0000-0000000000c1'::uuid, LEAGUE_OWNER] loop
      perform set_config('request.jwt.claims', json_build_object('sub',v_kid,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        perform * from public.member_emails(ACAD_A);
        b2 := false;
      exception when others then null;
      end;
      execute 'reset role';
    end loop;
    insert into rls_results values (125, 'staff see emails only for their own members (no club''s coach, other club or league)',
      case when n = 1 and b and b2 then 'PASS' else 'FAIL (own members '||n||', other club refused '||b||', others refused '||b2||')' end);

    -- 126–127. The news opt-in starts off and is only ever what was ticked,
    -- with a record of each change; a placeholder address is refused.
    perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    v_j := public.set_my_email('outsider.rls-probe@example.com');
    r126 := case when (v_j->>'news')::boolean is false then 'off' else 'on' end;
    v_j := public.set_my_news(true);
    r126 := r126 || ',' || case when (v_j->>'news')::boolean then 'on' else 'off' end;
    v_j := public.set_my_news(false);
    r126 := r126 || ',' || case when (v_j->>'news')::boolean then 'on' else 'off' end;
    b := false;
    begin perform public.set_my_email('p61400000099@squadroom.invalid'); exception when others then b := true; end;
    b2 := false;
    begin perform public.set_my_email('not an email'); exception when others then b2 := true; end;
    execute 'reset role';
    select count(*) into n from public.news_consents where profile_id = OUTSIDER and email = 'outsider.rls-probe@example.com';
    insert into rls_results values (126, 'the news opt-in defaults to off, and each yes and no is kept with its time',
      case when r126 = 'off,on,off' and n = 2 then 'PASS' else 'FAIL ('||r126||', '||n||' records)' end);
    insert into rls_results values (127, 'an address nobody reads, or no address at all, is refused',
      case when b and b2 then 'PASS' else 'FAIL' end);

    -- 128. The addresses for emailing a notice are the server's alone.
    insert into rls_results values (128, 'a signed-in person cannot ask for a notice''s email list',
      case when not has_function_privilege('authenticated', 'public.notice_email_recipients(uuid)', 'execute')
            and not has_function_privilege('anon', 'public.notice_email_recipients(uuid)', 'execute')
           then 'PASS' else 'FAIL' end);

    -- 129. And no email rides on a profile, which every clubmate can read.
    select count(*) into n from information_schema.columns
     where table_schema = 'public' and table_name = 'profiles' and column_name ilike '%email%';
    select count(*) into foreign_rows from pg_policies where schemaname = 'public' and tablename = 'account_emails';
    insert into rls_results values (129, 'no email on profiles; account_emails has one policy, your own',
      case when n = 0 and foreign_rows = 1 then 'PASS' else 'FAIL (profile email columns '||n||', policies '||foreign_rows||')' end);

    delete from public.news_consents where email = 'outsider.rls-probe@example.com';
    if had_out then
      update public.account_emails
         set email = v_out.email, verified_at = v_out.verified_at, news_opt_in_at = v_out.news_opt_in_at
       where profile_id = OUTSIDER;
    else
      delete from public.account_emails where profile_id = OUTSIDER;
    end if;
    if not had_sam then delete from public.account_emails where profile_id = PARENT; end if;
    if not had_marcus then delete from public.account_emails where profile_id = MARCUS; end if;
  end;

  -- 0215. A teenager's login, with a parent's yes. Probed inside a block that
  -- rolls itself back: the verdicts are kept, the memberships are not.
  declare
    LEO constant uuid := '00000000-0000-0000-0000-0000000e0001';
    U12 constant uuid := '00000000-0000-0000-0000-0000000d0012';
    v_teen uuid; r130 text; r131 text; r132 text; r133 text;
  begin
    begin
      -- 0570: a player's login also needs the club's switch, which no club has by default. Lent for 130–133, inside the rollback.
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'player_accounts') on conflict do nothing;
      -- 130. An under-13 cannot have a login, by invitation or by linking.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      b := false;
      begin perform public.invite_player_login(LEO, 'leo.rls-probe@example.com'); exception when others then b := true; end;
      execute 'reset role';
      b2 := false;
      begin update public.players set profile_id = OUTSIDER where id = LEO; exception when others then b2 := true; end;
      r130 := case when b and b2 then 'PASS' else 'FAIL (invite refused '||b||', link refused '||b2||')' end;

      -- A fourteen-year-old in U12, Sam their guardian.
      insert into public.players (academy_id, team_id, full_name, dob)
      values (ACAD_A, U12, 'RLS Probe Teen', (current_date - interval '14 years')::date)
      returning id into v_teen;
      insert into public.player_guardians (academy_id, player_id, profile_id, relationship, is_primary)
      values (ACAD_A, v_teen, PARENT, 'parent', true);

      -- 132. Their login needs their own address, not the parent's.
      insert into public.account_emails (profile_id, email) values (PARENT, 'sam.rls-probe@example.com') on conflict do nothing;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      b := false;
      begin perform public.invite_player_login(v_teen, (select email from public.account_emails where profile_id = PARENT)); exception when others then b := true; end;
      perform public.invite_player_login(v_teen, 'teen.rls-probe@example.com');
      execute 'reset role';
      r132 := case when b then 'PASS' else 'FAIL' end;

      -- 133. Nobody but a guardian invites or approves: not a stranger, not the coach.
      b := true;
      foreach v_kid in array array[OUTSIDER, MARCUS] loop
        perform set_config('request.jwt.claims', json_build_object('sub',v_kid,'role','authenticated')::text, true);
        execute 'set local role authenticated';
        begin perform public.invite_player_login(v_teen, 'someone.rls-probe@example.com'); b := false; exception when others then null; end;
        begin perform public.decide_player_login(v_teen, true); b := false; exception when others then null; end;
        execute 'reset role';
      end loop;
      r133 := case when b then 'PASS' else 'FAIL' end;

      -- 131. The teenager signs in (OUTSIDER plays the part) and WAITS: no
      -- membership, no link, no squad place until Sam says yes — and none
      -- can be made by hand meanwhile. Then yes, and they are in.
      update public.player_logins set profile_id = OUTSIDER, status = 'waiting', claimed_at = now() where player_id = v_teen;
      select count(*) into n from public.academy_members where academy_id = ACAD_A and profile_id = OUTSIDER and role = 'player';
      b := false;
      begin update public.players set profile_id = OUTSIDER where id = v_teen; exception when others then b := true; end;
      b2 := false;
      begin insert into public.team_members (academy_id, team_id, profile_id, role) values (ACAD_A, U12, OUTSIDER, 'player');
      exception when others then b2 := true; end;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.decide_player_login(v_teen, true);
      execute 'reset role';
      select count(*) into v_total from public.players where id = v_teen and profile_id = OUTSIDER;
      select count(*) into foreign_rows from public.team_members where team_id = U12 and profile_id = OUTSIDER and role = 'player';
      -- 0570: approved, a teenager is a member on their squad — and is NOT written into players.profile_id (an adult's link).
      r131 := case when n = 0 and b and b2 and v_total = 0 and foreign_rows = 1 then 'PASS'
                   else 'FAIL (member before '||n||', link refused '||b||', squad refused '||b2||', linked after '||v_total||', in squad after '||foreign_rows||')' end;

      raise exception 'rls-probe-rollback';
    exception when others then
      if sqlerrm <> 'rls-probe-rollback' then
        r130 := coalesce(r130, 'FAIL (stopped: '||sqlerrm||')');
        r131 := coalesce(r131, 'FAIL (stopped: '||sqlerrm||')');
        r132 := coalesce(r132, 'FAIL (stopped: '||sqlerrm||')');
        r133 := coalesce(r133, 'FAIL (stopped: '||sqlerrm||')');
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (130, 'an under-13 cannot get a login, by invitation or by linking', r130);
    insert into rls_results values (131, 'a 13-and-over login waits for a parent''s approval, and nothing can be linked meanwhile', r131);
    insert into rls_results values (132, 'a child''s login needs their own email, not the parent''s', r132);
    insert into rls_results values (133, 'only a guardian invites or approves a child''s login', r133);
  end;

  -- 0218. A score tap sent twice — its answer lost to the signal — counts
  -- once, and a replayed kick-off is not refused. Rolled back, like 130–133.
  declare r134 text; v_ev134 uuid;
  begin
    begin
      insert into public.staff_clearances (academy_id, profile_id, kind, number, outcome, expires_on, verified_by)
      values (ACAD_A, MARCUS, 'wwcc', 'RLS134', 'cleared', current_date + 300, COACH) on conflict do nothing;
      insert into public.events (academy_id, team_id, type, title, opponent, starts_at, ends_at)
      values (ACAD_A, '00000000-0000-0000-0000-0000000d0008', 'match', 'RLS 134', 'Probe', now() - interval '20 minutes', now() + interval '40 minutes')
      returning id into v_ev134;
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.live_tick(v_ev134, 'kick_off', p_client_id => 'bbbbbbbb-0000-0000-0000-000000000134');
      perform public.live_tick(v_ev134, 'kick_off', p_client_id => 'bbbbbbbb-0000-0000-0000-000000000134');
      perform public.live_tick(v_ev134, 'goal_for', p_client_id => 'bbbbbbbb-0000-0000-0000-000000001340');
      perform public.live_tick(v_ev134, 'goal_for', p_client_id => 'bbbbbbbb-0000-0000-0000-000000001340');
      execute 'reset role';
      select case when count(*) filter (where kind = 'goal_for') = 1 and count(*) filter (where kind = 'kick_off') = 1
                  then 'PASS' else 'FAIL ('||count(*)||' ticks)' end
        into r134 from public.event_ticker where event_id = v_ev134;
      raise exception 'rls-probe-rollback';
    exception when others then
      if sqlerrm <> 'rls-probe-rollback' then r134 := 'FAIL (stopped: '||sqlerrm||')'; end if;
    end;
    execute 'reset role';
    insert into rls_results values (134, 'a score tap sent twice counts once, and a replayed kick-off is not refused', r134);
  end;

  -- 0221. Last season's players are offered their places. Rolled back, like
  -- 130–134: a squad of next season rolled from U8, its program for four,
  -- with Leo and Zoe (Sam's) and Arjun on it, and Mila already registered.
  declare
    LEO   constant uuid := '00000000-0000-0000-0000-0000000e0001';
    ARJUN constant uuid := '00000000-0000-0000-0000-0000000e0002';
    MILA  constant uuid := '00000000-0000-0000-0000-0000000e0003';
    HANA  constant uuid := '00000000-0000-0000-0000-0000000e0004';
    ZOE   constant uuid := '00000000-0000-0000-0000-0000000e0006';
    ARJUN_PARENT constant uuid := '00000000-0000-0000-0000-0000000000b2';
    HANA_PARENT  constant uuid := '00000000-0000-0000-0000-0000000000b4';
    v_nx uuid; v_sp uuid; v_res jsonb; v_res2 jsonb; v_leo uuid; v_zoe uuid; v_arjun uuid; v_told int; v_want int;
    r135 text; r136 text; r137 text; r138 text; r139 text; r140 text;
  begin
    begin
      insert into public.teams (academy_id, name, age_group, season, status, capacity, rolled_from, created_by)
      values (ACAD_A, 'RLS Next U9', 'U9', 'RLS-next', 'active', 4, '00000000-0000-0000-0000-0000000d0008', COACH)
      returning id into v_nx;
      insert into public.programs (academy_id, name, kind, status, season, team_id, capacity, created_by)
      values (ACAD_A, 'RLS Next U9 — RLS-next season', 'squad', 'open', 'RLS-next', v_nx, 4, COACH)
      returning id into v_sp;
      update public.players set team_id = v_nx where id in (LEO, ZOE, ARJUN, MILA);
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      insert into public.program_registrations (academy_id, program_id, player_id, submitted_by, status)
      values (ACAD_A, v_sp, MILA, COACH, 'approved');

      -- 135. Only staff offer them: not a parent, a coach who is not staff, or another club.
      b := true;
      foreach v_kid in array array[PARENT, MARCUS, OUTSIDER] loop
        perform set_config('request.jwt.claims', json_build_object('sub',v_kid,'role','authenticated')::text, true);
        execute 'set local role authenticated';
        begin perform public.offer_returning_places(ACAD_A, 'RLS-next', current_date + 10); b := false; exception when others then null; end;
        execute 'reset role';
      end loop;
      r135 := case when b then 'PASS' else 'FAIL' end;

      -- 136. The owner offers: Leo, Zoe and Arjun, not Mila; every guardian
      -- told once. Sent again with the same date, nobody is told twice.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_res := public.offer_returning_places(ACAD_A, 'RLS-next', current_date + 10);
      v_res2 := public.offer_returning_places(ACAD_A, 'RLS-next', current_date + 10);
      execute 'reset role';
      select count(*) into n from public.offers where squad_program_id = v_sp and kind = 'returning' and status = 'open';
      select id into v_leo from public.offers where squad_program_id = v_sp and player_id = LEO;
      select id into v_zoe from public.offers where squad_program_id = v_sp and player_id = ZOE;
      select id into v_arjun from public.offers where squad_program_id = v_sp and player_id = ARJUN;
      select count(*) into v_told from public.notification_queue
       where kind = 'offer' and payload->>'offer_id' in (v_leo::text, v_zoe::text, v_arjun::text);
      select count(*) into v_want from public.player_guardians where player_id in (LEO, ZOE, ARJUN);
      r136 := case when (v_res->>'offered')::int = 3 and (v_res->>'skipped')::int = 1 and n = 3
                         and (v_res2->>'offered')::int = 0 and (v_res2->>'unchanged')::int = 3
                         and v_want > 0 and v_told = v_want
                    then 'PASS'
                    else 'FAIL ('||v_res::text||' then '||v_res2::text||'; '||n||' open; told '||v_told||' of '||v_want||')' end;

      -- 137. An open offer holds its place: Mila's registration and three
      -- offers fill four, so a newcomer (Hana) is waitlisted — and Leo,
      -- offered, is accepted though the program is now for 2017 births.
      perform set_config('request.jwt.claims', json_build_object('sub',HANA_PARENT,'role','authenticated')::text, true);
      insert into public.program_registrations (academy_id, program_id, player_id, submitted_by, status)
      values (ACAD_A, v_sp, HANA, HANA_PARENT, 'pending');
      update public.programs set born_from_year = 2017, born_to_year = 2017 where id = v_sp;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_res := public.accept_offer(v_leo);
      execute 'reset role';
      r137 := case when (select status::text from public.program_registrations where program_id = v_sp and player_id = HANA) = 'waitlisted'
                     and (select status::text from public.program_registrations where program_id = v_sp and player_id = LEO) = 'approved'
                     and (select status::text from public.offers where id = v_leo) = 'accepted'
                     and v_res->>'waiting_for' is null
                    then 'PASS'
                    else 'FAIL (Hana '||coalesce((select status::text from public.program_registrations where program_id = v_sp and player_id = HANA), 'none')
                         ||', Leo '||coalesce((select status::text from public.program_registrations where program_id = v_sp and player_id = LEO), 'none')||', '||v_res::text||')' end;

      -- 138. Where PlayFootball comes first, accepting holds the place as
      -- pending for the club to confirm, and asks for no money yet.
      update public.programs set requires_official_rego = true where id = v_sp;
      update public.players set official_status = 'unknown' where id = ZOE;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_res := public.accept_offer(v_zoe);
      execute 'reset role';
      r138 := case when (select status::text from public.program_registrations where program_id = v_sp and player_id = ZOE) = 'pending'
                     and (select status::text from public.offers where id = v_zoe) = 'accepted'
                     and v_res->>'waiting_for' = 'playfootball' and v_res->>'payment_request_id' is null
                    then 'PASS' else 'FAIL ('||v_res::text||')' end;

      -- 139. Only the child's guardian answers (Sam cannot decline Arjun's),
      -- and a "no" takes the child off the squad and frees the place.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      b := false;
      begin perform public.decline_offer(v_arjun); exception when others then b := true; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',ARJUN_PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.decline_offer(v_arjun);
      execute 'reset role';
      r139 := case when b and (select team_id from public.players where id = ARJUN) is null
                     and (select status::text from public.offers where id = v_arjun) = 'declined'
                     and app_private.program_spots_left(v_sp) = 1
                    then 'PASS'
                    else 'FAIL (Sam refused '||b||'; Arjun''s squad '||coalesce((select team_id::text from public.players where id = ARJUN), 'none')
                         ||'; places left '||coalesce(app_private.program_spots_left(v_sp)::text, 'null')||')' end;

      -- 140. An offer is from a trial or for a returning player — never
      -- neither, never both — and nobody writes one by hand.
      b := false;
      begin
        insert into public.offers (academy_id, kind, player_id, squad_program_id, expires_at)
        values (ACAD_A, 'trial', HANA, v_sp, now() + interval '1 day');
      exception when check_violation then b := true; end;
      b2 := false;
      begin
        insert into public.offers (academy_id, kind, trial_registration_id, player_id, squad_program_id, expires_at)
        values (ACAD_A, 'returning', (select id from public.program_registrations where program_id = v_sp and player_id = MILA),
                HANA, v_sp, now() + interval '1 day');
      exception when check_violation then b2 := true; end;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      n := 0;
      begin
        insert into public.offers (academy_id, kind, player_id, squad_program_id, expires_at)
        values (ACAD_A, 'returning', HANA, v_sp, now() + interval '1 day');
        n := 1;
      exception when others then null; end;
      execute 'reset role';
      r140 := case when b and b2 and n = 0 then 'PASS'
                   else 'FAIL (trial with none refused '||b||', returning with one refused '||b2||', by hand '||n||')' end;

      raise exception 'rls-probe-rollback';
    exception when others then
      if sqlerrm <> 'rls-probe-rollback' then
        r135 := coalesce(r135, 'FAIL (stopped: '||sqlerrm||')');
        r136 := coalesce(r136, 'FAIL (stopped: '||sqlerrm||')');
        r137 := coalesce(r137, 'FAIL (stopped: '||sqlerrm||')');
        r138 := coalesce(r138, 'FAIL (stopped: '||sqlerrm||')');
        r139 := coalesce(r139, 'FAIL (stopped: '||sqlerrm||')');
        r140 := coalesce(r140, 'FAIL (stopped: '||sqlerrm||')');
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (135, 'only staff offer next season''s places (not a parent, a coach, another club)', r135);
    insert into rls_results values (136, 'each returning child not yet registered is offered their place once, and their guardians told once', r136);
    insert into rls_results values (137, 'an open offer holds its place against a newcomer; the offered child is accepted outside the birth year', r137);
    insert into rls_results values (138, 'where PlayFootball comes first, an accepted offer holds the place as pending and asks no money', r138);
    insert into rls_results values (139, 'only the child''s guardian answers, and a "no" takes the child off the squad and frees the place', r139);
    insert into rls_results values (140, 'an offer is from a trial or for a returning player, and nobody writes one by hand', r140);
  end;

  -- 0223. The game in pictures. Rolled back, like 130–140: a U8 game that
  -- has been played, two photos on it, Marcus its coach, Sam a family in
  -- it, Ben Carter a family of other squads. (Adding through the bucket is
  -- test-match-photos': files are written through the Storage API.)
  declare
    U8    constant uuid := '00000000-0000-0000-0000-0000000d0008';
    OTHER constant uuid := '00000000-0000-0000-0000-0000000000b9';
    v_ev uuid; v_dir text; v_res jsonb; v_p1 uuid; v_p2 uuid; v_seen int; v_other int; v_told int;
    r141 text; r142 text; r143 text; r144 text; r145 text;
  begin
    begin
      insert into public.staff_clearances (academy_id, profile_id, kind, number, outcome, expires_on, verified_by)
      values (ACAD_A, MARCUS, 'wwcc', 'RLS141', 'cleared', current_date + 300, COACH) on conflict do nothing;
      insert into public.events (academy_id, team_id, type, title, opponent, starts_at, ends_at)
      values (ACAD_A, U8, 'match', 'RLS 141', 'Probe', now() - interval '3 hours', now() - interval '2 hours')
      returning id into v_ev;
      v_dir := ACAD_A::text || '/' || v_ev::text || '/';
      insert into public.event_photos (academy_id, event_id, storage_path, thumb_path, added_by)
      values (ACAD_A, v_ev, v_dir || 'a.jpg', v_dir || 'a.thumb.jpg', MARCUS) returning id into v_p1;
      insert into public.event_photos (academy_id, event_id, storage_path, thumb_path, added_by)
      values (ACAD_A, v_ev, v_dir || 'b.jpg', v_dir || 'b.thumb.jpg', MARCUS) returning id into v_p2;

      -- 141. The squad's family sees the game's photos; a family of other
      -- squads sees none, and cannot open the game's list.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_seen from public.event_photos where event_id = v_ev;
      v_res := public.match_photos(v_ev);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OTHER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_other from public.event_photos where event_id = v_ev;
      b := false;
      begin perform public.match_photos(v_ev); exception when others then b := true; end;
      execute 'reset role';
      r141 := case when v_seen = 2 and jsonb_array_length(v_res -> 'photos') = 2 and not (v_res ->> 'can_add')::boolean
                         and v_other = 0 and b
                    then 'PASS' else 'FAIL (family sees '||v_seen||', other squad sees '||v_other||', other refused '||b||')' end;

      -- 142. Nobody writes a photo's row by hand, coach or family.
      n := 0;
      foreach v_kid in array array[MARCUS, PARENT] loop
        perform set_config('request.jwt.claims', json_build_object('sub',v_kid,'role','authenticated')::text, true);
        execute 'set local role authenticated';
        begin
          insert into public.event_photos (academy_id, event_id, storage_path, added_by) values (ACAD_A, v_ev, v_dir || 'by-hand.jpg', v_kid);
          n := n + 1;
        exception when others then null; end;
        begin
          update public.event_photos set hidden_at = null, hidden_by = null where id = v_p1;
          if found then n := n + 1; end if;
        exception when others then null; end;
        execute 'reset role';
      end loop;
      r142 := case when n = 0 then 'PASS' else 'FAIL ('||n||' written by hand)' end;

      -- 143. Only the squad's coach adds photos, only into the game's own
      -- folder, and only files that have uploaded.
      b := true;
      foreach v_kid in array array[PARENT, OTHER] loop
        perform set_config('request.jwt.claims', json_build_object('sub',v_kid,'role','authenticated')::text, true);
        execute 'set local role authenticated';
        begin perform public.add_match_photos(v_ev, jsonb_build_array(jsonb_build_object('path', v_dir || 'c.jpg'))); b := false;
        exception when others then null; end;
        execute 'reset role';
      end loop;
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      b2 := false;
      begin perform public.add_match_photos(v_ev, jsonb_build_array(jsonb_build_object('path', ACAD_B::text || '/' || v_ev::text || '/c.jpg')));
      exception when others then b2 := (sqlerrm like '%this game''s folder%'); end;
      n := 0;
      begin perform public.add_match_photos(v_ev, jsonb_build_array(jsonb_build_object('path', v_dir || 'never-uploaded.jpg')));
      exception when others then n := case when sqlerrm like '%did not finish uploading%' then 1 else 0 end; end;
      execute 'reset role';
      r143 := case when b and b2 and n = 1 then 'PASS'
                   else 'FAIL (others refused '||b||', another folder refused '||b2||', a missing file refused '||(n = 1)||')' end;

      -- 144. Sam takes one down: gone for Sam at once, still there for the
      -- coach marked hidden, the coach told; only the coach puts it back.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.take_down_match_photo(v_p1);
      select count(*) into v_seen from public.event_photos where event_id = v_ev;
      b := app_private.may_see_match_photo(v_dir || 'a.jpg') or app_private.may_see_match_photo(v_dir || 'a.thumb.jpg');
      b2 := false;
      begin perform public.restore_match_photo(v_p1); exception when others then b2 := true; end;
      execute 'reset role';
      select count(*) into v_told from public.notification_queue
       where kind = 'photo_hidden' and payload->>'photo_id' = v_p1::text and profile_id = MARCUS;
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_res := public.match_photos(v_ev);
      n := case when app_private.may_see_match_photo(v_dir || 'a.jpg') then 1 else 0 end;
      perform public.restore_match_photo(v_p1);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_other from public.event_photos where event_id = v_ev;
      execute 'reset role';
      r144 := case when v_seen = 1 and not b and b2 and v_told = 1 and n = 1 and v_other = 2
                         and exists (select 1 from jsonb_array_elements(v_res -> 'photos') x where (x ->> 'id')::uuid = v_p1 and (x ->> 'hidden')::boolean)
                    then 'PASS'
                    else 'FAIL (Sam sees '||v_seen||' after, can still open it '||b||', Sam cannot restore '||b2||', coach told '||v_told
                         ||', coach sees it '||n||', back for Sam '||v_other||')' end;

      -- 145. The bucket is private, and its read rule is the row's.
      select count(*) into n from storage.buckets where id = 'match-photos' and not public;
      select count(*) into v_seen from pg_policies
       where schemaname = 'storage' and tablename = 'objects' and policyname = 'match_photos_read'
         and qual like '%may_see_match_photo%';
      perform set_config('request.jwt.claims', json_build_object('sub',OTHER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      b := app_private.may_see_match_photo(v_dir || 'b.jpg');
      execute 'reset role';
      r145 := case when n = 1 and v_seen = 1 and not b then 'PASS' else 'FAIL (private '||n||', rule '||v_seen||', other squad can open '||b||')' end;

      raise exception 'rls-probe-rollback';
    exception when others then
      if sqlerrm <> 'rls-probe-rollback' then
        r141 := coalesce(r141, 'FAIL (stopped: '||sqlerrm||')');
        r142 := coalesce(r142, 'FAIL (stopped: '||sqlerrm||')');
        r143 := coalesce(r143, 'FAIL (stopped: '||sqlerrm||')');
        r144 := coalesce(r144, 'FAIL (stopped: '||sqlerrm||')');
        r145 := coalesce(r145, 'FAIL (stopped: '||sqlerrm||')');
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (141, 'a game''s photos: its squad''s families see them, other squads see none', r141);
    insert into rls_results values (142, 'nobody writes a photo''s row by hand, coach or family', r142);
    insert into rls_results values (143, 'only the squad''s coach adds photos, into the game''s own folder, of files that uploaded', r143);
    insert into rls_results values (144, 'a family takes a photo down at once; the coach still sees it, is told, and alone puts it back', r144);
    insert into rls_results values (145, 'the photos bucket is private and its read rule is the photo''s row', r145);
  end;

  -- 0224. Two steps means two steps. Rolled back: the owner and Marcus turn
  -- two-step on; the owner is also given a league role and platform admin.
  declare
    U8  constant uuid := '00000000-0000-0000-0000-0000000d0008';
    LEO constant uuid := '00000000-0000-0000-0000-0000000e0001';
    s_before boolean; s_weak boolean; s_strong boolean; m_weak boolean; refused boolean;
    c_weak boolean; c_strong boolean; l_weak int; l_strong int; p_weak boolean; p_strong boolean; g_sam boolean; s_sam boolean;
    r146 text; r147 text; r148 text; r149 text;
  begin
    begin
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated','aal','aal1')::text, true);
      execute 'set local role authenticated';
      s_before := coalesce(app_private.is_academy_staff(ACAD_A), false);
      execute 'reset role';
      insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
      values (gen_random_uuid(), COACH, 'rls-probe-owner', 'totp', 'verified', now(), now()),
             (gen_random_uuid(), MARCUS, 'rls-probe-coach', 'totp', 'verified', now(), now());
      insert into public.staff_clearances (academy_id, profile_id, kind, number, outcome, expires_on, verified_by)
      values (ACAD_A, MARCUS, 'wwcc', 'RLS146', 'cleared', current_date + 300, COACH) on conflict do nothing;
      insert into public.league_roles (academy_id, profile_id, role) values (ACAD_A, COACH, 'competition_manager');
      insert into public.platform_admins (profile_id, note) values (COACH, 'rls probe') on conflict do nothing;

      -- 146/147. The owner, two-step on, password only (aal1): no staff or
      -- coaching powers, a staff-only function refuses — still a member.
      -- With the second step (aal2): staff again.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated','aal','aal1')::text, true);
      execute 'set local role authenticated';
      s_weak := coalesce(app_private.is_academy_staff(ACAD_A), false) or coalesce(app_private.is_academy_coach(ACAD_A), false);
      refused := false;
      begin perform public.rollover_report(ACAD_A, '2026'); exception when others then refused := true; end;
      m_weak := coalesce(app_private.is_academy_member(ACAD_A), false);
      select cardinality(app_private.league_roles_of(ACAD_A)) into l_weak;
      p_weak := coalesce(app_private.is_platform_admin(), false);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      s_strong := coalesce(app_private.is_academy_staff(ACAD_A), false);
      select cardinality(app_private.league_roles_of(ACAD_A)) into l_strong;
      p_strong := coalesce(app_private.is_platform_admin(), false);
      execute 'reset role';
      r146 := case when s_before and not s_weak and refused and s_strong then 'PASS'
                   else 'FAIL (staff before '||s_before||', with a password only '||s_weak||', refused '||refused||', with both steps '||s_strong||')' end;
      r147 := case when m_weak then 'PASS' else 'FAIL (not even a member)' end;

      -- 148. Marcus coaches U8 with two-step on: not its coach on a password
      -- alone, its coach with the second step.
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated','aal','aal1')::text, true);
      execute 'set local role authenticated';
      c_weak := coalesce(app_private.is_team_coach(U8), false);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      c_strong := coalesce(app_private.is_team_coach(U8), false);
      execute 'reset role';
      r148 := case when not c_weak and c_strong then 'PASS' else 'FAIL (password only '||c_weak||', both steps '||c_strong||')' end;

      -- 149. League roles and platform admin the same way; and someone who
      -- never turned it on (Sam, password only) is untouched.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated','aal','aal1')::text, true);
      execute 'set local role authenticated';
      g_sam := coalesce(app_private.is_guardian_of(LEO), false);
      s_sam := coalesce(app_private.is_academy_member(ACAD_A), false);
      execute 'reset role';
      r149 := case when l_weak = 0 and l_strong = 1 and not p_weak and p_strong and g_sam and s_sam then 'PASS'
                   else 'FAIL (league roles '||l_weak||'/'||l_strong||', platform '||p_weak||'/'||p_strong||', Sam still Leo''s guardian '||g_sam||')' end;

      raise exception 'rls-probe-rollback';
    exception when others then
      if sqlerrm <> 'rls-probe-rollback' then
        r146 := coalesce(r146, 'FAIL (stopped: '||sqlerrm||')');
        r147 := coalesce(r147, 'FAIL (stopped: '||sqlerrm||')');
        r148 := coalesce(r148, 'FAIL (stopped: '||sqlerrm||')');
        r149 := coalesce(r149, 'FAIL (stopped: '||sqlerrm||')');
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (146, 'an owner with two-step on has no staff powers on a password alone, and has them with both steps', r146);
    insert into rls_results values (147, 'on a password alone they are still a member', r147);
    insert into rls_results values (148, 'a squad''s coach with two-step on is not its coach on a password alone', r148);
    insert into rls_results values (149, 'league roles and platform admin need both steps too; nobody without two-step is touched', r149);
  end;

  -- 0225. Helpers wanted. Rolled back: a U8 game three days out, Marcus its
  -- coach, Sam and Hana's parent families in it, Ben Carter a family of
  -- other squads, OUTSIDER another club.
  declare
    U8    constant uuid := '00000000-0000-0000-0000-0000000d0008';
    OTHER constant uuid := '00000000-0000-0000-0000-0000000000b9';
    HANA_PARENT constant uuid := '00000000-0000-0000-0000-0000000000b4';
    v_ev uuid; v_res jsonb; v_canteen uuid; v_lines uuid; v_at timestamptz; v_want timestamptz;
    v_sam int; v_other int; v_out int; v_full boolean; v_asked int; v_ben int; v_again boolean; v_told int;
    r150 text; r151 text; r152 text; r153 text; r154 text;
  begin
    begin
      insert into public.staff_clearances (academy_id, profile_id, kind, number, outcome, expires_on, verified_by)
      values (ACAD_A, MARCUS, 'wwcc', 'RLS150', 'cleared', current_date + 300, COACH) on conflict do nothing;
      insert into public.events (academy_id, team_id, type, title, opponent, starts_at, ends_at)
      values (ACAD_A, U8, 'match', 'RLS 150', 'Probe',
              ((((now() at time zone 'Australia/Sydney')::date + 3) + time '10:00')::timestamp at time zone 'Australia/Sydney'),
              ((((now() at time zone 'Australia/Sydney')::date + 3) + time '11:00')::timestamp at time zone 'Australia/Sydney'))
      returning id into v_ev;

      -- 151. Only the squad's coach sets the jobs; nobody writes them by hand.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      b := false;
      begin perform public.set_event_jobs(v_ev, '[{"title":"Canteen"}]'::jsonb); exception when others then b := true; end;
      n := 0;
      begin insert into public.event_jobs (academy_id, event_id, title) values (ACAD_A, v_ev, 'By hand'); n := 1; exception when others then null; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_res := public.set_event_jobs(v_ev, '[{"title":"Canteen","start_time":"08:00","end_time":"10:00","spots":2},{"title":"Linesman","spots":1}]'::jsonb);
      execute 'reset role';
      select id into v_canteen from public.event_jobs where event_id = v_ev and title = 'Canteen';
      select id into v_lines from public.event_jobs where event_id = v_ev and title = 'Linesman';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin insert into public.event_job_helpers (job_id, academy_id, profile_id) values (v_lines, ACAD_A, PARENT); n := n + 1; exception when others then null; end;
      execute 'reset role';
      r151 := case when b and n = 0 and jsonb_array_length(v_res -> 'jobs') = 2 and (v_res ->> 'can_manage')::boolean
                         and (v_res -> 'jobs' -> 0 ->> 'time') = '8:00 am–10:00 am'
                    then 'PASS' else 'FAIL (parent refused '||b||', by hand '||n||', jobs '||coalesce(v_res::text, 'none')||')' end;

      -- 150. The squad's families see them; other squads and other clubs do not.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_sam from public.event_jobs where event_id = v_ev;
      v_res := public.event_helpers(v_ev);
      execute 'reset role';
      v_other := 0; v_out := 0; b := true;
      foreach v_kid in array array[OTHER, OUTSIDER] loop
        perform set_config('request.jwt.claims', json_build_object('sub',v_kid,'role','authenticated')::text, true);
        execute 'set local role authenticated';
        select count(*) into n from public.event_jobs where event_id = v_ev;
        v_other := v_other + n;
        select count(*) into n from public.event_job_helpers where job_id in (v_canteen, v_lines);
        v_out := v_out + n;
        begin perform public.event_helpers(v_ev); b := false; exception when others then null; end;
        execute 'reset role';
      end loop;
      r150 := case when v_sam = 2 and jsonb_array_length(v_res -> 'jobs') = 2 and not (v_res ->> 'can_manage')::boolean
                         and v_other = 0 and v_out = 0 and b
                    then 'PASS' else 'FAIL (Sam sees '||v_sam||', others see '||v_other||', others refused '||b||')' end;

      -- 152. Sam takes the linesman's flag: Hana's parent finds it full; Sam
      -- is reminded at 6 pm the evening before, the reminder moves with the
      -- game, and goes when the game is called off.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.help_with(v_lines);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',HANA_PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_full := false;
      begin perform public.help_with(v_lines); exception when others then v_full := sqlerrm like '%is full%'; end;
      execute 'reset role';
      select scheduled_for into v_at from public.notification_queue
       where kind = 'helper_reminder' and profile_id = PARENT and payload->>'event_id' = v_ev::text and sent_at is null;
      v_want := ((((now() at time zone 'Australia/Sydney')::date + 2) + time '18:00')::timestamp at time zone 'Australia/Sydney');
      b := v_at = v_want;
      update public.events set starts_at = starts_at + interval '1 day', ends_at = ends_at + interval '1 day' where id = v_ev;
      select scheduled_for into v_at from public.notification_queue
       where kind = 'helper_reminder' and profile_id = PARENT and payload->>'event_id' = v_ev::text and sent_at is null;
      b2 := v_at = ((((now() at time zone 'Australia/Sydney')::date + 3) + time '18:00')::timestamp at time zone 'Australia/Sydney');

      -- 153. "Ask for help": the squad's people, not other squads', not the
      -- coach; once in twelve hours; a parent cannot ask.
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_asked := public.ask_for_helpers(v_ev);
      v_again := false;
      begin perform public.ask_for_helpers(v_ev); exception when others then v_again := true; end;
      execute 'reset role';
      select count(*) into v_ben from public.notification_queue where kind = 'helpers_wanted' and payload->>'event_id' = v_ev::text and profile_id in (OTHER, MARCUS);
      select count(*) into n from public.notification_queue where kind = 'helpers_wanted' and payload->>'event_id' = v_ev::text and profile_id = PARENT;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_told := 0;
      begin perform public.ask_for_helpers(v_ev); v_told := 1; exception when others then null; end;
      execute 'reset role';
      r153 := case when v_asked > 0 and n = 1 and v_ben = 0 and v_again and v_told = 0 then 'PASS'
                   else 'FAIL (asked '||v_asked||', Sam told '||n||', other squad or coach told '||v_ben||', twice refused '||v_again||', parent asked '||v_told||')' end;

      -- 154. The coach takes Sam off the flag: Sam is told, and Sam's
      -- reminder goes with it. Sam takes the canteen, the game comes forward
      -- to tomorrow, Sam drops out: the coach is told.
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.stop_helping(v_lines, PARENT);
      execute 'reset role';
      select count(*) into v_told from public.notification_queue where kind = 'helper_changed' and profile_id = PARENT and payload->>'event_id' = v_ev::text;
      select count(*) into n from public.notification_queue where kind = 'helper_reminder' and profile_id = PARENT and payload->>'event_id' = v_ev::text and sent_at is null;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.help_with(v_canteen);
      execute 'reset role';
      update public.events set starts_at = now() + interval '30 hours', ends_at = now() + interval '31 hours' where id = v_ev;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.stop_helping(v_canteen);
      execute 'reset role';
      select count(*) into v_sam from public.notification_queue where kind = 'helper_changed' and profile_id = MARCUS and payload->>'event_id' = v_ev::text;
      r154 := case when v_told = 1 and n = 0 and v_sam = 1 then 'PASS'
                   else 'FAIL (Sam told '||v_told||', reminder left '||n||', coach told '||v_sam||')' end;

      -- 152, the last part: back three days out, Sam on the canteen, then
      -- called off — the reminder goes.
      update public.events
         set starts_at = ((((now() at time zone 'Australia/Sydney')::date + 3) + time '10:00')::timestamp at time zone 'Australia/Sydney'),
             ends_at = ((((now() at time zone 'Australia/Sydney')::date + 3) + time '11:00')::timestamp at time zone 'Australia/Sydney')
       where id = v_ev;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.help_with(v_canteen);
      execute 'reset role';
      select count(*) into v_other from public.notification_queue where kind = 'helper_reminder' and profile_id = PARENT and payload->>'event_id' = v_ev::text and sent_at is null;
      update public.events set cancelled_at = now() where id = v_ev;
      select count(*) into v_out from public.notification_queue where kind = 'helper_reminder' and profile_id = PARENT and payload->>'event_id' = v_ev::text and sent_at is null;
      r152 := case when v_full and b and b2 and v_other = 1 and v_out = 0 then 'PASS'
                   else 'FAIL (full refused '||v_full||', 6 pm the evening before '||b||', moved with the game '||b2||', queued '||v_other||', after calling off '||v_out||')' end;

      raise exception 'rls-probe-rollback';
    exception when others then
      if sqlerrm <> 'rls-probe-rollback' then
        r150 := coalesce(r150, 'FAIL (stopped: '||sqlerrm||')');
        r151 := coalesce(r151, 'FAIL (stopped: '||sqlerrm||')');
        r152 := coalesce(r152, 'FAIL (stopped: '||sqlerrm||')');
        r153 := coalesce(r153, 'FAIL (stopped: '||sqlerrm||')');
        r154 := coalesce(r154, 'FAIL (stopped: '||sqlerrm||')');
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (150, 'a game''s helper jobs: its squad''s families see them, other squads and clubs do not', r150);
    insert into rls_results values (151, 'only the squad''s coach sets the jobs, and nobody writes them by hand', r151);
    insert into rls_results values (152, 'a full job refuses; the reminder is 6 pm the evening before, moves with the game, goes when it is called off', r152);
    insert into rls_results values (153, 'asking for help reaches the squad''s people only, once in twelve hours, and only the coach asks', r153);
    insert into rls_results values (154, 'taken off a job you are told; dropping out in the last two days tells the coach', r154);
  end;

  -- 0226. A bank payment clears. Rolled back: a fee for U8 due in three
  -- days, the program it belongs to with Leo registered, Leo's bank payment
  -- clearing, Zoe's not paid (both Sam's).
  declare
    U8  constant uuid := '00000000-0000-0000-0000-0000000d0008';
    LEO constant uuid := '00000000-0000-0000-0000-0000000e0001';
    ZOE constant uuid := '00000000-0000-0000-0000-0000000e0006';
    v_req uuid; v_prog uuid; v_reg uuid; v_pay uuid; v_q jsonb; v_wd2 jsonb;
    c0 int; c1 int; c2 int; v_owed_leo int; v_owed_zoe int; v_rem_leo int; v_rem_zoe int;
    v_vou boolean; v_wd boolean; v_bad boolean;
    r155 text; r156 text; r157 text;
  begin
    begin
      update public.players set team_id = U8 where id in (LEO, ZOE);
      update public.academies set fee_reminders = true where id = ACAD_A;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select coalesce((select (x->>'count')::int from jsonb_array_elements(public.needs_you(ACAD_A)) x where x->>'kind' = 'fees'), 0) into c0;
      execute 'reset role';
      insert into public.payment_requests (academy_id, team_id, title, amount_cents, due_on, created_by)
      values (ACAD_A, U8, 'RLS 155 fee', 5000, current_date + 3, COACH) returning id into v_req;
      insert into public.programs (academy_id, name, kind, status, season, team_id, payment_request_id, created_by)
      values (ACAD_A, 'RLS 155 program', 'squad', 'open', '2026', U8, v_req, COACH) returning id into v_prog;
      insert into public.vouchers (academy_id, code, label, kind, amount_cents, created_by)
      values (ACAD_A, 'RLS157', 'RLS probe', 'club', 1000, COACH);
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      insert into public.program_registrations (academy_id, program_id, player_id, submitted_by, status)
      values (ACAD_A, v_prog, LEO, COACH, 'approved') returning id into v_reg;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select coalesce((select (x->>'count')::int from jsonb_array_elements(public.needs_you(ACAD_A)) x where x->>'kind' = 'fees'), 0) into c1;
      execute 'reset role';

      -- 155. A payment can be processing, and nothing made up.
      insert into public.payments (academy_id, request_id, profile_id, player_id, stripe_session_id, amount_cents, status)
      values (ACAD_A, v_req, PARENT, LEO, 'cs_rls155', 5000, 'processing') returning id into v_pay;
      v_bad := false;
      begin
        insert into public.payments (academy_id, request_id, profile_id, player_id, amount_cents, status)
        values (ACAD_A, v_req, PARENT, ZOE, 5000, 'cleared');
      exception when check_violation then v_bad := true; end;
      r155 := case when v_bad then 'PASS' else 'FAIL (a made-up status was accepted)' end;

      -- 156. Not owed while it clears: not on Sam's Home, not in who-owes,
      -- no reminder for Leo (Zoe's still comes), nothing outstanding on the
      -- quote and the part says it is clearing.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select coalesce((select (x->>'count')::int from jsonb_array_elements(public.needs_you(ACAD_A)) x where x->>'kind' = 'fees'), 0) into c2;
      v_q := public.quote_payment(v_req, LEO);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select coalesce(sum(f.outstanding_cents), 0) into v_owed_leo from public.outstanding_fees(ACAD_A) f where f.request_id = v_req and f.player_id = LEO;
      select coalesce(sum(f.outstanding_cents), 0) into v_owed_zoe from public.outstanding_fees(ACAD_A) f where f.request_id = v_req and f.player_id = ZOE;
      execute 'reset role';
      perform public.queue_fee_reminders();
      select count(*) into v_rem_leo from public.notification_queue q where q.kind = 'fee_due' and q.payload->>'request_id' = v_req::text and q.payload->>'player_id' = LEO::text;
      select count(*) into v_rem_zoe from public.notification_queue q where q.kind = 'fee_due' and q.payload->>'request_id' = v_req::text and q.payload->>'player_id' = ZOE::text;
      r156 := case when c1 = c0 + 2 and c2 = c0 + 1 and v_owed_leo = 0 and v_owed_zoe > 0 and v_rem_leo = 0 and v_rem_zoe = 1
                         and (v_q->>'outstanding_cents')::int = 0 and v_q->'schedule'->0->>'status' = 'processing'
                    then 'PASS'
                    else 'FAIL (Home '||c0||'/'||c1||'/'||c2||', owed Leo '||v_owed_leo||' Zoe '||v_owed_zoe||', reminders Leo '||v_rem_leo||' Zoe '||v_rem_zoe
                         ||', quote '||coalesce(v_q->>'outstanding_cents', 'null')||' '||coalesce(v_q->'schedule'->0->>'status', 'null')||')' end;

      -- 157. No voucher on money already sent; a withdrawal waits for it to
      -- clear, and goes through — with its refund — once it has.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_vou := false;
      begin perform public.redeem_voucher('RLS157', v_req, LEO); exception when others then v_vou := sqlerrm like '%already paid%'; end;
      v_wd := false;
      begin perform public.withdraw_registration(v_reg, 'rls probe'); exception when others then v_wd := sqlerrm like '%still clearing%'; end;
      execute 'reset role';
      update public.payments set status = 'paid', paid_at = now() where id = v_pay;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_wd2 := public.withdraw_registration(v_reg, 'rls probe');
      execute 'reset role';
      r157 := case when v_vou and v_wd and (v_wd2->>'refunds')::int = 1 then 'PASS'
                   else 'FAIL (voucher refused '||v_vou||', withdrawal waited '||v_wd||', then '||coalesce(v_wd2::text, 'null')||')' end;

      raise exception 'rls-probe-rollback';
    exception when others then
      if sqlerrm <> 'rls-probe-rollback' then
        r155 := coalesce(r155, 'FAIL (stopped: '||sqlerrm||')');
        r156 := coalesce(r156, 'FAIL (stopped: '||sqlerrm||')');
        r157 := coalesce(r157, 'FAIL (stopped: '||sqlerrm||')');
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (155, 'a payment can be processing (a bank debit clearing), and no status is made up', r155);
    insert into rls_results values (156, 'a clearing fee is not owed: not on Home, not in who-owes, not reminded, nothing outstanding on the quote', r156);
    insert into rls_results values (157, 'no voucher on money already sent; a withdrawal waits for it to clear, then refunds', r157);
  end;

  -- 0227. Pay later, by a day. Rolled back: a fee for U8 due in ten days,
  -- Leo, Zoe and Hana on it, Zoe's paid.
  declare
    U8   constant uuid := '00000000-0000-0000-0000-0000000d0008';
    LEO  constant uuid := '00000000-0000-0000-0000-0000000e0001';
    ZOE  constant uuid := '00000000-0000-0000-0000-0000000e0006';
    HANA constant uuid := '00000000-0000-0000-0000-0000000e0004';
    HANA_PARENT constant uuid := '00000000-0000-0000-0000-0000000000b4';
    OTHER constant uuid := '00000000-0000-0000-0000-0000000000b9';
    v_req uuid; v_by date; v_hand int; v_too boolean; v_today boolean; v_paidfee boolean; v_notmine boolean;
    n_leo int; n_hana int; n_prom int; n_late int; v_regd date; v_owes date; v_mine date; v_read int;
    r158 text; r159 text; r160 text;
  begin
    begin
      update public.players set team_id = U8 where id in (LEO, ZOE, HANA);
      update public.academies set fee_reminders = true where id = ACAD_A;
      insert into public.payment_requests (academy_id, team_id, title, amount_cents, due_on, created_by)
      values (ACAD_A, U8, 'RLS 158 fee', 5000, current_date + 10, COACH) returning id into v_req;
      insert into public.payments (academy_id, request_id, profile_id, player_id, amount_cents, status, paid_at)
      values (ACAD_A, v_req, PARENT, ZOE, 5000, 'paid', now());

      -- 158. Sam names a day for Leo: not today, not three months out, not
      -- for someone else's child, not on a fee already paid, never by hand.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.promise_to_pay(v_req, LEO, current_date + 5);
      v_today := false;
      begin perform public.promise_to_pay(v_req, LEO, current_date); exception when others then v_today := true; end;
      v_too := false;
      begin perform public.promise_to_pay(v_req, LEO, current_date + 90); exception when others then v_too := true; end;
      v_paidfee := false;
      begin perform public.promise_to_pay(v_req, ZOE, current_date + 5); exception when others then v_paidfee := sqlerrm like '%nothing left%'; end;
      v_hand := 0;
      begin
        insert into public.payment_promises (academy_id, request_id, player_id, profile_id, by_date)
        values (ACAD_A, v_req, HANA, PARENT, current_date + 5);
        v_hand := 1;
      exception when others then null; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',HANA_PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_notmine := false;
      begin perform public.promise_to_pay(v_req, LEO, current_date + 5); exception when others then v_notmine := (sqlstate = '42501'); end;
      execute 'reset role';
      select by_date into v_by from public.payment_promises where request_id = v_req and player_id = LEO;
      r158 := case when v_by = current_date + 5 and v_today and v_too and v_paidfee and v_hand = 0 and v_notmine then 'PASS'
                   else 'FAIL (kept '||coalesce(v_by::text, 'none')||', today refused '||v_today||', 90 days refused '||v_too
                        ||', paid fee refused '||v_paidfee||', by hand '||v_hand||', other parent refused '||v_notmine||')' end;

      -- 159. The chase holds until the day: due in three days, Hana's family
      -- is reminded and Sam is not; the day before Sam's day, Sam is told it
      -- is tomorrow; after it, unpaid, the overdue chase resumes.
      update public.payment_requests set due_on = current_date + 3 where id = v_req;
      perform public.queue_fee_reminders();
      select count(*) into n_leo from public.notification_queue q
       where q.kind in ('fee_due', 'fee_overdue') and q.payload->>'request_id' = v_req::text and q.payload->>'player_id' = LEO::text;
      select count(*) into n_hana from public.notification_queue q
       where q.kind = 'fee_due' and q.payload->>'request_id' = v_req::text and q.payload->>'player_id' = HANA::text;
      update public.payment_promises set by_date = current_date + 1 where request_id = v_req and player_id = LEO;
      perform public.queue_fee_reminders();
      select count(*) into n_prom from public.notification_queue q
       where q.kind = 'fee_due' and q.dedupe_key like 'promise:%' and q.payload->>'player_id' = LEO::text
         and q.profile_id = PARENT and q.title like '%by tomorrow%';
      update public.payment_promises set by_date = current_date - 1 where request_id = v_req and player_id = LEO;
      update public.payment_requests set due_on = current_date - 3 where id = v_req;
      perform public.queue_fee_reminders();
      select count(*) into n_late from public.notification_queue q
       where q.kind = 'fee_overdue' and q.payload->>'request_id' = v_req::text and q.payload->>'player_id' = LEO::text
         and q.profile_id = PARENT;
      r159 := case when n_leo = 0 and n_hana >= 1 and n_prom = 1 and n_late = 1 then 'PASS'
                   else 'FAIL (Leo chased while promised '||n_leo||', Hana reminded '||n_hana||', the day before '||n_prom||', after the day '||n_late||')' end;

      -- 160. The club sees the day beside the name (the register, who-owes),
      -- Sam sees it on the fee, and nobody else reads it.
      update public.payment_promises set by_date = current_date + 5 where request_id = v_req and player_id = LEO;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select r.promised_by into v_regd from public.payment_register(v_req) r where r.player_id = LEO;
      select f.promised_by into v_owes from public.outstanding_fees(ACAD_A) f where f.request_id = v_req and f.player_id = LEO;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select m.promised_by into v_mine from public.my_payment_requests(ACAD_A) m where m.request_id = v_req and m.player_id = LEO;
      execute 'reset role';
      v_read := 0;
      foreach v_kid in array array[HANA_PARENT, OTHER, OUTSIDER] loop
        perform set_config('request.jwt.claims', json_build_object('sub',v_kid,'role','authenticated')::text, true);
        execute 'set local role authenticated';
        select v_read + count(*) into v_read from public.payment_promises where request_id = v_req;
        execute 'reset role';
      end loop;
      r160 := case when v_regd = current_date + 5 and v_owes = current_date + 5 and v_mine = current_date + 5 and v_read = 0 then 'PASS'
                   else 'FAIL (register '||coalesce(v_regd::text, 'none')||', who-owes '||coalesce(v_owes::text, 'none')
                        ||', Sam sees '||coalesce(v_mine::text, 'none')||', others read '||v_read||')' end;

      raise exception 'rls-probe-rollback';
    exception when others then
      if sqlerrm <> 'rls-probe-rollback' then
        r158 := coalesce(r158, 'FAIL (stopped: '||sqlerrm||')');
        r159 := coalesce(r159, 'FAIL (stopped: '||sqlerrm||')');
        r160 := coalesce(r160, 'FAIL (stopped: '||sqlerrm||')');
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (158, 'a family names a day to pay by: their own child, from tomorrow, within sixty days, on a fee still owed, never by hand', r158);
    insert into rls_results values (159, 'the chase holds until the day, the family is reminded the day before, and after it the chase resumes', r159);
    insert into rls_results values (160, 'the club sees the day beside the name, the family on the fee, and nobody else', r160);
  end;

  -- 0228. The file says who leads. Rolled back: U8 is "NRFA U8" to the
  -- league; a file of four U8 teams, one game still to play, and a U9 game
  -- that came along with it.
  declare
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    OTHER constant uuid := '00000000-0000-0000-0000-0000000000b9';
    v_season text; v_res jsonb; v_t jsonb; v_rows jsonb; v_n int; v_again jsonb;
    v_parent boolean; v_hand int; v_out int; v_outside boolean; v_other boolean;
    r161 text; r162 text; r163 text;
  begin
    begin
      update public.teams set external_ref = 'NRFA U8' where id = U8;
      select season into v_season from public.teams where id = U8;
      v_rows := jsonb_build_array(
        jsonb_build_object('round', '1', 'local_date', current_date - 14, 'home', 'NRFA U8', 'away', 'Hornsby U8', 'home_score', 2, 'away_score', 1, 'external_ref', 'RLS161-1'),
        jsonb_build_object('round', '1', 'local_date', current_date - 14, 'home', 'Mosman U8', 'away', 'Manly U8', 'home_score', 0, 'away_score', 0),
        jsonb_build_object('round', '2', 'local_date', current_date - 7, 'home', 'Hornsby U8', 'away', 'Mosman U8', 'home_score', 3, 'away_score', 0, 'external_ref', 'RLS161-3'),
        jsonb_build_object('round', '2', 'local_date', current_date - 7, 'home', 'Manly U8', 'away', 'NRFA U8', 'external_ref', 'RLS161-4'),
        jsonb_build_object('round', '2', 'local_date', current_date - 7, 'home', 'Hornsby U9', 'away', 'Mosman U9', 'home_score', 5, 'away_score', 5));

      -- 161. A parent cannot store them, nor anyone by hand; the coach can,
      -- and the same file again — with last week's score filled in — updates
      -- the game rather than doubling it.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_parent := false;
      begin perform public.store_imported_games(ACAD_A, v_season, v_rows); exception when others then v_parent := (sqlstate = '42501'); end;
      v_hand := 0;
      begin
        insert into public.imported_games (academy_id, season, local_date, home, away) values (ACAD_A, v_season, current_date, 'A', 'B');
        v_hand := 1;
      exception when others then null; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_res := public.store_imported_games(ACAD_A, v_season, v_rows);
      v_again := public.store_imported_games(ACAD_A, v_season,
                   v_rows || jsonb_build_array(jsonb_build_object('round', '2', 'local_date', current_date - 7, 'home', 'Manly U8', 'away', 'NRFA U8', 'home_score', 1, 'away_score', 4, 'external_ref', 'RLS161-4')));
      execute 'reset role';
      select count(*) into v_n from public.imported_games g where g.academy_id = ACAD_A and g.season = v_season and g.home like '% U_' ;
      r161 := case when v_parent and v_hand = 0 and (v_res->>'added')::int = 5 and (v_again->>'added')::int = 0 and (v_again->>'updated')::int = 6 and v_n = 5
                         and (select g.away_score from public.imported_games g where g.external_ref = 'RLS161-4') = 4
                    then 'PASS'
                    else 'FAIL (parent refused '||v_parent||', by hand '||v_hand||', first '||coalesce(v_res::text, 'null')||', again '||coalesce(v_again::text, 'null')||', rows '||v_n||')' end;

      -- 162. The U8 table, for Sam: the four U8 sides and not the U9s; the
      -- scores add up (NRFA 6 on +4, Hornsby 3, then Manly over Mosman on
      -- goals for with 1 point and −3 each); ours is marked.
      -- 0251: U8 is MiniRoos, which keeps no table; the probe's club keeps scores (rolled back with the rest).
      update public.academies set miniroos_scores = true where id = ACAD_A;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_t := public.division_table(U8);
      execute 'reset role';
      r162 := case when jsonb_array_length(v_t -> 'rows') = 4
                         and (v_t -> 'rows' -> 0 ->> 'team') = 'NRFA U8' and (v_t -> 'rows' -> 0 ->> 'ours')::boolean
                         and (v_t -> 'rows' -> 0 ->> 'pts')::int = 6 and (v_t -> 'rows' -> 0 ->> 'gd')::int = 4
                         and (v_t -> 'rows' -> 1 ->> 'team') = 'Hornsby U8' and (v_t -> 'rows' -> 1 ->> 'pts')::int = 3
                         and (v_t -> 'rows' -> 2 ->> 'team') = 'Manly U8' and (v_t -> 'rows' -> 3 ->> 'team') = 'Mosman U8'
                         and (v_t ->> 'games')::int = 4
                         and not exists (select 1 from jsonb_array_elements(v_t -> 'rows') x where x ->> 'team' like '%U9')
                    then 'PASS' else 'FAIL ('||coalesce(v_t::text, 'null')||')' end;

      -- 163. Another club reads none of it and cannot ask for the table; a
      -- family of another squad at this club cannot ask for U8's.
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_out from public.imported_games where academy_id = ACAD_A;
      v_outside := false;
      begin perform public.division_table(U8); exception when others then v_outside := true; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OTHER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_other := false;
      begin perform public.division_table(U8); exception when others then v_other := true; end;
      execute 'reset role';
      r163 := case when v_out = 0 and v_outside and v_other then 'PASS'
                   else 'FAIL (other club reads '||v_out||', refused '||v_outside||', other squad refused '||v_other||')' end;

      raise exception 'rls-probe-rollback';
    exception when others then
      if sqlerrm <> 'rls-probe-rollback' then
        r161 := coalesce(r161, 'FAIL (stopped: '||sqlerrm||')');
        r162 := coalesce(r162, 'FAIL (stopped: '||sqlerrm||')');
        r163 := coalesce(r163, 'FAIL (stopped: '||sqlerrm||')');
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (161, 'the file''s games are kept by the coach only, and a re-import updates a game rather than doubling it', r161);
    insert into rls_results values (162, 'the division table is the teams around ours, adding up 3/1/0 with goal difference, and not the other age group', r162);
    insert into rls_results values (163, 'another club reads none of it; only the squad''s own people ask for its table', r163);
  end;

  -- 0230. The league's share of each player. Rolled back: the competition
  -- NRIFA has entered with a squad, its organiser's owner, a levy of $12 a
  -- player for one division and $10 for the rest, a $20 payment.
  declare
    -- Joey (COACH) also owns the SPL in the demo copy, so the club's side is
    -- probed as HEAD: Hana's parent, made an admin of NRIFA for the probe.
    HEAD constant uuid := '00000000-0000-0000-0000-0000000000b4';
    v_c uuid; v_org uuid; v_league uuid; v_div text; v_team uuid; v_players int; v_other int;
    v_st jsonb; v_mine jsonb; v_club jsonb; v_pay uuid; v_expect bigint;
    b_set boolean; b_parent boolean; b_rec boolean; b_undo boolean;
    r164 text; r165 text; r166 text;
  begin
    begin
      insert into public.staff_clearances (academy_id, profile_id, kind, number, outcome, expires_on, verified_by)
      values (ACAD_A, HEAD, 'wwcc', 'RLS164', 'cleared', current_date + 300, COACH) on conflict do nothing;
      update public.academy_members set role = 'admin' where academy_id = ACAD_A and profile_id = HEAD;
      select cc.competition_id, c.organiser_id, ce.division, ce.team_id
        into v_c, v_org, v_div, v_team
        from public.competition_clubs cc
        join public.competitions c on c.id = cc.competition_id
        join public.competition_entries ce on ce.competition_id = cc.competition_id and ce.academy_id = cc.academy_id and ce.team_id is not null
       where cc.academy_id = ACAD_A and cc.status = 'active'
       order by ce.division
       limit 1;
      if v_c is null then
        raise exception 'no competition with an entered NRIFA squad to probe';
      end if;
      select am.profile_id into v_league from public.academy_members am
       where am.academy_id = v_org and am.status = 'active' and am.role = 'owner' and am.profile_id <> COACH
       order by am.profile_id limit 1;
      if v_league is null then
        select am.profile_id into v_league from public.academy_members am
         where am.academy_id = v_org and am.status = 'active' and am.role in ('owner', 'admin') order by am.profile_id limit 1;
      end if;
      select count(*) into v_players from public.players pl where pl.team_id = v_team;
      -- What NRIFA should owe: its entered squads' players, by division.
      -- 164. Only the organiser sets a levy; the statement adds up.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      b_set := false;
      begin perform public.set_competition_levy(v_c, '', 1000); exception when others then b_set := (sqlstate = '42501'); end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',v_league,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.set_competition_levy(v_c, '', 1000, 'Bank transfer to the league, reference your club');
      v_st := public.set_competition_levy(v_c, v_div, 1200);
      execute 'reset role';
      select sum(case when ce.division = v_div then 1200 else 1000 end * (select count(*) from public.players pl where pl.team_id = ce.team_id))
        into v_expect
        from public.competition_entries ce
       where ce.competition_id = v_c and ce.academy_id = ACAD_A and ce.team_id is not null;
      select x into v_club from jsonb_array_elements(v_st -> 'clubs') x where (x ->> 'club_id')::uuid = ACAD_A;
      r164 := case when b_set and v_club is not null and (v_club ->> 'owed_cents')::bigint = v_expect
                         and exists (select 1 from jsonb_array_elements(v_club -> 'lines') l where l ->> 'division' = v_div and (l ->> 'levy_cents')::int = 1200 and (l ->> 'players')::int = v_players)
                         and jsonb_array_length(v_st -> 'levies') = 2
                    then 'PASS'
                    else 'FAIL (parent refused '||b_set||', NRIFA owes '||coalesce(v_club ->> 'owed_cents', 'none')||' expected '||v_expect||', '||coalesce(v_st::text, 'null')||')' end;

      -- 165. A club's staff see their own statement and nobody else's; a
      -- family sees nothing of it.
      perform set_config('request.jwt.claims', json_build_object('sub',HEAD,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_mine := public.my_levy_statement(v_c);
      select count(*) into v_other from public.levy_payments where competition_id = v_c and club_academy_id <> ACAD_A;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      b_parent := false;
      begin perform public.my_levy_statement(v_c); exception when others then b_parent := (sqlstate = '42501'); end;
      select count(*) into n from public.competition_levies where competition_id = v_c;
      execute 'reset role';
      r165 := case when (v_mine ->> 'club_id')::uuid = ACAD_A and (v_mine ->> 'owed_cents')::bigint = v_expect
                         and v_mine ->> 'instructions' like 'Bank transfer%' and b_parent
                    then 'PASS'
                    else 'FAIL (own club '||coalesce(v_mine ->> 'club', 'none')||' owes '||coalesce(v_mine ->> 'owed_cents', 'none')||', parent refused '||b_parent||')' end;

      -- 166. Recording a payment is the organiser's: the club cannot; $20 by
      -- bank brings the balance down for both views; only the organiser undoes it.
      perform set_config('request.jwt.claims', json_build_object('sub',HEAD,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      b_rec := false;
      begin perform public.record_levy_payment(v_c, ACAD_A, 2000, 'bank'); exception when others then b_rec := (sqlstate = '42501'); end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',v_league,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_st := public.record_levy_payment(v_c, ACAD_A, 2000, 'bank', 'ref SPL-NRIFA');
      execute 'reset role';
      select x into v_club from jsonb_array_elements(v_st -> 'clubs') x where (x ->> 'club_id')::uuid = ACAD_A;
      v_pay := (v_club -> 'payments' -> 0 ->> 'id')::uuid;
      perform set_config('request.jwt.claims', json_build_object('sub',HEAD,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_mine := public.my_levy_statement(v_c);
      b_undo := false;
      begin perform public.undo_levy_payment(v_pay); exception when others then b_undo := (sqlstate = '42501'); end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',v_league,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_st := public.undo_levy_payment(v_pay);
      execute 'reset role';
      r166 := case when b_rec and (v_club ->> 'paid_cents')::int = 2000 and (v_club ->> 'balance_cents')::bigint = v_expect - 2000
                         and (v_mine ->> 'paid_cents')::int = 2000 and b_undo
                         and (select (x ->> 'paid_cents')::int from jsonb_array_elements(v_st -> 'clubs') x where (x ->> 'club_id')::uuid = ACAD_A) = 0
                    then 'PASS'
                    else 'FAIL (club refused '||b_rec||', paid '||coalesce(v_club ->> 'paid_cents', 'none')||', club sees '||coalesce(v_mine ->> 'paid_cents', 'none')||', undo refused for the club '||b_undo||')' end;

      raise exception 'rls-probe-rollback';
    exception when others then
      if sqlerrm <> 'rls-probe-rollback' then
        r164 := coalesce(r164, 'FAIL (stopped: '||sqlerrm||')');
        r165 := coalesce(r165, 'FAIL (stopped: '||sqlerrm||')');
        r166 := coalesce(r166, 'FAIL (stopped: '||sqlerrm||')');
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (164, 'only the organiser sets the player levy, and what a club owes is its entered players times the division''s rate', r164);
    insert into rls_results values (165, 'a club''s staff see their own levy statement and nobody else''s; a family sees nothing of it', r165);
    insert into rls_results values (166, 'only the organiser records or undoes a club''s payment, and both sides see the balance move', r166);
  end;

  -- 0231. Two-step is compulsory for those who run things. Rolled back: a
  -- new club (requires it by default) with COACH as owner and MARCUS as a
  -- squad's coach; a new league with MARCUS as competition manager.
  declare
    v_new uuid; v_lg uuid; v_tm uuid; v_st jsonb;
    b_default boolean; b_nrifa boolean; b_parent boolean; b_after boolean;
    s_none boolean; s_factor boolean; s_aal2 boolean; c_coach boolean; l_weak int; l_strong int; g_sam boolean;
    r167 text; r168 text; r169 text;
  begin
    begin
      insert into public.academies (name, slug, type, primary_colour) values ('RLS 167 FC', 'rls-167-fc', 'academy', '#333333') returning id into v_new;
      insert into public.academies (name, slug, type, primary_colour) values ('RLS 169 League', 'rls-169-league', 'league', '#333333') returning id into v_lg;
      insert into public.staff_clearances (academy_id, profile_id, kind, number, outcome, expires_on, verified_by)
      values (v_new, COACH, 'wwcc', 'RLS167A', 'cleared', current_date + 300, COACH), (v_new, MARCUS, 'wwcc', 'RLS167B', 'cleared', current_date + 300, COACH)
      on conflict do nothing;
      insert into public.academy_members (academy_id, profile_id, role, status) values (v_new, COACH, 'owner', 'active'), (v_new, MARCUS, 'coach', 'active');
      insert into public.teams (academy_id, name, age_group, season, status, created_by) values (v_new, 'RLS 167 U9', 'U9', '2026', 'active', COACH) returning id into v_tm;
      insert into public.team_members (academy_id, team_id, profile_id, role) values (v_new, v_tm, MARCUS, 'coach');
      insert into public.league_roles (academy_id, profile_id, role) values (v_lg, MARCUS, 'competition_manager');

      -- 167. New organisations require it; the ones that exist do not until an
      -- owner turns it on — one way, and it bites at once.
      select two_step_required into b_default from public.academies where id = v_new;
      select two_step_required into b_nrifa from public.academies where id = ACAD_A;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated','aal','aal1')::text, true);
      execute 'set local role authenticated';
      b_parent := false;
      begin perform public.require_two_step(ACAD_A); exception when others then b_parent := (sqlstate = '42501'); end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated','aal','aal1')::text, true);
      execute 'set local role authenticated';
      perform public.require_two_step(ACAD_A);
      b_after := coalesce(app_private.is_academy_staff(ACAD_A), false);
      v_st := public.two_step_status();
      execute 'reset role';
      r167 := case when b_default and not b_nrifa and b_parent and not b_after
                         and (v_st ->> 'required')::boolean and not (v_st ->> 'enrolled')::boolean
                    then 'PASS'
                    else 'FAIL (new requires '||b_default||', NRIFA before '||b_nrifa||', parent refused '||b_parent||', owner still staff after '||b_after||', status '||coalesce(v_st::text, 'null')||')' end;
      update public.academies set two_step_required = false where id = ACAD_A;

      -- 168. At the new club: its owner has no powers without an authenticator
      -- app, none with one on a password alone, all of them with both steps;
      -- its coach, with nothing enrolled, still coaches.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated','aal','aal1')::text, true);
      execute 'set local role authenticated';
      s_none := coalesce(app_private.is_academy_staff(v_new), false);
      execute 'reset role';
      insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
      values (gen_random_uuid(), COACH, 'rls-probe-168', 'totp', 'verified', now(), now());
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated','aal','aal1')::text, true);
      execute 'set local role authenticated';
      s_factor := coalesce(app_private.is_academy_staff(v_new), false);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      s_aal2 := coalesce(app_private.is_academy_staff(v_new), false);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated','aal','aal1')::text, true);
      execute 'set local role authenticated';
      c_coach := coalesce(app_private.is_team_coach(v_tm), false);
      execute 'reset role';
      r168 := case when not s_none and not s_factor and s_aal2 and c_coach then 'PASS'
                   else 'FAIL (no app '||s_none||', password only '||s_factor||', both steps '||s_aal2||', the coach still coaches '||c_coach||')' end;

      -- 169. League staff at a league that requires it, the same way; a
      -- family is untouched.
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated','aal','aal1')::text, true);
      execute 'set local role authenticated';
      select cardinality(app_private.league_roles_of(v_lg)) into l_weak;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      select cardinality(app_private.league_roles_of(v_lg)) into l_strong;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated','aal','aal1')::text, true);
      execute 'set local role authenticated';
      g_sam := coalesce(app_private.is_guardian_of('00000000-0000-0000-0000-0000000e0001'), false)
               and not (public.two_step_status() ->> 'required')::boolean;
      execute 'reset role';
      r169 := case when l_weak = 0 and l_strong = 1 and g_sam then 'PASS'
                   else 'FAIL (league roles '||l_weak||'/'||l_strong||', Sam untouched and not required '||g_sam||')' end;

      raise exception 'rls-probe-rollback';
    exception when others then
      if sqlerrm <> 'rls-probe-rollback' then
        r167 := coalesce(r167, 'FAIL (stopped: '||sqlerrm||')');
        r168 := coalesce(r168, 'FAIL (stopped: '||sqlerrm||')');
        r169 := coalesce(r169, 'FAIL (stopped: '||sqlerrm||')');
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (167, 'a new organisation requires two-step; an existing one does not until its owner turns it on, one way, and it bites at once', r167);
    insert into rls_results values (168, 'where required, an owner has no powers without an authenticator app or with a password alone, all of them with both steps; a coach still coaches', r168);
    insert into rls_results values (169, 'league staff at a league that requires it need both steps; a family is untouched', r169);
  end;

  -- 0232. The second step is a code by text: a pass for the session, the
  -- server's word only; a trusted device for 30 days; a coach never asked.
  -- Rolled back: a club made today (requires by default), OUTSIDER its
  -- owner, MARCUS its coach.
  declare
    v_new uuid; v_sess uuid := gen_random_uuid(); v_other uuid := gen_random_uuid(); v_new_sess uuid := gen_random_uuid(); v_until timestamptz;
    r_none public.academy_role; r_pass public.academy_role; r_other_sess public.academy_role; r_expired public.academy_role; r_other_person public.academy_role;
    r_coach public.academy_role; r_trusted public.academy_role;
    s_none jsonb; s_pass jsonb; s_coach jsonb; t_known jsonb; t_unknown jsonb; t_expired jsonb;
    m_pass boolean; n_hash integer;
    r170 text; r171 text; r172 text; r173 text;
  begin
    begin
      insert into public.academies (name, slug, type, primary_colour) values ('RLS 170 FC', 'rls-170-fc', 'academy', '#333333') returning id into v_new;
      insert into public.staff_clearances (academy_id, profile_id, kind, number, outcome, expires_on, verified_by)
      values (v_new, OUTSIDER, 'wwcc', 'RLS170A', 'cleared', current_date + 300, COACH), (v_new, MARCUS, 'wwcc', 'RLS170B', 'cleared', current_date + 300, COACH)
      on conflict do nothing;
      insert into public.academy_members (academy_id, profile_id, role, status) values (v_new, OUTSIDER, 'owner', 'active'), (v_new, MARCUS, 'coach', 'active');

      -- 170. The owner with a password alone has no owner's powers; with the
      -- server's pass for this session they have them all. The pass is the
      -- server's to give: a member cannot call two_step_pass.
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated','aal','aal1','session_id',v_sess)::text, true);
      execute 'set local role authenticated';
      r_none := app_private.academy_role_of(v_new);
      s_none := public.two_step_status();
      execute 'reset role';
      m_pass := has_function_privilege('authenticated', 'public.two_step_pass(uuid, uuid, boolean, text, text)', 'execute');
      perform public.two_step_pass(OUTSIDER, v_sess, false, null, null);
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated','aal','aal1','session_id',v_sess)::text, true);
      execute 'set local role authenticated';
      r_pass := app_private.academy_role_of(v_new);
      s_pass := public.two_step_status();
      execute 'reset role';
      r170 := case when r_none is null and (s_none->>'required')::boolean and not (s_none->>'ok')::boolean
                    and r_pass = 'owner' and (s_pass->>'ok')::boolean and (s_pass->>'passed')::boolean and not m_pass then 'PASS'
                   else 'FAIL (no code: role '||coalesce(r_none::text,'none')||' status '||coalesce(s_none::text,'null')||'; passed: role '||coalesce(r_pass::text,'none')||' status '||coalesce(s_pass::text,'null')||'; member may mint a pass '||m_pass||')' end;

      -- 171. A pass is one session's: another session of theirs has none,
      -- an expired pass is no pass, and a pass minted for somebody else's
      -- session id is not theirs.
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated','aal','aal1','session_id',v_other)::text, true);
      execute 'set local role authenticated';
      r_other_sess := app_private.academy_role_of(v_new);
      execute 'reset role';
      update public.two_step_passes set trusted_until = now() - interval '1 minute' where session_id = v_sess;
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated','aal','aal1','session_id',v_sess)::text, true);
      execute 'set local role authenticated';
      r_expired := app_private.academy_role_of(v_new);
      execute 'reset role';
      perform public.two_step_pass(MARCUS, v_other, false, null, null);
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated','aal','aal1','session_id',v_other)::text, true);
      execute 'set local role authenticated';
      r_other_person := app_private.academy_role_of(v_new);
      execute 'reset role';
      r171 := case when r_other_sess is null and r_expired is null and r_other_person is null then 'PASS'
                   else 'FAIL (another session '||coalesce(r_other_sess::text,'none')||', expired '||coalesce(r_expired::text,'none')||', someone else''s pass '||coalesce(r_other_person::text,'none')||')' end;

      -- 172. A coach at the same club is never asked, and coaches as before.
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated','aal','aal1','session_id',gen_random_uuid())::text, true);
      execute 'set local role authenticated';
      r_coach := app_private.academy_role_of(v_new);
      s_coach := public.two_step_status();
      execute 'reset role';
      r172 := case when r_coach = 'coach' and not (s_coach->>'required')::boolean and (s_coach->>'where') is null then 'PASS'
                   else 'FAIL (coach role '||coalesce(r_coach::text,'none')||', status '||coalesce(s_coach::text,'null')||')' end;

      -- 173. "Trust this device for 30 days": the server trusts the device
      -- at the pass; a new session on it gets its pass with no code, for the
      -- device's remaining 30 days; an unknown device gets nothing; a device
      -- whose trust ran out gets nothing; only the device's hash is kept.
      delete from public.two_step_passes where profile_id = OUTSIDER;
      perform public.two_step_pass(OUTSIDER, v_sess, true, 'device-token-rls-173', 'RLS phone');
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated','aal','aal1','session_id',v_new_sess)::text, true);
      execute 'set local role authenticated';
      t_unknown := public.two_step_trust_this_session('some-other-device');
      t_known := public.two_step_trust_this_session('device-token-rls-173');
      r_trusted := app_private.academy_role_of(v_new);
      execute 'reset role';
      select p.trusted_until into v_until from public.two_step_passes p where p.session_id = v_new_sess;
      update public.trusted_devices set trusted_until = now() - interval '1 day' where profile_id = OUTSIDER;
      delete from public.two_step_passes where profile_id = OUTSIDER;
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated','aal','aal1','session_id',gen_random_uuid())::text, true);
      execute 'set local role authenticated';
      t_expired := public.two_step_trust_this_session('device-token-rls-173');
      execute 'reset role';
      select count(*) into n_hash from public.trusted_devices where profile_id = OUTSIDER and device_hash = 'device-token-rls-173';
      r173 := case when not (t_unknown->>'trusted')::boolean and (t_known->>'trusted')::boolean and r_trusted = 'owner'
                    and v_until between now() + interval '29 days' and now() + interval '31 days'
                    and not (t_expired->>'trusted')::boolean and n_hash = 0 then 'PASS'
                   else 'FAIL (unknown device '||coalesce(t_unknown::text,'null')||', known '||coalesce(t_known::text,'null')||' → role '||coalesce(r_trusted::text,'none')||', until '||coalesce(v_until::text,'null')||', expired device '||coalesce(t_expired::text,'null')||', token stored in clear '||n_hash||')' end;

      raise exception 'rls-probe-rollback';
    exception when others then
      if sqlerrm <> 'rls-probe-rollback' then
        r170 := coalesce(r170, 'FAIL (stopped: '||sqlerrm||')');
        r171 := coalesce(r171, 'FAIL (stopped: '||sqlerrm||')');
        r172 := coalesce(r172, 'FAIL (stopped: '||sqlerrm||')');
        r173 := coalesce(r173, 'FAIL (stopped: '||sqlerrm||')');
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (170, 'an owner with a password alone has no powers; with the server''s pass for the session they have them, and only the server mints one', r170);
    insert into rls_results values (171, 'a pass is one session''s: another session, an expired pass, or someone else''s pass gives nothing', r171);
    insert into rls_results values (172, 'a coach at a club that requires two-step is never asked', r172);
    insert into rls_results values (173, 'a trusted device gives a new session its pass for the device''s 30 days; unknown or lapsed devices nothing; only the hash is kept', r173);
  end;

  -- 0235. A competition's Clubs chat, organiser ↔ club-head chats, a league's
  -- Referees chat. Rolled back: the competition NRIFA has entered, its
  -- organiser's owner; HEAD (Hana's parent) made an admin of NRIFA — a club
  -- head who is not also the league; OUTSIDER made owner of a club that has
  -- not entered; MARCUS a referee of the league.
  declare
    HEAD constant uuid := '00000000-0000-0000-0000-0000000000b4';
    v_c uuid; v_org uuid; v_league uuid; v_ch uuid; v_ref uuid; v_other uuid; v_dm uuid; v_msg uuid;
    m_league boolean; m_head boolean; m_parent boolean; m_coach boolean; m_other boolean; n_hand integer;
    p_parent boolean; r_parent int; r_head int; d_bad1 boolean; d_bad2 boolean; d_bad3 boolean; d_members int;
    f_ref boolean; f_parent boolean; f_host boolean;
    r174 text; r175 text; r176 text; r177 text;
  begin
    begin
      select cc.competition_id, c.organiser_id into v_c, v_org
        from public.competition_clubs cc join public.competitions c on c.id = cc.competition_id
       where cc.academy_id = ACAD_A and cc.status = 'active' order by (c.status = 'ended'), c.created_at limit 1; -- the live season, not a finished one
      if v_c is null then raise exception 'no competition with NRIFA entered to probe'; end if;
      select am.profile_id into v_league from public.academy_members am
       where am.academy_id = v_org and am.status = 'active' and am.role = 'owner' and am.profile_id <> COACH order by am.profile_id limit 1;
      if v_league is null then
        select am.profile_id into v_league from public.academy_members am
         where am.academy_id = v_org and am.status = 'active' and am.role in ('owner', 'admin') order by am.profile_id limit 1;
      end if;
      insert into public.staff_clearances (academy_id, profile_id, kind, number, outcome, expires_on, verified_by)
      values (ACAD_A, HEAD, 'wwcc', 'RLS170', 'cleared', current_date + 300, COACH) on conflict do nothing;
      update public.academy_members set role = 'admin' where academy_id = ACAD_A and profile_id = HEAD;
      insert into public.academies (name, slug, type, primary_colour, two_step_required) values ('RLS 174 FC', 'rls-174-fc', 'academy', '#333333', false) returning id into v_other;
      insert into public.staff_clearances (academy_id, profile_id, kind, number, outcome, expires_on, verified_by)
      values (v_other, OUTSIDER, 'wwcc', 'RLS170B', 'cleared', current_date + 300, COACH) on conflict do nothing;
      insert into public.academy_members (academy_id, profile_id, role, status) values (v_other, OUTSIDER, 'owner', 'active');
      insert into public.referees (academy_id, profile_id, full_name, status) values (v_org, MARCUS, 'Marcus Obi', 'active') on conflict do nothing;
      v_ch := app_private.ensure_clubs_channel(v_c);
      v_ref := app_private.ensure_referees_channel(v_org);

      -- 174. Who is in the Clubs chat: the league and the entered clubs' heads;
      -- not a parent, not a coach, not the head of a club that has not entered.
      perform set_config('request.jwt.claims', json_build_object('sub',v_league,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      m_league := app_private.is_channel_member(v_ch) and app_private.is_channel_host(v_ch);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',HEAD,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      m_head := app_private.is_channel_member(v_ch) and not app_private.is_channel_host(v_ch);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      m_parent := app_private.is_channel_member(v_ch);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      m_coach := app_private.is_channel_member(v_ch);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      m_other := app_private.is_channel_member(v_ch);
      execute 'reset role';
      r174 := case when v_ch is not null and m_league and m_head and not m_parent and not m_coach and not m_other then 'PASS'
                   else 'FAIL (channel '||coalesce(v_ch::text,'none')||', league '||m_league||', head '||m_head||', parent '||m_parent||', coach '||m_coach||', other club '||m_other||')' end;

      -- 175. Two-way for its members: the head posts and reads; a parent can
      -- neither read nor write; nobody is added to it by hand.
      perform set_config('request.jwt.claims', json_build_object('sub',HEAD,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      insert into public.messages (academy_id, channel_id, sender_id, body) values (v_org, v_ch, HEAD, 'RLS 175 from a club head') returning id into v_msg;
      select count(*) into r_head from public.channel_messages(v_ch, null, 50);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      p_parent := false;
      begin insert into public.messages (academy_id, channel_id, sender_id, body) values (v_org, v_ch, PARENT, 'RLS 175 nope'); exception when others then p_parent := true; end;
      r_parent := 0;
      begin select count(*) into r_parent from public.channel_messages(v_ch, null, 50); exception when others then r_parent := 0; end;
      execute 'reset role';
      n_hand := 0;
      begin insert into public.channel_members (academy_id, channel_id, profile_id, role) values (v_org, v_ch, PARENT, 'member'); n_hand := 1; exception when others then null; end;
      r175 := case when v_msg is not null and r_head >= 1 and p_parent and r_parent = 0 and n_hand = 0 then 'PASS'
                   else 'FAIL (head posted '||(v_msg is not null)||' and reads '||r_head||', parent refused '||p_parent||' and reads '||r_parent||', added by hand '||n_hand||')' end;

      -- 176. Direct: the league with an entered club's head, and back; never
      -- a parent, never one head with another, never a club that has not entered.
      perform set_config('request.jwt.claims', json_build_object('sub',v_league,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_dm := public.open_competition_direct(v_c, HEAD);
      d_bad1 := false;
      begin perform public.open_competition_direct(v_c, PARENT); exception when others then d_bad1 := (sqlstate = '42501'); end;
      execute 'reset role';
      select count(*) into d_members from public.channel_members where channel_id = v_dm and profile_id in (v_league, HEAD);
      perform set_config('request.jwt.claims', json_build_object('sub',HEAD,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      d_bad2 := false;
      begin perform public.open_competition_direct(v_c, OUTSIDER); exception when others then d_bad2 := (sqlstate = '42501'); end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      d_bad3 := false;
      begin perform public.open_competition_direct(v_c, v_league); exception when others then d_bad3 := (sqlstate = '42501'); end;
      execute 'reset role';
      r176 := case when v_dm is not null and d_members = 2 and d_bad1 and d_bad2 and d_bad3 then 'PASS'
                   else 'FAIL (dm '||coalesce(v_dm::text,'none')||' members '||d_members||', to a parent refused '||d_bad1||', to a club not entered refused '||d_bad2||', a parent to the league refused '||d_bad3||')' end;

      -- 177. The league's Referees chat: its referees and its staff, nobody else.
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      f_ref := app_private.is_channel_member(v_ref);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      f_parent := app_private.is_channel_member(v_ref);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',v_league,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      f_host := app_private.is_channel_host(v_ref);
      execute 'reset role';
      r177 := case when v_ref is not null and f_ref and not f_parent and f_host then 'PASS'
                   else 'FAIL (channel '||coalesce(v_ref::text,'none')||', referee in '||f_ref||', parent in '||f_parent||', league hosts '||f_host||')' end;

      raise exception 'rls-probe-rollback';
    exception when others then
      if sqlerrm <> 'rls-probe-rollback' then
        r174 := coalesce(r174, 'FAIL (stopped: '||sqlerrm||')');
        r175 := coalesce(r175, 'FAIL (stopped: '||sqlerrm||')');
        r176 := coalesce(r176, 'FAIL (stopped: '||sqlerrm||')');
        r177 := coalesce(r177, 'FAIL (stopped: '||sqlerrm||')');
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (174, 'a competition''s Clubs chat is the league and the entered clubs'' heads — no parent, coach or club that has not entered', r174);
    insert into rls_results values (175, 'the Clubs chat is two-way for its members, closed to a parent, and nobody is added by hand', r175);
    insert into rls_results values (176, 'the league and a club''s head may chat directly; never a parent, another club''s head, or a club not entered', r176);
    insert into rls_results values (177, 'a league''s Referees chat is its referees and its staff, nobody else', r177);
  end;

  -- 0236. Big Club Mode, step 1: club roles with a scope, streams, adult
  -- age groups, the activity log. Rolled back. At NRIFA: HEAD (Hana's
  -- parent, cleared) becomes Treasurer; PARENT (Sam, cleared) Registrar;
  -- MARCUS (coach) coordinator of U8 and manager of U12; RAVENS_PARENT a
  -- President of Ravens FC (another club). The owner COACH grants.
  declare
    HEAD constant uuid := '00000000-0000-0000-0000-0000000000b4';
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    U12 constant uuid := '00000000-0000-0000-0000-0000000d0012';
    v_stream uuid; v_role uuid; v_role2 uuid; v_role3 uuid; v_team uuid; v_pay uuid; v_log_before bigint;
    t_money boolean; t_regs boolean; t_med int; t_pay int; r_regs boolean; r_money boolean; r_pay int; r_progs int;
    c_u8 boolean; c_u12 boolean; c_dev boolean; m_u12 boolean; m_u8 boolean; m_dev boolean;
    g_parent boolean; g_wwcc boolean; w_officer boolean;
    l_rows int; l_seen int; l_parent int; adult_ok boolean; adult_bad boolean; stream_dup boolean;
    acc jsonb;
    r178 text; r179 text; r180 text; r181 text; r182 text; r183 text; r242 text; r243 text; r244 text;
  begin
    begin
      insert into public.staff_clearances (academy_id, profile_id, kind, number, outcome, expires_on, verified_by)
      values (ACAD_A, HEAD, 'wwcc', 'RLS178A', 'cleared', current_date + 300, COACH),
             (ACAD_A, PARENT, 'wwcc', 'RLS178B', 'cleared', current_date + 300, COACH)
      on conflict do nothing;
      select count(*) into v_log_before from public.activity_log where academy_id = ACAD_A;

      -- 178. Roles are handed out by the owner (not a parent), need a check
      -- on record (the Treasurer excepted), and are logged.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      g_parent := false;
      begin perform public.grant_club_role(ACAD_A, HEAD, 'treasurer'); exception when others then g_parent := (sqlstate = '42501'); end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      g_wwcc := false;
      begin perform public.grant_club_role(ACAD_A, OUTSIDER, 'registrar'); exception when others then g_wwcc := true; end;  -- not a member, and no check
      v_role := public.grant_club_role(ACAD_A, HEAD, 'treasurer');
      v_role2 := public.grant_club_role(ACAD_A, PARENT, 'registrar');
      v_role3 := public.grant_club_role(ACAD_A, MARCUS, 'coordinator', 'age_group', null, 'U8', null);
      perform public.grant_club_role(ACAD_A, MARCUS, 'team_manager', 'team', null, null, U12);
      perform public.grant_club_role(ACAD_A, HEAD, 'welfare_officer');
      execute 'reset role';
      select count(*) into l_rows from public.activity_log where academy_id = ACAD_A and action = 'role.granted';
      r178 := case when g_parent and g_wwcc and v_role is not null and v_role2 is not null and v_role3 is not null and l_rows >= 5 then 'PASS'
                   else 'FAIL (parent refused '||g_parent||', no check refused '||g_wwcc||', granted '||coalesce(v_role::text,'none')||', logged '||l_rows||')' end;

      -- 179. The Treasurer: money, never medical. The register, the fees,
      -- the vouchers, the finance export answer; medical rows do not.
      perform set_config('request.jwt.claims', json_build_object('sub',HEAD,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      t_money := app_private.may_run_club(ACAD_A, 'money');
      t_regs := app_private.may_run_club(ACAD_A, 'registrations');
      t_pay := 0;
      begin perform * from public.outstanding_fees(ACAD_A); t_pay := 1; exception when others then t_pay := 0; end;  -- the who-owes list answers the Treasurer
      select count(*) into t_med from public.player_medical where academy_id = ACAD_A;
      execute 'reset role';
      r179 := case when t_money and not t_regs and t_pay = 1 and t_med = 0 then 'PASS'
                   else 'FAIL (money '||t_money||', registrations '||t_regs||', who-owes answers '||t_pay||', medical read '||t_med||')' end;

      -- 180. The Registrar: registrations and programs, not money.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      r_regs := app_private.may_run_club(ACAD_A, 'registrations');
      r_money := app_private.may_run_club(ACAD_A, 'money');
      select count(*) into r_progs from public.program_registrations where academy_id = ACAD_A;
      r_pay := 0;
      begin perform * from public.outstanding_fees(ACAD_A); exception when others then r_pay := case when sqlstate = '42501' then 1 else 0 end; end;  -- the who-owes list refuses the Registrar
      execute 'reset role';
      r180 := case when r_regs and not r_money and r_progs >= 1 and r_pay = 1 then 'PASS'
                   else 'FAIL (registrations '||r_regs||', money '||r_money||', registrations read '||r_progs||', who-owes refused '||r_pay||')' end;

      -- 242–243 (0288). The Treasurer reads the club's entry fees and the app
      -- can ask the same question through i_may_run_club; the Registrar is
      -- told no and sees none.
      declare
        ef_all int; ef_t int; ef_r int; w_t boolean; w_r boolean;
      begin
        select count(*) into ef_all from public.entry_fees where club_academy_id = ACAD_A;
        perform set_config('request.jwt.claims', json_build_object('sub',HEAD,'role','authenticated')::text, true);
        execute 'set local role authenticated';
        select count(*) into ef_t from public.entry_fees where club_academy_id = ACAD_A;
        w_t := public.i_may_run_club(ACAD_A, 'money');
        execute 'reset role';
        perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
        execute 'set local role authenticated';
        select count(*) into ef_r from public.entry_fees where club_academy_id = ACAD_A;
        w_r := public.i_may_run_club(ACAD_A, 'money');
        execute 'reset role';
        -- The block rolls itself back at the end; the results go out in variables like 178–183's.
        r242 := case when w_t and ef_t = ef_all then 'PASS' else 'FAIL (money '||w_t||', sees '||ef_t||' of '||ef_all||')' end;
        r243 := case when not w_r and ef_r = 0 then 'PASS' else 'FAIL (money '||w_r||', sees '||ef_r||')' end;
      end;

      -- 244 (0289). A squad's manager who is no member of it (HEAD, a U8 parent,
      -- made manager of the U12) sees the U12 in that season's fixtures.
      declare
        v_s text; v_before boolean; v_after boolean;
      begin
        select t.season into v_s from public.teams t where t.id = U12;
        perform set_config('request.jwt.claims', json_build_object('sub',HEAD,'role','authenticated')::text, true);
        execute 'set local role authenticated';
        v_before := exists (select 1 from jsonb_array_elements(coalesce(public.season_fixtures(ACAD_A, v_s)->'teams', '[]'::jsonb)) x where (x->>'id')::uuid = U12);
        execute 'reset role';
        -- The owner hands the role out (the claims were HEAD's for the read above).
        perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
        perform public.grant_club_role(ACAD_A, HEAD, 'team_manager', 'team', null, null, U12);
        perform set_config('request.jwt.claims', json_build_object('sub',HEAD,'role','authenticated')::text, true);
        execute 'set local role authenticated';
        v_after := exists (select 1 from jsonb_array_elements(coalesce(public.season_fixtures(ACAD_A, v_s)->'teams', '[]'::jsonb)) x where (x->>'id')::uuid = U12)
                   and exists (select 1 from jsonb_array_elements(public.my_seasons(ACAD_A)) y where y->>'season' = v_s);
        execute 'reset role';
        r244 := case when not v_before and v_after then 'PASS' when v_before then 'PASS (already a member of the U12 — nothing to prove)' else 'FAIL (manager of the U12 does not see its season)' end;
      end;

      -- 181. Scope: a coordinator of U8 runs the U8 squad, not the U12; the
      -- U12's manager runs the U12 (as a coach would) but may not write a
      -- player's development report.
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      c_u8 := app_private.runs_team(U8);
      c_u12 := app_private.runs_team(U12, false);
      m_u12 := app_private.runs_team(U12, true);
      m_dev := coalesce((select app_private.may_develop(p.id) from public.players p where p.team_id = U12 limit 1), false);
      c_dev := coalesce((select app_private.may_develop(p.id) from public.players p where p.team_id = U8 limit 1), false);
      execute 'reset role';
      r181 := case when c_u8 and not c_u12 and m_u12 and not m_dev and c_dev then 'PASS'
                   else 'FAIL (coordinator U8 '||c_u8||', U12 without manager '||c_u12||', manager U12 '||m_u12||', manager develops '||m_dev||', coordinator develops '||c_dev||')' end;

      -- 182. The Welfare officer is the safeguarding officer, by the same
      -- name the screens already use; and the log is the committee's.
      perform set_config('request.jwt.claims', json_build_object('sub',HEAD,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      w_officer := app_private.is_safeguarding_officer(ACAD_A);
      select count(*) into l_parent from public.activity_log where academy_id = ACAD_A;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into l_seen from public.activity_log where academy_id = ACAD_A;
      acc := public.my_club_access(ACAD_A);
      execute 'reset role';
      r182 := case when w_officer and l_parent = 0 and l_seen > v_log_before and (acc->'areas') ? 'club' then 'PASS'
                   else 'FAIL (officer '||w_officer||', a Treasurer reads the log '||l_parent||', the owner reads '||l_seen||' rows, access '||coalesce(acc::text,'null')||')' end;

      -- 183. Streams and adult age groups: a stream is one per name per
      -- club; an Over-35s team is a team; a shape nobody uses is refused.
      insert into public.streams (academy_id, name) values (ACAD_A, 'RLS Seniors') returning id into v_stream;
      stream_dup := false;
      begin insert into public.streams (academy_id, name) values (ACAD_A, 'RLS Seniors'); exception when unique_violation then stream_dup := true; end;
      adult_ok := false;
      begin
        insert into public.teams (academy_id, name, age_group, season, stream_id) values (ACAD_A, 'RLS Over-35s', 'Over-35', '2099', v_stream) returning id into v_team;
        adult_ok := v_team is not null;
      exception when others then adult_ok := false; end;
      adult_bad := false;
      begin insert into public.teams (academy_id, name, age_group, season) values (ACAD_A, 'RLS Odd', 'Teens', '2099'); exception when check_violation then adult_bad := true; end;
      r183 := case when stream_dup and adult_ok and adult_bad then 'PASS'
                   else 'FAIL (duplicate stream refused '||stream_dup||', Over-35 team made '||adult_ok||', odd shape refused '||adult_bad||')' end;

      raise exception 'rls-probe-rollback';
    exception when others then
      if sqlerrm <> 'rls-probe-rollback' then
        r178 := coalesce(r178, 'FAIL (stopped: '||sqlerrm||')');
        r179 := coalesce(r179, 'FAIL (stopped: '||sqlerrm||')');
        r180 := coalesce(r180, 'FAIL (stopped: '||sqlerrm||')');
        r181 := coalesce(r181, 'FAIL (stopped: '||sqlerrm||')');
        r182 := coalesce(r182, 'FAIL (stopped: '||sqlerrm||')');
        r183 := coalesce(r183, 'FAIL (stopped: '||sqlerrm||')');
        r242 := coalesce(r242, 'FAIL (stopped: '||sqlerrm||')');
        r243 := coalesce(r243, 'FAIL (stopped: '||sqlerrm||')');
        r244 := coalesce(r244, 'FAIL (stopped: '||sqlerrm||')');
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (178, 'club roles are handed out by those who run the club, need a check on record, and are logged', r178);
    insert into rls_results values (179, 'the Treasurer reads the money and never a medical record', r179);
    insert into rls_results values (180, 'the Registrar runs registrations and never the money', r180);
    insert into rls_results values (181, 'a coordinator runs only the squads in their scope; a team manager runs their team but writes no development report', r181);
    insert into rls_results values (182, 'the Welfare officer is the safeguarding officer; the activity log is the committee''s to read', r182);
    insert into rls_results values (183, 'streams are one per name per club; adult age groups are teams; an odd age group is refused', r183);
    insert into rls_results values (242, 'the Treasurer reads the club''s entry fees, as many as there are (0288)', r242);
    insert into rls_results values (243, 'the Registrar is not the money role and sees no entry fee (0288)', r243);
    insert into rls_results values (244, 'a squad''s manager with no membership row sees its season and its fixtures (0289)', r244);
  end;

  -- 0237. One membership, many hats. Rolled back. Sam (PARENT) gains a
  -- coach's hat; a club made today has OUTSIDER as owner + parent; HEAD
  -- becomes U12's team manager.
  declare
    HEAD constant uuid := '00000000-0000-0000-0000-0000000000b4';
    U12 constant uuid := '00000000-0000-0000-0000-0000000d0012'; -- Hana's parent is on U8 as a parent already; U12 is a squad she is not on
    v_new uuid; v_roles public.academy_role[]; v_role public.academy_role; v_personas text[]; v_ch uuid; v_jobs jsonb;
    c_coach boolean; c_guardian boolean; only_hat boolean; swapped public.academy_role[];
    o_staff_aal1 boolean; o_roles_aal1 public.academy_role[]; o_staff_aal2 boolean; o_role_aal2 public.academy_role;
    m_member boolean; m_players int; m_chat boolean; m_gone boolean;
    r184 text; r185 text; r186 text;
  begin
    begin
      insert into public.staff_clearances (academy_id, profile_id, kind, number, outcome, expires_on, verified_by)
      values (ACAD_A, PARENT, 'wwcc', 'RLS184', 'cleared', current_date + 300, COACH),
             (ACAD_A, HEAD, 'wwcc', 'RLS186', 'cleared', current_date + 300, COACH)
      on conflict do nothing;

      -- 184. A parent gains a coach's hat and keeps the parent's; the strongest
      -- hat is what one-role readers see; a one-role write swaps that hat and
      -- keeps the rest; the only hat cannot be removed.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_roles := public.add_member_role(ACAD_A, PARENT, 'coach');
      execute 'reset role';
      select m.role into v_role from public.academy_members m where m.academy_id = ACAD_A and m.profile_id = PARENT;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      c_coach := app_private.is_academy_coach(ACAD_A);
      c_guardian := exists (select 1 from public.players p where p.academy_id = ACAD_A and app_private.is_guardian_of(p.id));
      v_personas := array(select jsonb_array_elements_text(public.home_jobs(ACAD_A)->'hats'));
      execute 'reset role';
      update public.academy_members set role = 'parent' where academy_id = ACAD_A and profile_id = PARENT;
      select m.roles into swapped from public.academy_members m where m.academy_id = ACAD_A and m.profile_id = PARENT;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      only_hat := false;
      begin perform public.remove_member_role(ACAD_A, PARENT, 'parent'); exception when others then only_hat := (sqlstate = '22023'); end;
      execute 'reset role';
      r184 := case when v_roles @> array['coach','parent']::public.academy_role[] and v_role = 'coach' and c_coach and c_guardian
                    and v_personas @> array['coach','parent']::text[] and swapped = array['parent']::public.academy_role[] and only_hat then 'PASS'
                   else 'FAIL (roles '||coalesce(v_roles::text,'null')||', strongest '||coalesce(v_role::text,'null')||', coaches '||c_coach||', still a guardian '||c_guardian||', hats '||coalesce(v_personas::text,'null')||', after a one-role write '||coalesce(swapped::text,'null')||', only hat kept '||only_hat||')' end;

      -- 185. An owner who is also a parent, at a club that requires two-step,
      -- on a password alone: no owner's powers, still the parent's hat.
      insert into public.academies (name, slug, type, primary_colour) values ('RLS 185 FC', 'rls-185-fc', 'academy', '#333333') returning id into v_new;
      insert into public.academy_members (academy_id, profile_id, role, roles, status) values (v_new, OUTSIDER, 'owner', array['owner','parent']::public.academy_role[], 'active');
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated','aal','aal1')::text, true);
      execute 'set local role authenticated';
      o_staff_aal1 := app_private.is_academy_staff(v_new);
      o_roles_aal1 := app_private.member_roles_of(v_new);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      o_staff_aal2 := app_private.is_academy_staff(v_new);
      o_role_aal2 := app_private.academy_role_of(v_new);
      execute 'reset role';
      r185 := case when not o_staff_aal1 and o_roles_aal1 = array['parent']::public.academy_role[] and o_staff_aal2 and o_role_aal2 = 'owner' then 'PASS'
                   else 'FAIL (aal1 staff '||o_staff_aal1||' roles '||coalesce(o_roles_aal1::text,'null')||'; aal2 staff '||o_staff_aal2||' role '||coalesce(o_role_aal2::text,'null')||')' end;

      -- 186. A team's manager is on the team: reads its roster, is in its
      -- chat, has the manager's Home; revoked, the chat row goes.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_ch := public.grant_club_role(ACAD_A, HEAD, 'team_manager', 'team', null, null, U12);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',HEAD,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      m_member := app_private.is_team_member(U12);
      select count(*) into m_players from public.players p where p.team_id = U12;
      m_chat := coalesce((select app_private.is_channel_member(ch.id) from public.channels ch where ch.team_id = U12 and ch.type = 'team' limit 1), false);
      v_jobs := public.home_jobs(ACAD_A, 'manager');
      v_personas := array(select jsonb_array_elements_text(v_jobs->'hats'));
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.revoke_club_role(v_ch);
      execute 'reset role';
      m_gone := not exists (select 1 from public.channel_members cm join public.channels ch on ch.id = cm.channel_id
                             where ch.team_id = U12 and ch.type = 'team' and cm.profile_id = HEAD);
      r186 := case when m_member and m_players >= 1 and m_chat and 'manager' = any (v_personas)
                    and v_jobs->>'persona' = 'manager' and jsonb_array_length(v_jobs->'jobs') = 3 and m_gone then 'PASS'
                   else 'FAIL (on the team '||m_member||', roster rows '||m_players||', in the chat '||m_chat||', hats '||coalesce(v_personas::text,'null')||', home '||coalesce(v_jobs->>'persona','null')||' with '||coalesce(jsonb_array_length(v_jobs->'jobs')::text,'0')||' jobs, chat row gone after '||m_gone||')' end;

      raise exception 'rls-probe-rollback';
    exception when others then
      if sqlerrm <> 'rls-probe-rollback' then
        r184 := coalesce(r184, 'FAIL (stopped: '||sqlerrm||')');
        r185 := coalesce(r185, 'FAIL (stopped: '||sqlerrm||')');
        r186 := coalesce(r186, 'FAIL (stopped: '||sqlerrm||')');
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (184, 'a member wears several hats: a parent gains a coach''s and keeps the parent''s; one-role readers see the strongest; the only hat stays', r184);
    insert into rls_results values (185, 'an owner who is also a parent keeps the parent''s hat on a password alone where the club requires two-step', r185);
    insert into rls_results values (186, 'a team''s manager is on the team — roster, chat, the manager''s Home — and leaves the chat when the role goes', r186);
  end;

  -- 0239. An adult plays for themselves. Rolled back: an Over-35 squad at
  -- NRIFA, OUTSIDER as a 40-year-old player with their own record and
  -- membership; a child's account still refused.
  declare
    v_team uuid; v_player uuid; v_event uuid; v_child uuid;
    a_row boolean; a_member boolean; a_place boolean; c_login boolean; c_member boolean; d_old boolean; d_future boolean;
    f_self boolean; e_mine int; e_replies int; r_ok boolean;
    r187 text; r188 text;
  begin
    begin
      insert into public.teams (academy_id, name, age_group, season) values (ACAD_A, 'RLS Over-35s', 'Over-35', '2099') returning id into v_team;
      -- 187. The guards: an adult's own record, membership and squad place
      -- go through; a child's login is refused; a date of birth over a
      -- hundred years ago, or in the future, is refused.
      a_row := false;
      begin
        insert into public.players (academy_id, team_id, full_name, dob, profile_id)
        values (ACAD_A, v_team, 'RLS Forty Year Old', current_date - interval '40 years', OUTSIDER) returning id into v_player;
        a_row := v_player is not null;
      exception when others then a_row := false; end;
      a_member := false;
      begin
        insert into public.academy_members (academy_id, profile_id, role, status) values (ACAD_A, OUTSIDER, 'player', 'active');
        a_member := true;
      exception when others then a_member := false; end;
      a_place := false;
      begin
        insert into public.team_members (academy_id, team_id, profile_id, role) values (ACAD_A, v_team, OUTSIDER, 'player');
        a_place := true;
      exception when others then a_place := false; end;
      c_login := false;
      begin
        insert into public.players (academy_id, team_id, full_name, dob, profile_id)
        values (ACAD_A, v_team, 'RLS Ten Year Old', current_date - interval '10 years', PARENT);
      exception when others then c_login := (sqlstate = '42501'); end;
      d_old := false;
      begin insert into public.players (academy_id, full_name, dob) values (ACAD_A, 'RLS Too Old', current_date - interval '101 years'); exception when check_violation then d_old := true; end;
      d_future := false;
      begin insert into public.players (academy_id, full_name, dob) values (ACAD_A, 'RLS Unborn', current_date + 1); exception when check_violation then d_future := true; end;
      r187 := case when a_row and a_member and a_place and c_login and d_old and d_future then 'PASS'
                   else 'FAIL (adult row '||a_row||', membership '||a_member||', squad place '||a_place||', child login refused '||c_login||', 101 years refused '||d_old||', future refused '||d_future||')' end;

      -- 188. The adult reads and answers as themselves: My family lists
      -- them as "self"; their squad's game counts them; they RSVP for
      -- themselves.
      insert into public.events (academy_id, team_id, type, title, starts_at) values (ACAD_A, v_team, 'match', 'RLS Over-35s v Rivals', now() + interval '3 days') returning id into v_event;
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      f_self := exists (select 1 from jsonb_array_elements(public.my_family()) c where (c->>'id')::uuid = v_player and c->>'relationship' = 'self');
      select e.my_children into e_mine from public.my_upcoming_events(ACAD_A, 30) e where e.id = v_event;
      r_ok := false;
      begin
        insert into public.event_rsvps (academy_id, event_id, player_id, profile_id, status) values (ACAD_A, v_event, v_player, OUTSIDER, 'yes');
        r_ok := true;
      exception when others then r_ok := false; end;
      select e.my_replies into e_replies from public.my_upcoming_events(ACAD_A, 30) e where e.id = v_event;
      execute 'reset role';
      r188 := case when f_self and e_mine = 1 and r_ok and e_replies = 1 then 'PASS'
                   else 'FAIL (self in My family '||f_self||', counted on their game '||coalesce(e_mine::text,'null')||', RSVP '||r_ok||', replies '||coalesce(e_replies::text,'null')||')' end;

      raise exception 'rls-probe-rollback';
    exception when others then
      if sqlerrm <> 'rls-probe-rollback' then
        r187 := coalesce(r187, 'FAIL (stopped: '||sqlerrm||')');
        r188 := coalesce(r188, 'FAIL (stopped: '||sqlerrm||')');
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (187, 'an adult''s own player record, membership and squad place go through; a child''s login is refused; a date of birth is in the past and under 100 years', r187);
    insert into rls_results values (188, 'an adult is listed as self in My family, counted on their own game, and answers for themselves', r188);
  end;

  -- 0240. A team's category, gender and label; an over-35s team enters a
  -- league. Rolled back.
  declare
    v_team uuid; v_comp uuid; v_entry uuid; v_ch text;
    cats text[]; g_ok boolean; g_bad boolean; l_bad boolean; e_ok boolean;
    r189 text; r190 text;
  begin
    begin
      cats := array[app_private.age_category('U9'), app_private.age_category('U18'), app_private.age_category('U21'), app_private.age_category('Open'), app_private.age_category('Over-45')];
      g_ok := false;
      begin
        insert into public.teams (academy_id, name, age_group, season, gender, label) values (ACAD_A, 'RLS Women''s Premier', 'Open', '2099', 'women', 'Women''s Premier League') returning id into v_team;
        g_ok := v_team is not null;
      exception when others then g_ok := false; end;
      g_bad := false;
      begin insert into public.teams (academy_id, name, age_group, season, gender) values (ACAD_A, 'RLS Odd Gender', 'Open', '2099', 'female'); exception when others then g_bad := (sqlstate in ('22P02', '42804')); end;
      l_bad := false;
      begin insert into public.teams (academy_id, name, age_group, season, label) values (ACAD_A, 'RLS Long Label', 'Open', '2099', repeat('x', 61)); exception when check_violation then l_bad := true; end;
      select ch.name into v_ch from public.channels ch where ch.academy_id = ACAD_A and ch.type = 'age_group' and ch.age_group = 'Open';
      r189 := case when cats = array['junior','junior','youth','open','over'] and g_ok and g_bad and l_bad and v_ch = 'Open Age Group' then 'PASS'
                   else 'FAIL (categories '||coalesce(cats::text,'null')||', women''s team '||g_ok||', odd gender refused '||g_bad||', long label refused '||l_bad||', chat '||coalesce(v_ch,'none')||')' end;

      -- 190. The club's owner enters the over-35s team in a league.
      select cc.competition_id into v_comp from public.competition_clubs cc where cc.academy_id = ACAD_A and cc.status = 'active' limit 1;
      update public.teams set age_group = 'Over-35', gender = 'men', label = null where id = v_team;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      e_ok := false;
      begin
        insert into public.competition_entries (competition_id, academy_id, team_id, division, display_name) values (v_comp, ACAD_A, v_team, 'Over-35 Men', 'NRIFA Over-35s') returning id into v_entry;
        e_ok := v_entry is not null;
      exception when others then e_ok := false; r190 := 'FAIL (entry: '||sqlerrm||')';
      end;
      execute 'reset role';
      r190 := coalesce(r190, case when e_ok then 'PASS' else 'FAIL (no entry)' end);

      raise exception 'rls-probe-rollback';
    exception when others then
      if sqlerrm <> 'rls-probe-rollback' then
        r189 := coalesce(r189, 'FAIL (stopped: '||sqlerrm||')');
        r190 := coalesce(r190, 'FAIL (stopped: '||sqlerrm||')');
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (189, 'a team has a category read from its age group, a gender from five words, a label of the club''s own; the Open age group''s chat reads right', r189);
    insert into rls_results values (190, 'an over-35s team enters a league like any other', r190);
  end;

  -- 0241. The Welfare officer (Member Protection). Rolled back: HEAD
  -- (Hana's parent, cleared) appointed Welfare officer; MARCUS (cleared for
  -- the test) made President; Sam files a concern.
  declare
    HEAD constant uuid := '00000000-0000-0000-0000-0000000000b4';
    v_report uuid; v_role uuid; v_dm uuid;
    s_officer int; s_president int; s_owner int; s_reporter int; told_officer int; told_president int; told_reporter int; told_owner int;
    c_list jsonb; dm_ok boolean;
    r191 text; r192 text;
  begin
    begin
      insert into public.staff_clearances (academy_id, profile_id, kind, number, outcome, expires_on, verified_by)
      values (ACAD_A, HEAD, 'wwcc', 'RLS191A', 'cleared', current_date + 300, COACH), (ACAD_A, MARCUS, 'wwcc', 'RLS191B', 'cleared', current_date + 300, COACH)
      on conflict do nothing;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_role := public.grant_club_role(ACAD_A, HEAD, 'welfare_officer');
      perform public.grant_club_role(ACAD_A, MARCUS, 'president');
      execute 'reset role';

      -- 191. Sam reports a concern: the officer and the President read it
      -- and are told; the owner (an officer is appointed) and Sam's fellow
      -- parents do not; Sam sees his own.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_report := public.file_conduct_report(ACAD_A, 'concern', 'RLS 191: a concern for the test', current_date, 'RLS Subject', null, true);
      select count(*) into s_reporter from public.conduct_reports where id = v_report;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',HEAD,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into s_officer from public.conduct_reports where id = v_report;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into s_president from public.conduct_reports where id = v_report;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into s_owner from public.conduct_reports where id = v_report;
      execute 'reset role';
      select count(*) filter (where profile_id = HEAD), count(*) filter (where profile_id = MARCUS), count(*) filter (where profile_id = PARENT), count(*) filter (where profile_id = COACH)
        into told_officer, told_president, told_reporter, told_owner
        from public.notification_queue where kind = 'report_filed' and (payload->>'id')::uuid = v_report;
      r191 := case when s_reporter = 1 and s_officer = 1 and s_president = 1 and s_owner = 0 and told_officer = 1 and told_president = 1 and told_reporter = 0 and told_owner = 0 then 'PASS'
                   else 'FAIL (reads: reporter '||s_reporter||', officer '||s_officer||', president '||s_president||', owner '||s_owner||'; told: officer '||told_officer||', president '||told_president||', reporter '||told_reporter||', owner '||told_owner||')' end;

      -- 192. Every family sees who the officer is, and may message them even
      -- where parents may not message each other.
      update public.academies set dm_policy = 'staff_only' where id = ACAD_A;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      c_list := public.welfare_contacts(ACAD_A);
      dm_ok := false;
      begin v_dm := public.open_direct_channel(ACAD_A, HEAD); dm_ok := v_dm is not null; exception when others then dm_ok := false; end;
      execute 'reset role';
      r192 := case when exists (select 1 from jsonb_array_elements(c_list->'officers') o where (o->>'profile_id')::uuid = HEAD) and dm_ok then 'PASS'
                   else 'FAIL (contacts '||coalesce(c_list::text,'null')||', parent messages the officer '||dm_ok||')' end;

      raise exception 'rls-probe-rollback';
    exception when others then
      if sqlerrm <> 'rls-probe-rollback' then
        r191 := coalesce(r191, 'FAIL (stopped: '||sqlerrm||')');
        r192 := coalesce(r192, 'FAIL (stopped: '||sqlerrm||')');
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (191, 'a report is read by, and told to, the Welfare officer and the President only; the reporter sees their own', r191);
    insert into rls_results values (192, 'every family sees the Welfare officer in Settings and may message them whatever the club''s direct-message setting', r192);
  end;

  -- 0242. A feature switch. Rolled back.
  declare
    f_default boolean; f_off boolean; f_back boolean; p_refused boolean; f_list text[]; l_rows int; l_before int;
    r193 text;
  begin
    begin
      select count(*) into l_before from public.activity_log where academy_id = ACAD_A and action in ('feature.added', 'feature.removed') and subject_name = 'sponsors';
      f_default := app_private.feature_on(ACAD_A, 'sponsors');
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      p_refused := false;
      begin perform public.set_feature(ACAD_A, 'sponsors', false); exception when others then p_refused := (sqlstate = '42501'); end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.set_feature(ACAD_A, 'sponsors', false);
      f_off := app_private.feature_on(ACAD_A, 'sponsors');
      f_list := public.features_off(ACAD_A);
      perform public.set_feature(ACAD_A, 'sponsors', true);
      f_back := app_private.feature_on(ACAD_A, 'sponsors');
      execute 'reset role';
      select count(*) - l_before into l_rows from public.activity_log where academy_id = ACAD_A and action in ('feature.added', 'feature.removed') and subject_name = 'sponsors';
      r193 := case when f_default and p_refused and not f_off and 'sponsors' = any (f_list) and f_back and l_rows = 2 then 'PASS'
                   else 'FAIL (on by default '||f_default||', parent refused '||p_refused||', off '||(not f_off)||', listed '||coalesce(f_list::text,'null')||', back on '||f_back||', logged '||l_rows||')' end;
      raise exception 'rls-probe-rollback';
    exception when others then
      if sqlerrm <> 'rls-probe-rollback' then r193 := coalesce(r193, 'FAIL (stopped: '||sqlerrm||')'); end if;
    end;
    execute 'reset role';
    insert into rls_results values (193, 'an added feature is on until the club''s runners remove it; a parent cannot; the list and the log say so (0242, 0321)', r193);
  end;

  -- 0243. Message the club. Rolled back: MARCUS (cleared for the test) is
  -- President; HEAD (cleared) Treasurer; Sam a parent.
  declare
    HEAD constant uuid := '00000000-0000-0000-0000-0000000000b4';
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    v_msg uuid; v_members int; v_recipients int; v_preview jsonb; v_q int; v_told int; v_status text; v_seen int; v_reping int; v_mine jsonb; v_hidden int;
    p_refused boolean; t_club boolean; t_unpaid jsonb; c_other boolean;
    r194 text; r195 text; r196 text;
  begin
    begin
      insert into public.staff_clearances (academy_id, profile_id, kind, number, outcome, expires_on, verified_by)
      values (ACAD_A, MARCUS, 'wwcc', 'RLS194A', 'cleared', current_date + 300, COACH), (ACAD_A, HEAD, 'wwcc', 'RLS194B', 'cleared', current_date + 300, COACH)
      on conflict do nothing;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.grant_club_role(ACAD_A, MARCUS, 'president');
      perform public.grant_club_role(ACAD_A, HEAD, 'treasurer');
      execute 'reset role';

      -- 194. Who may send what: a parent nothing; the Treasurer the unpaid but
      -- not the club; the President anything, and the reach is every active
      -- member but themselves.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      p_refused := false;
      begin perform public.send_club_message(ACAD_A, 'RLS 194 from a parent', '{"kind":"club"}'::jsonb); exception when others then p_refused := (sqlstate = '42501'); end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',HEAD,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      t_club := (public.preview_club_message(ACAD_A, '{"kind":"club"}'::jsonb)->>'allowed')::boolean;
      t_unpaid := public.preview_club_message(ACAD_A, '{"kind":"unpaid"}'::jsonb);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_preview := public.preview_club_message(ACAD_A, '{"kind":"club"}'::jsonb);
      v_msg := public.send_club_message(ACAD_A, 'RLS 194: training is at 6 pm this week', '{"kind":"club"}'::jsonb, true, null, false);
      execute 'reset role';
      select count(*) into v_members from public.academy_members m where m.academy_id = ACAD_A and m.status = 'active' and m.profile_id <> MARCUS;
      select count(*) into v_recipients from public.club_message_recipients r where r.message_id = v_msg;
      r194 := case when p_refused and not t_club and (t_unpaid->>'allowed')::boolean and (v_preview->>'allowed')::boolean
                    and (v_preview->>'count')::int = v_members and v_recipients = v_members and v_msg is not null then 'PASS'
                   else 'FAIL (parent refused '||p_refused||', treasurer club '||t_club||' unpaid '||coalesce(t_unpaid::text,'null')||', president preview '||coalesce(v_preview::text,'null')||', members '||v_members||', recipients '||v_recipients||')' end;

      -- 195. The worker tells them in a batch; a recipient reads and is seen;
      -- the sender sees the count; the re-ping reaches the unseen only.
      v_q := public.fan_out_club_messages();
      select count(*) into v_told from public.notification_queue n where n.payload->>'club_message_id' = v_msg::text;
      select status into v_status from public.club_messages where id = v_msg;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_mine := public.my_club_messages(ACAD_A);
      perform public.mark_club_message_seen(v_msg);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select (x->>'seen')::int into v_seen from jsonb_array_elements(public.club_messages_sent(ACAD_A)) x where (x->>'id')::uuid = v_msg;
      v_reping := public.reping_club_message(v_msg);
      execute 'reset role';
      r195 := case when v_q = v_members and v_told = v_members and v_status = 'sent'
                    and exists (select 1 from jsonb_array_elements(v_mine) x where (x->>'id')::uuid = v_msg and (x->>'pinned')::boolean)
                    and v_seen = 1 and v_reping = v_members - 1 then 'PASS'
                   else 'FAIL (worker '||v_q||', told '||v_told||', status '||coalesce(v_status,'null')||', in Sam''s list '||exists (select 1 from jsonb_array_elements(v_mine) x where (x->>'id')::uuid = v_msg)||', seen '||coalesce(v_seen::text,'null')||', re-pinged '||v_reping||' of '||(v_members - 1)||')' end;

      -- 196. A message to the staff is not a parent's to read; a coordinator
      -- of U8 may message U8 and not the whole club.
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_msg := public.send_club_message(ACAD_A, 'RLS 196: staff only', '{"kind":"staff"}'::jsonb);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_hidden from public.club_messages m where m.id = v_msg;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.revoke_club_role((select id from public.club_roles where academy_id = ACAD_A and profile_id = MARCUS and role = 'president'));
      perform public.grant_club_role(ACAD_A, MARCUS, 'coordinator', 'age_group', null, 'U8', null);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      c_other := not (public.preview_club_message(ACAD_A, '{"kind":"club"}'::jsonb)->>'allowed')::boolean
                 and (public.preview_club_message(ACAD_A, '{"kind":"age_groups","age_groups":["U8"]}'::jsonb)->>'allowed')::boolean
                 and not (public.preview_club_message(ACAD_A, '{"kind":"age_groups","age_groups":["U12"]}'::jsonb)->>'allowed')::boolean;
      execute 'reset role';
      r196 := case when v_hidden = 0 and c_other then 'PASS'
                   else 'FAIL (parent reads a staff message '||v_hidden||', coordinator scope right '||c_other||')' end;

      raise exception 'rls-probe-rollback';
    exception when others then
      if sqlerrm <> 'rls-probe-rollback' then
        r194 := coalesce(r194, 'FAIL (stopped: '||sqlerrm||')');
        r195 := coalesce(r195, 'FAIL (stopped: '||sqlerrm||')');
        r196 := coalesce(r196, 'FAIL (stopped: '||sqlerrm||')');
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (194, 'Message the club: a parent cannot, the Treasurer only the unpaid, the President anyone — and the reach is every member but the sender', r194);
    insert into rls_results values (195, 'the worker tells recipients in a batch; a reader is seen; the sender sees the count; the re-ping reaches the unseen only', r195);
    insert into rls_results values (196, 'a staff-only message is not a parent''s to read; a coordinator messages their age group and nothing wider', r196);
  end;

  -- 0245. The club's layers of talk. Rolled back: a club made today (club
  -- mode), OUTSIDER its owner, HEAD a parent there (and Treasurer, then a
  -- team manager), PARENT a parent on a team in the Juniors stream.
  declare
    HEAD constant uuid := '00000000-0000-0000-0000-0000000000b4';
    v_club uuid; v_wide record; v_committee uuid; v_managers uuid; v_streams int; v_stream_channels int;
    v_juniors uuid; v_girls uuid; v_team uuid; v_jch uuid; v_gch uuid;
    in_j1 boolean; in_g1 boolean; in_j2 boolean; in_g2 boolean; in_g3 boolean;
    c_head boolean; c_parent boolean; c_owner_host boolean; m_head_before boolean; m_head_after boolean; m_parent boolean;
    r197 text; r198 text; r199 text;
  begin
    begin
      insert into public.academies (name, slug, type, primary_colour, two_step_required) values ('RLS 197 Club', 'rls-197-club', 'club', '#333333', false) returning id into v_club;
      insert into public.academy_members (academy_id, profile_id, role, status) values (v_club, OUTSIDER, 'owner', 'active'), (v_club, HEAD, 'parent', 'active'), (v_club, PARENT, 'parent', 'active');
      insert into public.staff_clearances (academy_id, profile_id, kind, number, outcome, expires_on, verified_by)
      values (v_club, HEAD, 'wwcc', 'RLS197', 'cleared', current_date + 300, OUTSIDER) on conflict do nothing;

      -- 197. Club mode's layers exist from the first minute.
      select c.posting_mode::text as mode, c.name into v_wide from public.channels c where c.academy_id = v_club and c.type = 'academy_wide';
      select id into v_committee from public.channels where academy_id = v_club and type = 'committee';
      select id into v_managers from public.channels where academy_id = v_club and type = 'managers';
      select count(*) into v_streams from public.streams where academy_id = v_club;
      select count(*) into v_stream_channels from public.channels where academy_id = v_club and type = 'stream' and posting_mode = 'hosts_only';
      r197 := case when v_wide.mode = 'hosts_only' and v_wide.name = 'Club Notices' and v_committee is not null and v_managers is not null and v_streams = 8 and v_stream_channels = 8 then 'PASS'
                   else 'FAIL (club-wide '||coalesce(v_wide.mode,'null')||' "'||coalesce(v_wide.name,'')||'", committee '||(v_committee is not null)||', managers '||(v_managers is not null)||', streams '||v_streams||', stream channels '||v_stream_channels||')' end;

      -- 198. Being on a team puts you in its stream's channel; the team
      -- moving streams moves you; leaving the team takes you out.
      select id into v_juniors from public.streams where academy_id = v_club and name = 'Juniors';
      select id into v_girls from public.streams where academy_id = v_club and name = 'Girls';
      insert into public.teams (academy_id, name, age_group, season, stream_id) values (v_club, 'RLS U9 Lions', 'U9', '2099', v_juniors) returning id into v_team;
      insert into public.team_members (academy_id, team_id, profile_id, role) values (v_club, v_team, PARENT, 'parent');
      select id into v_jch from public.channels where academy_id = v_club and type = 'stream' and stream_id = v_juniors;
      select id into v_gch from public.channels where academy_id = v_club and type = 'stream' and stream_id = v_girls;
      in_j1 := exists (select 1 from public.channel_members where channel_id = v_jch and profile_id = PARENT);
      in_g1 := exists (select 1 from public.channel_members where channel_id = v_gch and profile_id = PARENT);
      update public.teams set stream_id = v_girls where id = v_team;
      in_j2 := exists (select 1 from public.channel_members where channel_id = v_jch and profile_id = PARENT);
      in_g2 := exists (select 1 from public.channel_members where channel_id = v_gch and profile_id = PARENT);
      delete from public.team_members where team_id = v_team and profile_id = PARENT;
      in_g3 := exists (select 1 from public.channel_members where channel_id = v_gch and profile_id = PARENT);
      r198 := case when in_j1 and not in_g1 and not in_j2 and in_g2 and not in_g3 then 'PASS'
                   else 'FAIL (in Juniors '||in_j1||' Girls '||in_g1||'; after the move Juniors '||in_j2||' Girls '||in_g2||'; after leaving '||in_g3||')' end;

      -- 199. The Committee room is the committee's; the managers' room the
      -- managers'; a plain parent is in neither; the owner hosts both.
      insert into public.team_members (academy_id, team_id, profile_id, role) values (v_club, v_team, PARENT, 'parent');
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.grant_club_role(v_club, HEAD, 'treasurer');
      c_owner_host := app_private.is_channel_host(v_committee) and app_private.is_channel_host(v_managers);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',HEAD,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      c_head := app_private.is_channel_member(v_committee);
      m_head_before := app_private.is_channel_member(v_managers);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.grant_club_role(v_club, HEAD, 'team_manager', 'team', null, null, v_team);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',HEAD,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      m_head_after := app_private.is_channel_member(v_managers);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      c_parent := app_private.is_channel_member(v_committee);
      m_parent := app_private.is_channel_member(v_managers);
      execute 'reset role';
      r199 := case when c_owner_host and c_head and not m_head_before and m_head_after and not c_parent and not m_parent then 'PASS'
                   else 'FAIL (owner hosts both '||c_owner_host||', treasurer in committee '||c_head||', in managers before '||m_head_before||' after '||m_head_after||', parent in committee '||c_parent||' managers '||m_parent||')' end;

      raise exception 'rls-probe-rollback';
    exception when others then
      if sqlerrm <> 'rls-probe-rollback' then
        r197 := coalesce(r197, 'FAIL (stopped: '||sqlerrm||')');
        r198 := coalesce(r198, 'FAIL (stopped: '||sqlerrm||')');
        r199 := coalesce(r199, 'FAIL (stopped: '||sqlerrm||')');
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (197, 'a club in club mode has Club Notices (hosts only), hosts-only age groups, a hosts-only channel per stream, a Committee room and a Team managers'' room from the first minute', r197);
    insert into rls_results values (198, 'a team''s people are in its stream''s channel; the team moving streams moves them; leaving the team takes them out', r198);
    insert into rls_results values (199, 'the Committee room is the committee''s and the managers'' room the managers''; a parent is in neither; the owner hosts both', r199);
  end;

  -- 0246. The organiser group. Read-only.
  declare
    LEAGUE_OWNER constant uuid := '00000000-0000-0000-0000-0000000000e1';
    SPL constant uuid := '00000000-0000-0000-0000-0000000a0003';
    v_over jsonb; v_club_over jsonb; v_orgs jsonb; v_spl_comps int;
    r200 text;
  begin
    begin
      perform set_config('request.jwt.claims', json_build_object('sub',LEAGUE_OWNER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_over := public.group_overview(SPL);
      v_orgs := public.my_organisations_with_competitions();
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_club_over := public.group_overview(SPL);
      execute 'reset role';
      select jsonb_array_length(o->'competitions') into v_spl_comps from jsonb_array_elements(v_orgs) o where (o->>'id')::uuid = SPL;
      r200 := case when jsonb_array_length(v_over->'competitions') >= 1
                    and exists (select 1 from jsonb_array_elements(v_over->'competitions') c where c->>'name' in ('SPL Season 3', 'SPL Season 4') and (c->>'clubs')::int >= 1)
                    and v_club_over is null and coalesce(v_spl_comps, 0) >= 1 then 'PASS'
                   else 'FAIL (overview '||coalesce(left(v_over::text, 120),'null')||'; a parent gets '||coalesce(v_club_over::text,'null')||'; switcher lists '||coalesce(v_spl_comps::text,'none')||' under the SPL)' end;
    exception when others then
      r200 := 'FAIL (stopped: '||sqlerrm||')';
    end;
    execute 'reset role';
    insert into rls_results values (200, 'the organiser group sees everything it runs in one overview, with the clubs entered; a parent sees nothing of it; the switcher lists its competitions under it', r200);
  end;

  -- 0247. Getting live: an import is a batch with a squad per row and undo;
  -- club health is the staff's; the setup steps grew. Everything the check
  -- writes is rolled back on purpose at the end of the block.
  declare
    U12 constant uuid := '00000000-0000-0000-0000-0000000d0012';
    v_batch uuid; v_res jsonb; v_undo jsonb; v_stamped int; v_left int;
    v_health jsonb; v_parent_health jsonb; v_steps text[];
    r201 text := 'FAIL (never ran)';
  begin
    begin
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_batch := public.start_import_batch(ACAD_A, 'players', 'rls-check.xlsx');
      v_res := public.import_players(ACAD_A, null, jsonb_build_array(
                 jsonb_build_object('full_name', 'Rls Import One', 'dob', '2014-03-03', 'team_id', U12),
                 jsonb_build_object('full_name', 'Rls Import Two', 'dob', '2014-04-04', 'team_id', U12),
                 jsonb_build_object('full_name', 'Rls Import Three', 'dob', '2014-05-05', 'team_id', '00000000-0000-0000-0000-00000000dead')),
               null, v_batch);
      select count(*) into v_stamped from public.players where import_batch_id = v_batch and team_id = U12;
      v_health := public.club_health(ACAD_A);
      select array_agg(t.s->>'id' order by t.ord) into v_steps
        from jsonb_array_elements(public.setup_progress(ACAD_A)->'steps') with ordinality as t(s, ord);
      v_undo := public.undo_import_batch(v_batch);
      select count(*) into v_left from public.players where import_batch_id = v_batch;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_parent_health := public.club_health(ACAD_A);
      execute 'reset role';
      r201 := case when (v_res->>'created')::int = 2 and jsonb_array_length(v_res->'problems') = 1 and v_stamped = 2
                    and (v_undo->>'removed')::int = 2 and v_left = 0
                    and v_health ? 'families' and v_health ? 'teams_without_manager' and v_health ? 'checks'
                    and (v_health->'families'->>'players') is not null and v_parent_health is null
                    and 'families' = any(v_steps) and 'grounds' = any(v_steps) and 'managers' = any(v_steps) then 'PASS'
                   else 'FAIL (created '||coalesce(v_res->>'created','?')||', problems '||coalesce(jsonb_array_length(v_res->'problems')::text,'?')
                        ||', stamped '||v_stamped||', removed '||coalesce(v_undo->>'removed','?')||', left '||v_left
                        ||', health '||coalesce(left(v_health::text,80),'null')||', parent '||coalesce(v_parent_health::text,'null')
                        ||', steps '||coalesce(array_to_string(v_steps, ','),'none')||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r201 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (201, 'a roster import is a batch: a squad per row, a wrong squad reported, undo removes exactly what it added; club health is the staff''s and not a parent''s; the setup steps name families, grounds and a manager per squad', r201);
  end;

  -- 0249. Trials: ratings are the coaches' own, placements a draft the
  -- staff publish; a family sees neither and is told once. Rolled back.
  declare
    U12 constant uuid := '00000000-0000-0000-0000-0000000d0012';
    LEO constant uuid := '00000000-0000-0000-0000-0000000e0001';
    v_prog uuid; v_board jsonb; v_pub jsonb; v_parent_sees int; v_parent_board jsonb;
    v_told timestamptz; v_notes int; v_guardians int; v_welcome_before int; v_welcome_after int;
    v_rate_refused boolean := false;
    r202 text := 'FAIL (never ran)';
  begin
    begin
      insert into public.programs (academy_id, name, kind, status, season, created_by)
      values (ACAD_A, 'RLS trial', 'trial', 'open', '2026', COACH) returning id into v_prog;
      insert into public.program_registrations (academy_id, program_id, player_id, status, submitted_by)
      values (ACAD_A, v_prog, LEO, 'approved', COACH);
      select count(*) into v_guardians from public.player_guardians g
        join public.academy_members am on am.profile_id = g.profile_id and am.academy_id = ACAD_A and am.status = 'active'
       where g.player_id = LEO;
      select count(*) into v_welcome_before from public.messages m join public.channels c on c.id = m.channel_id
       where c.team_id = U12 and c.type = 'team' and m.body like 'Welcome to %';
      -- Marcus, a coach, rates.
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.rate_trial_player(v_prog, LEO, 4, 'quick feet');
      execute 'reset role';
      -- The owner rates, reads the board, pencils Leo into U12 and publishes.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.rate_trial_player(v_prog, LEO, 3, null);
      v_board := public.trial_board(v_prog);
      perform public.place_trial_player(v_prog, LEO, U12);
      v_pub := public.publish_teams(ACAD_A, v_prog);
      execute 'reset role';
      select count(*) into v_welcome_after from public.messages m join public.channels c on c.id = m.channel_id
       where c.team_id = U12 and c.type = 'team' and m.body like 'Welcome to %';
      select count(*) into v_notes from public.notification_queue n
       where n.kind = 'team_published' and n.academy_id = ACAD_A and (n.payload->>'program_id')::uuid = v_prog;
      select team_told_at into v_told from public.players where id = LEO;
      -- A parent: no ratings, no board, no rating of their own.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_parent_sees from public.trial_ratings where program_id = v_prog;
      v_parent_board := public.trial_board(v_prog);
      begin
        perform public.rate_trial_player(v_prog, LEO, 5, null);
      exception when others then
        v_rate_refused := true;
      end;
      execute 'reset role';
      r202 := case when (v_board->'players'->0->>'avg')::numeric = 3.5 and (v_board->'players'->0->>'count')::int = 2
                    and jsonb_array_length(v_board->'players'->0->'ratings') = 2
                    and (v_pub->>'players')::int = 1 and (v_pub->>'teams')::int = 1 and (v_pub->>'families')::int = v_guardians
                    and v_welcome_after - v_welcome_before = 1 and v_notes = v_guardians and v_told is not null
                    and v_parent_sees = 0 and v_parent_board is null and v_rate_refused then 'PASS'
                   else 'FAIL (board '||coalesce(left((v_board->'players'->0)::text, 140),'null')||'; publish '||coalesce(v_pub::text,'null')
                        ||'; guardians '||v_guardians||'; welcome +'||(v_welcome_after - v_welcome_before)||'; notes '||v_notes
                        ||'; told '||coalesce(v_told::text,'null')||'; parent sees '||v_parent_sees||', board '||coalesce(v_parent_board::text,'null')
                        ||', refused '||v_rate_refused||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r202 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (202, 'a trial''s ratings are the coaches'' own and a parent sees none; the pencilled squads are a draft until published; publishing puts the child on the squad, welcomes the squad and tells each family once', r202);
  end;

  -- 0250. Slots: one piece of grass is one piece of grass (a pitch, its
  -- parent, its halves); hours hold; a parent sets nothing; Close ground
  -- calls off that ground's sessions and no other's. Rolled back.
  declare
    U12 constant uuid := '00000000-0000-0000-0000-0000000d0012';
    U10 constant uuid := '00000000-0000-0000-0000-0000000d0010';
    v_venue uuid; v_other uuid; v_pitch uuid; v_half uuid; v_s1 jsonb; v_r jsonb;
    v_clash boolean := false; v_half_clash boolean := false; v_hours boolean := false; v_parent_refused boolean := false;
    v_closed jsonb; v_other_left int; v_tue date;
    r203 text := 'FAIL (never ran)';
  begin
    begin
      insert into public.venues (academy_id, name) values (ACAD_A, 'RLS Ground') returning id into v_venue;
      insert into public.venues (academy_id, name) values (ACAD_A, 'RLS Other Ground') returning id into v_other;
      insert into public.pitches (academy_id, venue_id, name, size) values (ACAD_A, v_venue, 'Pitch 1', 'full') returning id into v_pitch;
      insert into public.pitches (academy_id, venue_id, parent_id, name, size, x, y, w, h) values (ACAD_A, v_venue, v_pitch, 'Pitch 1 North', 'half', 0, 0, 28, 21) returning id into v_half;
      -- next Tuesday
      v_tue := current_date + ((9 - extract(dow from current_date)::integer) % 7) + case when (9 - extract(dow from current_date)::integer) % 7 = 0 then 7 else 0 end;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_s1 := public.create_training_series(ACAD_A, 'RLS training', array[2]::smallint[], '17:00', v_tue, v_tue + 28, U12, 60, null, v_pitch, null);
      begin
        perform public.create_training_series(ACAD_A, 'RLS clash', array[2]::smallint[], '17:30', v_tue, v_tue + 28, U10, 60, null, v_pitch, null);
      exception when others then v_clash := sqlerrm like '%is taken Tue%';
      end;
      begin
        perform public.create_training_series(ACAD_A, 'RLS half clash', array[2]::smallint[], '17:00', v_tue, v_tue + 28, U10, 60, null, v_half, null);
      exception when others then v_half_clash := sqlerrm like '%is taken Tue%';
      end;
      -- hours: the pitch opens 16:00–18:30 on Tuesdays; 19:00 is refused on the half too (its parent's hours)
      insert into public.pitch_availability (academy_id, pitch_id, weekday, opens, closes) values (ACAD_A, v_pitch, 2, '16:00', '18:30');
      begin
        perform public.create_training_series(ACAD_A, 'RLS late', array[2]::smallint[], '19:00', v_tue, v_tue + 28, U10, 60, null, v_half, null);
      exception when others then v_hours := sqlerrm like '%not open then on a Tuesday%';
      end;
      -- a session elsewhere the same evening, not at this ground
      perform public.create_training_series(ACAD_A, 'RLS elsewhere', array[2]::smallint[], '17:00', v_tue, v_tue + 28, U10, 60, null, null, 'RLS Other Ground');
      v_closed := public.close_ground(ACAD_A, v_venue, v_tue, 'wet_weather', 'rls');
      select count(*) into v_other_left from public.events e where e.title = 'RLS elsewhere' and e.cancelled_at is null;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        perform public.set_training_slot((v_s1->>'series_id')::uuid, v_half);
      exception when others then v_parent_refused := true;
      end;
      execute 'reset role';
      r203 := case when (v_s1->>'created')::int >= 4 and v_s1->>'pitch' = 'Pitch 1'
                    and v_clash and v_half_clash and v_hours
                    and (v_closed->>'sessions')::int = 1 and v_other_left >= 4
                    and v_parent_refused then 'PASS'
                   else 'FAIL (series '||coalesce(v_s1::text,'null')||'; clash '||v_clash||'; half '||v_half_clash||'; hours '||v_hours
                        ||'; closed '||coalesce(v_closed::text,'null')||'; elsewhere left '||v_other_left||'; parent refused '||v_parent_refused||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r203 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (203, 'a training slot is refused on a taken pitch, on its half, and outside the pitch''s hours; a parent sets none; closing a ground calls off that ground''s sessions that day and no other''s', r203);
  end;

  -- 0251. Game day: MiniRoos keep no score in any reader; a recorded result
  -- reaches the squad's chat; the team sheet is asked for the evening
  -- before; the Saturday view is the club's runners' and not a parent's.
  -- Rolled back on purpose.
  declare
    U8  constant uuid := '00000000-0000-0000-0000-0000000d0008';
    U12 constant uuid := '00000000-0000-0000-0000-0000000d0012';
    v_tz text; v_today date; v_e8 uuid; v_e12 uuid; v_tomorrow uuid;
    v_res8 int; v_res12 int; v_refused boolean := false; v_msg int; v_ar jsonb; v_shown8 text; v_shown12 text;
    v_sat jsonb; v_parent_sat jsonb; v_queued int; v_again int; v_res8_on int;
    r204 text := 'FAIL (never ran)';
  begin
    begin
      -- The demo club keeps MiniRoos scores (its U8 SPL results are part of the demo); the probe is of the default.
      update public.academies set miniroos_scores = false where id = ACAD_A;
      select coalesce(timezone, 'Australia/Sydney') into v_tz from public.academies where id = ACAD_A;
      v_today := (now() at time zone v_tz)::date;
      -- Two games this morning, played; one tomorrow for the sheet.
      insert into public.events (academy_id, team_id, type, title, opponent, starts_at, ends_at, venue, source)
      values (ACAD_A, U8, 'match', 'RLS U8 game', 'Rls Rovers', now() - interval '2 hours', now() - interval '1 hour', 'RLS Park', 'manual') returning id into v_e8;
      insert into public.events (academy_id, team_id, type, title, opponent, starts_at, ends_at, venue, source)
      values (ACAD_A, U12, 'match', 'RLS U12 game', 'Rls United', now() - interval '2 hours', now() - interval '1 hour', 'RLS Park', 'manual') returning id into v_e12;
      insert into public.events (academy_id, team_id, type, title, opponent, starts_at, ends_at, venue, source)
      values (ACAD_A, U12, 'match', 'RLS tomorrow', 'Rls City', ((v_today + 1)::timestamp + time '09:00') at time zone v_tz, ((v_today + 1)::timestamp + time '10:00') at time zone v_tz, 'RLS Park', 'import') returning id into v_tomorrow;
      update public.events set our_score = 2, their_score = 1 where id = v_e8; -- a score that got in somehow

      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_res8 from public.event_result(v_e8);
      begin
        perform public.set_event_result(v_e8, 3, 0, null, null);
      exception when others then v_refused := sqlerrm like '%MiniRoos%';
      end;
      perform public.set_event_result(v_e12, 3, 1, 'A good one', null);
      select count(*) into v_res12 from public.event_result(v_e12);
      select count(*) into v_msg from public.messages m join public.channels c on c.id = m.channel_id
       where c.team_id = U12 and c.type = 'team' and m.event_id = v_e12 and m.body like '🏁 Full time: 3–1%';
      v_ar := public.academy_results(ACAD_A);
      select x->>'scores_shown' into v_shown8 from jsonb_array_elements(v_ar) x where (x->>'team_id')::uuid = U8;
      select x->>'scores_shown' into v_shown12 from jsonb_array_elements(v_ar) x where (x->>'team_id')::uuid = U12;
      -- The day the two games above were played on: two hours ago, which
      -- between midnight and 2 am is yesterday (the check failed at 12:28 am, 1 Dec).
      v_sat := public.saturday_view(ACAD_A, ((now() - interval '2 hours') at time zone v_tz)::date);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_parent_sat := public.saturday_view(ACAD_A, ((now() - interval '2 hours') at time zone v_tz)::date);
      execute 'reset role';
      -- The sheet, the evening before: at six tonight, once.
      v_queued := public.queue_team_sheet_reminders((v_today::timestamp + time '18:00') at time zone v_tz);
      v_again := public.queue_team_sheet_reminders((v_today::timestamp + time '19:00') at time zone v_tz);
      -- The club turns MiniRoos scores on: the U8 result is readable.
      update public.academies set miniroos_scores = true where id = ACAD_A;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_res8_on from public.event_result(v_e8);
      execute 'reset role';
      r204 := case when v_res8 = 0 and v_refused and v_res12 = 1 and v_msg = 1
                    and v_shown8 = 'false' and v_shown12 = 'true'
                    and (v_sat->'counts'->>'games')::int >= 2
                    and exists (select 1 from jsonb_array_elements(v_sat->'games') g where (g->>'event_id')::uuid = v_e8 and (g->>'scores_shown')::boolean = false and g->>'ours' is null)
                    and exists (select 1 from jsonb_array_elements(v_sat->'games') g where (g->>'event_id')::uuid = v_e12 and (g->>'ours')::int = 3 and (g->>'finished')::boolean)
                    and v_parent_sat is null
                    and v_queued >= 1 and v_again = 0
                    and exists (select 1 from public.notification_queue n where n.kind = 'team_sheet_due' and (n.payload->>'event_id')::uuid = v_tomorrow and n.body like '%Dribl%')
                    and v_res8_on = 1 then 'PASS'
                   else 'FAIL (u8 result rows '||v_res8||', refused '||v_refused||', u12 rows '||v_res12||', chat '||v_msg
                        ||', shown8 '||coalesce(v_shown8,'null')||', shown12 '||coalesce(v_shown12,'null')
                        ||', saturday '||coalesce(left(v_sat::text, 160),'null')||', parent '||coalesce(v_parent_sat::text,'null')
                        ||', queued '||v_queued||'/'||v_again||', u8 on '||v_res8_on||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r204 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (204, 'MiniRoos keep no score in any reader until the club turns scores on; a result reaches the squad''s chat; the team sheet is asked for once the evening before; the Saturday view is the runners'' and not a parent''s', r204);
  end;

  -- 0252. Volunteers: a ground's day with its jobs, seen from every game
  -- there; a squad's duties rostered by turns; a swap asked for in the chat;
  -- the coordinator's gaps are the runners' and not a parent's. Rolled back.
  declare
    U12 constant uuid := '00000000-0000-0000-0000-0000000d0012';
    v_tz text; v_sat date; v_venue uuid; v_day uuid; v_day2 uuid; v_game uuid; v_helpers jsonb; v_job uuid; v_took jsonb;
    v_duties jsonb; v_rostered jsonb; v_swap jsonb; v_msgs int; v_gaps jsonb; v_parent_gaps jsonb; v_queued int; v_again int;
    v_parent_take boolean := false;
    r205 text := 'FAIL (never ran)';
  begin
    begin
      select coalesce(timezone, 'Australia/Sydney') into v_tz from public.academies where id = ACAD_A;
      v_sat := (now() at time zone v_tz)::date + ((6 - extract(dow from (now() at time zone v_tz))::integer + 7) % 7) + 7; -- a Saturday, a week or more out
      insert into public.venues (academy_id, name) values (ACAD_A, 'RLS Rosters Park') returning id into v_venue;
      insert into public.events (academy_id, team_id, type, title, opponent, starts_at, ends_at, venue, venue_id, source)
      values (ACAD_A, U12, 'match', 'RLS U12 v Rovers', 'Rls Rovers', (v_sat::timestamp + time '09:00') at time zone v_tz, (v_sat::timestamp + time '10:00') at time zone v_tz, 'RLS Rosters Park', v_venue, 'manual')
      returning id into v_game;

      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_day := public.create_ground_day(ACAD_A, v_venue, v_sat);
      v_day2 := public.create_ground_day(ACAD_A, v_venue, v_sat);
      v_helpers := public.event_helpers(v_game);
      v_job := (v_helpers->'ground'->'jobs'->0->>'id')::uuid;
      perform public.set_team_duties(U12, array['Oranges', 'Linesperson']);
      v_rostered := public.roster_team_duties(U12, 3);
      v_duties := public.event_duties(v_game);
      v_swap := public.request_duty_swap((v_duties->'duties'->0->>'id')::uuid, 'away that weekend');
      select count(*) into v_msgs from public.messages m join public.channels c on c.id = m.channel_id
       where c.team_id = U12 and c.type = 'team' and m.event_id = v_game and m.body like '%can''t do Oranges%';
      v_gaps := public.volunteer_gaps(ACAD_A);
      execute 'reset role';
      -- A parent of another squad: helps at the ground, takes no duty, reads no gaps.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_took := public.help_with(v_job);
      begin
        perform public.take_duty((v_duties->'duties'->0->>'id')::uuid);
      exception when others then v_parent_take := true;
      end;
      v_parent_gaps := public.volunteer_gaps(ACAD_A);
      execute 'reset role';
      v_queued := public.queue_duty_reminders(((v_sat - 1)::timestamp + time '18:00') at time zone v_tz);
      v_again := public.queue_duty_reminders(((v_sat - 1)::timestamp + time '19:00') at time zone v_tz);
      r205 := case when v_day = v_day2 and v_job is not null and jsonb_array_length(v_helpers->'ground'->'jobs') = 5
                    and (v_rostered->>'assigned')::int = 2 * (v_rostered->>'games')::int and (v_rostered->>'games')::int >= 1 and jsonb_array_length(v_duties->'duties') = 2
                    and (v_duties->'duties'->0->>'player_id') <> (v_duties->'duties'->1->>'player_id')
                    and (select x->>'requested_swap_at' from jsonb_array_elements(coalesce(v_swap->'duties', '[]'::jsonb)) x where x->>'id' = v_duties->'duties'->0->>'id') is not null and v_msgs = 1
                    and jsonb_array_length(v_gaps->'ground_days') >= 1 and (v_gaps->'ground_days'->0->>'open')::int = 9
                    and (v_took->'jobs'->0->'helpers'->0->>'me')::boolean
                    and v_parent_take and v_parent_gaps is null
                    and v_queued >= 0 and v_again = 0 then 'PASS'
                   else 'FAIL (day '||coalesce(v_day::text,'null')||'/'||coalesce(v_day2::text,'null')||'; ground jobs '||coalesce(jsonb_array_length(v_helpers->'ground'->'jobs')::text,'none')
                        ||'; rostered '||coalesce(v_rostered::text,'null')||'; duties '||coalesce(left(v_duties::text,120),'null')
                        ||'; swap '||coalesce((select x->>'requested_swap_at' from jsonb_array_elements(coalesce(v_swap->'duties', '[]'::jsonb)) x where x->>'id' = v_duties->'duties'->0->>'id'),'null')||'; msgs '||v_msgs
                        ||'; gaps '||coalesce(left(v_gaps::text,120),'null')||'; took '||coalesce(left(v_took::text,80),'null')
                        ||'; parent take refused '||v_parent_take||'; parent gaps '||coalesce(v_parent_gaps::text,'null')||'; queued '||v_queued||'/'||v_again||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r205 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (205, 'a ground''s day is made once with its jobs and seen from every game there; a squad''s duties are rostered by turns, a swap is asked for in the chat; a parent helps at the ground, takes no duty and reads no gaps; the duty reminder goes once', r205);
  end;

  -- 0253. Safety: an accreditation is recorded by the staff for someone else,
  -- read by the staff and its owner, warned of thirty days out to both;
  -- an incident is filed from the ground, read by the welfare people and
  -- the filer, told to the welfare people at once. Rolled back.
  declare
    U12 constant uuid := '00000000-0000-0000-0000-0000000d0012';
    LEO constant uuid := '00000000-0000-0000-0000-0000000e0001';
    v_acc uuid; v_self_refused boolean := false; v_board jsonb; v_parent_board jsonb; v_own int; v_warned int; v_again int;
    v_mine_warning int; v_game uuid; v_inc uuid; v_parent_refused boolean := false; v_parent_sees int; v_filer_sees int; v_told int;
    v_welfare int;
    r206 text := 'FAIL (never ran)';
  begin
    begin
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_acc := public.record_accreditation(ACAD_A, MARCUS, 'RLS Foundation of Football', current_date + 20, 'FFA-RLS-1', null);
      begin
        perform public.record_accreditation(ACAD_A, COACH, 'RLS own certificate', current_date + 400, null, null);
      exception when others then v_self_refused := true;
      end;
      v_board := public.accreditation_board(ACAD_A);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_parent_board := public.accreditation_board(ACAD_A);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_own from public.staff_accreditations where id = v_acc;
      execute 'reset role';
      v_warned := public.queue_accreditation_warnings();
      v_again := public.queue_accreditation_warnings();
      select count(*) into v_mine_warning from public.notification_queue n
       where n.kind = 'accreditation_expiring' and n.profile_id = MARCUS and (n.payload->>'accreditation_id')::uuid = v_acc and n.title like 'Your %';

      -- The incident, from a game this morning.
      insert into public.events (academy_id, team_id, type, title, opponent, starts_at, ends_at, venue, source)
      values (ACAD_A, U12, 'match', 'RLS U12 game', 'Rls Rovers', now() - interval '2 hours', now() - interval '1 hour', 'RLS Park', 'manual') returning id into v_game;
      select count(*) into v_welfare from app_private.welfare_people(ACAD_A) w where w.profile_id <> COACH;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        perform public.file_incident_report(ACAD_A, 'rls parent filing', v_game, LEO, null, null, null, false, false);
      exception when others then v_parent_refused := true;
      end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_inc := public.file_incident_report(ACAD_A, 'Twisted ankle in the second half', v_game, LEO, null, null, 'Ice, elevated, walked off', false, true);
      select count(*) into v_filer_sees from public.incident_reports where id = v_inc;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_parent_sees from public.incident_reports where id = v_inc;
      execute 'reset role';
      select count(*) into v_told from public.notification_queue n
       where n.kind = 'report_filed' and n.payload->>'report' = 'incident_reports' and (n.payload->>'id')::uuid = v_inc;
      r206 := case when v_acc is not null and v_self_refused
                    and exists (select 1 from jsonb_array_elements(v_board) as acc_row(acc) where (acc->>'profile_id')::uuid = MARCUS and acc->'accreditations'->0->>'state' = 'expiring')
                    and v_parent_board is null and v_own = 1
                    and v_warned >= 2 and v_again = 0 and v_mine_warning = 1
                    and v_parent_refused and v_inc is not null and v_filer_sees = 1 and v_parent_sees = 0
                    and v_told = v_welfare then 'PASS'
                   else 'FAIL (acc '||coalesce(v_acc::text,'null')||', self refused '||v_self_refused||', board '||coalesce(left(v_board::text,120),'null')
                        ||', parent board '||coalesce(v_parent_board::text,'null')||', own '||v_own||', warned '||v_warned||'/'||v_again||', mine '||v_mine_warning
                        ||'; parent refused '||v_parent_refused||', inc '||coalesce(v_inc::text,'null')||', filer '||v_filer_sees||', parent sees '||v_parent_sees
                        ||', told '||v_told||' of '||v_welfare||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r206 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (206, 'an accreditation is recorded by the staff for someone else, read by the staff and its owner, never a parent, and warned of to both thirty days out, once; an incident is filed from the ground by a coach, never a parent, read by the filer and told to the welfare people at once', r206);
  end;

  -- 0254. In club mode a new age-group channel is notices from birth, and a
  -- club born in club mode gets "Club Notices" for its club-wide channel;
  -- out of club mode an age group's channel is open, as 0005 made it.
  -- Rolled back.
  declare
    v_ch uuid; v_mode text; v_ch2 uuid; v_mode2 text; v_club uuid := gen_random_uuid(); v_wide uuid; v_wide_name text; v_wide_mode text;
    r207 text := 'FAIL (never ran)';
  begin
    begin
      update public.academies set club_mode = true where id = ACAD_A;
      v_ch := public.ensure_system_channel(ACAD_A, 'age_group', 'U99');
      select posting_mode::text into v_mode from public.channels where id = v_ch;
      update public.academies set club_mode = false where id = ACAD_B;
      v_ch2 := public.ensure_system_channel(ACAD_B, 'age_group', 'U99');
      select posting_mode::text into v_mode2 from public.channels where id = v_ch2;
      insert into public.academies (id, name, slug, type, club_mode) values (v_club, 'RLS Club Mode FC', 'rls-club-mode-fc', 'club', true);
      v_wide := public.ensure_system_channel(v_club, 'academy_wide');
      select name, posting_mode::text into v_wide_name, v_wide_mode from public.channels where id = v_wide;
      r207 := case when v_mode = 'hosts_only' and v_mode2 = 'open' and v_wide_name = 'Club Notices' and v_wide_mode = 'hosts_only' then 'PASS'
                   else 'FAIL (club mode age group '||coalesce(v_mode,'null')||', open club '||coalesce(v_mode2,'null')
                        ||', born in club mode '||coalesce(v_wide_name,'null')||'/'||coalesce(v_wide_mode,'null')||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r207 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (207, 'in club mode a new age-group channel is notices from birth and a club born in club mode gets Club Notices; out of club mode an age group''s channel is open', r207);
  end;

  -- 0256. Role requests: a parent asks to coach the U12 and to be Treasurer;
  -- pending opens nothing; the U8 coordinator decides neither (outside
  -- their group; a committee seat); the owner cannot approve the coach
  -- without a check ("waiting on WWCC"), records one, approves — and the
  -- parent coaches the U12; the owner approves the Treasurer's seat; a
  -- volunteer request for the U8 is the coordinator's to approve; the log
  -- and the queue have every step. Rolled back.
  declare
    U12 constant uuid := '00000000-0000-0000-0000-0000000d0012';
    v_u8 uuid; v_req uuid; v_req2 uuid; v_req3 uuid;
    v_coach_before boolean; v_grid_refused boolean := false; v_own int;
    v_coord_refused boolean := false; v_coord_committee_refused boolean := false; v_coord_list jsonb;
    v_wwcc_refused boolean := false; v_wwcc_msg text; v_list jsonb;
    v_approved jsonb; v_coach_after boolean; v_tm int; v_treasurer boolean; v_vol jsonb; v_vol_role int;
    v_log int; v_told_parent int; v_told_owner int; v_vol_waits boolean := false;
    r208 text := 'FAIL (never ran)';
  begin
    begin
      select t.id into v_u8 from public.teams t where t.academy_id = ACAD_A and t.age_group = 'U8' and t.status = 'active' order by t.name limit 1;
      -- The owner makes Marcus the U8 coordinator (he has a check).
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.grant_club_role(ACAD_A, MARCUS, 'coordinator', 'age_group', null, 'U8', null);
      execute 'reset role';
      -- The parent asks.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_req := public.request_role(ACAD_A, 'coach', array[U12], null, 'I did my Grassroots certificate last winter');
      v_req2 := public.request_role(ACAD_A, 'treasurer', '{}', null, null);
      v_req3 := public.request_role(ACAD_A, 'volunteer', array[v_u8], 'oranges and bibs', null);
      v_coach_before := app_private.is_team_coach(U12);
      begin
        if public.availability_grid(U12) is null then v_grid_refused := true; end if;
      exception when others then v_grid_refused := true;
      end;
      select count(*) into v_own from public.role_requests where profile_id = PARENT and status = 'pending';
      execute 'reset role';
      -- The coordinator: not the U12, not a committee seat; the U8 volunteer is theirs.
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        perform public.decide_role_request(v_req, true, null);
      exception when others then v_coord_refused := true;
      end;
      begin
        perform public.decide_role_request(v_req2, true, null);
      exception when others then v_coord_committee_refused := true;
      end;
      v_coord_list := public.role_requests_pending(ACAD_A);
      begin
        perform public.decide_role_request(v_req3, true, null);
      exception when others then v_vol_waits := sqlerrm like 'waiting on WWCC%';
      end;
      execute 'reset role';
      -- The owner: no check, no coach; then a check, then the coach.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        perform public.decide_role_request(v_req, true, null);
      exception when others then v_wwcc_refused := true; v_wwcc_msg := sqlerrm;
      end;
      v_list := public.role_requests_pending(ACAD_A);
      perform public.record_clearance(ACAD_A, PARENT, 'RLS208', 'cleared', current_date + 365);
      v_approved := public.decide_role_request(v_req, true, 'thank you');
      perform public.decide_role_request(v_req2, true, null);
      execute 'reset role';
      -- With the check on record, the coordinator says yes to the U8 volunteer.
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_vol := public.decide_role_request(v_req3, true, 'welcome');
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_coach_after := app_private.is_team_coach(U12);
      execute 'reset role';
      select exists (select 1 from public.club_roles r where r.academy_id = ACAD_A and r.profile_id = PARENT and r.role = 'treasurer') into v_treasurer;
      select count(*) into v_tm from public.team_members tm where tm.team_id = U12 and tm.profile_id = PARENT and tm.role = 'coach';
      select count(*) into v_vol_role from public.club_roles r where r.academy_id = ACAD_A and r.profile_id = PARENT and r.role = 'volunteer' and r.team_id = v_u8;
      select count(*) into v_log from public.activity_log l
       where l.academy_id = ACAD_A and l.subject_kind = 'role_request' and l.subject_id = v_req and l.action in ('role_request.made', 'role_request.approved');
      select count(*) into v_told_parent from public.notification_queue n where n.kind = 'role_decided' and n.profile_id = PARENT and (n.payload->>'role_request_id')::uuid = v_req;
      select count(*) into v_told_owner from public.notification_queue n where n.kind = 'role_request' and n.profile_id = COACH and (n.payload->>'role_request_id')::uuid = v_req;
      r208 := case when v_req is not null and v_req2 is not null and v_req3 is not null
                    and not v_coach_before and v_grid_refused and v_own = 3
                    and v_coord_refused and v_coord_committee_refused
                    and jsonb_array_length(v_coord_list) = 1 and v_coord_list->0->>'id' = v_req3::text
                    and v_vol_waits and v_vol->>'status' = 'approved' and v_vol_role = 1
                    and v_wwcc_refused and v_wwcc_msg like 'waiting on WWCC%'
                    and exists (select 1 from jsonb_array_elements(v_list) x where x->>'id' = v_req::text and (x->>'needs_check')::boolean and not (x->>'has_check')::boolean)
                    and v_approved->>'status' = 'approved' and v_coach_after and v_tm = 1 and v_treasurer
                    and v_log = 2 and v_told_parent = 1 and v_told_owner = 1 then 'PASS'
                   else 'FAIL (reqs '||coalesce(v_req::text,'null')||'/'||coalesce(v_req2::text,'null')||'/'||coalesce(v_req3::text,'null')
                        ||'; coach before '||v_coach_before||', grid refused '||v_grid_refused||', own '||v_own
                        ||'; coord refused '||v_coord_refused||'/'||v_coord_committee_refused||', coord list '||coalesce(left(v_coord_list::text,160),'null')
                        ||'; vol waits '||v_vol_waits||', vol '||coalesce(v_vol::text,'null')||' role '||v_vol_role
                        ||'; wwcc refused '||v_wwcc_refused||' ('||coalesce(left(v_wwcc_msg,40),'')||'), list '||coalesce(left(v_list::text,160),'null')
                        ||'; approved '||coalesce(v_approved::text,'null')||', coach after '||v_coach_after||', tm '||v_tm||', treasurer '||v_treasurer
                        ||'; log '||v_log||', told parent '||v_told_parent||', told owner '||v_told_owner||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r208 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (208, 'a role request opens nothing while pending; a coordinator decides inside their group only and never a committee seat; a coach, and a volunteer with a children''s squad, need a check first ("waiting on WWCC"), then are; the owner seats a Treasurer; every step logged and told', r208);
  end;

  -- 0257. Bans: a parent cannot ban; the owner bans the U8 parent for a week
  -- and the U12 player Leo; the parent answers no training and posts nothing
  -- (the gate says no and the table refuses); Leo is ineligible for the
  -- league's sheet and refused from the club's lineup; a spectator is banned
  -- by name; the parent reads their own ban and nobody else's; lifted, the
  -- parent answers again; the log and the queue have it. Rolled back.
  declare
    U12 constant uuid := '00000000-0000-0000-0000-0000000d0012';
    LEO constant uuid := '00000000-0000-0000-0000-0000000e0001';
    v_u8 uuid; v_chan uuid; v_ev uuid; v_game uuid; v_entry uuid; v_fx uuid; v_u12coach uuid;
    v_ban uuid; v_ban2 uuid; v_ban3 uuid; v_parent_refused boolean := false;
    v_rsvp_refused boolean := false; v_rsvp_msg text; v_post boolean; v_msg_refused boolean := false;
    v_why text; v_lineup_refused boolean := false; v_lineup_msg text; v_mine int; v_list jsonb;
    v_after boolean := false; v_log int; v_told int;
    r209 text := 'FAIL (never ran)';
  begin
    begin
      select t.id into v_u8 from public.teams t where t.academy_id = ACAD_A and t.age_group = 'U8' and t.status = 'active'
        and exists (select 1 from public.team_members tm where tm.team_id = t.id and tm.profile_id = PARENT) order by t.name limit 1;
      select c.id into v_chan from public.channels c where c.team_id = v_u8 and c.type = 'team' limit 1;
      insert into public.events (academy_id, team_id, type, title, starts_at, ends_at, source)
      values (ACAD_A, v_u8, 'training', 'RLS ban training', now() + interval '2 days', now() + interval '2 days 1 hour', 'manual') returning id into v_ev;
      -- Leo is a U8: his own squad's game for the lineup, the U12's entry for the league's sheet.
      insert into public.events (academy_id, team_id, type, title, opponent, starts_at, ends_at, source)
      values (ACAD_A, v_u8, 'match', 'RLS ban game', 'Rls Rovers', now() + interval '3 days', now() + interval '3 days 1 hour', 'manual') returning id into v_game;
      select e.id into v_entry from public.competition_entries e where e.academy_id = ACAD_A and e.team_id = U12 limit 1;
      select f.id into v_fx from public.fixtures f where v_entry is not null and (f.home_entry_id = v_entry or f.away_entry_id = v_entry) limit 1;
      select tm.profile_id into v_u12coach from public.team_members tm where tm.team_id = v_u8 and tm.role = 'coach' limit 1;

      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        perform public.ban_person(ACAD_A, 'rls parent banning', COACH);
      exception when others then v_parent_refused := true;
      end;
      execute 'reset role';

      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_ban := public.ban_person(ACAD_A, 'Abuse of the referee at the U8s', PARENT, null, null, current_date + 7, 'RLS');
      v_ban2 := public.ban_person(ACAD_A, 'RLS: a player ban', null, LEO, null, current_date + 7, null);
      v_ban3 := public.ban_person(ACAD_A, 'RLS: a spectator', null, null, 'A Spectator In A Blue Cap', null, null);
      v_list := public.bans_list(ACAD_A);
      execute 'reset role';

      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        insert into public.event_rsvps (academy_id, event_id, profile_id, status) values (ACAD_A, v_ev, PARENT, 'yes');
      exception when others then v_rsvp_refused := true; v_rsvp_msg := sqlerrm;
      end;
      v_post := public.can_post_in_channel(v_chan);
      begin
        insert into public.messages (academy_id, channel_id, sender_id, body) values (ACAD_A, v_chan, PARENT, 'rls banned post');
      exception when others then v_msg_refused := true;
      end;
      select count(*) into v_mine from public.bans;
      execute 'reset role';

      v_why := case when v_entry is not null then app_private.ineligibility(v_entry, LEO, current_date, v_fx) else 'no entry: is banned (untested)' end;
      perform set_config('request.jwt.claims', json_build_object('sub',coalesce(v_u12coach, COACH),'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        perform public.set_lineup(v_game, jsonb_build_array(jsonb_build_object('player_id', LEO)), null, null);
      exception when others then v_lineup_refused := true; v_lineup_msg := sqlerrm;
      end;
      execute 'reset role';

      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.lift_ban(v_ban, 'RLS: apologised');
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        insert into public.event_rsvps (academy_id, event_id, profile_id, status) values (ACAD_A, v_ev, PARENT, 'yes');
        v_after := true;
      exception when others then v_after := false;
      end;
      execute 'reset role';
      select count(*) into v_log from public.activity_log l where l.academy_id = ACAD_A and l.subject_kind = 'ban' and l.action in ('ban.issued', 'ban.lifted');
      select count(*) into v_told from public.notification_queue n where n.kind = 'ban' and n.profile_id = PARENT and (n.payload->>'ban_id')::uuid = v_ban;

      r209 := case when v_u8 is not null and v_chan is not null and v_parent_refused
                    and v_ban is not null and v_ban2 is not null and v_ban3 is not null
                    and v_rsvp_refused and v_rsvp_msg like 'no answer while banned until%'
                    and v_post = false and v_msg_refused
                    and v_why like '% is banned until %' and v_lineup_refused and v_lineup_msg like '% is banned%'
                    and v_mine = 2 and jsonb_array_length(v_list) >= 3
                    and v_after and v_log = 4 and v_told = 2 then 'PASS'
                   else 'FAIL (u8 '||coalesce(v_u8::text,'null')||', chan '||coalesce(v_chan::text,'null')||', parent refused '||v_parent_refused
                        ||'; bans '||coalesce(v_ban::text,'null')||'/'||coalesce(v_ban2::text,'null')||'/'||coalesce(v_ban3::text,'null')
                        ||'; rsvp refused '||v_rsvp_refused||' ('||coalesce(left(v_rsvp_msg,60),'')||'), post '||coalesce(v_post::text,'null')||', msg refused '||v_msg_refused
                        ||'; why '||coalesce(v_why,'null')||'; lineup refused '||v_lineup_refused||' ('||coalesce(left(v_lineup_msg,60),'')||')'
                        ||'; mine '||v_mine||', list '||coalesce(jsonb_array_length(v_list)::text,'null')
                        ||'; after '||v_after||', log '||v_log||', told '||v_told||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r209 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (209, 'a ban by the club: a parent cannot ban; the banned parent answers no training and posts nothing; a banned player is ineligible for the league''s sheet and refused from the lineup; a spectator is banned by name; the parent reads their own ban and their child''s, not the spectator''s; lifted, they answer again; logged and told', r209);
  end;

  -- 0258. Blue cards: a league of NRIFA's own, a game with the U8s' sheet
  -- in; a blue is refused while the league does not use them, refused
  -- without a minute once it does, recorded with one; the report counts it
  -- and carries the rule; the organiser's switch off refuses again.
  -- Rolled back.
  declare
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    v_comp uuid; v_home uuid; v_away uuid; v_fx uuid; v_kid uuid; v_ev uuid;
    v_off_refused boolean := false; v_off_msg text; v_no_minute boolean := false; v_report jsonb; v_view jsonb; v_switch_refused boolean := false;
    r210 text := 'FAIL (never ran)';
  begin
    begin
      insert into public.competitions (organiser_id, name, type, season, status, mode, visibility, created_by)
      values (ACAD_A, 'RLS Blue Gala', 'season', '2026', 'active', 'managed', 'participants', COACH) returning id into v_comp;
      insert into public.competition_clubs (competition_id, academy_id, status, joined_at) values (v_comp, ACAD_A, 'active', now()), (v_comp, ACAD_B, 'active', now());
      insert into public.competition_entries (competition_id, academy_id, team_id, display_name, division) values (v_comp, ACAD_A, U8, 'NRIFA U8', 'U8') returning id into v_home;
      insert into public.competition_entries (competition_id, academy_id, display_name, division) values (v_comp, ACAD_B, 'Ravens U8', 'U8') returning id into v_away;
      insert into public.fixtures (competition_id, division, round, home_entry_id, away_entry_id, starts_at, status, stage)
      values (v_comp, 'U8', 'Round 1', v_home, v_away, now() + interval '2 days', 'scheduled', 'group') returning id into v_fx;

      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.seed_entry_squad(v_home);
      select s.player_id into v_kid from public.entry_squads s where s.entry_id = v_home order by s.player_id limit 1;
      perform public.submit_match_sheet(v_fx, v_home,
        (select jsonb_agg(jsonb_build_object('player_id', q.player_id, 'number', q.n, 'starting', true))
           from (select s.player_id, row_number() over (order by s.player_id) as n from public.entry_squads s where s.entry_id = v_home) q));
      begin
        perform public.record_match_event(v_fx, v_home, 'blue', v_kid, 23, null, null);
      exception when others then v_off_refused := true; v_off_msg := sqlerrm;
      end;
      insert into public.competition_discipline_rules (competition_id, blue_cards, blue_minutes) values (v_comp, true, 10)
      on conflict (competition_id) do update set blue_cards = true, blue_minutes = 10;
      begin
        perform public.record_match_event(v_fx, v_home, 'blue', v_kid, null, null, null);
      exception when others then v_no_minute := true;
      end;
      v_ev := public.record_match_event(v_fx, v_home, 'blue', v_kid, 23, null, null);
      v_report := public.discipline_report(v_comp);
      v_view := public.match_sheet_view(v_fx);
      execute 'reset role';
      -- The organiser's switch off: no blue cards anywhere in its leagues.
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'discipline';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        perform public.record_match_event(v_fx, v_home, 'blue', v_kid, 40, null, null);
      exception when others then v_switch_refused := true;
      end;
      execute 'reset role';

      r210 := case when v_kid is not null and v_off_refused and v_off_msg like '%does not use blue cards%'
                    and v_no_minute and v_ev is not null
                    and (v_report->'rules'->>'blue_cards')::boolean and (v_report->'rules'->>'blue_minutes')::int = 10
                    and exists (select 1 from jsonb_array_elements(v_report->'players') p where (p->>'player_id')::uuid = v_kid and (p->>'blues')::int = 1)
                    and exists (select 1 from jsonb_array_elements(v_view->'events') e where e->>'kind' = 'blue' and (e->>'minute')::int = 23)
                    and v_switch_refused then 'PASS'
                   else 'FAIL (kid '||coalesce(v_kid::text,'null')||'; off refused '||v_off_refused||' ('||coalesce(left(v_off_msg,50),'')||'), no minute '||v_no_minute
                        ||', ev '||coalesce(v_ev::text,'null')||'; rules '||coalesce(left((v_report->'rules')::text,120),'null')
                        ||'; players '||coalesce(left((v_report->'players')::text,160),'null')
                        ||'; events '||coalesce(left((v_view->'events')::text,120),'null')||'; switch refused '||v_switch_refused||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r210 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (210, 'blue cards: refused where the league does not use them, refused without the minute, recorded with it, counted by the report with the rule carried, and refused again with the organiser''s switch off', r210);
  end;

  -- 0259. The registrations export: a parent is refused; the owner reads
  -- the request with its answers and the program's questions; the program
  -- filter keeps to one program. Rolled back.
  declare
    v_prog uuid; v_prog2 uuid; v_req uuid; v_parent_refused boolean := false; v_all int; v_one int; v_row record;
    r211 text := 'FAIL (never ran)';
  begin
    begin
      insert into public.programs (academy_id, name, kind, status, season, created_by, questions)
      values (ACAD_A, 'RLS Export Camp', 'camp', 'open', '2026', COACH,
              '[{"id":"school","label":"Which school?","type":"text"},{"id":"swim","label":"Can they swim?","type":"yesno"}]'::jsonb)
      returning id into v_prog;
      insert into public.programs (academy_id, name, kind, status, season, created_by)
      values (ACAD_A, 'RLS Export Other', 'camp', 'open', '2026', COACH) returning id into v_prog2;
      insert into public.registration_requests (academy_id, program_id, guardian_name, guardian_phone, child_name, child_dob, answers, consents, secret_hash, expires_at)
      values (ACAD_A, v_prog, 'RLS Guardian', '+61400009901', 'RLS Export Child', '2017-03-03',
              '{"school":"Summer Hill PS","swim":true}'::jsonb, '[{"id":"code_of_conduct","accepted_at":"2026-11-11T00:00:00Z"}]'::jsonb, 'rls', now() + interval '7 days')
      returning id into v_req;
      insert into public.registration_requests (academy_id, program_id, guardian_name, child_name, child_dob, secret_hash, expires_at)
      values (ACAD_A, v_prog2, 'RLS Guardian Two', 'RLS Export Other Child', '2016-04-04', 'rls2', now() + interval '7 days');

      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        perform * from public.registrations_export(ACAD_A, null);
      exception when others then v_parent_refused := true;
      end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_all from public.registrations_export(ACAD_A, null) e where e.child_name like 'RLS Export %';
      select count(*) into v_one from public.registrations_export(ACAD_A, v_prog) e;
      select * into v_row from public.registrations_export(ACAD_A, v_prog) e where e.request_id = v_req;
      execute 'reset role';

      r211 := case when v_parent_refused and v_all = 2 and v_one = 1
                    and v_row.answers->>'school' = 'Summer Hill PS' and (v_row.answers->>'swim')::boolean
                    and jsonb_array_length(v_row.questions) = 2 and v_row.questions->0->>'label' = 'Which school?'
                    and v_row.guardian_phone = '+61400009901' and v_row.program_name = 'RLS Export Camp'
                    and v_row.consents->0->>'id' = 'code_of_conduct' then 'PASS'
                   else 'FAIL (parent refused '||v_parent_refused||', all '||v_all||', one '||v_one
                        ||', answers '||coalesce(v_row.answers::text,'null')||', questions '||coalesce(left(v_row.questions::text,80),'null')
                        ||', phone '||coalesce(v_row.guardian_phone,'null')||', program '||coalesce(v_row.program_name,'null')||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r211 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (211, 'the registrations export: a parent refused; the owner reads each request with its answers, consents and the program''s questions; one program at a time when asked', r211);
  end;

  -- 0260. The ladder breakdown: a league of NRIFA's own with a win, a loss
  -- by forfeit and a deduction; the breakdown's games, adjustment and total
  -- agree with the ladder row; a stranger gets nothing; the public door
  -- answers for a published competition and names no one; the organiser's
  -- switch off closes both doors. Rolled back.
  declare
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    v_comp uuid; v_home uuid; v_away uuid; v_fx1 uuid; v_fx2 uuid;
    v_bd jsonb; v_ladder_pts integer; v_stranger jsonb; v_public jsonb; v_switch jsonb; v_off jsonb; v_off_public jsonb;
    r212 text := 'FAIL (never ran)';
  begin
    begin
      insert into public.competitions (organiser_id, name, type, season, status, mode, visibility, created_by)
      values (ACAD_A, 'RLS Ladder Gala', 'season', '2026', 'active', 'managed', 'participants', COACH) returning id into v_comp;
      -- Only NRIFA is in this competition; the other side is an unclaimed entry,
      -- so the outsider (another club's member) is a stranger to it.
      insert into public.competition_clubs (competition_id, academy_id, status, joined_at) values (v_comp, ACAD_A, 'active', now());
      insert into public.competition_entries (competition_id, academy_id, team_id, display_name, division) values (v_comp, ACAD_A, U8, 'NRIFA U8', 'U8') returning id into v_home;
      insert into public.competition_entries (competition_id, display_name, division) values (v_comp, 'Ravens U8', 'U8') returning id into v_away;
      insert into public.fixtures (competition_id, division, round, home_entry_id, away_entry_id, starts_at, status, stage, home_score, away_score)
      values (v_comp, 'U8', 'Round 1', v_home, v_away, now() - interval '14 days', 'final', 'group', 3, 1) returning id into v_fx1;
      insert into public.fixtures (competition_id, division, round, home_entry_id, away_entry_id, starts_at, status, stage, home_score, away_score)
      values (v_comp, 'U8', 'Round 2', v_away, v_home, now() - interval '7 days', 'forfeit', 'group', 3, 0) returning id into v_fx2;
      insert into public.ladder_adjustments (competition_id, division, entry_id, points, reason, made_by)
      values (v_comp, 'U8', v_home, -3, 'RLS: an ineligible player in Round 1', COACH);

      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_bd := public.competition_ladder_breakdown(v_comp, 'U8', v_home);
      select l.points into v_ladder_pts from public.competition_ladder(v_comp, 'U8') l where l.entry_id = v_home;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_stranger := public.competition_ladder_breakdown(v_comp, 'U8', v_home);
      execute 'reset role';
      -- Published, the competition is everyone's to read — the public door opens.
      update public.competitions set public_slug = 'rls-ladder-gala', published_at = now() where id = v_comp;
      perform set_config('request.jwt.claims', '{"role":"anon"}', true);
      execute 'set local role anon';
      v_public := public.public_ladder_breakdown('rls-ladder-gala', v_home);
      v_switch := public.public_switches('rls-ladder-gala');
      execute 'reset role';
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'ladder_breakdown';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_off := public.competition_ladder_breakdown(v_comp, 'U8', v_home);
      execute 'reset role';
      perform set_config('request.jwt.claims', '{"role":"anon"}', true);
      execute 'set local role anon';
      v_off_public := public.public_ladder_breakdown('rls-ladder-gala', v_home);
      execute 'reset role';

      r212 := case when v_bd is not null
                    and jsonb_array_length(v_bd->'games') = 2
                    and (v_bd->'games'->0->>'result') = 'W' and (v_bd->'games'->0->>'points')::int = 3 and not (v_bd->'games'->0->>'forfeit')::boolean
                    and (v_bd->'games'->1->>'result') = 'L' and (v_bd->'games'->1->>'forfeit')::boolean and (v_bd->'games'->1->>'opponent') = 'Ravens U8'
                    and (v_bd->'totals'->>'from_games')::int = 3 and (v_bd->'totals'->>'from_adjustments')::int = -3 and (v_bd->'totals'->>'points')::int = 0
                    and v_ladder_pts = 0
                    and v_stranger is null
                    and v_public is not null and (v_public->'totals'->>'points')::int = 0 and v_public::text not like '%player_id%' and v_public::text not like '%full_name%'
                    and (v_switch->>'ladder_breakdown')::boolean
                    and v_off is null and v_off_public is null then 'PASS'
                   else 'FAIL (checks '||concat_ws(',',
                          (v_bd is not null)::text, (jsonb_array_length(v_bd->'games') = 2)::text,
                          ((v_bd->'games'->0->>'result') = 'W')::text, ((v_bd->'games'->0->>'points')::int = 3)::text, (not (v_bd->'games'->0->>'forfeit')::boolean)::text,
                          ((v_bd->'games'->1->>'result') = 'L')::text, ((v_bd->'games'->1->>'forfeit')::boolean)::text, ((v_bd->'games'->1->>'opponent') = 'Ravens U8')::text,
                          ((v_bd->'totals'->>'from_games')::int = 3)::text, ((v_bd->'totals'->>'from_adjustments')::int = -3)::text, ((v_bd->'totals'->>'points')::int = 0)::text,
                          (v_ladder_pts = 0)::text, (v_stranger is null)::text, (v_public is not null)::text, ((v_public->'totals'->>'points')::int = 0)::text,
                          (v_public::text not like '%player_id%')::text, (v_public::text not like '%full_name%')::text, ((v_switch->>'ladder_breakdown')::boolean)::text,
                          (v_off is null)::text, (v_off_public is null)::text)
                        ||'; bd '||coalesce(left(v_bd::text,120),'null')||'; ladder '||coalesce(v_ladder_pts::text,'null')
                        ||'; stranger '||coalesce(v_stranger::text,'null')||'; public '||coalesce(left(v_public::text,80),'null')
                        ||'; switch '||coalesce(v_switch::text,'null')||'; off '||coalesce(v_off::text,'null')||'/'||coalesce(v_off_public::text,'null')||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r212 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (212, 'the ladder breakdown: every game with its points, the forfeit named, the deduction with its reason, the total the ladder shows; a stranger gets nothing; the public door answers for a published competition and names no one; the organiser''s switch off closes both doors', r212);
  end;

  -- 0261. Team Creator: a captain asks to enter a team of their own (eight
  -- players, the fee split); the organiser accepts and a team with a join
  -- code appears in its own organisation; the join page names the team and
  -- the share; the parent whose mobile is on the request joins as an adult
  -- and is the captain — on the organiser's books as a player, on the squad,
  -- on the season squad, the team's manager — and the share is raised once
  -- as a fee per player; a child is refused; the switch off refuses a
  -- captain's request. Rolled back.
  declare
    v_comp uuid; v_req uuid; v_decision jsonb; v_code text; v_team uuid; v_entry uuid; v_phone text;
    v_page jsonb; v_join jsonb; v_hat boolean; v_player int; v_squad int; v_manager int; v_fee record; v_minor boolean := false; v_minor_msg text;
    v_off boolean := false; v_again jsonb;
    r213 text := 'FAIL (never ran)';
  begin
    begin
      insert into public.competitions (organiser_id, name, type, season, status, mode, visibility, created_by, public_slug, published_at, entries_open)
      values (ACAD_A, 'RLS Summer Sixes', 'season', '2026', 'active', 'managed', 'participants', COACH, 'rls-summer-sixes', now(), true) returning id into v_comp;
      insert into public.competition_fees (competition_id, division, fee_cents) values (v_comp, '', 24000);
      select p.phone into v_phone from public.profiles p where p.id = PARENT;
      -- The public form, as the route sends it (the service role): a captain.
      v_req := public.request_competition_entry('rls-summer-sixes', '', 'RLS Dad Bods', 'Open', 'Pat Parent', v_phone, null, null, 'rls-ip', true, 8, 'split');
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_decision := public.decide_entry_request(v_req, true, 'Open', null);
      execute 'reset role';
      v_code := v_decision->>'join_code';
      v_team := (v_decision->>'team_id')::uuid;
      v_entry := (v_decision->>'entry_id')::uuid;
      perform set_config('request.jwt.claims', '{"role":"anon"}', true);
      execute 'set local role anon';
      v_page := public.public_captain_team('rls-summer-sixes', v_code);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_join := public.join_captain_team(v_code, PARENT, 'Pat Parent', '1990-01-01');
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        perform public.join_captain_team(v_code, MARCUS, 'A Child', '2012-01-01');
      exception when others then v_minor := true; v_minor_msg := sqlerrm;
      end;
      execute 'reset role';
      select ('player' = any (m.roles)) and ('parent' = any (m.roles)) into v_hat from public.academy_members m where m.academy_id = ACAD_A and m.profile_id = PARENT;
      select count(*) into v_player from public.players pl where pl.team_id = v_team and pl.profile_id = PARENT;
      select count(*) into v_squad from public.entry_squads s where s.entry_id = v_entry;
      select count(*) into v_manager from public.club_roles r where r.academy_id = ACAD_A and r.profile_id = PARENT and r.role = 'team_manager' and r.team_id = v_team;
      select pr.amount_cents, pr.per_player, pr.team_id into v_fee from public.payment_requests pr where pr.competition_id = v_comp and pr.team_id = v_team;
      -- The switch off: no captain's request.
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'team_creator';
      begin
        perform public.request_competition_entry('rls-summer-sixes', '', 'RLS Second Team', 'Open', 'Someone', null, 'someone@squadroom.invalid', null, 'rls-ip', true, 6, 'captain');
      exception when others then v_off := true;
      end;
      perform set_config('request.jwt.claims', '{"role":"anon"}', true);
      execute 'set local role anon';
      v_again := public.public_captain_team('rls-summer-sixes', v_code);
      execute 'reset role';

      r213 := case when v_req is not null and v_decision->>'status' = 'accepted' and v_code ~ '^[A-Z2-9]{6}$' and v_team is not null
                    and exists (select 1 from public.teams t where t.id = v_team and t.academy_id = ACAD_A and t.name = 'RLS Dad Bods')
                    and v_page->>'team_name' = 'RLS Dad Bods' and (v_page->>'squad_size')::int = 8 and (v_page->>'share_cents')::int = 3000 and (v_page->>'members')::int = 0
                    and (v_join->>'captain')::boolean and v_join->>'join_code' = v_code
                    and v_hat and v_player = 1 and v_squad = 1 and v_manager = 1
                    and v_fee.amount_cents = 3000 and v_fee.per_player
                    and v_minor and v_minor_msg like '%adults%'
                    and v_off and v_again is null then 'PASS'
                   else 'FAIL (req '||coalesce(v_req::text,'null')||', decision '||coalesce(v_decision::text,'null')
                        ||'; page '||coalesce(v_page::text,'null')||'; join '||coalesce(v_join::text,'null')
                        ||'; hat '||coalesce(v_hat::text,'null')||', player '||v_player||', squad '||v_squad||', manager '||v_manager
                        ||'; fee '||coalesce(v_fee.amount_cents::text,'null')||'/'||coalesce(v_fee.per_player::text,'null')
                        ||'; minor '||v_minor||' ('||coalesce(left(v_minor_msg,50),'')||'); off '||v_off||', again '||coalesce(v_again::text,'null')||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r213 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (213, 'Team Creator: a captain''s request, accepted into a team with a join code in the organiser''s organisation; the join page names the team and the share; the request''s contact joins as an adult and is the captain, on the books, the squad and the season squad, with the share raised once per player; a child is refused; the switch off refuses captains'' teams', r213);
  end;

  -- 0262. Pay timing: a program is "once accepted" unless the club says
  -- "now"; the public page carries the choice; a parent cannot change it,
  -- the owner can; a lapsed pay-now request that was paid asks for its
  -- refund with no player to point at. Rolled back.
  declare
    v_prog uuid; v_fee uuid; v_req uuid; v_pay uuid; v_default text; v_public text; v_parent_changed boolean := false; v_owner text; v_refund record; v_expired int;
    r214 text := 'FAIL (never ran)';
  begin
    begin
      insert into public.payment_requests (academy_id, title, amount_cents, per_player) values (ACAD_A, 'RLS Pay-now fee', 12000, true) returning id into v_fee;
      insert into public.programs (academy_id, name, kind, status, season, created_by, payment_required, payment_request_id)
      values (ACAD_A, 'RLS Pay-now Squad', 'squad', 'open', '2026', COACH, true, v_fee) returning id into v_prog;
      select p.pay_timing into v_default from public.programs p where p.id = v_prog;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      update public.programs set pay_timing = 'now' where id = v_prog;
      select (p.pay_timing = 'now') into v_parent_changed from public.programs p where p.id = v_prog;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      update public.programs set pay_timing = 'now' where id = v_prog;
      select p.pay_timing into v_owner from public.programs p where p.id = v_prog;
      execute 'reset role';
      select x->>'pay_timing' into v_public
        from jsonb_array_elements(public.public_programs((select slug from public.academies where id = ACAD_A))->'programs') x
       where (x->>'id')::uuid = v_prog;
      -- A paid pay-now request that lapses.
      insert into public.registration_requests (academy_id, program_id, guardian_name, guardian_phone, child_name, child_dob, secret_hash, expires_at)
      values (ACAD_A, v_prog, 'RLS Guardian', '+61400009931', 'RLS Paid Child', '2016-02-02', 'rls', now() - interval '1 minute') returning id into v_req;
      insert into public.payments (academy_id, request_id, profile_id, player_id, registration_request_id, amount_cents, currency, status, instalment_seq, paid_at, stripe_payment_intent)
      values (ACAD_A, v_fee, PARENT, null, v_req, 12000, 'aud', 'paid', 1, now(), 'pi_rls') returning id into v_pay;
      v_expired := public.expire_stale_registrations();
      select r.amount_cents, r.status, r.reason, r.player_id into v_refund from public.refunds r where r.payment_id = v_pay;
      r214 := case when v_default = 'after_approval' and not coalesce(v_parent_changed, false) and v_owner = 'now' and v_public = 'now'
                    and v_expired >= 1 and v_refund.amount_cents = 12000 and v_refund.status = 'requested' and v_refund.reason = 'expired' and v_refund.player_id is null then 'PASS'
                   else 'FAIL (default '||coalesce(v_default,'null')||', parent changed '||coalesce(v_parent_changed::text,'null')||', owner '||coalesce(v_owner,'null')
                        ||', public '||coalesce(v_public,'null')||', expired '||v_expired||', refund '||coalesce(v_refund.amount_cents::text,'null')||'/'||coalesce(v_refund.status::text,'null')||'/'||coalesce(v_refund.reason,'null')||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r214 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (214, 'pay timing: once accepted unless the club says now; on the public page; a parent cannot change it and the owner can; a lapsed paid pay-now request asks for its refund with no player', r214);
  end;

  -- 0263. The photo: the public page says whether the club requires one; a
  -- pending photo is the club's coaches' to see and not a parent's; the
  -- referee of today's game sees the card of a player on its sheet and an
  -- outsider sees nobody's. Rolled back.
  declare
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    LEO constant uuid := '00000000-0000-0000-0000-0000000e0001';
    v_slug text; v_off text; v_on text; v_path text; v_coach boolean; v_parent boolean;
    v_comp uuid; v_home uuid; v_away uuid; v_fx uuid; v_ref uuid; v_sees boolean; v_outsider boolean;
    r215 text := 'FAIL (never ran)';
  begin
    begin
      select slug into v_slug from public.academies where id = ACAD_A;
      v_off := public.public_programs(v_slug)->'academy'->>'photo_required';
      update public.academies set photo_required = true where id = ACAD_A;
      v_on := public.public_programs(v_slug)->'academy'->>'photo_required';
      v_path := ACAD_A::text || '/pending/' || gen_random_uuid()::text || '.jpg';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      v_coach := app_private.may_see_photo(v_path);
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      v_parent := app_private.may_see_photo(v_path);
      -- Today's game, Leo on the sheet, the parent appointed to referee it.
      insert into public.competitions (organiser_id, name, type, season, status, mode, visibility, created_by)
      values (ACAD_A, 'RLS Photo Gala', 'season', '2026', 'active', 'managed', 'participants', COACH) returning id into v_comp;
      insert into public.competition_clubs (competition_id, academy_id, status, joined_at) values (v_comp, ACAD_A, 'active', now());
      insert into public.competition_entries (competition_id, academy_id, team_id, display_name, division) values (v_comp, ACAD_A, U8, 'NRIFA U8', 'U8') returning id into v_home;
      insert into public.competition_entries (competition_id, display_name, division) values (v_comp, 'Ravens U8', 'U8') returning id into v_away;
      insert into public.fixtures (competition_id, division, round, home_entry_id, away_entry_id, starts_at, status, stage)
      values (v_comp, 'U8', 'Round 1', v_home, v_away, now() + interval '2 hours', 'scheduled', 'group') returning id into v_fx;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.seed_entry_squad(v_home);
      perform public.submit_match_sheet(v_fx, v_home,
        (select jsonb_agg(jsonb_build_object('player_id', q.player_id, 'number', q.n, 'starting', true))
           from (select s.player_id, row_number() over (order by s.player_id) as n from public.entry_squads s where s.entry_id = v_home) q));
      execute 'reset role';
      insert into public.referees (academy_id, profile_id, full_name, status) values (ACAD_A, PARENT, 'RLS Ref', 'active') returning id into v_ref;
      insert into public.referee_appointments (academy_id, competition_id, fixture_id, referee_id, role, status, offered_at)
      values (ACAD_A, v_comp, v_fx, v_ref, enum_first(null::public.referee_role), 'accepted', now());
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      v_sees := app_private.may_see_card(LEO);
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      v_outsider := app_private.may_see_card(LEO);
      execute 'reset role';
      r215 := case when v_off = 'false' and v_on = 'true' and v_coach and not v_parent
                    and exists (select 1 from public.match_sheet_players sp join public.match_sheets s on s.id = sp.sheet_id where s.fixture_id = v_fx and sp.player_id = LEO)
                    and v_sees and not v_outsider then 'PASS'
                   else 'FAIL (public '||coalesce(v_off,'null')||'/'||coalesce(v_on,'null')||'; pending coach '||v_coach||' parent '||v_parent
                        ||'; referee sees '||coalesce(v_sees::text,'null')||', outsider '||coalesce(v_outsider::text,'null')||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r215 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (215, 'the registration photo: the public page says whether it is required; a pending photo is the club''s to see and not a parent''s; the referee of today''s game sees the card of a player on its sheet, an outsider nobody''s', r215);
  end;

  -- 0264. The Active & Creative Kids voucher: the public page says whether
  -- the club takes one (a provider, with the feature on); the child's family
  -- puts one on the fee and $50 comes off; a coach who is not the family
  -- cannot; a number is used once, one voucher per fee; the owner and the
  -- Treasurer see the list to redeem and tick it, a parent and an outsider
  -- cannot. Rolled back.
  declare
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    LEO constant uuid := '00000000-0000-0000-0000-0000000e0001';
    ZOE constant uuid := '00000000-0000-0000-0000-0000000e0006';
    v_slug text; v_off text; v_on text; v_feature_off text; v_fee uuid; v_apply jsonb; v_cents integer;
    v_coach text := 'ok'; v_twice text := 'ok'; v_second text := 'ok'; v_closed text := 'ok'; v_bad text := 'ok';
    v_owner_rows integer; v_parent_list text := 'ok'; v_treasurer_rows integer; v_number text; v_redeemed timestamptz; v_outsider text := 'ok';
    v_vid uuid;
    r216 text := 'FAIL (never ran)';
  begin
    begin
      select slug into v_slug from public.academies where id = ACAD_A;
      v_off := public.public_programs(v_slug)->'academy'->>'active_kids';
      update public.academies set active_kids_provider = true where id = ACAD_A;
      v_on := public.public_programs(v_slug)->'academy'->>'active_kids';
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'active_kids';
      v_feature_off := public.public_programs(v_slug)->'academy'->>'active_kids';
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'active_kids');
      insert into public.payment_requests (academy_id, title, amount_cents, currency, per_player, team_id, created_by)
      values (ACAD_A, 'RLS AK fee', 12000, 'aud', true, U8, COACH) returning id into v_fee;
      -- The family.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_apply := public.apply_active_kids_voucher(v_fee, LEO, '1234 5678 9012 3456', 'Leo Whitfield', '2018-03-14');
      begin
        perform public.apply_active_kids_voucher(v_fee, ZOE, '1234-5678-9012-3456', 'Zoe Whitfield', '2018-03-14');
        v_twice := 'allowed';
      exception when others then v_twice := sqlstate; end;
      begin
        perform public.apply_active_kids_voucher(v_fee, LEO, '2222 3333 4444 5555', 'Leo Whitfield', '2018-03-14');
        v_second := 'allowed';
      exception when others then v_second := sqlstate; end;
      begin
        perform public.apply_active_kids_voucher(v_fee, ZOE, '12', 'Zoe Whitfield', '2018-03-14');
        v_bad := 'allowed';
      exception when others then v_bad := sqlstate; end;
      begin
        perform public.active_kids_to_redeem(ACAD_A);
        v_parent_list := 'allowed';
      exception when others then v_parent_list := sqlstate; end;
      execute 'reset role';
      -- A coach who is not the family.
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        perform public.apply_active_kids_voucher(v_fee, ZOE, '3333 4444 5555 6666', 'Zoe Whitfield', '2018-03-14');
        v_coach := 'allowed';
      exception when others then v_coach := sqlstate; end;
      execute 'reset role';
      -- The provider switched off: nothing taken.
      update public.academies set active_kids_provider = false where id = ACAD_A;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        perform public.apply_active_kids_voucher(v_fee, ZOE, '4444 5555 6666 7777', 'Zoe Whitfield', '2018-03-14');
        v_closed := 'allowed';
      exception when others then v_closed := sqlstate; end;
      execute 'reset role';
      update public.academies set active_kids_provider = true where id = ACAD_A;
      v_cents := app_private.voucher_cents(v_fee, LEO);
      -- The owner's list, then the Treasurer's; the Treasurer ticks it.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*), max(t.voucher_number) into v_owner_rows, v_number from public.active_kids_to_redeem(ACAD_A) t;
      execute 'reset role';
      -- The id is read here, as the definer: a probe's own subquery runs
      -- under the probe's RLS, and a parent lists no vouchers.
      select v.id into v_vid from public.vouchers v where v.voucher_number = '1234567890123456';
      insert into public.club_roles (academy_id, profile_id, role, scope_kind) values (ACAD_A, PARENT, 'treasurer', 'club');
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_treasurer_rows from public.active_kids_to_redeem(ACAD_A) t;
      perform public.mark_active_kids_redeemed(v_vid, true);
      execute 'reset role';
      select v.redeemed_at into v_redeemed from public.vouchers v where v.id = v_vid;
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        perform public.mark_active_kids_redeemed(v_vid, false);
        v_outsider := 'allowed';
      exception when others then v_outsider := sqlstate; end;
      execute 'reset role';
      r216 := case when v_off = 'false' and v_on = 'true' and v_feature_off = 'false'
                    and (v_apply->>'off_cents')::integer = 5000 and (v_apply->>'left_cents')::integer = 7000 and v_cents = 5000
                    and v_twice = '23505' and v_second = '23505' and v_bad = '22023' and v_coach = '42501' and v_closed = '22023'
                    and v_owner_rows = 1 and v_number = '1234567890123456' and v_parent_list = '42501'
                    and v_treasurer_rows = 1 and v_redeemed is not null and v_outsider = '42501' then 'PASS'
                   else 'FAIL (public '||coalesce(v_off,'null')||'/'||coalesce(v_on,'null')||'/'||coalesce(v_feature_off,'null')
                        ||'; apply '||coalesce(v_apply::text,'null')||' cents '||coalesce(v_cents::text,'null')
                        ||'; twice '||v_twice||' second '||v_second||' bad '||v_bad||' coach '||v_coach||' closed '||v_closed
                        ||'; owner rows '||coalesce(v_owner_rows::text,'null')||' number '||coalesce(v_number,'null')||' parent list '||v_parent_list
                        ||'; treasurer rows '||coalesce(v_treasurer_rows::text,'null')||' redeemed '||coalesce(v_redeemed::text,'null')||' outsider '||v_outsider||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r216 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (216, 'the Active & Creative Kids voucher: the public page says whether the club takes one; the family puts one on the fee and $50 comes off; a coach cannot, a number is used once, one per fee, nothing when the club is not a provider; the owner and the Treasurer see the list and tick it, a parent and an outsider cannot', r216);
  end;

  -- 0265. A family's own registrations: the parent sees their children's
  -- registrations, a public-form request made with their mobile before
  -- they had an account, their people and their payments; an outsider sees
  -- none of it. A receipt is the payer's, the family's and the club's,
  -- nobody else's. Rolled back.
  declare
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    LEO constant uuid := '00000000-0000-0000-0000-0000000e0001';
    v_phone text; v_prog uuid; v_reg uuid; v_fee uuid; v_pay uuid; v_mine jsonb; v_theirs jsonb; v_other uuid;
    v_receipt jsonb; v_outsider text := 'ok'; v_staff jsonb;
    r217 text := 'FAIL (never ran)';
  begin
    begin
      select p.phone::text into v_phone from public.profiles p where p.id = PARENT;
      insert into public.programs (academy_id, name, kind, status, season, created_by, born_from_year, born_to_year)
      values (ACAD_A, 'RLS Mine Squad', 'squad', 'open', '2026', COACH, 2015, 2019) returning id into v_prog;
      insert into public.program_registrations (academy_id, program_id, player_id, submitted_by, status)
      values (ACAD_A, v_prog, LEO, PARENT, 'waitlisted') returning id into v_reg;
      -- A request from the public form with the parent's mobile and no account yet; and someone else's.
      insert into public.registration_requests (academy_id, program_id, guardian_name, guardian_phone, guardian_email, child_name, child_dob, secret_hash, status, expires_at)
      values (ACAD_A, v_prog, 'RLS Parent', v_phone, 'rls.parent@example.com', 'RLS New Child', '2017-01-01', 'x', 'pending', now() + interval '7 days');
      insert into public.registration_requests (academy_id, program_id, guardian_name, guardian_phone, guardian_email, child_name, child_dob, secret_hash, status, expires_at)
      values (ACAD_A, v_prog, 'RLS Stranger', '+61400000999', 'rls.stranger@example.com', 'RLS Other Child', '2017-01-01', 'x', 'pending', now() + interval '7 days') returning id into v_other;
      insert into public.payment_requests (academy_id, title, amount_cents, currency, per_player, team_id, created_by)
      values (ACAD_A, 'RLS Mine fee', 8000, 'aud', true, U8, COACH) returning id into v_fee;
      insert into public.payments (academy_id, request_id, profile_id, player_id, amount_cents, currency, status, paid_at, instalment_seq, stripe_payment_intent)
      values (ACAD_A, v_fee, PARENT, LEO, 8000, 'aud', 'paid', now(), 1, 'pi_rls_mine') returning id into v_pay;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_mine := public.my_registrations();
      v_receipt := public.payment_receipt(v_pay);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_theirs := public.my_registrations();
      begin
        perform public.payment_receipt(v_pay);
        v_outsider := 'allowed';
      exception when others then v_outsider := sqlstate; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_staff := public.payment_receipt(v_pay);
      execute 'reset role';
      r217 := case when exists (select 1 from jsonb_array_elements(v_mine->'registrations') r where (r->>'id')::uuid = v_reg and r->>'status' = 'waitlisted' and r->>'child' = 'Leo Whitfield')
                    and exists (select 1 from jsonb_array_elements(v_mine->'requests') q where q->>'child' = 'RLS New Child' and q->>'status' = 'pending')
                    and not exists (select 1 from jsonb_array_elements(v_mine->'requests') q where (q->>'id')::uuid = v_other)
                    and exists (select 1 from jsonb_array_elements(v_mine->'people') p where (p->>'id')::uuid = LEO)
                    and exists (select 1 from jsonb_array_elements(v_mine->'payments') p where (p->>'id')::uuid = v_pay and (p->>'amount_cents')::integer = 8000)
                    -- The outsider is a Ravens parent with their own child: their own things, none of ours.
                    and not exists (select 1 from jsonb_array_elements(v_theirs->'registrations') r where (r->>'id')::uuid = v_reg)
                    and not exists (select 1 from jsonb_array_elements(v_theirs->'requests') q where q->>'child' like 'RLS %')
                    and not exists (select 1 from jsonb_array_elements(v_theirs->'people') p where (p->>'id')::uuid = LEO)
                    and not exists (select 1 from jsonb_array_elements(v_theirs->'payments') p where (p->>'id')::uuid = v_pay)
                    and (v_receipt->>'amount_cents')::integer = 8000 and v_receipt->>'child' = 'Leo Whitfield' and v_receipt->>'stripe_payment_intent' = 'pi_rls_mine'
                    and v_outsider = '42501' and (v_staff->>'amount_cents')::integer = 8000 then 'PASS'
                   else 'FAIL (mine '||left(v_mine::text, 400)||'; theirs '||left(v_theirs::text, 160)||'; receipt '||left(coalesce(v_receipt::text,'null'), 160)||'; outsider '||v_outsider||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r217 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (217, 'a family''s own registrations: the parent sees their children''s registrations, a public-form request made with their mobile, their people and their payments; an outsider none; a receipt is the payer''s, the family''s and the club''s, nobody else''s', r217);
  end;

  -- 0266. Find a club: a stranger finds a club with something open by its
  -- name or its suburb, with its open programs and nothing about anyone;
  -- not with the switch off, not a league, not a club with nothing open;
  -- a published competition lists its clubs, an unpublished one nothing.
  -- Rolled back.
  declare
    v_slug text; v_all jsonb; v_by_suburb jsonb; v_none jsonb; v_off jsonb; v_league uuid; v_with_league jsonb;
    v_comp uuid; v_clubs jsonb; v_unpub uuid; v_unpub_clubs jsonb; v_prog uuid;
    r218 text := 'FAIL (never ran)';
  begin
    begin
      select slug into v_slug from public.academies where id = ACAD_A;
      insert into public.programs (academy_id, name, kind, status, season, created_by, born_from_year, born_to_year)
      values (ACAD_A, 'RLS Find Squad', 'squad', 'open', '2026', COACH, 2015, 2019) returning id into v_prog;
      update public.academies set suburb = 'Rlsville' where id = ACAD_A;
      perform set_config('request.jwt.claims', json_build_object('role','anon')::text, true);
      execute 'set local role anon';
      v_all := public.public_find_clubs(null);
      v_by_suburb := public.public_find_clubs('rlsvil');
      v_none := public.public_find_clubs('zzzz-no-such-club');
      execute 'reset role';
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'find_a_club';
      execute 'set local role anon';
      v_off := public.public_find_clubs(v_slug);
      execute 'reset role';
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'find_a_club');
      -- A league with an open program is still not a club.
      insert into public.academies (name, slug, type, created_by) values ('RLS League', 'rls-find-league', 'league', COACH) returning id into v_league;
      insert into public.programs (academy_id, name, kind, status, season, created_by)
      values (v_league, 'RLS League Camp', 'camp', 'open', '2026', COACH);
      -- A published competition with the club in it, and an unpublished one.
      insert into public.competitions (organiser_id, name, type, season, status, mode, visibility, created_by, public_slug, published_at)
      values (v_league, 'RLS Find Cup', 'season', '2026', 'active', 'managed', 'participants', COACH, 'rls-find-cup', now()) returning id into v_comp;
      insert into public.competition_clubs (competition_id, academy_id, status, joined_at) values (v_comp, ACAD_A, 'active', now());
      insert into public.competitions (organiser_id, name, type, season, status, mode, visibility, created_by, public_slug)
      values (v_league, 'RLS Hidden Cup', 'season', '2026', 'active', 'managed', 'participants', COACH, 'rls-hidden-cup') returning id into v_unpub;
      insert into public.competition_clubs (competition_id, academy_id, status, joined_at) values (v_unpub, ACAD_A, 'active', now());
      execute 'set local role anon';
      v_with_league := public.public_find_clubs('rls');
      v_clubs := public.public_competition_clubs('rls-find-cup');
      v_unpub_clubs := public.public_competition_clubs('rls-hidden-cup');
      execute 'reset role';
      r218 := case when exists (select 1 from jsonb_array_elements(v_all) c where c->>'slug' = v_slug
                                   and exists (select 1 from jsonb_array_elements(c->'programs') p where p->>'name' = 'RLS Find Squad'))
                    and exists (select 1 from jsonb_array_elements(v_by_suburb) c where c->>'slug' = v_slug and c->>'suburb' = 'Rlsville')
                    and jsonb_array_length(v_none) = 0
                    and jsonb_array_length(v_off) = 0
                    and not exists (select 1 from jsonb_array_elements(v_with_league) c where c->>'slug' = 'rls-find-league')
                    and v_all::text not ilike '%phone%' and v_all::text not ilike '%guardian%' and v_all::text not ilike '%email%'
                    and exists (select 1 from jsonb_array_elements(v_clubs) c where c->>'slug' = v_slug)
                    and jsonb_array_length(v_unpub_clubs) = 0 then 'PASS'
                   else 'FAIL (all has club '||exists (select 1 from jsonb_array_elements(v_all) c where c->>'slug' = v_slug)
                        ||'; by suburb '||left(v_by_suburb::text, 120)||'; none '||jsonb_array_length(v_none)||'; off '||jsonb_array_length(v_off)
                        ||'; league listed '||exists (select 1 from jsonb_array_elements(v_with_league) c where c->>'slug' = 'rls-find-league')
                        ||'; comp clubs '||left(v_clubs::text, 120)||'; unpublished '||jsonb_array_length(v_unpub_clubs)||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r218 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (218, 'Find a club: a stranger finds a club with something open by name or suburb, with its open programs and nothing about anyone; not with the switch off, not a league, not a club with nothing open; a published competition lists its clubs, an unpublished one nothing', r218);
  end;

  -- 0267. Register as: a coach's request with no program sits in the queue
  -- with its role and WWCC number; a parent cannot tick the check, the
  -- club can; the role rules take an adult and refuse a 16-year-old; a
  -- staff photo is the person's, the staff's and nobody else's. Rolled back.
  declare
    v_req uuid; v_slug text; v_rows integer; v_role text; v_num text; v_parent text := 'ok'; v_checked timestamptz;
    v_ok uuid; v_young text := 'ok'; v_self boolean; v_staff boolean; v_other boolean;
    r219 text := 'FAIL (never ran)';
  begin
    begin
      select slug into v_slug from public.academies where id = ACAD_A;
      insert into public.registration_requests (academy_id, program_id, guardian_name, guardian_phone, guardian_email, child_name, child_dob, secret_hash, status, expires_at, for_self, register_as, wwcc_number, wwcc_expires_on)
      values (ACAD_A, null, 'RLS Coach', '+61400000777', 'rls.coach@example.com', 'RLS Coach', '1990-05-05', 'x', 'pending', now() + interval '7 days', true, 'coach', 'WWC0009999E', current_date + 365) returning id into v_req;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*), max(t.register_as), max(t.wwcc_number) into v_rows, v_role, v_num from public.registration_queue(ACAD_A, 'pending') t where t.request_id = v_req;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        perform public.confirm_wwcc_check(v_req, true);
        v_parent := 'allowed';
      exception when others then v_parent := sqlstate; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.confirm_wwcc_check(v_req, true);
      execute 'reset role';
      select wwcc_checked_at into v_checked from public.registration_requests where id = v_req;
      v_ok := public.check_role_registration(v_slug, '1990-05-05',
                (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'version', c.version)), '[]'::jsonb)
                   from public.consent_documents c where c.academy_id = ACAD_A and c.published_at is not null and c.retired_at is null and c.required));
      begin
        perform public.check_role_registration(v_slug, (current_date - interval '16 years')::date, '[]'::jsonb);
        v_young := 'allowed';
      exception when others then v_young := sqlstate; end;
      -- The staff folder: MARCUS (a coach, not staff) sees his own, not the owner's; the owner sees his.
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      v_self := app_private.may_see_photo(ACAD_A::text || '/staff/' || MARCUS::text || '/registration.jpg');
      v_other := app_private.may_see_photo(ACAD_A::text || '/staff/' || COACH::text || '/registration.jpg');
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      v_staff := app_private.may_see_photo(ACAD_A::text || '/staff/' || MARCUS::text || '/registration.jpg');
      r219 := case when v_rows = 1 and v_role = 'coach' and v_num = 'WWC0009999E' and v_parent = '42501' and v_checked is not null
                    and v_ok = ACAD_A and v_young = '22023' and v_self and not v_other and v_staff then 'PASS'
                   else 'FAIL (queue rows '||coalesce(v_rows::text,'null')||' role '||coalesce(v_role,'null')||' number '||coalesce(v_num,'null')
                        ||'; parent tick '||v_parent||'; checked '||coalesce(v_checked::text,'null')||'; adult ok '||coalesce(v_ok::text,'null')||' young '||v_young
                        ||'; staff photo self '||v_self||' other '||v_other||' staff '||v_staff||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r219 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (219, 'register as: a coach''s request with no program sits in the queue with its role and WWCC number; a parent cannot tick the check, the club can; an adult passes the role rules and a 16-year-old does not; a staff photo is the person''s and the staff''s, nobody else''s', r219);
  end;

  -- 0268. The club's review: a parent cannot ask a family for more, the
  -- club can; the question is on the queue and on the family's dashboard
  -- (theirs by their mobile); an accepted request carries its registration
  -- and where it stands, deregistered included. Rolled back.
  declare
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    LEO constant uuid := '00000000-0000-0000-0000-0000000e0001';
    v_phone text; v_prog uuid; v_req uuid; v_parent text := 'ok'; v_note text; v_mine jsonb; v_reg uuid; v_state text; v_after text;
    r220 text := 'FAIL (never ran)';
  begin
    begin
      select p.phone::text into v_phone from public.profiles p where p.id = PARENT;
      insert into public.programs (academy_id, name, kind, status, season, created_by, born_from_year, born_to_year)
      values (ACAD_A, 'RLS Review Squad', 'squad', 'open', '2026', COACH, 2015, 2019) returning id into v_prog;
      insert into public.registration_requests (academy_id, program_id, guardian_name, guardian_phone, guardian_email, child_name, child_dob, secret_hash, status, expires_at)
      values (ACAD_A, v_prog, 'RLS Parent', v_phone, 'rls.review@example.com', 'RLS Review Child', '2017-03-03', 'x', 'pending', now() + interval '7 days') returning id into v_req;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        perform public.request_registration_info(v_req, 'Which school?');
        v_parent := 'allowed';
      exception when others then v_parent := sqlstate; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.request_registration_info(v_req, 'Which school does Leo go to?');
      select max(t.info_note) into v_note from public.registration_queue(ACAD_A, 'pending') t where t.request_id = v_req;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_mine := public.my_registrations();
      execute 'reset role';
      -- Accepted, then deregistered: the queue says so each time.
      insert into public.program_registrations (academy_id, program_id, player_id, submitted_by, status)
      values (ACAD_A, v_prog, LEO, PARENT, 'approved') returning id into v_reg;
      update public.registration_requests set status = 'approved', registration_id = v_reg, player_id = LEO where id = v_req;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select max(t.registration_status) into v_state from public.registration_queue(ACAD_A, 'approved') t where t.request_id = v_req;
      execute 'reset role';
      update public.program_registrations set status = 'withdrawn' where id = v_reg;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select max(t.registration_status) into v_after from public.registration_queue(ACAD_A, 'approved') t where t.request_id = v_req;
      execute 'reset role';
      r220 := case when v_parent = '42501' and v_note = 'Which school does Leo go to?'
                    and exists (select 1 from jsonb_array_elements(v_mine->'requests') q where (q->>'id')::uuid = v_req and q->>'info_note' = 'Which school does Leo go to?')
                    and v_state = 'approved' and v_after = 'withdrawn' then 'PASS'
                   else 'FAIL (parent '||v_parent||'; queue note '||coalesce(v_note,'null')||'; mine '||left(coalesce((v_mine->'requests')::text, 'null'), 200)||'; state '||coalesce(v_state,'null')||' then '||coalesce(v_after,'null')||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r220 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (220, 'the club''s review: a parent cannot ask a family for more, the club can; the question is on the queue and the family''s dashboard; an accepted request carries its registration and where it stands, deregistered included', r220);
  end;

  -- 0269. A draft saved to the account: a parent keeps and reads their own
  -- draft at a club, not another person's, cannot write one as somebody
  -- else, and a code's draft is nobody's to read through the table; a
  -- stranger reads none; the public page carries the club's id. Rolled back.
  declare
    v_slug text; v_own integer; v_theirs integer; v_code_rows integer; v_forged text := 'ok'; v_anon text := 'ok'; v_id text;
    r221 text := 'FAIL (never ran)';
  begin
    begin
      select slug into v_slug from public.academies where id = ACAD_A;
      v_id := public.public_programs(v_slug)->'academy'->>'id';
      -- The other person is the demo coach, never the owner's real account (which may hold a real draft).
      insert into public.registration_drafts (academy_id, profile_id, draft) values (ACAD_A, MARCUS, '{"childName":"RLS Coach Kid"}');
      insert into public.registration_drafts (academy_id, code, draft) values (ACAD_A, 'RLS-CODE', '{"childName":"RLS Code Kid"}');
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      insert into public.registration_drafts (academy_id, profile_id, draft) values (ACAD_A, PARENT, '{"childName":"RLS Parent Kid"}');
      select count(*) into v_own from public.registration_drafts d where d.profile_id = PARENT and d.draft->>'childName' = 'RLS Parent Kid';
      select count(*) into v_theirs from public.registration_drafts d where d.profile_id = MARCUS;
      select count(*) into v_code_rows from public.registration_drafts d where d.code is not null;
      begin
        insert into public.registration_drafts (academy_id, profile_id, draft) values (ACAD_A, MARCUS, '{"childName":"forged"}');
        v_forged := 'allowed';
      exception when others then v_forged := sqlstate; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('role','anon')::text, true);
      execute 'set local role anon';
      begin
        select count(*)::text into v_anon from public.registration_drafts;
      exception when others then v_anon := sqlstate; end;
      execute 'reset role';
      r221 := case when v_id = ACAD_A::text and v_own = 1 and v_theirs = 0 and v_code_rows = 0 and v_forged in ('42501', '23505') and v_anon in ('42501', '0') then 'PASS'
                   else 'FAIL (id '||coalesce(v_id,'null')||'; own '||v_own||' theirs '||v_theirs||' code rows '||v_code_rows||' forged '||v_forged||' anon '||v_anon||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r221 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (221, 'a draft saved to the account: a parent keeps and reads their own, not another person''s, cannot write one as somebody else, a code''s draft is nobody''s through the table, a stranger reads none; the public page carries the club''s id', r221);
  end;

  -- 0270. Receipts and the card fee: a payment that lands raises one push
  -- to the payer, a refund another, nothing to anyone else; the card fee is
  -- nothing until the club turns it on (and nothing with the feature off),
  -- then Stripe's rate as its own figure on the quote, the family's list and
  -- the receipt. Rolled back.
  declare
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    LEO constant uuid := '00000000-0000-0000-0000-0000000e0001';
    v_fee uuid; v_pay uuid; v_off integer; v_on integer; v_feature_off integer; v_quote jsonb; v_list integer; v_receipt jsonb;
    v_pushes integer; v_push_url text; v_refund_pushes integer; v_others integer;
    r222 text := 'FAIL (never ran)';
  begin
    begin
      insert into public.payment_requests (academy_id, title, amount_cents, currency, per_player, team_id, created_by)
      values (ACAD_A, 'RLS Fee fee', 12000, 'aud', true, U8, COACH) returning id into v_fee;
      v_off := app_private.card_fee_cents(ACAD_A, 12000);
      update public.academies set card_fee_passthrough = true where id = ACAD_A;
      v_on := app_private.card_fee_cents(ACAD_A, 12000);
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'card_fee_passthrough';
      v_feature_off := app_private.card_fee_cents(ACAD_A, 12000);
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'card_fee_passthrough');
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_quote := public.quote_payment(v_fee, LEO);
      select max(t.card_fee_cents) into v_list from public.my_payment_requests(ACAD_A) t where t.request_id = v_fee and t.player_id = LEO;
      execute 'reset role';
      -- A payment lands, then is refunded: one push each, to the payer.
      insert into public.payments (academy_id, request_id, profile_id, player_id, amount_cents, card_fee_cents, currency, status, instalment_seq, stripe_payment_intent)
      values (ACAD_A, v_fee, PARENT, LEO, 12000, 239, 'aud', 'pending', 1, 'pi_rls_fee') returning id into v_pay;
      update public.payments set status = 'paid', paid_at = now() where id = v_pay;
      update public.payments set status = 'paid' where id = v_pay; -- the same again raises nothing more
      select count(*), max(url) into v_pushes, v_push_url from public.notification_queue n where n.kind = 'receipt' and n.profile_id = PARENT and (n.payload->>'payment_id')::uuid = v_pay and n.payload->>'status' = 'paid';
      update public.payments set status = 'refunded', refunded_at = now() where id = v_pay;
      select count(*) into v_refund_pushes from public.notification_queue n where n.kind = 'receipt' and n.profile_id = PARENT and (n.payload->>'payment_id')::uuid = v_pay and n.payload->>'status' = 'refunded';
      select count(*) into v_others from public.notification_queue n where n.kind = 'receipt' and (n.payload->>'payment_id')::uuid = v_pay and n.profile_id <> PARENT;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_receipt := public.payment_receipt(v_pay);
      execute 'reset role';
      r222 := case when v_off = 0 and v_on = 239 and v_feature_off = 0
                    and (v_quote->>'card_fee_cents')::integer = 239 and v_list = 239
                    and v_pushes = 1 and v_push_url = '/receipts/' || v_pay::text and v_refund_pushes = 1 and v_others = 0
                    and (v_receipt->>'card_fee_cents')::integer = 239 and (v_receipt->>'total_cents')::integer = 12239 then 'PASS'
                   else 'FAIL (fee off '||v_off||' on '||v_on||' feature off '||v_feature_off||'; quote '||coalesce(v_quote->>'card_fee_cents','null')||' list '||coalesce(v_list::text,'null')
                        ||'; pushes '||v_pushes||' url '||coalesce(v_push_url,'null')||' refund pushes '||v_refund_pushes||' others '||v_others
                        ||'; receipt '||coalesce(v_receipt->>'card_fee_cents','null')||'/'||coalesce(v_receipt->>'total_cents','null')||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r222 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (222, 'receipts and the card fee: a payment that lands pushes one receipt to the payer and a refund another, nobody else; the card fee is nothing until the club turns it on, then Stripe''s rate on the quote, the family''s list and the receipt', r222);
  end;

  -- 223 (0271). A coach's join link gets its six-letter code from the column
  -- DEFAULT, so app_private.new_join_code() runs as the inserting coach. 0261
  -- had replaced that function and revoked it from authenticated — every join
  -- link since was refused with "permission denied" and seven suites went red
  -- before anyone looked (12 Nov 2026). Asserted the way it broke: as the coach.
  declare
    r223      text := 'FAIL (never ran)';
    v_code223 text;
  begin
    begin
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      insert into public.join_links (academy_id, team_id, role, label, created_by)
        values (ACAD_A, null, 'parent', 'rls probe 223', COACH)
        returning code into v_code223;
      execute 'reset role';
      r223 := case when v_code223 ~ '^[ABCDEFGHJKMNPQRSTVWXYZ23456789]{6}$' then 'PASS'
                   else 'FAIL (code '||coalesce(v_code223, 'null')||')' end;
    exception when others then
      r223 := 'FAIL (stopped: '||sqlerrm||')';
    end;
    execute 'reset role';
    delete from public.join_links where label = 'rls probe 223';
    insert into rls_results values (223, 'a coach''s join link gets its code from the column default (0271): new_join_code runs as the coach and the code fits join_links_code_shape', r223);
  end;

  -- 0272. An account for everyone: the codes table is nobody's through
  -- PostgREST (a parent and a stranger read none); the server's look-ups
  -- are the service role's alone; a person reads their own account and
  -- nobody else's; a name typed in parts makes the whole and clears the
  -- flag, a whole written the old way is re-split; "Not now" works once;
  -- the club's staff set a member's odd name, a parent cannot. Rolled back.
  declare
    v_parent_rows text; v_anon_rows text; v_allowed text; v_lookup text;
    v_mine jsonb; v_set jsonb; v_full text; v_first text; v_last text; v_flag boolean;
    v_defer1 boolean; v_defer2 boolean; v_staff text; v_parent_set text; v_check jsonb;
    r224 text := 'FAIL (never ran)';
  begin
    begin
      insert into public.email_codes (email, purpose, code_hash, salt, expires_at) values ('rls-probe@example.com', 'sign_in', 'x', 'y', now() + interval '10 minutes');
      -- An odd name on the parent, for the club to check.
      update public.profiles set full_name = 'Madonna' where id = PARENT;
      select first_name, last_name, name_check_needed into v_first, v_last, v_flag from public.profiles where id = PARENT;
      if not (v_first = 'Madonna' and v_last = '' and v_flag) then
        raise exception 'the whole was not re-split: % / % / %', v_first, v_last, v_flag;
      end if;

      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        select count(*)::text into v_parent_rows from public.email_codes;
      exception when others then v_parent_rows := sqlstate; end;
      begin
        perform public.email_code_allowed('rls-probe@example.com', 'sign_in', null);
        v_allowed := 'allowed';
      exception when others then v_allowed := sqlstate; end;
      begin
        perform public.account_lookup('rls-probe@example.com', null);
        v_lookup := 'allowed';
      exception when others then v_lookup := sqlstate; end;
      v_mine := public.my_account();
      v_set := public.set_my_name('Mary Anne', null, 'Whitfield');
      v_defer1 := public.defer_password();
      v_defer2 := public.defer_password();
      begin
        perform public.set_member_name(ACAD_A, COACH, 'Not', null, 'Allowed');
        v_parent_set := 'allowed';
      exception when others then v_parent_set := sqlstate; end;
      execute 'reset role';
      select full_name into v_full from public.profiles where id = PARENT;

      perform set_config('request.jwt.claims', json_build_object('role','anon')::text, true);
      execute 'set local role anon';
      begin
        select count(*)::text into v_anon_rows from public.email_codes;
      exception when others then v_anon_rows := sqlstate; end;
      execute 'reset role';

      -- The club's owner sees the flagged member and fixes the name.
      update public.profiles set full_name = 'Cher' where id = PARENT;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_check := public.names_to_check(ACAD_A);
      begin
        perform public.set_member_name(ACAD_A, PARENT, 'Cher', null, 'Bono');
        v_staff := 'ok';
      exception when others then v_staff := sqlstate; end;
      execute 'reset role';
      select name_check_needed into v_flag from public.profiles where id = PARENT;

      r224 := case when v_parent_rows in ('42501', '0') and v_anon_rows in ('42501', '0')
                    and v_allowed = '42501' and v_lookup = '42501'
                    and (v_mine->>'id')::uuid = PARENT and (v_mine->>'full_name') = 'Madonna' and (v_mine->>'name_check_needed')::boolean
                    and (v_set->>'full_name') = 'Mary Anne Whitfield' and (v_set->>'first_name') = 'Mary Anne' and not (v_set->>'name_check_needed')::boolean
                    and v_full = 'Mary Anne Whitfield'
                    and v_defer1 and not v_defer2 and v_parent_set = '42501'
                    and (select count(*) from jsonb_array_elements(v_check) e where (e->>'profile_id')::uuid = PARENT) = 1
                    and v_staff = 'ok' and not v_flag then 'PASS'
                   else 'FAIL (parent rows '||v_parent_rows||' anon '||v_anon_rows||' allowed '||v_allowed||' lookup '||v_lookup
                        ||'; mine '||coalesce(v_mine->>'full_name','null')||'/'||coalesce(v_mine->>'name_check_needed','null')
                        ||'; set '||coalesce(v_set->>'full_name','null')||' full '||coalesce(v_full,'null')
                        ||'; defer '||v_defer1||'/'||v_defer2||' parent set '||v_parent_set
                        ||'; check '||coalesce(v_check::text,'null')||' staff '||coalesce(v_staff,'null')||' flag '||v_flag||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r224 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    insert into rls_results values (224, 'an account for everyone: the codes are nobody''s through PostgREST, the look-ups the service role''s; a person reads their own account; a name in parts makes the whole and a whole is re-split and judged; "Not now" once; the staff fix a member''s odd name, a parent cannot', r224);
  end;

  -- 0273. A chat and a game in one call from the browser, under the old
  -- rules: the U8 parent reads the U8 chat (not a host) and the U8 game with
  -- their own answers and no squad roster; the owner hosts the chat and gets
  -- the roster and the summary; the Ravens parent is told "denied" for both;
  -- a stranger gets nothing.
  declare
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    v_chan uuid; v_game uuid;
    v_pc jsonb; v_pg jsonb; v_oc jsonb; v_og jsonb; v_xc jsonb; v_xg jsonb; v_anon text;
    r225 text := 'FAIL (never ran)';
  begin
    begin
      select id into v_chan from public.channels where team_id = U8 and type = 'team' limit 1;
      -- The U8 game with the most answers, so the coach's roster has rows to show.
      select e.id into v_game from public.events e left join public.event_rsvps r on r.event_id = e.id
       where e.team_id = U8 and e.type = 'match' group by e.id order by count(r.id) desc, e.starts_at desc limit 1;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_pc := public.channel_screen(v_chan);
      v_pg := public.game_screen(v_game);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_oc := public.channel_screen(v_chan);
      v_og := public.game_screen(v_game);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_xc := public.channel_screen(v_chan);
      v_xg := public.game_screen(v_game);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('role','anon')::text, true);
      execute 'set local role anon';
      begin
        v_anon := coalesce(public.channel_screen(v_chan)::text, 'null');
      exception when others then v_anon := sqlstate; end;
      execute 'reset role';
      r225 := case when (v_pc->'channel'->>'id')::uuid = v_chan and (v_pc->>'is_host')::boolean = false and jsonb_typeof(v_pc->'messages') = 'array'
                    and (v_pg->'event'->>'id')::uuid = v_game and jsonb_array_length(v_pg->'mine') >= 1 and jsonb_array_length(v_pg->'roster') = 0 and jsonb_typeof(v_pg->'summary') = 'null'
                    and (v_oc->>'is_host')::boolean = true
                    and (v_og->>'is_coach')::boolean = true and jsonb_array_length(v_og->'roster') >= 1 and (v_og->'summary'->>'going') is not null
                    and (v_xc->>'denied')::boolean and (v_xg->>'denied')::boolean
                    and v_anon in ('42501', 'null') then 'PASS'
                   else 'FAIL (parent chat '||coalesce(left(v_pc::text, 80),'null')||' game mine '||coalesce(jsonb_array_length(v_pg->'mine')::text,'null')||' roster '||coalesce(jsonb_array_length(v_pg->'roster')::text,'null')||' summary '||coalesce(v_pg->'summary'::text,'null')
                        ||'; owner host '||coalesce(v_oc->>'is_host','null')||' coach '||coalesce(v_og->>'is_coach','null')||' roster '||coalesce(jsonb_array_length(v_og->'roster')::text,'null')
                        ||'; outsider '||coalesce(v_xc::text,'null')||' / '||coalesce(v_xg::text,'null')||'; anon '||v_anon||')' end;
    exception when others then
      r225 := 'FAIL (stopped: '||sqlerrm||')';
    end;
    execute 'reset role';
    insert into rls_results values (225, 'a chat and a game in one call from the browser (0273): the parent reads their chat and game with their own answers and no roster, the owner hosts and sees the squad, the other club is denied, a stranger gets nothing', r225);
  end;

  -- 0274. Home's competitions and the Admin hub in one call, as the caller:
  -- the parent's hub counts are what their policies show (nothing of the
  -- queues), the owner's are the club's; the parent's competitions are an
  -- array; a stranger is refused.
  declare
    v_ph jsonb; v_oh jsonb; v_pc jsonb; v_anon text;
    r226 text := 'FAIL (never ran)';
  begin
    begin
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_ph := public.admin_hub(ACAD_A);
      v_pc := public.home_competitions(ACAD_A);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_oh := public.admin_hub(ACAD_A);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('role','anon')::text, true);
      execute 'set local role anon';
      begin
        v_anon := coalesce(public.admin_hub(ACAD_A)::text, 'null');
      exception when others then v_anon := sqlstate; end;
      execute 'reset role';
      r226 := case when (v_ph->>'pending')::integer = 0 and (v_ph->>'pending_signups')::integer = 0
                    and (v_oh->>'pending')::integer >= 0 and jsonb_typeof(v_oh->'two_step_required') = 'boolean'
                    and jsonb_typeof(v_pc) = 'array'
                    and v_anon = '42501' then 'PASS'
                   else 'FAIL (parent hub '||coalesce(v_ph::text,'null')||' owner hub '||coalesce(v_oh::text,'null')||' comps '||coalesce(jsonb_typeof(v_pc),'null')||' anon '||v_anon||')' end;
    exception when others then
      r226 := 'FAIL (stopped: '||sqlerrm||')';
    end;
    execute 'reset role';
    insert into rls_results values (226, 'Home''s competitions and the Admin hub in one call (0274), as the caller: a parent''s hub counts nothing of the queues, the owner''s counts the club''s; a stranger is refused', r226);
  end;

  -- 0132. Two functions were callable by anyone with a uuid. Asserted the
  -- way the holes were found: by calling them as the wrong person.
  --
  -- 44. A parent is not a competition organiser and cannot seed the finals.
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  b := false;
  begin
    perform public.resolve_finals(v_comp, 'U8s');
  exception when others then b := true;
  end;
  insert into rls_results values (44,'a parent cannot seed a competition''s finals',
    case when b then 'PASS' else 'FAIL' end);
  execute 'reset role';

  -- 45. A stranger cannot re-sync a fixture into a club's events — the path
  -- that could un-cancel a called-off game.
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
  b := false;
  begin
    perform public.mirror_fixture(gen_random_uuid());
  exception when others then b := true;
  end;
  -- Back to ourselves BEFORE writing the result: the results table grants
  -- insert to authenticated only, and anon writing it is its own refusal.
  execute 'reset role';
  insert into rls_results values (45,'a stranger cannot re-sync a fixture',
    case when b then 'PASS' else 'FAIL' end);

  -- 227–230 (0276): a season from end to end. Withdrawing a team and ruling
  -- on a shootout are the league's; the division rules carry a minimum sheet;
  -- the draw check names a coach in two games and a family at two grounds.
  perform set_config('request.jwt.claims', json_build_object('sub', PARENT, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  b := false;
  begin
    perform public.withdraw_entry((select e.id from public.competition_entries e where e.competition_id = v_comp limit 1), 'probe');
  exception when others then b := true;
  end;
  execute 'reset role';
  insert into rls_results values (227,'a parent cannot withdraw a team from a competition',
    case when b then 'PASS' else 'FAIL' end);
  perform set_config('request.jwt.claims', json_build_object('sub', PARENT, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  b := false;
  begin
    perform public.rule_on_score((select f.id from public.fixtures f where f.competition_id = v_comp limit 1), 1, 1, 'probe', 4, 3);
  exception when others then b := true;
  end;
  execute 'reset role';
  insert into rls_results values (228,'a parent cannot rule on a score or a shootout',
    case when b then 'PASS' else 'FAIL' end);
  select count(*) into n from app_private.division_rules(v_comp, 'U8s') r where r.squad_size_min is null or r.squad_size_min is not null;
  insert into rls_results values (229,'division rules carry a minimum sheet size (0276)',
    case when n = 1 then 'PASS' else 'FAIL' end);
  perform set_config('request.jwt.claims', json_build_object('sub', COACH, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  b := coalesce((select (q ? 'staff_clashes') and (q ? 'family_clashes') and not (q ? 'club_clashes')
                   from public.draw_quality(v_comp, 'U8s') q), false);
  execute 'reset role';
  insert into rls_results values (230,'the draw check names a coach in two games and a family at two grounds, never a club clash',
    case when b then 'PASS' else 'FAIL' end);

  -- 231–234 (0279): past seasons and head to head. Ending a season is the
  -- league's; a participant reads a game's head to head; a stranger reads a
  -- league's published seasons and nothing else; every table of a season
  -- carries the read-only guard.
  perform set_config('request.jwt.claims', json_build_object('sub', PARENT, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  b := false;
  begin
    perform public.end_season(v_comp);
  exception when others then b := true;
  end;
  b2 := (select public.head_to_head((select f.id from public.fixtures f where f.competition_id = v_comp limit 1))) is not null
        or not exists (select 1 from public.fixtures f where f.competition_id = v_comp);
  execute 'reset role';
  insert into rls_results values (231,'a parent cannot end a season', case when b then 'PASS' else 'FAIL' end);
  insert into rls_results values (232,'a participant reads a game''s head to head', case when b2 then 'PASS' else 'FAIL' end);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
  b := coalesce((select jsonb_typeof(public.public_competition_seasons((select c.public_slug from public.competitions c where c.published_at is not null and c.public_slug is not null limit 1))) = 'array'), true);
  b2 := false;
  begin
    perform public.competition_seasons(v_comp);
  exception when others then b2 := true;
  end;
  execute 'reset role';
  insert into rls_results values (233,'a stranger reads a league''s published seasons, not the app''s list', case when b and b2 then 'PASS' else 'FAIL' end);
  select count(*) into n from pg_trigger where tgname in ('fixtures_season_over', 'match_sheets_season_over', 'match_events_season_over', 'competition_entries_season_over', 'competitions_season_over');
  insert into rls_results values (234,'a finished season''s tables carry the read-only guard (0279)', case when n = 5 then 'PASS' else 'FAIL' end);

  -- 240–241 (0287): a competition's setup list is the organiser's; a parent cannot name a division.
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  b := public.competition_setup(v_comp) is null;
  b2 := false;
  begin
    perform public.add_division(v_comp, 'RLS Division');
  exception when others then b2 := true;
  end;
  execute 'reset role';
  insert into rls_results values (240,'a parent gets no setup list for a competition (0287)', case when b then 'PASS' else 'FAIL' end);
  insert into rls_results values (241,'a parent cannot name a division (0287)', case when b2 then 'PASS' else 'FAIL' end);

  -- 238–239 (0285): a switched-off feature is off through its function too;
  -- a squad with players on it cannot be deleted, even by an owner.
  perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.set_feature(ACAD_A, 'scheduled_messages', false);
  b := false;
  begin
    perform public.schedule_message(v_u8, 'RLS 238: a line for later', now() + interval '1 day', false);
  exception when others then b := true;
  end;
  perform public.set_feature(ACAD_A, 'scheduled_messages', true);
  b2 := false;
  begin
    delete from public.teams where id = (select pl.team_id from public.players pl where pl.academy_id = ACAD_A and pl.team_id is not null limit 1);
  exception when others then b2 := true;
  end;
  execute 'reset role';
  insert into rls_results values (238,'with Scheduled messages off, scheduling one is refused (0285)', case when b then 'PASS' else 'FAIL' end);
  insert into rls_results values (239,'a squad with players on it cannot be deleted (0285)', case when b2 then 'PASS' else 'FAIL' end);
  -- 245 (0290). The service role — a script, an operator — may delete a squad with history; a person may not (239).
  declare
    v_t uuid; ok_svc boolean := false;
  begin
    insert into public.teams (academy_id, name, age_group, season) values (ACAD_A, 'RLS 245 squad', 'U10', '2099') returning id into v_t;
    insert into public.team_members (academy_id, team_id, profile_id, role) values (ACAD_A, v_t, PARENT, 'parent');
    perform set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
    begin
      delete from public.teams where id = v_t;
      ok_svc := not exists (select 1 from public.teams where id = v_t);
    exception when others then ok_svc := false;
    end;
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    delete from public.team_members where team_id = v_t;
    delete from public.teams where id = v_t;
    insert into rls_results values (245,'the service role (a script) may delete a squad with members on it; a person still may not (0290)', case when ok_svc then 'PASS' else 'FAIL' end);
  end;
  -- 246 (0291). An answer to a called-off game is refused; the same game put back on takes it.
  declare
    v_e uuid; v_kid uuid; off_refused boolean := false; on_ok boolean := false;
  begin
    select pg.player_id into v_kid from public.player_guardians pg join public.players pl on pl.id = pg.player_id and pl.team_id = '00000000-0000-0000-0000-0000000d0008' where pg.profile_id = PARENT limit 1;
    insert into public.events (academy_id, team_id, type, title, starts_at, ends_at, cancelled_at, cancellation_reason)
      values (ACAD_A, '00000000-0000-0000-0000-0000000d0008', 'match', 'rls probe 246', now() + interval '4 days', now() + interval '4 days 1 hour', now(), 'wet_weather') returning id into v_e;
    perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    begin
      insert into public.event_rsvps (academy_id, event_id, profile_id, player_id, status) values (ACAD_A, v_e, PARENT, v_kid, 'yes');
    exception when others then off_refused := true;
    end;
    execute 'reset role';
    update public.events set cancelled_at = null, cancellation_reason = null where id = v_e;
    execute 'set local role authenticated';
    begin
      insert into public.event_rsvps (academy_id, event_id, profile_id, player_id, status) values (ACAD_A, v_e, PARENT, v_kid, 'yes');
      on_ok := true;
    exception when others then on_ok := false;
    end;
    execute 'reset role';
    delete from public.events where id = v_e;
    -- The claims go back to the owner's, as the checks after this expect.
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (246,'an answer to a called-off game is refused; back on, it is taken (0291)', case when off_refused and on_ok then 'PASS' else 'FAIL (off refused '||off_refused||', on taken '||on_ok||')' end);
  end;

  -- 236–237 (0284): the club's PlayFootball import is the registrations
  -- people's to read, not a parent's; a family claims their child only with
  -- name, birthday AND FFA number together.
  insert into public.playfootball_rows (academy_id, full_name, dob, ffa_number, status)
  values (ACAD_A, 'Rls Probe Child', '2016-03-04', '99900001', 'registered');
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.playfootball_rows where ffa_number = '99900001';
  b := coalesce((public.claim_playfootball_child(ACAD_A, 'rls probe child', '2016-03-04', '999 00001')->>'found')::boolean, false);
  b2 := not coalesce((public.claim_playfootball_child(ACAD_A, 'rls probe child', '2016-03-04', '99900002')->>'found')::boolean, false)
        and not coalesce((public.claim_playfootball_child(ACAD_A, 'someone else', '2016-03-04', '99900001')->>'found')::boolean, false);
  execute 'reset role';
  insert into rls_results values (236,'a parent reads none of the club''s PlayFootball import (0284)', case when n = 0 then 'PASS' else 'FAIL ('||n||' visible)' end);
  insert into rls_results values (237,'a family claims their child with name, birthday and FFA number together, and nothing less (0284)', case when b and b2 then 'PASS' else 'FAIL' end);
  delete from public.playfootball_rows where ffa_number = '99900001';

  -- 235 (0282): the committee that runs the club reads the setup checklist —
  -- a President who is not an owner gets it; a parent still gets nothing.
  perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.grant_club_role(ACAD_A, MARCUS, 'president');
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  b := public.setup_progress(ACAD_A) is not null;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  b2 := public.setup_progress(ACAD_A) is null;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.revoke_club_role((select id from public.club_roles where academy_id = ACAD_A and profile_id = MARCUS and role = 'president'));
  execute 'reset role';
  insert into rls_results values (235,'a President who is not an owner reads the setup checklist; a parent still does not (0282)', case when b and b2 then 'PASS' else 'FAIL' end);

  -- 247–249 (0293, the security pass): what the advisors warned about stays closed.
  select count(*) into n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
   where ns.nspname in ('public','app_private') and p.prokind = 'f'
     and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
     and (p.proconfig is null or not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'));
  insert into rls_results values (247,'every function of ours has a fixed search_path (0293)', case when n = 0 then 'PASS' else 'FAIL: '||n||' without' end);
  select count(*) into n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
   where ns.nspname in ('public','app_private') and p.prokind = 'f' and p.prorettype = 'trigger'::regtype
     and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
     and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'));
  insert into rls_results values (248,'no trigger function can be called by name through the API (0293)', case when n = 0 then 'PASS' else 'FAIL: '||n||' callable' end);
  select count(*) into n from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
   where ns.nspname = 'public' and c.relkind = 'r'
     and (not c.relrowsecurity or not exists (select 1 from pg_policy where polrelid = c.oid));
  insert into rls_results values (249,'every table has RLS on and says who may touch it, even if nobody (0293)', case when n = 0 then 'PASS' else 'FAIL: '||n||' tables' end);

  -- 250 (0298): a league's own games are for the people who run the league.
  -- Its owner reads them; a coach and a parent of a club ENTERED in its
  -- competition, and somebody from another club, get nothing — they read
  -- the draw through their own screens.
  declare
    v_owner boolean; v_coach boolean; v_parent boolean; v_out boolean;
    SPL constant uuid := '00000000-0000-0000-0000-0000000a0003';
  begin
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    v_owner := jsonb_typeof(public.league_games(SPL, 60) -> 'games') = 'array';
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    v_coach := public.league_games(SPL, 60) is null;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    v_parent := public.league_games(SPL, 60) is null;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    v_out := public.league_games(SPL, 60) is null and public.league_games(ACAD_A, 60) is null;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (250,'a league''s games are read by the people who run it, and by nobody else (0298)',
      case when coalesce(v_owner, false) and coalesce(v_coach, false) and coalesce(v_parent, false) and coalesce(v_out, false) then 'PASS'
           else 'FAIL (owner reads '||coalesce(v_owner::text,'null')||', entered club''s coach refused '||coalesce(v_coach::text,'null')
                ||', parent refused '||coalesce(v_parent::text,'null')||', outsider refused '||coalesce(v_out::text,'null')||')' end);
  end;

  -- 251 (0299): a coordinator adds a team in the age group they coordinate
  -- and nowhere else; a coach and a parent add none. Rolled back.
  declare
    v_in boolean := false; v_outside boolean := false; v_coach_no boolean := false; v_parent_no boolean := false;
    r251 text := 'FAIL (never ran)';
  begin
    begin
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.grant_club_role(ACAD_A, MARCUS, 'coordinator', 'age_group', null, 'U97', null);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        insert into public.teams (academy_id, name, age_group, season) values (ACAD_A, 'RLS Probe U97', 'U97', '2099');
        v_in := true;
      exception when others then v_in := false;
      end;
      begin
        insert into public.teams (academy_id, name, age_group, season) values (ACAD_A, 'RLS Probe U98', 'U98', '2099');
      exception when others then v_outside := true;
      end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        insert into public.teams (academy_id, name, age_group, season) values (ACAD_A, 'RLS Probe Parent', 'U97', '2099');
      exception when others then v_parent_no := true;
      end;
      execute 'reset role';
      delete from public.club_roles where academy_id = ACAD_A and profile_id = MARCUS and role = 'coordinator' and age_group = 'U97';
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        insert into public.teams (academy_id, name, age_group, season) values (ACAD_A, 'RLS Probe Coach', 'U97', '2099');
      exception when others then v_coach_no := true;
      end;
      execute 'reset role';
      r251 := case when v_in and v_outside and v_coach_no and v_parent_no then 'PASS'
                   else 'FAIL (own group added '||v_in||', other group refused '||v_outside||', coach refused '||v_coach_no||', parent refused '||v_parent_no||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r251 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (251,'a coordinator adds a team in their own age group and nowhere else; a coach and a parent add none (0299)', r251);
  end;

  -- 260–261 (0304): "Going to all training". A parent answers every
  -- scheduled session for their OWN child in one call and for nobody
  -- else's; a called-off session takes no answer; an answer already given
  -- is left as it was. And my_training names only the caller's children.
  declare
    r260 text := 'FAIL (did not finish)'; r261 text := 'FAIL (did not finish)';
    LEO   constant uuid := '00000000-0000-0000-0000-0000000e0001';
    ARJUN constant uuid := '00000000-0000-0000-0000-0000000e0002';
    U8    constant uuid := '00000000-0000-0000-0000-0000000d0008';
    E_ON  constant uuid := '00000000-0000-0000-0000-00000000f260';
    E_OFF constant uuid := '00000000-0000-0000-0000-00000000f261';
    E_NO  constant uuid := '00000000-0000-0000-0000-00000000f262';
    v_refused boolean := false; v_res jsonb; v_on boolean; v_off boolean; v_kept boolean; v_arjun int;
    v_mine jsonb; v_theirs jsonb; v_out jsonb;
  begin
    begin
      execute 'reset role';
      insert into public.events (id, academy_id, team_id, type, title, starts_at, created_by) values
        (E_ON,  ACAD_A, U8, 'training', 'rls probe training on',  now() + interval '200 days', COACH),
        (E_OFF, ACAD_A, U8, 'training', 'rls probe training off', now() + interval '201 days', COACH),
        (E_NO,  ACAD_A, U8, 'training', 'rls probe training no',  now() + interval '202 days', COACH);
      update public.events set cancelled_at = now() where id = E_OFF;
      insert into public.event_rsvps (academy_id, event_id, profile_id, player_id, status, note)
        values (ACAD_A, E_NO, PARENT, LEO, 'no', 'school camp');
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        perform public.answer_all_training(ARJUN);
      exception when insufficient_privilege then v_refused := true;
      end;
      v_res := public.answer_all_training(LEO);
      v_mine := public.my_training(ACAD_A, 400);
      execute 'reset role';
      v_on   := exists (select 1 from public.event_rsvps where event_id = E_ON and player_id = LEO and profile_id = PARENT and status = 'yes');
      v_off  := not exists (select 1 from public.event_rsvps where event_id = E_OFF);
      v_kept := (select count(*) = 1 and bool_and(status = 'no') from public.event_rsvps where event_id = E_NO and player_id = LEO);
      select count(*) into v_arjun from public.event_rsvps where event_id in (E_ON, E_OFF, E_NO) and player_id = ARJUN;
      r260 := case when v_refused and v_on and v_off and v_kept and v_arjun = 0 and (v_res ->> 'count')::int >= 1 then 'PASS'
                   else 'FAIL (another family''s child refused '||v_refused||', own child answered '||coalesce(v_on::text,'null')
                        ||', called-off left alone '||coalesce(v_off::text,'null')||', an "out" kept '||coalesce(v_kept::text,'null')
                        ||', rows for the other child '||v_arjun||')' end;
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_out := public.my_training(ACAD_A, 400);
      execute 'reset role';
      r261 := case when jsonb_array_length(v_mine -> 'children') = 2
                    and not exists (select 1 from jsonb_array_elements(v_mine -> 'children') c
                                     where not exists (select 1 from public.player_guardians pg where pg.player_id = (c ->> 'id')::uuid and pg.profile_id = PARENT))
                    and (v_mine -> 'events' -> E_ON::text) = '["Leo", "Zoe"]'::jsonb
                    and (v_out is null or jsonb_array_length(v_out -> 'children') = 0
                         or not exists (select 1 from jsonb_array_elements(v_out -> 'children') c
                                         join public.players pl on pl.id = (c ->> 'id')::uuid where pl.academy_id = ACAD_A))
                   then 'PASS'
                   else 'FAIL (mine: '||coalesce((v_mine -> 'children')::text,'null')||'; the probe''s names: '||coalesce((v_mine -> 'events' -> E_ON::text)::text,'null')
                        ||'; an outsider: '||coalesce(left(v_out::text, 120),'null')||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r260 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (260,'a parent answers all training for their own child only; a called-off session and an answer already given are left alone (0304)', r260);
    insert into rls_results values (261,'my_training names the caller''s own children and nobody else''s (0304)', r261);
  end;

  -- 0307: a feature outside the core is added, not removed (the simplicity rebuild).
  declare
    r270 text := 'FAIL (did not finish)'; r271 text := 'FAIL (did not finish)';
    v_parent_refused boolean := false; v_direct_refused boolean := false;
    v_before text[]; v_after text[]; v_gone text[]; v_out text[]; v_out_rows int;
  begin
    begin
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        perform public.set_extra(ACAD_A, 'kit', true);
      exception when insufficient_privilege then v_parent_refused := true;
      end;
      begin
        insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'kit');
      exception when others then v_direct_refused := true;
      end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      v_before := public.extras_on(ACAD_A);
      perform public.set_extra(ACAD_A, 'rls_probe_extra', true);
      v_after := public.extras_on(ACAD_A);
      perform public.set_extra(ACAD_A, 'rls_probe_extra', false);
      v_gone := public.extras_on(ACAD_A);
      execute 'reset role';
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'rls_probe_extra');
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_out := public.extras_on(ACAD_A);
      select count(*) into v_out_rows from public.academy_extras where academy_id = ACAD_A;
      execute 'reset role';
      r270 := case when v_parent_refused and v_direct_refused and not ('rls_probe_extra' = any(v_before))
                    and 'rls_probe_extra' = any(v_after) and not ('rls_probe_extra' = any(v_gone)) then 'PASS'
                   else 'FAIL (a parent refused '||v_parent_refused||', a direct insert refused '||v_direct_refused
                        ||', after '||coalesce(v_after::text,'null')||', removed '||coalesce(v_gone::text,'null')||')' end;
      r271 := case when coalesce(array_length(v_out, 1), 0) = 0 and v_out_rows = 0 then 'PASS'
                   else 'FAIL (another club read '||coalesce(v_out::text,'null')||' and '||v_out_rows||' rows)' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r270 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (270,'only the people who run a club add or remove a feature, and never by writing the table (0307)', r270);
    insert into rls_results values (271,'another club reads none of a club''s added features (0307)', r271);
  end;

  -- 0317: a shared tournament link — a claim waits for the organiser, and the running score.
  declare
    r300 text := 'FAIL (did not finish)'; r301 text := 'FAIL (did not finish)'; r302 text := 'FAIL (did not finish)'; r303 text := 'FAIL (did not finish)';
    v_c uuid; v_e1 uuid; v_e2 uuid; v_fx uuid; v_claim uuid; v_first jsonb; v_second jsonb; v_pub jsonb; v_fin jsonb; v_tap jsonb;
    v_self_approve boolean := false; v_direct_claim boolean := false; v_early_finish boolean := false; v_entry_club uuid;
    v_list_refused boolean := false; v_claim_rows int := 0; v_out_approve boolean := false;
    v_tap_refused boolean := false; v_tally_refused boolean := false; v_fx_status text; v_parent_name text; v_tally_rows int := -1;
  begin
    begin
      select full_name into v_parent_name from public.profiles where id = PARENT;
      insert into public.competitions (organiser_id, name, type, status, mode, visibility, public_slug, published_at, created_by)
      values (ACAD_A, 'RLS Probe Cup', 'tournament', 'active', 'managed', 'participants', 'rls-probe-cup', now(), COACH) returning id into v_c;
      insert into public.competition_entries (competition_id, display_name, division, group_label) values (v_c, 'RLS Probe Lions', 'U10', 'A') returning id into v_e1;
      insert into public.competition_entries (competition_id, display_name, division, group_label) values (v_c, 'RLS Probe Tigers', 'U10', 'A') returning id into v_e2;
      insert into public.fixtures (competition_id, division, group_label, round, home_entry_id, away_entry_id, starts_at)
      values (v_c, 'U10', 'A', 'Round 1', v_e1, v_e2, now()) returning id into v_fx;

      -- A parent of the organiser's own club claims a team from the public link: it waits.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_first := public.claim_entry('rls-probe-cup', v_e1);
      execute 'reset role';
      select id into v_claim from public.entry_claims where entry_id = v_e1 and profile_id = PARENT and status = 'pending';
      execute 'set local role authenticated';
      begin
        perform public.decide_entry_claim(v_claim, true);
      exception when insufficient_privilege then v_self_approve := true;
      end;
      begin
        insert into public.entry_claims (competition_id, entry_id, profile_id, status) values (v_c, v_e2, PARENT, 'approved');
      exception when others then v_direct_claim := true;
      end;
      begin
        perform public.finish_entry_claim(v_e1);
      exception when insufficient_privilege then v_early_finish := true;
      end;
      -- The direct write a stranger would try: the entry itself.
      update public.competition_entries set academy_id = ACAD_B where id = v_e1;
      execute 'reset role';
      select academy_id into v_entry_club from public.competition_entries where id = v_e1;

      -- A second person: the team is taken, and that is all they hear.
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_second := public.claim_entry('rls-probe-cup', v_e1);
      begin
        perform public.entry_claims_waiting(v_c);
      exception when insufficient_privilege then v_list_refused := true;
      end;
      begin
        select count(*) into v_claim_rows from public.entry_claims;
      exception when insufficient_privilege then v_claim_rows := 0;
      end;
      begin
        perform public.decide_entry_claim(v_claim, true);
      exception when insufficient_privilege then v_out_approve := true;
      end;
      begin
        perform public.tap_score(v_fx, 1, 0, false);
      exception when insufficient_privilege then v_tap_refused := true;
      end;
      begin
        insert into public.fixture_tallies (fixture_id, competition_id, home, away) values (v_fx, v_c, 9, 0);
      exception when others then v_tally_refused := true;
      end;
      execute 'reset role';

      -- A stranger with no account reads the page's team header: teams, never a person.
      perform set_config('request.jwt.claims', json_build_object('role','anon')::text, true);
      execute 'set local role anon';
      v_pub := public.public_team_link('rls-probe-cup');
      execute 'reset role';

      -- The organiser keeps the score and approves; the coach's return finishes it.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      perform public.tap_score(v_fx, 1, 0, false);
      select count(*) into v_tally_rows from public.fixture_tallies where fixture_id = v_fx and home = 1;
      v_tap := public.tap_score(v_fx, 2, 1, true);
      perform public.decide_entry_claim(v_claim, true);
      execute 'reset role';
      select status::text into v_fx_status from public.fixtures where id = v_fx and home_score = 2 and away_score = 1;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_fin := public.finish_entry_claim(v_e1);
      execute 'reset role';

      r300 := case when v_first->>'state' = 'pending' and v_self_approve and v_direct_claim and v_early_finish and v_entry_club is null
                    and v_out_approve and v_fin->>'state' = 'done'
                    and exists (select 1 from public.competition_entries where id = v_e1 and team_id = (v_fin->>'team_id')::uuid and academy_id = (v_fin->>'academy_id')::uuid)
                   then 'PASS'
                   else 'FAIL (first '||coalesce(v_first::text,'null')||', approving your own refused '||v_self_approve||', a direct claim refused '||v_direct_claim
                        ||', finishing early refused '||v_early_finish||', the entry''s club after a direct write '||coalesce(v_entry_club::text,'none')
                        ||', a stranger approving refused '||v_out_approve||', finished '||coalesce(v_fin::text,'null')||')' end;
      r301 := case when v_second->>'state' = 'claimed' and v_second::text not like '%'||v_parent_name||'%' and v_list_refused and v_claim_rows = 0 then 'PASS'
                   else 'FAIL (the second person heard '||coalesce(v_second::text,'null')||', the list refused '||v_list_refused||', rows read '||v_claim_rows||')' end;
      r302 := case when v_pub is not null and v_pub::text not like '%'||v_parent_name||'%' and v_pub::text !~* '@|profile|email|phone'
                    and (select bool_and(k in ('type','starts_on','ends_on','timezone','team_links','entries','live')) from jsonb_object_keys(v_pub) k)
                    and (select bool_and((select bool_and(k in ('id','name','division','group','claimed')) from jsonb_object_keys(x) k)) from jsonb_array_elements(v_pub->'entries') x)
                    and exists (select 1 from jsonb_array_elements(v_pub->'entries') x where (x->>'id')::uuid = v_e1 and (x->>'claimed')::boolean)
                    and exists (select 1 from jsonb_array_elements(v_pub->'entries') x where (x->>'id')::uuid = v_e2 and not (x->>'claimed')::boolean)
                   then 'PASS' else 'FAIL ('||coalesce(left(v_pub::text, 300),'null')||')' end;
      r303 := case when v_tap_refused and v_tally_refused and v_tally_rows = 1 and v_tap->>'state' = 'final' and v_fx_status = 'final'
                    and not exists (select 1 from public.fixture_tallies where fixture_id = v_fx) then 'PASS'
                   else 'FAIL (a stranger''s tap refused '||v_tap_refused||', a direct tally refused '||v_tally_refused||', the organiser''s tap kept '||v_tally_rows
                        ||', full time '||coalesce(v_tap::text,'null')||', the fixture '||coalesce(v_fx_status,'not final')||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r300 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (300,'a team claimed from a public link waits for the organiser: nobody approves their own, writes a claim or the entry directly, or finishes before the yes (0317)', r300);
    insert into rls_results values (301,'a second person hears only that the team is taken; another club reads no claim and no list (0317)', r301);
    insert into rls_results values (302,'a stranger reads teams, groups and whether each is taken from a shared link — never a person (0317)', r302);
    insert into rls_results values (303,'only the organiser or a team''s coach keeps a game''s score, never by writing the tally; full time writes the fixture (0317)', r303);
  end;

  -- 0324: a club founded by claiming one team is asked for two-step only once it has a second team or a second person running it.
  declare
    r320 text := 'FAIL (did not finish)'; r321 text := 'FAIL (did not finish)'; r322 text := 'FAIL (did not finish)'; r323 text := 'FAIL (did not finish)';
    r324 text := 'FAIL (did not finish)'; r325 text := 'FAIL (did not finish)';
    v_s_wait text; v_s_plain text; v_s_grown text; v_s_back text; v_s_other text; v_asked_before timestamptz; v_asked_after timestamptz; v_forged_asked timestamptz; v_unforged timestamptz; v_plain_asked timestamptz;
    v_c uuid; v_e uuid; v_claim uuid; v_fin jsonb; v_club uuid; v_plain uuid; v_tm2 uuid; v_n int;
    v_marked boolean; v_exempt_staff boolean; v_plain_staff boolean; v_plain_marked boolean; v_st jsonb; v_st_plain jsonb;
    v_team_staff boolean; v_team_st jsonb; v_team_aal2 boolean; v_back_staff boolean;
    v_admin_staff boolean; v_admin_st jsonb; v_second_staff boolean; v_admin_aal2 boolean;
    v_forged boolean; v_forged_insert boolean;
  begin
    begin
      insert into public.competitions (organiser_id, name, type, status, mode, visibility, public_slug, published_at, created_by)
      values (ACAD_A, 'RLS Probe Claim Cup', 'tournament', 'active', 'managed', 'participants', 'rls-probe-claim-cup', now(), COACH) returning id into v_c;
      insert into public.competition_entries (competition_id, display_name, division, group_label) values (v_c, 'RLS Probe Aardvarks', 'U10', 'A') returning id into v_e;

      -- A parent who runs nothing claims the team, the organiser approves, and their return founds a one-team club.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated','aal','aal1')::text, true);
      execute 'set local role authenticated';
      perform public.claim_entry('rls-probe-claim-cup', v_e);
      execute 'reset role';
      select id into v_claim from public.entry_claims where entry_id = v_e and profile_id = PARENT and status = 'pending';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      perform public.decide_entry_claim(v_claim, true);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated','aal','aal1')::text, true);
      execute 'set local role authenticated';
      v_fin := public.finish_entry_claim(v_e);
      v_club := (v_fin->>'academy_id')::uuid;
      -- 320. One team, one owner, a password alone: the powers are there and the wall has nothing to ask about this club.
      v_exempt_staff := coalesce(app_private.is_academy_staff(v_club), false);
      v_st := public.two_step_status();
      -- An ordinary new club, made the ordinary way by the same person: asked, as ever.
      v_plain := public.create_academy('RLS Probe Plain FC', 'club');
      v_plain_staff := coalesce(app_private.is_academy_staff(v_plain), false);
      v_st_plain := public.two_step_status();
      -- 325. The word Settings prints: not yet for the claimed club, required for the ordinary one.
      v_s_wait := public.two_step_state(v_club);
      v_s_plain := public.two_step_state(v_plain);
      -- 324. The mark is not a browser's to write: an owner cannot stamp their exempt club as asked...
      update public.academies set two_step_asked_at = now() where id = v_club;
      execute 'reset role';
      select two_step_asked_at into v_forged_asked from public.academies where id = v_club;
      select founded_by_claim into v_marked from public.academies where id = v_club;
      select founded_by_claim into v_plain_marked from public.academies where id = v_plain;
      select count(*) into v_n from public.teams where academy_id = v_club;

      -- 323. Nobody writes the mark: an owner with both steps done cannot give it to their club, nor insert a club that has it.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      update public.academies set founded_by_claim = true where id = v_plain;
      insert into public.academies (name, slug, type, primary_colour, created_by, founded_by_claim)
      values ('RLS Probe Forged FC', 'rls-probe-forged-fc', 'club', '#333333', PARENT, true);
      execute 'reset role';
      select founded_by_claim into v_forged from public.academies where id = v_plain;
      select founded_by_claim into v_forged_insert from public.academies where slug = 'rls-probe-forged-fc';

      -- 321. A second team: asked, as at any club — no powers on a password alone, all of them with the second step.
      insert into public.teams (academy_id, name, age_group, season, status, created_by)
      values (v_club, 'RLS Probe Aardvarks U12', 'U12', '2026', 'active', PARENT) returning id into v_tm2;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated','aal','aal1')::text, true);
      execute 'set local role authenticated';
      v_team_staff := coalesce(app_private.is_academy_staff(v_club), false);
      v_team_st := public.two_step_status();
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      v_team_aal2 := coalesce(app_private.is_academy_staff(v_club), false);
      v_s_grown := public.two_step_state(v_club);
      execute 'reset role';
      select two_step_asked_at into v_asked_before from public.academies where id = v_club;
      select two_step_asked_at into v_plain_asked from public.academies where id = v_plain;
      -- That squad ended, it is a one-team club again — and still asked (0333).
      update public.teams set status = 'ended' where id = v_tm2;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated','aal','aal1')::text, true);
      execute 'set local role authenticated';
      v_back_staff := coalesce(app_private.is_academy_staff(v_club), false);
      v_s_back := public.two_step_state(v_club);
      -- ...nor wipe the mark once it is there.
      update public.academies set two_step_asked_at = null where id = v_club;
      execute 'reset role';
      select two_step_asked_at into v_asked_after from public.academies where id = v_club;
      -- Somebody who does not run the club is told nothing.
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      v_s_other := public.two_step_state(v_club);
      execute 'reset role';

      -- 322. A second person running it: asked — the founder and the new admin both.
      insert into public.staff_clearances (academy_id, profile_id, kind, number, outcome, expires_on, verified_by)
      values (v_club, MARCUS, 'wwcc', 'RLS322', 'cleared', current_date + 300, PARENT) on conflict do nothing;
      insert into public.academy_members (academy_id, profile_id, role, status) values (v_club, MARCUS, 'admin', 'active');
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated','aal','aal1')::text, true);
      execute 'set local role authenticated';
      v_admin_staff := coalesce(app_private.is_academy_staff(v_club), false);
      v_admin_st := public.two_step_status();
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated','aal','aal1')::text, true);
      execute 'set local role authenticated';
      v_second_staff := coalesce(app_private.is_academy_staff(v_club), false);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      v_admin_aal2 := coalesce(app_private.is_academy_staff(v_club), false);
      execute 'reset role';

      r320 := case when v_fin->>'state' = 'done' and v_marked and v_n = 1 and v_exempt_staff
                    and v_st->>'where' is distinct from 'RLS Probe Aardvarks'
                    and not v_plain_marked and not v_plain_staff and (v_st_plain->>'required')::boolean and v_st_plain->>'where' = 'RLS Probe Plain FC'
                   then 'PASS'
                   else 'FAIL (finished '||coalesce(v_fin::text,'null')||', marked '||coalesce(v_marked::text,'null')||', teams '||v_n||', the founder is staff on a password '||v_exempt_staff
                        ||', status '||coalesce(v_st::text,'null')||'; an ordinary club marked '||coalesce(v_plain_marked::text,'null')||', its owner staff on a password '||v_plain_staff
                        ||', status '||coalesce(v_st_plain::text,'null')||')' end;
      r321 := case when not v_team_staff and (v_team_st->>'required')::boolean and v_team_st->>'where' = 'RLS Probe Aardvarks' and v_team_aal2 and not v_back_staff then 'PASS'
                   else 'FAIL (staff on a password with two teams '||v_team_staff||', status '||coalesce(v_team_st::text,'null')||', staff with the second step '||v_team_aal2
                        ||', staff on a password once the second squad ended '||v_back_staff||')' end;
      r322 := case when not v_admin_staff and not v_second_staff and (v_admin_st->>'required')::boolean and v_admin_st->>'where' = 'RLS Probe Aardvarks' and v_admin_aal2 then 'PASS'
                   else 'FAIL (the founder staff on a password with a second admin '||v_admin_staff||', the second admin '||v_second_staff
                        ||', status '||coalesce(v_admin_st::text,'null')||', the founder with the second step '||v_admin_aal2||')' end;
      r323 := case when v_forged is false and v_forged_insert is false then 'PASS'
                   else 'FAIL (an owner''s update left it '||coalesce(v_forged::text,'null')||', an insert left it '||coalesce(v_forged_insert::text,'null')||')' end;
      r324 := case when v_forged_asked is null and v_asked_before is not null and v_asked_after = v_asked_before and v_plain_asked is null then 'PASS'
                   else 'FAIL (an owner''s stamp left '||coalesce(v_forged_asked::text,'null')||', marked at the second team '||coalesce(v_asked_before::text,'null')
                        ||', after an owner''s wipe '||coalesce(v_asked_after::text,'null')||', an ordinary club marked '||coalesce(v_plain_asked::text,'null')||')' end;
      r325 := case when v_s_wait = 'waiting' and v_s_plain = 'required' and v_s_grown = 'required' and v_s_back = 'required' and v_s_other is null
                    and not has_function_privilege('anon', 'public.two_step_state(uuid)', 'execute') then 'PASS'
                   else 'FAIL (one team '||coalesce(v_s_wait,'null')||', ordinary '||coalesce(v_s_plain,'null')||', two teams '||coalesce(v_s_grown,'null')
                        ||', shrunk back '||coalesce(v_s_back,'null')||', an outsider '||coalesce(v_s_other,'null')||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r320 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (320,'a club founded by claiming one team is not asked for two-step while it has one team and one owner; an ordinary new club still is (0324)', r320);
    insert into rls_results values (321,'the same club with a second team is asked, as any club — and still once that squad has ended (0324, 0333)', r321);
    insert into rls_results values (322,'the same club with a second owner or admin is asked — both of them (0324)', r322);
    insert into rls_results values (323,'nobody gives a club the claim-founded mark by writing it (0324)', r323);
    insert into rls_results values (324,'the day a claimed club grew is kept, and no owner stamps or wipes it (0333)', r324);
    insert into rls_results values (325,'Settings is told not yet, required, or nothing to an outsider (0333)', r325);
  end;

  -- 0334: an invite's email count is the server's — the organiser cannot reset it, and nobody else reads the invite.
  declare
    r326 text := 'FAIL (did not finish)';
    v_c uuid; v_i uuid; v_count int; v_at timestamptz; v_new_count int; v_seen int; v_name text;
  begin
    begin
      insert into public.competitions (organiser_id, name, type, status, mode, visibility, created_by)
      values (ACAD_A, 'RLS Probe Invite Cup', 'tournament', 'active', 'managed', 'participants', COACH) returning id into v_c;
      insert into public.competition_invites (competition_id, club_name, invited_by, emailed_at, emailed_count)
      values (v_c, 'RLS Probe Invited FC', COACH, now(), 3) returning id into v_i;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      update public.competition_invites set emailed_count = 0, emailed_at = null, club_name = 'RLS Probe Renamed FC' where id = v_i;
      insert into public.competition_invites (competition_id, club_name, invited_by, emailed_count) values (v_c, 'RLS Probe Second FC', COACH, 2);
      execute 'reset role';
      select emailed_count, emailed_at, club_name into v_count, v_at, v_name from public.competition_invites where id = v_i;
      select emailed_count into v_new_count from public.competition_invites where competition_id = v_c and club_name = 'RLS Probe Second FC';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_seen from public.competition_invites where competition_id = v_c;
      execute 'reset role';
      r326 := case when v_count = 3 and v_at is not null and v_name = 'RLS Probe Renamed FC' and v_new_count = 0 and v_seen = 0 then 'PASS'
                   else 'FAIL (count after the organiser''s reset '||coalesce(v_count::text,'null')||', at '||coalesce(v_at::text,'null')||', renamed '||coalesce(v_name,'null')
                        ||', an inserted count '||coalesce(v_new_count::text,'null')||', an outsider reads '||v_seen||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then r326 := 'FAIL (stopped: '||sqlerrm||')'; end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (326,'an invite''s email count is the server''s: the organiser renames the invite but cannot reset the count, and an outsider reads no invite (0334)', r326);
  end;

  -- 0336: a message from the support page — written by the server only, read by the platform admins only.
  declare
    r327 text := 'FAIL (did not finish)'; r328 text := 'FAIL (did not finish)'; r329 text := 'FAIL (did not finish)';
    v_m uuid; v_anon_ins boolean := false; v_auth_ins boolean := false; v_anon_seen int := -1; v_parent_seen int; v_admin_seen int;
    v_upd int; v_del int; v_refused boolean := false; v_done timestamptz; v_msg text;
  begin
    begin
      insert into public.contact_messages (name, email, message) values ('RLS Probe', 'probe@example.org', 'rls probe message') returning id into v_m;
      insert into public.platform_admins (profile_id, note) values (COACH, 'rls probe') on conflict do nothing;

      -- 327. No browser writes one: not a visitor, not a signed-in parent.
      perform set_config('request.jwt.claims', json_build_object('role','anon')::text, true);
      execute 'set local role anon';
      begin
        insert into public.contact_messages (name, email, message) values ('Direct', 'direct@example.org', 'direct insert by anon');
        v_anon_ins := true;
      exception when others then null; end;
      begin
        select count(*) into v_anon_seen from public.contact_messages;
      exception when others then v_anon_seen := 0; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      begin
        insert into public.contact_messages (name, email, message) values ('Direct', 'direct@example.org', 'direct insert by a parent');
        v_auth_ins := true;
      exception when others then null; end;
      -- 328. A parent reads none, changes none, and cannot tick one off.
      select count(*) into v_parent_seen from public.contact_messages;
      begin
        update public.contact_messages set message = 'changed' where id = v_m;
        get diagnostics v_upd = row_count;
      exception when others then v_upd := 0; end;
      begin
        delete from public.contact_messages where id = v_m;
        get diagnostics v_del = row_count;
      exception when others then v_del := 0; end;
      begin
        perform public.handle_contact_message(v_m, true);
      exception when others then v_refused := true; end;
      execute 'reset role';
      -- 329. A platform admin reads it and ticks it off; the words are not theirs to change.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_admin_seen from public.contact_messages where id = v_m;
      perform public.handle_contact_message(v_m, true);
      begin
        update public.contact_messages set message = 'changed by admin' where id = v_m;
      exception when others then null; end;
      execute 'reset role';
      select handled_at, message into v_done, v_msg from public.contact_messages where id = v_m;

      r327 := case when not v_anon_ins and not v_auth_ins then 'PASS'
                   else 'FAIL (a visitor inserted '||v_anon_ins||', a parent inserted '||v_auth_ins||')' end;
      r328 := case when v_anon_seen = 0 and v_parent_seen = 0 and v_upd = 0 and v_del = 0 and v_refused then 'PASS'
                   else 'FAIL (a visitor reads '||v_anon_seen||', a parent reads '||v_parent_seen||', updates '||v_upd||', deletes '||v_del||', tick refused '||v_refused||')' end;
      r329 := case when v_admin_seen = 1 and v_done is not null and v_msg = 'rls probe message' then 'PASS'
                   else 'FAIL (admin reads '||v_admin_seen||', done '||coalesce(v_done::text,'null')||', message '||coalesce(v_msg,'null')||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r327 := 'FAIL (stopped: '||sqlerrm||')'; r328 := r327; r329 := r327;
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (327,'a message from the support page is written by the server only: no visitor and no signed-in person inserts one (0336)', r327);
    insert into rls_results values (328,'nobody but a platform admin reads, changes, deletes or ticks off a support-page message (0336)', r328);
    insert into rls_results values (329,'a platform admin reads a support-page message and ticks it off, and cannot rewrite it (0336)', r329);
  end;

  -- 0337: block a person in chat — hidden for the blocker only, staff stay, the private line closes in the database, a report still goes.
  declare
    r350 text := 'FAIL (did not finish)'; r351 text := 'FAIL (did not finish)'; r352 text := 'FAIL (did not finish)'; r353 text := 'FAIL (did not finish)';
    PRIYA constant uuid := '00000000-0000-0000-0000-0000000000b2'; -- another U8 parent
    v_mp uuid; v_mc uuid; v_m2 uuid; v_dm uuid; v_staff jsonb; v_plain jsonb; v_rep uuid;
    v_sam_parent int; v_sam_coach int; v_priya_sees int; v_marcus_sees int; v_after int; v_search int;
    v_theirs int; v_mine int; v_ins boolean := false; v_foreign_del int;
    v_open boolean := false; v_post boolean := false; v_own_post boolean := false; v_again boolean := false; v_words text := '';
    v_pushed int;
  begin
    begin
      insert into public.messages (academy_id, channel_id, sender_id, body) values (ACAD_A, v_u8, PRIYA, 'RLS block probe parent') returning id into v_mp;
      insert into public.messages (academy_id, channel_id, sender_id, body) values (ACAD_A, v_u8, MARCUS, 'RLS block probe coach') returning id into v_mc;
      -- The coach and the parent already have a private line.
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      v_dm := public.open_direct_channel(ACAD_A, PARENT);
      execute 'reset role';

      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      v_plain := public.block_person(PRIYA);
      v_staff := public.block_person(MARCUS);
      -- 350. Hidden for the blocker; the coach stays in the squad chat.
      select count(*) filter (where id = v_mp), count(*) filter (where id = v_mc) into v_sam_parent, v_sam_coach from public.channel_messages(v_u8, null, 50);
      select jsonb_array_length(public.search_chat('RLS block probe', 20, ACAD_A)->'messages') into v_search;
      -- 351. The table is the blocker's own.
      select count(*) into v_mine from public.user_blocks;
      begin insert into public.user_blocks (blocker_id, blocked_id) values (PARENT, OUTSIDER); v_ins := true; exception when others then null; end;
      -- 353. A report on a blocked person's message still goes.
      begin v_rep := public.report_message(v_mp, 'bullying', 'rls probe'); exception when others then v_rep := null; end;
      -- 352. The blocker cannot post into the private line either.
      begin insert into public.messages (academy_id, channel_id, sender_id, body) values (ACAD_A, v_dm, PARENT, 'RLS block probe dm mine'); v_own_post := true; exception when others then null; end;
      execute 'reset role';

      perform set_config('request.jwt.claims', json_build_object('sub',PRIYA,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_priya_sees from public.channel_messages(v_u8, null, 50) where id in (v_mp, v_mc);
      select count(*) into v_theirs from public.user_blocks;
      delete from public.user_blocks where blocker_id = PARENT;
      get diagnostics v_foreign_del = row_count;
      execute 'reset role';

      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_marcus_sees from public.channel_messages(v_u8, null, 50) where id in (v_mp, v_mc);
      begin perform public.open_direct_channel(ACAD_A, PARENT); v_open := true; exception when others then v_words := sqlerrm; end;
      begin insert into public.messages (academy_id, channel_id, sender_id, body) values (ACAD_A, v_dm, MARCUS, 'RLS block probe dm'); v_post := true; exception when others then null; end;
      execute 'reset role';

      -- No push to the blocker for a message they will not be shown.
      insert into public.messages (academy_id, channel_id, sender_id, body) values (ACAD_A, v_u8, PRIYA, 'RLS block probe second') returning id into v_m2;
      select count(*) into v_pushed from public.notification_queue q where q.profile_id = PARENT and q.payload->>'message_id' = v_m2::text;

      -- Unblock: everything back.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      perform public.unblock_person(PRIYA);
      perform public.unblock_person(MARCUS);
      select count(*) into v_after from public.channel_messages(v_u8, null, 50) where id in (v_mp, v_mc, v_m2);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      begin insert into public.messages (academy_id, channel_id, sender_id, body) values (ACAD_A, v_dm, MARCUS, 'RLS block probe dm after'); v_again := true; exception when others then null; end;
      execute 'reset role';

      r350 := case when v_sam_parent = 0 and v_sam_coach = 1 and v_search = 1 and v_priya_sees = 2 and v_marcus_sees = 2 and v_after = 3
                        and (v_staff->>'staff')::boolean and not (v_plain->>'staff')::boolean and v_pushed = 0 then 'PASS'
                   else 'FAIL (the blocker sees the parent''s '||v_sam_parent||', the coach''s '||v_sam_coach||', search finds '||v_search||'; the blocked parent sees '||v_priya_sees
                        ||', the coach '||v_marcus_sees||'; after unblocking '||v_after||'; staff said '||coalesce(v_staff::text,'null')||' / '||coalesce(v_plain::text,'null')||'; pushes '||v_pushed||')' end;
      r351 := case when v_mine = 2 and v_theirs = 0 and not v_ins and v_foreign_del = 0 then 'PASS'
                   else 'FAIL (own rows '||v_mine||', another reads '||v_theirs||', a direct insert '||v_ins||', another deleted '||v_foreign_del||')' end;
      r352 := case when not v_open and not v_post and not v_own_post and v_again and v_words = 'You can''t message this person.' then 'PASS'
                   else 'FAIL (blocked person opened '||v_open||' ('||v_words||'), posted '||v_post||'; the blocker posted '||v_own_post||'; after unblocking '||v_again||')' end;
      r353 := case when v_rep is not null then 'PASS' else 'FAIL (the report was refused)' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r350 := 'FAIL (stopped: '||sqlerrm||')'; r351 := r350; r352 := r350; r353 := r350;
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (350,'a blocked parent''s messages are hidden from the blocker alone, in the chat and in search, with no push; a blocked coach stays in the squad chat; unblocking brings it all back (0337)', r350);
    insert into rls_results values (351,'a person reads and removes only their own blocks, and makes one only through block_person (0337)', r351);
    insert into rls_results values (352,'a block closes the private line in the database: no new direct chat, no post from either side, and it opens again on unblock (0337)', r352);
    insert into rls_results values (353,'a report on a blocked person''s message still reaches the Welfare officer (0337)', r353);
  end;

  -- 0313: a tournament in four steps — everything the wizard writes goes through one function.
  declare
    r290 text := 'FAIL (did not finish)'; r291 text := 'FAIL (did not finish)'; r292 text := 'FAIL (did not finish)';
    v_parent_refused boolean := false; v_out_refused boolean := false; v_other_refused boolean := false; v_foreign_refused boolean := false;
    v_made jsonb; v_pre jsonb; v_wz uuid; v_not_wizard uuid; v_entries int; v_kept int; v_public boolean;
    v_probe_slug text := 'rls-probe-cup';
    v_draft jsonb := jsonb_build_object('organiser_id', ACAD_A, 'name', 'RLS Probe Cup',
      'days', jsonb_build_array(jsonb_build_object('date', to_char(current_date + 40, 'YYYY-MM-DD'), 'start', '09:00', 'finish', '15:00')),
      'divisions', jsonb_build_array(jsonb_build_object('name', 'U8', 'format', 'groups_finals', 'game_mins', 20,
        'groups', jsonb_build_array(jsonb_build_array('Probe A', 'Probe B', 'Probe C'), jsonb_build_array('Probe D', 'Probe E', 'Probe F')))),
      'venue', jsonb_build_object('name', 'RLS Probe Park'), 'fields', 2);
  begin
    -- A competition the wizard did not make (any league season), read before any role switch.
    select coalesce((select id from public.competitions where wizard_draft is null limit 1), gen_random_uuid()) into v_not_wizard;
    begin
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin
        perform public.tournament_wizard(v_draft, 'save');
      exception when insufficient_privilege then v_parent_refused := true;
      end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      begin
        perform public.tournament_wizard(v_draft, 'save');
      exception when insufficient_privilege then v_out_refused := true;
      end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      v_made := public.tournament_wizard(v_draft, 'save');
      v_wz := (v_made->>'competition_id')::uuid;
      v_pre := public.tournament_wizard(v_draft || jsonb_build_object('competition_id', v_wz), 'preview');
      begin
        perform public.tournament_wizard(v_draft || jsonb_build_object('competition_id', v_not_wizard), 'save');
      exception when insufficient_privilege then v_foreign_refused := true;
      end;
      execute 'reset role';
      select count(*) into v_entries from public.competition_entries where competition_id = v_wz;
      select count(*) into v_kept from public.fixtures where competition_id = v_wz;
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      begin
        perform public.tournament_wizard(v_draft || jsonb_build_object('competition_id', v_wz, 'name', 'Taken over'), 'save');
      exception when insufficient_privilege then v_other_refused := true;
      end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('role','anon')::text, true);
      execute 'set local role anon';
      -- 0330: nothing of a draft is public — no address in the answer, none on the row, and the
      -- address it would have had (0313 gave it one at the first save) opens nothing.
      v_public := (v_made->>'slug') is not null
               or public.public_match_centre(v_probe_slug) is not null
               or public.public_team_link(v_probe_slug) is not null;
      execute 'reset role';
      v_public := v_public or exists (select 1 from public.competitions where id = v_wz and (public_slug is not null or published_at is not null));
      r290 := case when v_parent_refused and v_out_refused and v_other_refused then 'PASS'
                   else 'FAIL (a parent refused '||v_parent_refused||', another club refused '||v_out_refused||', another club changing it refused '||v_other_refused||')' end;
      r291 := case when v_foreign_refused then 'PASS' else 'FAIL (the wizard changed a competition it did not make)' end;
      r292 := case when v_entries = 6 and v_kept = 0 and jsonb_array_length(v_pre->'preview'->'games') = 9 and not v_public then 'PASS'
                   else 'FAIL ('||v_entries||' teams, '||v_kept||' games kept after a preview, '
                        ||coalesce(jsonb_array_length(v_pre->'preview'->'games')::text,'no')||' previewed, public page '||coalesce(v_public::text,'null')||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r290 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (290,'only the people who run an organisation set up or change a tournament through the wizard (0313)', r290);
    insert into rls_results values (291,'the wizard never touches a competition it did not make (0313)', r291);
    insert into rls_results values (292,'a wizard''s draft is not public — no address, no page — and a preview keeps no game (0313, 0330)', r292);
  end;

  -- 0330–0332: nothing public before Publish, the youngest play first, and the nightly tidy-up of drafts.
  declare
    r340 text := 'FAIL (did not finish)'; r341 text := 'FAIL (did not finish)'; r342 text := 'FAIL (did not finish)';
    r343 text := 'FAIL (did not finish)'; r344 text := 'FAIL (did not finish)'; r345 text := 'FAIL (did not finish)';
    v_day text := to_char(current_date + 41, 'YYYY-MM-DD');
    v_div jsonb; v_draft jsonb; v_made jsonb; v_pre jsonb; v_early jsonb; v_pub jsonb;
    v_wz uuid; v_old uuid; v_young uuid; v_live uuid; v_other uuid;
    v_before boolean; v_after boolean; v_names text; v_ranks text; v_in_order boolean; v_first_is_u8 boolean;
    v_touched_old boolean; v_touched_now boolean; v_listed uuid[]; v_removed int; v_left text;
    v_slug text; v_centre jsonb;
  begin
    -- Sent oldest first and muddled, as a client might: the database puts them in age order.
    select jsonb_agg(jsonb_build_object('name', t.dname, 'format', 'round_robin', 'game_mins', t.dmins,
             'groups', jsonb_build_array(jsonb_build_array(t.dname||' One', t.dname||' Two', t.dname||' Three', t.dname||' Four'))) order by t.dord)
      into v_div
      from (values ('Open', 30, 1), ('U12', 25, 2), ('Mixed', 25, 3), ('U8', 20, 4), ('Under 10s', 25, 5)) t(dname, dmins, dord);
    v_draft := jsonb_build_object('organiser_id', ACAD_A, 'name', 'RLS Probe Youngest Cup',
      'days', jsonb_build_array(jsonb_build_object('date', v_day, 'start', '09:00', 'finish', '15:00')),
      'divisions', v_div, 'venue', jsonb_build_object('name', 'RLS Probe Park'), 'fields', 2);
    begin
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      v_made := public.tournament_wizard(v_draft, 'save');
      v_wz := (v_made->>'competition_id')::uuid;
      v_draft := v_draft || jsonb_build_object('competition_id', v_wz);
      v_pre := public.tournament_wizard(v_draft, 'preview');
      v_early := public.tournament_wizard(v_draft || jsonb_build_object('order', 'earliest'), 'preview');
      execute 'reset role';
      -- Before Publish: no address anywhere, and a stranger opens nothing.
      v_slug := app_private.wizard_slug('RLS Probe Youngest Cup', v_wz);
      perform set_config('request.jwt.claims', json_build_object('role','anon')::text, true);
      execute 'set local role anon';
      v_before := (v_made->>'slug') is null and (v_pre->>'slug') is null
              and public.public_match_centre(v_slug) is null and public.public_team_link(v_slug) is null;
      execute 'reset role';
      v_before := v_before and exists (select 1 from public.competitions where id = v_wz and public_slug is null and published_at is null);
      -- The tidy-up's clock: every call of the wizard sets it.
      update public.competitions set wizard_touched_at = now() - interval '20 days' where id = v_wz;
      select wizard_touched_at < now() - interval '19 days' into v_touched_old from public.competitions where id = v_wz;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      perform public.tournament_wizard(v_draft, 'save');
      execute 'reset role';
      select wizard_touched_at = now() into v_touched_now from public.competitions where id = v_wz;

      -- Three more of the wizard's: one to be 15 days old, one 13, one published and old.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      v_old := (public.tournament_wizard((v_draft - 'competition_id') || jsonb_build_object('name', 'RLS Probe Old Draft'), 'save')->>'competition_id')::uuid;
      v_young := (public.tournament_wizard((v_draft - 'competition_id') || jsonb_build_object('name', 'RLS Probe Young Draft'), 'preview')->>'competition_id')::uuid;
      v_pub := public.tournament_wizard(v_draft, 'publish');
      execute 'reset role';
      v_live := v_wz;
      update public.competitions set wizard_touched_at = now() - interval '15 days' where id = v_old;
      update public.competitions set wizard_touched_at = now() - interval '13 days' where id = v_young;
      update public.competitions set wizard_touched_at = now() - interval '60 days' where id = v_live;
      -- And one the wizard did not make, as old as can be: never the tidy-up's business.
      insert into public.competitions (organiser_id, name, type, season, created_by, created_at)
      values (ACAD_A, 'RLS Probe Not A Wizard', 'tournament', '2026', COACH, now() - interval '90 days') returning id into v_other;

      -- After Publish: the address exists and the page carries the draw.
      perform set_config('request.jwt.claims', json_build_object('role','anon')::text, true);
      execute 'set local role anon';
      v_centre := public.public_match_centre(v_pub->>'slug');
      execute 'reset role';
      v_after := (v_pub->>'slug') is not null and v_centre is not null
             and exists (select 1 from public.competitions where id = v_live and public_slug = v_pub->>'slug' and published_at is not null)
             and exists (select 1 from public.fixtures where competition_id = v_live);
      r340 := case when v_before and v_after then 'PASS'
                   else 'FAIL (nothing public before Publish '||coalesce(v_before::text,'null')||', public with its draw after '||coalesce(v_after::text,'null')||')' end;

      -- Youngest first: the order of the divisions, and of the kick-offs.
      select string_agg(x.value->>'name', ', ' order by x.ordinality) into v_names from jsonb_array_elements(v_pub->'divisions') with ordinality x;
      select string_agg(cd.division, ', ' order by cd.rank) into v_ranks from public.competition_divisions cd where cd.competition_id = v_live;
      select bool_and(coalesce(q.last_before, '-infinity') <= q.first_at) into v_in_order
        from (select d.rank, min(f.starts_at) as first_at,
                     (select max(f2.starts_at) from public.fixtures f2
                        join public.competition_divisions d2 on d2.competition_id = f2.competition_id and d2.division = f2.division
                       where f2.competition_id = v_live and f2.stage = 'group' and d2.rank < d.rank) as last_before
                from public.fixtures f
                join public.competition_divisions d on d.competition_id = f.competition_id and d.division = f.division
               where f.competition_id = v_live and f.stage = 'group'
               group by d.rank) q;
      select (select min(starts_at) from public.fixtures where competition_id = v_live and division = 'U8')
           = (select min(starts_at) from public.fixtures where competition_id = v_live) into v_first_is_u8;
      r341 := case when v_names = 'U8, Under 10s, U12, Mixed, Open' and v_ranks = v_names and v_in_order and v_first_is_u8
                    and app_private.wizard_age_rank('U6') < app_private.wizard_age_rank('u-7')
                    and app_private.wizard_age_rank('U18') < app_private.wizard_age_rank('Girls')
                    and app_private.wizard_age_rank('Girls') < app_private.wizard_age_rank('Seniors')
                    and app_private.wizard_age_rank('U10 Girls') = 10 and app_private.wizard_age_rank('Unders') = 1000
                   then 'PASS'
                   else 'FAIL (divisions "'||coalesce(v_names,'none')||'", ranks "'||coalesce(v_ranks,'none')||'", each age group''s games after the younger one''s '
                        ||coalesce(v_in_order::text,'null')||', the U8s kick off first '||coalesce(v_first_is_u8::text,'null')||')' end;
      r342 := case when v_pre->'preview'->>'order' = 'youngest' and v_early->'preview'->>'order' = 'earliest'
                    and (v_early->'preview'->>'ends_at')::timestamptz <= (v_pre->'preview'->>'ends_at')::timestamptz
                    and jsonb_array_length(v_early->'preview'->'games') = jsonb_array_length(v_pre->'preview'->'games')
                   then 'PASS'
                   else 'FAIL (order '||coalesce(v_pre->'preview'->>'order','none')||' / '||coalesce(v_early->'preview'->>'order','none')
                        ||', ends '||coalesce(v_pre->'preview'->>'ends_at','?')||' / '||coalesce(v_early->'preview'->>'ends_at','?')||')' end;
      r344 := case when v_touched_old and v_touched_now then 'PASS'
                   else 'FAIL (a save did not move wizard_touched_at: '||coalesce(v_touched_now::text,'null')||')' end;

      -- The tidy-up: what it lists is what it removes, and only the 15-day-old draft of ours.
      select array_agg(s.id) into v_listed from app_private.wizard_drafts_to_sweep() s;
      v_removed := app_private.sweep_wizard_drafts();
      select concat_ws(', ',
               case when exists (select 1 from public.competitions where id = v_old) then 'the 15-day-old draft is still there' end,
               case when exists (select 1 from public.competition_entries where competition_id = v_old) then 'its teams are still there' end,
               case when exists (select 1 from public.competition_divisions where competition_id = v_old) then 'its divisions are still there' end,
               case when not exists (select 1 from public.competitions where id = v_young) then 'the 13-day-old draft was removed' end,
               case when not exists (select 1 from public.competition_entries where competition_id = v_young) then 'the 13-day-old draft lost its teams' end,
               case when not exists (select 1 from public.competitions where id = v_live) then 'the published tournament was removed' end,
               case when not exists (select 1 from public.fixtures where competition_id = v_live) then 'the published tournament lost its games' end,
               case when not exists (select 1 from public.competitions where id = v_other) then 'a competition the wizard did not make was removed' end,
               case when not (v_old = any (coalesce(v_listed, '{}'))) then 'the dry run did not list the old draft' end,
               case when v_young = any (coalesce(v_listed, '{}')) or v_live = any (coalesce(v_listed, '{}')) or v_other = any (coalesce(v_listed, '{}')) then 'the dry run listed one it must keep' end,
               case when v_removed is distinct from coalesce(array_length(v_listed, 1), 0) then 'removed '||v_removed||', listed '||coalesce(array_length(v_listed, 1), 0) end)
        into v_left;
      r343 := case when coalesce(v_left, '') = '' then 'PASS' else 'FAIL ('||v_left||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r340 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    r345 := case when not has_function_privilege('authenticated', 'app_private.sweep_wizard_drafts()', 'execute')
                  and not has_function_privilege('anon', 'app_private.sweep_wizard_drafts()', 'execute')
                  and not has_function_privilege('authenticated', 'app_private.wizard_drafts_to_sweep(timestamptz)', 'execute')
                  and not has_function_privilege('anon', 'app_private.wizard_drafts_to_sweep(timestamptz)', 'execute')
                  and (select count(*) from cron.job where jobname = 'sweep-wizard-drafts' and command like '%app_private.sweep_wizard_drafts()%') = 1
                 then 'PASS' else 'FAIL (a member may call the tidy-up, or it is not scheduled exactly once)' end;
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (340,'nothing of a wizard''s tournament is public before Publish; after it the address exists with its draw (0330)', r340);
    insert into rls_results values (341,'the divisions are put youngest first by the database and drawn in that order (0330)', r341);
    insert into rls_results values (342,'the earliest-finish order is the organiser''s choice and never ends later (0330)', r342);
    insert into rls_results values (343,'the tidy-up removes a 15-day-old unpublished draft with its teams, and keeps a 13-day-old one, a published one and every other competition (0331)', r343);
    insert into rls_results values (344,'every save by the wizard moves the tidy-up''s clock (0330)', r344);
    insert into rls_results values (345,'nobody but the nightly job may run the tidy-up, and it is scheduled once (0331, 0332)', r345);
  end;

  -- 0327: a follower's phone, with no account — who may touch the table, when
  -- the function refuses, the caps, what is queued and for whom.
  declare
    r330 text := 'FAIL (did not finish)'; r331 text := 'FAIL (did not finish)'; r332 text := 'FAIL (did not finish)';
    r333 text := 'FAIL (did not finish)'; r334 text := 'FAIL (did not finish)';
    v_c uuid; v_e1 uuid; v_e2 uuid; v_e3 uuid; v_e4 uuid; v_fx uuid; v_fx2 uuid; v_other uuid;
    v_ep  constant text := 'https://rls-probe.push.invalid/sub/one-0123456789';
    v_ep2 constant text := 'https://rls-probe.push.invalid/sub/two-0123456789';
    v_k   constant text := repeat('k', 87);
    v_a   constant text := repeat('a', 22);
    v_on jsonb; v_twice int := -1;
    v_anon_read boolean := false; v_anon_write boolean := false; v_anon_queue boolean := false;
    v_mem_read boolean := false; v_mem_write boolean := false; v_org_read boolean := false;
    v_claim_refused boolean := false; v_done_refused boolean := false;
    v_unpub boolean := false; v_links_off boolean := false; v_http boolean := false; v_host boolean := false; v_userinfo boolean := false;
    v_wrong_team boolean := false; v_cap_team boolean := false; v_cap_phone boolean := false; v_at_cap jsonb;
    v_q int := -1; v_q_other int := -1; v_words text; v_url text; v_left int := -1; v_left_q int := -1;
  begin
    begin
      insert into public.competitions (organiser_id, name, type, status, mode, visibility, public_slug, published_at, team_links, created_by)
      values (ACAD_A, 'RLS Probe Follow Cup', 'tournament', 'active', 'managed', 'participants', 'rls-probe-follow', now(), true, COACH) returning id into v_c;
      insert into public.competition_entries (competition_id, display_name, division, group_label) values (v_c, 'RLS Probe Lions', 'U10', 'A') returning id into v_e1;
      insert into public.competition_entries (competition_id, display_name, division, group_label) values (v_c, 'RLS Probe Tigers', 'U10', 'A') returning id into v_e2;
      insert into public.competition_entries (competition_id, display_name, division, group_label) values (v_c, 'RLS Probe Hawks', 'U10', 'A') returning id into v_e3;
      insert into public.competition_entries (competition_id, display_name, division, group_label) values (v_c, 'RLS Probe Bears', 'U10', 'A') returning id into v_e4;
      insert into public.fixtures (competition_id, division, group_label, round, home_entry_id, away_entry_id, starts_at, field_label)
      values (v_c, 'U10', 'A', 'Round 1', v_e1, v_e2, now() + interval '1 day', 'Field 1') returning id into v_fx;
      insert into public.fixtures (competition_id, division, group_label, round, home_entry_id, away_entry_id, starts_at, field_label)
      values (v_c, 'U10', 'A', 'Round 1', v_e3, v_e4, now() + interval '1 day', 'Field 2') returning id into v_fx2;
      select e.id into v_other from public.competition_entries e where e.competition_id <> v_c limit 1;

      -- A stranger with no account: asks twice (one row), then tries the tables and the sender's doors.
      perform set_config('request.jwt.claims', json_build_object('role','anon')::text, true);
      execute 'set local role anon';
      v_on := public.follow_team_push('rls-probe-follow', v_e1, v_ep, v_k, v_a);
      perform public.follow_team_push('rls-probe-follow', v_e1, v_ep, v_k, v_a);
      perform public.follow_team_push('rls-probe-follow', v_e1, v_ep2, v_k, v_a);
      begin perform 1 from public.team_followers limit 1; exception when insufficient_privilege then v_anon_read := true; end;
      begin insert into public.team_followers (competition_id, entry_id, endpoint, p256dh, auth) values (v_c, v_e2, v_ep, v_k, v_a);
      exception when insufficient_privilege then v_anon_write := true; end;
      begin perform 1 from public.follower_pushes limit 1; exception when insufficient_privilege then v_anon_queue := true; end;
      begin perform public.claim_follower_pushes(10); exception when insufficient_privilege then v_claim_refused := true; end;
      begin perform public.follower_pushes_done('{}', '{}', '{}'); exception when insufficient_privilege then v_done_refused := true; end;
      -- What it refuses: not https, not a push service, a push service's name used as a login, a team of another competition.
      begin perform public.follow_team_push('rls-probe-follow', v_e1, 'http://rls-probe.push.invalid/sub/plain-0123456789', v_k, v_a);
      exception when others then v_http := true; end;
      begin perform public.follow_team_push('rls-probe-follow', v_e1, 'https://example.com/push/anything-0123456789', v_k, v_a);
      exception when others then v_host := true; end;
      begin perform public.follow_team_push('rls-probe-follow', v_e1, 'https://fcm.googleapis.com@example.com/fcm/send/0123456789', v_k, v_a);
      exception when others then v_userinfo := true; end;
      if v_other is not null then
        begin perform public.follow_team_push('rls-probe-follow', v_other, v_ep, v_k, v_a);
        exception when others then v_wrong_team := true; end;
      else
        v_wrong_team := true;
      end if;
      execute 'reset role';
      select count(*) into v_twice from public.team_followers where entry_id = v_e1 and endpoint = v_ep;

      -- A member, and the organiser's own owner: the table is nobody's to read or write.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform 1 from public.team_followers limit 1; exception when insufficient_privilege then v_mem_read := true; end;
      begin delete from public.team_followers where entry_id = v_e1; exception when insufficient_privilege then v_mem_write := true; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      begin perform 1 from public.team_followers limit 1; exception when insufficient_privilege then v_org_read := true; end;
      execute 'reset role';

      -- A followed team's game moves: one line per browser, the team's link, never the game's notes.
      update public.fixtures set starts_at = starts_at + interval '30 minutes', notes = 'RLS Probe Child is injured' where id = v_fx;
      update public.fixtures set starts_at = starts_at + interval '30 minutes' where id = v_fx2;
      select count(*), min(q.title || ' | ' || q.body), min(q.url) into v_q, v_words, v_url from public.follower_pushes q where q.fixture_id = v_fx;
      select count(*) into v_q_other from public.follower_pushes q where q.fixture_id = v_fx2;

      -- Stop, as the same browser: its row and its queued line go; the other browser's stay.
      perform set_config('request.jwt.claims', json_build_object('role','anon')::text, true);
      execute 'set local role anon';
      perform public.unfollow_team_push(v_e1, v_ep);
      execute 'reset role';
      select count(*) into v_left from public.team_followers where entry_id = v_e1;
      select count(*) into v_left_q from public.follower_pushes q where q.fixture_id = v_fx;

      -- Not published, or team links off: refused, and the same answer as a wrong address.
      update public.competitions set published_at = null where id = v_c;
      perform set_config('request.jwt.claims', json_build_object('role','anon')::text, true);
      execute 'set local role anon';
      begin perform public.follow_team_push('rls-probe-follow', v_e1, v_ep, v_k, v_a);
      exception when others then v_unpub := sqlerrm = 'no such team'; end;
      execute 'reset role';
      update public.competitions set published_at = now(), team_links = false where id = v_c;
      execute 'set local role anon';
      begin perform public.follow_team_push('rls-probe-follow', v_e1, v_ep, v_k, v_a);
      exception when others then v_links_off := sqlerrm = 'no such team'; end;
      execute 'reset role';
      update public.competitions set team_links = true where id = v_c;

      -- The caps: 500 browsers a team (the one already there may still ask again), 20 teams a browser.
      insert into public.team_followers (competition_id, entry_id, endpoint, p256dh, auth)
      select v_c, v_e1, 'https://rls-probe.push.invalid/sub/fill-' || lpad(g::text, 10, '0'), v_k, v_a from generate_series(1, 499) g;
      with made as (
        insert into public.competition_entries (competition_id, display_name, division, group_label)
        select v_c, 'RLS Probe Extra ' || g, 'U12', 'A' from generate_series(1, 20) g returning id
      )
      insert into public.team_followers (competition_id, entry_id, endpoint, p256dh, auth)
      select v_c, made.id, v_ep, v_k, v_a from made;
      execute 'set local role anon';
      begin perform public.follow_team_push('rls-probe-follow', v_e1, 'https://rls-probe.push.invalid/sub/one-too-many-0123', v_k, v_a);
      exception when others then v_cap_team := sqlerrm like 'too many phones%'; end;
      v_at_cap := public.follow_team_push('rls-probe-follow', v_e1, v_ep2, v_k, v_a);
      begin perform public.follow_team_push('rls-probe-follow', v_e2, v_ep, v_k, v_a);
      exception when others then v_cap_phone := sqlerrm like 'this phone already follows%'; end;
      execute 'reset role';

      r330 := case when v_anon_read and v_anon_write and v_anon_queue and v_mem_read and v_mem_write and v_org_read and v_claim_refused and v_done_refused then 'PASS'
                   else 'FAIL (a stranger''s read refused '||v_anon_read||', write '||v_anon_write||', the queue '||v_anon_queue
                        ||'; a member''s read '||v_mem_read||', write '||v_mem_write||'; the organiser''s read '||v_org_read
                        ||'; the sender''s claim '||v_claim_refused||', done '||v_done_refused||')' end;
      r331 := case when v_unpub and v_links_off and v_http and v_host and v_userinfo and v_wrong_team then 'PASS'
                   else 'FAIL (unpublished refused '||v_unpub||', team links off '||v_links_off||', http '||v_http||', not a push service '||v_host
                        ||', a push service as a login '||v_userinfo||', another competition''s team '||v_wrong_team||')' end;
      r332 := case when v_on->>'state' = 'on' and v_twice = 1 and v_cap_team and v_at_cap->>'state' = 'on' and v_cap_phone then 'PASS'
                   else 'FAIL (first '||coalesce(v_on::text,'null')||', rows after asking twice '||v_twice||', the 501st refused '||v_cap_team
                        ||', one already there asking again '||coalesce(v_at_cap::text,'null')||', a 21st team refused '||v_cap_phone||')' end;
      r333 := case when v_q = 2 and v_q_other = 0 and v_words like 'RLS Probe Lions v RLS Probe Tigers | New time: %' and v_words not like '%Child%'
                    and v_url = '/c/rls-probe-follow?team=' || v_e1 then 'PASS'
                   else 'FAIL ('||v_q||' lines for two browsers, '||v_q_other||' for a game nobody follows, "'||coalesce(v_words,'none')||'", '||coalesce(v_url,'no url')||')' end;
      r334 := case when v_left = 1 and v_left_q = 1 then 'PASS'
                   else 'FAIL ('||v_left||' browsers left on the team, '||v_left_q||' lines left for the game — one each expected, the other browser''s)' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r330 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (330,'a follower''s push subscription is nobody''s to read or write: not a stranger, a member or the organiser; the sender''s two functions are the service''s only (0327)', r330);
    insert into rls_results values (331,'following by push is refused for an unpublished competition, one with team links off, another competition''s team, and any address that is not https on a push service (0327)', r331);
    insert into rls_results values (332,'asked twice it is one row; a team holds 500 browsers and a browser 20 teams (0327)', r332);
    insert into rls_results values (333,'a followed team''s game moving queues one line per browser — team names, the team''s link, never the game''s notes; a game nobody follows queues none (0327)', r333);
    insert into rls_results values (334,'"Stop notifications" from the same browser removes its row and its queued line, and nobody else''s (0327)', r334);
  end;

  -- 0327: not twice to one phone. A browser that follows a team AND is a
  -- signed-in member's push device is told by the members' queue (the game's
  -- mirrored event, events_notify_change); the follower's line for it is
  -- marked done unsent. A browser that is only a follower is handed its line.
  declare
    r335 text := 'FAIL (did not finish)';
    v_c uuid; v_e1 uuid; v_e2 uuid; v_fx uuid;
    v_member constant text := 'https://rls-probe.push.invalid/sub/member-0123456789';
    v_plain  constant text := 'https://rls-probe.push.invalid/sub/plain-0123456789';
    v_k constant text := repeat('k', 87); v_a constant text := repeat('a', 22);
    v_told int := -1; v_queued int := -1; v_handed_member int := -1; v_handed_plain int := -1; v_skipped int := -1;
  begin
    begin
      insert into public.competitions (organiser_id, name, type, status, mode, visibility, public_slug, published_at, team_links, created_by)
      values (ACAD_A, 'RLS Probe Follow Twice', 'tournament', 'active', 'managed', 'participants', 'rls-probe-follow-twice', now(), true, COACH) returning id into v_c;
      insert into public.competition_clubs (competition_id, academy_id, status, joined_at) values (v_c, ACAD_A, 'active', now())
      on conflict (competition_id, academy_id) do nothing;
      insert into public.competition_entries (competition_id, display_name, division, group_label, academy_id, team_id)
      values (v_c, 'RLS Probe Ours', 'U8', 'A', ACAD_A, '00000000-0000-0000-0000-0000000d0008') returning id into v_e1; -- the U8s, PARENT's child's squad
      insert into public.competition_entries (competition_id, display_name, division, group_label) values (v_c, 'RLS Probe Theirs', 'U8', 'A') returning id into v_e2;
      insert into public.fixtures (competition_id, division, group_label, round, home_entry_id, away_entry_id, starts_at, field_label)
      values (v_c, 'U8', 'A', 'Round 1', v_e1, v_e2, now() + interval '3 days', 'Field 1') returning id into v_fx;
      insert into public.team_followers (competition_id, entry_id, endpoint, p256dh, auth)
      values (v_c, v_e1, v_member, v_k, v_a), (v_c, v_e1, v_plain, v_k, v_a);
      insert into public.push_subscriptions (profile_id, platform, endpoint, p256dh, auth) values (PARENT, 'web', v_member, v_k, v_a);

      update public.fixtures set starts_at = starts_at + interval '45 minutes' where id = v_fx;

      select count(*) into v_told
        from public.notification_queue n join public.events ev on ev.id::text = n.payload->>'event_id'
       where ev.fixture_id = v_fx and n.profile_id = PARENT and n.kind = 'event_changed';
      select count(*) into v_queued from public.follower_pushes q where q.fixture_id = v_fx;
      select count(*) filter (where c.endpoint = v_member), count(*) filter (where c.endpoint = v_plain)
        into v_handed_member, v_handed_plain
        from public.claim_follower_pushes(100000) c;
      select count(*) into v_skipped from public.follower_pushes q where q.fixture_id = v_fx and q.skipped and q.sent_at is not null;

      r335 := case when v_told >= 1 and v_queued = 2 and v_handed_member = 0 and v_handed_plain = 1 and v_skipped = 1 then 'PASS'
                   else 'FAIL (the member was told '||v_told||' times by the members'' queue; '||v_queued||' follower lines queued; handed to send: the member''s phone '
                        ||v_handed_member||', the plain follower '||v_handed_plain||'; marked done unsent '||v_skipped||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r335 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (335,'a phone that is both a signed-in member''s and a follower''s is told of a moved game once, by the members'' queue; a follower-only phone is handed its line (0327)', r335);
  end;

  -- 0340 (hiro item 1). A club's teams and what they play in; a league's
  -- clubs and their heads. Both behind `competition_links`; both answer with
  -- nothing while it is off; neither shows one club another club's people.
  declare
    r340 text; r341 text; v_c uuid; v_j jsonb; v_off int; v_own int; v_foreign int; v_probe boolean;
    v_parent_other int; v_parent_probe boolean; v_out int;
    c_on int; c_self int; c_bad_heads int; c_parent int; c_coach int; c_other int; c_off int;
  begin
    begin
      insert into public.competitions (organiser_id, name, type, status, mode, visibility, created_by)
      values (ACAD_A, 'RLS Probe Links', 'season', 'active', 'managed', 'participants', COACH) returning id into v_c;
      insert into public.competition_clubs (competition_id, academy_id, status, joined_at) values (v_c, ACAD_A, 'active', now()), (v_c, ACAD_B, 'active', now())
      on conflict (competition_id, academy_id) do nothing;
      insert into public.competition_entries (competition_id, display_name, division, academy_id, team_id)
      values (v_c, 'RLS Probe Ours', 'U8 Probe', ACAD_A, '00000000-0000-0000-0000-0000000d0008'); -- the U8s, PARENT's child's squad
      insert into public.competition_entries (competition_id, display_name, division, academy_id) values (v_c, 'RLS Probe Theirs', 'U8 Probe', ACAD_B);

      -- off: nothing
      delete from public.academy_extras where academy_id in (ACAD_A, ACAD_B) and feature = 'competition_links';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_off := jsonb_array_length(public.team_competitions(ACAD_A));
      c_off := jsonb_array_length(public.competition_clubs_entered(v_c)->'clubs');
      execute 'reset role';

      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'competition_links');

      -- 3401. the owner: the club's own teams, the probe among them
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_j := public.team_competitions(ACAD_A);
      execute 'reset role';
      v_own := jsonb_array_length(v_j);
      select count(*) into v_foreign from jsonb_array_elements(v_j) e
       where not exists (select 1 from public.teams t where t.id = (e->>'team_id')::uuid and t.academy_id = ACAD_A);
      v_probe := exists (select 1 from jsonb_array_elements(v_j) e
                          where e->>'competition_id' = v_c::text and e->>'team_id' = '00000000-0000-0000-0000-0000000d0008'
                            and e->>'division' = 'U8 Probe' and e->>'kind' = 'league' and (e->>'table')::boolean);
      -- a parent: their child's squad only
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_j := public.team_competitions(ACAD_A);
      c_parent := jsonb_array_length(public.competition_clubs_entered(v_c)->'clubs');
      execute 'reset role';
      select count(*) into v_parent_other from jsonb_array_elements(v_j) e where e->>'team_id' <> '00000000-0000-0000-0000-0000000d0008';
      v_parent_probe := exists (select 1 from jsonb_array_elements(v_j) e where e->>'competition_id' = v_c::text);
      -- another club's person, asking for this club's
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_j := public.team_competitions(ACAD_A);
      c_other := jsonb_array_length(public.competition_clubs_entered(v_c)->'clubs');
      execute 'reset role';
      select count(*) into v_out from jsonb_array_elements(v_j) e
       where exists (select 1 from public.teams t where t.id = (e->>'team_id')::uuid and t.academy_id = ACAD_A);
      r340 := case when v_off = 0 and v_own > 0 and v_foreign = 0 and v_probe and v_parent_other = 0 and v_parent_probe and v_out = 0 then 'PASS'
                   else 'FAIL (off '||v_off||'; owner rows '||v_own||', not the club''s '||v_foreign||', the probe '||v_probe
                        ||'; parent other squads '||v_parent_other||', the probe '||v_parent_probe||'; another club got '||v_out||' of this club''s)' end;

      -- 3402. the league (here ACAD_A runs the probe): the entered clubs and their heads, to it alone
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_j := public.competition_clubs_entered(v_c);
      execute 'reset role';
      c_on := jsonb_array_length(v_j->'clubs');
      select count(*) into c_self from jsonb_array_elements(v_j->'clubs') c where c->>'academy_id' = ACAD_A::text;
      select count(*) into c_bad_heads
        from jsonb_array_elements(v_j->'clubs') c, jsonb_array_elements(c->'heads') h
       where not exists (select 1 from public.academy_members am
                          where am.academy_id = (c->>'academy_id')::uuid and am.profile_id = (h->>'profile_id')::uuid
                            and am.status = 'active' and am.role in ('owner', 'admin'));
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      c_coach := jsonb_array_length(public.competition_clubs_entered(v_c)->'clubs');
      execute 'reset role';
      r341 := case when c_off = 0 and c_on = 1 and c_self = 0 and c_bad_heads = 0 and c_parent = 0 and c_coach = 0 and c_other = 0 then 'PASS'
                   else 'FAIL (off '||c_off||'; the league sees '||c_on||' clubs, itself '||c_self||', heads who are not owner or admin '||c_bad_heads
                        ||'; a parent '||c_parent||', a coach '||c_coach||', another club''s person '||c_other||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r340 := coalesce(r340, 'FAIL (stopped: '||sqlerrm||')');
        r341 := coalesce(r341, 'FAIL (stopped: '||sqlerrm||')');
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (3401,'a club''s teams and what they play in: nothing while the switch is off; the owner gets the club''s own, a parent their child''s squad only, another club none of it (0340)', r340);
    insert into rls_results values (3402,'a league''s clubs and their heads: nothing while the switch is off; owners and admins only, to the league alone — never to a parent, a coach or another club (0340)', r341);
  end;

  -- 0343 (hiro item 2): every game today by ground, for anyone. The public
  -- answer is nothing with the switch off or before Publish; it carries a
  -- league fixture's running score from the club's own ticker, never a
  -- friendly's, and never a player — though the ticker and the sheet name one.
  declare
    r3431 text := 'FAIL (did not finish)'; r3432 text := 'FAIL (did not finish)'; r3433 text := 'FAIL (did not finish)';
    v_c uuid; v_d uuid; v_e1 uuid; v_e2 uuid; v_fx uuid; v_ev uuid; v_friendly uuid;
    v_player constant uuid := '00000000-0000-0000-0000-0000000e0003'; -- a U8, by name on the ticker and the sheet
    v_name text; v_off jsonb; v_on jsonb; v_draft jsonb; v_g jsonb; v_tables int := 0;
  begin
    begin
      select full_name into v_name from public.players where id = v_player;
      insert into public.competitions (organiser_id, name, type, status, mode, visibility, public_slug, published_at, created_by)
      values (ACAD_A, 'RLS Probe Live Today', 'tournament', 'active', 'managed', 'participants', 'rls-probe-live-today', now(), COACH) returning id into v_c;
      insert into public.competitions (organiser_id, name, type, status, mode, visibility, created_by)
      values (ACAD_A, 'RLS Probe Live Draft', 'tournament', 'active', 'managed', 'participants', COACH) returning id into v_d;
      insert into public.competition_clubs (competition_id, academy_id, status, joined_at) values (v_c, ACAD_A, 'active', now())
      on conflict (competition_id, academy_id) do nothing;
      insert into public.competition_entries (competition_id, display_name, division, academy_id, team_id)
      values (v_c, 'RLS Probe Ours', 'U8', ACAD_A, '00000000-0000-0000-0000-0000000d0008') returning id into v_e1;
      insert into public.competition_entries (competition_id, display_name, division) values (v_c, 'RLS Probe Theirs', 'U8') returning id into v_e2;
      insert into public.fixtures (competition_id, division, round, home_entry_id, away_entry_id, starts_at, venue_label, field_label, duration_mins)
      values (v_c, 'U8', 'Round 1', v_e2, v_e1, now(), 'RLS Probe Ground', 'Field 1', 40) returning id into v_fx;
      insert into public.fixtures (competition_id, division, round, starts_at, venue_label, field_label)
      values (v_d, 'U8', 'Round 1', now(), 'RLS Probe Ground', 'Field 2');
      select id into v_ev from public.events where fixture_id = v_fx and team_id = '00000000-0000-0000-0000-0000000d0008';
      -- The club's ticker on its mirror of the league's game: kick-off, and a goal by a named child (we are AWAY).
      insert into public.event_ticker (academy_id, event_id, kind, player_id, minute, created_by, created_at)
      values (ACAD_A, v_ev, 'kick_off', null, 0, COACH, now() - interval '3 minutes'), (ACAD_A, v_ev, 'goal_for', v_player, 2, COACH, now() - interval '1 minute');
      -- The league's sheet names the same child for the same goal.
      insert into public.match_events (competition_id, fixture_id, entry_id, player_id, kind, minute, created_by)
      values (v_c, v_fx, v_e1, v_player, 'goal', 2, COACH);
      -- And the club's own friendly, the same day, five goals on its ticker: never public.
      insert into public.events (academy_id, team_id, type, title, starts_at, created_by)
      values (ACAD_A, '00000000-0000-0000-0000-0000000d0008', 'match', 'rls probe friendly', now(), COACH) returning id into v_friendly;
      insert into public.event_ticker (academy_id, event_id, kind, minute, created_by)
      select ACAD_A, v_friendly, 'goal_for', 1, COACH from generate_series(1, 5);

      delete from public.academy_extras where academy_id = ACAD_A and feature = 'live_today';
      perform set_config('request.jwt.claims', json_build_object('role','anon')::text, true);
      execute 'set local role anon';
      v_off := public.public_live_today('rls-probe-live-today');
      execute 'reset role';
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'live_today');
      update public.competitions set public_slug = 'rls-probe-live-draft' where id = v_d; -- an address, never published
      perform set_config('request.jwt.claims', json_build_object('role','anon')::text, true);
      execute 'set local role anon';
      v_on := public.public_live_today('rls-probe-live-today');
      v_draft := public.public_live_today('rls-probe-live-draft');
      begin if exists (select 1 from public.fixture_tallies) then v_tables := v_tables + 1; end if; exception when insufficient_privilege then null; end;
      begin if exists (select 1 from public.match_events) then v_tables := v_tables + 1; end if; exception when insufficient_privilege then null; end;
      begin if exists (select 1 from public.event_ticker) then v_tables := v_tables + 1; end if; exception when insufficient_privilege then null; end;
      execute 'reset role';
      v_g := v_on->'games'->0;

      r3431 := case when v_off is null and v_on is not null and jsonb_array_length(v_on->'games') = 1 and v_draft is null then 'PASS'
                    else 'FAIL (off: '||coalesce(v_off::text,'null')||'; on: '||coalesce(jsonb_array_length(v_on->'games')::text,'null')||' games; never published: '||coalesce(v_draft::text,'null')||')' end;
      r3432 := case when v_g->>'state' = 'live' and (v_g->>'home_score')::int = 0 and (v_g->>'away_score')::int = 1 and (v_g->>'half')::int = 1 and (v_g->>'minute')::int between 1 and 5
                         and v_g->>'home' = 'RLS Probe Theirs' and v_g->>'away' = 'RLS Probe Ours' then 'PASS'
                    else 'FAIL ('||coalesce(v_g::text,'no game')||')' end;
      r3433 := case when v_name is not null and position(v_name in v_on::text) = 0 and position(split_part(v_name, ' ', 2) in v_on::text) = 0
                         and position(v_player::text in v_on::text) = 0 and v_on::text !~* 'player|scorer|profile' and v_tables = 0 then 'PASS'
                    else 'FAIL (the answer: '||left(coalesce(v_on::text,'null'), 300)||'; score tables a stranger read rows of: '||v_tables||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r3431 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (3431,'today''s games in public: nothing for a stranger with the organiser''s switch off, nothing for a competition never published, the day''s games once it is on (0343)', r3431);
    insert into rls_results values (3432,'a league fixture''s running score reaches the public page from the club''s own ticker — home and away the right way round, first half, the minute — and a friendly''s five goals never do (0343)', r3432);
    insert into rls_results values (3433,'the public answer names no player though the ticker and the match sheet both do, and a stranger still reads no row of the tallies, the sheets or the tickers (0343)', r3433);
  end;

  -- 0450: Coach Pro, a paid add-on per team. The tables are closed to every
  -- browser; the gate is per team, ends on its day, and a feature needs the
  -- club's switch as well; a parent and another club neither add nor read;
  -- only a platform admin or the server gives it or records a payment.
  declare
    r450 text := 'FAIL (did not finish)'; r451 text := 'FAIL (did not finish)'; r452 text := 'FAIL (did not finish)'; r453 text := 'FAIL (did not finish)';
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008'; U12 constant uuid := '00000000-0000-0000-0000-0000000d0012';
    v_closed int := 0; v_price int; v_wrote boolean := false;
    v_off boolean; v_on boolean; v_feat_off boolean; v_feat_on boolean; v_other boolean; v_expired boolean; v_grace boolean; v_late boolean; v_past boolean;
    v_owner boolean; v_marcus_own boolean; v_marcus_other boolean; v_parent boolean; v_out boolean;
    v_owner_rows int; v_marcus_rows int; v_parent_rows int; v_out_rows int; v_parent_on boolean; v_out_state jsonb;
    v_refused int := 0; v_admin_ok boolean := false; v_stale text; v_paying_kept boolean := false;
  begin
    begin
      delete from public.team_coach_pro where team_id in (U8, U12);
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'match_board';

      -- 450: the tables.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform 1 from public.team_coach_pro limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin perform 1 from public.team_coach_pro_history limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin insert into public.team_coach_pro (team_id, academy_id, status, source) values (U12, ACAD_A, 'active', 'stripe'); exception when insufficient_privilege then v_closed := v_closed + 1; end;
      select (value #>> '{}')::int into v_price from public.platform_settings where key = 'coach_pro_price_cents';
      begin update public.platform_settings set value = '1'::jsonb where key = 'coach_pro_price_cents'; v_wrote := found; exception when insufficient_privilege then v_wrote := false; end;
      execute 'reset role';
      execute 'set local role anon';
      begin perform 1 from public.platform_settings limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin perform 1 from public.team_coach_pro limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      execute 'reset role';
      r450 := case when v_closed = 5 and v_price >= 100 and not v_wrote then 'PASS'
                   else 'FAIL (closed doors '||v_closed||' of 5, the price read as '||coalesce(v_price::text,'null')||', a browser wrote the price: '||v_wrote||')' end;

      -- 451: the gate.
      v_off := app_private.coach_pro_on(U12);
      perform set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
      perform public.comp_coach_pro(U12, null, 'rls probe', true);
      v_on := app_private.coach_pro_on(U12);
      v_feat_off := app_private.pro_feature_on(U12, 'match_board');
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'match_board');
      v_feat_on := app_private.pro_feature_on(U12, 'match_board');
      v_other := app_private.coach_pro_on(U8) or app_private.pro_feature_on(U8, 'match_board');
      perform public.comp_coach_pro(U12, now() - interval '1 minute', 'rls probe', true);
      v_expired := app_private.coach_pro_on(U12);
      update public.team_coach_pro set status = 'active', source = 'stripe', stripe_subscription_id = 'sub_rls_probe', current_period_end = now() - interval '1 day' where team_id = U12;
      v_grace := app_private.coach_pro_on(U12);
      update public.team_coach_pro set current_period_end = now() - interval '4 days' where team_id = U12;
      v_late := app_private.coach_pro_on(U12);
      update public.team_coach_pro set status = 'past_due', current_period_end = now() + interval '20 days' where team_id = U12;
      v_past := app_private.coach_pro_on(U12);
      r451 := case when not v_off and v_on and not v_feat_off and v_feat_on and not v_other and not v_expired and v_grace and not v_late and not v_past then 'PASS'
                   else 'FAIL (off first '||(not v_off)||', comped on '||v_on||', feature off without the switch '||(not v_feat_off)||', on with it '||v_feat_on||', another team off '||(not v_other)
                        ||', a comp run out is off '||(not v_expired)||', a paid month a day over is on '||v_grace||', four days over off '||(not v_late)||', past due off '||(not v_past)||')' end;

      -- 452: who may add, who reads. U12 is on (active, a month to run).
      update public.team_coach_pro set status = 'active', current_period_end = now() + interval '20 days' where team_id = U12;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_owner := public.may_add_coach_pro(U12);
      select count(*) into v_owner_rows from public.coach_pro(ACAD_A) where is_on and team_id = U12;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_marcus_own := public.may_add_coach_pro(U8); v_marcus_other := public.may_add_coach_pro(U12);
      select count(*) into v_marcus_rows from public.coach_pro(ACAD_A) where team_id <> U8;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_parent := public.may_add_coach_pro(U8) or public.may_add_coach_pro(U12);
      select count(*) into v_parent_rows from public.coach_pro(ACAD_A);
      v_parent_on := (public.coach_pro_state(ACAD_A) -> 'on') ? U12::text and jsonb_array_length(public.coach_pro_state(ACAD_A) -> 'teams') = 0;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_out := public.may_add_coach_pro(U12);
      select count(*) into v_out_rows from public.coach_pro(ACAD_A);
      v_out_state := public.coach_pro_state(ACAD_A);
      execute 'reset role';
      r452 := case when v_owner and v_owner_rows = 1 and v_marcus_own and not v_marcus_other and v_marcus_rows = 0 and not v_parent and v_parent_rows = 0 and v_parent_on
                        and not v_out and v_out_rows = 0 and v_out_state -> 'price' = 'null'::jsonb and jsonb_array_length(v_out_state -> 'on') = 0 then 'PASS'
                   else 'FAIL (owner may '||v_owner||' and reads it '||v_owner_rows||'; the coach may for their team '||v_marcus_own||', not another '||(not v_marcus_other)||', reads other teams '||v_marcus_rows
                        ||'; a parent may '||v_parent||', manages '||v_parent_rows||' rows, is told yes or no '||v_parent_on||'; another club may '||v_out||', reads '||v_out_rows||' rows, state '||v_out_state::text||')' end;

      -- 453: the writers. A coach, a parent and another club are refused everything; a platform admin comps; the server records.
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.comp_coach_pro(U8, null, 'mine', true); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.coach_pro_record(U8, 'active', MARCUS, 'cus_x', 'sub_x', null, now() + interval '30 days', false); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.set_platform_setting('coach_pro_price_cents', '100'::jsonb); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.comp_coach_pro(U8, null, 'mine', true); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      insert into public.platform_admins (profile_id, note) values (OUTSIDER, 'rls probe') on conflict do nothing;
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      perform public.comp_coach_pro(U8, now() + interval '7 days', 'rls probe', true);
      execute 'reset role';
      v_admin_ok := app_private.coach_pro_on(U8);
      perform set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
      v_stale := public.coach_pro_record(U12, 'cancelled', null, null, 'sub_some_old_one', null, null, false);
      begin perform public.comp_coach_pro(U12, null, 'over a paying team', true); exception when others then v_paying_kept := true; end;
      r453 := case when v_refused = 4 and v_admin_ok and v_stale = 'stale' and v_paying_kept and app_private.coach_pro_on(U12) then 'PASS'
                   else 'FAIL (refusals '||v_refused||' of 4, a platform admin comped '||v_admin_ok||', an old subscription''s end read as '||coalesce(v_stale,'null')||', a paying team left alone '||v_paying_kept||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r453 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (450,'Coach Pro''s tables are closed to every browser, the owner''s included; the price is read by anyone signed in and written by none of them (0450)', r450);
    insert into rls_results values (451,'the gate: per team, on when comped or paid, off the day a comp runs out, three days'' grace on a paid month, off when past due; a feature also needs the club''s switch (0450)', r451);
    insert into rls_results values (452,'the owner and that team''s coach may add Coach Pro and read it; a parent may not and is told only yes or no; another club reads nothing (0450)', r452);
    insert into rls_results values (453,'nobody in a club comps a team, records a payment or sets the price; a platform admin comps; an old subscription''s end and a comp never displace the one a team pays for (0450)', r453);
  end;

  -- 0338. The Club desk. Its two readers are SECURITY INVOKER and answer only the
  -- people who run the organisation; its one action (a payment reminder) is the
  -- money role's; the follower count is a number for the people in the
  -- competition; and no stranger can call any of the four.
  declare r380 text; r381 text; r382 text; r383 text; v_j jsonb; v_j2 jsonb; v_refused boolean; v_q int; v_n int; v_def boolean;
  begin
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    v_j := public.desk_club(ACAD_A);
    v_j2 := public.desk_league('00000000-0000-0000-0000-0000000a0003');
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    r380 := case when v_j is null and v_j2 is null and public.desk_club(ACAD_A) is null and public.desk_league(ACAD_A) is null
                 then 'PASS' else 'FAIL (a parent or another club was answered)' end;
    execute 'reset role';
    insert into rls_results values (380,'the desk answers nobody who does not run the club or the league: a parent and another tenant get null (0338)', r380);

    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    v_j := public.desk_club(ACAD_A);
    v_j2 := public.desk_club('00000000-0000-0000-0000-0000000a0003');
    execute 'reset role';
    select not p.prosecdef into v_def from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace where ns.nspname = 'public' and p.proname = 'desk_club';
    r381 := case when v_j is not null and jsonb_typeof(v_j->'week') = 'array' and (v_j->'may'->>'staff')::boolean
                      and v_j->'pulse' ? 'fees' and v_j2 is null and v_def
                 then 'PASS' else 'FAIL (owner: '||coalesce(left(v_j::text, 80), 'null')||'; a league asked as a club: '||coalesce(left(v_j2::text, 40), 'null')||'; invoker: '||v_def||')' end;
    insert into rls_results values (381,'the owner''s desk is the week, the pulse and what is waiting, read under their own policies (security invoker); a league is not a club (0338)', r381);

    -- A parent cannot send the club's payment reminder, and nothing is queued by trying.
    select count(*) into v_q from public.notification_queue where dedupe_key like 'fee-desk:%';
    perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    v_refused := false;
    begin
      perform public.remind_who_owes(ACAD_A);
    exception when others then v_refused := true;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    begin
      perform public.remind_who_owes(ACAD_A);
      v_refused := false;
    exception when others then null;
    end;
    execute 'reset role';
    select count(*) into v_n from public.notification_queue where dedupe_key like 'fee-desk:%';
    r382 := case when v_refused and v_n = v_q then 'PASS' else 'FAIL (refused: '||v_refused||', queued '||(v_n - v_q)||')' end;
    insert into rls_results values (382,'only the money role sends the desk''s payment reminder: a parent and another tenant are refused and nothing is queued (0338)', r382);

    -- The follower count: null to someone outside a participants-only competition, and no function of the desk is a stranger's.
    perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    select count(*) into v_n from public.competitions c
     where c.visibility <> 'public' and public.competition_followers(c.id) is not null
       and not exists (select 1 from public.competition_clubs cc where cc.competition_id = c.id and cc.academy_id = ACAD_B)
       and c.organiser_id <> ACAD_B;
    execute 'reset role';
    select v_n + count(*) into v_n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
     where ns.nspname = 'public' and p.proname in ('desk_club', 'desk_league', 'competition_followers', 'remind_who_owes')
       and has_function_privilege('anon', p.oid, 'execute');
    r383 := case when v_n = 0 then 'PASS' else 'FAIL ('||v_n||')' end;
    insert into rls_results values (383,'followers are counted only for the people in the competition, and a stranger can call none of the desk''s functions (0338)', r383);
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
  end;

  -- hiro item 8 (0361–0363): trial offers — the club's emails, the links, the group actions.
  declare
    o_had boolean; o_n integer; o_ok boolean; o_ok2 boolean; o_j jsonb; r text;
  begin
    select exists (select 1 from public.academy_extras where academy_id = ACAD_A and feature = 'offers') into o_had;
    insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'offers') on conflict do nothing;

    -- The three tables are closed to every browser, the owner's included.
    select count(*) into o_n from (values ('offer_links'), ('club_email_templates'), ('trialist_steps')) t(name)
     where has_table_privilege('authenticated', 'public.' || t.name, 'select')
        or has_table_privilege('authenticated', 'public.' || t.name, 'insert')
        or has_table_privilege('anon', 'public.' || t.name, 'select')
        or not (select c.relrowsecurity from pg_class c where c.oid = ('public.' || t.name)::regclass);
    r := case when o_n = 0 then 'PASS' else 'FAIL ('||o_n||')' end;
    insert into rls_results values (3611,'an offer''s links, the club''s email wording and a trialist''s steps are closed to every browser: no grant to a signed-in person or a stranger, row security on (0361)', r);

    -- A stranger can call none of it; the payment trigger is nobody's to call.
    select count(*) into o_n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
     where ns.nspname = 'public'
       and ((p.proname in ('email_templates', 'save_email_template', 'reset_email_template', 'set_trial_form', 'open_offer_link',
                           'accept_offer', 'decline_offer', 'my_offers', 'trial_bulk', 'trialists')
             and has_function_privilege('anon', p.oid, 'execute'))
         or (p.proname = 'payments_complete_offer' and has_function_privilege('authenticated', p.oid, 'execute')));
    select o_n + count(*) into o_n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
     where ns.nspname = 'public' and p.proname in ('accept_offer', 'decline_offer') and p.pronargs = 1;
    r := case when o_n = 0 then 'PASS' else 'FAIL ('||o_n||')' end;
    insert into rls_results values (3621,'a stranger can call none of the offer functions, the deposit''s trigger is no browser''s to call, and the old one-argument accept and decline are gone, not left beside the new (0361–0363)', r);

    -- A parent and another tenant: no group action, no list, no rewording.
    o_ok := true; o_ok2 := true;
    perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    begin
      perform public.trial_bulk(p.id, 'offer', null) from public.programs p where p.academy_id = ACAD_A and p.kind = 'trial' limit 1;
      o_ok := not found;
    exception when others then null;
    end;
    begin
      perform public.save_email_template(ACAD_A, 'offer', 'A parent''s subject', 'A parent rewording the club''s email.');
      o_ok := false;
    exception when others then null;
    end;
    select coalesce(bool_and(public.trialists(p.id) is null), true) into o_ok2 from public.programs p where p.academy_id = ACAD_A and p.kind = 'trial';
    o_j := public.email_templates(ACAD_A);
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    begin
      perform public.save_email_template(ACAD_A, 'offer', 'Another club''s subject', 'Another tenant rewording this club''s email.');
      o_ok := false;
    exception when others then null;
    end;
    o_ok2 := o_ok2 and public.email_templates(ACAD_A) is null;
    execute 'reset role';
    r := case when o_ok and o_ok2 and o_j is null and not exists (select 1 from public.club_email_templates where academy_id = ACAD_A and subject like '%''s subject')
              then 'PASS' else 'FAIL (writes refused: '||o_ok||', reads empty: '||o_ok2||')' end;
    insert into rls_results values (3631,'a parent cannot make offers, read the trial''s list or reword the club''s emails; another tenant neither (0361, 0363)', r);

    if not o_had then
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'offers';
    end if;
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
  end;

  -- hiro item 9 (0364–0366): the signed Code of Conduct and deposits.
  declare
    h_doc uuid; h_had boolean; h_n integer; h_ok boolean; h_ok2 boolean; h_j jsonb; h_j2 jsonb; r text;
  begin
    select exists (select 1 from public.academy_extras where academy_id = ACAD_A and feature = 'conduct_deposits') into h_had;
    insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'conduct_deposits') on conflict do nothing;

    -- A stranger can call none of it, and the trigger functions are nobody's to call.
    select count(*) into h_n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
     where ns.nspname = 'public'
       and ((p.proname in ('publish_conduct', 'retire_conduct', 'conduct_documents', 'conduct_to_sign', 'sign_conduct', 'my_conduct',
                           'conduct_signatures', 'keep_join_conduct', 'set_program_deposit', 'record_payment_by_hand',
                           'unrecord_payment_by_hand', 'refund_by_hand', 'deposit_cents_for')
             and has_function_privilege('anon', p.oid, 'execute'))
         or (p.proname in ('registration_requests_conduct', 'registration_requests_conduct_kept', 'program_registrations_conduct',
                           'join_requests_conduct', 'payments_part', 'keep_join_conduct', 'deposit_cents_for')
             and has_function_privilege('authenticated', p.oid, 'execute')));
    r := case when h_n = 0 then 'PASS' else 'FAIL ('||h_n||')' end;
    insert into rls_results values (3641,'a stranger can call none of the Code of Conduct or deposit functions, and their triggers and server-only helpers are no browser''s to call (0364–0365)', r);

    -- A parent and another tenant cannot write the club's Code of Conduct, or read who signed.
    h_ok := false; h_ok2 := false;
    perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    begin
      perform public.publish_conduct(ACAD_A, 'everyone', 'A parent''s rules', 'A parent writing the club''s Code of Conduct for it.');
    exception when others then h_ok := true;
    end;
    h_j := public.conduct_signatures(ACAD_A);
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    begin
      perform public.publish_conduct(ACAD_A, 'everyone', 'Another club''s rules', 'Another tenant writing this club''s Code of Conduct.');
    exception when others then h_ok2 := true;
    end;
    h_j2 := public.conduct_documents(ACAD_A);
    execute 'reset role';
    r := case when h_ok and h_ok2 and h_j is null and h_j2 is null then 'PASS'
              else 'FAIL (parent refused: '||h_ok||', outsider refused: '||h_ok2||', parent reads signatures: '||(h_j is not null)||', outsider reads the editor: '||(h_j2 is not null)||')' end;
    insert into rls_results values (3642,'only the club''s owner or admin writes its Code of Conduct; a parent cannot read who signed and another tenant cannot open the editor (0364)', r);

    -- With a live document, a registration request without the signature is refused by the table itself.
    insert into public.consent_documents (academy_id, kind, title, version, body, audience, live_at)
    values (ACAD_A, 'code_of_conduct', 'RLS probe conduct', 9001, 'A probe: nobody keeps this.', 'everyone', now())
    returning id into h_doc;
    h_ok := false; h_ok2 := true;
    begin
      insert into public.registration_requests (academy_id, guardian_name, guardian_email, child_name, child_dob, secret_hash, register_as, for_self)
      values (ACAD_A, 'RLS', 'rls@example.com', 'RLS Probe Child', '1990-01-01', repeat('c', 64), 'volunteer', true);
    exception when others then h_ok := true;
    end;
    begin
      insert into public.registration_requests (academy_id, guardian_name, guardian_email, child_name, child_dob, secret_hash, register_as, for_self, conduct_document_id, conduct_signed_name)
      values (ACAD_A, 'RLS', 'rls@example.com', 'RLS Probe Child', '1990-01-01', repeat('d', 64), 'volunteer', true, h_doc, 'RLS Probe');
    exception when others then h_ok2 := false;
    end;
    delete from public.registration_requests where child_name = 'RLS Probe Child';
    delete from public.consent_documents where id = h_doc;
    r := case when h_ok and h_ok2 then 'PASS' else 'FAIL (unsigned refused: '||h_ok||', signed accepted: '||h_ok2||')' end;
    insert into rls_results values (3643,'with the switch on and a Code of Conduct live, the database refuses a registration request without the typed name and takes one with it (0364)', r);

    -- Money by hand: the money role only. A parent and another tenant are refused, and no payment appears.
    select count(*) into h_n from public.payments where method = 'by_hand';
    h_ok := true;
    perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    begin
      perform public.record_payment_by_hand(pr.id, null) from public.payment_requests pr where pr.academy_id = ACAD_A limit 1;
      h_ok := not found;
    exception when others then null;
    end;
    begin
      perform public.set_program_deposit(p.id, 1000, null) from public.programs p where p.academy_id = ACAD_A limit 1;
      h_ok := h_ok and not found;
    exception when others then null;
    end;
    execute 'reset role';
    r := case when h_ok and (select count(*) from public.payments where method = 'by_hand') = h_n
                   and not exists (select 1 from public.payment_requests where academy_id = ACAD_A and (deposit_cents is not null or deposit_bps is not null) and updated_at > now() - interval '1 minute')
              then 'PASS' else 'FAIL (refused: '||h_ok||')' end;
    insert into rls_results values (3651,'a parent can neither record a payment by hand nor set a deposit; nothing is written by trying (0365)', r);

    if not h_had then
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'conduct_deposits';
    end if;
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
  end;

  -- 0453–0457: the match board on the one stream, and time on the field
  -- (hiro items 25–26). The set-up table is the coach's to read and nobody's
  -- to write; every action goes through board_event behind the club's switch
  -- AND the team's Coach Pro; a parent and another club write nothing; a goal
  -- on the board is the goal every reader counts, once; what a family may be
  -- shown of the board asks app_private.board_readable; minutes are the
  -- database's own sum and a coach's correction is never written over.
  declare
    r4530 text := 'FAIL (did not finish)'; r4531 text := 'FAIL (did not finish)'; r4532 text := 'FAIL (did not finish)';
    r4533 text := 'FAIL (did not finish)'; r4560 text := 'FAIL (did not finish)'; r4561 text := 'FAIL (did not finish)';
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    EV constant uuid := '00000000-0000-0000-0000-00000b0a4d01';
    C1 constant uuid := '00000000-0000-0000-0000-00000b0a4d11'; C2 constant uuid := '00000000-0000-0000-0000-00000b0a4d12';
    C3 constant uuid := '00000000-0000-0000-0000-00000b0a4d13'; C4 constant uuid := '00000000-0000-0000-0000-00000b0a4d14';
    C5 constant uuid := '00000000-0000-0000-0000-00000b0a4d15'; C6 constant uuid := '00000000-0000-0000-0000-00000b0a4d16';
    v_p uuid[]; v_t0 timestamptz := now() - interval '90 minutes';
    v_closed int := 0; v_refused int := 0; v_rows int; v_ok boolean; v_score record; v_live jsonb; v_j jsonb; v_m jsonb;
    v_read_off boolean; v_read_on boolean; v_src text; v_min int; v_tm jsonb;
  begin
    begin
      select array_agg(id order by full_name) into v_p from public.players where team_id = U8;
      delete from public.team_coach_pro where team_id = U8;
      delete from public.academy_extras where academy_id = ACAD_A and feature in ('match_board', 'club_site', 'safety_gates', 'concussion_standdown');
      insert into public.events (id, academy_id, team_id, type, title, opponent, starts_at, ends_at, created_by)
      values (EV, ACAD_A, U8, 'match', 'RLS probe board', 'Probe FC', v_t0, v_t0 + interval '1 hour', COACH);

      -- 4531 (first half): refused without the switch, and without Coach Pro.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.match_board(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.board_event(EV, C1, 'kick_off', v_t0); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'match_board');
      v_read_off := app_private.board_readable(EV, null);
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.board_setup(EV, '{"format": 7}'::jsonb); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.board_event(EV, C1, 'kick_off', v_t0); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
      perform public.comp_coach_pro(U8, null, 'rls probe', true);
      v_read_on := app_private.board_readable(EV, null);

      -- The coach runs a game: seven on, one on the bench; a goal, a substitution at 10', a sending-off at 20', half time at 25'.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.board_setup(EV, jsonb_build_object('format', 7, 'formation', '2-3-1', 'lineup', jsonb_build_object(
        'on', (select jsonb_agg(jsonb_build_object('p', v_p[i], 'slot', i - 1)) from generate_series(1, 7) i), 'bench', jsonb_build_array(v_p[8]))));
      perform public.board_event(EV, C1, 'kick_off', v_t0, 1, null, null, null, null, null, jsonb_build_object(
        'on', (select jsonb_agg(jsonb_build_object('p', v_p[i], 'slot', i - 1)) from generate_series(1, 7) i), 'bench', jsonb_build_array(v_p[8])));
      perform public.board_event(EV, C2, 'goal_for', v_t0 + interval '5 minutes', 1, 6, null, v_p[2], v_p[3]);
      perform public.board_event(EV, C2, 'goal_for', v_t0 + interval '5 minutes', 1, 6, null, v_p[2], v_p[3]);
      perform public.board_event(EV, C3, 'sub', v_t0 + interval '10 minutes', 1, 11, null, v_p[8], null, null, jsonb_build_object('off', v_p[1], 'on', v_p[8]));
      perform public.board_event(EV, C4, 'red', v_t0 + interval '20 minutes', 1, 21, null, v_p[4], null, null, '{"side": "us"}'::jsonb);
      perform public.board_event(EV, C5, 'half_time', v_t0 + interval '25 minutes', 1, 20, 5);
      perform public.board_event(EV, C6, 'goal_against', v_t0 + interval '25 minutes 1 second', 1, 20, 5);
      perform public.board_undo(EV, C6);
      v_live := public.event_live(EV);
      v_j := public.match_board(EV);
      -- 4530: the tables.
      begin insert into public.match_boards (event_id, academy_id, format, formation, period_minutes) values (EV, ACAD_A, 7, '2-3-1', 20); exception when insufficient_privilege then v_closed := v_closed + 1; when unique_violation then null; end;
      begin update public.match_boards set format = 5 where event_id = EV; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin insert into public.event_ticker (academy_id, event_id, kind) values (ACAD_A, EV, 'goal_for'); exception when insufficient_privilege then v_closed := v_closed + 1; end;
      execute 'reset role';
      select count(*) into v_rows from public.event_ticker where event_id = EV;
      select * into v_score from app_private.live_score(EV);

      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      if (select count(*) from public.match_boards where event_id = EV) = 0 then v_closed := v_closed + 1; end if;
      begin perform public.match_board(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.board_event(EV, gen_random_uuid(), 'goal_for', now()); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.board_undo(EV, C2); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.board_save_result(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.board_minutes(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.team_minutes(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      v_tm := public.board_share_timeline(EV);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      if (select count(*) from public.match_boards where event_id = EV) = 0 and (select count(*) from public.event_ticker where event_id = EV) = 0 then v_closed := v_closed + 1; end if;
      begin perform public.match_board(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.board_event(EV, gen_random_uuid(), 'goal_against', now()); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.board_share_timeline(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.team_minutes(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      execute 'set local role anon';
      begin perform 1 from public.match_boards limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      execute 'reset role';

      r4530 := case when v_closed = 6 then 'PASS' else 'FAIL (closed doors '||v_closed||' of 6)' end;
      r4531 := case when v_refused = 14 and not v_read_off and v_read_on then 'PASS'
                    else 'FAIL (refusals '||v_refused||' of 14; readable without Coach Pro '||v_read_off||', with it '||v_read_on||')' end;
      r4532 := case when v_rows = 6 and v_score.ours = 1 and v_score.theirs = 0
                         and (v_live -> 'score' ->> 'ours')::int = 1 and jsonb_array_length(v_live -> 'ticks') = 4
                         and not exists (select 1 from jsonb_array_elements(v_live -> 'ticks') t where t ->> 'kind' in ('sub', 'swap', 'formation'))
                         and jsonb_array_length(v_j -> 'events') = 6
                         and (select count(*) from jsonb_array_elements(v_j -> 'events') e where (e ->> 'undone')::boolean) = 1 then 'PASS'
                    else 'FAIL (rows '||v_rows||' of 6, score '||v_score.ours||'–'||v_score.theirs||', the family''s timeline '||jsonb_array_length(v_live -> 'ticks')||' rows of 4)' end;
      r4533 := case when (v_tm -> 'score' ->> 'ours')::int = 1 and (v_tm -> 'cards' -> 'ours' ->> 'red')::int = 1
                         and not exists (select 1 from unnest(v_p) x where v_tm::text like '%'||x::text||'%')
                         and not exists (select 1 from public.players pl where pl.team_id = U8 and v_tm::text like '%'||pl.full_name||'%')
                         and public.public_club_live_today('demo-academy') is null
                         and exists (select 1 from app_private.anon_callable where proname = 'public_club_live_today') then 'PASS'
                    else 'FAIL (the timeline a parent shares: '||left(v_tm::text, 160)||')' end;

      -- 4560: the sum. Full time at 45': second half 30'→45' (15 minutes), so 40 minutes of play.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.board_event(EV, gen_random_uuid(), 'period_start', v_t0 + interval '30 minutes', 2);
      perform public.board_event(EV, gen_random_uuid(), 'full_time', v_t0 + interval '45 minutes', 2);
      perform public.board_save_result(EV);
      execute 'reset role';
      v_m := app_private.board_minutes(EV, now());
      v_ok := (v_m ->> 'game_ms')::bigint = 40 * 60000
              and (v_m -> 'players' -> v_p[2]::text ->> 'on_ms')::bigint = 40 * 60000   -- on throughout
              and (v_m -> 'players' -> v_p[1]::text ->> 'on_ms')::bigint = 10 * 60000   -- off at 10'
              and (v_m -> 'players' -> v_p[8]::text ->> 'on_ms')::bigint = 30 * 60000   -- on at 10'
              and (v_m -> 'players' -> v_p[4]::text ->> 'on_ms')::bigint = 20 * 60000;  -- sent off at 20'
      select minutes, minutes_source into v_min, v_src from public.event_player_stats where event_id = EV and player_id = v_p[8];
      v_ok := v_ok and v_min = 30 and v_src = 'board'
              and (select our_score from public.events where id = EV) = 1
              and (select goals from public.event_player_stats where event_id = EV and player_id = v_p[2]) = 1;
      -- A coach's correction wins, and is marked.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.set_player_stats(EV, jsonb_build_array(jsonb_build_object('player_id', v_p[8], 'goals', 0, 'assists', 0, 'minutes', 25)));
      perform public.board_save_result(EV);
      v_tm := public.team_minutes(U8);
      execute 'reset role';
      select minutes, minutes_source into v_min, v_src from public.event_player_stats where event_id = EV and player_id = v_p[8];
      r4560 := case when v_ok and v_min = 25 and v_src = 'edited' then 'PASS'
                    else 'FAIL (the sum right and saved '||coalesce(v_ok::text,'null')||'; after a correction '||coalesce(v_min::text,'null')||' minutes marked '||coalesce(v_src,'null')||'; '||left(v_m::text, 200)||')' end;
      r4561 := case when (v_tm ->> 'games')::int >= 1
                         and exists (select 1 from jsonb_array_elements(v_tm -> 'players') r where r ->> 'id' = v_p[8]::text and (r ->> 'minutes')::int >= 25 and (r ->> 'available')::int >= 40) then 'PASS'
                    else 'FAIL ('||left(v_tm::text, 200)||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r4561 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (4530,'the match board''s set-up is read by the squad''s coach and written by no browser; nobody inserts a row of the game''s stream by hand; a parent, another club and a stranger read no set-up (0453)', r4530);
    insert into rls_results values (4531,'the board needs the club''s switch AND the team''s Coach Pro; a parent and another club get no board, write no action, undo, save or read minutes; what a family may read asks board_readable (0453–0455)', r4531);
    insert into rls_results values (4532,'one stream: a goal on the board is the goal the live score counts, an action sent twice is one row, an undone row is kept and counted in nothing, and a family''s timeline shows no substitution (0453)', r4532);
    insert into rls_results values (4533,'the timeline a parent may share holds the score and the cards as counts and no child''s name or id; the club website''s live scores answer nothing until the club adds its site (0454)', r4533);
    insert into rls_results values (4560,'time on the field is the database''s own sum of the stream — a substitution, a sending-off, the break left out — saved at full time with the result and the goals; a coach''s correction is marked edited and never written over (0456)', r4560);
    insert into rls_results values (4561,'a season''s minutes per player with what they were available for, for the people who run the team (0457)', r4561);
  end;

  -- 0459–0460: the line-up planner (hiro item 27). A plan, its private
  -- reasons and the words sent to a family live in tables no browser reads
  -- or writes; the planner is the squad's coach's behind the club's switch
  -- AND the team's Coach Pro; a draft shows a family nothing; publishing puts
  -- only the selected side on the team sheet; a family reads the words about
  -- its own child and never a reason.
  declare
    r4590 text := 'FAIL (did not finish)'; r4591 text := 'FAIL (did not finish)'; r4592 text := 'FAIL (did not finish)';
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    EV constant uuid := '00000000-0000-0000-0000-00000b0a5901';
    ZOE constant uuid := '00000000-0000-0000-0000-0000000e0006';
    v_p uuid[]; v_closed int := 0; v_refused int := 0; v_plan uuid; v_j jsonb; v_draft jsonb; v_sheet jsonb; v_notes jsonb; v_other jsonb; v_q text;
  begin
    begin
      select array_agg(id order by full_name) into v_p from public.players where team_id = U8 and id <> ZOE;
      delete from public.team_coach_pro where team_id = U8;
      delete from public.academy_extras where academy_id = ACAD_A and feature in ('lineup_planner', 'match_board', 'safety_gates', 'concussion_standdown');
      delete from public.player_concussions where academy_id = ACAD_A;
      delete from public.suspensions where academy_id = ACAD_A;
      insert into public.events (id, academy_id, team_id, type, title, opponent, starts_at, ends_at, created_by)
      values (EV, ACAD_A, U8, 'match', 'RLS probe planner', 'Probe FC', now() + interval '5 days', now() + interval '5 days 1 hour', COACH);

      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.lineup_planner(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'lineup_planner');
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.save_lineup_plan(EV, null, '{"format": 7}'::jsonb); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
      perform public.comp_coach_pro(U8, null, 'rls probe', true);

      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_j := public.save_lineup_plan(EV, null, jsonb_build_object('format', 7, 'formation', '2-3-1',
        'lineup', jsonb_build_object('on', (select jsonb_agg(jsonb_build_object('p', v_p[i], 'slot', i - 1)) from generate_series(1, 7) i), 'bench', jsonb_build_array(v_p[8])),
        'not_selected', jsonb_build_array(jsonb_build_object('player', ZOE, 'reason', 'coach', 'note', 'RLS-SECRET-REASON'))));
      v_plan := (v_j -> 'plan' ->> 'id')::uuid;
      -- The coach's own browser reads and writes none of the three tables.
      begin perform 1 from public.lineup_plans limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin perform 1 from public.lineup_plan_players limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin perform 1 from public.lineup_family_notes limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin update public.lineup_plans set name = 'x' where id = v_plan; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      execute 'reset role';

      -- A parent, with a draft saved: nothing from any door.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform 1 from public.lineup_plans limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin perform 1 from public.lineup_plan_players limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin perform 1 from public.lineup_family_notes limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin perform public.lineup_planner(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.save_lineup_plan(EV, v_plan, '{"name": "x"}'::jsonb); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.publish_lineup_plan(v_plan, '{}'::jsonb); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.unpublish_lineup_plan(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.delete_lineup_plan(v_plan); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      v_draft := jsonb_build_object('sheet', public.event_lineup(EV), 'notes', public.my_lineup_notes(EV));
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.lineup_planner(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.publish_lineup_plan(v_plan, '{}'::jsonb); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      execute 'set local role anon';
      begin perform 1 from public.lineup_plans limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin perform public.my_lineup_notes(EV); exception when insufficient_privilege then v_closed := v_closed + 1; end;
      execute 'reset role';

      -- Published, each not-selected family told privately.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.publish_lineup_plan(v_plan, '{"squad": "tell", "not_selected": "tell"}'::jsonb);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_sheet := public.event_lineup(EV);
      v_notes := public.my_lineup_notes(EV);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_other := public.my_lineup_notes(EV);
      execute 'reset role';
      select string_agg(n.title || ' ' || coalesce(n.body, '') || ' ' || n.payload::text, ' | ') into v_q
        from public.notification_queue n where n.payload ->> 'event_id' = EV::text and n.kind in ('selected', 'not_selected');

      r4590 := case when v_closed = 9 then 'PASS' else 'FAIL (closed doors '||v_closed||' of 9)' end;
      r4591 := case when v_refused = 9 and v_draft -> 'sheet' = 'null'::jsonb and v_draft -> 'notes' = '[]'::jsonb then 'PASS'
                    else 'FAIL (refusals '||v_refused||' of 9; a parent with a draft saved read '||left(v_draft::text, 120)||')' end;
      r4592 := case when jsonb_array_length(v_sheet -> 'lineup' -> 'players') = 8
                         and not exists (select 1 from jsonb_array_elements(v_sheet -> 'lineup' -> 'players') x where x ->> 'player_id' = ZOE::text or x ->> 'role' = 'out')
                         and jsonb_array_length(v_notes) = 1 and v_notes -> 0 ->> 'player_id' = ZOE::text
                         and v_notes::text not like '%RLS-SECRET%' and v_notes::text not like '%reason%'
                         and v_other = '[]'::jsonb
                         and v_q is not null and v_q not like '%RLS-SECRET%' and v_q not like '%Zoe%' and v_q not like '%'||ZOE::text||'%'
                         and not exists (select 1 from public.messages m where m.event_id = EV) then 'PASS'
                    else 'FAIL (the sheet '||left(coalesce(v_sheet::text,'null'), 80)||'; the family''s notes '||left(coalesce(v_notes::text,'null'), 120)||'; another club '||coalesce(v_other::text,'null')||'; the queue '||left(coalesce(v_q,'null'), 120)||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r4592 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (4590,'a line-up plan, its private reasons and the words sent to a family are in tables no browser reads or writes: not the coach''s, a parent''s or a stranger''s (0459)', r4590);
    insert into rls_results values (4591,'the planner needs the club''s switch AND the team''s Coach Pro and is the squad''s coach''s; a parent and another club read, save, publish and delete nothing, and a draft shows a family no sheet and no note (0459–0460)', r4591);
    insert into rls_results values (4592,'publishing puts only the selected side on the team sheet; a family reads the words about its own child and no reason; another club reads none; no notification names a child and nothing goes in the team chat (0460)', r4592);
  end;

  -- hiro item 10 (0367–0368): kit ordered with the fee. Everything here is rolled back.
  declare
    r3670 text; r3671 text; r3672 text; r3673 text; r3674 text; r3675 text;
    LEO constant uuid := '00000000-0000-0000-0000-0000000e0001';
    k_fee uuid; k_prog uuid; k_shirt uuid; k_socks uuid; k_n integer; k_closed integer := 0; k_refused integer := 0;
    k_j jsonb; k_q jsonb; k_before jsonb; k_after jsonb; k_ok boolean; k_ok2 boolean; k_reg uuid; k_sent jsonb; k_base integer;
  begin
    begin
      -- 3670: three closed tables, and nothing for a stranger.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform 1 from public.kit_items limit 1; exception when insufficient_privilege then k_closed := k_closed + 1; end;
      begin perform 1 from public.kit_order_lines limit 1; exception when insufficient_privilege then k_closed := k_closed + 1; end;
      begin perform 1 from public.kit_order_batches limit 1; exception when insufficient_privilege then k_closed := k_closed + 1; end;
      execute 'reset role';
      execute 'set local role anon';
      begin perform 1 from public.kit_items limit 1; exception when insufficient_privilege then k_closed := k_closed + 1; end;
      begin perform 1 from public.kit_order_lines limit 1; exception when insufficient_privilege then k_closed := k_closed + 1; end;
      execute 'reset role';
      select count(*) into k_n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
       where ns.nspname = 'public'
         and ((p.proname in ('kit_for', 'set_kit_order', 'my_kit_lines', 'kit_catalogue', 'save_kit_item', 'archive_kit_item', 'set_program_kit',
                             'kit_orders', 'kit_mark_sent', 'kit_supplier_rows', 'kit_cents_for_registration')
               and has_function_privilege('anon', p.oid, 'execute'))
           or (p.proname in ('kit_order_lines_size', 'registration_requests_kit', 'registration_requests_kit_lines', 'program_registrations_kit',
                             'offers_kit', 'kit_cents_for_registration')
               and has_function_privilege('authenticated', p.oid, 'execute')));
      r3670 := case when k_closed = 5 and k_n = 0 then 'PASS' else 'FAIL (closed doors '||k_closed||' of 5; functions open to the wrong caller '||k_n||')' end;

      -- A program with a $300 fee, and Leo in it.
      insert into public.payment_requests (academy_id, title, amount_cents, per_player, created_by)
      values (ACAD_A, 'RLS kit fee', 30000, true, COACH) returning id into k_fee;
      insert into public.programs (academy_id, name, kind, status, season, payment_request_id, payment_required, created_by)
      values (ACAD_A, 'RLS kit squad', 'squad', 'open', '2099', k_fee, true, COACH) returning id into k_prog;
      update public.payment_requests set program_id = k_prog where id = k_fee;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      insert into public.program_registrations (academy_id, program_id, player_id, submitted_by, status)
      values (ACAD_A, k_prog, LEO, COACH, 'approved');
      k_before := public.public_programs('demo-academy');

      -- 3671: the switch off. No catalogue, no item saved, nothing offered, the public page untouched, the fee as it was.
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'kit_orders';
      execute 'set local role authenticated';
      k_j := public.kit_catalogue(ACAD_A);
      begin perform public.save_kit_item(ACAD_A, null, '{"name":"RLS shirt","sizes":["8","10"],"price_cents":4500}'::jsonb); exception when insufficient_privilege then k_refused := k_refused + 1; end;
      begin perform public.set_program_kit(k_prog, true); exception when insufficient_privilege then k_refused := k_refused + 1; end;
      begin perform public.kit_mark_sent(ACAD_A); exception when insufficient_privilege then k_refused := k_refused + 1; end;
      begin perform public.kit_supplier_rows(ACAD_A); exception when insufficient_privilege then k_refused := k_refused + 1; end;
      k_ok := public.kit_orders(ACAD_A) is null and public.kit_for(k_prog, LEO) is null;
      execute 'reset role';
      r3671 := case when k_j is null and k_refused = 4 and k_ok and app_private.kit_offer(k_prog) is null
                         and public.public_programs('demo-academy') = app_private.public_programs_0366('demo-academy') then 'PASS'
                    else 'FAIL (catalogue null '||(k_j is null)||', refusals '||k_refused||' of 4, nothing offered '||coalesce(k_ok::text,'null')||')' end;

      -- The switch on: the club makes a required shirt at $45 and optional socks, included, and ticks the program.
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'kit_orders') on conflict do nothing;
      execute 'set local role authenticated';
      k_shirt := public.save_kit_item(ACAD_A, null, '{"name":"RLS shirt","garment":"shirt","sizes":["8","10","12"],"price_cents":4500,"required":true,"print_number":true}'::jsonb);
      k_socks := public.save_kit_item(ACAD_A, null, '{"name":"RLS socks","garment":"socks","sizes":["S","M"],"price_cents":0}'::jsonb);
      perform public.set_program_kit(k_prog, true);
      execute 'reset role';

      -- 3672: a parent chooses for their own child and nobody else's; a size the club does not offer and a missing required item are refused.
      k_refused := 0;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.set_kit_order(k_prog, LEO, jsonb_build_array(jsonb_build_object('item_id', k_shirt, 'size', 'XXXL'))); exception when others then k_refused := k_refused + 1; end;
      begin perform public.set_kit_order(k_prog, LEO, jsonb_build_array(jsonb_build_object('item_id', k_socks, 'size', 'S'))); exception when others then k_refused := k_refused + 1; end;
      begin perform public.save_kit_item(ACAD_A, null, '{"name":"A parent''s item","sizes":["8"]}'::jsonb); exception when insufficient_privilege then k_refused := k_refused + 1; end;
      begin perform public.kit_supplier_rows(ACAD_A); exception when insufficient_privilege then k_refused := k_refused + 1; end;
      k_ok := public.kit_orders(ACAD_A) is null and public.kit_catalogue(ACAD_A) is null;
      k_j := public.set_kit_order(k_prog, LEO, jsonb_build_array(
               jsonb_build_object('item_id', k_shirt, 'size', '10', 'print_number', 7),
               jsonb_build_object('item_id', k_socks, 'size', 'S')));
      k_q := public.quote_payment(k_fee, LEO);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.set_kit_order(k_prog, LEO, jsonb_build_array(jsonb_build_object('item_id', k_shirt, 'size', '8'))); exception when insufficient_privilege then k_refused := k_refused + 1; end;
      k_ok := k_ok and public.kit_orders(ACAD_A) is null and jsonb_array_length(public.kit_for(k_prog, LEO)->'lines') = 0
              and jsonb_array_length(public.my_kit_lines(ACAD_A)) = 0;
      execute 'reset role';
      r3672 := case when k_refused = 5 and k_ok and jsonb_array_length(k_j->'lines') = 2 and (k_j->>'kit_cents')::int = 4500
                         and (select shirt_size from public.players where id = LEO) = '10' then 'PASS'
                    else 'FAIL (refusals '||k_refused||' of 5; others read nothing '||coalesce(k_ok::text,'null')||'; '||left(coalesce(k_j::text,'null'), 160)||')' end;

      -- 3673: one total. The quote is the fee plus the kit, with its lines; who-owes reads the same; never a second fee.
      k_base := app_private.fee_base_cents(k_fee, LEO, null);
      r3673 := case when (k_q->>'kit_cents')::int = 4500 and (k_q->>'net_cents')::int = (k_q->>'fee_cents')::int + 4500
                         and (k_q->>'outstanding_cents')::int = (k_q->>'net_cents')::int
                         and jsonb_array_length(k_q->'kit') = 2
                         and k_base = (k_q->>'net_cents')::int + (k_q->>'voucher_cents')::int
                         and (select count(*) from public.payment_requests where academy_id = ACAD_A and title like 'RLS kit%') = 1 then 'PASS'
                    else 'FAIL (quote '||left(coalesce(k_q::text,'null'), 200)||'; who-owes base '||coalesce(k_base::text,'null')||')' end;

      -- 3674: the public form. The page offers the kit; a request without the required shirt is refused by the table; one with it keeps its lines,
      -- priced by the database whatever the form sent; approval hands them to the player and a decline removes them.
      k_after := public.public_programs('demo-academy');
      k_ok := exists (select 1 from jsonb_array_elements(k_after->'programs') p where p->>'id' = k_prog::text and jsonb_array_length(p->'kit') = 2)
              and not exists (select 1 from jsonb_array_elements(k_after->'programs') p where p->>'id' <> k_prog::text and p ? 'kit');
      k_ok2 := false;
      begin
        insert into public.registration_requests (academy_id, program_id, guardian_name, guardian_email, child_name, child_dob, secret_hash, conduct_document_id, conduct_signed_name)
        values (ACAD_A, k_prog, 'RLS', 'rls@example.com', 'RLS Probe Child', '2016-01-01', repeat('e', 64),
                app_private.conduct_document(ACAD_A, 'parents'), 'RLS Probe');
      exception when others then k_ok2 := true;
      end;
      insert into public.registration_requests (academy_id, program_id, guardian_name, guardian_email, child_name, child_dob, secret_hash, conduct_document_id, conduct_signed_name, kit)
      values (ACAD_A, k_prog, 'RLS', 'rls@example.com', 'RLS Probe Child', '2016-01-01', repeat('f', 64),
              app_private.conduct_document(ACAD_A, 'parents'), 'RLS Probe',
              jsonb_build_array(jsonb_build_object('item_id', k_shirt, 'size', '12', 'unit_price_cents', 1)))
      returning id into k_reg;
      k_ok := k_ok and k_ok2 and public.kit_cents_for_registration(k_reg) = 4500
              and (select count(*) from public.kit_order_lines where registration_request_id = k_reg and player_id is null and request_id = k_fee) = 1;
      update public.registration_requests set status = 'declined' where id = k_reg;
      r3674 := case when k_ok and not exists (select 1 from public.kit_order_lines where registration_request_id = k_reg) then 'PASS'
                    else 'FAIL (offered on the page and kept by the request '||coalesce(k_ok::text,'null')||'; without the shirt refused '||k_ok2||')' end;

      -- 3675: the club's list and the supplier's file; a paid fee locks the kit; marking sent takes it off the new list.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      k_j := public.kit_orders(ACAD_A);
      k_sent := public.kit_supplier_rows(ACAD_A);
      execute 'reset role';
      k_ok := (k_j->>'new_garments')::int = 2 and (k_j->>'unpaid_new')::int = 1
              and exists (select 1 from jsonb_array_elements(k_j->'teams') t, jsonb_array_elements(t->'lines') l where l->>'paid' = 'unpaid' and l->>'item' = 'RLS shirt')
              and exists (select 1 from jsonb_array_elements(k_j->'teams') t, jsonb_array_elements(t->'lines') l where l->>'paid' = 'included')
              and jsonb_array_length(k_sent->'rows') = 2 and k_sent->>'reference' = 'NOT SENT'
              and exists (select 1 from jsonb_array_elements(k_sent->'rows') x where x->>'item' = 'RLS shirt' and x->>'size' = '10' and (x->>'print_number')::int = 7 and x->>'print_name' is null);
      insert into public.payments (academy_id, request_id, profile_id, player_id, amount_cents, currency, status, instalment_seq, paid_at)
      values (ACAD_A, k_fee, PARENT, LEO, (k_q->>'net_cents')::int, 'aud', 'paid', 1, now());
      k_ok2 := false;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.set_kit_order(k_prog, LEO, jsonb_build_array(jsonb_build_object('item_id', k_shirt, 'size', '12'))); exception when others then k_ok2 := true; end;
      k_q := public.quote_payment(k_fee, LEO);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      k_sent := public.kit_mark_sent(ACAD_A, true);
      k_j := public.kit_orders(ACAD_A);
      execute 'reset role';
      r3675 := case when k_ok and k_ok2 and (k_q->>'outstanding_cents')::int = 0 and (k_sent->>'garments')::int = 2 and k_sent->>'reference' like 'KIT-%'
                         and (k_j->>'new_garments')::int = 0 and jsonb_array_length(k_j->'orders') = 1
                         and jsonb_array_length(public.kit_supplier_rows(ACAD_A, (k_sent->>'id')::uuid)->'rows') = 2 then 'PASS'
                    else 'FAIL (list and file '||coalesce(k_ok::text,'null')||'; paid kit locked '||k_ok2||'; sent '||left(coalesce(k_sent::text,'null'), 120)||'; after '||left(coalesce(k_j::text,'null'), 120)||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r3675 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    r3670 := coalesce(r3670, 'FAIL (not reached)'); r3671 := coalesce(r3671, 'FAIL (not reached)'); r3672 := coalesce(r3672, 'FAIL (not reached)');
    r3673 := coalesce(r3673, 'FAIL (not reached)'); r3674 := coalesce(r3674, 'FAIL (not reached)'); r3675 := coalesce(r3675, 'FAIL (not reached)');
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (3670,'the kit tables are closed to every browser, a stranger can call none of the kit functions and the triggers are nobody''s to call (0367–0368)', r3670);
    insert into rls_results values (3671,'without the kit_orders switch there is no catalogue, nothing is offered or saved, and the public registration page is exactly what it was (0367–0368)', r3671);
    insert into rls_results values (3672,'a parent chooses kit for their own child only, in sizes the club offers, with every required item; a parent and another club read no order list and change no item (0367)', r3672);
    insert into rls_results values (3673,'kit joins the fee''s ONE total: the quote is the fee plus the kit with its lines, who-owes reads the same sum, and no second fee is made (0367)', r3673);
    insert into rls_results values (3674,'the public page offers a ticked program''s kit; the table refuses a registration without a required item, prices a line itself, and drops the lines on a decline (0367–0368)', r3674);
    insert into rls_results values (3675,'the club''s order list says what is new and who has paid, the supplier''s file has a row per line, a paid fee locks its kit, and marking an order sent empties the new list (0368)', r3675);
  end;

  -- hiro item 11 (0370): the Treasurer's Xero files and casual-staff pay. Everything here is rolled back.
  declare
    r3700 text; r3701 text; r3702 text; r3703 text;
    LEO constant uuid := '00000000-0000-0000-0000-0000000e0001';
    x_fee uuid; x_pay uuid; x_n integer; x_closed integer := 0; x_refused integer := 0; x_j jsonb; x_rows jsonb; x_staff uuid; x_ok boolean; x_today date;
  begin
    begin
      -- 3700: two closed tables, nothing for a stranger.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform 1 from public.xero_settings limit 1; exception when insufficient_privilege then x_closed := x_closed + 1; end;
      begin perform 1 from public.casual_staff_pay limit 1; exception when insufficient_privilege then x_closed := x_closed + 1; end;
      execute 'reset role';
      execute 'set local role anon';
      begin perform 1 from public.casual_staff_pay limit 1; exception when insufficient_privilege then x_closed := x_closed + 1; end;
      execute 'reset role';
      select count(*) into x_n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
       where ns.nspname = 'public'
         and p.proname in ('xero_mapping', 'save_xero_settings', 'staff_pay', 'save_staff_pay', 'mark_staff_pay', 'xero_rows')
         and has_function_privilege('anon', p.oid, 'execute');
      r3700 := case when x_closed = 3 and x_n = 0 then 'PASS' else 'FAIL (closed doors '||x_closed||' of 3; open to a stranger '||x_n||')' end;

      -- 3701: the switch off. Nothing answers, nothing is saved — the owner included.
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'xero_export';
      x_today := (now() at time zone 'Australia/Sydney')::date;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      x_ok := public.xero_mapping(ACAD_A) is null and public.staff_pay(ACAD_A) is null;
      begin perform public.save_xero_settings(ACAD_A, '{"kinds":{}}'::jsonb); exception when insufficient_privilege then x_refused := x_refused + 1; end;
      begin perform public.save_staff_pay(ACAD_A, null, jsonb_build_object('person_name','RLS Casual','worked_on',x_today,'quantity',2,'rate_cents',3000)); exception when insufficient_privilege then x_refused := x_refused + 1; end;
      begin perform public.xero_rows(ACAD_A, x_today - 7, x_today); exception when insufficient_privilege then x_refused := x_refused + 1; end;
      execute 'reset role';
      r3701 := case when x_ok and x_refused = 3 then 'PASS' else 'FAIL (reads null '||coalesce(x_ok::text,'null')||', refusals '||x_refused||' of 3)' end;

      -- The switch on; a fee raised today, paid by Leo's parent, part refunded; a casual-staff record.
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'xero_export') on conflict do nothing;
      insert into public.payment_requests (academy_id, team_id, title, amount_cents, per_player, created_by)
      values (ACAD_A, '00000000-0000-0000-0000-0000000d0008', 'RLS xero levy', 5000, true, COACH) returning id into x_fee;
      insert into public.payments (academy_id, request_id, profile_id, player_id, amount_cents, card_fee_cents, currency, status, instalment_seq, paid_at, stripe_payment_intent)
      values (ACAD_A, x_fee, PARENT, LEO, 5000, 115, 'aud', 'paid', 1, now(), 'pi_rls_probe') returning id into x_pay;

      -- 3702: the money role only. A parent and another club are refused everything and read nothing.
      x_refused := 0;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      x_ok := public.xero_mapping(ACAD_A) is null and public.staff_pay(ACAD_A) is null;
      begin perform public.xero_rows(ACAD_A, x_today - 7, x_today); exception when insufficient_privilege then x_refused := x_refused + 1; end;
      begin perform public.save_xero_settings(ACAD_A, '{"kinds":{}}'::jsonb); exception when insufficient_privilege then x_refused := x_refused + 1; end;
      begin perform public.save_staff_pay(ACAD_A, null, jsonb_build_object('person_name','A parent''s record','worked_on',x_today,'quantity',1,'rate_cents',100)); exception when insufficient_privilege then x_refused := x_refused + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      x_ok := x_ok and public.xero_mapping(ACAD_A) is null;
      begin perform public.xero_rows(ACAD_A, x_today - 7, x_today); exception when insufficient_privilege then x_refused := x_refused + 1; end;
      begin perform public.save_staff_pay(ACAD_A, null, jsonb_build_object('person_name','Another club''s record','worked_on',x_today,'quantity',1,'rate_cents',100)); exception when insufficient_privilege then x_refused := x_refused + 1; end;
      execute 'reset role';
      r3702 := case when x_ok and x_refused = 5 and not exists (select 1 from public.casual_staff_pay where academy_id = ACAD_A and person_name like '%record') then 'PASS'
                    else 'FAIL (reads null '||coalesce(x_ok::text,'null')||', refusals '||x_refused||' of 5)' end;

      -- 3703: the owner maps, records and reads. A bad account code is refused; the amount is the database's sum;
      -- the rows hold the fee, the payment, its card fee and the staff record — and no date of birth or phone.
      x_refused := 0;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.save_xero_settings(ACAD_A, '{"kinds":{"team_fee":{"account":"not a code!","tax":"GST Free Income"}}}'::jsonb); exception when others then x_refused := x_refused + 1; end;
      begin perform public.save_xero_settings(ACAD_A, '{"kinds":{"team_fee":{"account":"200","tax":"Made up"}}}'::jsonb); exception when others then x_refused := x_refused + 1; end;
      perform public.save_xero_settings(ACAD_A, '{"tracking_name":"Team","kinds":{"team_fee":{"account":"200","tax":"GST Free Income","tracking":"team"}}}'::jsonb);
      x_staff := public.save_staff_pay(ACAD_A, null, jsonb_build_object('person_name','RLS Casual','worked_on',x_today,'unit','hours','quantity',2.5,'rate_cents',3050,'amount_cents',1));
      x_j := public.xero_mapping(ACAD_A);
      x_rows := public.xero_rows(ACAD_A, x_today - 1, x_today);
      execute 'reset role';
      x_ok := x_refused = 2
              and x_j->'mapping'->'kinds'->'team_fee'->>'account' = '200'
              and (select amount_cents from public.casual_staff_pay where id = x_staff) = 7625
              and exists (select 1 from jsonb_array_elements(x_rows->'fees') f where f->>'kind' = 'team_fee' and f->>'description' like 'RLS xero levy — %' and (f->>'amount_cents')::int > 0)
              and exists (select 1 from jsonb_array_elements(x_rows->'bank') bk where bk->>'reference' = 'pi_rls_probe' and (bk->>'amount_cents')::int = 5000 and bk->>'kind' = 'team_fee')
              and exists (select 1 from jsonb_array_elements(x_rows->'bank') bk where bk->>'kind' = 'card_fee' and (bk->>'amount_cents')::int = 115)
              and exists (select 1 from jsonb_array_elements(x_rows->'bills') bk where bk->>'kind' = 'staff_pay' and bk->>'contact' = 'RLS Casual' and (bk->>'amount_cents')::int = 7625)
              and x_rows::text !~ '20[01][0-9]-[0-9]{2}-[0-9]{2}T'
              and not exists (select 1 from public.players pl where pl.academy_id = ACAD_A and pl.dob is not null and x_rows::text like '%'||pl.dob::text||'%' and pl.dob < current_date - 400)
              and not exists (select 1 from public.profiles pr where pr.phone is not null and length(pr.phone::text) > 8 and x_rows::text like '%'||pr.phone::text||'%');
      r3703 := case when x_ok then 'PASS' else 'FAIL (bad mappings refused '||x_refused||' of 2; '||left(coalesce(x_rows::text,'null'), 260)||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r3703 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    r3700 := coalesce(r3700, 'FAIL (not reached)'); r3701 := coalesce(r3701, 'FAIL (not reached)'); r3702 := coalesce(r3702, 'FAIL (not reached)'); r3703 := coalesce(r3703, 'FAIL (not reached)');
    insert into rls_results values (3700,'the Xero mapping and the casual-staff pay record are closed to every browser, and a stranger can call none of their functions (0370)', r3700);
    insert into rls_results values (3701,'without the xero_export switch nothing answers and nothing is saved, the owner included (0370)', r3701);
    insert into rls_results values (3702,'only the money role maps, records casual-staff pay and reads the rows; a parent and another club are refused and nothing is written by trying (0370)', r3702);
    insert into rls_results values (3703,'the rows hold the fee, the payment with its card fee apart and the staff record with the database''s own sum; a bad account code or tax type is refused; no date of birth or phone is in them (0370)', r3703);
  end;

  -- hiro item 12 (0373): the committee's compliance dashboard. Everything here is rolled back.
  declare
    r3730 text; r3731 text; r3732 text; r3733 text;
    c_n integer; c_closed integer := 0; c_refused integer := 0; c_j jsonb; c_x jsonb; c_ok boolean; c_r jsonb; c_r2 jsonb; c_q integer; c_board integer; c_board2 integer;
  begin
    begin
      -- 3730: the reminder log is closed; nothing for a stranger.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform 1 from public.compliance_reminders limit 1; exception when insufficient_privilege then c_closed := c_closed + 1; end;
      execute 'reset role';
      execute 'set local role anon';
      begin perform 1 from public.compliance_reminders limit 1; exception when insufficient_privilege then c_closed := c_closed + 1; end;
      execute 'reset role';
      select count(*) into c_n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
       where ns.nspname = 'public'
         and p.proname in ('compliance_dashboard', 'compliance_remind', 'compliance_remind_all', 'compliance_export')
         and has_function_privilege('anon', p.oid, 'execute');
      r3730 := case when c_closed = 2 and c_n = 0 then 'PASS' else 'FAIL (closed doors '||c_closed||' of 2; open to a stranger '||c_n||')' end;

      -- 3731: the switch off. No dashboard, no reminder, no export — and the Checks screen answers exactly as it did.
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'compliance';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into c_board from public.clearance_board(ACAD_A);
      c_ok := public.compliance_dashboard(ACAD_A) is null;
      begin perform public.compliance_remind(ACAD_A, MARCUS); exception when insufficient_privilege then c_refused := c_refused + 1; end;
      begin perform public.compliance_remind_all(ACAD_A); exception when insufficient_privilege then c_refused := c_refused + 1; end;
      begin perform public.compliance_export(ACAD_A); exception when insufficient_privilege then c_refused := c_refused + 1; end;
      execute 'reset role';
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'compliance') on conflict do nothing;
      execute 'set local role authenticated';
      select count(*) into c_board2 from public.clearance_board(ACAD_A);
      execute 'reset role';
      r3731 := case when c_ok and c_refused = 3 and c_board > 0 and c_board = c_board2 then 'PASS'
                    else 'FAIL (dashboard null '||coalesce(c_ok::text,'null')||', refusals '||c_refused||' of 3, the Checks board '||c_board||' then '||c_board2||')' end;

      -- 3732: the committee only. A parent and another club see nothing, remind nobody, export nothing.
      c_refused := 0;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      c_ok := public.compliance_dashboard(ACAD_A) is null;
      begin perform public.compliance_remind(ACAD_A, MARCUS); exception when insufficient_privilege then c_refused := c_refused + 1; end;
      begin perform public.compliance_export(ACAD_A); exception when insufficient_privilege then c_refused := c_refused + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      c_ok := c_ok and public.compliance_dashboard(ACAD_A) is null;
      begin perform public.compliance_remind_all(ACAD_A); exception when insufficient_privilege then c_refused := c_refused + 1; end;
      begin perform public.compliance_export(ACAD_A); exception when insufficient_privilege then c_refused := c_refused + 1; end;
      execute 'reset role';
      r3732 := case when c_ok and c_refused = 4 and not exists (select 1 from public.compliance_reminders where academy_id = ACAD_A) then 'PASS'
                    else 'FAIL (reads null '||coalesce(c_ok::text,'null')||', refusals '||c_refused||' of 4)' end;

      -- 3733: the owner's dashboard. Marcus coaches with no check on file: missing. One reminder to HIM through the
      -- existing queue, recorded; a second the same day is not sent; the dashboard carries no check's number, the export does.
      delete from public.staff_clearances where academy_id = ACAD_A and profile_id = MARCUS;
      insert into public.staff_clearances (academy_id, profile_id, kind, number, outcome, expires_on, verified_by)
      values (ACAD_A, COACH, 'wwcc', 'WWC7777777E', 'cleared', current_date + 20, COACH)
      on conflict (academy_id, profile_id) do update set number = excluded.number, outcome = excluded.outcome, expires_on = excluded.expires_on;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      c_j := public.compliance_dashboard(ACAD_A);
      c_r := public.compliance_remind(ACAD_A, MARCUS);
      c_r2 := public.compliance_remind(ACAD_A, MARCUS);
      c_x := public.compliance_export(ACAD_A);
      execute 'reset role';
      select count(*) into c_q from public.notification_queue nq
       where nq.academy_id = ACAD_A and nq.profile_id = MARCUS and nq.kind = 'wwcc_expiring' and nq.payload->>'reminder' = 'true' and nq.created_at > now() - interval '1 minute';
      c_ok := exists (select 1 from jsonb_array_elements(c_j->'people') p where p->>'profile_id' = MARCUS::text and p->'wwcc'->>'state' = 'missing' and p->'roles' ? 'Coach')
              and exists (select 1 from jsonb_array_elements(c_j->'people') p where p->>'profile_id' = COACH::text and p->'wwcc'->>'state' = 'expiring_30')
              and (c_j->'wwcc'->>'missing')::int >= 1
              and c_j::text not like '%WWC7777777E%'
              and c_x::text like '%WWC7777777E%'
              and c_r->>'result' = 'sent' and c_r2->>'result' = 'today' and c_q = 1
              and (select count(*) from public.compliance_reminders where academy_id = ACAD_A and profile_id = MARCUS and what = 'wwcc' and sent_by = COACH) = 1;
      r3733 := case when c_ok then 'PASS'
                    else 'FAIL (first '||coalesce(c_r::text,'null')||', second '||coalesce(c_r2::text,'null')||', queued '||c_q||'; '||left(coalesce(c_j->'wwcc','null')::text, 160)||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r3733 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    r3730 := coalesce(r3730, 'FAIL (not reached)'); r3731 := coalesce(r3731, 'FAIL (not reached)'); r3732 := coalesce(r3732, 'FAIL (not reached)'); r3733 := coalesce(r3733, 'FAIL (not reached)');
    insert into rls_results values (3730,'the compliance reminder log is closed to every browser and a stranger can call none of the dashboard''s functions (0373)', r3730);
    insert into rls_results values (3731,'without the compliance switch there is no dashboard, reminder or export, and the Checks screen answers exactly as it did — safeguarding is never behind a switch (0373)', r3731);
    insert into rls_results values (3732,'only the committee opens the compliance dashboard; a parent and another club see nothing, remind nobody and export nothing (0373)', r3732);
    insert into rls_results values (3733,'a coach with no check is missing and one expiring in 20 days is flagged; a reminder goes to the person through the existing queue once a day and is recorded; a check''s number is in the export and never on the dashboard (0373)', r3733);
  end;

  -- hiro item 13 (0376): the rollover wizard. Everything here is rolled back.
  declare
    r3760 text; r3761 text; r3762 text; r3763 text;
    w_n integer; w_closed integer := 0; w_refused integer := 0; w_j jsonb; w_plan jsonb; w_res jsonb; w_un jsonb; w_ok boolean; w_ok2 boolean;
    w_before jsonb; w_after jsonb; w_active integer; w_from text; w_new uuid; w_block text; w_told integer;
  begin
    begin
      -- 3760: the record is closed; nothing for a stranger.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform 1 from public.season_rollovers limit 1; exception when insufficient_privilege then w_closed := w_closed + 1; end;
      execute 'reset role';
      execute 'set local role anon';
      begin perform 1 from public.season_rollovers limit 1; exception when insufficient_privilege then w_closed := w_closed + 1; end;
      execute 'reset role';
      select count(*) into w_n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
       where ns.nspname = 'public' and p.proname in ('rollover_wizard', 'confirm_rollover', 'undo_rollover') and has_function_privilege('anon', p.oid, 'execute');
      r3760 := case when w_closed = 2 and w_n = 0 then 'PASS' else 'FAIL (closed doors '||w_closed||' of 2; open to a stranger '||w_n||')' end;

      -- 3761: the switch off: no proposal, no confirm. Then on: a parent, a coach's own club role aside, and another club get nothing.
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'rollover_wizard';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      w_ok := public.rollover_wizard(ACAD_A) is null;
      begin perform public.confirm_rollover(ACAD_A, '2026', '2027', '{"squads":[],"players":{}}'::jsonb); exception when insufficient_privilege then w_refused := w_refused + 1; end;
      execute 'reset role';
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'rollover_wizard') on conflict do nothing;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      w_ok := w_ok and public.rollover_wizard(ACAD_A) is null;
      begin perform public.confirm_rollover(ACAD_A, '2026', '2027', '{"squads":[],"players":{}}'::jsonb); exception when insufficient_privilege then w_refused := w_refused + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      w_ok := w_ok and public.rollover_wizard(ACAD_A) is null;
      begin perform public.confirm_rollover(ACAD_A, '2026', '2027', '{"squads":[],"players":{}}'::jsonb); exception when insufficient_privilege then w_refused := w_refused + 1; end;
      execute 'reset role';
      r3761 := case when w_ok and w_refused = 3 then 'PASS' else 'FAIL (reads null '||coalesce(w_ok::text,'null')||', refusals '||w_refused||' of 3)' end;

      -- 3762: the owner's proposal covers every child on an active squad, each with a destination and a reason;
      -- one confirm moves them all, ends the old season, tells each family once and names no child.
      select coalesce(jsonb_object_agg(pl.id, pl.team_id), '{}'::jsonb) into w_before
        from public.players pl join public.teams t on t.id = pl.team_id where t.academy_id = ACAD_A and t.status = 'active';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      w_j := public.rollover_wizard(ACAD_A);
      execute 'reset role';
      w_from := w_j->>'from';
      select count(*) into w_active from public.players pl join public.teams t on t.id = pl.team_id
       where t.academy_id = ACAD_A and t.season = w_from and t.status = 'active';
      w_ok := jsonb_array_length(w_j->'players') = w_active and w_active > 0
              and not exists (select 1 from jsonb_array_elements(w_j->'players') p where coalesce(p->>'to_key','') = '' or coalesce(p->>'reason','') = '')
              and jsonb_array_length(w_j->'squads') = (select count(*) from public.teams t where t.academy_id = ACAD_A and t.season = w_from and t.status = 'active');
      w_plan := jsonb_build_object(
        'squads', (select jsonb_agg(jsonb_build_object('key', s->>'key', 'from', s->'from', 'name', s->>'name', 'age_group', s->>'age_group', 'capacity', s->'capacity')) from jsonb_array_elements(w_j->'squads') s),
        'players', (select jsonb_object_agg(p->>'id', p->>'to_key') from jsonb_array_elements(w_j->'players') p),
        'intake', '[]'::jsonb);
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      w_res := public.confirm_rollover(ACAD_A, w_from, w_j->>'to', w_plan);
      execute 'reset role';
      select count(*) into w_told from public.notification_queue nq
       where nq.academy_id = ACAD_A and nq.kind = 'team_published' and nq.payload->>'rollover' = 'true' and nq.created_at > now() - interval '1 minute';
      w_ok2 := (w_res->>'players')::int = w_active and (w_res->>'teams')::int = jsonb_array_length(w_j->'squads')
               and not exists (select 1 from public.teams t where t.academy_id = ACAD_A and t.season = w_from and t.status = 'active')
               and (w_res->>'families_told')::int = w_told and w_told > 0
               and (select count(*) from (select nq.profile_id from public.notification_queue nq
                                           where nq.academy_id = ACAD_A and nq.kind = 'team_published' and nq.payload->>'rollover' = 'true'
                                             and nq.created_at > now() - interval '1 minute' group by nq.profile_id having count(*) > 1) d) = 0
               and not exists (select 1 from public.notification_queue nq join public.players pl on pl.academy_id = ACAD_A
                                where nq.academy_id = ACAD_A and nq.payload->>'rollover' = 'true' and nq.created_at > now() - interval '1 minute'
                                  and (nq.title || ' ' || nq.body) like '%' || pl.full_name || '%');
      r3762 := case when w_ok and w_ok2 then 'PASS'
                    else 'FAIL (proposal whole '||coalesce(w_ok::text,'null')||'; confirmed '||coalesce(w_ok2::text,'null')||': '||left(coalesce(w_res::text,'null'), 200)||', told '||w_told||')' end;

      -- 3763: undo puts every child back and removes the new squads; once the new season's first event has
      -- started (or a family has registered) it refuses, in a sentence.
      select (s->>'id')::uuid into w_new from jsonb_array_elements(w_res->'squads') s limit 1;
      insert into public.events (academy_id, team_id, title, type, starts_at) values (ACAD_A, w_new, 'RLS rollover probe', 'training', now() - interval '1 hour');
      w_block := app_private.rollover_blocked((w_res->>'rollover_id')::uuid);
      w_ok := w_block like 'The new season has started%';
      w_refused := 0;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.undo_rollover((w_res->>'rollover_id')::uuid); exception when others then w_refused := w_refused + 1; end;
      execute 'reset role';
      delete from public.events where title = 'RLS rollover probe';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.undo_rollover((w_res->>'rollover_id')::uuid); exception when insufficient_privilege then w_refused := w_refused + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      w_un := public.undo_rollover((w_res->>'rollover_id')::uuid);
      execute 'reset role';
      select coalesce(jsonb_object_agg(pl.id, pl.team_id), '{}'::jsonb) into w_after
        from public.players pl join public.teams t on t.id = pl.team_id where t.academy_id = ACAD_A and t.status = 'active';
      r3763 := case when w_ok and w_refused = 2 and w_after = w_before and (w_un->>'players_back')::int = w_active
                         and not exists (select 1 from public.teams t where t.academy_id = ACAD_A and t.season = w_j->>'to')
                         and exists (select 1 from public.season_rollovers where id = (w_res->>'rollover_id')::uuid and undone_at is not null) then 'PASS'
                    else 'FAIL (blocked after an event '||coalesce(w_ok::text,'null')||' ['||coalesce(w_block,'null')||']; refusals '||w_refused||' of 2; back as before '||(w_after = w_before)||'; '||coalesce(w_un::text,'null')||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r3763 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    r3760 := coalesce(r3760, 'FAIL (not reached)'); r3761 := coalesce(r3761, 'FAIL (not reached)'); r3762 := coalesce(r3762, 'FAIL (not reached)'); r3763 := coalesce(r3763, 'FAIL (not reached)');
    insert into rls_results values (3760,'the record of a rollover is closed to every browser and a stranger can call none of the wizard''s functions (0376)', r3760);
    insert into rls_results values (3761,'without the rollover_wizard switch nothing is proposed or confirmed; with it, only the club''s owners and admins — never a parent or another club (0376)', r3761);
    insert into rls_results values (3762,'the proposal places every child on an active squad with a reason; one confirm moves them all, ends the old season and tells each family once in a notification that names no child (0376)', r3762);
    insert into rls_results values (3763,'an undo puts every child back and removes the new squads; after the new season''s first event has started it is refused in a sentence, and a parent can never undo (0376)', r3763);
  end;

  -- 0462: the result's safety check (hiro item 28). What the check kept is in
  -- a table no browser reads; the gate needs the club's switch AND the team's
  -- Coach Pro; with it on a result is refused until the check is answered,
  -- and the whistle's score is held, not written; a parent and another club
  -- answer and read nothing; a club's own suspension is read by the club's
  -- coaches and the child's own family only, is never the league's to serve,
  -- and is counted down once.
  declare
    r4620 text := 'FAIL (did not finish)'; r4621 text := 'FAIL (did not finish)'; r4622 text := 'FAIL (did not finish)';
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    EV constant uuid := '00000000-0000-0000-0000-00000b0a6201';
    EV2 constant uuid := '00000000-0000-0000-0000-00000b0a6202';
    EV3 constant uuid := '00000000-0000-0000-0000-00000b0a6203';
    LEO constant uuid := '00000000-0000-0000-0000-0000000e0001';
    ZOE constant uuid := '00000000-0000-0000-0000-0000000e0006';
    ARJUN_PARENT constant uuid := '00000000-0000-0000-0000-0000000000b2';
    v_closed int := 0; v_refused int := 0; v_gated int := 0; v_free boolean := false; v_j jsonb; v_k jsonb; v_n int; v_susp uuid;
    v_held record; v_score int; v_own int; v_other int; v_out int; v_shape boolean := false; v_now jsonb; v_same jsonb; v_next jsonb; v_served int; v_again jsonb;
  begin
    begin
      delete from public.team_coach_pro where team_id = U8;
      delete from public.academy_extras where academy_id = ACAD_A and feature in ('safety_gates', 'concussion_standdown', 'match_board', 'lineup_planner');
      delete from public.player_concussions where academy_id = ACAD_A;
      delete from public.suspensions where academy_id = ACAD_A;
      update public.academies set miniroos_scores = true where id = ACAD_A;
      insert into public.events (id, academy_id, team_id, type, title, opponent, starts_at, ends_at, created_by) values
        (EV, ACAD_A, U8, 'match', 'RLS probe gate', 'Probe FC', now() - interval '90 minutes', now() - interval '30 minutes', COACH),
        (EV2, ACAD_A, U8, 'match', 'RLS probe gate 2', 'Probe FC', now() - interval '80 minutes', now() - interval '20 minutes', COACH),
        (EV3, ACAD_A, U8, 'match', 'RLS probe gate 3', 'Probe FC', now() - interval '70 minutes', now() - interval '10 minutes', COACH);

      -- 4621 (first half): no switch, no gate. The check is refused and a result saves as it always has.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.safety_check(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.answer_safety_check(EV, '{"head_knocks": []}'::jsonb); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      perform public.set_event_result(EV3, 1, 0, null, null);
      execute 'reset role';
      v_free := (select our_score = 1 from public.events where id = EV3) and not exists (select 1 from public.result_safety_checks);
      update public.events set our_score = null, their_score = null where id = EV3;
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'safety_gates');
      -- The switch without Coach Pro: still no gate.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.safety_check(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
      perform public.comp_coach_pro(U8, null, 'rls probe', true);

      -- Both on: the result is refused until the check is answered.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.set_event_result(EV, 2, 1, null, null); exception when raise_exception then v_gated := v_gated + 1; end;
      -- The whistle is never refused: the score is held, the game has no result.
      perform public.live_tick(EV2, 'kick_off');
      perform public.live_tick(EV2, 'goal_for');
      perform public.live_tick(EV2, 'full_time');
      -- The coach's own browser reads and writes nothing of what the check kept.
      begin perform 1 from public.result_safety_checks limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin update public.result_safety_checks set state = 'done' where event_id = EV2; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin insert into public.result_safety_checks (event_id, academy_id, team_id, state) values (EV, ACAD_A, U8, 'done'); exception when insufficient_privilege then v_closed := v_closed + 1; end;
      execute 'reset role';
      select c.held_ours, c.state, (select e.our_score from public.events e where e.id = EV2) as written into v_held from public.result_safety_checks c where c.event_id = EV2;

      -- A parent and another club: nothing from any door.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform 1 from public.result_safety_checks limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin perform public.safety_check(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.answer_safety_check(EV, '{"head_knocks": []}'::jsonb); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.club_suspensions(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.safety_check(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.answer_safety_check(EV, '{"head_knocks": []}'::jsonb); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      execute 'set local role anon';
      begin perform 1 from public.result_safety_checks limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin perform public.safety_check(EV); exception when insufficient_privilege then v_closed := v_closed + 1; end;
      execute 'reset role';

      -- The coach answers: a head knock (Zoe), a sending-off (Leo) with two games.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.answer_safety_check(EV, jsonb_build_object('head_knocks', jsonb_build_array(), 'cards', jsonb_build_array(jsonb_build_object('player', LEO, 'kind', 'red'))));
      exception when invalid_parameter_value then v_gated := v_gated + 1; end;
      v_j := public.answer_safety_check(EV, jsonb_build_object('head_knocks', jsonb_build_array(ZOE),
               'cards', jsonb_build_array(jsonb_build_object('player', LEO, 'kind', 'red')),
               'suspensions', jsonb_build_array(jsonb_build_object('player', LEO, 'games', 2))));
      perform public.set_event_result(EV, 2, 1, null, null);
      v_susp := (v_j -> 'suspensions' -> 0 ->> 'id')::uuid;
      -- The whistle's game: answered, and the held score is the result.
      v_k := public.answer_safety_check(EV2, '{"head_knocks": []}'::jsonb);
      v_again := public.answer_safety_check(EV2, '{"head_knocks": []}'::jsonb);
      select count(*) into v_own from public.suspensions where id = v_susp;
      execute 'reset role';
      select our_score into v_score from public.events where id = EV2;
      v_served := (select served from public.suspensions where id = v_susp);
      v_same := app_private.suspension_now(EV, LEO);
      v_next := app_private.suspension_now(EV3, LEO);

      -- Leo's own parent reads the club's suspension; another family and another club do not.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_n from public.suspensions where id = v_susp;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',ARJUN_PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_other from public.suspensions where id = v_susp;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_out from public.suspensions where id = v_susp;
      execute 'reset role';
      -- A club's own suspension can carry no competition and no entry: the league's serving can never reach it.
      begin
        update public.suspensions set entry_id = (select id from public.competition_entries limit 1) where id = v_susp;
      exception when check_violation then v_shape := true; end;

      -- The second game counted one down (Leo took no part). The third: once more, and only once though it is sent twice.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_now := public.answer_safety_check(EV3, '{"head_knocks": []}'::jsonb);
      perform public.answer_safety_check(EV3, '{"head_knocks": []}'::jsonb);
      execute 'reset role';

      r4620 := case when v_closed = 6 and v_n = 1 and v_own = 1 and v_other = 0 and v_out = 0 and v_shape then 'PASS'
                    else 'FAIL (closed doors '||v_closed||' of 6; the suspension read by its family '||v_n||', the coach '||v_own||', another family '||v_other||', another club '||v_out||'; shape held '||v_shape||')' end;
      r4621 := case when v_refused = 8 and v_free and v_gated = 2 and v_held.held_ours = 1 and v_held.state = 'waiting' and v_held.written is null
                         and v_score = 1 and (v_k ->> 'result_written')::boolean and (v_again ->> 'already')::boolean
                         and (select our_score from public.events where id = EV) = 2 then 'PASS'
                    else 'FAIL (refusals '||v_refused||' of 8; free '||v_free||'; gated '||v_gated||' of 2; held '||coalesce(v_held::text,'null')||'; written after '||coalesce(v_score::text,'null')||')' end;
      r4622 := case when v_served = 1 and v_same is null and v_next ->> 'scope' = 'club' and (v_next ->> 'games_left')::int = 1
                         and jsonb_array_length(v_now -> 'served') = 1
                         and (select served = 2 and status = 'served' from public.suspensions where id = v_susp)
                         and exists (select 1 from public.player_concussions where player_id = ZOE and status = 'active')
                         and (select count(*) from public.activity_log where action = 'result.safety_check' and subject_id in (EV, EV2, EV3)) = 3
                         and not exists (select 1 from public.activity_log where action = 'result.safety_check' and subject_id = EV and (detail::text like '%Zoe%' or subject_name like '%Zoe%')) then 'PASS'
                    else 'FAIL (served before '||coalesce(v_served::text,'null')||'; the same game '||coalesce(v_same::text,'null')||'; the next '||coalesce(v_next::text,'null')||'; the third check '||left(coalesce(v_now::text,'null'), 160)||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r4622 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (4620,'what a result''s safety check kept is in a table no browser reads or writes; a club''s own suspension is read by the club''s coaches and the child''s own family, not another family or club, and can carry no competition entry (0462)', r4620);
    insert into rls_results values (4621,'the safety check needs the club''s switch AND the team''s Coach Pro: without them a result saves as before; with them a result is refused until the check is answered, the whistle''s score is held and written on the answer, and a parent and another club answer and read nothing (0462)', r4621);
    insert into rls_results values (4622,'a sending-off needs the coach''s answer and makes the club''s own suspension, which is not served in its own game, keeps the player out of the next and is counted down once a game; a head knock becomes a concussion record; one line in the log that names no child (0462)', r4622);
  end;

  -- 0465: the concussion stand-down (hiro item 29). A stand-down is read by
  -- the club's coaches and the child's own family only and written by no
  -- browser; it needs the club's switch AND the team's Coach Pro; until the
  -- return date AND the club's clearance the player is refused on the team
  -- sheet, in the board's set-up and as a substitute; only the club ticks a
  -- return step or sets the number of days; no notification names a child.
  declare
    r4650 text := 'FAIL (did not finish)'; r4651 text := 'FAIL (did not finish)'; r4652 text := 'FAIL (did not finish)';
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    EV constant uuid := '00000000-0000-0000-0000-00000b0a6501';
    EVL constant uuid := '00000000-0000-0000-0000-00000b0a6502';
    LEO constant uuid := '00000000-0000-0000-0000-0000000e0001';
    ZOE constant uuid := '00000000-0000-0000-0000-0000000e0006';
    ARJUN_PARENT constant uuid := '00000000-0000-0000-0000-0000000000b2';
    v_p uuid[]; v_c uuid; v_c2 uuid; v_n int; v_own int; v_coach int; v_other int; v_out int; v_closed int := 0; v_refused int := 0; v_table int := 0;
    v_free boolean := false; v_row public.concussion_standdowns; v_j jsonb; v_st jsonb; v_late jsonb; v_cleared_early boolean := false; v_order boolean := false; v_q text; v_cnt int;
  begin
    begin
      select array_agg(id order by full_name) into v_p from public.players where team_id = U8 and id not in (LEO, ZOE);
      delete from public.team_coach_pro where team_id = U8;
      delete from public.academy_extras where academy_id = ACAD_A and feature in ('safety_gates', 'concussion_standdown', 'match_board', 'lineup_planner');
      delete from public.player_concussions where academy_id = ACAD_A;
      delete from public.suspensions where academy_id = ACAD_A;
      update public.academies set standdown_days = 21 where id = ACAD_A;
      insert into public.events (id, academy_id, team_id, type, title, opponent, starts_at, ends_at, created_by) values
        (EV, ACAD_A, U8, 'match', 'RLS probe stand-down', 'Probe FC', now() + interval '5 days', now() + interval '5 days 1 hour', COACH),
        (EVL, ACAD_A, U8, 'match', 'RLS probe stand-down late', 'Probe FC', now() + interval '40 days', now() + interval '40 days 1 hour', COACH);

      -- Switch off: a concussion is 0168's — no stand-down, and the free team sheet checks nothing, as before.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_c2 := public.record_concussion(v_p[1], current_date, 'rls probe');
      perform public.set_lineup(EV, jsonb_build_array(jsonb_build_object('player_id', v_p[1], 'role', 'starting')), null);
      begin perform public.team_standdowns(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      v_free := not exists (select 1 from public.concussion_standdowns) and exists (select 1 from public.event_lineup_players lp join public.event_lineups l on l.id = lp.lineup_id where l.event_id = EV and lp.player_id = v_p[1]);
      delete from public.event_lineups where event_id = EV;
      delete from public.player_concussions where id = v_c2;

      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'concussion_standdown'), (ACAD_A, 'match_board'), (ACAD_A, 'lineup_planner');
      perform set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
      perform public.comp_coach_pro(U8, null, 'rls probe', true);

      -- Leo: a head knock today.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_c := public.record_concussion(LEO, current_date, 'rls probe');
      select count(*) into v_coach from public.concussion_standdowns where concussion_id = v_c;
      begin update public.concussion_standdowns set return_on = current_date where concussion_id = v_c; get diagnostics v_n = row_count; if v_n = 0 then v_closed := v_closed + 1; end if; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin delete from public.concussion_standdowns where concussion_id = v_c; get diagnostics v_n = row_count; if v_n = 0 then v_closed := v_closed + 1; end if; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      -- Refused at every table.
      begin perform public.set_lineup(EV, jsonb_build_array(jsonb_build_object('player_id', LEO, 'role', 'starting')), null); exception when invalid_parameter_value then v_table := v_table + 1; end;
      begin perform public.set_lineup(EV, jsonb_build_array(jsonb_build_object('player_id', LEO, 'role', 'bench')), null); exception when invalid_parameter_value then v_table := v_table + 1; end;
      perform public.set_lineup(EV, jsonb_build_array(jsonb_build_object('player_id', LEO, 'role', 'out')), null);
      begin perform public.board_setup(EV, jsonb_build_object('format', 7, 'formation', '2-3-1', 'lineup', jsonb_build_object('on', jsonb_build_array(jsonb_build_object('p', LEO, 'slot', 0)), 'bench', '[]'::jsonb))); exception when invalid_parameter_value then v_table := v_table + 1; end;
      begin perform public.board_setup(EV, jsonb_build_object('format', 7, 'formation', '2-3-1', 'lineup', jsonb_build_object('on', '[]'::jsonb, 'bench', jsonb_build_array(LEO)))); exception when invalid_parameter_value then v_table := v_table + 1; end;
      begin perform public.save_lineup_plan(EV, null, jsonb_build_object('format', 7, 'formation', '2-3-1', 'lineup', jsonb_build_object('on', jsonb_build_array(jsonb_build_object('p', LEO, 'slot', 0)), 'bench', '[]'::jsonb))); exception when invalid_parameter_value then v_table := v_table + 1; end;
      v_j := public.lineup_planner(EV);
      v_st := (select x -> 'status' from jsonb_array_elements(v_j -> 'players') x where x ->> 'id' = LEO::text);
      execute 'reset role';
      select * into v_row from public.concussion_standdowns where concussion_id = v_c;
      -- A substitute coming on, at the table.
      begin
        insert into public.event_ticker (academy_id, event_id, kind, minute, created_by, detail, source)
        values (ACAD_A, EV, 'sub', 10, COACH, jsonb_build_object('on', LEO, 'off', v_p[1]), 'board');
      exception when invalid_parameter_value then v_table := v_table + 1; end;

      -- Who reads it: Leo's parent yes; another family, another club and a stranger no.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_own from public.concussion_standdowns where concussion_id = v_c;
      v_late := public.player_standdown(LEO);
      begin perform public.tick_standdown_step(v_c, 'rest', true); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.set_standdown_return(v_c, current_date + 1); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.set_standdown_days(ACAD_A, 7); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.team_standdowns(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',ARJUN_PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_other from public.concussion_standdowns where concussion_id = v_c;
      begin perform public.player_standdown(LEO); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_out from public.concussion_standdowns where concussion_id = v_c;
      begin perform public.player_standdown(LEO); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.team_standdowns(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.tick_standdown_step(v_c, 'rest', true); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      execute 'set local role anon';
      begin perform 1 from public.concussion_standdowns limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin perform public.player_standdown(LEO); exception when insufficient_privilege then v_closed := v_closed + 1; end;
      execute 'reset role';

      -- The club ticks the steps in order, and accepts a clearance — and the return date still holds.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.tick_standdown_step(v_c, 'light', true); exception when invalid_parameter_value then v_order := true; end;
      perform public.tick_standdown_step(v_c, 'rest', true);
      perform public.tick_standdown_step(v_c, 'light', true);
      execute 'reset role';
      update public.player_concussions set status = 'cleared', cleared_at = now(), cleared_by = COACH where id = v_c;
      v_cleared_early := app_private.standdown_refusal(EV, LEO) is not null and app_private.standdown_refusal(EVL, LEO) is null
                         and app_private.selection_refusal(EV, LEO) like '%standing down until%' and app_private.selection_refusal(EVL, LEO) is null;

      -- The day before the return date: the family and the coaches are told. No child is named.
      update public.concussion_standdowns set return_on = (now() at time zone 'Australia/Sydney')::date + 1 where concussion_id = v_c;
      perform set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
      v_cnt := public.queue_standdown_reminders();
      select string_agg(n.title || ' ' || coalesce(n.body, ''), ' | ') into v_q
        from public.notification_queue n where n.payload ->> 'concussion_id' = v_c::text;

      r4650 := case when v_coach = 1 and v_own = 1 and v_other = 0 and v_out = 0 and v_closed = 4 then 'PASS'
                    else 'FAIL (read by the coach '||v_coach||', its family '||v_own||', another family '||v_other||', another club '||v_out||'; closed doors '||v_closed||' of 4)' end;
      r4651 := case when v_free and v_table = 6 and v_row.return_on = current_date + 21 and v_row.days = 21
                         and v_st -> 'head' ->> 'until' = (current_date + 21)::text and v_st ->> 'refusal' like '%standing down until%'
                         and exists (select 1 from public.event_lineup_players lp join public.event_lineups l on l.id = lp.lineup_id where l.event_id = EV and lp.player_id = LEO and lp.role::text = 'out') then 'PASS'
                    else 'FAIL (free '||v_free||'; refused at the tables '||v_table||' of 6; the stand-down '||coalesce(v_row.return_on::text,'null')||'; the planner '||left(coalesce(v_st::text,'null'), 200)||')' end;
      r4652 := case when v_refused = 9 and v_order and v_cleared_early and v_late ->> 'return_on' = (current_date + 21)::text and (v_late ->> 'can_tick')::boolean = false
                         and jsonb_array_length(v_late -> 'steps') = 5 and v_cnt >= 1
                         and v_q is not null and v_q not like '%Leo%' and v_q like '%return date is tomorrow%' then 'PASS'
                    else 'FAIL (refusals '||v_refused||' of 9; order '||v_order||'; cleared early still out, later in '||v_cleared_early||'; the family read '||left(coalesce(v_late::text,'null'), 160)||'; reminders '||coalesce(v_cnt::text,'null')||'; the queue '||left(coalesce(v_q,'null'), 160)||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r4652 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (4650,'a concussion stand-down is read by the club''s coaches and the child''s own family, not another family, another club or a stranger, and written by no browser (0465)', r4650);
    insert into rls_results values (4651,'the stand-down needs the club''s switch AND the team''s Coach Pro: without them a concussion is as before; with them it runs the club''s days from the head knock and the player is refused on the team sheet, in the board''s set-up, as a substitute and in the planner — and may still be listed as out (0465)', r4651);
    insert into rls_results values (4652,'until the return date AND the club''s clearance: cleared early is still out, a game after the date is not; only the club ticks a step (in order), moves a date or sets the days; the family reads its own child''s steps; the reminder names no child (0465)', r4652);
  end;

  -- hiro item 15 (0382): the squad-wide view. Everything here is rolled back.
  declare
    r3820 text; r3821 text; r3822 text;
    LEO constant uuid := '00000000-0000-0000-0000-0000000e0001';
    U8T constant uuid := '00000000-0000-0000-0000-0000000d0008';
    q_j jsonb; q_c jsonb; q_row jsonb; q_crow jsonb; q_ok boolean; q_n integer; q_leo text;
  begin
    begin
      select count(*) into q_n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
       where ns.nspname = 'public' and p.proname = 'squad_view' and has_function_privilege('anon', p.oid, 'execute');
      -- 3820: off, nothing — the owner included. On: a parent and another club still get nothing.
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'squad_view';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      q_ok := public.squad_view(ACAD_A) is null;
      execute 'reset role';
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'squad_view') on conflict do nothing;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      q_ok := q_ok and public.squad_view(ACAD_A) is null;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      q_ok := q_ok and public.squad_view(ACAD_A) is null;
      execute 'reset role';
      r3820 := case when q_ok and q_n = 0 then 'PASS' else 'FAIL (nothing for the wrong people '||coalesce(q_ok::text,'null')||'; open to a stranger '||q_n||')' end;

      -- Leo is suspended for two games and stood down after a head knock.
      select full_name into q_leo from public.players where id = LEO;
      insert into public.suspensions (competition_id, player_id, academy_id, reason, games, served, status)
      values (v_comp, LEO, ACAD_A, 'RLS probe red card', 2, 0, 'active');
      insert into public.player_concussions (academy_id, player_id, occurred_on, status, recorded_by)
      values (ACAD_A, LEO, current_date, 'active', COACH);

      -- 3821: the owner's row for the U8s: the roster is the squad's own count, the suspension and the stand-down with the name.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      q_j := public.squad_view(ACAD_A);
      execute 'reset role';
      select t into q_row from jsonb_array_elements(q_j->'teams') t where t->>'id' = U8T::text;
      r3821 := case when (q_j->>'names')::boolean
                         and jsonb_array_length(q_j->'teams') = (select count(*) from public.teams where academy_id = ACAD_A and status = 'active')
                         and (q_row->>'roster')::int = (select count(*) from public.players where team_id = U8T)
                         and (q_row->>'suspended')::int = 1 and q_row->'suspended_names'->0->>'name' = q_leo and (q_row->'suspended_names'->0->>'games_left')::int = 2
                         and (q_row->>'stood_down')::int = 1 and q_row->'stood_down_names'->0->>'name' = q_leo
                         and (q_row->'attendance'->>'rate' is null or (q_row->'attendance'->>'rate')::int between 0 and 100) then 'PASS'
                    else 'FAIL ('||left(coalesce(q_row::text,'null'), 300)||')' end;

      -- 3822: a coordinator who is not staff opens the view and gets the COUNTS — no suspended or stood-down child's name.
      insert into public.club_roles (academy_id, profile_id, role, scope_kind, age_group, granted_by)
      values (ACAD_A, PARENT, 'coordinator', 'age_group', 'U8', COACH);
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      q_c := public.squad_view(ACAD_A);
      execute 'reset role';
      select t into q_crow from jsonb_array_elements(q_c->'teams') t where t->>'id' = U8T::text;
      r3822 := case when q_c is not null and not (q_c->>'names')::boolean
                         and (q_crow->>'suspended')::int = 1 and (q_crow->>'stood_down')::int = 1
                         and jsonb_typeof(q_crow->'suspended_names') = 'null' and jsonb_typeof(q_crow->'stood_down_names') = 'null'
                         and q_c::text not like '%RLS probe red card%' then 'PASS'
                    else 'FAIL ('||left(coalesce(q_crow::text,'null'), 300)||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r3822 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    r3820 := coalesce(r3820, 'FAIL (not reached)'); r3821 := coalesce(r3821, 'FAIL (not reached)'); r3822 := coalesce(r3822, 'FAIL (not reached)');
    insert into rls_results values (3820,'the squad-wide view answers nothing without its switch, and never to a parent, another club or a stranger (0382)', r3820);
    insert into rls_results values (3821,'the owner''s view has a row for every active squad: the roster''s own count, attendance as a rate or nothing, and who is suspended or stood down by name (0382)', r3821);
    insert into rls_results values (3822,'a coordinator who is not staff sees how many are suspended or stood down and no child''s name or reason (0382)', r3822);
  end;

  -- hiro item 16 (0385): season analysis. Everything here is rolled back.
  declare
    r3850 text; r3851 text; r3852 text;
    U8T constant uuid := '00000000-0000-0000-0000-0000000d0008';
    a_j jsonb; a_ok boolean; a_n integer; a_closed integer := 0; a_refused integer := 0;
    a_comp uuid; a_a uuid; a_b uuid; a_c uuid; a_d uuid; a_o1 jsonb; a_o2a jsonb; a_o2b jsonb; a_o1c jsonb; a_end_a jsonb; a_end_b jsonb; a_left integer;
  begin
    begin
      -- 3850: nothing without the switch; never for a parent, another club or a stranger; the rewrite log is closed.
      select count(*) into a_n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
       where ns.nspname = 'public' and p.proname in ('season_analysis', 'season_ai_take') and has_function_privilege('anon', p.oid, 'execute');
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'season_analysis';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      a_ok := public.season_analysis(ACAD_A) is null;
      begin perform public.season_ai_take(ACAD_A); exception when insufficient_privilege then a_refused := a_refused + 1; end;
      begin perform 1 from public.season_ai_rewrites limit 1; exception when insufficient_privilege then a_closed := a_closed + 1; end;
      execute 'reset role';
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'season_analysis') on conflict do nothing;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      a_ok := a_ok and public.season_analysis(ACAD_A) is null;
      begin perform public.season_ai_take(ACAD_A); exception when insufficient_privilege then a_refused := a_refused + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      a_ok := a_ok and public.season_analysis(ACAD_A) is null;
      begin perform public.season_ai_take(ACAD_A); exception when insufficient_privilege then a_refused := a_refused + 1; end;
      execute 'reset role';
      r3850 := case when a_ok and a_refused = 3 and a_closed = 1 and a_n = 0 then 'PASS'
                    else 'FAIL (nothing for the wrong people '||coalesce(a_ok::text,'null')||', refusals '||a_refused||' of 3, log closed '||a_closed||', open to a stranger '||a_n||')' end;

      -- 3851: the owner's numbers: a row a squad, the roster's own count, and no person's name anywhere in the answer.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      a_j := public.season_analysis(ACAD_A);
      a_left := public.season_ai_take(ACAD_A);
      execute 'reset role';
      r3851 := case when jsonb_array_length(a_j->'teams') = (select count(*) from public.teams where academy_id = ACAD_A and status = 'active')
                         and (select (t->>'roster')::int from jsonb_array_elements(a_j->'teams') t where t->>'id' = U8T::text) = (select count(*) from public.players where team_id = U8T)
                         and not exists (select 1 from public.players pl where pl.academy_id = ACAD_A and length(pl.full_name) > 5 and a_j::text like '%'||pl.full_name||'%')
                         and not exists (select 1 from public.academy_members am join public.profiles pr on pr.id = am.profile_id
                                          where am.academy_id = ACAD_A and length(pr.full_name) > 5 and a_j::text like '%'||pr.full_name||'%')
                         and a_left = 4 and (select count(*) from public.season_ai_rewrites where academy_id = ACAD_A) = 1 then 'PASS'
                    else 'FAIL ('||left(coalesce(a_j::text,'null'), 240)||'; rewrites left '||coalesce(a_left::text,'null')||')' end;

      -- 3852: the outlook is arithmetic. Four teams, a win is 3. C has won all three of its games (9); A, B and D
      -- have 0 with two games each still to play.
      insert into public.competitions (organiser_id, name, type, season, status, mode, visibility, created_by)
      values (ACAD_A, 'RLS outlook cup', 'season', '2099', 'active', 'managed', 'participants', COACH) returning id into a_comp;
      insert into public.competition_entries (competition_id, academy_id, team_id, display_name, division) values (a_comp, ACAD_A, U8T, 'RLS A', 'RLS') returning id into a_a;
      insert into public.competition_entries (competition_id, display_name, division) values (a_comp, 'RLS B', 'RLS') returning id into a_b;
      insert into public.competition_entries (competition_id, display_name, division) values (a_comp, 'RLS C', 'RLS') returning id into a_c;
      insert into public.competition_entries (competition_id, display_name, division) values (a_comp, 'RLS D', 'RLS') returning id into a_d;
      insert into public.fixtures (competition_id, division, round, home_entry_id, away_entry_id, starts_at, status, home_score, away_score, stage) values
        (a_comp, 'RLS', 'R1', a_c, a_a, now() - interval '3 days', 'final', 2, 0, 'group'),
        (a_comp, 'RLS', 'R2', a_c, a_b, now() - interval '2 days', 'final', 1, 0, 'group'),
        (a_comp, 'RLS', 'R3', a_c, a_d, now() - interval '1 day', 'final', 3, 1, 'group');
      insert into public.fixtures (competition_id, division, round, home_entry_id, away_entry_id, starts_at, status, stage) values
        (a_comp, 'RLS', 'R4', a_a, a_b, now() + interval '1 day', 'scheduled', 'group'),
        (a_comp, 'RLS', 'R5', a_a, a_d, now() + interval '2 days', 'scheduled', 'group'),
        (a_comp, 'RLS', 'R6', a_b, a_d, now() + interval '3 days', 'scheduled', 'group');
      a_o1c := app_private.finals_outlook(a_comp, 'RLS', a_c, 1);   -- one place: nobody can reach 9
      a_o1  := app_private.finals_outlook(a_comp, 'RLS', a_a, 1);   -- one place: A's best is 6, C already has 9
      a_o2a := app_private.finals_outlook(a_comp, 'RLS', a_a, 2);   -- two places: A is 3rd on goal difference, level on points with 2nd
      a_o2b := app_private.finals_outlook(a_comp, 'RLS', a_b, 2);   -- two places: B is 2nd on goal difference, catchable
      update public.fixtures set status = 'final', home_score = 1, away_score = 0 where competition_id = a_comp and status = 'scheduled';
      a_end_a := app_private.finals_outlook(a_comp, 'RLS', a_a, 2); -- A won both: 6, 2nd
      a_end_b := app_private.finals_outlook(a_comp, 'RLS', a_b, 2); -- B won one: 3, 3rd
      r3852 := case when a_o1c->>'state' = 'made' and a_o1->>'state' = 'cannot' and (a_o1->>'best_possible')::int = 6
                         and a_o2b->>'state' = 'in_place' and (a_o2b->>'games_left')::int = 2 and a_o2b->>'places_from' = 'assumed'
                         and a_o2a->>'state' = 'can' and (a_o2a->>'needs_wins')::int = 0
                         and a_end_a->>'state' = 'made' and (a_end_a->>'points')::int = 6 and (a_end_a->>'season_over')::boolean
                         and a_end_b->>'state' = 'missed' then 'PASS'
                    else 'FAIL (leader '||coalesce(a_o1c->>'state','null')||', A with one place '||coalesce(a_o1->>'state','null')||', A with two '||coalesce(a_o2a->>'state','null')
                         ||', B with two '||coalesce(a_o2b::text,'null')||', at the end A '||coalesce(a_end_a->>'state','null')||' B '||coalesce(a_end_b->>'state','null')||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r3852 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    r3850 := coalesce(r3850, 'FAIL (not reached)'); r3851 := coalesce(r3851, 'FAIL (not reached)'); r3852 := coalesce(r3852, 'FAIL (not reached)');
    insert into rls_results values (3850,'the season analysis answers nothing without its switch and never to a parent, another club or a stranger; the AI-rewrite count is closed to browsers and taken only by the committee (0385)', r3850);
    insert into rls_results values (3851,'the committee''s season analysis has a row for every active squad from real counts and holds no child''s or adult''s name; an AI rewrite is counted by the database (0385)', r3851);
    insert into rls_results values (3852,'the finals outlook is arithmetic: made when it cannot be caught, cannot when enough teams are already out of reach, in a place or still able otherwise, and final once every game is played (0385)', r3852);
  end;

  -- hiro item 36 (0486–0487): the club website. Everything here is rolled back.
  declare
    r4860 text; r4861 text; r4862 text; r4863 text;
    s_n integer; s_n2 integer; s_closed integer := 0; s_refused integer := 0; s_ok boolean; s_ok2 boolean; s_j jsonb; s_all text;
    s_post uuid; s_post2 uuid; s_dom uuid; s_img text;
  begin
    begin
      -- 4860: three closed tables; a stranger may call the five public reads and nothing else of it; the DNS verdict is the server's alone.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform 1 from public.club_site_settings limit 1; exception when insufficient_privilege then s_closed := s_closed + 1; end;
      begin perform 1 from public.club_news limit 1; exception when insufficient_privilege then s_closed := s_closed + 1; end;
      begin perform 1 from public.club_domains limit 1; exception when insufficient_privilege then s_closed := s_closed + 1; end;
      execute 'reset role';
      execute 'set local role anon';
      begin perform 1 from public.club_news limit 1; exception when insufficient_privilege then s_closed := s_closed + 1; end;
      begin perform 1 from public.club_domains limit 1; exception when insufficient_privilege then s_closed := s_closed + 1; end;
      execute 'reset role';
      select count(*) into s_n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
       where ns.nspname = 'public'
         and ((p.proname in ('club_site_admin', 'save_club_site', 'save_club_news', 'publish_club_news', 'club_news_feed', 'add_club_domain', 'remove_club_domain', 'record_club_domain_check')
               and has_function_privilege('anon', p.oid, 'execute'))
           or (p.proname = 'record_club_domain_check' and has_function_privilege('authenticated', p.oid, 'execute')));
      select count(*) into s_n2 from app_private.anon_callable
       where proname in ('public_club_site', 'public_club_fixtures', 'public_club_ladders', 'public_club_news', 'public_club_by_domain');
      r4860 := case when s_closed = 5 and s_n = 0 and s_n2 = 5 then 'PASS'
                    else 'FAIL (closed doors '||s_closed||' of 5; open to the wrong caller '||s_n||'; listed for strangers '||s_n2||' of 5)' end;

      -- 4861: the switch off. A stranger is told nothing new — even of a club with a verified domain and a published
      -- post — the front door answers as it did, and the club's own people cannot write.
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'club_site';
      insert into public.club_news (academy_id, title, body, published_at) values (ACAD_A, 'RLS probe post', 'A post from before the switch.', now());
      insert into public.club_domains (academy_id, domain, verified_at) values (ACAD_A, 'rls-probe.example.org', now());
      execute 'set local role anon';
      s_ok := public.public_club_site('demo-academy') is null and public.public_club_fixtures('demo-academy') is null
              and public.public_club_ladders('demo-academy') is null and public.public_club_news('demo-academy') is null
              and public.public_club_by_domain('rls-probe.example.org') is null and public.public_club_live_today('demo-academy') is null
              and public.public_academy('demo-academy') is not null;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      s_ok := s_ok and public.club_site_admin(ACAD_A) is null and public.club_news_feed(ACAD_A) is null;
      begin perform public.save_club_site(ACAD_A, 'A line', 'About us', false); exception when insufficient_privilege then s_refused := s_refused + 1; end;
      begin perform public.save_club_news(ACAD_A, null, '{"title":"Off","body":"Written with the switch off."}'::jsonb); exception when insufficient_privilege then s_refused := s_refused + 1; end;
      begin perform public.add_club_domain(ACAD_A, 'www.rls-probe.example.org'); exception when insufficient_privilege then s_refused := s_refused + 1; end;
      execute 'reset role';
      r4861 := case when s_ok and s_refused = 3 then 'PASS' else 'FAIL (nothing answered '||coalesce(s_ok::text,'null')||', writes refused '||s_refused||' of 3)' end;

      -- 4862: on. Only the people who run the club write; contact details are refused; a picture nobody vouched
      -- for cannot be published — by the function or by the table; a post comes down in one call.
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'club_site') on conflict do nothing;
      s_refused := 0;
      s_img := 'https://example.supabase.co/storage/v1/object/public/club-news/' || ACAD_A::text || '/news-1.jpg';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.save_club_site(ACAD_A, 'A parent''s line', null, true); exception when insufficient_privilege then s_refused := s_refused + 1; end;
      begin perform public.save_club_news(ACAD_A, null, '{"title":"A parent''s post","body":"Not theirs to write."}'::jsonb); exception when insufficient_privilege then s_refused := s_refused + 1; end;
      begin perform public.publish_club_news((select id from public.club_news where title = 'RLS probe post'), false); exception when insufficient_privilege then s_refused := s_refused + 1; end;
      s_ok := public.club_site_admin(ACAD_A) is null;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.save_club_news(ACAD_A, null, '{"title":"Another club''s post","body":"Not theirs either."}'::jsonb); exception when insufficient_privilege then s_refused := s_refused + 1; end;
      begin perform public.add_club_domain(ACAD_A, 'www.another-clubs.example.org'); exception when insufficient_privilege then s_refused := s_refused + 1; end;
      s_ok := s_ok and public.club_site_admin(ACAD_A) is null and public.club_news_feed(ACAD_A) is null;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.save_club_site(ACAD_A, null, 'Ring the secretary on 0412 345 678.', false); exception when others then s_refused := s_refused + 1; end;
      begin perform public.save_club_site(ACAD_A, null, 'Write to secretary@example.org to join.', false); exception when others then s_refused := s_refused + 1; end;
      begin perform public.save_club_news(ACAD_A, null, '{"title":"Presentation night","body":"RSVP to coach@example.org"}'::jsonb); exception when others then s_refused := s_refused + 1; end;
      perform public.save_club_site(ACAD_A, 'Junior football for everyone', 'We play at the oval on Saturdays.', false);
      s_post := public.save_club_news(ACAD_A, null, jsonb_build_object('title', 'RLS grand final', 'body', 'Both under 12 teams are through.', 'image_url', s_img, 'image_width', 1200, 'image_height', 800));
      begin perform public.publish_club_news(s_post, true); exception when others then s_refused := s_refused + 1; end;
      execute 'reset role';
      -- The table itself refuses it too.
      begin update public.club_news set published_at = now() where id = s_post; exception when check_violation then s_refused := s_refused + 1; end;
      execute 'set local role authenticated';
      perform public.save_club_news(ACAD_A, s_post, jsonb_build_object('title', 'RLS grand final', 'body', 'Both under 12 teams are through.', 'image_url', s_img, 'image_width', 1200, 'image_height', 800, 'photo_ok', true));
      perform public.publish_club_news(s_post, true);
      execute 'reset role';
      execute 'set local role anon';
      s_ok2 := exists (select 1 from jsonb_array_elements(public.public_club_news('demo-academy')) nw where nw->>'id' = s_post::text)
               and public.public_club_news('demo-academy', s_post)->>'title' = 'RLS grand final'
               and public.public_club_site('demo-academy')->>'about' = 'We play at the oval on Saturdays.';
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.publish_club_news(s_post, false);
      execute 'reset role';
      execute 'set local role anon';
      s_ok2 := s_ok2 and public.public_club_news('demo-academy', s_post) is null
               and not exists (select 1 from jsonb_array_elements(public.public_club_news('demo-academy')) nw where nw->>'id' = s_post::text);
      execute 'reset role';
      r4862 := case when s_ok and s_ok2 and s_refused = 10
                         and (select photo_ok_by from public.club_news where id = s_post) = COACH then 'PASS'
                    else 'FAIL (others read nothing '||coalesce(s_ok::text,'null')||'; published then taken down '||coalesce(s_ok2::text,'null')||'; refusals '||s_refused||' of 10)' end;

      -- 4863: what a stranger reads holds no person; training times only if the club chose; a domain is routed
      -- only once the server has seen its record, and belongs to one club.
      execute 'set local role anon';
      s_all := public.public_club_site('demo-academy')::text || public.public_club_fixtures('demo-academy')::text || public.public_club_ladders('demo-academy')::text;
      s_j := public.public_club_site('demo-academy');
      execute 'reset role';
      s_ok := jsonb_array_length(s_j->'teams') = (select count(*) from public.teams where academy_id = ACAD_A and status = 'active')
              and not exists (select 1 from jsonb_array_elements(s_j->'teams') t where jsonb_typeof(t->'training') <> 'null')
              and not exists (select 1 from public.players pl where pl.academy_id = ACAD_A and length(pl.full_name) > 5 and s_all like '%'||pl.full_name||'%')
              and not exists (select 1 from public.academy_members am join public.profiles pr on pr.id = am.profile_id
                               where am.academy_id = ACAD_A and length(pr.full_name) > 5 and s_all like '%'||pr.full_name||'%')
              and s_all !~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}'
              and not exists (select 1 from public.profiles pr where pr.phone is not null and length(pr.phone::text) > 8 and s_all like '%'||pr.phone::text||'%');
      delete from public.club_domains where domain = 'rls-probe.example.org';
      s_refused := 0;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      s_dom := public.add_club_domain(ACAD_A, 'https://WWW.RLS-Probe.example.org/anything');
      begin perform public.add_club_domain(ACAD_A, 'not a domain'); exception when others then s_refused := s_refused + 1; end;
      begin perform public.add_club_domain(ACAD_A, 'squadroom-dev.netlify.app'); exception when others then s_refused := s_refused + 1; end;
      begin perform public.record_club_domain_check(s_dom, true, 'a browser says so'); exception when insufficient_privilege then s_refused := s_refused + 1; end;
      execute 'reset role';
      execute 'set local role anon';
      s_ok2 := public.public_club_by_domain('www.rls-probe.example.org') is null;
      execute 'reset role';
      perform public.record_club_domain_check(s_dom, true, 'Found: CNAME');
      execute 'set local role anon';
      s_ok2 := s_ok2 and public.public_club_by_domain('WWW.rls-probe.example.org:443') = 'demo-academy'
               and public.public_club_site('demo-academy')->>'domain' = 'www.rls-probe.example.org';
      execute 'reset role';
      r4863 := case when s_ok and s_ok2 and s_refused = 3 and (select domain from public.club_domains where id = s_dom) = 'www.rls-probe.example.org' then 'PASS'
                    else 'FAIL (no person and no training by default '||coalesce(s_ok::text,'null')||'; the domain routed only once verified '||coalesce(s_ok2::text,'null')||'; refusals '||s_refused||' of 3)' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r4863 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    r4860 := coalesce(r4860, 'FAIL (not reached)'); r4861 := coalesce(r4861, 'FAIL (not reached)'); r4862 := coalesce(r4862, 'FAIL (not reached)'); r4863 := coalesce(r4863, 'FAIL (not reached)');
    insert into rls_results values (4860,'the club website''s tables are closed to every browser; a stranger may call its five public reads and nothing else; whether a domain is verified is the server''s word alone (0486–0487)', r4860);
    insert into rls_results values (4861,'without the club_site switch a stranger is told nothing new — not the site, the news, nor a verified domain — the front door answers as before, and the club cannot write (0486–0487)', r4861);
    insert into rls_results values (4862,'only the people who run the club write its website; an email or a phone number is refused; a picture nobody vouched for cannot be published, by function or by table; a post comes down in one call (0486)', r4862);
    insert into rls_results values (4863,'a club''s public site holds no child''s or adult''s name and no contact; training times appear only if the club chose; a domain is routed only once the server saw its record (0486–0487)', r4863);
  end;

  -- 0468: the coaching playbook (hiro item 30). The library is in a table no
  -- browser reads; it is the squad's coach's behind the club's switch AND the
  -- team's Coach Pro; a family reads only what the coach shared for one game,
  -- as the copy made then, and nothing else of the playbook; another club
  -- reads nothing; only the club's owners and admins add to the shared library.
  declare
    r4680 text := 'FAIL (did not finish)'; r4681 text := 'FAIL (did not finish)'; r4682 text := 'FAIL (did not finish)';
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    MARCUS constant uuid := '00000000-0000-0000-0000-0000000000a2';
    EV constant uuid := '00000000-0000-0000-0000-00000b0a6801';
    TR1 constant uuid := '00000000-0000-0000-0000-00000b0a6802';
    TR2 constant uuid := '00000000-0000-0000-0000-00000b0a6803';
    v_closed int := 0; v_refused int := 0; v_j jsonb; v_f uuid; v_s uuid; v_d uuid; v_ses uuid; v_secret uuid;
    v_before jsonb; v_shared jsonb; v_after jsonb; v_train jsonb; v_prev jsonb; v_club boolean := false; v_q text; v_wrong boolean := false;
  begin
    begin
      delete from public.team_coach_pro where team_id = U8;
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'playbook';
      insert into public.events (id, academy_id, team_id, type, title, opponent, starts_at, ends_at, created_by) values
        (EV, ACAD_A, U8, 'match', 'RLS probe playbook', 'Probe FC', now() + interval '5 days', now() + interval '5 days 1 hour', COACH),
        (TR1, ACAD_A, U8, 'training', 'RLS probe training 1', null, now() + interval '2 days', now() + interval '2 days 1 hour', COACH),
        (TR2, ACAD_A, U8, 'training', 'RLS probe training 2', null, now() + interval '9 days', now() + interval '9 days 1 hour', COACH);

      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.playbook(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'playbook');
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.save_playbook_item(U8, null, 'formation', 'x', '{"format": 7, "formation": "2-3-1"}'::jsonb); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
      perform public.comp_coach_pro(U8, null, 'rls probe', true);

      -- The squad's coach builds a library.
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_f := (public.save_playbook_item(U8, null, 'formation', 'Probe shape', '{"format": 7, "formation": "2-3-1", "notes": "RLS-SHARED-NOTE"}'::jsonb) ->> 'id')::uuid;
      v_s := (public.copy_playbook_item(U8, 'setpiece-corner') ->> 'id')::uuid;
      v_secret := (public.save_playbook_item(U8, null, 'set_piece', 'Probe secret', '{"markers": [], "strokes": [], "notes": "RLS-SECRET-PLAY"}'::jsonb) ->> 'id')::uuid;
      v_d := (public.copy_playbook_item(U8, 'drill-gates') ->> 'id')::uuid;
      v_ses := (public.save_playbook_item(U8, null, 'session', 'Probe session', jsonb_build_object('drills', jsonb_build_array(jsonb_build_object('drill', v_d, 'minutes', 12)))) ->> 'id')::uuid;
      begin perform public.save_playbook_item(U8, null, 'formation', 'Bad', '{"format": 7, "formation": "4-4-2"}'::jsonb); exception when invalid_parameter_value then v_wrong := true; end;
      -- A coach who is not an owner or admin adds nothing to the club's shared library.
      begin perform public.save_playbook_item(U8, null, 'formation', 'Club', '{"format": 7, "formation": "2-3-1"}'::jsonb, true); exception when insufficient_privilege then v_club := true; end;
      -- The coach's own browser reads and writes neither table.
      begin perform 1 from public.playbook_items limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin perform 1 from public.event_playbook limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin update public.playbook_items set name = 'x' where id = v_f; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      -- Attached to the game, not shared yet.
      perform public.attach_playbook(EV, array[v_f, v_s], false);
      perform public.attach_playbook(TR1, array[v_ses], false);
      v_prev := public.event_playbook(TR2) -> 'previous';
      execute 'reset role';

      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform 1 from public.playbook_items limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin perform 1 from public.event_playbook limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin perform public.playbook(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.save_playbook_item(U8, v_f, 'formation', 'x', '{"format": 7, "formation": "2-3-1"}'::jsonb); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.delete_playbook_item(U8, v_f); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.copy_playbook_item(U8, 'drill-gates'); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.attach_playbook(EV, array[v_f], true); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      v_before := public.event_playbook(EV);
      v_train := public.event_playbook(TR1);
      execute 'reset role';

      -- Shared before the game; then the library item is edited and another deleted.
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.attach_playbook(EV, array[v_f, v_s], true);
      perform public.save_playbook_item(U8, v_f, 'formation', 'Probe shape', '{"format": 7, "formation": "3-2-1", "notes": "RLS-EDITED-LATER"}'::jsonb);
      perform public.delete_playbook_item(U8, v_s);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_shared := public.event_playbook(EV);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.event_playbook(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.playbook(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.attach_playbook(EV, array[v_f], true); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      execute 'set local role anon';
      begin perform 1 from public.playbook_items limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin perform public.event_playbook(EV); exception when insufficient_privilege then v_closed := v_closed + 1; end;
      execute 'reset role';
      select string_agg(n.title || ' ' || coalesce(n.body, ''), ' | ') into v_q
        from public.notification_queue n where n.payload ->> 'event_id' = EV::text and n.kind = 'game_plan';

      r4680 := case when v_closed = 7 then 'PASS' else 'FAIL (closed doors '||v_closed||' of 7)' end;
      r4681 := case when v_refused = 10 and v_club and v_wrong then 'PASS'
                    else 'FAIL (refusals '||v_refused||' of 10; the shared library kept for owners '||v_club||'; a shape that does not fit refused '||v_wrong||')' end;
      r4682 := case when v_before -> 'items' = '[]'::jsonb and v_train -> 'items' = '[]'::jsonb
                         and jsonb_array_length(v_shared -> 'items') = 2 and not (v_shared ? 'coach')
                         and v_shared::text like '%RLS-SHARED-NOTE%' and v_shared::text not like '%RLS-EDITED-LATER%' and v_shared::text not like '%RLS-SECRET-PLAY%'
                         and v_shared -> 'items' -> 1 ->> 'kind' = 'set_piece'
                         and v_prev ->> 'event_id' = TR1::text and v_prev -> 'items' -> 0 = to_jsonb(v_ses)
                         and v_q is not null and v_q not like '%Leo%' and v_q not like '%Zoe%' then 'PASS'
                    else 'FAIL (a family before sharing '||left(coalesce(v_before::text,'null'), 60)||'; a training''s plan '||left(coalesce(v_train::text,'null'), 60)||'; shared '||left(coalesce(v_shared::text,'null'), 160)||'; last week''s '||left(coalesce(v_prev::text,'null'), 100)||'; the queue '||left(coalesce(v_q,'null'), 100)||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r4682 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (4680,'the playbook and what is attached to an event are in tables no browser reads or writes: not the coach''s, a parent''s or a stranger''s (0468)', r4680);
    insert into rls_results values (4681,'the playbook needs the club''s switch AND the team''s Coach Pro and is the squad''s coach''s; a parent and another club read, save, copy, delete and attach nothing; only the club''s owners and admins add to the shared library; a shape that does not fit is refused (0468)', r4681);
    insert into rls_results values (4682,'a family reads only what the coach shared for one game, as the copy made then — not an unshared plan, a training''s plan, a later edit or anything else in the playbook; last week''s session is there to reuse; the notification names no child (0468)', r4682);
  end;

  -- 0471: Individual Development Plans (hiro item 31). Plans live in a table
  -- no browser reads; staff write behind the club's switch AND the team's
  -- Coach Pro; a family reads its own child's plan once shared — never a
  -- draft, never another child's — through app_private.family_may_read; an
  -- agreed version is locked by trigger and a change is the next version.
  declare
    r4710 text := 'FAIL (did not finish)'; r4711 text := 'FAIL (did not finish)'; r4712 text := 'FAIL (did not finish)';
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    LEO constant uuid := '00000000-0000-0000-0000-0000000e0001';
    ARJUN_PARENT constant uuid := '00000000-0000-0000-0000-0000000000b2';
    v_closed int := 0; v_refused int := 0; v_locked int := 0; v_j jsonb; v_p1 uuid; v_p2 uuid; v_draft jsonb; v_shared jsonb; v_asked jsonb; v_redraft jsonb;
    v_agreed jsonb; v_v2 jsonb; v_fam2 jsonb; v_final jsonb; v_rev jsonb; v_q text; v_helper_off boolean; v_helper_on boolean; v_note_seen int;
  begin
    begin
      delete from public.team_coach_pro where team_id = U8;
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'idp';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.development_plans(LEO); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.save_development_plan(LEO, '{"goals": [{"goal": "x"}]}'::jsonb); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'idp');
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      v_helper_off := app_private.family_may_read(LEO, 'idp');
      perform set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
      perform public.comp_coach_pro(U8, null, 'rls probe', true);
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      v_helper_on := app_private.family_may_read(LEO, 'idp') and not app_private.family_may_read('00000000-0000-0000-0000-0000000e0002', 'idp');

      -- A draft: the coach's alone.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_j := public.save_development_plan(LEO, '{"goals": [{"goal": "RLS-GOAL first touch", "measure": "8 of 10", "target_on": "2027-03-01"}], "review_on": "2027-02-01", "coach_comment": "RLS-DRAFT-ONLY"}'::jsonb);
      v_p1 := (v_j ->> 'id')::uuid;
      perform public.write_player_report(LEO, 'note', 'RLS-STAFF-NOTE about the plan', null, '{}'::jsonb, false);
      begin perform 1 from public.development_plans limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin update public.development_plans set status = 'agreed' where id = v_p1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform 1 from public.development_plans limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      v_draft := public.development_plans(LEO);
      begin perform public.answer_development_plan(v_p1, true, null); exception when invalid_parameter_value then v_refused := v_refused + 1; end;
      begin perform public.save_development_plan(LEO, '{"goals": [{"goal": "x"}]}'::jsonb); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.share_development_plan(v_p1); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.discard_development_plan(v_p1); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';

      -- Shared: the family reads it, asks for a change; the coach changes it (a draft again), shares, the family agrees.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.share_development_plan(v_p1);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_shared := public.development_plans(LEO);
      v_asked := public.answer_development_plan(v_p1, false, 'RLS-FAMILY-ASK a later date');
      select count(*) into v_note_seen from public.player_reports where body like 'RLS-STAFF-NOTE%';
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',ARJUN_PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.development_plans(LEO); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.answer_development_plan(v_p1, true, null); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.development_plans(LEO); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.review_development_plan(v_p1, 'x'); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      execute 'set local role anon';
      begin perform 1 from public.development_plans limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin perform public.development_plans(LEO); exception when insufficient_privilege then v_closed := v_closed + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_redraft := public.save_development_plan(LEO, '{"goals": [{"goal": "RLS-GOAL first touch", "measure": "8 of 10", "target_on": "2027-04-01"}], "review_on": "2027-02-01"}'::jsonb);
      perform public.share_development_plan(v_p1);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_agreed := public.answer_development_plan(v_p1, true, 'RLS-FAMILY-YES');
      begin perform public.answer_development_plan(v_p1, false, 'again'); exception when invalid_parameter_value then v_locked := v_locked + 1; end;
      execute 'reset role';

      -- Locked: not the coach's function, not the table's owner.
      begin update public.development_plans set goals = '[]'::jsonb where id = v_p1; exception when invalid_parameter_value then v_locked := v_locked + 1; end;
      begin update public.development_plans set coach_comment = 'changed' where id = v_p1; exception when invalid_parameter_value then v_locked := v_locked + 1; end;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      begin delete from public.development_plans where id = v_p1; exception when invalid_parameter_value then v_locked := v_locked + 1; end;
      execute 'set local role authenticated';
      begin perform public.discard_development_plan(v_p1); exception when invalid_parameter_value then v_locked := v_locked + 1; end;
      v_rev := public.review_development_plan(v_p1, 'RLS-REVIEW going well', jsonb_build_object(v_agreed -> 'goals' -> 0 ->> 'id', 'under_way'), '2027-03-15');
      -- A change is the next version; the agreed one stays in force until that is agreed.
      v_v2 := public.save_development_plan(LEO, '{"goals": [{"goal": "RLS-GOAL-V2 weaker foot"}]}'::jsonb);
      v_p2 := (v_v2 ->> 'id')::uuid;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_fam2 := public.development_plans(LEO);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.share_development_plan(v_p2);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.answer_development_plan(v_p2, true, null);
      v_final := public.development_plans(LEO);
      execute 'reset role';
      select string_agg(n.title || ' ' || coalesce(n.body, ''), ' | ') into v_q
        from public.notification_queue n where n.payload ->> 'plan_id' in (v_p1::text, v_p2::text);

      r4710 := case when v_closed = 5 and v_locked = 5 then 'PASS' else 'FAIL (closed doors '||v_closed||' of 5; an agreed version refused '||v_locked||' of 5 changes)' end;
      r4711 := case when v_refused = 10 and not v_helper_off and v_helper_on then 'PASS'
                    else 'FAIL (refusals '||v_refused||' of 10; the family helper without Coach Pro '||v_helper_off||', with it for its own child only '||v_helper_on||')' end;
      r4712 := case when v_draft -> 'waiting' = 'null'::jsonb and v_draft -> 'current' = 'null'::jsonb and not (v_draft ? 'draft' and v_draft -> 'draft' <> 'null'::jsonb) and v_draft::text not like '%RLS-DRAFT-ONLY%'
                         and v_shared -> 'waiting' ->> 'id' = v_p1::text and v_note_seen = 0
                         and v_asked ->> 'family_comment' like 'RLS-FAMILY-ASK%' and v_redraft ->> 'status' = 'draft' and (v_redraft ->> 'version')::int = 1
                         and (v_agreed ->> 'locked')::boolean and v_agreed ->> 'status' = 'agreed'
                         and (v_v2 ->> 'version')::int = 2 and v_fam2 -> 'current' ->> 'id' = v_p1::text and v_fam2 -> 'waiting' = 'null'::jsonb and v_fam2::text not like '%RLS-GOAL-V2%'
                         and v_fam2 -> 'current' -> 'progress' ->> (v_agreed -> 'goals' -> 0 ->> 'id') = 'under_way' and v_fam2 -> 'current' ->> 'next_review_on' = '2027-03-15'
                         and v_final -> 'current' ->> 'id' = v_p2::text and jsonb_array_length(v_final -> 'history') = 1 and v_final -> 'history' -> 0 ->> 'id' = v_p1::text
                         and v_q is not null and v_q not like '%Leo%' then 'PASS'
                    else 'FAIL (a family with a draft saved '||left(coalesce(v_draft::text,'null'), 100)||'; shared '||left(coalesce(v_shared -> 'waiting' ->> 'id','null'), 40)||'; staff notes read '||coalesce(v_note_seen::text,'null')||'; agreed '||left(coalesce(v_agreed::text,'null'), 80)||'; with v2 drafted '||left(coalesce(v_fam2::text,'null'), 120)||'; the queue '||left(coalesce(v_q,'null'), 100)||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r4712 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (4710,'a development plan is in a table no browser reads or writes, and an agreed version is locked by trigger: not its goals, its comments or the row itself can be changed, by the coach''s functions or the table''s owner (0471)', r4710);
    insert into rls_results values (4711,'development plans need the club''s switch AND the team''s Coach Pro; a parent drafts, shares and discards nothing; another family and another club read and answer nothing; a family''s read is app_private.family_may_read, for its own child only (0471)', r4711);
    insert into rls_results values (4712,'a family never reads a draft or a staff note; shared, it reads and answers; a change before agreeing is a draft again; agreed, it locks, a change is version 2 and version 1 stays in force until that is agreed, then is kept as history; a review shows progress; no notification names a child (0471)', r4712);
  end;

  -- 0474: fitness testing (hiro item 32). Sessions and results are in tables
  -- no browser reads; the squad's coach enters them behind the club's switch
  -- AND the team's Coach Pro; a family reads its own child's results and
  -- standing only — never another child's, never a name; a percentile is the
  -- club's own data and is not given under five players.
  declare
    r4740 text := 'FAIL (did not finish)'; r4741 text := 'FAIL (did not finish)'; r4742 text := 'FAIL (did not finish)';
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    MARCUS constant uuid := '00000000-0000-0000-0000-0000000000a2';
    LEO constant uuid := '00000000-0000-0000-0000-0000000e0001';
    ARJUN constant uuid := '00000000-0000-0000-0000-0000000e0002';
    ARJUN_PARENT constant uuid := '00000000-0000-0000-0000-0000000000b2';
    v_p uuid[]; v_closed int := 0; v_refused int := 0; v_s uuid; v_s2 uuid; v_j jsonb; v_small jsonb; v_fam jsonb; v_bad boolean := false; v_sprint jsonb; v_beep jsonb;
  begin
    begin
      select array_agg(id order by full_name) into v_p from public.players where team_id = U8 and id not in (LEO, ARJUN);
      delete from public.team_coach_pro where team_id = U8;
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'fitness_testing';
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.fitness_team(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'fitness_testing');
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.save_fitness_session(U8, null, current_date, array['beep'], '[]'::jsonb); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
      perform public.comp_coach_pro(U8, null, 'rls probe', true);

      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      -- Three players only: no percentile is given.
      v_s := (public.save_fitness_session(U8, null, current_date - 30, array['beep', 'sprint_20'], jsonb_build_array(
        jsonb_build_object('player', LEO, 'test', 'beep', 'value', 6.5), jsonb_build_object('player', ARJUN, 'test', 'beep', 'value', 7.5),
        jsonb_build_object('player', v_p[1], 'test', 'beep', 'value', 5.5), jsonb_build_object('player', LEO, 'test', 'sprint_20', 'value', 4.10))) ->> 'session')::uuid;
      v_small := public.player_fitness(LEO);
      -- Six players a month later: Leo's beep is 8.0 (second best of six), his sprint the quickest of five.
      v_s2 := (public.save_fitness_session(U8, null, current_date, array['beep', 'sprint_20'], jsonb_build_array(
        jsonb_build_object('player', LEO, 'test', 'beep', 'value', 8.0), jsonb_build_object('player', ARJUN, 'test', 'beep', 'value', 9.0),
        jsonb_build_object('player', v_p[1], 'test', 'beep', 'value', 6.0), jsonb_build_object('player', v_p[2], 'test', 'beep', 'value', 7.0),
        jsonb_build_object('player', v_p[3], 'test', 'beep', 'value', 5.0), jsonb_build_object('player', v_p[4], 'test', 'beep', 'value', 4.0),
        jsonb_build_object('player', LEO, 'test', 'sprint_20', 'value', 3.90), jsonb_build_object('player', ARJUN, 'test', 'sprint_20', 'value', 4.20),
        jsonb_build_object('player', v_p[1], 'test', 'sprint_20', 'value', 4.50), jsonb_build_object('player', v_p[2], 'test', 'sprint_20', 'value', 4.30),
        jsonb_build_object('player', v_p[3], 'test', 'sprint_20', 'value', 4.80))) ->> 'session')::uuid;
      begin perform public.save_fitness_session(U8, v_s2, current_date, array['beep', 'sprint_20'], jsonb_build_array(jsonb_build_object('player', LEO, 'test', 'beep', 'value', 99))); exception when invalid_parameter_value then v_bad := true; end;
      begin perform 1 from public.fitness_sessions limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin perform 1 from public.fitness_results limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin update public.fitness_results set value = 20 where player_id = LEO; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      execute 'reset role';

      -- Leo's parent: Leo's results and standing. Not the squad's screen, not Arjun's.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_fam := public.player_fitness(LEO);
      begin perform public.player_fitness(ARJUN); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.fitness_team(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.save_fitness_session(U8, v_s2, current_date, array['beep'], '[]'::jsonb); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.delete_fitness_session(v_s2); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform 1 from public.fitness_results limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.player_fitness(LEO); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.fitness_team(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      execute 'set local role anon';
      begin perform 1 from public.fitness_results limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin perform public.player_fitness(LEO); exception when insufficient_privilege then v_closed := v_closed + 1; end;
      execute 'reset role';

      select x into v_beep from jsonb_array_elements(v_fam -> 'tests') x where x ->> 'key' = 'beep';
      select x into v_sprint from jsonb_array_elements(v_fam -> 'tests') x where x ->> 'key' = 'sprint_20';
      r4740 := case when v_closed = 6 then 'PASS' else 'FAIL (closed doors '||v_closed||' of 6)' end;
      r4741 := case when v_refused = 8 and v_bad then 'PASS' else 'FAIL (refusals '||v_refused||' of 8; an impossible result refused '||v_bad||')' end;
      r4742 := case when (select x -> 'squad' ->> 'percentile' is null and (x -> 'squad' ->> 'n')::int = 3 from jsonb_array_elements(v_small -> 'tests') x where x ->> 'key' = 'beep')
                         and jsonb_array_length(v_beep -> 'results') = 2 and (v_beep -> 'squad' ->> 'n')::int = 6 and (v_beep -> 'squad' ->> 'percentile')::int = 80
                         and (v_sprint -> 'squad' ->> 'n')::int = 5 and (v_sprint -> 'squad' ->> 'percentile')::int = 100
                         and (v_beep -> 'age' ->> 'n')::int >= 6
                         and v_fam::text not like '%'||ARJUN::text||'%' and v_fam::text not like '%Arjun%' and not (v_fam ? 'players') then 'PASS'
                    else 'FAIL (with three players '||left(coalesce(v_small::text,'null'), 120)||'; beep '||left(coalesce(v_beep::text,'null'), 200)||'; sprint '||left(coalesce((v_sprint -> 'squad')::text,'null'), 80)||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r4742 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (4740,'fitness sessions and results are in tables no browser reads or writes: not the coach''s, a parent''s or a stranger''s (0474)', r4740);
    insert into rls_results values (4741,'fitness testing needs the club''s switch AND the team''s Coach Pro and is the squad''s coach''s; a parent enters, changes and deletes nothing and reads no other child''s results; another club reads nothing; a result outside a test''s range is refused (0474)', r4741);
    insert into rls_results values (4742,'a family reads its own child''s results over time and standing — no other child, no name; a percentile is the club''s own data with its N, lower is better for a sprint, and none is given under five players (0474)', r4742);
  end;

  -- 0477: training load (hiro item 33). Answers are in a table no browser
  -- reads; an answer is logged by the player, their parent or their coach,
  -- behind the club's switch AND the team's Coach Pro; load is RPE × minutes;
  -- a family reads and logs for its own child only; the flags are worked out
  -- from the last 7 days against the last 28.
  declare
    r4770 text := 'FAIL (did not finish)'; r4771 text := 'FAIL (did not finish)'; r4772 text := 'FAIL (did not finish)';
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    MARCUS constant uuid := '00000000-0000-0000-0000-0000000000a2';
    LEO constant uuid := '00000000-0000-0000-0000-0000000e0001';
    ARJUN constant uuid := '00000000-0000-0000-0000-0000000e0002';
    T1 constant uuid := '00000000-0000-0000-0000-00000b0a7701'; T2 constant uuid := '00000000-0000-0000-0000-00000b0a7702';
    T3 constant uuid := '00000000-0000-0000-0000-00000b0a7703'; T4 constant uuid := '00000000-0000-0000-0000-00000b0a7704';
    TF constant uuid := '00000000-0000-0000-0000-00000b0a7705';
    v_closed int := 0; v_refused int := 0; v_bad int := 0; v_j jsonb; v_prompt jsonb; v_prompt_after jsonb; v_fam jsonb; v_ev jsonb; v_team jsonb; v_leo jsonb; v_arjun jsonb; v_row public.training_loads;
  begin
    begin
      delete from public.team_coach_pro where team_id = U8;
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'training_load';
      insert into public.events (id, academy_id, team_id, type, title, starts_at, ends_at, created_by) values
        (T1, ACAD_A, U8, 'training', 'RLS probe load 1', now() - interval '20 days', now() - interval '20 days' + interval '60 minutes', COACH),
        (T2, ACAD_A, U8, 'training', 'RLS probe load 2', now() - interval '13 days', now() - interval '13 days' + interval '60 minutes', COACH),
        (T3, ACAD_A, U8, 'training', 'RLS probe load 3', now() - interval '2 days', now() - interval '2 days' + interval '90 minutes', COACH),
        (T4, ACAD_A, U8, 'training', 'RLS probe load 4', now() - interval '1 day', now() - interval '1 day' + interval '60 minutes', COACH),
        (TF, ACAD_A, U8, 'training', 'RLS probe load to come', now() + interval '2 days', now() + interval '2 days 1 hour', COACH);
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.log_rpe(T3, LEO, 6); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      v_j := public.my_rpe_prompts();
      execute 'reset role';
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'training_load');
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.log_rpe(T3, LEO, 6); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
      perform public.comp_coach_pro(U8, null, 'rls probe', true);
      -- Older weeks, written as the table's owner (they are past the two weeks a person may log for).
      insert into public.training_loads (event_id, player_id, academy_id, team_id, rpe, minutes, session_at, logged_as) values
        (T1, LEO, ACAD_A, U8, 3, 60, now() - interval '20 days', 'coach'), (T2, LEO, ACAD_A, U8, 3, 60, now() - interval '13 days', 'coach'),
        (T1, ARJUN, ACAD_A, U8, 8, 60, now() - interval '20 days', 'coach'), (T2, ARJUN, ACAD_A, U8, 8, 60, now() - interval '13 days', 'coach');

      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_prompt := public.my_rpe_prompts();
      perform public.log_rpe(T3, LEO, 9);
      perform public.log_rpe(T4, LEO, 8);
      v_prompt_after := public.my_rpe_prompts();
      begin perform public.log_rpe(T3, LEO, 11); exception when invalid_parameter_value then v_bad := v_bad + 1; end;
      begin perform public.log_rpe(TF, LEO, 5); exception when invalid_parameter_value then v_bad := v_bad + 1; end;
      begin perform public.log_rpe(T1, LEO, 5); exception when invalid_parameter_value then v_bad := v_bad + 1; end;
      begin perform public.log_rpe(T3, ARJUN, 5); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.log_squad_rpe(T3, jsonb_build_array(jsonb_build_object('player', ARJUN, 'rpe', 5))); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.player_load(ARJUN); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.team_load(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform 1 from public.training_loads limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin insert into public.training_loads (event_id, player_id, academy_id, team_id, rpe, minutes, session_at, logged_as) values (T4, ARJUN, ACAD_A, U8, 1, 1, now(), 'family'); exception when insufficient_privilege then v_closed := v_closed + 1; end;
      v_fam := public.player_load(LEO);
      v_ev := public.event_rpe(T3);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.log_rpe(T3, LEO, 5); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.player_load(LEO); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.event_rpe(T3); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      execute 'set local role anon';
      begin perform 1 from public.training_loads limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      begin perform public.log_rpe(T3, LEO, 5); exception when insufficient_privilege then v_closed := v_closed + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform 1 from public.training_loads limit 1; exception when insufficient_privilege then v_closed := v_closed + 1; end;
      v_team := public.team_load(U8);
      execute 'reset role';
      select * into v_row from public.training_loads where event_id = T3 and player_id = LEO;
      select x into v_leo from jsonb_array_elements(v_team -> 'players') x where x ->> 'id' = LEO::text;
      select x into v_arjun from jsonb_array_elements(v_team -> 'players') x where x ->> 'id' = ARJUN::text;

      r4770 := case when v_closed = 5 then 'PASS' else 'FAIL (closed doors '||v_closed||' of 5)' end;
      r4771 := case when v_refused = 9 and v_bad = 3 and v_j = '[]'::jsonb and (select count(*) from jsonb_array_elements(v_prompt) x where x ->> 'player_id' = LEO::text and x ->> 'event_id' in (T3::text, T4::text)) = 2
                         and not exists (select 1 from jsonb_array_elements(v_prompt_after) x where x ->> 'player_id' = LEO::text and x ->> 'event_id' in (T3::text, T4::text))
                         and not exists (select 1 from jsonb_array_elements(v_prompt) x where x ->> 'event_id' in (T1::text, TF::text))
                         and v_prompt::text not like '%'||ARJUN::text||'%' then 'PASS'
                    else 'FAIL (refusals '||v_refused||' of 9; bad answers refused '||v_bad||' of 3; prompts '||left(coalesce(v_prompt::text,'null'), 160)||' then '||coalesce(v_prompt_after::text,'null')||')' end;
      r4772 := case when v_row.rpe = 9 and v_row.minutes = 90 and v_row.load = 810 and v_row.logged_as = 'family'
                         and (v_fam ->> 'acute')::int = 810 + 480 and v_fam ->> 'flag' = 'spike' and jsonb_array_length(v_fam -> 'weeks') = 6
                         and jsonb_array_length(v_ev -> 'players') = 2 and v_ev::text not like '%Arjun%'
                         and v_leo ->> 'flag' = 'spike' and v_arjun ->> 'flag' = 'drop'
                         and exists (select 1 from jsonb_array_elements(v_team -> 'players') x where x ->> 'flag' = 'nothing_logged') then 'PASS'
                    else 'FAIL (the answer '||coalesce(v_row.rpe::text,'null')||' × '||coalesce(v_row.minutes::text,'null')||' = '||coalesce(v_row.load::text,'null')||' as '||coalesce(v_row.logged_as,'null')||'; the family read '||left(coalesce(v_fam::text,'null'), 160)||'; the session for a family '||left(coalesce(v_ev::text,'null'), 120)||'; Leo '||coalesce(v_leo ->> 'flag','null')||', Arjun '||coalesce(v_arjun ->> 'flag','null')||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r4772 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (4770,'training-load answers are in a table no browser reads or writes: not the coach''s, a parent''s or a stranger''s (0477)', r4770);
    insert into rls_results values (4771,'effort needs the club''s switch AND the team''s Coach Pro; a parent logs and reads for its own child only, is prompted only for its own child''s unanswered sessions, and not after answering; another club logs and reads nothing; 11, a session to come and one over two weeks old are refused (0477)', r4771);
    insert into rls_results values (4772,'load is RPE × the session''s minutes and says who logged it; a week''s load, the last 7 days against the last 28, and the plain flags: a spike, a big drop, nothing logged; a family''s view of a session holds its own children only (0477)', r4772);
  end;

  -- 0400: season leaderboards (hiro item 21). The club's switch (free). Staff
  -- and the squad's coach read a squad's board; its own families only where
  -- the club chose 'team'; another squad's family, another club and a
  -- stranger never; the youngest age groups have none unless the club says so.
  declare
    r4000 text := 'FAIL (did not finish)'; r4001 text := 'FAIL (did not finish)';
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    U12 constant uuid := '00000000-0000-0000-0000-0000000d0012';
    MARCUS constant uuid := '00000000-0000-0000-0000-0000000000a2';
    LEO constant uuid := '00000000-0000-0000-0000-0000000e0001';
    EV constant uuid := '00000000-0000-0000-0000-00000b0a4001';
    v_refused int := 0; v_young jsonb; v_fam_young jsonb; v_staff jsonb; v_fam_staffonly jsonb; v_fam_team jsonb; v_mine jsonb; v_club jsonb; v_other_squad jsonb; v_set boolean := false;
  begin
    begin
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'leaderboards';
      update public.academies set leaderboards_audience = 'staff', leaderboards_min_age = 10 where id = ACAD_A;
      insert into public.events (id, academy_id, team_id, type, title, opponent, starts_at, ends_at, created_by)
      values (EV, ACAD_A, U8, 'match', 'RLS probe leaderboard', 'Probe FC', now() - interval '3 days', now() - interval '3 days' + interval '1 hour', COACH);
      insert into public.event_player_stats (academy_id, event_id, player_id, goals, assists, minutes) values (ACAD_A, EV, LEO, 3, 1, 40);
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.team_leaderboard(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.club_leaderboards(ACAD_A); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'leaderboards');
      -- U8 with the default age rule: no board, and staff are told why.
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_young := public.team_leaderboard(U8);
      begin perform public.set_leaderboards(ACAD_A, 'team', 5); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      update public.academies set leaderboards_audience = 'team' where id = ACAD_A;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_fam_young := public.team_leaderboard(U8);
      begin perform public.set_leaderboards(ACAD_A, 'team', 5); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.club_leaderboards(ACAD_A); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      -- The owner lets every age have one, staff only.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.set_leaderboards(ACAD_A, 'staff', 5);
      v_set := true;
      v_staff := public.team_leaderboard(U8);
      v_club := public.club_leaderboards(ACAD_A);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_fam_staffonly := public.team_leaderboard(U8);
      execute 'reset role';
      update public.academies set leaderboards_audience = 'team' where id = ACAD_A;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_fam_team := public.team_leaderboard(U8);
      v_mine := public.my_leaderboards(ACAD_A);
      -- A U8 parent and another squad's board.
      begin v_other_squad := public.team_leaderboard(U12); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.team_leaderboard(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.club_leaderboards(ACAD_A); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      execute 'set local role anon';
      begin perform public.team_leaderboard(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.my_leaderboards(ACAD_A); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';

      r4000 := case when v_refused = 10 and v_set and v_other_squad is null then 'PASS'
                    else 'FAIL (refusals '||v_refused||' of 10; another squad''s board for a parent '||coalesce(v_other_squad::text,'refused')||')' end;
      r4001 := case when (v_young ->> 'shown')::boolean = false and (v_young ->> 'young')::boolean and (v_young ->> 'min_age')::int = 10
                         and v_fam_young = '{"shown": false}'::jsonb
                         and (v_staff ->> 'shown')::boolean and v_staff -> 'goals' -> 0 ->> 'player' = LEO::text and (v_staff -> 'goals' -> 0 ->> 'value')::int >= 3
                         and v_fam_staffonly = '{"shown": false}'::jsonb
                         and (v_fam_team ->> 'shown')::boolean and (v_fam_team ->> 'staff')::boolean = false and jsonb_array_length(v_fam_team -> 'goals') >= 1
                         and v_mine @> jsonb_build_array(jsonb_build_object('team_id', U8))
                         and jsonb_array_length(v_club -> 'age_groups') >= 1 and v_club ->> 'why_young' like '%taking part%' then 'PASS'
                    else 'FAIL (U8 by default '||coalesce(v_young::text,'null')||'; a family then '||coalesce(v_fam_young::text,'null')||'; staff '||left(coalesce(v_staff::text,'null'), 120)||'; a family, staff only '||coalesce(v_fam_staffonly::text,'null')||'; a family, team '||left(coalesce(v_fam_team::text,'null'), 100)||'; mine '||coalesce(v_mine::text,'null')||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r4001 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (4000,'leaderboards need the club''s switch; only owners and admins set who sees them; a parent reads no club-wide board and no other squad''s; another club and a stranger read none (0400)', r4000);
    insert into rls_results values (4001,'the youngest age groups have no leaderboard by default and staff are told why; a squad''s families see their own squad''s board only where the club chose it; staff always do (0400)', r4001);
  end;

  -- 0480: the career record (hiro item 34). One read, nothing stored; for the
  -- player's coach and the child's own family (app_private.family_may_read)
  -- behind the club's switch AND the team's Coach Pro; it follows the player
  -- from last season's squad to this one's.
  declare
    r4800 text := 'FAIL (did not finish)'; r4801 text := 'FAIL (did not finish)';
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    OLD constant uuid := '00000000-0000-0000-0000-00000b0a8000';
    E1 constant uuid := '00000000-0000-0000-0000-00000b0a8001'; E2 constant uuid := '00000000-0000-0000-0000-00000b0a8002';
    LEO constant uuid := '00000000-0000-0000-0000-0000000e0001';
    ARJUN_PARENT constant uuid := '00000000-0000-0000-0000-0000000000b2';
    v_refused int := 0; v_c jsonb; v_staff jsonb;
  begin
    begin
      delete from public.team_coach_pro where team_id = U8;
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'career_record';
      delete from public.event_player_stats where player_id = LEO;
      insert into public.teams (id, academy_id, name, age_group, season, status) values (OLD, ACAD_A, 'RLS U7 last year', 'U7', '2025', 'ended');
      insert into public.events (id, academy_id, team_id, type, title, opponent, starts_at, ends_at, created_by) values
        (E1, ACAD_A, OLD, 'match', 'RLS probe career 2025', 'Probe FC', now() - interval '400 days', now() - interval '400 days' + interval '1 hour', COACH),
        (E2, ACAD_A, U8, 'match', 'RLS probe career 2026', 'Probe FC', now() - interval '5 days', now() - interval '5 days' + interval '1 hour', COACH);
      insert into public.event_player_stats (academy_id, event_id, player_id, goals, assists, minutes, potm) values
        (ACAD_A, E1, LEO, 2, 1, 30, true), (ACAD_A, E2, LEO, 1, 0, 40, false);
      insert into public.event_ticker (academy_id, event_id, kind, minute, player_id, created_by) values (ACAD_A, E2, 'yellow', 12, LEO, COACH);
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.player_career(LEO); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'career_record');
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.player_career(LEO); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
      perform public.comp_coach_pro(U8, null, 'rls probe', true);
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_c := public.player_career(LEO);
      begin perform public.player_career('00000000-0000-0000-0000-0000000e0002'); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',ARJUN_PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.player_career(LEO); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.player_career(LEO); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      execute 'set local role anon';
      begin perform public.player_career(LEO); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_staff := public.player_career(LEO);
      execute 'reset role';

      r4800 := case when v_refused = 6 and v_staff -> 'totals' = v_c -> 'totals' then 'PASS' else 'FAIL (refusals '||v_refused||' of 6)' end;
      r4801 := case when jsonb_array_length(v_c -> 'seasons') = 2 and v_c -> 'seasons' -> 0 ->> 'season' = '2026' and (v_c -> 'seasons' -> 0 ->> 'current')::boolean
                         and (v_c -> 'seasons' -> 0 ->> 'yellows')::int = 1 and v_c -> 'seasons' -> 1 ->> 'team' = 'RLS U7 last year' and (v_c -> 'seasons' -> 1 ->> 'potm')::int = 1
                         and (v_c -> 'seasons' -> 1 ->> 'games')::int = 1 and (v_c -> 'totals' ->> 'games')::int = (v_c -> 'seasons' -> 0 ->> 'games')::int + 1 and (v_c -> 'totals' ->> 'goals')::int = 3 and (v_c -> 'totals' ->> 'minutes')::int = 70
                         and (v_c -> 'totals' ->> 'assists')::int = 1 and (v_c -> 'totals' ->> 'seasons')::int = 2 then 'PASS'
                    else 'FAIL ('||left(coalesce(v_c::text,'null'), 300)||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r4801 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (4800,'the career record needs the club''s switch AND the team''s Coach Pro; the child''s own family and the coach read it; another child''s, another family, another club and a stranger read none (0480)', r4800);
    insert into rls_results values (4801,'a career is a row a season and squad — last year''s squad and this year''s — with games, minutes, goals, assists, Player of the Match and cards, and the totals (0480)', r4801);
  end;

  -- 0483: the coach development dashboard (hiro item 35). One read for the
  -- squad's coach behind the club's switch AND the team's Coach Pro; a
  -- parent, another club and a stranger read nothing; a column exists only
  -- for a feature the team has.
  declare
    r4830 text := 'FAIL (did not finish)';
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    MARCUS constant uuid := '00000000-0000-0000-0000-0000000000a2';
    LEO constant uuid := '00000000-0000-0000-0000-0000000e0001';
    v_refused int := 0; v_bare jsonb; v_full jsonb; v_leo jsonb;
  begin
    begin
      delete from public.team_coach_pro where team_id = U8;
      delete from public.academy_extras where academy_id = ACAD_A and feature in ('coach_dashboard', 'idp', 'training_load', 'fitness_testing', 'match_board', 'concussion_standdown', 'safety_gates', 'playbook');
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.coach_dashboard(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'coach_dashboard');
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.coach_dashboard(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
      perform public.comp_coach_pro(U8, null, 'rls probe', true);
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_bare := public.coach_dashboard(U8);
      execute 'reset role';
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'idp'), (ACAD_A, 'training_load'), (ACAD_A, 'concussion_standdown');
      insert into public.development_plans (academy_id, player_id, version, status, goals, agreed_at) values (ACAD_A, LEO, 1, 'agreed', '[{"id": "g1", "goal": "x"}]'::jsonb, now());
      insert into public.player_concussions (academy_id, player_id, occurred_on, note) values (ACAD_A, LEO, current_date, 'rls probe');
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_full := public.coach_dashboard(U8);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.coach_dashboard(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.coach_dashboard(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      execute 'set local role anon';
      begin perform public.coach_dashboard(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      select x into v_leo from jsonb_array_elements(v_full -> 'players') x where x ->> 'id' = LEO::text;
      r4830 := case when v_refused = 5
                         and (v_bare -> 'has' ->> 'idp')::boolean = false and not exists (select 1 from jsonb_array_elements(v_bare -> 'players') x where x ? 'plan' or x ? 'load' or x ? 'standdown')
                         and v_leo -> 'plan' ->> 'status' = 'agreed' and v_leo -> 'load' ->> 'flag' is not null and v_leo -> 'standdown' ->> 'until' = (current_date + 21)::text
                         and (v_full -> 'squad' ->> 'plans_agreed')::int = 1 and (v_full -> 'squad' ->> 'standing_down')::int between 1 and 3 and not exists (select 1 from jsonb_array_elements(v_bare -> 'players') x where x ? 'standdown')
                         and jsonb_array_length(v_full -> 'players') = (select count(*) from public.players where team_id = U8) then 'PASS'
                    else 'FAIL (refusals '||v_refused||' of 5; with nothing else on '||left(coalesce((v_bare -> 'has')::text,'null'), 120)||'; Leo '||left(coalesce(v_leo::text,'null'), 200)||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r4830 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (4830,'the coach dashboard needs the club''s switch AND the team''s Coach Pro and is the squad''s coach''s; a parent, another club and a stranger read nothing; a column exists only for a feature the team has, and reads what that feature keeps (0483)', r4830);
  end;

  -- 0520–0521: Squadroom bills clubs and academies (the master brief of 22 Dec,
  -- AGENT 3 a). Dormant until billing is on; the five tables are the server's;
  -- only the billing admin turns it on, deals and reads revenue; a club more
  -- than thirty days overdue with its notice given is read-only for the people
  -- who run it on the set-up tables and for nobody else; Coach Pro has seven
  -- days' grace on a failed card and a team that ends queues its cancellation.
  declare
    r5200 text := 'FAIL (did not finish)'; r5201 text := 'FAIL (did not finish)'; r5202 text := 'FAIL (did not finish)';
    r5203 text := 'FAIL (did not finish)'; r5204 text := 'FAIL (did not finish)';
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    SENT constant text := 'Club set-up is read-only: the club''s Squadroom bill is over 30 days overdue. Pay it in More → Billing. Families are not affected.';
    v_owner uuid; v_closed int := 0; v_refused int := 0; v_open int := 0; v_n int; v_t text; v_code text; v_msg text; v_ch uuid; v_ok boolean; v_kid uuid; v_ev uuid;
  begin
    begin
      select m.profile_id into v_owner from public.academy_members m where m.academy_id = ACAD_A and m.status = 'active' and 'owner' = any (m.roles)
         and not exists (select 1 from public.platform_admins pa where pa.profile_id = m.profile_id) order by m.profile_id limit 1;

      -- 5200: the tables say nobody, and the server's writers answer no browser session.
      perform set_config('request.jwt.claims', json_build_object('sub',v_owner,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      foreach v_t in array array['org_billing', 'org_billing_invoices', 'org_billing_reminders', 'org_billing_history', 'billing_jobs'] loop
        begin
          execute format('select count(*) from public.%I', v_t) into v_n;
          if v_n = 0 then v_closed := v_closed + 1; end if;
        exception when insufficient_privilege then v_closed := v_closed + 1; end;
      end loop;
      begin perform public.billing_record(ACAD_A, '{"status":"active","subscription":"sub_x"}'::jsonb); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.billing_invoice_record(ACAD_A, '{"stripe_invoice_id":"in_x"}'::jsonb); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.coach_pro_bill(U8, true, v_owner); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.queue_billing_reminders(); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.billing_refresh_markers(); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      r5200 := case when v_closed = 5 and v_refused = 5 then 'PASS' else 'FAIL (tables closed '||v_closed||' of 5, server functions refused '||v_refused||' of 5)' end;

      -- 5201: dormant. Rows that say "31 days unpaid, notice given" limit nothing while billing is off.
      delete from public.platform_settings where key = 'billing_pilot';
      update public.platform_settings set value = 'false'::jsonb where key = 'billing_live';
      insert into public.org_billing (academy_id, status, unpaid_since, trial_ends_at) values (ACAD_A, 'past_due', now() - interval '31 days', now() - interval '60 days')
        on conflict (academy_id) do update set status = 'past_due', unpaid_since = now() - interval '31 days', trial_ends_at = now() - interval '60 days';
      insert into public.org_billing_reminders (academy_id, episode, step, sent_at) values (ACAD_A, ((now() - interval '31 days') at time zone 'utc')::date, 'notice', now() - interval '9 days')
        on conflict do nothing;
      v_ok := not app_private.billing_applies(ACAD_A) and not app_private.billing_read_only(ACAD_A)
              and not exists (select 1 from public.academies a where app_private.billing_applies(a.id))
              and public.queue_billing_reminders() = 0;
      perform set_config('request.jwt.claims', json_build_object('sub',v_owner,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      v_ok := v_ok and public.billing_state(ACAD_A) -> 'standing' ->> 'phase' = 'off' and public.billing_notice(ACAD_A) is null
              and not ('billing' = any (public.extras_on(ACAD_A)));
      insert into public.venues (academy_id, name) values (ACAD_A, 'RLS billing probe ground');
      execute 'reset role';
      r5201 := case when v_ok then 'PASS' else 'FAIL (with billing off something applied, was read-only, queued or showed)' end;

      -- 5202: the pilot puts this club (alone) under billing; it is read-only — for those who run it, on set-up, and nothing else.
      insert into public.platform_settings (key, value) values ('billing_pilot', jsonb_build_object(ACAD_A::text, now() - interval '90 days'))
        on conflict (key) do update set value = excluded.value;
      perform app_private.billing_mark(null);
      v_ok := app_private.billing_applies(ACAD_A) and not app_private.billing_applies(ACAD_B) and app_private.billing_read_only(ACAD_A) and not app_private.billing_read_only(ACAD_B);
      v_refused := 0;
      perform set_config('request.jwt.claims', json_build_object('sub',v_owner,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      begin insert into public.teams (academy_id, name, age_group) values (ACAD_A, 'RLS billing probe', 'U8');
      exception when others then get stacked diagnostics v_code = returned_sqlstate, v_msg = message_text; if v_code = 'SQ402' and v_msg = SENT then v_refused := v_refused + 1; end if; end;
      begin update public.teams set name = name || ' x' where id = U8;
      exception when others then get stacked diagnostics v_code = returned_sqlstate; if v_code = 'SQ402' then v_refused := v_refused + 1; end if; end;
      begin insert into public.programs (academy_id, name) values (ACAD_A, 'RLS billing probe');
      exception when others then get stacked diagnostics v_code = returned_sqlstate; if v_code = 'SQ402' then v_refused := v_refused + 1; end if; end;
      begin perform public.set_extra(ACAD_A, 'kit', true);
      exception when others then get stacked diagnostics v_code = returned_sqlstate; if v_code = 'SQ402' then v_refused := v_refused + 1; end if; end;
      begin insert into public.club_roles (academy_id, profile_id, role, scope_kind) values (ACAD_A, PARENT, 'secretary', 'club');
      exception when others then get stacked diagnostics v_code = returned_sqlstate; if v_code = 'SQ402' then v_refused := v_refused + 1; end if; end;
      begin insert into public.venues (academy_id, name) values (ACAD_A, 'RLS billing probe ground 2');
      exception when others then get stacked diagnostics v_code = returned_sqlstate; if v_code = 'SQ402' then v_refused := v_refused + 1; end if; end;
      begin insert into public.competitions (organiser_id, name) values (ACAD_A, 'RLS billing probe cup');
      exception when others then get stacked diagnostics v_code = returned_sqlstate; if v_code = 'SQ402' then v_refused := v_refused + 1; end if; end;
      begin update public.academies set contact_email = 'rls-probe@squadroom-demo.test' where id = ACAD_A;
      exception when others then get stacked diagnostics v_code = returned_sqlstate; if v_code = 'SQ402' then v_refused := v_refused + 1; end if; end;
      begin perform public.set_extra(ACAD_A, 'billing', false);
      exception when others then get stacked diagnostics v_code = returned_sqlstate; if v_code in ('SQ402', '22023') then v_refused := v_refused + 1; end if; end;
      execute 'reset role';
      -- A family: an answer for a game, a message in the team's chat, a concern for the Welfare officer. None is set-up; none is refused.
      select c.id into v_ch from public.channels c where c.team_id = U8 and c.type = 'team' and c.status = 'active' limit 1;
      select g.player_id into v_kid from public.player_guardians g join public.players p on p.id = g.player_id where g.profile_id = PARENT and p.team_id = U8 limit 1;
      insert into public.events (academy_id, team_id, type, title, starts_at) values (ACAD_A, U8, 'training', 'RLS billing probe session', now() + interval '80 days') returning id into v_ev;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin insert into public.event_rsvps (academy_id, event_id, profile_id, player_id, status) values (ACAD_A, v_ev, PARENT, v_kid, 'yes'); v_open := v_open + 1; exception when others then null; end;
      begin insert into public.messages (academy_id, channel_id, sender_id, body, status) values (ACAD_A, v_ch, PARENT, 'rls billing probe', 'published'); v_open := v_open + 1; exception when others then null; end;
      begin perform public.file_conduct_report(ACAD_A, 'concern', 'RLS billing probe: a concern filed while the club is overdue.'); v_open := v_open + 1; exception when others then null; end;
      begin perform public.my_payment_requests(ACAD_A); v_open := v_open + 1; exception when others then null; end;
      v_ok := v_ok and public.billing_notice(ACAD_A) is null and public.billing_state(ACAD_A) is null;
      execute 'reset role';
      r5202 := case when v_ok and v_refused = 9 and v_open = 4 then 'PASS'
                    else 'FAIL (premise '||coalesce(v_ok::text,'null')||'; the people who run the club refused on '||v_refused||' of 9 set-up writes; a family''s '||v_open||' of 4 writes went through)' end;

      -- 5203: only the billing admin. A parent, another club's owner and a SECOND platform admin are all refused.
      v_refused := 0;
      insert into public.platform_admins (profile_id) values (OUTSIDER) on conflict do nothing;
      foreach v_owner in array array[PARENT, OUTSIDER, v_owner] loop
        perform set_config('request.jwt.claims', json_build_object('sub',v_owner,'role','authenticated','aal','aal2')::text, true);
        execute 'set local role authenticated';
        begin perform public.set_billing_setting('billing_live', 'true'::jsonb); exception when insufficient_privilege then v_refused := v_refused + 1; end;
        begin perform public.set_org_billing(ACAD_A, '{"free": true}'::jsonb); exception when insufficient_privilege then v_refused := v_refused + 1; end;
        if public.platform_billing() is null and not public.i_am_billing_admin() then v_refused := v_refused + 1; end if;
        execute 'reset role';
      end loop;
      r5203 := case when v_refused = 9 and (select value from public.platform_settings where key = 'billing_live') = 'false'::jsonb then 'PASS'
                    else 'FAIL (refused '||v_refused||' of 9)' end;

      -- 5204: Coach Pro's two billing decisions.
      perform set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
      delete from public.team_coach_pro where team_id = U8;
      perform public.coach_pro_record(U8, 'active', null, 'cus_rls', 'sub_rls_probe', null, now() + interval '20 days', false, 1000, 'aud', 'month');
      perform public.coach_pro_record(U8, 'past_due', null, 'cus_rls', 'sub_rls_probe', null, now() + interval '20 days', false, 1000, 'aud', 'month');
      v_ok := app_private.coach_pro_on(U8);
      update public.team_coach_pro set past_due_since = now() - interval '7 days 1 minute' where team_id = U8;
      v_ok := v_ok and not app_private.coach_pro_on(U8);
      perform public.coach_pro_record(U8, 'active', null, 'cus_rls', 'sub_rls_probe', null, now() + interval '20 days', false, 1000, 'aud', 'month');
      v_ok := v_ok and app_private.coach_pro_on(U8) and (select past_due_since is null from public.team_coach_pro where team_id = U8);
      update public.teams set status = 'ended', ended_at = now() where id = U8;
      r5204 := case when v_ok and not app_private.coach_pro_on(U8)
                         and exists (select 1 from public.billing_jobs j where j.kind = 'cancel_coach_pro' and j.payload ->> 'subscription' = 'sub_rls_probe' and j.done_at is null) then 'PASS'
                    else 'FAIL (grace '||coalesce(v_ok::text,'null')||'; after the team ended on='||app_private.coach_pro_on(U8)::text||', queued='||
                         exists (select 1 from public.billing_jobs j where j.payload ->> 'subscription' = 'sub_rls_probe')::text||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r5204 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (5200,'club billing''s five tables are closed to every browser, an owner''s included, and the functions that record what Stripe said answer the server only (0520)', r5200);
    insert into rls_results values (5201,'billing is dormant until it is on: no organisation is billed, nothing is queued, shown or read-only — even for a club whose rows say 31 days unpaid (0520)', r5201);
    insert into rls_results values (5202,'a club 31+ days overdue with its notice given: the seven set-up tables refuse the people who run it with the sentence; a family''s answer, message, safeguarding report and fees are untouched, and a family is told nothing (0520)', r5202);
    insert into rls_results values (5203,'only the billing admin turns billing on, gives a deal or reads revenue: a parent, a club''s owner and a second platform admin are refused (0520)', r5203);
    insert into rls_results values (5204,'Coach Pro keeps working for seven days after a failed card and then is off; a team that ends is off and its subscription is queued to be cancelled at Stripe (0521)', r5204);
  end;

  -- 0608: Coach Pro says when a failed card stops it (Joey, 30 Dec 2026).
  -- The grace is a stored day the gate reads by itself; the two dates reach
  -- only the people who manage the team's Coach Pro; a team that goes
  -- queues its cancellation once however it went.
  declare
    r6080 text := 'FAIL (did not finish)'; r6081 text := 'FAIL (did not finish)'; r6082 text := 'FAIL (did not finish)';
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    v_owner uuid; v_ok boolean; v_s jsonb; v_row jsonb; v_first timestamptz; v_t1 uuid; v_t2 uuid; v_t3 uuid; v_n int; v_why text := '';
  begin
    begin
      select m.profile_id into v_owner from public.academy_members m where m.academy_id = ACAD_A and m.status = 'active' and 'owner' = any (m.roles)
         and not exists (select 1 from public.platform_admins pa where pa.profile_id = m.profile_id) order by m.profile_id limit 1;
      perform set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
      delete from public.team_coach_pro where team_id = U8;
      perform public.coach_pro_record(U8, 'active', null, 'cus_rls', 'sub_rls_grace', null, now() + interval '20 days', false, 1000, 'aud', 'month');
      perform public.coach_pro_record(U8, 'past_due', null, 'cus_rls', 'sub_rls_grace', null, now() + interval '20 days', false, 1000, 'aud', 'month');

      -- 6080: the card failed. Still on; the owner reads the two dates; a parent reads a yes and nothing of the card.
      perform set_config('request.jwt.claims', json_build_object('sub',v_owner,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      v_s := public.coach_pro_state(ACAD_A);
      execute 'reset role';
      select t into v_row from jsonb_array_elements(v_s -> 'teams') t where t ->> 'team_id' = U8::text;
      v_ok := app_private.coach_pro_on(U8) and app_private.pro_feature_on(U8, 'match_board') is not null
              and v_s -> 'on' ? U8::text and v_row ->> 'status' = 'past_due' and v_row ->> 'source' = 'stripe'
              and (v_row ->> 'failed_at')::timestamptz = (select past_due_since from public.team_coach_pro where team_id = U8)
              and (v_row ->> 'stops_at')::timestamptz = (v_row ->> 'failed_at')::timestamptz + interval '7 days'
              and app_private.coach_pro_stops_at(U8) = (v_row ->> 'stops_at')::timestamptz;
      if not coalesce(v_ok, false) then v_why := v_why || ' owner row '||coalesce(v_row::text,'null'); end if;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_s := public.coach_pro_state(ACAD_A);
      execute 'reset role';
      v_ok := v_ok and v_s -> 'on' ? U8::text and jsonb_array_length(v_s -> 'teams') = 0 and v_s::text not like '%stops_at%' and v_s::text not like '%failed_at%';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      v_s := public.coach_pro_state(ACAD_A);
      execute 'reset role';
      v_ok := v_ok and jsonb_array_length(v_s -> 'on') = 0 and jsonb_array_length(v_s -> 'teams') = 0;
      r6080 := case when coalesce(v_ok, false) then 'PASS' else 'FAIL ('||v_why||'; parent/outsider '||v_s::text||')' end;

      -- 6081: day 8 with NOTHING arriving: only the stored day is older. Then paid on day 3 of a failure; then a second failure later.
      perform set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
      update public.team_coach_pro set past_due_since = now() - interval '7 days 1 minute' where team_id = U8;
      perform set_config('request.jwt.claims', json_build_object('sub',v_owner,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      v_s := public.coach_pro_state(ACAD_A);
      execute 'reset role';
      select t into v_row from jsonb_array_elements(v_s -> 'teams') t where t ->> 'team_id' = U8::text;
      v_ok := not app_private.coach_pro_on(U8) and not coalesce(app_private.pro_feature_on(U8, 'match_board'), false)
              and not (v_s -> 'on' ? U8::text) and (v_row ->> 'is_on')::boolean = false and (v_row ->> 'stops_at')::timestamptz < now();
      perform set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
      update public.team_coach_pro set past_due_since = now() - interval '3 days' where team_id = U8;
      v_first := (select past_due_since from public.team_coach_pro where team_id = U8);
      v_ok := v_ok and app_private.coach_pro_on(U8);
      -- Stripe retries and fails again inside the window: the seven days are NOT restarted.
      perform public.coach_pro_record(U8, 'past_due', null, 'cus_rls', 'sub_rls_grace', null, now() + interval '20 days', false, 1000, 'aud', 'month');
      v_ok := v_ok and (select past_due_since from public.team_coach_pro where team_id = U8) = v_first;
      -- Paid on day 3: cleared, on, no date left to show.
      perform public.coach_pro_record(U8, 'active', null, 'cus_rls', 'sub_rls_grace', null, now() + interval '20 days', false, 1000, 'aud', 'month');
      v_ok := v_ok and app_private.coach_pro_on(U8) and app_private.coach_pro_stops_at(U8) is null
              and (select past_due_since is null and status = 'active' from public.team_coach_pro where team_id = U8);
      -- A second failure later: a NEW seven days, counted from now, not from the first failure.
      perform public.coach_pro_record(U8, 'past_due', null, 'cus_rls', 'sub_rls_grace', null, now() + interval '20 days', false, 1000, 'aud', 'month');
      v_ok := v_ok and app_private.coach_pro_on(U8) and (select past_due_since > v_first + interval '2 days' from public.team_coach_pro where team_id = U8)
              and app_private.coach_pro_stops_at(U8) > now() + interval '6 days 23 hours';
      r6081 := case when coalesce(v_ok, false) then 'PASS' else 'FAIL (row '||(select to_jsonb(c)::text from public.team_coach_pro c where team_id = U8)||')' end;

      -- 6082: a team that goes. Ended and then deleted: ONE request. Deleted outright: one. Without a subscription: none.
      insert into public.teams (academy_id, name, age_group) values (ACAD_A, 'RLS gone A', 'U9') returning id into v_t1;
      insert into public.teams (academy_id, name, age_group) values (ACAD_A, 'RLS gone B', 'U9') returning id into v_t2;
      insert into public.teams (academy_id, name, age_group) values (ACAD_A, 'RLS gone C', 'U9') returning id into v_t3;
      perform public.coach_pro_record(v_t1, 'active', null, 'cus_rls', 'sub_rls_gone_a', null, now() + interval '20 days', false, 1000, 'aud', 'month');
      perform public.coach_pro_record(v_t2, 'past_due', null, 'cus_rls', 'sub_rls_gone_b', null, now() + interval '20 days', false, 1000, 'aud', 'month');
      perform public.comp_coach_pro(v_t3, null, 'rls', true);
      update public.teams set status = 'ended', ended_at = now() where id = v_t1;
      update public.teams set status = 'active', ended_at = null where id = v_t1;
      update public.teams set status = 'ended', ended_at = now() where id = v_t1;
      delete from public.teams where id in (v_t1, v_t2, v_t3);
      select count(*) into v_n from public.billing_jobs j where j.kind = 'cancel_coach_pro' and j.payload ->> 'subscription' in ('sub_rls_gone_a', 'sub_rls_gone_b') and j.done_at is null;
      v_ok := v_n = 2
              and (select count(*) from public.billing_jobs j where j.payload ->> 'subscription' = 'sub_rls_gone_a') = 1
              and (select j.payload ->> 'reason' from public.billing_jobs j where j.payload ->> 'subscription' = 'sub_rls_gone_a') = 'team_ended'
              and (select j.payload ->> 'reason' from public.billing_jobs j where j.payload ->> 'subscription' = 'sub_rls_gone_b') = 'team_deleted'
              and not exists (select 1 from public.billing_jobs j where j.payload ->> 'team_id' = v_t3::text)
              and not exists (select 1 from public.team_coach_pro c where c.team_id in (v_t1, v_t2, v_t3));
      -- The queue is the server's: no browser reads it or writes to it.
      perform set_config('request.jwt.claims', json_build_object('sub',v_owner,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      begin
        execute 'select count(*) from public.billing_jobs' into v_n;
        v_ok := v_ok and v_n = 0;
      exception when insufficient_privilege then null; end;
      begin
        insert into public.billing_jobs (kind, payload) values ('cancel_coach_pro', '{"subscription":"sub_somebody_elses"}'::jsonb);
        v_ok := false;
      exception when others then null; end;
      execute 'reset role';
      r6082 := case when coalesce(v_ok, false) then 'PASS' else 'FAIL (requests waiting '||v_n||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r6080 := case when r6080 = 'PASS' then r6080 else 'FAIL (stopped: '||sqlerrm||')' end;
        r6081 := case when r6081 = 'PASS' then r6081 else 'FAIL (stopped: '||sqlerrm||')' end;
        r6082 := case when r6082 = 'PASS' then r6082 else 'FAIL (stopped: '||sqlerrm||')' end;
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (6080,'a failed card: Coach Pro stays on and the people who manage the team read the day it failed and the day it stops (seven days on); a parent reads a yes and nothing of the card, another club nothing (0608)', r6080);
    insert into rls_results values (6081,'day 8 with no webhook: off by the stored day alone; a retry inside the window does not restart it, paying clears it, and a second failure later starts a new seven days (0608)', r6081);
    insert into rls_results values (6082,'a team that ends, is reopened, ends and is deleted asks for ONE cancellation; a team deleted outright asks for one; a team with no subscription for none; no browser reads or writes the queue (0521, 0608)', r6082);
  end;

  -- 0523: Analysis Pro for one child (the master brief of 22 Dec, AGENT 3 b).
  -- The six tables are the server's; a child's entitlement is given only by
  -- the server (a verified purchase) or a comp; "Analysis Pro for this child"
  -- is one helper — the team's Coach Pro or the child's own entitlement,
  -- whichever shop it came from; only the child's guardian reads the numbers;
  -- a family's own game log is that family's alone; a team getting Coach Pro
  -- queues the web refund and tells a store buyer how to cancel.
  declare
    r5230 text := 'FAIL (did not finish)'; r5231 text := 'FAIL (did not finish)'; r5232 text := 'FAIL (did not finish)';
    r5233 text := 'FAIL (did not finish)';
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    v_kid uuid; v_mate uuid; v_t text; v_n int; v_closed int := 0; v_refused int := 0; v_ok boolean; v_i uuid; v_own uuid; v_g uuid; v_ent uuid; v_j jsonb; v_code text;
  begin
    begin
      select g.player_id into v_kid from public.player_guardians g join public.players p on p.id = g.player_id where g.profile_id = PARENT and p.team_id = U8 order by g.player_id limit 1;
      select p.id into v_mate from public.players p where p.team_id = U8 and not exists (select 1 from public.player_guardians g where g.player_id = p.id and g.profile_id = PARENT) order by p.id limit 1;
      delete from public.team_coach_pro where team_id = U8;
      delete from public.child_analysis_pro where academy_id = ACAD_A;
      delete from public.platform_settings where key = 'analysis_pro_pilot';
      update public.platform_settings set value = 'false'::jsonb where key = 'analysis_pro_live';

      -- 5230: closed tables, the server's writers, Joey's switch.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      foreach v_t in array array['family_children', 'child_analysis_pro', 'child_analysis_pro_history', 'analysis_pro_intents', 'family_games', 'family_game_events'] loop
        begin
          execute format('select count(*) from public.%I', v_t) into v_n;
          if v_n = 0 then v_closed := v_closed + 1; end if;
        exception when insufficient_privilege then v_closed := v_closed + 1; end;
      end loop;
      begin perform public.analysis_pro_record('{"source":"stripe","status":"active"}'::jsonb); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.analysis_pro_ended(gen_random_uuid(), 100); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.comp_analysis_pro('player', v_kid); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.analysis_pro_refresh_markers(); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.set_analysis_pro('{"live": true}'::jsonb); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.analysis_pro_intent('player', v_kid, 'month', 'web'); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      r5230 := case when v_closed = 6 and v_refused = 6 and not app_private.analysis_pro_for(v_kid) then 'PASS'
                    else 'FAIL (tables closed '||v_closed||' of 6; refused '||v_refused||' of 6 — the server''s four writers, Joey''s switch, and a purchase while not on sale)' end;

      -- 5231: the one helper. The team's Coach Pro, or the child's own entitlement from any shop; nothing else.
      insert into public.platform_settings (key, value) values ('analysis_pro_pilot', jsonb_build_object(ACAD_A::text, now())) on conflict (key) do update set value = excluded.value;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_i := (public.analysis_pro_intent('player', v_kid, 'month', 'apple') ->> 'intent')::uuid;
      v_own := public.add_family_child('Rls', 'Probe FC');
      execute 'reset role';
      v_ok := not app_private.analysis_pro_for(v_kid);
      perform set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
      v_j := public.analysis_pro_record(jsonb_build_object('intent', v_i, 'source', 'apple', 'status', 'active', 'plan', 'month', 'period_end', now() + interval '20 days',
               'product_id', 'analysis_pro.child1.monthly', 'original_id', 'rls_probe_original'));
      v_ent := (v_j ->> 'entitlement')::uuid;
      v_ok := v_ok and v_j ->> 'action' = 'added' and app_private.analysis_pro_for(v_kid) and not app_private.analysis_pro_for(v_mate);
      update public.child_analysis_pro set current_period_end = now() - interval '4 days' where id = v_ent;
      v_ok := v_ok and not app_private.analysis_pro_for(v_kid);
      update public.child_analysis_pro set current_period_end = now() + interval '20 days' where id = v_ent;
      perform public.comp_coach_pro(U8, null, 'rls probe', true);
      v_ok := v_ok and app_private.analysis_pro_for(v_kid) and app_private.analysis_pro_for(v_mate)
              and (select superseded_at is not null from public.child_analysis_pro where id = v_ent)
              and exists (select 1 from public.notification_queue n where n.profile_id = PARENT and n.kind = 'analysis_pro' and n.body like '%Subscriptions%' and n.body not ilike '%'||(select split_part(full_name, ' ', 1) from public.players where id = v_kid)||'%');
      delete from public.team_coach_pro where team_id = U8;
      r5231 := case when v_ok then 'PASS' else 'FAIL (analysis_pro_for did not follow the entitlement, its end, the team''s Coach Pro, or the store buyer was not told without the child''s name)' end;

      -- 5232: only the child's guardian reads; a parent buys only for their own; a web purchase is queued for refund when the team gets Coach Pro.
      v_ok := true;
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_ok := v_ok and public.child_analysis(v_kid) is null and public.family_games_of('player', v_kid) is null and public.family_games_of('own', v_own) is null;
      begin perform public.analysis_pro_intent('player', v_kid, 'month', 'web'); v_ok := false; exception when insufficient_privilege then null; end;
      begin perform public.analysis_pro_intent('own', v_own, 'month', 'web'); v_ok := false; exception when insufficient_privilege then null; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_ok := v_ok and (public.child_analysis(v_kid) ->> 'on')::boolean and public.child_analysis(v_mate) is null;
      begin perform public.analysis_pro_intent('player', v_mate, 'month', 'web'); v_ok := false; exception when insufficient_privilege then null; end;
      begin perform public.analysis_pro_intent('player', v_kid, 'month', 'web'); v_ok := false; exception when insufficient_privilege then null; end;  -- already has it
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
      update public.child_analysis_pro set source = 'stripe', stripe_subscription_id = 'sub_rls_ap', store_original_id = null, superseded_at = null where id = v_ent;
      perform public.comp_coach_pro(U8, null, 'rls probe', true);
      v_ok := v_ok and exists (select 1 from public.billing_jobs j where j.kind = 'end_analysis_pro' and j.payload ->> 'entitlement' = v_ent::text and j.done_at is null);
      perform public.analysis_pro_ended(v_ent, 250);
      v_ok := v_ok and (select status = 'cancelled' and refund_cents = 250 from public.child_analysis_pro where id = v_ent) and app_private.analysis_pro_for(v_kid);
      r5232 := case when v_ok then 'PASS' else 'FAIL (a stranger read or bought; a parent read or bought for another''s child, or twice; or the web subscription was not queued, ended and refunded)' end;

      -- 5233: the family's own log is that family's alone, and needs Analysis Pro to add to.
      v_ok := true;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.log_family_game('own', v_own, '{"opponent":"Probe","played_on":"2026-12-01"}'::jsonb); v_ok := false; exception when insufficient_privilege then null; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
      perform public.comp_analysis_pro('own', v_own, null, 'rls probe', true);
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_g := public.log_family_game('own', v_own, '{"opponent":"Probe","played_on":"2026-12-01","minutes":30,"goals":1}'::jsonb);
      perform public.family_game_event(v_g, gen_random_uuid(), 'kick_off', now() - interval '1 minute');
      v_ok := v_ok and jsonb_array_length(public.family_games_of('own', v_own) -> 'games') = 1 and jsonb_array_length(public.family_game(v_g) -> 'events') = 1;
      execute 'reset role';
      foreach v_i in array array[COACH, OUTSIDER] loop
        perform set_config('request.jwt.claims', json_build_object('sub',v_i,'role','authenticated','aal','aal2')::text, true);
        execute 'set local role authenticated';
        v_ok := v_ok and public.family_games_of('own', v_own) is null and public.family_game(v_g) is null;
        begin perform public.family_game_event(v_g, gen_random_uuid(), 'goal_for', now()); v_ok := false; exception when insufficient_privilege then null; end;
        begin perform public.delete_family_game(v_g); v_ok := false; exception when insufficient_privilege then null; end;
        begin perform public.log_family_game('own', v_own, '{"opponent":"x","played_on":"2026-12-01"}'::jsonb); v_ok := false; exception when insufficient_privilege then null; end;
        begin perform public.remove_family_child(v_own); v_ok := false; exception when insufficient_privilege then null; end;
        execute 'reset role';
      end loop;
      r5233 := case when v_ok and exists (select 1 from public.family_games where id = v_g) then 'PASS' else 'FAIL (logged without Analysis Pro, or somebody outside the family read, wrote or removed it)' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r5233 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (5230,'Analysis Pro''s six tables are closed to every browser; a child''s entitlement is recorded, ended and comped by the server only; nobody but the billing admin puts it on sale, and nothing is sold while it is not (0523)', r5230);
    insert into rls_results values (5231,'"Analysis Pro for this child" is one helper: the team''s Coach Pro or the child''s own entitlement, live, whichever shop; a team getting Coach Pro tells a store buyer how to cancel and never names the child (0523)', r5231);
    insert into rls_results values (5232,'only a child''s own guardian reads the child''s numbers or buys for the child, once; a web subscription is queued for refund when the team gets Coach Pro, and the child keeps Analysis Pro through the team (0523)', r5232);
    insert into rls_results values (5233,'a family''s own game log is that family''s alone: it needs Analysis Pro to add to, and a coach and another club read, write and remove nothing of it (0523)', r5233);
  end;

  -- 0530: passkeys and signing in with Google or Apple (the master brief of
  -- 22 Dec, AGENT 3 c). The three tables are the server's; a person reads
  -- their own ways in and removes their own passkey, nobody else's.
  declare
    r5300 text := 'FAIL (did not finish)'; r5301 text := 'FAIL (did not finish)';
    v_t text; v_n int; v_closed int := 0; v_wrote int := 0; v_key uuid; v_ok boolean; v_j jsonb;
  begin
    begin
      insert into public.passkeys (profile_id, credential_id, public_key, algorithm, device_name)
      values (PARENT, 'rls-probe-credential-0001', repeat('A', 60), -7, 'RLS probe') returning id into v_key;
      insert into public.passkey_challenges (challenge, purpose) values ('rls-probe-challenge', 'sign_in');
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      foreach v_t in array array['passkeys', 'passkey_challenges', 'sign_in_aliases'] loop
        begin
          execute format('select count(*) from public.%I', v_t) into v_n;
          if v_n = 0 then v_closed := v_closed + 1; end if;
        exception when insufficient_privilege then v_closed := v_closed + 1; end;
      end loop;
      begin insert into public.passkeys (profile_id, credential_id, public_key, algorithm) values (PARENT, 'rls-probe-credential-0002', repeat('B', 60), -7); v_wrote := v_wrote + 1; exception when others then null; end;
      begin insert into public.sign_in_aliases (alias_id, profile_id, provider) values (PARENT, COACH, 'google'); v_wrote := v_wrote + 1; exception when others then null; end;
      begin update public.passkeys set sign_count = 99 where id = v_key; get diagnostics v_n = row_count; v_wrote := v_wrote + v_n; exception when others then null; end;
      v_j := public.my_sign_in();
      execute 'reset role';
      r5300 := case when v_closed = 3 and v_wrote = 0 and jsonb_array_length(v_j -> 'passkeys') = 1 and v_j -> 'passkeys' -> 0 ->> 'device_name' = 'RLS probe'
                         and not (v_j::text like '%rls-probe-credential%') and not (v_j::text like '%AAAA%') then 'PASS'
                    else 'FAIL (tables closed '||v_closed||' of 3; browser writes '||v_wrote||'; own passkeys '||coalesce(v_j::text,'null')||')' end;

      v_ok := true;
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_ok := v_ok and jsonb_array_length(public.my_sign_in() -> 'passkeys') = 0;
      begin perform public.remove_passkey(v_key); v_ok := false; exception when insufficient_privilege then null; end;
      execute 'reset role';
      v_ok := v_ok and exists (select 1 from public.passkeys where id = v_key);
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_ok := v_ok and public.remove_passkey(v_key);
      execute 'reset role';
      r5301 := case when v_ok and not exists (select 1 from public.passkeys where id = v_key) then 'PASS' else 'FAIL (somebody else read or removed a passkey, or its owner could not)' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r5301 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (5300,'passkeys, their challenges and the sign-in aliases are closed to every browser: a person reads their own passkeys as a name and dates through my_sign_in, never a key or a credential id, and writes none (0530)', r5300);
    insert into rls_results values (5301,'a passkey is removed by the person it signs in and by nobody else (0530)', r5301);
  end;

  -- ------------------------------------------------------------------ Agent 5, the master brief of 22 Dec 2026 (0560–0580)
  -- 5600 three ways in · 5610 hosted events · 5620 a teenager's login · 5630 player highlights.
  -- Each makes its own rows inside a block that is rolled back.
  declare
    r5600 text := 'FAIL (did not finish)'; r5610 text := 'FAIL (did not finish)';
    r5620 text := 'FAIL (did not finish)'; r5630 text := 'FAIL (did not finish)';
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    OTHER constant uuid := '00000000-0000-0000-0000-0000000000b2'; -- another U8 family
    v_slug text; v_ok boolean; v_n int; v_n2 int; v_j jsonb; v_e uuid; v_b uuid; v_refused int := 0;
    v_teen uuid := gen_random_uuid(); v_pl uuid; v_small uuid; v_tok text; v_h uuid; v_path text; v_chat uuid;
  begin
    -- 5600 ------------------------------------------------------------
    begin
      select slug, left(name, 4) into v_slug, v_tok from public.academies where id = ACAD_A;  -- read before the role switch: a stranger cannot read the club
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'find_a_club';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_ok := jsonb_array_length(public.clubs_to_join(v_tok)) = 0;
      begin perform public.ask_to_join(v_slug); exception when others then v_refused := v_refused + 1; end;
      execute 'reset role';
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'find_a_club') on conflict do nothing;
      execute 'set local role authenticated';
      v_ok := v_ok and jsonb_array_length(public.clubs_to_join(v_tok)) >= 1;
      v_j := public.ask_to_join(v_slug, '[]'::jsonb, 'rls probe');
      select count(*) into v_n from public.join_requests where academy_id = ACAD_A;  -- an asker reads no request of this club through the table
      begin insert into public.academy_members (academy_id, profile_id, role) values (ACAD_A, OUTSIDER, 'parent'); exception when others then v_refused := v_refused + 1; end;
      begin insert into public.team_members (academy_id, team_id, profile_id, role) values (ACAD_A, U8, OUTSIDER, 'parent'); exception when others then v_refused := v_refused + 1; end;
      begin insert into public.channel_members (academy_id, channel_id, profile_id) values (ACAD_A, v_u8, OUTSIDER); exception when others then v_refused := v_refused + 1; end;
      begin perform public.attempts_over('join_code_miss', 'x', 1, 60); exception when others then v_refused := v_refused + 1; end;
      execute 'reset role';
      select count(*) into v_n2 from public.join_requests r
       where r.id = (v_j ->> 'request_id')::uuid and r.status = 'pending' and r.team_id is null and r.join_link_id is null and r.profile_id = OUTSIDER;
      r5600 := case when v_ok and v_refused = 5 and v_n = 0 and v_n2 = 1
                         and not exists (select 1 from public.academy_members where academy_id = ACAD_A and profile_id = OUTSIDER)
                         and not exists (select 1 from public.channel_members where channel_id = v_u8 and profile_id = OUTSIDER)
                         and not has_function_privilege('anon', 'public.clubs_to_join(text)', 'execute')
                         and not has_function_privilege('anon', 'public.ask_to_join(text, jsonb, text, uuid, text)', 'execute')
                         and has_function_privilege('anon', 'public.public_teams_to_follow(text)', 'execute')
                    then 'PASS'
                    else 'FAIL (search and listing '||coalesce(v_ok::text,'null')||', refusals '||v_refused||' of 5, requests read '||v_n||', pending made '||v_n2||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then r5600 := 'FAIL (stopped: '||sqlerrm||')'; end if;
    end;
    execute 'reset role';

    -- 5610 ------------------------------------------------------------
    begin
      v_refused := 0;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated','aal','aal2')::text, true);
      execute 'set local role authenticated';
      v_e := public.save_club_event(ACAD_A, null, jsonb_build_object('title', 'RLS probe event', 'starts_at', now() + interval '5 days', 'audience', jsonb_build_object('club', true), 'capacity', 1));
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.save_club_event(ACAD_A, null, jsonb_build_object('title', 'x', 'starts_at', now() + interval '5 days', 'audience', jsonb_build_object('club', true))); exception when others then v_refused := v_refused + 1; end;
      v_j := public.rsvp_club_event(v_e, true, 1, 0);
      v_b := (v_j ->> 'booking_id')::uuid;
      begin update public.club_event_bookings set pay_status = 'paid' where id = v_b; get diagnostics v_n = row_count; if v_n = 0 then v_refused := v_refused + 1; end if; exception when others then v_refused := v_refused + 1; end;
      begin perform public.club_event_booking_paid('cs_probe', 'pi_probe'); exception when others then v_refused := v_refused + 1; end;
      begin perform public.cancel_club_event(v_e, 'no'); exception when others then v_refused := v_refused + 1; end;
      begin perform public.check_in_club_event(v_e, v_b); exception when others then v_refused := v_refused + 1; end;
      begin perform check_code from public.club_event_bookings where id = v_b; exception when others then v_refused := v_refused + 1; end;
      v_ok := public.club_event_host(v_e) is null and public.desk_events(ACAD_A) is null;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OTHER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_j := public.rsvp_club_event(v_e, true, 1, 0);
      select count(*) into v_n from public.club_event_bookings where event_id = v_e;  -- their own only
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_n2 from public.club_events where id = v_e;
      v_ok := v_ok and (public.club_event(v_e) ->> 'none')::boolean and jsonb_array_length(public.my_club_events(ACAD_B)) = 0;
      begin perform public.rsvp_club_event(v_e, true, 1, 0); exception when others then v_refused := v_refused + 1; end;
      execute 'reset role';
      r5610 := case when v_ok and v_refused = 7 and v_n = 1 and v_n2 = 0 and v_j ->> 'status' = 'waitlist'
                         and public.public_club_event(v_e) is null
                         and not has_function_privilege('anon', 'public.rsvp_club_event(uuid, boolean, integer, integer, jsonb)', 'execute')
                         and not has_function_privilege('authenticated', 'public.sweep_club_events()', 'execute')
                         and not has_table_privilege('anon', 'public.club_event_bookings', 'select')
                    then 'PASS'
                    else 'FAIL (host view and stranger '||coalesce(v_ok::text,'null')||', refusals '||v_refused||' of 7, a guest reads '||v_n||' booking, another club reads '||v_n2||' event, the second answer '||coalesce(v_j ->> 'status','null')||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then r5610 := 'FAIL (stopped: '||sqlerrm||')'; end if;
    end;
    execute 'reset role';

    -- 5620 ------------------------------------------------------------
    begin
      v_refused := 0;
      insert into auth.users (id, email, email_confirmed_at) values (v_teen, 'rls.probe.teen@squadroom-demo.test', now());
      insert into public.profiles (id, full_name) values (v_teen, 'Rls Teen') on conflict (id) do update set full_name = 'Rls Teen';
      insert into public.players (academy_id, team_id, full_name, dob) values (ACAD_A, U8, 'RLS Probe Teen', current_date - interval '14 years') returning id into v_pl;
      insert into public.players (academy_id, team_id, full_name, dob) values (ACAD_A, U8, 'RLS Probe Small', current_date - interval '11 years') returning id into v_small;
      insert into public.player_guardians (academy_id, player_id, profile_id, relationship) values (ACAD_A, v_pl, PARENT, 'parent'), (ACAD_A, v_small, PARENT, 'parent');
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'player_accounts';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      begin perform public.give_player_login(v_pl, 'rls.kid@squadroom-demo.test', null); exception when others then v_refused := v_refused + 1; end;  -- 1 switch off
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'player_accounts') on conflict do nothing;
      begin perform public.give_player_login(v_small, 'rls.small@squadroom-demo.test', null); exception when others then v_refused := v_refused + 1; end;  -- 2 under 13
      begin insert into public.academy_members (academy_id, profile_id, role, status) values (ACAD_A, v_teen, 'player', 'active'); exception when others then v_refused := v_refused + 1; end;  -- 3 no approval
      v_tok := public.give_player_login(v_pl, 'rls.kid@squadroom-demo.test', null) ->> 'token';
      perform set_config('request.jwt.claims', json_build_object('sub',v_teen,'role','authenticated')::text, true);
      perform public.claim_player_invite(v_tok);
      begin perform public.decide_player_login(v_pl, true); exception when others then v_refused := v_refused + 1; end;  -- 4 not by themselves
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      perform public.decide_player_login(v_pl, true);
      perform set_config('request.jwt.claims', json_build_object('sub',v_teen,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_ok := (public.player_home(ACAD_A) -> 'player' ->> 'id')::uuid = v_pl
              and (select count(*) from public.member_directory(ACAD_A) where phone is not null) = 0
              and (select count(*) from public.player_medical) = 0
              and not public.i_may_pay();
      begin perform public.open_direct_channel(ACAD_A, MARCUS); exception when others then v_refused := v_refused + 1; end;  -- 5
      begin update public.profiles set first_name = 'Cool' where id = v_teen; exception when others then v_refused := v_refused + 1; end;  -- 6
      begin perform public.ask_to_join((select slug from public.academies where id = ACAD_B)); exception when others then v_refused := v_refused + 1; end;  -- 7
      execute 'reset role';
      -- 8: the row trigger speaks before any foreign key is looked at, so only ITS refusal counts.
      begin insert into public.payments (academy_id, request_id, profile_id, amount_cents, status) values (ACAD_A, gen_random_uuid(), v_teen, 1000, 'pending');
      exception when others then if sqlerrm like '%under 18%' then v_refused := v_refused + 1; end if; end;
      begin update public.academy_members set roles = array['player','coach']::public.academy_role[] where academy_id = ACAD_A and profile_id = v_teen; exception when others then v_refused := v_refused + 1; end;  -- 9
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      begin perform public.open_direct_channel(ACAD_A, v_teen); exception when others then v_refused := v_refused + 1; end;  -- 10
      select count(*) into v_n from public.channel_members cm join public.channels c on c.id = cm.channel_id
       where cm.profile_id = v_teen and c.type::text not in ('team', 'age_group', 'academy_wide');
      -- ended by the parent: nothing left
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      perform public.end_player_login(v_pl);
      select count(*) into v_n2 from public.academy_members where profile_id = v_teen;
      r5620 := case when v_ok and v_refused = 10 and v_n = 0 and v_n2 = 0
                         and (select profile_id from public.players where id = v_pl) is null
                         and app_private.is_child_account(v_teen)
                    then 'PASS'
                    else 'FAIL (home, directory, medical, pay '||coalesce(v_ok::text,'null')||', refusals '||v_refused||' of 10, private chats '||v_n||', memberships after ending '||v_n2||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then r5620 := 'FAIL (stopped: '||sqlerrm||')'; end if;
    end;
    execute 'reset role';

    -- 5630 ------------------------------------------------------------
    begin
      v_refused := 0;
      insert into public.players (academy_id, team_id, full_name, dob) values (ACAD_A, U8, 'RLS Probe Clip', current_date - interval '9 years') returning id into v_pl;
      insert into public.player_guardians (academy_id, player_id, profile_id, relationship) values (ACAD_A, v_pl, PARENT, 'parent');
      v_path := ACAD_A::text || '/' || v_pl::text || '/rls-probe.mp4';
      insert into storage.objects (bucket_id, name, owner, metadata) values ('player-highlights', v_path, PARENT, '{"size": 2000000}');
      perform set_config('request.jwt.claims', json_build_object('sub',OTHER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.make_highlight(v_pl, jsonb_build_object('source', 'upload', 'storage_path', v_path, 'duration_ms', 9000, 'kind', 'goal')); exception when others then v_refused := v_refused + 1; end;  -- 1
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.make_highlight(v_pl, jsonb_build_object('source', 'upload', 'storage_path', v_path, 'duration_ms', 61000, 'kind', 'goal')); exception when others then v_refused := v_refused + 1; end;  -- 2
      v_h := public.make_highlight(v_pl, jsonb_build_object('source', 'upload', 'storage_path', v_path, 'duration_ms', 9000, 'kind', 'goal'));
      begin perform public.review_highlight(v_h, 'well_done', 'mine'); exception when others then v_refused := v_refused + 1; end;  -- 3
      begin insert into public.highlight_feedback (highlight_id, academy_id, author_id, body) values (v_h, ACAD_A, PARENT, 'x'); exception when others then v_refused := v_refused + 1; end;  -- 4
      select count(*) into v_n from public.player_highlights where id = v_h;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OTHER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      select count(*) into v_n2 from public.player_highlights where id = v_h;
      v_ok := v_n = 1 and v_n2 = 0 and not app_private.may_see_highlight_file(v_path) and (public.highlight(v_h) ->> 'none')::boolean;
      begin perform public.report_highlight(v_h, 'I cannot even see this clip'); exception when others then v_refused := v_refused + 1; end;  -- 5
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_j := public.review_highlight(v_h, 'well_done', 'RLS probe feedback');
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_ok := v_ok and (select count(*) from public.highlight_feedback where highlight_id = v_h) = 1;  -- the parent reads the coach's words
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      perform public.review_highlight(v_h, null, null, true);
      perform set_config('request.jwt.claims', json_build_object('sub',OTHER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_ok := v_ok and (select count(*) from public.player_highlights where id = v_h) = 1;  -- shared with the team by the coach
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      v_ok := v_ok and (select count(*) from public.player_highlights where id = v_h) = 0;  -- never another club
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true);
      perform public.remove_highlight(v_h);
      r5630 := case when v_ok and v_refused = 5 and not exists (select 1 from public.player_highlights where id = v_h)
                         and not has_table_privilege('anon', 'public.player_highlights', 'select')
                         and not has_function_privilege('anon', 'public.highlight(uuid)', 'execute')
                         and not (select bk.public from storage.buckets bk where bk.id = 'player-highlights')
                    then 'PASS'
                    else 'FAIL (who sees it '||coalesce(v_ok::text,'null')||', refusals '||v_refused||' of 5)' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then r5630 := 'FAIL (stopped: '||sqlerrm||')'; end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (5600,'find my club lists only a club that chose to be listed; asking to join makes a pending request with no squad and opens nothing — no membership, squad place or chat seat can be written by the asker; a stranger can search teams to follow and nothing else (0560)', r5600);
    insert into rls_results values (5610,'a hosted event is written by its hosts through functions only; a guest reads their own booking and no door code, marks nothing paid, cancels nothing; a second answer past the capacity waits; another club and a stranger read nothing (0561–0563)', r5610);
    insert into rls_results values (5620,'a player''s login from 13: refused with the switch off, under 13, without a parent''s yes or by the teenager''s own yes; approved, it is not the record''s owner and can read no medical note or phone number, pay, rename itself, ask to join, hold another hat or be in a private chat; ended, it is in nothing and still a child''s account (0570–0571)', r5620);
    insert into rls_results values (5630,'a highlight is seen by the player''s parents and the squad''s coaches by policy — the row and the file — and by the squad only once a coach shares it, never another club; only a coach writes feedback and the parent reads it; sixty seconds at most; the coach removes it (0580)', r5630);
  end;

  -- 0550. The desk's KPI row: one more SECURITY INVOKER reader, for the people who run the
  -- organisation only; no stranger can call it.
  declare r5500 text; v_j jsonb; v_j2 jsonb; v_j3 jsonb; v_def boolean; v_anon int;
  begin
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    v_j := public.desk_kpis(ACAD_A);
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    v_j2 := public.desk_kpis(ACAD_A);
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    v_j3 := public.desk_kpis(ACAD_A);
    execute 'reset role';
    select not p.prosecdef, has_function_privilege('anon', p.oid, 'execute')::int into v_def, v_anon
      from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace where ns.nspname = 'public' and p.proname = 'desk_kpis';
    r5500 := case when v_j is null and v_j2 is null and v_j3 is not null and v_j3->>'kind' = 'club'
                       and v_j3 ? 'players' and v_j3 ? 'answered' and v_j3 ? 'fees' and v_j3 ? 'attendance' and v_def and v_anon = 0
                  then 'PASS' else 'FAIL (a parent: '||coalesce(left(v_j::text, 40),'null')||'; another club: '||coalesce(left(v_j2::text, 40),'null')||'; the owner: '||coalesce(left(v_j3::text, 80),'null')||'; invoker '||v_def||', anon '||v_anon||')' end;
    insert into rls_results values (5500,'the desk''s KPI row answers only the people who run the club, under their own policies (security invoker), and no stranger can call it (0550)', r5500);
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
  end;

  -- 0551. Where a coach's squad stands: the squad's coach only, under their own policies; nobody else, no stranger.
  declare r5510 text; v_team uuid; v_j jsonb; v_j2 jsonb; v_j3 jsonb; v_def boolean; v_anon int;
  begin
    select t.id into v_team from public.teams t where t.academy_id = ACAD_A order by t.created_at limit 1;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    v_j := public.coach_team_places(v_team);
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    v_j2 := public.coach_team_places(v_team);
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    v_j3 := public.coach_team_places(v_team);
    execute 'reset role';
    select not p.prosecdef, has_function_privilege('anon', p.oid, 'execute')::int into v_def, v_anon
      from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace where ns.nspname = 'public' and p.proname = 'coach_team_places';
    r5510 := case when v_j is null and v_j2 is null and jsonb_typeof(v_j3) = 'array' and v_def and v_anon = 0
                  then 'PASS' else 'FAIL (a parent: '||coalesce(left(v_j::text, 40),'null')||'; another club: '||coalesce(left(v_j2::text, 40),'null')||'; the squad''s coach: '||coalesce(left(v_j3::text, 80),'null')||'; invoker '||v_def||', anon '||v_anon||')' end;
    insert into rls_results values (5510,'where a squad stands on its tables is for the squad''s coach, read under their own policies; a parent and another club get nothing and no stranger can call it (0551)', r5510);
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
  end;
  -- 0600–0606: hiro Part 2, team management (Joey's brief of 20 Dec 2026, items 17–24).
  -- Each behind its own club switch, off by default; what is private is refused to a
  -- parent where it is the coach's, to another club and to a stranger.
  declare
    r6000 text := 'FAIL (did not finish)'; r6010 text := 'FAIL (did not finish)'; r6020 text := 'FAIL (did not finish)';
    r6030 text := 'FAIL (did not finish)'; r6040 text := 'FAIL (did not finish)'; r6050 text := 'FAIL (did not finish)'; r6060 text := 'FAIL (did not finish)';
    U8 constant uuid := '00000000-0000-0000-0000-0000000d0008';
    U12 constant uuid := '00000000-0000-0000-0000-0000000d0012';
    LEO constant uuid := '00000000-0000-0000-0000-0000000e0001';
    ZOE constant uuid := '00000000-0000-0000-0000-0000000e0006';
    EV constant uuid := '00000000-0000-0000-0000-00000000ef60';
    v_refused int; v_bad int; v_j jsonb; v_j2 jsonb; v_j3 jsonb; v_n int; v_ch uuid; v_ch2 uuid; v_t text; v_ok boolean;
  begin

    -- 6000
    v_refused := 0; v_bad := 0; v_j := null; v_j2 := null; v_j3 := null; v_n := 0; v_ch := null; v_ch2 := null; v_t := null;
    begin
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'chat_groups';
      delete from public.staff_clearances where academy_id = ACAD_A;
      insert into public.team_members (academy_id, team_id, profile_id, role) select ACAD_A, U8, COACH, 'coach' where not exists (select 1 from public.team_members where team_id = U8 and profile_id = COACH);
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true); execute 'set local role authenticated'; begin perform public.team_rooms(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role'; insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'chat_groups');
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true); execute 'set local role authenticated'; begin perform public.team_rooms(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end; begin perform public.open_team_room(U8, 'parents'); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true); execute 'set local role authenticated'; begin perform public.team_rooms(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('role','anon')::text, true); execute 'set local role anon'; begin perform public.team_rooms(U8); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true); execute 'set local role authenticated'; v_ch := (public.open_team_room(U8, 'parents') ->> 'channel_id')::uuid;
      begin perform public.open_team_room(U8, 'players'); exception when insufficient_privilege then v_refused := v_refused + 1; v_t := sqlerrm; end;
      begin perform public.open_team_room(U8, 'everyone'); exception when invalid_parameter_value then v_bad := v_bad + 1; end;
      execute 'reset role'; insert into public.staff_clearances (academy_id, profile_id, kind, number, outcome, expires_on, verified_by) values (ACAD_A, MARCUS, 'wwcc', 'RLS6000A', 'cleared', current_date + 300, COACH), (ACAD_A, COACH, 'wwcc', 'RLS6000B', 'cleared', current_date + 300, COACH);
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true); execute 'set local role authenticated'; v_ch2 := (public.open_team_room(U8, 'players') ->> 'channel_id')::uuid;
      v_j := public.team_rooms(U8);
      execute 'reset role'; insert into public.channel_members (academy_id, channel_id, profile_id, role) values (ACAD_A, v_ch2, PARENT, 'member') on conflict do nothing;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true); execute 'set local role authenticated'; begin insert into public.messages (academy_id, channel_id, sender_id, body) values (ACAD_A, v_ch2, PARENT, 'rls probe part two'); exception when others then v_refused := v_refused + 1; end;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true); execute 'set local role authenticated'; insert into public.messages (academy_id, channel_id, sender_id, body) values (ACAD_A, v_ch2, MARCUS, 'rls probe part two');
      perform public.close_team_room(U8, 'players');
      execute 'reset role';
      r6000 := case when v_refused = 7 and v_bad = 1 and v_t like 'A players'' chat needs two staff%'
      and (select audience from public.channels where id = v_ch) = 'parents' and (select audience from public.channels where id = v_ch2) = 'players'
      and (select status::text from public.channels where id = v_ch2) = 'archived'
      and exists (select 1 from public.channel_members where channel_id = v_ch and profile_id = PARENT)
      and not exists (select 1 from public.channel_members cm where cm.channel_id = v_ch and app_private.is_child_account(cm.profile_id))
      and (v_j ->> 'cleared_staff')::int >= 2 and jsonb_array_length(v_j -> 'rooms') = 3 then 'PASS'
      else 'FAIL (refusals '||v_refused||' of 7, bad '||v_bad||'; said '||coalesce(v_t,'nothing')||'; rooms '||left(coalesce(v_j::text,'null'), 240)||')' end;
      execute 'reset role';
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then r6000 := 'FAIL (stopped: '||sqlerrm||')'; end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (6000,'a squad''s rooms by audience need the club''s switch and are the squad''s coach''s to open; a parents'' room holds the squad''s parents and no child''s login; a players'' room is refused without two cleared staff, and in it a parent reads and does not write (0600)', r6000);

    -- 6010
    v_refused := 0; v_bad := 0; v_j := null; v_j2 := null; v_j3 := null; v_n := 0; v_ch := null; v_ch2 := null; v_t := null;
    begin
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'attendance_reasons';
      insert into public.events (id, academy_id, team_id, type, title, starts_at, created_by) values (EV, ACAD_A, U8, 'training', 'rls probe part two', now() - interval '1 day', COACH);
      insert into public.event_attendance (academy_id, event_id, player_id, status, marked_by) values (ACAD_A, EV, LEO, 'absent', MARCUS);
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true); execute 'set local role authenticated'; begin perform public.attendance_details(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true); execute 'set local role authenticated'; v_j3 := public.player_attendance(LEO);
      execute 'reset role'; insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'attendance_reasons');
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true); execute 'set local role authenticated'; perform public.set_attendance_detail(EV, LEO, 'sick', 'flu', array['To follow up']);
      begin perform public.set_attendance_detail(EV, LEO, 'bored', null, null); exception when invalid_parameter_value then v_bad := v_bad + 1; end;
      begin perform public.set_attendance_detail(EV, ZOE, 'sick', null, null); exception when invalid_parameter_value then v_bad := v_bad + 1; end;
      v_j := public.player_attendance(LEO);
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true); execute 'set local role authenticated'; v_j2 := public.player_attendance(LEO);
      begin perform public.attendance_details(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end; begin perform public.set_attendance_detail(EV, LEO, 'away', null, null); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin select count(*) into v_n from public.attendance_details; exception when insufficient_privilege then v_n := 0; end;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true); execute 'set local role authenticated'; begin perform public.player_attendance(LEO); exception when insufficient_privilege then v_refused := v_refused + 1; end; begin perform public.attendance_details(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('role','anon')::text, true); execute 'set local role anon'; begin perform public.player_attendance(LEO); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      r6010 := case when v_refused = 6 and v_bad = 2 and v_j3 is null and v_n = 0
      and v_j::text like '%follow up%' and v_j::text like '%sick%'
      and v_j2::text like '%sick%' and v_j2::text not like '%follow up%' and v_j2::text not like '%"tags"%' then 'PASS'
      else 'FAIL (refusals '||v_refused||' of 6, bad '||v_bad||' of 2, rows a parent reads '||v_n||'; switch off '||coalesce(left(v_j3::text,40),'null')||'; coach '||left(coalesce(v_j::text,'null'), 200)||'; parent '||left(coalesce(v_j2::text,'null'), 200)||')' end;
      execute 'reset role';
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then r6010 := 'FAIL (stopped: '||sqlerrm||')'; end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (6010,'why a player was not there needs the club''s switch and is the coach''s to write; the table answers no browser; a parent reads their own child''s marks and reasons and never a staff tag; another club and a stranger read nothing (0601)', r6010);

    -- 6020
    v_refused := 0; v_bad := 0; v_j := null; v_j2 := null; v_j3 := null; v_n := 0; v_ch := null; v_ch2 := null; v_t := null;
    begin
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'branded_alerts';
      delete from public.notification_queue where kind = 'club_alert';
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true); execute 'set local role authenticated'; begin perform public.club_alert_targets(ACAD_A); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role'; insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'branded_alerts');
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true); execute 'set local role authenticated'; begin perform public.club_alert_targets(ACAD_A); exception when insufficient_privilege then v_refused := v_refused + 1; end; begin perform public.send_club_alert(ACAD_A, 'weather', jsonb_build_object('team_id', U8), 'Training is off tonight.'); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true); execute 'set local role authenticated'; begin perform public.preview_club_alert(ACAD_A, jsonb_build_object('team_id', U8)); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('role','anon')::text, true); execute 'set local role anon'; begin perform public.club_alert_targets(ACAD_A); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true); execute 'set local role authenticated'; begin perform public.send_club_alert(ACAD_A, 'weather', jsonb_build_object('team_id', U12), 'Training is off tonight.'); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin perform public.send_club_alert(ACAD_A, 'weather', jsonb_build_object('team_id', U8), 'Leo and the rest: training is off.'); exception when invalid_parameter_value then v_bad := v_bad + 1; v_t := sqlerrm; end;
      begin perform public.send_club_alert(ACAD_A, 'party', jsonb_build_object('team_id', U8), 'Training is off tonight.'); exception when invalid_parameter_value then v_bad := v_bad + 1; end;
      v_j := public.preview_club_alert(ACAD_A, jsonb_build_object('team_id', U8));
      v_j2 := public.send_club_alert(ACAD_A, 'weather', jsonb_build_object('team_id', U8), 'Training is off tonight: the ground is closed.');
      begin select count(*) into v_n from public.club_alerts; exception when insufficient_privilege then v_n := 0; end;
      execute 'reset role';
      r6020 := case when v_refused = 6 and v_bad = 2 and v_t like '%names no child%' and v_n = 0
      and (v_j2 ->> 'people')::int > 0 and (v_j2 ->> 'people')::int = (select count(*) from public.notification_queue where kind = 'club_alert')
      and not exists (select 1 from public.notification_queue where kind = 'club_alert' and profile_id = MARCUS)
      and not exists (select 1 from public.notification_queue q where q.kind = 'club_alert' and not exists (select 1 from public.team_members tm where tm.team_id = U8 and tm.profile_id = q.profile_id))
      and not exists (select 1 from public.notification_queue q where q.kind = 'club_alert' and (not (q.payload ? 'brand') or q.title not like (select a.name from public.academies a where a.id = ACAD_A) || '%')) then 'PASS'
      else 'FAIL (refusals '||v_refused||' of 6, bad '||v_bad||' of 2; said '||coalesce(v_t,'nothing')||'; preview '||left(coalesce(v_j::text,'null'), 120)||'; sent '||left(coalesce(v_j2::text,'null'), 120)||'; queued '||(select count(*) from public.notification_queue where kind = 'club_alert')||')' end;
      execute 'reset role';
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then r6020 := 'FAIL (stopped: '||sqlerrm||')'; end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (6020,'an alert in the club''s name needs the club''s switch; a coach sends only to their own squad, a parent, another club and a stranger send nothing; it reaches only the affected squad''s people, carries the club''s name, and names no child (0602)', r6020);

    -- 6030
    v_refused := 0; v_bad := 0; v_j := null; v_j2 := null; v_j3 := null; v_n := 0; v_ch := null; v_ch2 := null; v_t := null;
    begin
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'potm_voting';
      delete from public.notification_queue where kind = 'potm_vote';
      insert into public.events (id, academy_id, team_id, type, title, starts_at, created_by) values (EV, ACAD_A, U8, 'match', 'rls probe part two', now() - interval '1 hour', COACH);
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true); execute 'set local role authenticated'; begin perform public.open_squad_vote(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role'; insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'potm_voting');
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true); execute 'set local role authenticated'; perform public.open_squad_vote(EV);
      execute 'reset role'; insert into public.potm_votes (academy_id, event_id, voter_id, player_id) values (ACAD_A, EV, PARENT, LEO);
      v_n := (select count(*) from public.notification_queue where kind = 'potm_vote' and (title ~* '\mLeo\M' or body ~* '\mLeo\M'));
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true); execute 'set local role authenticated'; v_j2 := public.potm_vote(EV);
      begin perform public.close_squad_vote(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end; begin perform public.open_squad_vote(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true); execute 'set local role authenticated'; begin perform public.potm_vote(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end; begin perform public.player_potm(LEO); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('role','anon')::text, true); execute 'set local role anon'; begin perform public.potm_vote(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true); execute 'set local role authenticated'; v_j := public.potm_vote(EV);
      v_j3 := public.close_squad_vote(EV);
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true); execute 'set local role authenticated'; v_t := public.player_potm(LEO)::text;
      execute 'reset role';
      -- A fourteen-year-old with their own login (0570: linked only in player_logins) cannot vote for themselves.
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'player_accounts') on conflict do nothing;
      insert into public.players (academy_id, team_id, full_name, dob) values (ACAD_A, U8, 'RLS Probe Teen', (current_date - interval '14 years')::date) returning id into v_ch;
      insert into public.player_logins (player_id, academy_id, email, invited_by, profile_id, status, decided_at, decided_by) values (v_ch, ACAD_A, 'teen.rls6030@example.com', PARENT, OUTSIDER, 'approved', now(), PARENT);
      begin insert into public.potm_votes (academy_id, event_id, voter_id, player_id) values (ACAD_A, EV, OUTSIDER, v_ch); exception when invalid_parameter_value then v_bad := v_bad + 1; end;
      insert into public.potm_votes (academy_id, event_id, voter_id, player_id) values (ACAD_A, EV, OUTSIDER, ZOE);
      r6030 := case when v_refused = 6 and v_bad = 1 and v_n = 0
      and (v_j2 ->> 'open')::boolean and v_j2 -> 'tally' = 'null'::jsonb and v_j2 ->> 'my_vote' = LEO::text
      and v_j -> 'tally' -> 0 ->> 'id' = LEO::text and (v_j -> 'tally' -> 0 ->> 'parents')::int = 1
      and v_j3 ->> 'winner' = LEO::text and v_t like '%' || EV::text || '%' then 'PASS'
      else 'FAIL (refusals '||v_refused||' of 6, self-vote refused '||v_bad||', notes naming a child '||v_n||'; a parent '||left(coalesce(v_j2::text,'null'), 160)||'; coach tally '||left(coalesce((v_j -> 'tally')::text,'null'), 120)||'; closed '||coalesce(v_j3::text,'null')||'; profile '||left(coalesce(v_t,'null'), 120)||')' end;
      execute 'reset role';
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then r6030 := 'FAIL (stopped: '||sqlerrm||')'; end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (6030,'the squad''s vote needs the club''s switch and is the coach''s to open and close; a voter never sees the count, nobody votes for themselves, the note names no child, the winner is on the profile; another club and a stranger read nothing (0603)', r6030);

    -- 6040
    v_refused := 0; v_bad := 0; v_j := null; v_j2 := null; v_j3 := null; v_n := 0; v_ch := null; v_ch2 := null; v_t := null;
    begin
      delete from public.academy_extras where academy_id = ACAD_A and feature in ('match_video', 'video_clips');
      insert into public.events (id, academy_id, team_id, type, title, starts_at, created_by) values (EV, ACAD_A, U8, 'match', 'rls probe part two', now() - interval '1 day', COACH);
      insert into public.event_ticker (academy_id, event_id, kind, created_by) values (ACAD_A, EV, 'kick_off', COACH), (ACAD_A, EV, 'goal_for', COACH);
      insert into public.event_videos (academy_id, event_id, kind, url, added_by) values (ACAD_A, EV, 'link', 'https://example.com/rls-part-two', COACH) returning id into v_ch;
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'match_video');
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true); execute 'set local role authenticated'; begin perform public.video_moments(v_ch); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role'; insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'video_clips');
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true); execute 'set local role authenticated'; perform public.set_video_timeline(v_ch, 60000);
      v_t := public.mark_video(v_ch, 90000, 'Great save', 'save') ->> 'id';
      begin perform public.mark_video(v_ch, 90000, 'x', 'tantrum'); exception when invalid_parameter_value then v_bad := v_bad + 1; end; begin perform public.set_video_timeline(v_ch, -5); exception when invalid_parameter_value then v_bad := v_bad + 1; end;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true); execute 'set local role authenticated'; v_j := public.video_moments(v_ch);
      begin perform public.mark_video(v_ch, 1000, 'mine', 'moment'); exception when insufficient_privilege then v_refused := v_refused + 1; end; begin perform public.set_video_timeline(v_ch, 0); exception when insufficient_privilege then v_refused := v_refused + 1; end; begin perform public.unmark_video(v_ch, v_t); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true); execute 'set local role authenticated'; begin perform public.video_moments(v_ch); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('role','anon')::text, true); execute 'set local role anon'; begin perform public.video_moments(v_ch); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true); execute 'set local role authenticated'; perform public.unmark_video(v_ch, v_t);
      v_j2 := public.video_moments(v_ch);
      execute 'reset role';
      r6040 := case when v_refused = 6 and v_bad = 2 and (v_j ->> 'coach')::boolean = false and (v_j ->> 'aligned')::boolean
      and (select count(*) from jsonb_array_elements(v_j -> 'clip_for')) = (select count(*) from public.player_guardians g join public.players pl on pl.id = g.player_id where g.profile_id = PARENT and pl.team_id = U8)
      and jsonb_array_length(v_j2 -> 'clip_for') = (select count(*) from public.players where team_id = U8)
      and exists (select 1 from jsonb_array_elements(v_j -> 'moments') m where m ->> 'source' = 'game' and m ->> 'kind' = 'goal_for' and (m ->> 'at_ms')::int = 52000)
      and exists (select 1 from jsonb_array_elements(v_j -> 'moments') m where m ->> 'source' = 'mark' and m ->> 'label' = 'Great save' and (m ->> 'at_ms')::int = 90000)
      and not exists (select 1 from jsonb_array_elements(v_j2 -> 'moments') m where m ->> 'source' = 'mark') then 'PASS'
      else 'FAIL (refusals '||v_refused||' of 6, bad '||v_bad||' of 2; a parent '||left(coalesce(v_j::text,'null'), 400)||')' end;
      execute 'reset role';
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then r6040 := 'FAIL (stopped: '||sqlerrm||')'; end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (6040,'the moments of a game on its video need both of the club''s switches; the coach places kick-off and marks, the squad''s people read the game''s taps on the video''s clock, a parent marks nothing; another club and a stranger read nothing (0604)', r6040);

    -- 6050
    v_refused := 0; v_bad := 0; v_j := null; v_j2 := null; v_j3 := null; v_n := 0; v_ch := null; v_ch2 := null; v_t := null;
    begin
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'match_kit';
      insert into public.events (id, academy_id, team_id, type, title, starts_at, created_by) values (EV, ACAD_A, U8, 'match', 'rls probe part two', now() + interval '2 days', COACH);
      insert into public.events (id, academy_id, team_id, type, title, starts_at, created_by) values ('00000000-0000-0000-0000-00000000ef61', ACAD_A, U8, 'training', 'rls probe part two', now() + interval '3 days', COACH);
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true); execute 'set local role authenticated'; begin perform public.event_kit(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true); execute 'set local role authenticated'; v_j3 := public.event_kit(EV);
      execute 'reset role'; insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'match_kit');
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true); execute 'set local role authenticated'; perform public.set_team_kits(U8, 'Blue shirt, white shorts', 'All white', null, 'Green');
      v_j := public.set_match_kit(EV, 'away', null, null, 'Bring both');
      begin perform public.set_match_kit(EV, 'pyjamas'); exception when invalid_parameter_value then v_bad := v_bad + 1; end; begin perform public.set_match_kit(EV, 'other', '  '); exception when invalid_parameter_value then v_bad := v_bad + 1; end; begin perform public.set_match_kit('00000000-0000-0000-0000-00000000ef61', 'home'); exception when invalid_parameter_value then v_bad := v_bad + 1; end;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true); execute 'set local role authenticated'; v_j2 := public.event_kit(EV);
      begin perform public.set_match_kit(EV, 'home'); exception when insufficient_privilege then v_refused := v_refused + 1; end; begin perform public.set_team_kits(U8, 'a', 'b'); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true); execute 'set local role authenticated'; begin perform public.event_kit(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('role','anon')::text, true); execute 'set local role anon'; begin perform public.event_kit(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role';
      insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, dedupe_key) values (ACAD_A, PARENT, 'event_reminder', 'Game tomorrow', 'Be there at 8.', '/calendar', jsonb_build_object('event_id', EV), 'rls-part-two-kit') returning body into v_t;
      r6050 := case when v_refused = 5 and v_bad = 3 and v_j3 is null
      and v_j -> 'kit' ->> 'field' = 'All white' and v_j2 -> 'kit' ->> 'field' = 'All white' and v_j2 -> 'kit' ->> 'keeper' = 'Green' and v_j2 -> 'kit' ->> 'note' = 'Bring both'
      and (v_j2 ->> 'can_set')::boolean = false and v_j2 -> 'team' = 'null'::jsonb and v_t = 'Be there at 8. Kit: All white.' then 'PASS'
      else 'FAIL (refusals '||v_refused||' of 5, bad '||v_bad||' of 3; switch off '||coalesce(v_j3::text,'null')||'; a parent '||left(coalesce(v_j2::text,'null'), 200)||'; reminder '||coalesce(v_t,'null')||')' end;
      execute 'reset role';
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then r6050 := 'FAIL (stopped: '||sqlerrm||')'; end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (6050,'a game''s kit needs the club''s switch and is the squad''s coach''s to set, for a game only; the squad''s families read it on the fixture and in the reminder''s words; another club and a stranger read nothing (0605)', r6050);

    -- 6060
    v_refused := 0; v_bad := 0; v_j := null; v_j2 := null; v_j3 := null; v_n := 0; v_ch := null; v_ch2 := null; v_t := null;
    begin
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'official_duties';
      delete from public.notification_queue where kind = 'official_duty';
      insert into public.events (id, academy_id, team_id, type, title, starts_at, created_by) values (EV, ACAD_A, U8, 'match', 'rls probe part two', now() + interval '2 days', COACH);
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true); execute 'set local role authenticated'; begin perform public.event_officials(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role'; insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'official_duties');
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true); execute 'set local role authenticated'; v_j := public.event_officials(EV);
      perform public.set_event_official(EV, 'concussion_spotter', PARENT);
      perform public.set_event_official(EV, 'referee', null, 'Pat Example');
      begin perform public.set_event_official(EV, 'concussion_spotter', OUTSIDER); exception when invalid_parameter_value then v_bad := v_bad + 1; end; begin perform public.set_event_official(EV, 'linesman', PARENT); exception when invalid_parameter_value then v_bad := v_bad + 1; end;
      begin perform public.decline_official_duty(EV, 'concussion_spotter'); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      begin select count(*) into v_n from public.event_officials; exception when insufficient_privilege then v_n := 0; end;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true); execute 'set local role authenticated'; v_j2 := public.my_official_duties(ACAD_A);
      begin perform public.event_officials(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end; begin perform public.set_event_official(EV, 'referee', null, 'Me'); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      perform public.decline_official_duty(EV, 'concussion_spotter');
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true); execute 'set local role authenticated'; begin perform public.event_officials(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      v_ok := jsonb_array_length(public.my_official_duties(ACAD_A)) = 0;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('role','anon')::text, true); execute 'set local role anon'; begin perform public.event_officials(EV); exception when insufficient_privilege then v_refused := v_refused + 1; end;
      execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',MARCUS,'role','authenticated')::text, true); execute 'set local role authenticated'; v_j3 := public.event_officials(EV);
      execute 'reset role';
      r6060 := case when v_refused = 6 and v_bad = 2 and v_n = 0 and v_ok
      and exists (select 1 from jsonb_array_elements(v_j -> 'adults') a where a ->> 'profile_id' = PARENT::text)
      and jsonb_array_length(v_j2) = 1 and v_j2 -> 0 ->> 'role' = 'concussion_spotter'
      and (v_j3 -> 'spotter' ->> 'declined')::boolean and v_j3 -> 'spotter' ->> 'profile_id' = PARENT::text and v_j3 -> 'referee' ->> 'name' = 'Pat Example'
      and (select count(*) from public.notification_queue where kind = 'official_duty' and profile_id = PARENT) = 1
      and (select count(*) from public.notification_queue where kind = 'official_duty' and profile_id = MARCUS and title like '%can''t do it') = 1
      and not exists (select 1 from public.notification_queue q where q.kind = 'official_duty' and exists (select 1 from public.players pl where pl.team_id = U8 and (q.title || ' ' || q.body) ~* ('\m' || split_part(pl.full_name, ' ', 1) || '\M'))) then 'PASS'
      else 'FAIL (refusals '||v_refused||' of 6, bad '||v_bad||' of 2, rows read '||v_n||'; mine '||left(coalesce(v_j2::text,'null'), 160)||'; after '||left(coalesce(v_j3::text,'null'), 300)||'; notes '||(select count(*) from public.notification_queue where kind = 'official_duty')||')' end;
      execute 'reset role';
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then r6060 := 'FAIL (stopped: '||sqlerrm||')'; end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    insert into rls_results values (6060,'a game''s officials need the club''s switch and are shown to the team''s management, never a family; the spotter is one of the squad''s adults, is told without a child''s name, sees their own duty and can say they cannot; the table answers no browser; another club and a stranger read nothing (0606)', r6060);
  end;

  -- hiro item 3 (0346): the founder's first team and its link. Everything here is rolled back.
  declare
    r3460 text; r3461 text;
    s_club uuid; s_a jsonb; s_b jsonb; s_refused integer := 0; s_n integer; s_league uuid;
  begin
    begin
      select count(*) into s_n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
       where ns.nspname = 'public' and p.proname in ('start_first_team', 'start_timing') and has_function_privilege('anon', p.oid, 'execute');
      -- 3460: only the founding owner. A parent of the club, and another club's person, are refused.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.start_first_team(ACAD_A, 'RLS First', 'U9'); exception when insufficient_privilege then s_refused := s_refused + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.start_first_team(ACAD_A, 'RLS First', 'U9'); exception when insufficient_privilege then s_refused := s_refused + 1; end;
      s_refused := s_refused + (public.start_timing(ACAD_A) is null)::int;
      execute 'reset role';
      r3460 := case when s_refused = 3 and s_n = 0 then 'PASS' else 'FAIL (refusals '||s_refused||' of 3; open to a stranger '||s_n||')' end;

      -- 3461: a brand-new club's founder — on a password alone, before two-step — makes ONE team and its link; again is the same team.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      s_club := public.create_academy('RLS Probe Start FC', 'club');
      s_a := public.start_first_team(s_club, 'RLS First', 'U9');
      s_b := public.start_first_team(s_club, 'RLS Second', 'U10');
      s_league := public.create_academy('RLS Probe Start League', 'league');
      begin perform public.start_first_team(s_league, 'RLS Nope', 'U9'); s_refused := 99; exception when others then null; end;
      execute 'reset role';
      r3461 := case when (s_a->>'made')::boolean and s_a->>'token' is not null and char_length(s_a->>'code') = 6
                         and s_b->>'team_id' = s_a->>'team_id' and not (s_b->>'made')::boolean and s_b->>'token' = s_a->>'token'
                         and (select count(*) from public.teams where academy_id = s_club) = 1
                         and (select first_link_at is not null from public.academies where id = s_club)
                         and (select count(*) from public.teams where academy_id = s_league) = 0 and s_refused = 3 then 'PASS'
                    else 'FAIL (first '||left(coalesce(s_a::text,'null'), 120)||'; again '||left(coalesce(s_b::text,'null'), 120)||'; refused '||s_refused||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r3461 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    r3460 := coalesce(r3460, 'FAIL (not reached)'); r3461 := coalesce(r3461, 'FAIL (not reached)');
    insert into rls_results values (3460,'the first-team step answers only the club''s founding owner; a parent, another club and a stranger are refused (0346)', r3460);
    insert into rls_results values (3461,'a new club''s founder makes one team and its join link in one call before two-step; again returns the same team and link; a league makes none (0346)', r3461);
  end;

  -- hiro item 5 (0352): which clubs opened a notice, and the nudge. Everything here is rolled back.
  declare
    r3520 text; r3521 text; r3522 text;
    n_comp uuid; n_chan uuid; n_msg uuid; n_a jsonb; n_b jsonb; n_c jsonb; n_d jsonb; n_ok boolean; n_n integer; n_heads integer; n_q integer; n_refused integer := 0; n_closed integer := 0; n_body text;
  begin
    begin
      select count(*) into n_n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
       where ns.nspname = 'public' and p.proname in ('notice_clubs_seen', 'nudge_notice_clubs') and has_function_privilege('anon', p.oid, 'execute');
      insert into public.competitions (organiser_id, name, type, season, status, mode, visibility, created_by)
      values (ACAD_A, 'RLS Probe Nudge Cup', 'season', '2099', 'active', 'managed', 'participants', COACH) returning id into n_comp;
      insert into public.competition_clubs (competition_id, academy_id, status) values (n_comp, ACAD_B, 'active');
      select id into n_chan from public.channels where competition_id = n_comp and type = 'notices';
      insert into public.messages (academy_id, channel_id, sender_id, body, audience)
      values (ACAD_A, n_chan, COACH, 'RLS probe: grounds closed, SECRET-WORDS', 'club_staff') returning id into n_msg;
      update public.messages set created_at = now() - interval '5 minutes' where id = n_msg;
      delete from public.notice_reads where channel_id = n_chan;

      -- 3520: closed table; nothing without the switch; nothing for anybody but the league.
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'notice_nudge';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      n_ok := public.notice_clubs_seen(n_chan, array[n_msg]) = '[]'::jsonb;
      begin perform public.nudge_notice_clubs(n_msg); exception when insufficient_privilege then n_refused := n_refused + 1; end;
      begin perform 1 from public.notice_nudges limit 1; exception when insufficient_privilege then n_closed := n_closed + 1; end;
      execute 'reset role';
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'notice_nudge') on conflict do nothing;
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      n_ok := n_ok and public.notice_clubs_seen(n_chan, array[n_msg]) = '[]'::jsonb;
      begin perform public.nudge_notice_clubs(n_msg); exception when insufficient_privilege then n_refused := n_refused + 1; end;
      execute 'reset role';
      r3520 := case when n_ok and n_refused = 2 and n_closed = 1 and n_n = 0 then 'PASS'
                    else 'FAIL (empty for the wrong people '||coalesce(n_ok::text,'null')||'; refusals '||n_refused||' of 2; table closed '||n_closed||'; anon '||n_n||')' end;

      -- 3521: the league sees 0 of 1 clubs and the club's NAME; one tap nudges that club's heads once, in words that are not the notice's.
      select count(*) into n_heads from public.academy_members where academy_id = ACAD_B and status = 'active' and role in ('owner', 'admin');
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      n_a := public.notice_clubs_seen(n_chan, array[n_msg]) -> 0;
      n_b := public.nudge_notice_clubs(n_msg);
      n_c := public.nudge_notice_clubs(n_msg);
      execute 'reset role';
      select count(*), string_agg(q.title || ' ' || coalesce(q.body, ''), ' | ') into n_q, n_body from public.notification_queue q
       where q.payload->>'notice_message_id' = n_msg::text and q.kind = 'announcement_repeat' and q.academy_id = ACAD_B;
      r3521 := case when (n_a->>'seen')::int = 0 and (n_a->>'total')::int = 1 and n_a->'waiting'->>0 = (select name from public.academies where id = ACAD_B)
                         and n_a::text !~* 'profile|@' and (n_b->>'clubs')::int = 1 and (n_b->>'people')::int = n_heads and n_heads >= 1
                         and (n_c->>'clubs')::int = 0 and (n_c->>'already_today')::int = 1 and n_q = n_heads
                         and n_body not like '%SECRET-WORDS%' then 'PASS'
                    else 'FAIL (seen '||left(coalesce(n_a::text,'null'), 160)||'; nudge '||coalesce(n_b::text,'null')||'; again '||coalesce(n_c::text,'null')||'; queued '||coalesce(n_q::text,'null')||' for '||n_heads||' heads: '||left(coalesce(n_body,'null'), 120)||')' end;

      -- 3522: once somebody who runs that club has read the channel, the club has opened it and is not nudged.
      delete from public.notice_nudges where message_id = n_msg;
      insert into public.notice_reads (channel_id, profile_id, last_read_at)
      select n_chan, am.profile_id, now() from public.academy_members am
       where am.academy_id = ACAD_B and am.status = 'active' and am.role in ('owner', 'admin', 'coach') limit 1;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      n_a := public.notice_clubs_seen(n_chan, array[n_msg]) -> 0;
      n_d := public.nudge_notice_clubs(n_msg);
      execute 'reset role';
      r3522 := case when (n_a->>'seen')::int = 1 and jsonb_array_length(n_a->'waiting') = 0 and (n_d->>'clubs')::int = 0 and (n_d->>'people')::int = 0 then 'PASS'
                    else 'FAIL ('||left(coalesce(n_a::text,'null'), 160)||'; nudge '||coalesce(n_d::text,'null')||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r3522 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    r3520 := coalesce(r3520, 'FAIL (not reached)'); r3521 := coalesce(r3521, 'FAIL (not reached)'); r3522 := coalesce(r3522, 'FAIL (not reached)');
    insert into rls_results values (3520,'the notice-nudge log is closed to every browser; without the switch, and to anybody but the league, no club is listed and nobody is nudged (0352)', r3520);
    insert into rls_results values (3521,'the league sees how many entered clubs opened a notice and which have not, by club and never by person; one tap nudges that club''s heads once a day, without the notice''s words (0352)', r3521);
    insert into rls_results values (3522,'a club whose staff have read the channel has opened the notice and is never nudged (0352)', r3522);
  end;

  -- hiro item 6 (0355): one member record on every path. Everything here is rolled back.
  declare
    r3550 text; r3551 text; r3552 text;
    U8T constant uuid := '00000000-0000-0000-0000-0000000d0008';
    m_kid uuid; m_kid2 uuid; m_j jsonb; m_j2 jsonb; m_ok boolean; m_n integer; m_refused integer := 0; m_closed integer := 0; m_chat integer; m_gaps jsonb;
  begin
    begin
      select count(*) into m_n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
       where ns.nspname = 'public' and p.proname in ('import_guardians', 'member_record_gaps') and has_function_privilege('anon', p.oid, 'execute');
      -- 3550: a parent linked to a child on a squad, whatever wrote the link, is a member, in the squad and in its chat.
      delete from public.team_members where profile_id = OUTSIDER and academy_id = ACAD_A;
      delete from public.academy_members where profile_id = OUTSIDER and academy_id = ACAD_A;
      insert into public.players (academy_id, team_id, full_name, dob) values (ACAD_A, null, 'Rls Probe Record', current_date - interval '9 years') returning id into m_kid;
      insert into public.player_guardians (academy_id, player_id, profile_id, relationship) values (ACAD_A, m_kid, OUTSIDER, 'parent');
      m_ok := exists (select 1 from public.academy_members where academy_id = ACAD_A and profile_id = OUTSIDER and status = 'active' and role = 'parent')
              and not exists (select 1 from public.team_members where team_id = U8T and profile_id = OUTSIDER);
      update public.players set team_id = U8T where id = m_kid;            -- the squad comes second (an accepted offer)
      select count(*) into m_chat from public.channel_members cm join public.channels c on c.id = cm.channel_id
       where c.team_id = U8T and cm.profile_id = OUTSIDER;
      r3550 := case when m_ok and exists (select 1 from public.team_members where team_id = U8T and profile_id = OUTSIDER and role = 'parent') and m_chat >= 1 then 'PASS'
                    else 'FAIL (member before the squad '||coalesce(m_ok::text,'null')||'; in the squad '||exists (select 1 from public.team_members where team_id = U8T and profile_id = OUTSIDER)::text||'; chats '||m_chat||')' end;

      -- 3551: a person the club REMOVED is not put back; an adult who becomes a member later is caught then.
      delete from public.team_members where profile_id = OUTSIDER and academy_id = ACAD_A;
      update public.academy_members set status = 'removed' where academy_id = ACAD_A and profile_id = OUTSIDER;
      update public.players set team_id = null where id = m_kid;
      update public.players set team_id = U8T where id = m_kid;
      m_ok := not exists (select 1 from public.team_members where team_id = U8T and profile_id = OUTSIDER)
              and (select status = 'removed' from public.academy_members where academy_id = ACAD_A and profile_id = OUTSIDER);
      update public.academy_members set status = 'active' where academy_id = ACAD_A and profile_id = OUTSIDER;
      r3551 := case when m_ok and exists (select 1 from public.team_members where team_id = U8T and profile_id = OUTSIDER) then 'PASS'
                    else 'FAIL (left alone while removed '||coalesce(m_ok::text,'null')||'; caught on becoming a member '||exists (select 1 from public.team_members where team_id = U8T and profile_id = OUTSIDER)::text||')' end;

      -- 3552: parents from a file. Closed table; a parent cannot import; an unproved address waits and is linked the moment an account proves it; a mobile links nobody.
      insert into public.players (academy_id, team_id, full_name, dob) values (ACAD_A, U8T, 'Rls Probe Filed', current_date - interval '8 years') returning id into m_kid2;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.import_guardians(ACAD_A, '[]'::jsonb); exception when insufficient_privilege then m_refused := m_refused + 1; end;
      m_refused := m_refused + (public.member_record_gaps(ACAD_A) is null)::int;
      begin perform 1 from public.family_invites limit 1; exception when insufficient_privilege then m_closed := m_closed + 1; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      m_j := public.import_guardians(ACAD_A, jsonb_build_array(
        jsonb_build_object('full_name', 'Rls Probe Filed', 'dob', (current_date - interval '8 years')::date, 'guardian_email', 'Rls.Probe.Parent@Example.org', 'guardian_name', 'Rls Parent', 'guardian_phone', '0400 000 000'),
        jsonb_build_object('full_name', 'Rls Probe Nobody', 'dob', '2016-01-01', 'guardian_email', 'x@example.org'),
        jsonb_build_object('full_name', 'Rls Probe Filed', 'dob', (current_date - interval '8 years')::date, 'guardian_email', 'not an address')));
      m_gaps := public.member_record_gaps(ACAD_A);
      execute 'reset role';
      m_ok := (m_j->>'waiting')::int = 1 and (m_j->>'linked')::int = 0 and jsonb_array_length(m_j->'skipped') = 2
              and not exists (select 1 from public.player_guardians where player_id = m_kid2)
              and (m_gaps->>'waiting')::int >= 1
              and exists (select 1 from jsonb_array_elements(m_gaps->'gaps') g where g->>'player_id' = m_kid2::text and g->'missing' ? 'no_family');
      -- Another person (not in this club) proves the address (a verified contact address): the waiting line becomes a family link, a membership and a squad place.
      delete from public.team_members where profile_id = OUTSIDER and academy_id = ACAD_A;
      delete from public.academy_members where profile_id = OUTSIDER and academy_id = ACAD_A;
      delete from public.account_emails where profile_id = OUTSIDER;
      insert into public.account_emails (profile_id, email, verified_at) values (OUTSIDER, 'rls.probe.parent@example.org', now());
      r3552 := case when m_ok and m_refused = 2 and m_closed = 1 and m_n = 0
                         and exists (select 1 from public.player_guardians where player_id = m_kid2 and profile_id = OUTSIDER)
                         and exists (select 1 from public.academy_members where academy_id = ACAD_A and profile_id = OUTSIDER and status = 'active')
                         and exists (select 1 from public.team_members where team_id = U8T and profile_id = OUTSIDER)
                         and (select linked_profile = OUTSIDER from public.family_invites where player_id = m_kid2) then 'PASS'
                    else 'FAIL (the file '||left(coalesce(m_j::text,'null'), 200)||'; before proving '||coalesce(m_ok::text,'null')||'; refusals '||m_refused||' of 2; closed '||m_closed||'; anon '||m_n
                         ||'; linked '||exists (select 1 from public.player_guardians where player_id = m_kid2 and profile_id = OUTSIDER)::text||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r3552 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    r3550 := coalesce(r3550, 'FAIL (not reached)'); r3551 := coalesce(r3551, 'FAIL (not reached)'); r3552 := coalesce(r3552, 'FAIL (not reached)');
    insert into rls_results values (3550,'a parent linked to a child becomes a member of the club, and when the child is put on a squad is in the squad and its chat — whatever path wrote the rows (0355)', r3550);
    insert into rls_results values (3551,'a person the club removed is never put back by a squad change; an adult who becomes a member later joins their child''s squad then (0355)', r3551);
    insert into rls_results values (3552,'parents from a club''s file: only owners, admins and the Registrar; the table is closed; an address nobody has proved waits and links nobody, and is linked the moment an account proves it (0355)', r3552);
  end;

  -- hiro item 7 (0358): the member profile. Everything here is rolled back.
  declare
    r3580 text; r3581 text; r3582 text;
    LEO constant uuid := '00000000-0000-0000-0000-0000000e0001';
    U8T constant uuid := '00000000-0000-0000-0000-0000000d0008';
    p_other uuid; p_j jsonb; p_f jsonb; p_ok boolean; p_n integer; p_refused integer := 0; p_closed integer := 0;
  begin
    begin
      select count(*) into p_n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
       where ns.nspname = 'public' and p.proname in ('player_profile', 'set_player_profile', 'set_player_injury', 'squad_profiles') and has_function_privilege('anon', p.oid, 'execute');
      select id into p_other from public.players where team_id = U8T and id <> LEO order by full_name limit 1;
      -- 3580: nothing without the switch; the table is closed; another club gets nothing and changes nothing.
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'player_profile';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      p_ok := public.player_profile(LEO) is null and public.squad_profiles(U8T) is null;
      begin perform public.set_player_profile(LEO, '{"position":"forward"}'); exception when insufficient_privilege then p_refused := p_refused + 1; end;
      begin perform 1 from public.player_profiles limit 1; exception when insufficient_privilege then p_closed := p_closed + 1; end;
      execute 'reset role';
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'player_profile') on conflict do nothing;
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      p_ok := p_ok and public.player_profile(LEO) is null and public.squad_profiles(U8T) is null;
      begin perform public.set_player_injury(LEO, true, 'x'); exception when insufficient_privilege then p_refused := p_refused + 1; end;
      execute 'reset role';
      r3580 := case when p_ok and p_refused = 2 and p_closed = 1 and p_n = 0 then 'PASS'
                    else 'FAIL (nothing '||coalesce(p_ok::text,'null')||'; refusals '||p_refused||' of 2; closed '||p_closed||'; anon '||p_n||')' end;

      -- 3581: the coach sets position, the armband and a status; one captain a squad; a nonsense value is refused.
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      perform public.set_player_profile(p_other, '{"captaincy":"captain"}');
      p_j := public.set_player_profile(LEO, '{"position":"midfielder","captaincy":"captain","development_status":"confident"}');
      begin perform public.set_player_profile(LEO, '{"position":"sweeper"}'); p_refused := 99; exception when others then null; end;
      execute 'reset role';
      r3581 := case when p_j->>'position' = 'midfielder' and p_j->>'captaincy' = 'captain' and p_j->>'development_status' = 'confident' and (p_j->>'can_edit')::boolean
                         and (select captaincy is null from public.player_profiles where player_id = p_other)
                         and jsonb_typeof(p_j->'seasons') = 'array' and p_j ? 'attendance' and p_refused = 2 then 'PASS'
                    else 'FAIL ('||left(coalesce(p_j::text,'null'), 260)||'; refused '||p_refused||')' end;

      -- 3582: the family reads the profile WITHOUT the coach's status, cannot change the coach's part, and may say injured — which the coach then sees.
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      p_f := public.player_profile(LEO);
      begin perform public.set_player_profile(LEO, '{"captaincy":null}'); exception when insufficient_privilege then p_refused := p_refused + 1; end;
      p_ok := public.squad_profiles(U8T) is null;
      perform public.set_player_injury(LEO, true, 'RLS probe ankle', current_date + 14);
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      p_j := public.player_profile(LEO);
      execute 'reset role';
      r3582 := case when p_f is not null and not (p_f ? 'development_status') and p_f::text not like '%confident%' and not (p_f->>'can_edit')::boolean
                         and p_f->>'captaincy' = 'captain' and p_refused = 3 and p_ok
                         and p_j->'injured'->>'note' = 'RLS probe ankle' and p_j->'injured'->>'back_about' = (current_date + 14)::text
                         and (select count(*) from public.notification_queue where created_at > now() - interval '1 minute' and (title || coalesce(body, '')) like '%ankle%') = 0 then 'PASS'
                    else 'FAIL (the family '||left(coalesce(p_f::text,'null'), 200)||'; refused '||p_refused||'; the coach '||left(coalesce((p_j->'injured')::text,'null'), 120)||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r3582 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    r3580 := coalesce(r3580, 'FAIL (not reached)'); r3581 := coalesce(r3581, 'FAIL (not reached)'); r3582 := coalesce(r3582, 'FAIL (not reached)');
    insert into rls_results values (3580,'a player''s profile is closed to every browser, answers nothing without its switch, and nothing to another club or a stranger (0358)', r3580);
    insert into rls_results values (3581,'the coach sets position, the armband and a development status; one captain a squad; a value outside the choices is refused (0358)', r3581);
    insert into rls_results values (3582,'a family reads its child''s profile without the coach''s development status, cannot change the coach''s part, and may mark the child injured — informational, seen by the coach, with nobody notified (0358)', r3582);
  end;

  -- hiro item 14 (0379): every roster of the club in one place. Everything here is rolled back.
  declare
    r3790 text; r3791 text;
    U8T constant uuid := '00000000-0000-0000-0000-0000000d0008';
    o_ev uuid; o_job uuid; o_j jsonb; o_row jsonb; o_ok boolean; o_n integer; o_name text;
  begin
    begin
      select count(*) into o_n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
       where ns.nspname = 'public' and p.proname = 'club_rosters' and has_function_privilege('anon', p.oid, 'execute');
      -- 3790: nothing without the switch; nothing for a parent or another club.
      delete from public.academy_extras where academy_id = ACAD_A and feature = 'rosters';
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      o_ok := public.club_rosters(ACAD_A) is null;
      execute 'reset role';
      insert into public.academy_extras (academy_id, feature) values (ACAD_A, 'rosters') on conflict do nothing;
      perform set_config('request.jwt.claims', json_build_object('sub',PARENT,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      o_ok := o_ok and public.club_rosters(ACAD_A) is null;
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub',OUTSIDER,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      o_ok := o_ok and public.club_rosters(ACAD_A) is null;
      execute 'reset role';
      r3790 := case when o_ok and o_n = 0 then 'PASS' else 'FAIL (nothing for the wrong people '||coalesce(o_ok::text,'null')||'; anon '||o_n||')' end;

      -- 3791: a job on a coming game with one of two spots taken is there by day, with who is on it, and in the year's tally.
      insert into public.events (academy_id, team_id, type, title, starts_at, created_by)
      values (ACAD_A, U8T, 'match', 'RLS probe roster game', now() + interval '6 days', COACH) returning id into o_ev;
      insert into public.event_jobs (academy_id, event_id, title, spots, created_by) values (ACAD_A, o_ev, 'RLS probe canteen', 2, COACH) returning id into o_job;
      insert into public.event_job_helpers (job_id, academy_id, profile_id) values (o_job, ACAD_A, PARENT);
      select full_name into o_name from public.profiles where id = PARENT;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      o_j := public.club_rosters(ACAD_A);
      execute 'reset role';
      select e into o_row from jsonb_array_elements(o_j->'events') e where e->>'event_id' = o_ev::text;
      r3791 := case when o_row is not null and o_row->'jobs'->0->>'title' = 'RLS probe canteen' and (o_row->'jobs'->0->>'spots')::int = 2
                         and o_row->'jobs'->0->'helpers'->>0 = o_name
                         and exists (select 1 from jsonb_array_elements(o_j->'helpers') h where h->>'name' = o_name and (h->>'coming')::int >= 1)
                         and (o_j->>'families_yet_to_help')::int >= 0 and jsonb_typeof(o_j->'teams') = 'array' then 'PASS'
                    else 'FAIL ('||left(coalesce(o_row::text,'null'), 260)||')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r3791 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    r3790 := coalesce(r3790, 'FAIL (not reached)'); r3791 := coalesce(r3791, 'FAIL (not reached)');
    insert into rls_results values (3790,'the club-wide rosters answer nothing without the rosters switch, and never to a parent, another club or a stranger (0379)', r3790);
    insert into rls_results values (3791,'the people who run the club see every job by day with who is on it, and who has done what this year (0379)', r3791);
  end;

  -- 0607: a family link taken away takes what it made. Everything here is rolled back.
  declare
    r6070 text; r6071 text; r6072 text;
    U8T constant uuid := '00000000-0000-0000-0000-0000000d0008';
    f_k1 uuid; f_k2 uuid; f_other uuid; f_ok boolean; f_seats integer; f_seats_after integer; f_note text := '';
  begin
    begin
      select id into f_other from public.teams where academy_id = ACAD_A and status = 'active' and id <> U8T order by created_at limit 1;
      delete from public.channel_members where profile_id = OUTSIDER and academy_id = ACAD_A;
      delete from public.team_members where profile_id = OUTSIDER and academy_id = ACAD_A;
      delete from public.academy_members where profile_id = OUTSIDER and academy_id = ACAD_A;
      insert into public.players (academy_id, team_id, full_name, dob) values (ACAD_A, U8T, 'Rls Probe Unlink One', current_date - interval '8 years') returning id into f_k1;
      insert into public.players (academy_id, team_id, full_name, dob) values (ACAD_A, U8T, 'Rls Probe Unlink Two', current_date - interval '8 years') returning id into f_k2;

      -- 6070: link → a marked member with seats; two children, one unlinked → stays; the last unlinked → gone, seats and all; linked again → settled again.
      insert into public.player_guardians (academy_id, player_id, profile_id, relationship) values (ACAD_A, f_k1, OUTSIDER, 'parent'), (ACAD_A, f_k2, OUTSIDER, 'parent');
      select count(*) into f_seats from public.channel_members where profile_id = OUTSIDER and academy_id = ACAD_A;
      f_ok := (select via_family from public.academy_members where academy_id = ACAD_A and profile_id = OUTSIDER)
              and (select via_family from public.team_members where team_id = U8T and profile_id = OUTSIDER) and f_seats >= 1;
      if not f_ok then f_note := f_note || ' not marked or no seat;'; end if;
      delete from public.player_guardians where player_id = f_k1 and profile_id = OUTSIDER;
      if not exists (select 1 from public.team_members where team_id = U8T and profile_id = OUTSIDER)
         or not exists (select 1 from public.academy_members where academy_id = ACAD_A and profile_id = OUTSIDER and status = 'active') then
        f_ok := false; f_note := f_note || ' went with a sibling still linked;';
      end if;
      delete from public.player_guardians where player_id = f_k2 and profile_id = OUTSIDER;
      select count(*) into f_seats_after from public.channel_members where profile_id = OUTSIDER and academy_id = ACAD_A;
      if exists (select 1 from public.team_members where profile_id = OUTSIDER and academy_id = ACAD_A)
         or exists (select 1 from public.academy_members where academy_id = ACAD_A and profile_id = OUTSIDER) or f_seats_after <> 0 then
        f_ok := false; f_note := f_note || ' left behind after the last link (seats ' || f_seats_after || ');';
      end if;
      insert into public.player_guardians (academy_id, player_id, profile_id, relationship) values (ACAD_A, f_k1, OUTSIDER, 'parent');
      if not exists (select 1 from public.team_members where team_id = U8T and profile_id = OUTSIDER and via_family)
         or not exists (select 1 from public.academy_members where academy_id = ACAD_A and profile_id = OUTSIDER and status = 'active' and via_family) then
        f_ok := false; f_note := f_note || ' not settled again on re-link;';
      end if;
      r6070 := case when f_ok then 'PASS' else 'FAIL (' || f_note || ')' end;

      -- 6071: the child moves squad → the old squad's place goes, the new one's is made, the club stays; the child is deleted → everything goes.
      f_ok := true; f_note := '';
      update public.players set team_id = f_other where id = f_k1;
      if exists (select 1 from public.team_members where team_id = U8T and profile_id = OUTSIDER)
         or not exists (select 1 from public.team_members where team_id = f_other and profile_id = OUTSIDER and via_family)
         or not exists (select 1 from public.academy_members where academy_id = ACAD_A and profile_id = OUTSIDER) then
        f_ok := false; f_note := f_note || ' a squad move;';
      end if;
      delete from public.players where id = f_k1;
      if exists (select 1 from public.team_members where profile_id = OUTSIDER and academy_id = ACAD_A)
         or exists (select 1 from public.academy_members where academy_id = ACAD_A and profile_id = OUTSIDER)
         or exists (select 1 from public.channel_members where profile_id = OUTSIDER and academy_id = ACAD_A) then
        f_ok := false; f_note := f_note || ' a deleted child;';
      end if;
      r6071 := case when f_ok and f_other is not null then 'PASS' else 'FAIL (' || f_note || ')' end;

      -- 6072: never touched — a membership held in its own right (made before the link; given a hat after; a place given by the club),
      -- an existing demo parent's unmarked rows, and a person the club removed.
      f_ok := true; f_note := '';
      insert into public.academy_members (academy_id, profile_id, role, status) values (ACAD_A, OUTSIDER, 'parent', 'active');     -- joined some other way
      insert into public.player_guardians (academy_id, player_id, profile_id, relationship) values (ACAD_A, f_k2, OUTSIDER, 'parent');
      delete from public.player_guardians where player_id = f_k2 and profile_id = OUTSIDER;
      if not exists (select 1 from public.academy_members where academy_id = ACAD_A and profile_id = OUTSIDER and status = 'active' and not via_family) then
        f_ok := false; f_note := f_note || ' a member who joined another way;';
      end if;
      if exists (select 1 from public.team_members where team_id = U8T and profile_id = OUTSIDER) then
        f_ok := false; f_note := f_note || ' their family-made squad place stayed;';
      end if;
      -- family-made, then put in the squad by the club (an insert that meets the row), then a committee role: both keep them.
      delete from public.academy_members where academy_id = ACAD_A and profile_id = OUTSIDER;
      insert into public.player_guardians (academy_id, player_id, profile_id, relationship) values (ACAD_A, f_k2, OUTSIDER, 'parent');
      insert into public.team_members (academy_id, team_id, profile_id, role) values (ACAD_A, U8T, OUTSIDER, 'parent') on conflict (team_id, profile_id) do nothing;
      delete from public.player_guardians where player_id = f_k2 and profile_id = OUTSIDER;
      if not exists (select 1 from public.team_members where team_id = U8T and profile_id = OUTSIDER and not via_family)
         or not exists (select 1 from public.academy_members where academy_id = ACAD_A and profile_id = OUTSIDER and status = 'active') then
        f_ok := false; f_note := f_note || ' a place the club gave;';
      end if;
      -- the demo parent's own rows were made before 0607: unmarked, and an unlink leaves them.
      if exists (select 1 from public.academy_members where academy_id = ACAD_A and profile_id = PARENT and via_family)
         or exists (select 1 from public.team_members where academy_id = ACAD_A and via_family and profile_id <> OUTSIDER) then
        f_ok := false; f_note := f_note || ' an existing row is marked;';
      end if;
      -- a person the club removed stays removed, and is not deleted.
      delete from public.team_members where profile_id = OUTSIDER and academy_id = ACAD_A;
      delete from public.academy_members where academy_id = ACAD_A and profile_id = OUTSIDER;
      insert into public.player_guardians (academy_id, player_id, profile_id, relationship) values (ACAD_A, f_k2, OUTSIDER, 'parent');
      update public.academy_members set status = 'removed' where academy_id = ACAD_A and profile_id = OUTSIDER;
      delete from public.player_guardians where player_id = f_k2 and profile_id = OUTSIDER;
      if not exists (select 1 from public.academy_members where academy_id = ACAD_A and profile_id = OUTSIDER and status = 'removed') then
        f_ok := false; f_note := f_note || ' a person the club removed;';
      end if;
      perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
      execute 'set local role authenticated';
      begin perform public.claim_membership(ACAD_A, OUTSIDER); f_ok := false; f_note := f_note || ' claim_membership open to a browser;'; exception when insufficient_privilege then null; end;
      execute 'reset role';
      r6072 := case when f_ok then 'PASS' else 'FAIL (' || f_note || ')' end;
      raise exception 'rolled back on purpose' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> 'rolled back on purpose' then
        r6072 := 'FAIL (stopped: '||sqlerrm||')';
      end if;
    end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub',COACH,'role','authenticated')::text, true);
    r6070 := coalesce(r6070, 'FAIL (not reached)'); r6071 := coalesce(r6071, 'FAIL (not reached)'); r6072 := coalesce(r6072, 'FAIL (not reached)');
    insert into rls_results values (6070,'a family link makes a marked membership with its chat seats; with two children, unlinking one changes nothing; unlinking the last takes the squad place, the club membership and every seat; linking again settles them again (0607)', r6070);
    insert into rls_results values (6071,'a child who moves squad takes the family''s place in the old squad with them and the club membership stays; a deleted child takes everything its link made (0607)', r6071);
    insert into rls_results values (6072,'never touched by an unlink: a membership held in its own right, a place the club gave, every row made before 0607, and a person the club removed; no browser can clear the marker (0607)', r6072);
  end;

  -- 0609. A knock today is today where the club is (not the database's UTC day).
  insert into rls_results values (6090,'record_concussion measures "not after today" by the club''s own day, so a knock on a Sydney morning can be recorded that morning (0609)',
    case when pg_get_functiondef('public.record_concussion(uuid,date,text)'::regprocedure) ilike '%at time zone%a.timezone%'
          and pg_get_functiondef('public.record_concussion(uuid,date,text)'::regprocedure) not ilike '%p_occurred_on > current_date%'
         then 'PASS' else 'FAIL (still the database''s day)' end);

  -- 0610. A move counts the parents who joined, not the change in the total.
  insert into rls_results values (6100,'move_players counts the squad memberships that are new after a move, so a parent who leaves the old squad and joins the new one is still counted as joined (0610)',
    case when pg_get_functiondef('public.move_players(uuid,jsonb)'::regprocedure) ilike '%<> all (v_before)%'
          and not has_function_privilege('anon', 'public.move_players(uuid,jsonb)', 'execute')
         then 'PASS' else 'FAIL' end);

  if v_lent_spl then
    delete from public.academy_members where academy_id = '00000000-0000-0000-0000-0000000a0003' and profile_id = COACH;
  end if;
  delete from public.academy_extras x using rls_extras_lent l where x.academy_id = l.academy_id and x.feature = l.feature;
  delete from public.registration_requests where child_name in ('RLS Probe Child', 'Direct');
  delete from public.staff_clearances where number in ('RLSPROBE', 'SELF');
  delete from public.message_reports where note in ('rls probe', 'direct insert');
  delete from public.safeguarding_officers where academy_id = ACAD_A and profile_id = PARENT;

  -- Leave the database as we found it, so the suite can be run repeatedly.
  -- Without this the pending-invite unique index makes check 21 fail on a
  -- second run, which would look like a policy regression and isn't one.
  delete from public.invites where phone in ('+61400009001', '+61400009002');
  delete from public.messages where body in ('a reply', 'blocked by hosts_only', 'new thread');
  delete from public.message_reactions where emoji = '🎉';
end $$;

select * from rls_results order by n;
select case when exists (select 1 from rls_results where result like 'FAIL%')
            then 'SOME CHECKS FAILED' else 'ALL CHECKS PASSED' end as verdict;
