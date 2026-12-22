-- 0370: the Treasurer's Xero files, and casual-staff pay (hiro item 11;
-- switch `xero_export`).
--
-- hiro: "Xero export: payments, refunds, fees, referee and casual-staff pay
-- by date range in Xero's import format."
--
-- What was there: `finance_export` (0143, 0365) — one row per child per fee
-- for a spreadsheet — the referee pay tracker (0163, 0220: runs the league
-- marks paid; tracking only) and `refunds` (0145, 0288). Nothing in a shape
-- Xero imports, and no record at all of what a club pays its casual staff.
--
-- What this adds, all of it dormant until the organisation adds the switch:
--
--   · `xero_settings`     — the Treasurer's mapping: for each KIND of money
--                           (a squad's fee, a camp's, a team levy, kit, the
--                           card fee, a league's entry fees, referee pay,
--                           casual-staff pay) an account code, a tax type
--                           and a tracking option.
--   · `casual_staff_pay`  — who, the day, hours or sessions, the rate, the
--                           amount, and when it was paid. TRACKING ONLY:
--                           Squadroom pays nobody (as for referees, parked
--                           3 Nov 2026). No bank details are kept.
--   · `xero_rows(club, from, to)` — the money of a date range as plain rows
--                           in three lists; the app shapes them into Xero's
--                           three CSV templates with the mapping
--                           (`lib/xero.ts`), so the preview on the screen
--                           and the file are the same rows.
--
-- The three lists, and the Xero template each becomes:
--   fees   → Sales invoices import  (what was asked of each family)
--   bank   → Bank statement import, pre-coded  (money in: payments; money
--            out: refunds; a league's entry fees received)
--   bills  → Bills import  (referee pay runs marked paid; casual-staff pay)
--
-- Names: a row carries what `finance_export` already carries and no more —
-- the paying adult as the contact, the fee's title with the player's name
-- in the description. No date of birth, phone, address or medical detail.
-- The money role only (`may_run_club(…, 'money')`).

create table if not exists public.xero_settings (
  academy_id uuid primary key references public.academies(id) on delete cascade,
  mapping    jsonb not null default '{}'::jsonb check (jsonb_typeof(mapping) = 'object'),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.casual_staff_pay (
  id           uuid primary key default gen_random_uuid(),
  academy_id   uuid not null references public.academies(id) on delete cascade,
  person_name  text not null check (length(btrim(person_name)) between 2 and 80),
  worked_on    date not null,
  unit         text not null default 'hours' check (unit in ('hours', 'sessions')),
  quantity     numeric(6, 2) not null check (quantity > 0 and quantity <= 999),
  rate_cents   integer not null check (rate_cents between 0 and 1000000),
  amount_cents integer not null check (amount_cents >= 0),
  note         text check (note is null or length(note) <= 200),
  paid_on      date,
  created_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint casual_staff_pay_id_academy_key unique (id, academy_id)
);
create index if not exists casual_staff_pay_academy_idx on public.casual_staff_pay (academy_id, worked_on desc);

-- Closed to every browser, and saying so (test-rls 249).
alter table public.xero_settings enable row level security;
alter table public.casual_staff_pay enable row level security;
revoke all on public.xero_settings, public.casual_staff_pay from public, anon, authenticated;
drop policy if exists xero_settings_server_only on public.xero_settings;
create policy xero_settings_server_only on public.xero_settings
  as restrictive for all to anon, authenticated using (false) with check (false);
drop policy if exists casual_staff_pay_server_only on public.casual_staff_pay;
create policy casual_staff_pay_server_only on public.casual_staff_pay
  as restrictive for all to anon, authenticated using (false) with check (false);

/** The money role of an organisation that has added the Xero export. Raises otherwise. */
create or replace function app_private.xero_gate(p_academy uuid)
returns void
language plpgsql stable security definer set search_path = public as $fn$
begin
  if auth.uid() is null or not coalesce(app_private.may_run_club(p_academy, 'money'), false) then
    raise exception 'Only the people who look after the club''s money can do this.' using errcode = '42501';
  end if;
  if not app_private.feature_on(p_academy, 'xero_export') then
    raise exception 'Add the Xero export first (More → Add features).' using errcode = '42501';
  end if;
end;
$fn$;
revoke execute on function app_private.xero_gate(uuid) from public, anon;

-- ---------------------------------------------------------------------------
-- The mapping.
-- ---------------------------------------------------------------------------
create or replace function public.xero_mapping(p_academy uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
begin
  if auth.uid() is null or not app_private.feature_on(p_academy, 'xero_export')
     or not coalesce(app_private.may_run_club(p_academy, 'money'), false) then
    return null;
  end if;
  return jsonb_build_object(
    'mapping', coalesce((select s.mapping from public.xero_settings s where s.academy_id = p_academy), '{}'::jsonb),
    'updated_at', (select s.updated_at from public.xero_settings s where s.academy_id = p_academy),
    'club', (select a.name from public.academies a where a.id = p_academy),
    'type', (select a.type::text from public.academies a where a.id = p_academy)
  );
end;
$fn$;
revoke execute on function public.xero_mapping(uuid) from public, anon;
grant execute on function public.xero_mapping(uuid) to authenticated;

/**
 * Save the mapping: `{ tracking_name, kinds: { <kind>: { account, tax,
 * tracking, tracking_option } } }`. Kept as given after a check of its
 * shape; an account code is letters, digits, dots and dashes (Xero's own
 * rule is up to ten characters).
 */
create or replace function public.save_xero_settings(p_academy uuid, p_mapping jsonb)
returns void
language plpgsql security definer set search_path = public as $fn$
declare
  k text;
  v jsonb;
begin
  perform app_private.xero_gate(p_academy);
  if p_mapping is null or jsonb_typeof(p_mapping) <> 'object' or length(p_mapping::text) > 8000 then
    raise exception 'That mapping could not be read.' using errcode = '22023';
  end if;
  if length(coalesce(p_mapping->>'tracking_name', '')) > 100 then
    raise exception 'A tracking category''s name is at most 100 characters.' using errcode = '22023';
  end if;
  for k, v in select key, value from jsonb_each(coalesce(p_mapping->'kinds', '{}'::jsonb)) loop
    if coalesce(v->>'account', '') !~ '^[A-Za-z0-9.\-]{0,10}$' then
      raise exception 'An account code is up to ten letters, digits, dots or dashes (as in Xero''s chart of accounts).' using errcode = '22023';
    end if;
    if coalesce(v->>'tax', '') not in ('', 'GST on Income', 'GST Free Income', 'GST on Expenses', 'GST Free Expenses', 'BAS Excluded') then
      raise exception 'That tax type is not one of Xero''s.' using errcode = '22023';
    end if;
    if coalesce(v->>'tracking', 'none') not in ('none', 'team', 'program', 'fixed') or length(coalesce(v->>'tracking_option', '')) > 100 then
      raise exception 'That tracking choice could not be read.' using errcode = '22023';
    end if;
  end loop;
  insert into public.xero_settings (academy_id, mapping, updated_by)
  values (p_academy, p_mapping, auth.uid())
  on conflict (academy_id) do update set mapping = excluded.mapping, updated_by = excluded.updated_by, updated_at = now();
end;
$fn$;
revoke execute on function public.save_xero_settings(uuid, jsonb) from public, anon;
grant execute on function public.save_xero_settings(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Casual-staff pay: a record, never a payment.
-- ---------------------------------------------------------------------------
create or replace function public.staff_pay(p_academy uuid, p_from date default null, p_to date default null)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
begin
  if auth.uid() is null or not app_private.feature_on(p_academy, 'xero_export')
     or not coalesce(app_private.may_run_club(p_academy, 'money'), false) then
    return null;
  end if;
  return jsonb_build_object(
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id, 'person_name', s.person_name, 'worked_on', s.worked_on, 'unit', s.unit, 'quantity', s.quantity,
               'rate_cents', s.rate_cents, 'amount_cents', s.amount_cents, 'note', s.note, 'paid_on', s.paid_on)
               order by s.worked_on desc, s.created_at desc)
        from public.casual_staff_pay s
       where s.academy_id = p_academy
         and (p_from is null or s.worked_on >= p_from)
         and (p_to is null or s.worked_on <= p_to)), '[]'::jsonb),
    'unpaid_cents', (select coalesce(sum(s.amount_cents), 0) from public.casual_staff_pay s where s.academy_id = p_academy and s.paid_on is null),
    'people', coalesce((select jsonb_agg(distinct s.person_name) from public.casual_staff_pay s where s.academy_id = p_academy), '[]'::jsonb)
  );
