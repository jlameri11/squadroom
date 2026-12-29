-- 0363: the offer board, and a group made offers in one go.
--
-- hiro item 8 (Joey, 20 Dec 2026), behind the `offers` switch.
--
-- ONE ACTION FOR MANY. trial_bulk takes the trialists the club ticked (or a
-- whole pencilled team) and does one of five things to all of them: invite
-- to a session, confirm, tell them it is a no, offer places, remind the
-- undecided. Each writes where the trialist is up to and queues ONE message
-- per parent in the app — which NEVER NAMES THE CHILD, because it is shown
-- as a push on a lock screen. It hands back who was told, so the club's
-- server can send each parent the club's own email (0361's templates),
-- which goes to the child's own parent and may name them.
--
-- An offer made here is 0140's offer (the same table, the same once-per-
-- trialist-per-squad rule, the same held place of 0221), dated to the END
-- OF A DAY the club picks, in the club's timezone. make_offer is untouched
-- for a club without the switch.
--
-- THE BOARD. trialists() is the trial's list with where each is up to and
-- the count the club watches: offered, deposit awaited, accepted, deposit
-- paid, declined, expired.

create or replace function public.trial_bulk(
  p_program uuid, p_action text, p_registrations uuid[] default null,
  p_squad_program uuid default null, p_accept_by date default null, p_event uuid default null)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_me       uuid := auth.uid();
  v_p        public.programs;
  v_squad    public.programs;
  v_event    public.events;
  v_tz       text;
  v_today    date;
  v_expires  timestamptz;
  v_done     integer := 0;
  v_skipped  integer := 0;
  v_told     jsonb := '[]'::jsonb;
  v_offer    public.offers;
  v_id       uuid;
  v_title    text;
  v_body     text;
  v_url      text;
  v_club     text;
  r          record;
  g          record;
