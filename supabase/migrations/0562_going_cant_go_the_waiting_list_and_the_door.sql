-- 0562: answering a hosted event, its waiting list, its money and its door
-- (Joey's master brief, 22 Dec 2026, Agent 5 part b; the tables are 0561's).
--
--   "RSVP Going/Can't go with adults and kids, pay in the same tap, waitlist
--    with automatic promotion. Host view: counts, paid, not answered with
--    Nudge, money, export, updates to everyone going, cancel = everyone told
--    and refunded. Check-in by QR or names, offline."
--
-- THE RULES, each decided here and nowhere else:
--   · An answer is one row per person. Going with tickets: the head count is
--     the tickets'. Free: the head count is typed.
--   · Full: the answer goes on the waiting list in the order asked, and
--     NOTHING IS PAID while waiting.
--   · A place comes free (somebody can't go, a party shrinks, the host adds
--     room): the list moves up by itself, strictly in order — the first
--     party that does not fit stops it, so nobody is jumped.
--   · A promoted free answer is simply Going. A promoted answer with tickets
--     holds its place for 24 HOURS and the person is told to pay; unpaid by
--     then, the place is released and the next in line is promoted.
--   · A first answer with tickets holds its place for 30 minutes while
--     Checkout is open (Stripe's own minimum for a session).
--   · PAID is Stripe's word alone (`club_event_booking_paid`, service role,
--     called by the signed webhook). No browser writes a money column.
--   · Money goes to the club in full, on the club's own Stripe account. There
--     is no fee column and no function here adds one (0065).
--   · "Can't go" after paying does not refund by itself: the host chooses
--     (`refund_club_event_booking`). Cancelling the event refunds everyone.
--   · A refund is marked due here and ISSUED by the server route, on the
--     club's account; Stripe's answer marks it refunded.

-- ------------------------------------------------------------------ the list moves up
create or replace function app_private.promote_club_event_waitlist(p_event uuid)
returns integer
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_e     public.club_events;
  v_b     public.club_event_bookings;
  v_heads integer;
  v_n     integer := 0;
begin
  select * into v_e from public.club_events where id = p_event for update;
  if v_e.id is null or v_e.cancelled_at is not null or v_e.starts_at < now() then
    return 0;
  end if;
  for v_b in
    select * from public.club_event_bookings
     where event_id = p_event and status = 'waitlist'
     order by waitlisted_at nulls last, answered_at
  loop
    v_heads := app_private.club_event_heads(p_event);
    -- Strictly in order: the first party that does not fit ends it.
    exit when v_e.capacity is not null and v_heads + v_b.adults + v_b.kids > v_e.capacity;
    update public.club_event_bookings
       set status = 'going',
           promoted_at = now(),
           pay_status = case when amount_cents > 0 then 'due' else 'none' end,
           hold_until = case when amount_cents > 0 then least(now() + interval '24 hours', v_e.starts_at) else null end
     where id = v_b.id;
    perform app_private.tell_about_club_event(p_event, 'event_changed',
      case when v_b.amount_cents > 0 then 'A place has come up: ' || v_e.title else 'You''re in: ' || v_e.title end,
      case when v_b.amount_cents > 0
           then 'It''s held for you for 24 hours. Tap to pay and keep it.'
           else 'A place came up and you''re off the waiting list. ' || app_private.club_event_when(p_event) || '.' end,
      array[v_b.profile_id], 'promoted:' || extract(epoch from now())::bigint::text);
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$fn$;
revoke all on function app_private.promote_club_event_waitlist(uuid) from public, anon, authenticated;