end;
$fn$;
revoke execute on function public.staff_pay(uuid, date, date) from public, anon;
grant execute on function public.staff_pay(uuid, date, date) to authenticated;

/**
 * Add or change a record. `p_data`: person_name, worked_on, unit (hours or
 * sessions), quantity, rate_cents, note, paid_on. The amount is the
 * database's own sum (quantity × rate, to the cent), never the screen's.
 */
create or replace function public.save_staff_pay(p_academy uuid, p_id uuid, p_data jsonb)
returns uuid
language plpgsql security definer set search_path = public as $fn$
declare
  v_id     uuid := p_id;
  v_name   text := btrim(coalesce(p_data->>'person_name', ''));
  v_unit   text := coalesce(nullif(p_data->>'unit', ''), 'hours');
  v_qty    numeric;
  v_rate   integer;
  v_day    date;
  v_paid   date;
begin
  perform app_private.xero_gate(p_academy);
  if length(v_name) < 2 or length(v_name) > 80 then
    raise exception 'Who was it? Type their name.' using errcode = '22023';
  end if;
  if v_unit not in ('hours', 'sessions') then
    raise exception 'Hours or sessions.' using errcode = '22023';
  end if;
  begin
    v_qty := (p_data->>'quantity')::numeric;
    v_rate := (p_data->>'rate_cents')::integer;
    v_day := (p_data->>'worked_on')::date;
    v_paid := nullif(p_data->>'paid_on', '')::date;
  exception when others then
    raise exception 'Check the day, the number of % and the rate.', v_unit using errcode = '22023';
  end;
  if v_qty is null or v_qty <= 0 or v_qty > 999 or v_rate is null or v_rate < 0 or v_rate > 1000000 or v_day is null then
    raise exception 'Check the day, the number of % and the rate.', v_unit using errcode = '22023';
  end if;
  if v_id is null then
    insert into public.casual_staff_pay (academy_id, person_name, worked_on, unit, quantity, rate_cents, amount_cents, note, paid_on, created_by)
    values (p_academy, v_name, v_day, v_unit, v_qty, v_rate, round(v_qty * v_rate)::integer,
            nullif(left(btrim(coalesce(p_data->>'note', '')), 200), ''), v_paid, auth.uid())
    returning id into v_id;
  else
    update public.casual_staff_pay
       set person_name = v_name, worked_on = v_day, unit = v_unit, quantity = v_qty, rate_cents = v_rate,
           amount_cents = round(v_qty * v_rate)::integer,
           note = nullif(left(btrim(coalesce(p_data->>'note', '')), 200), ''), paid_on = v_paid, updated_at = now()
     where id = v_id and academy_id = p_academy;
    if not found then
      raise exception 'not authorised' using errcode = '42501';
    end if;
  end if;
  return v_id;