begin
  select * into v_p from public.programs where id = p_program;
  if v_p.id is null or v_p.kind <> 'trial' then
    raise exception 'this is done from a trial' using errcode = '22023';
  end if;
  if v_me is null or not app_private.may_grade(v_p.academy_id) then
    raise exception 'only the club''s coaches and the people who run its teams do this' using errcode = '42501';
  end if;
  if not app_private.feature_on(v_p.academy_id, 'offers') then
    raise exception 'add "Trial offers" under More → Add features first' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('invite', 'confirm', 'decline', 'offer', 'remind') then
    raise exception 'no such action' using errcode = '22023';
  end if;
  select a.name, coalesce(a.timezone, 'Australia/Sydney') into v_club, v_tz from public.academies a where a.id = v_p.academy_id;
  v_today := (now() at time zone v_tz)::date;

  if p_action = 'invite' then
    select * into v_event from public.events e
     where e.program_id = p_program and e.cancelled_at is null
       and (p_event is null or e.id = p_event) and (p_event is not null or e.starts_at >= now())
     order by e.starts_at limit 1;
    if v_event.id is null then
      raise exception 'add a trial session first — there is nothing to invite them to' using errcode = '22023';
    end if;
  elsif p_action = 'offer' then
    select * into v_squad from public.programs where id = p_squad_program and academy_id = v_p.academy_id;
    if v_squad.id is null or v_squad.kind <> 'squad' then
      raise exception 'a place has to be in a squad program' using errcode = '22023';
    end if;
    if v_squad.status <> 'open' then
      raise exception '% is not open', v_squad.name using errcode = '22023';
    end if;
    if coalesce(p_accept_by, v_today + 7) < v_today or coalesce(p_accept_by, v_today + 7) > v_today + 60 then
      raise exception 'the day to answer by is between today and sixty days from now' using errcode = '22023';
    end if;
    -- The end of that day, at the club.
    v_expires := ((coalesce(p_accept_by, v_today + 7) + 1)::timestamp at time zone v_tz) - interval '1 second';
  end if;

  for r in
    select reg.id, reg.player_id, reg.status,
           coalesce(nullif(btrim(pl.preferred_name), ''), split_part(pl.full_name, ' ', 1)) as child_first
      from public.program_registrations reg
      join public.players pl on pl.id = reg.player_id
     where reg.program_id = p_program
       and reg.status in ('pending', 'approved', 'waitlisted')
       and (p_registrations is null and p_action = 'remind' or reg.id = any (coalesce(p_registrations, '{}'::uuid[])))
     order by pl.full_name
  loop
    v_id := null;
    if p_action = 'invite' then
      insert into public.trialist_steps (registration_id, academy_id, invited_at, invited_event_id, updated_by)
      values (r.id, v_p.academy_id, now(), v_event.id, v_me)
      on conflict (registration_id) do update
        set invited_at = now(), invited_event_id = excluded.invited_event_id, declined_at = null, updated_by = v_me, updated_at = now();
      v_title := 'You are invited to a trial session';
      v_body := v_p.name || ' — ' || to_char(v_event.starts_at at time zone v_tz, 'FMDy FMDD Mon, FMHH12:MI am') || coalesce(' at ' || v_event.venue, '');
      v_url := '/calendar/' || v_event.id;
    elsif p_action = 'confirm' then
      insert into public.trialist_steps (registration_id, academy_id, confirmed_at, updated_by)
      values (r.id, v_p.academy_id, now(), v_me)
      on conflict (registration_id) do update
        set confirmed_at = now(), declined_at = null, updated_by = v_me, updated_at = now();
      v_title := 'Your trial place is confirmed';
      v_body := v_p.name || ' at ' || v_club;
      v_url := '/programs';
    elsif p_action = 'decline' then
      if exists (select 1 from public.offers o where o.trial_registration_id = r.id and o.status = 'accepted') then
        v_skipped := v_skipped + 1;
        continue;
      end if;
      insert into public.trialist_steps (registration_id, academy_id, declined_at, updated_by)
      values (r.id, v_p.academy_id, now(), v_me)
      on conflict (registration_id) do update
        set declined_at = now(), updated_by = v_me, updated_at = now();
      v_title := 'An update on the trial';
      v_body := v_club || ' has sent you a message about ' || v_p.name || '.';
      v_url := '/programs';
    elsif p_action = 'offer' then
      if r.status <> 'approved' then
        -- They have to have been in the trial first (0140).
        v_skipped := v_skipped + 1;
        continue;
      end if;
      select * into v_offer from public.offers o where o.trial_registration_id = r.id and o.squad_program_id = v_squad.id;
      if v_offer.status = 'accepted' then
        v_skipped := v_skipped + 1;
        continue;
      end if;
      insert into public.offers (academy_id, trial_registration_id, player_id, squad_program_id, expires_at, created_by)
      values (v_p.academy_id, r.id, r.player_id, v_squad.id, v_expires, v_me)
      on conflict (trial_registration_id, squad_program_id)
      do update set expires_at = excluded.expires_at, status = 'open'::public.offer_status, decided_at = null,
                    accept_started_at = null, decline_reason = null, reminded_at = null, accepted_mailed_at = null,
                    created_by = excluded.created_by
      returning id into v_id;
      update public.trialist_steps set declined_at = null, updated_at = now() where registration_id = r.id;
      v_title := 'A place has been offered';
      v_body := v_squad.name || ' — answer by ' || to_char(v_expires at time zone v_tz, 'FMDay FMDD Mon');
      v_url := '/offer/' || v_id;
    else -- remind
      select * into v_offer from public.offers o
       where o.trial_registration_id = r.id and o.status = 'open' and o.expires_at >= now()
         -- a child who has taken a place is not chased about another
         and not exists (select 1 from public.offers a where a.trial_registration_id = r.id and a.status = 'accepted')
       order by o.expires_at limit 1;
      if v_offer.id is null or v_offer.reminded_at > now() - interval '20 hours' then
        if v_offer.id is not null then v_skipped := v_skipped + 1; end if;
        continue;
      end if;
      update public.offers set reminded_at = now() where id = v_offer.id;
      v_id := v_offer.id;
      select * into v_squad from public.programs where id = v_offer.squad_program_id;
      v_expires := v_offer.expires_at;
      v_title := 'A place is waiting for your answer';
      v_body := v_squad.name || ' — answer by ' || to_char(v_offer.expires_at at time zone v_tz, 'FMDay FMDD Mon');
      v_url := '/offer/' || v_offer.id;
    end if;

    v_done := v_done + 1;
    -- Each parent (and an adult trialist themselves), once, in the app.
    for g in
      select pg.profile_id from public.player_guardians pg where pg.player_id = r.player_id
      union
      select pl.profile_id from public.players pl where pl.id = r.player_id and pl.profile_id is not null
    loop
      insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload)
      values (v_p.academy_id, g.profile_id, 'offer', v_title, v_body, v_url,
              jsonb_build_object('trial', p_program, 'action', p_action) || case when v_id is not null then jsonb_build_object('offer_id', v_id) else '{}'::jsonb end);
      v_told := v_told || jsonb_build_object(
        'registration_id', r.id, 'player_id', r.player_id, 'profile_id', g.profile_id,
        'child_first_name', r.child_first, 'offer_id', v_id,
        'squad', case when p_action in ('offer', 'remind') then v_squad.name end,
        'accept_by', case when p_action in ('offer', 'remind') then to_char(v_expires at time zone v_tz, 'FMDay FMDD FMMonth') end,
        'expires_at', case when p_action in ('offer', 'remind') then v_expires end);
    end loop;
  end loop;

  perform app_private.log_activity(v_p.academy_id, 'trial_' || p_action, 'program', p_program, v_p.name,
                                   jsonb_build_object('trialists', v_done, 'skipped', v_skipped));
  return jsonb_build_object(
    'action', p_action, 'done', v_done, 'skipped', v_skipped,
    'families', (select count(distinct t->>'profile_id') from jsonb_array_elements(v_told) t),
    'academy_id', v_p.academy_id, 'trial', v_p.name,
    'squad', case when p_action = 'offer' then v_squad.name end,
    'season', case when p_action = 'offer' then v_squad.season else v_p.season end,
    'team', case when p_action = 'offer' then (select t.name from public.teams t where t.id = v_squad.team_id) end,
    'session', case when p_action = 'invite' then jsonb_build_object(
      'id', v_event.id,
      'when', to_char(v_event.starts_at at time zone v_tz, 'FMDay FMDD FMMonth, FMHH12:MI am'),
      'where', v_event.venue) end,
    'recipients', v_told);