-- ------------------------------------------------------------------ Going / Can't go
-- p_lines: [{ ticket_id, qty }] when the event has ticket types; otherwise
-- p_adults and p_kids are the head count.
create or replace function public.rsvp_club_event(p_event uuid, p_going boolean, p_adults integer default 1, p_kids integer default 0, p_lines jsonb default '[]'::jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_me      uuid := auth.uid();
  v_e       public.club_events;
  v_b       public.club_event_bookings;
  v_had     boolean;
  v_adults  integer := 0;
  v_kids    integer := 0;
  v_amount  integer := 0;
  v_lines   jsonb := '[]'::jsonb;
  v_l       jsonb;
  v_t       public.club_event_tickets;
  v_qty     integer;
  v_tickets boolean;
  v_others  integer;
  v_status  text;
  v_pos     integer;
begin
  if v_me is null then
    raise exception 'Sign in to answer.' using errcode = '42501';
  end if;
  select * into v_e from public.club_events where id = p_event for update;
  -- One sentence for "no such event" and "not for you".
  if v_e.id is null or not app_private.club_event_invited(p_event, v_me) then
    raise exception 'That event isn''t one you''re invited to.' using errcode = '42501';
  end if;
  if v_e.cancelled_at is not null then
    raise exception 'This event was cancelled.' using errcode = '22023';
  end if;
  if v_e.starts_at < now() then
    raise exception 'This event has started.' using errcode = '22023';
  end if;
  select * into v_b from public.club_event_bookings where event_id = p_event and profile_id = v_me for update;
  v_had := v_b.id is not null;

  -- ---- Can't go: always allowed before it starts.
  if not coalesce(p_going, false) then
    if v_had then
      update public.club_event_bookings
         set status = 'not_going', waitlisted_at = null, hold_until = null, answered_at = now(),
             -- Unpaid: nothing is owed any more. Paid: it stays paid; the refund is the host's choice.
             pay_status = case when pay_status = 'due' then 'none' else pay_status end,
             arrived_adults = 0, arrived_kids = 0, checked_in_at = null, checked_in_by = null
       where id = v_b.id returning * into v_b;
    else
      insert into public.club_event_bookings (event_id, academy_id, profile_id, status)
      values (p_event, v_e.academy_id, v_me, 'not_going') returning * into v_b;
    end if;
    perform app_private.promote_club_event_waitlist(p_event);
    return jsonb_build_object('booking_id', v_b.id, 'status', v_b.status, 'amount_cents', v_b.amount_cents,
                              'pay_status', v_b.pay_status, 'pay', false);
  end if;

  -- ---- Going.
  if v_e.rsvp_closes_at is not null and v_e.rsvp_closes_at < now() and not (v_had and v_b.status in ('going', 'waitlist')) then
    raise exception 'Answers for this closed on %.', to_char(v_e.rsvp_closes_at at time zone 'Australia/Sydney', 'FMDD Mon') using errcode = '22023';
  end if;

  v_tickets := exists (select 1 from public.club_event_tickets x where x.event_id = p_event and x.retired_at is null);
  if v_tickets then
    for v_l in select * from jsonb_array_elements(case when jsonb_typeof(p_lines) = 'array' then p_lines else '[]'::jsonb end) loop
      v_qty := coalesce((v_l ->> 'qty')::integer, 0);
      continue when v_qty <= 0;
      select * into v_t from public.club_event_tickets x
       where x.id = nullif(v_l ->> 'ticket_id', '')::uuid and x.event_id = p_event and x.retired_at is null;
      if v_t.id is null then
        raise exception 'That ticket is no longer on sale.' using errcode = '22023';
      end if;
      if v_qty > 50 then
        raise exception 'That is too many.' using errcode = '22023';
      end if;
      if v_t.who = 'child' then v_kids := v_kids + v_qty; else v_adults := v_adults + v_qty; end if;
      -- THE PRICE IS THE DATABASE'S: the browser sends a ticket and a number, never an amount.
      v_amount := v_amount + v_qty * v_t.price_cents;
      v_lines := v_lines || jsonb_build_array(jsonb_build_object(
        'ticket_id', v_t.id, 'name', v_t.name, 'who', v_t.who, 'qty', v_qty, 'price_cents', v_t.price_cents));
    end loop;
  else
    v_adults := greatest(coalesce(p_adults, 0), 0);
    v_kids := greatest(coalesce(p_kids, 0), 0);
  end if;
  if v_adults + v_kids < 1 then
    raise exception 'Say how many are coming.' using errcode = '22023';
  end if;
  if v_e.guests_allowed then
    if v_adults + v_kids > v_e.max_party then
      raise exception 'One answer brings % people at most.', v_e.max_party using errcode = '22023';
    end if;
  elsif v_adults > 2 or v_kids > 8 then
    raise exception 'This one is for your own family: two adults and your children.' using errcode = '22023';
  end if;

  -- A paid booking is settled: changing who comes is the host's to do.
  if v_had and v_b.pay_status = 'paid' and v_b.status = 'going' then
    if v_b.adults = v_adults and v_b.kids = v_kids then
      return jsonb_build_object('booking_id', v_b.id, 'status', v_b.status, 'amount_cents', v_b.amount_cents, 'pay_status', v_b.pay_status, 'pay', false);
    end if;
    raise exception 'You''ve paid for this. Ask the host to change who is coming.' using errcode = '22023';
  end if;
  if v_had and v_b.pay_status in ('paid', 'refund_due') then
    raise exception 'You''ve paid for this already. Ask the host.' using errcode = '22023';
  end if;

  -- Room: everyone else who is going, then this party.
  select coalesce(sum(b.adults + b.kids), 0) into v_others
    from public.club_event_bookings b
   where b.event_id = p_event and b.status = 'going' and b.profile_id <> v_me;
  v_status := case
    when v_e.capacity is not null and v_others + v_adults + v_kids > v_e.capacity then 'waitlist'
    -- Nobody jumps the list: with people waiting, a new answer joins the end unless it already had a place.
    when exists (select 1 from public.club_event_bookings w where w.event_id = p_event and w.status = 'waitlist' and w.profile_id <> v_me)
         and not (v_had and v_b.status = 'going') then 'waitlist'
    else 'going' end;

  if v_had then
    update public.club_event_bookings
       set status = v_status, adults = v_adults, kids = v_kids, lines = v_lines, amount_cents = v_amount, answered_at = now(),
           waitlisted_at = case when v_status = 'waitlist' then coalesce(case when status = 'waitlist' then waitlisted_at end, now()) else null end,
           promoted_at = case when v_status = 'waitlist' then null else promoted_at end,
           pay_status = case when v_status = 'going' and v_amount > 0 then 'due' else 'none' end,
           hold_until = case when v_status = 'going' and v_amount > 0 then least(now() + interval '30 minutes', v_e.starts_at) else null end,
           stripe_session_id = null,
           arrived_adults = least(arrived_adults, v_adults), arrived_kids = least(arrived_kids, v_kids)
     where id = v_b.id returning * into v_b;
  else
    insert into public.club_event_bookings (event_id, academy_id, profile_id, status, adults, kids, lines, amount_cents, waitlisted_at, pay_status, hold_until)
    values (p_event, v_e.academy_id, v_me, v_status, v_adults, v_kids, v_lines, v_amount,
            case when v_status = 'waitlist' then now() end,
            case when v_status = 'going' and v_amount > 0 then 'due' else 'none' end,
            case when v_status = 'going' and v_amount > 0 then least(now() + interval '30 minutes', v_e.starts_at) end)
    returning * into v_b;
  end if;

  -- A smaller party may have made room for the next in line.
  perform app_private.promote_club_event_waitlist(p_event);

  if v_b.status = 'waitlist' then
    select count(*) into v_pos from public.club_event_bookings w
     where w.event_id = p_event and w.status = 'waitlist' and w.waitlisted_at <= v_b.waitlisted_at;
  end if;
  return jsonb_build_object('booking_id', v_b.id, 'status', v_b.status, 'adults', v_b.adults, 'kids', v_b.kids,
                            'amount_cents', v_b.amount_cents, 'pay_status', v_b.pay_status,
                            'pay', v_b.status = 'going' and v_b.pay_status = 'due', 'position', v_pos);
end;
$fn$;
revoke all on function public.rsvp_club_event(uuid, boolean, integer, integer, jsonb) from public, anon;
grant execute on function public.rsvp_club_event(uuid, boolean, integer, integer, jsonb) to authenticated;

-- ------------------------------------------------------------------ money: Stripe's word only
-- Called by the signed webhook (service role) when a ticket checkout is paid.
create or replace function public.club_event_booking_paid(p_session text, p_intent text)
returns uuid
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_b public.club_event_bookings;
  v_e public.club_events;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the payment webhook marks a booking paid.' using errcode = '42501';
  end if;
  select * into v_b from public.club_event_bookings where stripe_session_id = p_session for update;
  if v_b.id is null or v_b.pay_status in ('paid', 'refund_due', 'refunded') then
    return v_b.id;
  end if;
  select * into v_e from public.club_events where id = v_b.event_id;
  update public.club_event_bookings
     set pay_status = case when v_e.cancelled_at is not null then 'refund_due' else 'paid' end,
         paid_at = now(), stripe_payment_intent = p_intent, hold_until = null,
         -- Money that arrives after a hold lapsed still buys the place it was for: paid always wins.
         status = case when v_e.cancelled_at is null then 'going' else status end,
         waitlisted_at = null
   where id = v_b.id;
  if v_e.cancelled_at is null then
    perform app_private.tell_about_club_event(v_e.id, 'receipt',
      'Paid: ' || v_e.title,
      'You''re in. $' || to_char(v_b.amount_cents / 100.0, 'FM999990.00') || ' went to the club. ' || app_private.club_event_when(v_e.id) || '.',
      array[v_b.profile_id], 'paid:' || v_b.id::text);
  end if;
  return v_b.id;
end;
$fn$;
revoke all on function public.club_event_booking_paid(text, text) from public, anon, authenticated;
grant execute on function public.club_event_booking_paid(text, text) to service_role;

-- Stripe confirmed a refund (the route on success, or the webhook).
create or replace function public.club_event_booking_refunded(p_booking uuid, p_refund text)
returns boolean
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_n integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the server marks a refund.' using errcode = '42501';
  end if;
  update public.club_event_bookings
     set pay_status = 'refunded', refunded_at = now(), stripe_refund_id = coalesce(p_refund, stripe_refund_id)
   where id = p_booking and pay_status in ('refund_due', 'paid');
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$fn$;
revoke all on function public.club_event_booking_refunded(uuid, text) from public, anon, authenticated;
grant execute on function public.club_event_booking_refunded(uuid, text) to service_role;

-- The host gives one paid booking its money back (the route then issues it).
create or replace function public.refund_club_event_booking(p_booking uuid)
returns boolean
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_b public.club_event_bookings;
begin
  select * into v_b from public.club_event_bookings where id = p_booking for update;
  if auth.uid() is null or v_b.id is null or not app_private.hosts_club_event(v_b.event_id) then
    raise exception 'Only the event''s host can refund a booking.' using errcode = '42501';
  end if;
  if v_b.pay_status <> 'paid' then
    return false;
  end if;
  update public.club_event_bookings
     set pay_status = 'refund_due', status = 'not_going', arrived_adults = 0, arrived_kids = 0, checked_in_at = null
   where id = p_booking;
  perform app_private.tell_about_club_event(v_b.event_id, 'receipt', 'Refund on its way',
    '$' || to_char(v_b.amount_cents / 100.0, 'FM999990.00') || ' is going back to your card. It can take a few days to show.',
    array[v_b.profile_id], 'refund:' || v_b.id::text);
  perform app_private.promote_club_event_waitlist(v_b.event_id);
  return true;
end;
$fn$;
revoke all on function public.refund_club_event_booking(uuid) from public, anon;
grant execute on function public.refund_club_event_booking(uuid) to authenticated;

-- ------------------------------------------------------------------ what an invited person sees
create or replace function public.club_event(p_event uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_me    uuid := auth.uid();
  v_e     public.club_events;
  v_org   public.academies;
  v_b     public.club_event_bookings;
  v_host  boolean;
  v_heads integer;
begin
  if v_me is null then
    return null;
  end if;
  select * into v_e from public.club_events where id = p_event;
  v_host := v_e.id is not null and app_private.hosts_club_event(p_event);
  if v_e.id is null or not (v_host or app_private.club_event_invited(p_event, v_me)) then
    -- Not null: to the screen cache a null is "signed out". One answer for "no such event" and "not for you".
    return jsonb_build_object('none', true);
  end if;
  select * into v_org from public.academies where id = v_e.academy_id;
  select * into v_b from public.club_event_bookings where event_id = p_event and profile_id = v_me;
  v_heads := app_private.club_event_heads(p_event);
  return jsonb_build_object(
    'id', v_e.id, 'title', v_e.title, 'description', v_e.description,
    'starts_at', v_e.starts_at, 'ends_at', v_e.ends_at, 'venue', v_e.venue, 'address', v_e.address,
    'photo_path', v_e.photo_path, 'public', v_e.audience_public,
    'capacity', v_e.capacity, 'places_left', case when v_e.capacity is null then null else greatest(v_e.capacity - v_heads, 0) end,
    'rsvp_closes_at', v_e.rsvp_closes_at, 'guests_allowed', v_e.guests_allowed, 'max_party', v_e.max_party,
    'cancelled_at', v_e.cancelled_at, 'cancel_reason', v_e.cancel_reason,
    'org', jsonb_build_object('id', v_org.id, 'name', v_org.name, 'slug', v_org.slug, 'logo_url', v_org.logo_url, 'timezone', v_org.timezone, 'type', v_org.type),
    'tickets', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'who', t.who, 'price_cents', t.price_cents) order by t.sort)
                           from public.club_event_tickets t where t.event_id = p_event and t.retired_at is null), '[]'::jsonb),
    'mine', case when v_b.id is null then null else jsonb_build_object(
      'id', v_b.id, 'status', v_b.status, 'adults', v_b.adults, 'kids', v_b.kids, 'lines', v_b.lines,
      'amount_cents', v_b.amount_cents, 'pay_status', v_b.pay_status, 'hold_until', v_b.hold_until,
      -- Their own door code, for their own QR. Nobody else's is ever in this answer.
      'check_code', case when v_b.status = 'going' then v_b.check_code end,
      'arrived', v_b.checked_in_at is not null,
      'position', case when v_b.status = 'waitlist' then (
        select count(*) from public.club_event_bookings w
         where w.event_id = p_event and w.status = 'waitlist' and w.waitlisted_at <= v_b.waitlisted_at) end) end,
    'updates', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'body', u.body, 'sent_at', u.sent_at) order by u.sent_at desc)
                           from public.club_event_updates u where u.event_id = p_event), '[]'::jsonb),
    'can_host', v_host);
