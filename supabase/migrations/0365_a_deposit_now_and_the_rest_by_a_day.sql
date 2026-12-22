-- 0365: a deposit now, and the rest by a day.
--
-- hiro item 9 (Joey, 20 Dec 2026), behind the `conduct_deposits` switch.
--
-- THE DEPOSIT IS THE FIRST PART OF THE FEE'S OWN SCHEDULE. A fee is one
-- `payment_requests` row with one total; what a family owes and when has
-- always come from one function, quote_payment (0102), whose schedule the
-- checkout charges one part at a time. A deposit is part 1 of that schedule
-- — an amount, or a percentage of what THIS family owes after the sibling
-- discount and a voucher — due at once; the balance is the rest, in the
-- fee's own instalments, from the fee's own due date ("the rest by"). So:
--
--   · one total, shown with its split — never a second fee stacked on it;
--   · the checkout, the webhook, the card fee, pay later, the reminders, the
--     who-owes list and refunds are the ones fees already use, unchanged:
--     paying the deposit is paying part 1, and the balance is what is still
--     outstanding on the same fee, due on its due date;
--   · `payments.part` says which a payment was ('deposit' or 'balance'), so
--     the Treasurer's screens, the receipt and the finance export can tell.
--
-- "Non-refundable" is the club's WORDS, shown before a family pays and on
-- the Treasurer's refund list. A refund still goes through the one refund
-- path (0145, 0288) and is the Treasurer's decision.
--
-- BY HAND. A club with no card payments set up can record a deposit, and
-- then the balance, as received by hand (cash, a bank transfer). Only for a
-- fee that carries a deposit, only by the money role, only through
-- record_payment_by_hand, and the row says `method = 'by_hand'` and who
-- recorded it. Nobody — parent, owner, Treasurer — can write `payments`
-- directly, as before; Stripe's webhook is still the only thing that marks
-- a card payment paid.
--
-- With the switch off app_private.deposit_cents answers 0 and every function
-- below behaves exactly as it did.

alter table public.payment_requests
  add column if not exists deposit_cents          integer,
  add column if not exists deposit_bps            integer,
  add column if not exists deposit_non_refundable boolean not null default false;
do $$ begin
  alter table public.payment_requests
    add constraint payment_requests_deposit_check
    check ((deposit_cents is null or deposit_cents >= 100)
           and (deposit_bps is null or deposit_bps between 100 and 9900)
           and (deposit_cents is null or deposit_bps is null));
exception when duplicate_object then null; end $$;

alter table public.payments
  add column if not exists part        text,
  add column if not exists method      text,
  add column if not exists recorded_by uuid references public.profiles(id) on delete set null,
  add column if not exists hand_note   text;
