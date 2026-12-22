-- 0362: an offer is accepted by its family, signed, and held by a deposit.
--
-- hiro item 8 (Joey, 20 Dec 2026), behind the `offers` switch. accept_offer
-- (0140, 0142, 0221) is still THE way an offered place becomes a
-- membership; nothing here forks a second one. What changes:
--
--   · HOW ACCEPTANCE IS BOUND TO AN ACCOUNT. The email's link carries a
--     secret (0361's offer_links) made for one offer and one account. The
--     page needs the person signed in; the database then checks the link was
--     made for THAT account (a forwarded link, opened by another parent,
--     is told to sign in as the one it was sent to), has not been used and
--     has not passed the offer's date. The link never accepts anything by
--     itself: accept_offer still asks "are you this child's parent".
--   · THE CODE OF CONDUCT (item 9, 0364) must be signed before the place is
--     taken, whichever of the two switches is on.
--   · A DEPOSIT HOLDS THE PLACE. With `offers` on, where the squad's fee
--     carries a deposit (item 9, 0365) that is not yet paid, accepting
--     records the family's yes (`accept_started_at`) and hands back the fee
--     to pay; THE MEMBERSHIP IS MADE WHEN THE DEPOSIT IS — by the trigger
--     below, the moment a payment for it is paid (Stripe's webhook, or the
--     Treasurer recording it by hand). With no deposit, or with the switch
--     off, accepting makes the member at once, as before.
--   · PlayFootball first still holds: where it is required and not yet
--     confirmed the place is held as a PENDING registration and no money is
--     taken, deposit or otherwise (0221, unchanged).
--   · Declining takes an optional reason, for the club.
--
-- With `offers` off, accept_offer and decline_offer do what 0221's did.

/** The link's check: made for this offer and THIS account, not used, not past its date. Raises in words. */
create or replace function app_private.check_offer_link(p_offer uuid, p_token text)
returns uuid
language plpgsql stable security definer set search_path = public as $fn$
declare
  v public.offer_links;
begin
  select * into v from public.offer_links l
   where l.offer_id = p_offer
     and l.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
  if v.id is null then
    raise exception 'that link is not for this offer' using errcode = '42501';
  end if;
  if auth.uid() is null or v.profile_id <> auth.uid() then
    raise exception 'this offer was sent to a different account — sign in with the email it was sent to' using errcode = '42501';
  end if;
  if v.used_at is not null then
    raise exception 'this link has already been used' using errcode = '22023';
  end if;
  if v.expires_at < now() then
    raise exception 'this link has expired — ask the club to send the offer again' using errcode = '22023';
  end if;
  return v.id;
end;
$fn$;
revoke execute on function app_private.check_offer_link(uuid, text) from public, anon;

/** The page asks before it draws: is this link mine and still good? */
create or replace function public.open_offer_link(p_offer uuid, p_token text)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  perform app_private.check_offer_link(p_offer, p_token);
  return jsonb_build_object('ok', true);
end;
$fn$;

/**
 * The membership itself: 0221's writing, in one place. Called by
 * accept_offer (the family, when nothing is to be paid first) and by the
 * payment trigger (when the deposit lands). p_by is the adult who accepted.
 */
create or replace function app_private.complete_offer(p_offer uuid, p_by uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_offer   public.offers;
  v_squad   public.programs;
  v_player  public.players;
  v_reg     public.program_registrations;
  v_status  public.registration_status;
  v_fee     uuid;
  v_changed boolean := false;
  v_by      uuid;
begin
  select * into v_offer from public.offers where id = p_offer for update;
  select * into v_squad from public.programs where id = v_offer.squad_program_id;
  select * into v_player from public.players where id = v_offer.player_id;
  select * into v_reg from public.program_registrations
   where program_id = v_squad.id and player_id = v_offer.player_id;
  v_by := coalesce(p_by,
                   (select pg.profile_id from public.player_guardians pg where pg.player_id = v_offer.player_id
                     order by pg.is_primary desc nulls last, pg.created_at limit 1),
                   v_player.profile_id, v_offer.created_by);

  -- PlayFootball first (0162): held as pending until the club has confirmed
  -- the child's official registration.
  v_status := case when v_squad.requires_official_rego
                     and v_player.official_status not in ('registered', 'not_required')
                   then 'pending' else 'approved' end;

  if v_reg.id is null then
    insert into public.program_registrations (academy_id, program_id, player_id, submitted_by, status, note)
    values (v_offer.academy_id, v_squad.id, v_offer.player_id, v_by, v_status,
            case when v_offer.kind = 'returning'
                 then 'Accepted the offer of a place for ' || coalesce(v_squad.season, 'next season')
                 else 'From an offer after trials' end)
    returning * into v_reg;
    v_changed := true;
  elsif v_reg.status <> 'approved' and v_reg.status <> v_status then
    update public.program_registrations
       set status = v_status,
           note = coalesce(note || ' · ', '') || 'Accepted the club''s offer'
     where id = v_reg.id
    returning * into v_reg;
    v_changed := true;
  end if;

  if v_changed and v_reg.status = 'approved' then
    -- Who approved this child: the club, when it offered.
    update public.program_registrations
       set decided_by = v_offer.created_by, decided_at = now()
     where id = v_reg.id;
  end if;

  -- Into the squad, so the chat and fixtures follow (0098).
  if v_reg.status = 'approved' and v_squad.team_id is not null then
    update public.players set team_id = v_squad.team_id, updated_at = now()
     where id = v_offer.player_id and team_id is distinct from v_squad.team_id;
  end if;

  update public.offers
     set status = 'accepted', decided_at = now(), registration_id = v_reg.id
   where id = p_offer;
  update public.offer_links set used_at = coalesce(used_at, now()) where offer_id = p_offer;

  if v_reg.status = 'approved' then
    select pr.id into v_fee from public.payment_requests pr
     where pr.program_id = v_squad.id and pr.archived_at is null
     limit 1;
  end if;

  return jsonb_build_object(
    'registration_id', v_reg.id, 'payment_request_id', v_fee, 'player_id', v_offer.player_id,
    'waiting_for', case when v_reg.status = 'pending' then 'playfootball' end);
end;
$fn$;
revoke execute on function app_private.complete_offer(uuid, uuid) from public, anon;

drop function if exists public.accept_offer(uuid);
create or replace function public.accept_offer(p_offer uuid, p_token text default null)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_me      uuid := auth.uid();
  v_offer   public.offers;
  v_squad   public.programs;
  v_player  public.players;
  v_reg     public.program_registrations;
  v_state   text;
  v_fee     uuid;
  v_taken   integer;
  v_q       jsonb;
  v_res     jsonb;
begin
  select * into v_offer from public.offers where id = p_offer;
  if v_offer.id is null or not coalesce(app_private.is_guardian_of(v_offer.player_id), false) then
    raise exception 'that offer is not yours to answer' using errcode = '42501';
  end if;
  v_state := app_private.offer_state(v_offer.status, v_offer.expires_at);
  if v_state = 'lapsed' then
    raise exception 'this offer has lapsed — ask the club whether the place is still there' using errcode = '22023';
  end if;
  if v_state <> 'open' then
    raise exception 'this offer was already %', v_state using errcode = '22023';
  end if;
  -- A link, where one is shown, must be this account's own (0361).
  if p_token is not null then
    perform app_private.check_offer_link(p_offer, p_token);
  end if;
  -- The program's row lock, as 0083's guard takes it.
  select * into v_squad from public.programs where id = v_offer.squad_program_id for update;
  if v_squad.status <> 'open' then
    raise exception '% has closed', v_squad.name using errcode = '22023';
  end if;
  select * into v_reg from public.program_registrations
   where program_id = v_squad.id and player_id = v_offer.player_id;

  -- A free place, not counting the ones other offers hold (first to answer,
  -- first in). A child whose registration already holds one needs no other.
  if v_squad.capacity is not null and coalesce(v_reg.status::text, '') not in ('approved', 'pending') then
    select count(*) into v_taken from public.program_registrations r
     where r.program_id = v_squad.id and r.status in ('approved', 'pending');
    select v_taken + count(*) into v_taken from public.registration_requests q
     where q.program_id = v_squad.id and q.status = 'pending';
    if v_taken >= v_squad.capacity then
      raise exception 'the squad is full — the club offered a place it no longer has' using errcode = '22023';
    end if;
  end if;

  -- The Code of Conduct (0364): signed before the place is taken. Dormant
  -- unless the club asks for one.
  if (app_private.conduct_document(v_offer.academy_id, 'parents') is not null
      or app_private.conduct_document(v_offer.academy_id, 'players') is not null)
     and not app_private.conduct_signed(v_offer.player_id) then
    raise exception 'Sign the Code of Conduct first — read it and type your full name.' using errcode = '22023';
  end if;

  -- A deposit holds the place (the `offers` switch): the yes is kept, the
  -- membership waits for the money. Never where PlayFootball comes first and
  -- is not confirmed — no money before the club can say the child may play.
  select * into v_player from public.players where id = v_offer.player_id;
  if app_private.feature_on(v_offer.academy_id, 'offers')
     and coalesce(v_reg.status::text, '') <> 'approved'
     and not (v_squad.requires_official_rego and v_player.official_status not in ('registered', 'not_required')) then
    select pr.id into v_fee from public.payment_requests pr
     where pr.program_id = v_squad.id and pr.archived_at is null
     limit 1;
    if v_fee is not null then
      v_q := public.quote_payment(v_fee, v_offer.player_id);
      if coalesce((v_q->>'deposit_cents')::integer, 0) > 0 and coalesce(v_q->>'deposit_status', 'unpaid') <> 'paid' then
        update public.offers set accept_started_at = coalesce(accept_started_at, now()) where id = p_offer;
        return jsonb_build_object(
          'registration_id', null, 'payment_request_id', v_fee, 'player_id', v_offer.player_id,
          'needs_deposit', true, 'deposit_cents', (v_q->>'deposit_cents')::integer,
          'deposit_status', v_q->>'deposit_status', 'waiting_for', 'deposit');
      end if;
    end if;
  end if;

  v_res := app_private.complete_offer(p_offer, v_me);
  return v_res;
end;
$fn$;

drop function if exists public.decline_offer(uuid);
create or replace function public.decline_offer(p_offer uuid, p_reason text default null)
returns void
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_offer public.offers;
  v_team  uuid;
begin
  select * into v_offer from public.offers where id = p_offer;
  if v_offer.id is null or not coalesce(app_private.is_guardian_of(v_offer.player_id), false) then
    raise exception 'that offer is not yours to answer' using errcode = '42501';
  end if;
  if app_private.offer_state(v_offer.status, v_offer.expires_at) <> 'open' then
    raise exception 'this offer is no longer open' using errcode = '22023';
  end if;
  update public.offers
     set status = 'declined', decided_at = now(), accept_started_at = null,
         decline_reason = nullif(left(btrim(coalesce(p_reason, '')), 300), '')
   where id = p_offer;
  update public.offer_links set used_at = coalesce(used_at, now()) where offer_id = p_offer;

  -- A returning child whose family says no is leaving: off the squad, so
  -- the place is free and nobody picks them for a game.
  if v_offer.kind = 'returning' then
    select team_id into v_team from public.programs where id = v_offer.squad_program_id;
    update public.players set team_id = null, updated_at = now()
     where id = v_offer.player_id and team_id = v_team;
  end if;
end;
$fn$;

-- The deposit lands: the place that was waiting for it becomes a membership.
-- Whoever marked the payment paid — Stripe's webhook, or the Treasurer by
-- hand — did not have to know there was an offer.
create or replace function public.payments_complete_offer()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  o record;
begin
  if new.status <> 'paid' or new.player_id is null then
    return new;
  end if;
  for o in
    select f.id, f.academy_id
      from public.offers f
      join public.payment_requests pr on pr.id = new.request_id and pr.program_id = f.squad_program_id
     where f.player_id = new.player_id and f.status = 'open' and f.accept_started_at is not null
  loop
    if app_private.feature_on(o.academy_id, 'offers') then
      begin
        perform app_private.complete_offer(o.id, new.profile_id);
        insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload)
        select o.academy_id, g.profile_id, 'offer', 'The place is yours',
               'The deposit is in and the place is confirmed.', '/offer/' || o.id,
               jsonb_build_object('offer_id', o.id)
          from (select pg.profile_id from public.player_guardians pg where pg.player_id = new.player_id
                union select pl.profile_id from public.players pl where pl.id = new.player_id and pl.profile_id is not null) g;
      exception when others then
        -- The money is the money: a place that cannot be made (the club
        -- closed the squad) is for the club to sort out, never a reason to
        -- refuse Stripe's word that it was paid.
        null;
      end;
    end if;
  end loop;
  return new;
end;
$fn$;
drop trigger if exists payments_complete_offer on public.payments;
create trigger payments_complete_offer
  after insert or update of status on public.payments
  for each row execute function public.payments_complete_offer();
revoke execute on function public.payments_complete_offer() from public, anon, authenticated;

-- my_offers (0221), with what the new page shows: the club, whether the
-- family has said yes and the deposit is awaited, and the fee as ONE total
-- with its split.
create or replace function public.my_offers()
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id',               o.id,
           'kind',             o.kind,
           'player_id',        o.player_id,
           'player',           pl.full_name,
           'squad_program',    sp.name,
           'squad_program_id', sp.id,
           'squad',            (select t.name from public.teams t where t.id = sp.team_id),
           'season',           sp.season,
           'trial',            tp.name,
           'fee_cents',        fee.amount_cents,
           'expires_at',       o.expires_at,
           'state',            case when o.status = 'open' and o.expires_at >= now() and o.accept_started_at is not null
                                    then 'awaiting_deposit' else app_private.offer_state(o.status, o.expires_at) end,
           'decided_at',       o.decided_at,
           'registration_id',  o.registration_id,
           'registration_status', (select r.status from public.program_registrations r where r.id = o.registration_id),
           -- 0362
           'academy_id',       o.academy_id,
           'club',             a.name,
           'offers_on',        app_private.feature_on(o.academy_id, 'offers'),
           'requires_playfootball', sp.requires_official_rego and pl.official_status not in ('registered', 'not_required'),
           'fee_request_id',   fee.id,
           'fee',              case when fee.id is not null then public.quote_payment(fee.id, o.player_id) end,
           'can_pay',          coalesce((select b.charges_enabled from public.academy_billing b where b.academy_id = o.academy_id), false)
         ) order by o.expires_at), '[]'::jsonb)
    from public.offers o
    join public.players pl on pl.id = o.player_id
    join public.academies a on a.id = o.academy_id
    join public.programs sp on sp.id = o.squad_program_id
    left join public.program_registrations tr on tr.id = o.trial_registration_id
    left join public.programs tp on tp.id = tr.program_id
    left join lateral (select pr.id, pr.amount_cents from public.payment_requests pr
                        where pr.program_id = sp.id and pr.archived_at is null limit 1) fee on true
   where exists (select 1 from public.player_guardians pg where pg.player_id = o.player_id and pg.profile_id = auth.uid())
      or pl.profile_id = auth.uid();
$fn$;

revoke execute on function public.accept_offer(uuid, text) from public, anon;
revoke execute on function public.decline_offer(uuid, text) from public, anon;
revoke execute on function public.open_offer_link(uuid, text) from public, anon;
revoke execute on function public.my_offers() from public, anon;
grant execute on function public.accept_offer(uuid, text) to authenticated;
grant execute on function public.decline_offer(uuid, text) to authenticated;
grant execute on function public.open_offer_link(uuid, text) to authenticated;
grant execute on function public.my_offers() to authenticated;