end;
$fn$;
revoke all on function public.club_event(uuid) from public, anon;
grant execute on function public.club_event(uuid) to authenticated;

-- What is coming that I am invited to (or host), for Home and Fixtures.
-- Answers [] for a person, a club or a league with no hosted event — which
-- is what keeps those screens exactly as they were.
create or replace function public.my_club_events(p_academy uuid default null)
returns jsonb
language sql stable security definer set search_path = public as $fn$
  with me as (select auth.uid() as id),
  candidates as (
    select e.* from public.club_events e
     where (select id from me) is not null
       and e.starts_at > now() - interval '6 hours'
       and (
         e.academy_id = p_academy
         or exists (select 1 from public.club_event_bookings b where b.event_id = e.id and b.profile_id = (select id from me))
         or (e.audience_league_clubs and exists (
               select 1 from public.competitions c
                 join public.competition_clubs cc on cc.competition_id = c.id and cc.status = 'active'
                where c.organiser_id = e.academy_id and cc.academy_id = p_academy))
       )
  ),
  seen as (
    select c.*, app_private.hosts_club_event(c.id) as host,
           (select row_to_json(b) from public.club_event_bookings b where b.event_id = c.id and b.profile_id = (select id from me)) as mine
      from candidates c
     where app_private.hosts_club_event(c.id)
        -- A public event of the club on screen is listed for its own people only; a stranger reaches it by its link.
        or exists (select 1 from app_private.club_event_invitees(c.id) i where i.profile_id = (select id from me))
        or exists (select 1 from public.club_event_bookings b where b.event_id = c.id and b.profile_id = (select id from me))
        or (c.audience_public and exists (select 1 from public.academy_members am
                                           where am.academy_id = c.academy_id and am.profile_id = (select id from me) and am.status = 'active'))
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'title', s.title, 'starts_at', s.starts_at, 'venue', s.venue,
           'org', (select a.name from public.academies a where a.id = s.academy_id),
           'timezone', (select a.timezone from public.academies a where a.id = s.academy_id),
           'cancelled', s.cancelled_at is not null,
           'host', s.host,
           'status', s.mine ->> 'status',
           'adults', (s.mine ->> 'adults')::integer, 'kids', (s.mine ->> 'kids')::integer,
           'pay_status', s.mine ->> 'pay_status',
           'going', case when s.host then app_private.club_event_heads(s.id) end,
           'capacity', case when s.host then s.capacity end
         ) order by s.starts_at), '[]'::jsonb)
    from seen s
   -- A cancelled event stays only for somebody who had answered Going, so they see that it is off.
   where s.cancelled_at is null or (s.mine ->> 'status') in ('going', 'waitlist');
