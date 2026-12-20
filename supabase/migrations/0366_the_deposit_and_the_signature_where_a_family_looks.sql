-- 0366: the deposit and the signature, where a family looks.
--
-- hiro item 9 (Joey, 20 Dec 2026), behind `conduct_deposits`.
--
-- Two readers a family meets before anything else:
--
--   · the public registration page (public_programs, 0284) now carries each
--     program's deposit split ("Deposit of $X now, the rest of $Y by …") and
--     the Code of Conduct the person signs there (0364) — null with the
--     switch off, so the page is what it was;
--   · Home's To do (needs_you, 0305, which home_jobs and simple_home read)
--     says "Deposit paid $X · $Y to pay by …" for a fee whose deposit is
--     paid and whose balance is not, instead of a bare amount outstanding.

/** "Deposit paid $100.00 · $200.00 to pay by 1 Mar" for the signed-in family at this club, or null. */
create or replace function app_private.deposit_line(p_academy uuid)
returns text
language plpgsql stable security definer set search_path = public as $fn$
declare
  r       record;
  q       jsonb;
  n       integer := 0;
  v_first text;
begin
  if auth.uid() is null or not app_private.feature_on(p_academy, 'conduct_deposits') then
    return null;
  end if;
  for r in
    select pr.id as request_id, pl.id as player_id, pr.due_on
      from public.payment_requests pr
      join public.players pl on pl.academy_id = pr.academy_id
     where pr.academy_id = p_academy
       and pr.archived_at is null
       and pr.per_player
       and (pr.deposit_cents is not null or pr.deposit_bps is not null)
       and (pr.team_id is null or pl.team_id = pr.team_id)
       and (pr.program_id is null or app_private.is_in_program(pr.program_id, pl.id))
       and (pl.profile_id = auth.uid()
            or exists (select 1 from public.player_guardians pg where pg.player_id = pl.id and pg.profile_id = auth.uid()))
     order by pr.due_on nulls last, pr.created_at
  loop
    q := public.quote_payment(r.request_id, r.player_id);
    if q->>'deposit_status' = 'paid' and coalesce((q->>'balance_owing_cents')::integer, 0) > 0 then
      n := n + 1;
      if v_first is null then
        v_first := 'Deposit paid $' || to_char((q->>'deposit_cents')::integer / 100.0, 'FM999,999,990.00')
                || ' · $' || to_char((q->>'balance_owing_cents')::integer / 100.0, 'FM999,999,990.00') || ' to pay'
                || coalesce(' by ' || to_char(r.due_on, 'FMDD Mon'), '');
      end if;
    end if;
  end loop;
  if v_first is null then
    return null;
  end if;
  return v_first || case when n > 1 then ' · and ' || (n - 1) || ' more' else '' end;
end;
$fn$;
revoke execute on function app_private.deposit_line(uuid) from public, anon;

-- needs_you (0305): the fee line.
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
      -- 0366: a deposit paid and the rest to come says so.
      'detail', coalesce(app_private.deposit_line(v_academy), '$' || to_char(v_cents / 100.0, 'FM999,999,990.00') || ' outstanding'),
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

-- public_programs (0284): the deposit split and the Code of Conduct to sign.
create or replace function public.public_programs(p_slug text)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_academy public.academies;
begin
  select * into v_academy from public.academies where slug = lower(btrim(p_slug));
  if v_academy.id is null then
    return null;
  end if;

  return jsonb_build_object(
    'academy', jsonb_build_object(
      'id', v_academy.id,
      'name', v_academy.name,
      'slug', v_academy.slug,
      'primary_colour', v_academy.primary_colour,
      'logo_url', v_academy.logo_url,
      'timezone', v_academy.timezone,
      'photo_required', v_academy.photo_required,
      'active_kids', app_private.takes_active_kids(v_academy.id),
      'card_fee_passthrough', v_academy.card_fee_passthrough and app_private.feature_on(v_academy.id, 'card_fee_passthrough'),
      -- 0284: PlayFootball first at this club, and where to do it.
      'requires_playfootball', v_academy.requires_playfootball,
      'playfootball_url', v_academy.playfootball_url
    ),
    'programs', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id,
               'name', p.name,
               'kind', p.kind,
               'description', p.description,
               'season', p.season,
               'born_from_year', p.born_from_year,
               'born_to_year', p.born_to_year,
               'gender', p.gender,
               'starts_on', p.starts_on,
               'ends_on', p.ends_on,
               'closes_at', p.closes_at,
               'questions', p.questions,
               'payment_required', p.payment_required,
               'pay_timing', p.pay_timing,
               'amount_cents', (
                 select pr.amount_cents from public.payment_requests pr
                  where pr.id = p.payment_request_id
               ),
               -- 0366: a deposit now and the rest by a day — one total, its split.
               'deposit_cents', (
                 select nullif(app_private.deposit_cents(pr.id, pr.amount_cents), 0) from public.payment_requests pr
                  where pr.id = p.payment_request_id
               ),
               'balance_due_on', (
                 select pr.due_on from public.payment_requests pr
                  where pr.id = p.payment_request_id and app_private.deposit_cents(pr.id, pr.amount_cents) > 0
               ),
               'deposit_non_refundable', (
                 select pr.deposit_non_refundable from public.payment_requests pr
                  where pr.id = p.payment_request_id and app_private.deposit_cents(pr.id, pr.amount_cents) > 0
               ),
               'spots_left', app_private.program_spots_left(p.id),
               'waitlist_enabled', p.waitlist_enabled,
               'requires_official_rego', p.requires_official_rego,
               -- 0284: this program needs PlayFootball (the club's rule or its own); its fee is a club extra, never the registration fee.
               'requires_playfootball', v_academy.requires_playfootball or p.requires_official_rego,
               'fee_kind', case when v_academy.requires_playfootball or p.requires_official_rego then 'extra' else 'fee' end
             ) order by p.starts_on nulls last, p.name)
        from public.programs p
       where p.academy_id = v_academy.id
         and p.status = 'open'
         and (p.opens_at is null or p.opens_at <= now())
         and (p.closes_at is null or p.closes_at > now())
    ), '[]'::jsonb),
    -- 0366: the Code of Conduct each kind of person signs here (0364). Null with the switch off, or nothing written.
    'conduct', nullif(jsonb_strip_nulls(jsonb_build_object(
      'parents', (select jsonb_build_object('id', d.id, 'title', d.title, 'body', d.body, 'version', d.version)
                    from public.consent_documents d where d.id = app_private.conduct_document(v_academy.id, 'parents')),
      'players', (select jsonb_build_object('id', d.id, 'title', d.title, 'body', d.body, 'version', d.version)
                    from public.consent_documents d where d.id = app_private.conduct_document(v_academy.id, 'players')),
      'coaches', (select jsonb_build_object('id', d.id, 'title', d.title, 'body', d.body, 'version', d.version)
                    from public.consent_documents d where d.id = app_private.conduct_document(v_academy.id, 'coaches')))), '{}'::jsonb),
    'consents', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id,
               'kind', c.kind,
               'title', c.title,
               'version', c.version,
               'body', c.body,
               'required', c.required
             ) order by c.required desc, c.title)
        from public.consent_documents c
       where c.academy_id = v_academy.id
         and c.published_at is not null
         and c.retired_at is null
    ), '[]'::jsonb)
  );
end;
$fn$;