do $$ begin
  alter table public.payments add constraint payments_part_check check (part is null or part in ('deposit', 'balance'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.payments add constraint payments_method_check check (method is null or method = 'by_hand');
exception when duplicate_object then null; end $$;

/**
 * The deposit on this fee for someone who owes p_net. 0 when the club has
 * not added the switch, the fee has none, or the deposit would be the whole
 * of what is owed (then there is nothing to split: it is simply paid).
 */
create or replace function app_private.deposit_cents(p_request uuid, p_net integer)
returns integer
language plpgsql stable security definer set search_path = public as $fn$
declare
  v public.payment_requests;
  d integer;
begin
  select * into v from public.payment_requests where id = p_request;
  if v.id is null or (v.deposit_cents is null and v.deposit_bps is null) then
    return 0;
  end if;
  if not app_private.feature_on(v.academy_id, 'conduct_deposits') then
    return 0;
  end if;
  d := coalesce(v.deposit_cents, round(coalesce(p_net, 0)::numeric * v.deposit_bps / 10000)::integer);
  if d is null or d <= 0 or d >= coalesce(p_net, 0) then
    return 0;
  end if;
  return d;
end;
$fn$;
revoke execute on function app_private.deposit_cents(uuid, integer) from public, anon;

-- The registration's own server asks the same question before there is a
-- player to quote for (pay on registration, 0262).
create or replace function public.deposit_cents_for(p_request uuid, p_net integer)
returns integer
language sql stable security definer set search_path = public as $fn$
  select app_private.deposit_cents(p_request, p_net);
$fn$;
revoke execute on function public.deposit_cents_for(uuid, integer) from public, anon, authenticated;
grant execute on function public.deposit_cents_for(uuid, integer) to service_role;

-- ---------------------------------------------------------------------------
-- quote_payment (0270), with the deposit as part 1. Without one the schedule
-- and every key are what they were.
-- ---------------------------------------------------------------------------
create or replace function public.quote_payment(p_request uuid, p_player uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_req       public.payment_requests;
  v_payer     uuid := auth.uid();
  v_rank      integer := 1;
  v_bps       integer := 0;
  v_ladder    integer[];
  v_gross     integer;
  v_net       integer;
  v_voucher   integer := 0;
  v_base      integer;
  v_schedule  jsonb := '[]'::jsonb;
  v_start     date;
  v_i         integer;
  v_amount    integer;
  v_paid      jsonb;
  v_next      integer := 0;
  v_dep       integer := 0;
  v_rest      integer;
  v_shift     integer := 0;
  v_status    text;
  v_dep_status text;
  v_owing     integer := 0;
begin
  select * into v_req from public.payment_requests where id = p_request;
  if v_req.id is null then
    return null;
  end if;
  if not (
    app_private.may_run_club(v_req.academy_id, 'money')
    or (p_player is not null and app_private.is_guardian_of(p_player))
    or (p_player is null and app_private.is_academy_member(v_req.academy_id))
  ) then
    return null;
  end if;

  -- 0365: on a fee with a deposit the club's quote is the FAMILY's quote. The
  -- sibling discount follows the adult who pays, so the Treasurer recording a
  -- part by hand must be given what that family owes, not what a stranger to
  -- the child would. (Fees without a deposit are quoted as they always were.)
  if p_player is not null and (v_req.deposit_cents is not null or v_req.deposit_bps is not null)
     and not coalesce(app_private.is_guardian_of(p_player), false) then
    v_payer := coalesce((select g.profile_id from public.player_guardians g
                          where g.player_id = p_player
                          order by g.is_primary desc nulls last, g.created_at limit 1), v_payer);
  end if;

  v_gross := v_req.amount_cents;
  if p_player is not null then
    select sibling_discount_bps into v_ladder from public.academies where id = v_req.academy_id;
    if coalesce(array_length(v_ladder, 1), 0) > 0 then
      v_rank := app_private.sibling_rank(p_request, p_player, v_payer);
      if v_rank > 1 then
        v_bps := v_ladder[least(v_rank - 1, array_length(v_ladder, 1))];
      end if;
    end if;
  end if;
  v_net := v_gross - round(v_gross::numeric * v_bps / 10000)::integer;
  v_voucher := app_private.voucher_cents(p_request, p_player);
  v_net := greatest(0, v_net - v_voucher);

  -- 0365: the deposit, part 1, due at once.
  v_dep := app_private.deposit_cents(p_request, v_net);
  v_rest := v_net - v_dep;
  if v_dep > 0 then
    v_shift := 1;
    select to_jsonb(p) into v_paid
      from (
        select pay.status, pay.paid_at
          from public.payments pay
         where pay.request_id = p_request
           and pay.player_id is not distinct from p_player
           and pay.instalment_seq = 1
         limit 1
      ) p;
    v_dep_status := coalesce(v_paid->>'status', 'unpaid');
    if v_dep_status not in ('paid', 'processing') then
      v_next := v_dep;
    end if;
    v_schedule := v_schedule || jsonb_build_object(
      'seq', 1,
      'due_on', current_date,
      'amount_cents', v_dep,
      'status', v_dep_status,
      'paid_at', v_paid->>'paid_at',
      'label', 'deposit'
    );
  end if;

  v_base := v_rest / v_req.instalments;
  v_start := coalesce(v_req.due_on, current_date);
  for v_i in 1..v_req.instalments loop
    v_amount := case
      when v_i = v_req.instalments then v_rest - (v_base * (v_req.instalments - 1))
      else v_base
    end;
    select to_jsonb(p) into v_paid
      from (
        select pay.status, pay.paid_at
          from public.payments pay
         where pay.request_id = p_request
           and pay.player_id is not distinct from p_player
           and pay.instalment_seq = v_i + v_shift
         limit 1
      ) p;
    v_status := coalesce(v_paid->>'status', 'unpaid');
    if v_next = 0 and v_status not in ('paid', 'processing') then
      v_next := v_amount;
    end if;
    if v_status not in ('paid', 'processing') then
      v_owing := v_owing + v_amount;
    end if;
    v_schedule := v_schedule || (jsonb_build_object(
      'seq', v_i + v_shift,
      'due_on', v_start + ((v_i - 1) * v_req.instalment_every_days),
      'amount_cents', v_amount,
      'status', v_status,
      'paid_at', v_paid->>'paid_at'
    ) || case when v_dep > 0 then jsonb_build_object('label', 'balance') else '{}'::jsonb end);
  end loop;

  return jsonb_build_object(
    'request_id', p_request,
    'player_id', p_player,
    'title', v_req.title,
    'currency', v_req.currency,
    'gross_cents', v_gross,
    'sibling_rank', v_rank,
    'discount_bps', v_bps,
    'discount_cents', v_gross - (v_gross - round(v_gross::numeric * v_bps / 10000)::integer),
    'voucher_cents', v_voucher,
    'voucher', (select jsonb_build_object('label', v.label, 'kind', v.kind, 'code', v.code::text)
                  from public.voucher_redemptions r join public.vouchers v on v.id = r.voucher_id
                 where r.request_id = p_request and r.player_id is not distinct from p_player limit 1),
    'net_cents', v_net,
    'instalments', v_req.instalments,
    'schedule', v_schedule,
    'outstanding_cents', (
      select coalesce(sum((s->>'amount_cents')::integer), 0)
        from jsonb_array_elements(v_schedule) s
       where s->>'status' not in ('paid', 'processing')
    ),
    -- 0270: the card fee on the next part to pay, where the club passes it on.
    'card_fee_cents', app_private.card_fee_cents(v_req.academy_id, v_next)
  ) || case when v_dep > 0 then jsonb_build_object(
    -- 0365: one total (net_cents) and its split.
    'deposit_cents', v_dep,
    'deposit_status', v_dep_status,
    'balance_cents', v_rest,
    'balance_owing_cents', v_owing,
    'balance_due_on', v_req.due_on,
    'deposit_non_refundable', v_req.deposit_non_refundable
  ) else '{}'::jsonb end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Which part a payment was. Set by the database from the fee, whoever wrote
-- the row (the checkout, the registration's payment moved onto the fee at
-- approval, a payment recorded by hand).
-- ---------------------------------------------------------------------------
create or replace function public.payments_part()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  v public.payment_requests;
begin
  select * into v from public.payment_requests where id = new.request_id;
  if v.id is not null and (v.deposit_cents is not null or v.deposit_bps is not null)
     and app_private.feature_on(v.academy_id, 'conduct_deposits') then
    new.part := case when new.instalment_seq = 1 and new.amount_cents < v.amount_cents then 'deposit'
                     when new.instalment_seq > 1 then 'balance'
                     else null end;
  elsif tg_op = 'UPDATE' and new.request_id is distinct from old.request_id then
    new.part := null;
  end if;
  return new;
end;
$fn$;
drop trigger if exists payments_part on public.payments;
create trigger payments_part
  before insert or update of request_id, instalment_seq, amount_cents on public.payments
  for each row execute function public.payments_part();
revoke execute on function public.payments_part() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The club sets it, on the program's fee.
-- ---------------------------------------------------------------------------
/**
 * A deposit on a program's fee: an amount (cents) OR a percentage, the day
 * the rest is due by, and whether the club calls it non-refundable. Both
 * null takes the deposit off. Once a family has paid anything on the fee the
 * split cannot change — their part 1 would stop meaning what it meant —
 * though the day and the words still can.
 */
create or replace function public.set_program_deposit(
  p_program uuid, p_deposit_cents integer, p_deposit_percent integer,
  p_rest_by date default null, p_non_refundable boolean default false)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_program public.programs;
  v_req     public.payment_requests;
  v_bps     integer := case when p_deposit_percent is null then null else p_deposit_percent * 100 end;
  v_dep     integer;
  v_changes boolean;
begin
  select * into v_program from public.programs where id = p_program;
  if v_program.id is null then
    raise exception 'no such program' using errcode = '22023';
  end if;
  if auth.uid() is null or not coalesce(app_private.may_run_club(v_program.academy_id, 'money'), false) then
    raise exception 'only the club''s admins or its Treasurer set a deposit' using errcode = '42501';
  end if;
  if not app_private.feature_on(v_program.academy_id, 'conduct_deposits') then
    raise exception 'add "Code of conduct and deposits" under More → Add features first' using errcode = '42501';
  end if;
  select * into v_req from public.payment_requests where id = v_program.payment_request_id;
  if v_req.id is null then
    raise exception 'set the fee first — a deposit is part of it' using errcode = '22023';
  end if;
  if p_deposit_cents is not null and p_deposit_percent is not null then
    raise exception 'a deposit is an amount or a percentage, not both' using errcode = '22023';
  end if;
  if p_deposit_percent is not null and (p_deposit_percent < 1 or p_deposit_percent > 99) then
    raise exception 'a percentage is between 1 and 99' using errcode = '22023';
  end if;
  v_dep := coalesce(p_deposit_cents, round(v_req.amount_cents::numeric * v_bps / 10000)::integer);
  if v_dep is not null and (v_dep < 100 or v_req.amount_cents - v_dep < 100) then
    raise exception 'the deposit and the rest must each be at least $1.00 of the % fee',
      '$' || to_char(v_req.amount_cents / 100.0, 'FM999,999,990.00') using errcode = '22023';
  end if;

  v_changes := v_req.deposit_cents is distinct from p_deposit_cents or v_req.deposit_bps is distinct from v_bps;
  if v_changes and exists (select 1 from public.payments pay
                            where pay.request_id = v_req.id and pay.status in ('paid', 'processing')) then
    raise exception 'a family has already paid on this fee, so the deposit cannot change now' using errcode = '22023';
  end if;

  update public.payment_requests
     set deposit_cents = p_deposit_cents,
         deposit_bps = v_bps,
         deposit_non_refundable = coalesce(p_non_refundable, false) and v_dep is not null,
         due_on = coalesce(p_rest_by, due_on),
         updated_at = now()
   where id = v_req.id;

  return jsonb_build_object('request_id', v_req.id, 'total_cents', v_req.amount_cents, 'deposit_cents', v_dep,
                            'balance_cents', v_req.amount_cents - coalesce(v_dep, 0),
                            'rest_by', coalesce(p_rest_by, v_req.due_on));
end;
$fn$;
revoke execute on function public.set_program_deposit(uuid, integer, integer, date, boolean) from public, anon;
grant execute on function public.set_program_deposit(uuid, integer, integer, date, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Received by hand.
-- ---------------------------------------------------------------------------
create or replace function public.record_payment_by_hand(p_request uuid, p_player uuid, p_note text default null)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_me    uuid := auth.uid();
  v_req   public.payment_requests;
  v_q     jsonb;
  v_part  jsonb;
  v_payer uuid;
  v_id    uuid;
begin
  select * into v_req from public.payment_requests where id = p_request;
  if v_req.id is null or v_me is null or not coalesce(app_private.may_run_club(v_req.academy_id, 'money'), false) then
    raise exception 'only the club''s admins or its Treasurer record a payment' using errcode = '42501';
  end if;
  if not app_private.feature_on(v_req.academy_id, 'conduct_deposits') then
    raise exception 'add "Code of conduct and deposits" under More → Add features first' using errcode = '42501';
  end if;
  if v_req.deposit_cents is null and v_req.deposit_bps is null then
    raise exception 'only a fee with a deposit is recorded by hand' using errcode = '22023';
  end if;
  if p_player is null or not exists (select 1 from public.players pl where pl.id = p_player and pl.academy_id = v_req.academy_id) then
    raise exception 'that player is not in this club' using errcode = '22023';
  end if;
  if not exists (select 1 from public.players pl
                  where pl.id = p_player
                    and (v_req.team_id is null or pl.team_id = v_req.team_id)
                    and (v_req.program_id is null or app_private.is_in_program(v_req.program_id, pl.id)
                         -- an offered place the family has said yes to, waiting on this very deposit (0361–0362)
                         or exists (select 1 from public.offers o
                                     where o.player_id = pl.id and o.squad_program_id = v_req.program_id
                                       and o.status = 'open' and o.accept_started_at is not null))) then
    raise exception 'that player is not on this fee' using errcode = '22023';
  end if;
  v_q := public.quote_payment(p_request, p_player);
  select s into v_part from jsonb_array_elements(v_q->'schedule') s
   where s->>'status' not in ('paid', 'processing')
   order by (s->>'seq')::integer limit 1;
  if v_part is null then
    raise exception 'nothing is left to pay on this' using errcode = '22023';
  end if;
  -- Whose payment it reads as: the child's first parent, or the player.
  select coalesce(
           (select pg.profile_id from public.player_guardians pg where pg.player_id = p_player
             order by pg.is_primary desc nulls last, pg.created_at limit 1),
           (select pl.profile_id from public.players pl where pl.id = p_player),
           v_me)
    into v_payer;

  insert into public.payments (academy_id, request_id, profile_id, player_id, amount_cents, currency, status, paid_at,
                               instalment_seq, method, recorded_by, hand_note)
  values (v_req.academy_id, p_request, v_payer, p_player, (v_part->>'amount_cents')::integer, v_req.currency, 'paid', now(),
          (v_part->>'seq')::integer, 'by_hand', v_me, nullif(btrim(coalesce(p_note, '')), ''))
  on conflict (request_id, player_id, instalment_seq)
  do update set status = 'paid', paid_at = now(), amount_cents = excluded.amount_cents, method = 'by_hand',
                recorded_by = excluded.recorded_by, hand_note = excluded.hand_note,
                stripe_session_id = null
  returning id into v_id;

  perform app_private.log_activity(v_req.academy_id, 'payment_recorded_by_hand', 'payment', v_id, v_req.title,
                                   jsonb_build_object('part', coalesce(v_part->>'label', 'fee'), 'amount_cents', (v_part->>'amount_cents')::integer));
  v_q := public.quote_payment(p_request, p_player);
  return jsonb_build_object('payment_id', v_id, 'part', v_part->>'label', 'amount_cents', (v_part->>'amount_cents')::integer,
                            'outstanding_cents', (v_q->>'outstanding_cents')::integer);
end;
$fn$;

/** A slip: take back a payment recorded by hand. Never one Stripe took, and never one with a refund against it. */
create or replace function public.unrecord_payment_by_hand(p_payment uuid)
returns void
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v public.payments;
begin
  select * into v from public.payments where id = p_payment;
  if v.id is null or auth.uid() is null or not coalesce(app_private.may_run_club(v.academy_id, 'money'), false) then
    raise exception 'only the club''s admins or its Treasurer change this' using errcode = '42501';
  end if;
  if v.method is distinct from 'by_hand' then
    raise exception 'that payment was not recorded by hand' using errcode = '22023';
  end if;
  if exists (select 1 from public.refunds r where r.payment_id = v.id) then
    raise exception 'a refund has been asked for on this payment' using errcode = '22023';
  end if;
  if exists (select 1 from public.payments later
              where later.request_id = v.request_id and later.player_id is not distinct from v.player_id
                and later.instalment_seq > v.instalment_seq and later.status in ('paid', 'processing')) then
    raise exception 'a later part has been paid — take that one back first' using errcode = '22023';
  end if;
  delete from public.payments where id = v.id;
end;
$fn$;

/** A refund of money that came by hand goes back by hand; the Treasurer ticks it. Stripe's go through the refund route. */
create or replace function public.refund_by_hand(p_refund uuid)
returns void
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_ref public.refunds;
  v_pay public.payments;
begin
  select * into v_ref from public.refunds where id = p_refund;
  if v_ref.id is null or auth.uid() is null or not coalesce(app_private.may_run_club(v_ref.academy_id, 'money'), false) then
    raise exception 'only the club can issue a refund' using errcode = '42501';
  end if;
  select * into v_pay from public.payments where id = v_ref.payment_id;
  if v_pay.method is distinct from 'by_hand' then
    raise exception 'that payment was taken by card — refund it through Stripe' using errcode = '22023';
  end if;
  if v_ref.status <> 'requested' then
    raise exception 'already %', v_ref.status using errcode = '22023';
  end if;
  update public.refunds set status = 'issued', issued_at = now(), issued_by = auth.uid(), note = 'Given back by hand'
   where id = v_ref.id;
  update public.payments set status = 'refunded', refunded_at = now() where id = v_pay.id;
end;
$fn$;

revoke execute on function public.record_payment_by_hand(uuid, uuid, text) from public, anon;
revoke execute on function public.unrecord_payment_by_hand(uuid) from public, anon;
revoke execute on function public.refund_by_hand(uuid) from public, anon;
grant execute on function public.record_payment_by_hand(uuid, uuid, text) to authenticated;
grant execute on function public.unrecord_payment_by_hand(uuid) to authenticated;
grant execute on function public.refund_by_hand(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- The readers. Each is its last definition with the deposit added; the
-- columns that were there are where they were.
-- ---------------------------------------------------------------------------
-- my_payment_requests (0270) with the deposit: one row for a fee that has one, and where it is up to.
drop function if exists public.my_payment_requests(uuid);
create function public.my_payment_requests(p_academy uuid)
returns table(request_id uuid, title text, description text, amount_cents integer, currency text, due_on date, closes_at timestamptz, team_name text, player_id uuid, player_name text, status text, paid_at timestamptz, can_pay boolean, voucher_cents integer, voucher_label text, promised_by date, payment_id uuid, card_fee_cents integer,
              deposit_cents integer, deposit_status text, balance_cents integer, total_cents integer, deposit_non_refundable boolean)
language sql stable security definer set search_path = public as $$
  with mine as (
    select pl.id, pl.full_name, pl.team_id
      from public.players pl
      join lateral (select 1) self_or_guardian on (pl.profile_id = auth.uid() or exists (select 1 from public.player_guardians pg where pg.player_id = pl.id and pg.profile_id = auth.uid()))
     where pl.academy_id = p_academy
  )
  select
    r.id, r.title, r.description, r.amount_cents, r.currency, r.due_on, r.closes_at,
    coalesce(t.name, pg2.name),
    case when r.per_player then m.id end,
    case when r.per_player then m.full_name end,
    -- 0365: a fee with a deposit is one row, and says where it is up to.
    case when dep.cents > 0 then
           case when dq.q->'schedule' @> '[{"status":"processing"}]'::jsonb then 'processing'
                when (dq.q->>'outstanding_cents')::integer = 0 then 'paid'
                when dq.q->>'deposit_status' = 'paid' then 'deposit_paid'
                else coalesce(p.status, 'unpaid') end
         else coalesce(p.status, 'unpaid') end,
    p.paid_at,
    coalesce(b.charges_enabled, false),
    app_private.voucher_cents(r.id, case when r.per_player then m.id end),
    (select v.label from public.voucher_redemptions vr join public.vouchers v on v.id = vr.voucher_id
      where vr.request_id = r.id and vr.player_id is not distinct from (case when r.per_player then m.id end) limit 1),
    (select pp.by_date from public.payment_promises pp
      where pp.request_id = r.id and pp.player_id is not distinct from (case when r.per_player then m.id end)),
    p.id,
    case when dep.cents > 0 then (dq.q->>'card_fee_cents')::integer
         else app_private.card_fee_cents(r.academy_id, greatest(0, r.amount_cents - app_private.voucher_cents(r.id, case when r.per_player then m.id end))) end,
    nullif(dep.cents, 0),
    case when dep.cents > 0 then dq.q->>'deposit_status' end,
    case when dep.cents > 0 then (dq.q->>'balance_owing_cents')::integer end,
    case when dep.cents > 0 then (dq.q->>'net_cents')::integer end,
    dep.cents > 0 and r.deposit_non_refundable
  from public.payment_requests r
  left join public.teams t on t.id = r.team_id
  left join public.programs pg2 on pg2.id = r.program_id
  left join public.academy_billing b on b.academy_id = r.academy_id
  left join mine m
    on r.per_player
   and (r.team_id is null or m.team_id = r.team_id)
   and (r.program_id is null or app_private.is_in_program(r.program_id, m.id))
  left join lateral (
    select public.quote_payment(r.id, case when r.per_player then m.id end) as q
     where r.deposit_cents is not null or r.deposit_bps is not null) dq on true
  left join lateral (select coalesce((dq.q->>'deposit_cents')::integer, 0) as cents) dep on true
  left join public.payments p
    on p.request_id = r.id
   and p.player_id is not distinct from (case when r.per_player then m.id end)
   and (dep.cents = 0 or p.instalment_seq = 1)
 where r.academy_id = p_academy
   and r.archived_at is null
   and (r.closes_at is null or r.closes_at > now())
   and (r.team_id is null or app_private.is_team_member(r.team_id))
   and (not r.per_player or m.id is not null)
   and (r.program_id is null or exists (
         select 1 from mine m2 where app_private.is_in_program(r.program_id, m2.id)))
   and app_private.is_academy_member(p_academy)
 order by r.due_on nulls last, r.created_at, m.full_name;
$$;
revoke execute on function public.my_payment_requests(uuid) from public, anon;
grant execute on function public.my_payment_requests(uuid) to authenticated;

-- payment_register (0236), the Treasurer's list for one fee: deposit paid and the rest to come is its own state.
drop function if exists public.payment_register(uuid);
create function public.payment_register(p_request uuid)
returns table (
  player_id    uuid,
  player_name  text,
  guardian     text,
  guardian_phone text,
  status       text,
  paid_at      timestamptz,
  amount_cents integer,
  promised_by  date,
  deposit_cents integer,
  balance_cents integer,
  by_hand      boolean
)
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_academy uuid;
  v_team    uuid;
  v_program uuid;
  v_per     boolean;
begin
  select r.academy_id, r.team_id, r.program_id, r.per_player
    into v_academy, v_team, v_program, v_per
    from public.payment_requests r where r.id = p_request;

  if v_academy is null or not coalesce(app_private.may_run_club(v_academy, 'money'), false) then
    raise exception 'not authorised' using errcode = '42501';
  end if;

  return query
    select
      pl.id, pl.full_name,
      g.full_name, g.phone::text,
      case when dep.cents > 0 then
             case when dq.q->'schedule' @> '[{"status":"processing"}]'::jsonb then 'processing'
                  when (dq.q->>'outstanding_cents')::integer = 0 then 'paid'
                  when dq.q->>'deposit_status' = 'paid' then 'deposit_paid'
                  else coalesce(p.status, 'unpaid') end
           else coalesce(p.status, 'unpaid') end,
      p.paid_at,
      case when dep.cents > 0 then (dq.q->>'net_cents')::integer else coalesce(p.amount_cents, r.amount_cents) end,
      (select pp.by_date from public.payment_promises pp where pp.request_id = p_request and pp.player_id = pl.id),
      nullif(dep.cents, 0),
      case when dep.cents > 0 then (dq.q->>'balance_owing_cents')::integer end,
      exists (select 1 from public.payments h where h.request_id = p_request and h.player_id = pl.id and h.method = 'by_hand' and h.status = 'paid')
    from public.players pl
    join public.payment_requests r on r.id = p_request
    left join lateral (
      select pr.full_name, pr.phone
        from public.player_guardians pg
        join public.profiles pr on pr.id = pg.profile_id
       where pg.player_id = pl.id
       order by pg.created_at
       limit 1
    ) g on true
    left join lateral (
      select public.quote_payment(p_request, pl.id) as q
       where r.deposit_cents is not null or r.deposit_bps is not null) dq on true
    left join lateral (select coalesce((dq.q->>'deposit_cents')::integer, 0) as cents) dep on true
    left join public.payments p on p.request_id = p_request and p.player_id = pl.id
     and (dep.cents = 0 or p.instalment_seq = 1)
   where pl.academy_id = v_academy
     and (v_team is null or pl.team_id = v_team)
     and (v_program is null or app_private.is_in_program(v_program, pl.id))
     and v_per
   order by (p.status is not null), pl.full_name;
end;
$fn$;
revoke execute on function public.payment_register(uuid) from public, anon;
grant execute on function public.payment_register(uuid) to authenticated;

-- finance_export (0236) with three columns: the deposit, what of it is paid, and the balance owing.
drop function if exists public.finance_export(uuid);
create function public.finance_export(p_academy uuid)
returns table (
  request_id    uuid,
  title         text,
  scope_kind    text,
  scope_name    text,
  due_on        date,
  instalments   integer,
  player_id     uuid,
  player_name   text,
  guardian_name text,
  guardian_phone text,
  fee_cents     integer,
  net_cents     integer,
  paid_cents    integer,
  outstanding_cents integer,
  status        text,
  paid_at       timestamptz,
  stripe_payment_intents text,
  deposit_cents integer,
  deposit_paid_cents integer,
  balance_cents integer
)
language plpgsql stable security definer set search_path = public as $fn$
begin
  if not coalesce(app_private.may_run_club(p_academy, 'money'), false) then
    raise exception 'only the club''s staff can export its finances' using errcode = '42501';
  end if;

  return query
    with rows_ as (
      select
        r.id as request_id, r.title, r.program_id, r.team_id, r.due_on, r.instalments, r.amount_cents,
        r.created_at,
        pl.id as player_id, pl.full_name as player_name,
        g.full_name as guardian_name, g.phone::text as guardian_phone,
        coalesce((q.quote->>'net_cents')::integer, r.amount_cents) as net_cents,
        coalesce((q.quote->>'outstanding_cents')::integer, r.amount_cents) as outstanding_cents,
        -- 0365: the deposit and the balance, told apart.
        nullif(coalesce((q.quote->>'deposit_cents')::integer, 0), 0) as deposit_cents,
        case when coalesce((q.quote->>'deposit_cents')::integer, 0) > 0
             then case when q.quote->>'deposit_status' = 'paid' then (q.quote->>'deposit_cents')::integer else 0 end end as deposit_paid_cents,
        case when coalesce((q.quote->>'deposit_cents')::integer, 0) > 0
             then (q.quote->>'balance_owing_cents')::integer end as balance_cents
      from public.payment_requests r
      join public.players pl
        on pl.academy_id = r.academy_id
       and (r.team_id is null or pl.team_id = r.team_id)
       and (r.program_id is null or app_private.is_in_program(r.program_id, pl.id))
      left join lateral (
        select pr.full_name, pr.phone
          from public.player_guardians pg
          join public.profiles pr on pr.id = pg.profile_id
         where pg.player_id = pl.id
         order by pg.created_at
         limit 1
      ) g on true
      left join lateral (
        select public.quote_payment(r.id, pl.id) as quote
      ) q on true
      where r.academy_id = p_academy
        and r.archived_at is null
        and r.per_player
    )
    select
      x.request_id,
      x.title,
      case when x.program_id is not null then 'program'
           when x.team_id is not null then 'team'
           else 'academy' end,
      coalesce(
        (select p.name from public.programs p where p.id = x.program_id),
        (select t.name from public.teams t where t.id = x.team_id)
      ),
      x.due_on,
      x.instalments,
      x.player_id,
      x.player_name,
      x.guardian_name,
      x.guardian_phone,
      x.amount_cents,
      x.net_cents,
      x.net_cents - x.outstanding_cents,
      x.outstanding_cents,
      case when x.outstanding_cents <= 0 then 'paid'
           when x.net_cents - x.outstanding_cents > 0 then 'part paid'
           else 'unpaid' end,
      (select max(p.paid_at) from public.payments p
        where p.request_id = x.request_id and p.player_id = x.player_id and p.status = 'paid'),
      (select string_agg(p.stripe_payment_intent, ' ' order by p.instalment_seq)
         from public.payments p
        where p.request_id = x.request_id and p.player_id = x.player_id and p.status = 'paid'
          and p.stripe_payment_intent is not null),
      x.deposit_cents,
      x.deposit_paid_cents,
      x.balance_cents
    from rows_ x
    order by x.created_at desc, x.player_name;
end;
$fn$;
revoke execute on function public.finance_export(uuid) from public, anon;
grant execute on function public.finance_export(uuid) to authenticated;

-- payment_receipt (0270): a deposit's receipt says so.
create or replace function public.payment_receipt(p_payment uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_pay public.payments;
  v_req public.payment_requests;
begin
  select * into v_pay from public.payments where id = p_payment;
  if v_pay.id is null then
    raise exception 'no such payment' using errcode = '22023';
  end if;
  if not (v_pay.profile_id = auth.uid()
          or (v_pay.player_id is not null and coalesce(app_private.is_guardian_of(v_pay.player_id), false))
          or coalesce(app_private.is_academy_staff(v_pay.academy_id), false)
          or coalesce(app_private.may_run_club(v_pay.academy_id, 'money'), false)) then
    raise exception 'this receipt is not yours to see' using errcode = '42501';
  end if;
  select * into v_req from public.payment_requests where id = v_pay.request_id;
  return jsonb_build_object(
    'id', v_pay.id,
    'club', (select jsonb_build_object('name', a.name, 'logo_url', a.logo_url, 'slug', a.slug) from public.academies a where a.id = v_pay.academy_id),
    'payer', (select pr.full_name from public.profiles pr where pr.id = v_pay.profile_id),
    'child', (select pl.full_name from public.players pl where pl.id = v_pay.player_id),
    'title', v_req.title,
    'description', v_req.description,
    'program', (select p.name from public.programs p where p.id = v_req.program_id),
    'amount_cents', v_pay.amount_cents,
    'card_fee_cents', coalesce(v_pay.card_fee_cents, 0),
    'total_cents', v_pay.amount_cents + coalesce(v_pay.card_fee_cents, 0),
    'currency', v_pay.currency,
    'status', v_pay.status,
    'paid_at', v_pay.paid_at,
    'refunded_at', v_pay.refunded_at,
    'instalment_seq', v_pay.instalment_seq,
    'instalments', v_req.instalments,
    -- 0365: a deposit says so, with what is left and by when.
    'part', v_pay.part,
    'by_hand', v_pay.method = 'by_hand',
    'deposit', case when v_pay.part is not null then (
       select jsonb_build_object('deposit_cents', (q->>'deposit_cents')::integer,
                                 'balance_owing_cents', (q->>'balance_owing_cents')::integer,
                                 'total_cents', (q->>'net_cents')::integer,
                                 'balance_due_on', q->>'balance_due_on',
                                 'non_refundable', (q->>'deposit_non_refundable')::boolean)
         from (select public.quote_payment(v_pay.request_id, v_pay.player_id) as q) x where q is not null) end,
    'stripe_payment_intent', v_pay.stripe_payment_intent,
    'voucher_cents', app_private.voucher_cents(v_pay.request_id, v_pay.player_id),
    'voucher_label', (select v.label from public.voucher_redemptions vr join public.vouchers v on v.id = vr.voucher_id
                       where vr.request_id = v_pay.request_id and vr.player_id is not distinct from v_pay.player_id limit 1)
  );
end;
$fn$;

-- refunds_to_issue (0236): a deposit's refund says so.
create or replace function public.refunds_to_issue(p_academy uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
begin
  if not coalesce(app_private.may_run_club(p_academy, 'money'), false) then
    raise exception 'only the club''s staff can see refunds' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id',            r.id,
             'status',        r.status,
             'amount_cents',  r.amount_cents,
             'reason',        r.reason,
             'requested_at',  r.requested_at,
             'issued_at',     r.issued_at,
             'note',          r.note,
             'player',        pl.full_name,
             'program',       (select p.name from public.programs p join public.program_registrations pr on pr.program_id = p.id where pr.id = r.registration_id),
             'paid_cents',    pay.amount_cents,
             'payment_intent', pay.stripe_payment_intent,
             -- 0365: a deposit's refund says it is one, and whether the club called it non-refundable.
             'part',          pay.part,
             'by_hand',       pay.method = 'by_hand',
             'non_refundable', pay.part = 'deposit' and coalesce((select q.deposit_non_refundable from public.payment_requests q where q.id = pay.request_id), false)
           ) order by (r.status = 'requested') desc, r.requested_at desc)
      from public.refunds r
      join public.players pl on pl.id = r.player_id
      join public.payments pay on pay.id = r.payment_id
     where r.academy_id = p_academy
  ), '[]'::jsonb);
end;
$fn$;