$fn$;
revoke all on function public.my_club_events(uuid) from public, anon;
grant execute on function public.my_club_events(uuid) to authenticated;

-- ------------------------------------------------------------------ the host's view
create or replace function public.club_event_host(p_event uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_e      public.club_events;
  v_names  boolean;
  v_invited integer;
  v_answered integer;
begin
  select * into v_e from public.club_events where id = p_event;
  if auth.uid() is null or v_e.id is null or not app_private.hosts_club_event(p_event) then
    return null;
  end if;
  -- Other clubs' people, and the public, are a number to the host and never a list of names:
  -- being in a league together shows the draw, not each other's people.
  v_names := not (v_e.audience_league_clubs);
  select count(*) into v_invited from app_private.club_event_invitees(p_event);
  select count(*) into v_answered from app_private.club_event_invitees(p_event) i
   where exists (select 1 from public.club_event_bookings b where b.event_id = p_event and b.profile_id = i.profile_id);
  return jsonb_build_object(
    'event', jsonb_build_object('id', v_e.id, 'title', v_e.title, 'starts_at', v_e.starts_at, 'venue', v_e.venue,
                                'capacity', v_e.capacity, 'cancelled_at', v_e.cancelled_at, 'last_nudged_at', v_e.last_nudged_at,
                                'public', v_e.audience_public),
    'counts', (select jsonb_build_object(
        'going', count(*) filter (where b.status = 'going'),
        'adults', coalesce(sum(b.adults) filter (where b.status = 'going'), 0),
        'kids', coalesce(sum(b.kids) filter (where b.status = 'going'), 0),
        'waitlist', count(*) filter (where b.status = 'waitlist'),
        'not_going', count(*) filter (where b.status = 'not_going'),
        'arrived', coalesce(sum(b.arrived_adults + b.arrived_kids) filter (where b.status = 'going'), 0),
        'invited', v_invited,
        'not_answered', greatest(v_invited - v_answered, 0))
      from public.club_event_bookings b where b.event_id = p_event),
    'money', (select jsonb_build_object(
        'paid_cents', coalesce(sum(b.amount_cents) filter (where b.pay_status = 'paid'), 0),
        'paid', count(*) filter (where b.pay_status = 'paid'),
        'due_cents', coalesce(sum(b.amount_cents) filter (where b.pay_status = 'due'), 0),
        'due', count(*) filter (where b.pay_status = 'due'),
        'refund_due_cents', coalesce(sum(b.amount_cents) filter (where b.pay_status = 'refund_due'), 0),
        'refund_due', count(*) filter (where b.pay_status = 'refund_due'),
        'refunded_cents', coalesce(sum(b.amount_cents) filter (where b.pay_status = 'refunded'), 0))
      from public.club_event_bookings b where b.event_id = p_event),
    'bookings', coalesce((select jsonb_agg(jsonb_build_object(
        'id', b.id, 'name', coalesce(nullif(btrim(p.full_name), ''), 'Unnamed'), 'status', b.status,
        'adults', b.adults, 'kids', b.kids, 'lines', b.lines, 'amount_cents', b.amount_cents, 'pay_status', b.pay_status,
        'arrived_adults', b.arrived_adults, 'arrived_kids', b.arrived_kids, 'checked_in_at', b.checked_in_at,
        -- The door code, so the host's phone can match a scanned QR with no signal.
        'check_code', case when b.status = 'going' then b.check_code end,
        'answered_at', b.answered_at, 'waitlisted_at', b.waitlisted_at)
        order by case b.status when 'going' then 0 when 'waitlist' then 1 else 2 end, p.full_name)
      from public.club_event_bookings b join public.profiles p on p.id = b.profile_id where b.event_id = p_event), '[]'::jsonb),
    'not_answered', case when v_names then coalesce((
        select jsonb_agg(coalesce(nullif(btrim(p.full_name), ''), 'Unnamed') order by p.full_name)
          from app_private.club_event_invitees(p_event) i join public.profiles p on p.id = i.profile_id
         where not exists (select 1 from public.club_event_bookings b where b.event_id = p_event and b.profile_id = i.profile_id)), '[]'::jsonb) end,
    'updates', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'body', u.body, 'sent_at', u.sent_at) order by u.sent_at desc)
                           from public.club_event_updates u where u.event_id = p_event), '[]'::jsonb),
    'audience', jsonb_build_object('club', v_e.audience_club, 'staff', v_e.audience_staff, 'public', v_e.audience_public,
        'league_clubs', v_e.audience_league_clubs,
        'teams', coalesce((select jsonb_agg(a.team_id) from public.club_event_audiences a where a.event_id = p_event and a.team_id is not null), '[]'::jsonb),
        'age_groups', coalesce((select jsonb_agg(a.age_group) from public.club_event_audiences a where a.event_id = p_event and a.age_group is not null), '[]'::jsonb)));