end;
$fn$;

/**
 * The trial's list and its board. Coaches and the people who run the
 * club's teams; null for anyone else, and null while the switch is off.
 */
create or replace function public.trialists(p_program uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_p    public.programs;
  v_rows jsonb;
begin
  if auth.uid() is null then
    return null;
  end if;
  select * into v_p from public.programs where id = p_program;
  if v_p.id is null or v_p.kind <> 'trial' or not app_private.may_grade(v_p.academy_id)
     or not app_private.feature_on(v_p.academy_id, 'offers') then
    return null;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'registration_id', r.id, 'player_id', pl.id, 'name', pl.full_name, 'status', r.status,
           -- What the trial form asked: on the registration where it was made in the app, on the request where it came from the public page.
           'answers', coalesce(nullif(r.answers, '{}'::jsonb),
                               (select q.answers from public.registration_requests q where q.registration_id = r.id limit 1), '{}'::jsonb),
           'avg', (select round(avg(tr.rating)::numeric, 1) from public.trial_ratings tr where tr.program_id = p_program and tr.player_id = pl.id),
           'team_id', plc.team_id,
           'team', (select t.name from public.teams t where t.id = plc.team_id),
           'step', case when st.declined_at is not null then 'unsuccessful'
                        when st.confirmed_at is not null then 'confirmed'
                        when st.invited_at is not null then 'invited' end,
           'offer', (select jsonb_build_object(
                       'id', o.id, 'squad_program_id', o.squad_program_id, 'squad', sp.name,
                       'expires_at', o.expires_at, 'reminded_at', o.reminded_at, 'decline_reason', o.decline_reason,
                       'state', case when o.status = 'accepted' then 'accepted'
                                     when o.status = 'declined' then 'declined'
                                     when o.expires_at < now() then 'expired'
                                     when o.accept_started_at is not null then 'awaiting_deposit'
                                     else 'offered' end,
                       'deposit_paid', exists (select 1 from public.payments pay
                                                 join public.payment_requests pr on pr.id = pay.request_id
                                                where pr.program_id = o.squad_program_id and pay.player_id = o.player_id
                                                  and pay.part = 'deposit' and pay.status = 'paid'))
                       from public.offers o join public.programs sp on sp.id = o.squad_program_id
                      where o.trial_registration_id = r.id
                      order by o.created_at desc limit 1))
         order by pl.full_name), '[]'::jsonb)
    into v_rows
    from public.program_registrations r
    join public.players pl on pl.id = r.player_id
    left join public.trialist_steps st on st.registration_id = r.id
    left join public.trial_placements plc on plc.program_id = p_program and plc.player_id = pl.id
   where r.program_id = p_program and r.status in ('pending', 'approved', 'waitlisted');

  return jsonb_build_object(
    'program', jsonb_build_object('id', v_p.id, 'name', v_p.name, 'season', v_p.season, 'academy_id', v_p.academy_id,
                                  'has_form', jsonb_array_length(coalesce(v_p.questions, '[]'::jsonb)) > 0),
    'waiting', (select count(*) from public.registration_requests q where q.program_id = p_program and q.status = 'pending'),
    'sessions', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'starts_at', e.starts_at, 'venue', e.venue) order by e.starts_at)
                            from public.events e
                           where e.program_id = p_program and e.cancelled_at is null and e.starts_at >= now()), '[]'::jsonb),
    'squads', coalesce((select jsonb_agg(jsonb_build_object(
                                 'id', sp.id, 'name', sp.name, 'team_id', sp.team_id, 'season', sp.season,
                                 'fee_cents', fee.amount_cents,
                                 'deposit_cents', case when fee.id is not null then nullif(app_private.deposit_cents(fee.id, fee.amount_cents), 0) end,
                                 'rest_by', fee.due_on) order by sp.name)
                          from public.programs sp
                          left join lateral (select pr.id, pr.amount_cents, pr.due_on from public.payment_requests pr
                                              where pr.program_id = sp.id and pr.archived_at is null limit 1) fee on true
                         where sp.academy_id = v_p.academy_id and sp.kind = 'squad' and sp.status = 'open'), '[]'::jsonb),
    'counts', jsonb_build_object(
      'offered', (select count(*) from jsonb_array_elements(v_rows) x where x->'offer'->>'state' = 'offered'),
      'awaiting_deposit', (select count(*) from jsonb_array_elements(v_rows) x where x->'offer'->>'state' = 'awaiting_deposit'),
      'accepted', (select count(*) from jsonb_array_elements(v_rows) x where x->'offer'->>'state' = 'accepted'),
      'deposit_paid', (select count(*) from jsonb_array_elements(v_rows) x where x->'offer'->>'state' = 'accepted' and (x->'offer'->>'deposit_paid')::boolean),
      'declined', (select count(*) from jsonb_array_elements(v_rows) x where x->'offer'->>'state' = 'declined'),
      'expired', (select count(*) from jsonb_array_elements(v_rows) x where x->'offer'->>'state' = 'expired')),
    'players', v_rows);
end;
$fn$;

revoke execute on function public.trial_bulk(uuid, text, uuid[], uuid, date, uuid) from public, anon;
revoke execute on function public.trialists(uuid) from public, anon;
grant execute on function public.trial_bulk(uuid, text, uuid[], uuid, date, uuid) to authenticated;
grant execute on function public.trialists(uuid) to authenticated;