end;
$fn$;
revoke execute on function public.save_staff_pay(uuid, uuid, jsonb) from public, anon;
grant execute on function public.save_staff_pay(uuid, uuid, jsonb) to authenticated;

/** Mark a record paid on a day (null: not paid after all), or remove it. */
create or replace function public.mark_staff_pay(p_id uuid, p_paid_on date default null, p_delete boolean default false)
returns void
language plpgsql security definer set search_path = public as $fn$
declare
  v_academy uuid;
begin
  select academy_id into v_academy from public.casual_staff_pay where id = p_id;
  if v_academy is null then
    raise exception 'not authorised' using errcode = '42501';
  end if;
  perform app_private.xero_gate(v_academy);
  if coalesce(p_delete, false) then
    delete from public.casual_staff_pay where id = p_id;
  else
    update public.casual_staff_pay set paid_on = p_paid_on, updated_at = now() where id = p_id;
  end if;
end;
$fn$;
revoke execute on function public.mark_staff_pay(uuid, date, boolean) from public, anon;
grant execute on function public.mark_staff_pay(uuid, date, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- The money of a date range, as rows.
-- ---------------------------------------------------------------------------

/** The kind of money a fee is, for the mapping: its program's kind, a team's levy, or the whole club's. */
create or replace function app_private.xero_fee_kind(p_request uuid)
returns text
language sql stable security definer set search_path = public as $fn$
  select case when r.program_id is not null then coalesce((select 'program:' || p.kind::text from public.programs p where p.id = r.program_id), 'program:other')
              when exists (select 1 from public.programs p where p.payment_request_id = r.id)
                then (select 'program:' || p.kind::text from public.programs p where p.payment_request_id = r.id limit 1)
              when r.team_id is not null then 'team_fee'
              else 'club_fee' end
    from public.payment_requests r where r.id = p_request;
$fn$;
revoke execute on function app_private.xero_fee_kind(uuid) from public, anon;

create or replace function public.xero_rows(p_academy uuid, p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_tz text;
begin
  perform app_private.xero_gate(p_academy);
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then
    raise exception 'Choose a first and a last day, at most about a year apart.' using errcode = '22023';
  end if;
  select coalesce(a.timezone, 'Australia/Sydney') into v_tz from public.academies a where a.id = p_academy;

  return jsonb_build_object(
    'from', p_from, 'to', p_to,
    'club', (select a.name from public.academies a where a.id = p_academy),

    -- FEES: what was asked of each family, a fee and a child at a time, by the day the fee was raised.
    -- The total is what THIS family owes (the sibling discount as the family has it, less a voucher);
    -- kit inside it (0367) is its own line so it can go to its own account.
    'fees', coalesce((
      select jsonb_agg(jsonb_build_object(
               'kind', f.kind, 'date', f.raised, 'due', f.due,
               'number', 'SQ-' || upper(substr(md5(f.request_id::text || f.player_id::text), 1, 8)),
               'contact', coalesce(f.guardian, f.player),
               'description', f.title || ' — ' || f.player,
               'amount_cents', f.total - f.kit, 'kit_cents', f.kit,
               'team', f.team, 'program', f.program)
               order by f.raised, f.title, f.player)
        from (
          select r.id as request_id, pl.id as player_id, r.title, pl.full_name as player,
                 app_private.xero_fee_kind(r.id) as kind,
                 (r.created_at at time zone v_tz)::date as raised,
                 coalesce(r.due_on, (r.created_at at time zone v_tz)::date) as due,
                 g.full_name as guardian,
                 greatest(0, coalesce(app_private.fee_base_cents(r.id, pl.id, null), r.amount_cents) - app_private.voucher_cents(r.id, pl.id)) as total,
                 least(app_private.kit_cents(r.id, pl.id),
                       greatest(0, coalesce(app_private.fee_base_cents(r.id, pl.id, null), r.amount_cents) - app_private.voucher_cents(r.id, pl.id))) as kit,
                 coalesce((select t.name from public.teams t where t.id = r.team_id),
                          (select t.name from public.programs p join public.teams t on t.id = p.team_id where p.id = r.program_id),
                          (select t.name from public.teams t where t.id = pl.team_id)) as team,
                 (select p.name from public.programs p where p.id = r.program_id) as program
            from public.payment_requests r
            join public.players pl
              on pl.academy_id = r.academy_id
             and (r.team_id is null or pl.team_id = r.team_id)
             and (r.program_id is null or app_private.is_in_program(r.program_id, pl.id))
            left join lateral (
              select pr.full_name
                from public.player_guardians pg join public.profiles pr on pr.id = pg.profile_id
               where pg.player_id = pl.id
               order by pg.is_primary desc nulls last, pg.created_at limit 1) g on true
           where r.academy_id = p_academy
             and r.archived_at is null
             and r.per_player
             and (r.created_at at time zone v_tz)::date between p_from and p_to
        ) f
       where f.total > 0), '[]'::jsonb),

    -- BANK: money in and out, by the day it happened. A payment marked paid (Stripe's webhook, or
    -- recorded by hand); its card fee, where the club passes it on, as its own line; a refund issued,
    -- as money out; a league's entry fees received.
    'bank', coalesce((
      select jsonb_agg(b.row order by b.at, b.ord)
        from (
          select (pay.paid_at at time zone v_tz)::date as at, 1 as ord,
                 jsonb_build_object(
                   'kind', app_private.xero_fee_kind(r.id), 'date', (pay.paid_at at time zone v_tz)::date,
                   'amount_cents', pay.amount_cents,
                   'payee', coalesce(payer.full_name, 'A family'),
                   'description', r.title || coalesce(' — ' || pl.full_name, '')
                                  || case pay.part when 'deposit' then ' (deposit)' when 'balance' then ' (balance)' else '' end,
                   'reference', coalesce(pay.stripe_payment_intent, case when pay.method = 'by_hand' then 'Recorded by hand' else 'Squadroom' end),
                   'team', coalesce((select t.name from public.teams t where t.id = r.team_id), (select t.name from public.teams t where t.id = pl.team_id)),
                   'program', (select p.name from public.programs p where p.id = r.program_id or p.payment_request_id = r.id limit 1)) as row
            from public.payments pay
            join public.payment_requests r on r.id = pay.request_id
            left join public.players pl on pl.id = pay.player_id
            left join public.profiles payer on payer.id = pay.profile_id
           where pay.academy_id = p_academy
             and pay.status in ('paid', 'refunded')
             and pay.paid_at is not null
             and (pay.paid_at at time zone v_tz)::date between p_from and p_to
          union all
          select (pay.paid_at at time zone v_tz)::date, 2,
                 jsonb_build_object(
                   'kind', 'card_fee', 'date', (pay.paid_at at time zone v_tz)::date,
                   'amount_cents', pay.card_fee_cents,
                   'payee', coalesce(payer.full_name, 'A family'),
                   'description', 'Card processing fee passed on — ' || r.title,
                   'reference', coalesce(pay.stripe_payment_intent, 'Squadroom'),
                   'team', null, 'program', null)
            from public.payments pay
            join public.payment_requests r on r.id = pay.request_id
            left join public.profiles payer on payer.id = pay.profile_id
           where pay.academy_id = p_academy
             and pay.status in ('paid', 'refunded')
             and pay.paid_at is not null
             and coalesce(pay.card_fee_cents, 0) > 0
             and (pay.paid_at at time zone v_tz)::date between p_from and p_to
          union all
          select (rf.issued_at at time zone v_tz)::date, 3,
                 jsonb_build_object(
                   'kind', app_private.xero_fee_kind(r.id), 'refund', true, 'date', (rf.issued_at at time zone v_tz)::date,
                   'amount_cents', -rf.amount_cents,
                   'payee', coalesce(payer.full_name, 'A family'),
                   'description', 'Refund: ' || r.title || coalesce(' — ' || pl.full_name, ''),
                   'reference', coalesce(rf.stripe_refund_id, 'Recorded by hand'),
                   'team', (select t.name from public.teams t where t.id = pl.team_id),
                   'program', (select p.name from public.programs p where p.id = r.program_id or p.payment_request_id = r.id limit 1))
            from public.refunds rf
            join public.payments pay on pay.id = rf.payment_id
            join public.payment_requests r on r.id = pay.request_id
            left join public.players pl on pl.id = rf.player_id
            left join public.profiles payer on payer.id = pay.profile_id
           where rf.academy_id = p_academy
             and rf.status = 'issued'
             and rf.issued_at is not null
             and (rf.issued_at at time zone v_tz)::date between p_from and p_to
          union all
          select (ef.paid_at at time zone v_tz)::date, 4,
                 jsonb_build_object(
                   'kind', 'entry_fee', 'date', (ef.paid_at at time zone v_tz)::date,
                   'amount_cents', ef.amount_cents,
                   'payee', coalesce((select a.name from public.academies a where a.id = ef.club_academy_id), ce.display_name, 'A club'),
                   'description', 'Entry fee: ' || c.name || coalesce(' — ' || ce.display_name, ''),
                   'reference', coalesce(ef.method, 'Squadroom'),
                   'team', ce.display_name, 'program', c.name)
            from public.entry_fees ef
            join public.competitions c on c.id = ef.competition_id
            left join public.competition_entries ce on ce.id = ef.entry_id
           where ef.academy_id = p_academy
             and ef.status::text = 'paid'
             and ef.paid_at is not null
             and (ef.paid_at at time zone v_tz)::date between p_from and p_to
        ) b), '[]'::jsonb),

    -- BILLS: what the organisation paid people. A referee's share of a run the league marked paid;
    -- a casual-staff record, by the day worked. Tracking only — nothing here was paid by Squadroom.
    'bills', coalesce((
      select jsonb_agg(x.row order by x.at, x.who)
        from (
          select (run.paid_at at time zone v_tz)::date as at, ref.full_name as who,
                 jsonb_build_object(
                   'kind', 'referee_pay', 'date', (run.paid_at at time zone v_tz)::date, 'due', (run.paid_at at time zone v_tz)::date,
                   'number', 'REF-' || upper(substr(md5(run.id::text || ref.id::text), 1, 8)),
                   'contact', ref.full_name,
                   'description', 'Referee fees ' || to_char(run.period_from, 'FMDD Mon') || ' to ' || to_char(run.period_to, 'FMDD Mon YYYY')
                                  || ' — ' || count(*) || case when count(*) = 1 then ' game' else ' games' end,
                   'quantity', 1, 'unit_cents', sum(it.amount_cents)::integer, 'amount_cents', sum(it.amount_cents)::integer,
                   'team', null, 'program', (select c.name from public.competitions c where c.id = run.competition_id)) as row
            from public.referee_payment_runs run
            join public.referee_payment_items it on it.run_id = run.id and it.status::text <> 'void'
            join public.referees ref on ref.id = it.referee_id
           where run.academy_id = p_academy
             and run.status::text = 'paid'
             and run.paid_at is not null
             and (run.paid_at at time zone v_tz)::date between p_from and p_to
           group by run.id, ref.id, ref.full_name
          union all
          select s.worked_on, s.person_name,
                 jsonb_build_object(
                   'kind', 'staff_pay', 'date', s.worked_on, 'due', coalesce(s.paid_on, s.worked_on),
                   'number', 'STAFF-' || upper(substr(md5(s.id::text), 1, 8)),
                   'contact', s.person_name,
                   'description', 'Casual staff: ' || trim(to_char(s.quantity, 'FM990.##'), '.') || ' ' || case when s.quantity = 1 then rtrim(s.unit, 's') else s.unit end
                                  || coalesce(' — ' || s.note, ''),
                   'quantity', s.quantity, 'unit_cents', s.rate_cents, 'amount_cents', s.amount_cents,
                   'team', null, 'program', null)
            from public.casual_staff_pay s
           where s.academy_id = p_academy
             and s.worked_on between p_from and p_to
        ) x), '[]'::jsonb)
  );
end;
$fn$;
revoke execute on function public.xero_rows(uuid, date, date) from public, anon;
grant execute on function public.xero_rows(uuid, date, date) to authenticated;