end;
$fn$;
revoke all on function public.club_event_host(uuid) from public, anon;
grant execute on function public.club_event_host(uuid) to authenticated;

-- Nudge everyone invited who has not answered. Twice a day at most.
create or replace function public.nudge_club_event(p_event uuid)
returns integer
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_e public.club_events;
  v_n integer;
begin
  select * into v_e from public.club_events where id = p_event for update;
  if auth.uid() is null or v_e.id is null or not app_private.hosts_club_event(p_event) then
    raise exception 'Only the event''s host can nudge.' using errcode = '42501';
  end if;
  if v_e.cancelled_at is not null or v_e.starts_at < now() then
    raise exception 'There is nothing to answer any more.' using errcode = '22023';
  end if;
  if v_e.last_nudged_at is not null and v_e.last_nudged_at > now() - interval '12 hours' then
    raise exception 'You nudged them today already. Give it till tomorrow.' using errcode = '22023';
  end if;
  v_n := app_private.tell_about_club_event(p_event, 'rsvp_nudge',
    'Are you coming? ' || v_e.title,
    app_private.club_event_when(p_event) || coalesce(' · ' || v_e.venue, '') || '. Tap to answer Going or Can''t go.',
    array(select i.profile_id from app_private.club_event_invitees(p_event) i
           where not exists (select 1 from public.club_event_bookings b where b.event_id = p_event and b.profile_id = i.profile_id)),
    'nudge:' || to_char(now(), 'YYYYMMDDHH24'));
  update public.club_events set last_nudged_at = now() where id = p_event;
  return v_n;
end;
$fn$;
revoke all on function public.nudge_club_event(uuid) from public, anon;
grant execute on function public.nudge_club_event(uuid) to authenticated;

-- An update to everyone going (and waiting).
create or replace function public.send_club_event_update(p_event uuid, p_body text)
returns integer
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_e  public.club_events;
  v_id uuid;
begin
  select * into v_e from public.club_events where id = p_event;
  if auth.uid() is null or v_e.id is null or not app_private.hosts_club_event(p_event) then
    raise exception 'Only the event''s host can send an update.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_body, ''))) = 0 then
    raise exception 'Write the update first.' using errcode = '22023';
  end if;
  insert into public.club_event_updates (event_id, academy_id, body, sent_by)
  values (p_event, v_e.academy_id, btrim(p_body), auth.uid()) returning id into v_id;
  return app_private.tell_about_club_event(p_event, 'announcement', v_e.title, btrim(p_body),
    array(select b.profile_id from public.club_event_bookings b where b.event_id = p_event and b.status in ('going', 'waitlist')),
    'update:' || v_id::text);
end;
$fn$;
revoke all on function public.send_club_event_update(uuid, text) from public, anon;
grant execute on function public.send_club_event_update(uuid, text) to authenticated;

-- Cancel: everyone told, everyone who paid owed their money back.
create or replace function public.cancel_club_event(p_event uuid, p_reason text default null)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_e       public.club_events;
  v_refunds integer;
  v_told    integer;
begin
  select * into v_e from public.club_events where id = p_event for update;
  if auth.uid() is null or v_e.id is null or not app_private.hosts_club_event(p_event) then
    raise exception 'Only the event''s host can cancel it.' using errcode = '42501';
  end if;
  if v_e.cancelled_at is not null then
    return jsonb_build_object('already', true);
  end if;
  update public.club_events
     set cancelled_at = now(), cancel_reason = nullif(left(btrim(coalesce(p_reason, '')), 300), '')
   where id = p_event returning * into v_e;
  update public.club_event_bookings set pay_status = 'refund_due', hold_until = null
   where event_id = p_event and pay_status = 'paid';
  get diagnostics v_refunds = row_count;
  update public.club_event_bookings set pay_status = 'none', hold_until = null
   where event_id = p_event and pay_status = 'due';
  -- Everyone it was for who has not said no — the family least likely to have answered is the one most
  -- likely to turn up anyway (0064) — and everyone who answered, wherever they are from.
  v_told := app_private.tell_about_club_event(p_event, 'event_cancelled',
    'Cancelled: ' || v_e.title,
    coalesce(v_e.cancel_reason || '. ', '') || 'It was ' || app_private.club_event_when(p_event) || '.'
      || case when v_refunds > 0 then ' Anyone who paid is refunded in full.' else '' end,
    array(
      select i.profile_id from app_private.club_event_invitees(p_event) i
       where not exists (select 1 from public.club_event_bookings b where b.event_id = p_event and b.profile_id = i.profile_id and b.status = 'not_going')
      union
      select b.profile_id from public.club_event_bookings b where b.event_id = p_event and b.status in ('going', 'waitlist')),
    'cancelled');
  return jsonb_build_object('already', false, 'refunds', v_refunds, 'told', v_told);
end;
$fn$;
revoke all on function public.cancel_club_event(uuid, text) from public, anon;
grant execute on function public.cancel_club_event(uuid, text) to authenticated;

-- ------------------------------------------------------------------ the door
-- A tick at the door, by the booking (the list) or by its code (a QR).
-- Idempotent on purpose: the same tick sent twice from a phone that was
-- offline writes the same thing. Zero and zero un-ticks.
create or replace function public.check_in_club_event(p_event uuid, p_booking uuid default null, p_code text default null, p_adults integer default null, p_kids integer default null)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_b public.club_event_bookings;
  v_a integer;
  v_k integer;
begin
  if auth.uid() is null or not app_private.hosts_club_event(p_event) then
    raise exception 'Only the event''s host checks people in.' using errcode = '42501';
  end if;
  select * into v_b from public.club_event_bookings b
   where b.event_id = p_event
     and ((p_booking is not null and b.id = p_booking) or (p_booking is null and p_code is not null and b.check_code = p_code))
   for update;
  if v_b.id is null then
    raise exception 'That code isn''t for this event.' using errcode = '22023';
  end if;
  if v_b.status <> 'going' then
    raise exception '%', case v_b.status when 'waitlist' then 'They are on the waiting list, not in.' else 'They said they can''t come.' end using errcode = '22023';
  end if;
  v_a := least(greatest(coalesce(p_adults, v_b.adults), 0), v_b.adults);
  v_k := least(greatest(coalesce(p_kids, v_b.kids), 0), v_b.kids);
  update public.club_event_bookings
     set arrived_adults = v_a, arrived_kids = v_k,
         checked_in_at = case when v_a + v_k = 0 then null else coalesce(checked_in_at, now()) end,
         checked_in_by = case when v_a + v_k = 0 then null else auth.uid() end
   where id = v_b.id returning * into v_b;
  return jsonb_build_object('id', v_b.id, 'arrived_adults', v_b.arrived_adults, 'arrived_kids', v_b.arrived_kids,
                            'adults', v_b.adults, 'kids', v_b.kids, 'checked_in_at', v_b.checked_in_at,
                            'paid', v_b.pay_status in ('paid', 'none'),
                            'name', (select coalesce(nullif(btrim(p.full_name), ''), 'Unnamed') from public.profiles p where p.id = v_b.profile_id));
end;
$fn$;
revoke all on function public.check_in_club_event(uuid, uuid, text, integer, integer) from public, anon;
grant execute on function public.check_in_club_event(uuid, uuid, text, integer, integer) to authenticated;
