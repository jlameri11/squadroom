-- 0368: the club's side of kit ordering (hiro item 10; switch `kit_orders`).
--
-- 0367 let a family choose kit and put its price on the fee's one total.
-- This is what the club does with it:
--
--   · the catalogue (`kit_catalogue`, `save_kit_item`, `archive_kit_item`)
--     and which programs order kit (`set_program_kit`);
--   · the order list (`kit_orders`): by item and size, by team, who has
--     paid, and what is NEW since the last order was marked as sent;
--   · marking an order as sent (`kit_mark_sent`), which gives it a reference
--     and takes its lines off the "new" list;
--   · the rows of the supplier's file (`kit_supplier_rows`): one row per
--     line — club, order reference, team, player, item, size, quantity, and
--     the name and number to print where the club prints them;
--   · the public registration page says what kit a program offers
--     (`public_programs`, each program's `kit`), so a family chooses on the
--     form. Nothing is added to the page for a club without the switch.
--
-- Who: the people who run the club's kit (`app_private.may_run_kit`: owners,
-- admins, the Registrar). Whether a line is paid is told only to those who
-- may see the club's money; a Registrar who may not gets the list without it.

-- ---------------------------------------------------------------------------
-- Where a line's fee is up to for its child. Sums, as who-owes reads them:
-- what this family owes on the fee (the sibling discount as the family has
-- it, the kit, less a voucher) against what is paid or clearing.
-- ---------------------------------------------------------------------------
create or replace function app_private.kit_fee_state(p_request uuid, p_player uuid, p_line_cents integer)
returns text
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_owed     integer;
  v_paid     integer;
  v_clearing integer;
  v_deposit  boolean;
begin
  if coalesce(p_line_cents, 0) = 0 then
    return 'included';
  end if;
  if p_request is null or p_player is null then
    return 'unpaid';
  end if;
  v_owed := greatest(0, coalesce(app_private.fee_base_cents(p_request, p_player, null), 0) - app_private.voucher_cents(p_request, p_player));
  select coalesce(sum(pay.amount_cents) filter (where pay.status = 'paid'), 0),
         coalesce(sum(pay.amount_cents) filter (where pay.status = 'processing'), 0)
    into v_paid, v_clearing
    from public.payments pay
   where pay.request_id = p_request and pay.player_id = p_player;
  if v_paid >= v_owed then
    return 'paid';
  end if;
  if v_clearing > 0 then
    return 'clearing';
  end if;
  if v_paid > 0 then
    select (r.deposit_cents is not null or r.deposit_bps is not null) into v_deposit from public.payment_requests r where r.id = p_request;
    return case when v_deposit then 'deposit_paid' else 'part_paid' end;
  end if;
  return 'unpaid';
end;
$fn$;
revoke execute on function app_private.kit_fee_state(uuid, uuid, integer) from public, anon;

-- ---------------------------------------------------------------------------
-- The catalogue.
-- ---------------------------------------------------------------------------
create or replace function public.kit_catalogue(p_academy uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
begin
  if auth.uid() is null or not app_private.feature_on(p_academy, 'kit_orders')
     or not coalesce(app_private.may_run_kit(p_academy), false) then
    return null;
  end if;
  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', i.id, 'name', i.name, 'garment', i.garment, 'sizes', to_jsonb(i.sizes),
               'price_cents', i.price_cents, 'required', i.required, 'image_url', i.image_url,
               'print_name', i.print_name, 'print_number', i.print_number,
               'archived', i.archived_at is not null,
               'ordered', (select coalesce(sum(l.quantity), 0) from public.kit_order_lines l where l.item_id = i.id))
               order by (i.archived_at is not null), i.sort, i.created_at)
        from public.kit_items i where i.academy_id = p_academy), '[]'::jsonb),
    'programs', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'name', p.name, 'season', p.season, 'status', p.status,
               'kit_order', p.kit_order, 'has_fee', p.payment_request_id is not null)
               order by p.created_at desc)
        from (select * from public.programs p0
               where p0.academy_id = p_academy and p0.kind::text <> 'trial' and p0.status::text in ('draft', 'open')
               order by p0.created_at desc limit 40) p), '[]'::jsonb),
    'supplier', 'Libero Apparel'
  );
end;
$fn$;
revoke execute on function public.kit_catalogue(uuid) from public, anon;
grant execute on function public.kit_catalogue(uuid) to authenticated;

/**
 * Make or change an item. `p_data`: name, garment, sizes (an array of
 * words), price_cents (0 = included), required, image_url, print_name,
 * print_number. A new price is for orders from now on: a line keeps the
 * price it was chosen at.
 */
create or replace function public.save_kit_item(p_academy uuid, p_item uuid, p_data jsonb)
returns uuid
language plpgsql security definer set search_path = public as $fn$
declare
  v_id      uuid := p_item;
  v_name    text := btrim(coalesce(p_data->>'name', ''));
  v_garment text := coalesce(nullif(p_data->>'garment', ''), 'other');
  v_sizes   text[];
  v_price   integer := case when coalesce(p_data->>'price_cents', '') ~ '^[0-9]+$' then (p_data->>'price_cents')::integer else 0 end;
  v_image   text := nullif(btrim(coalesce(p_data->>'image_url', '')), '');
begin
  if auth.uid() is null or not coalesce(app_private.may_run_kit(p_academy), false) then
    raise exception 'not authorised' using errcode = '42501';
  end if;
  if not app_private.feature_on(p_academy, 'kit_orders') then
    raise exception 'Add Kit ordering first (More → Add features).' using errcode = '42501';
  end if;
  if length(v_name) < 2 or length(v_name) > 60 then
    raise exception 'Give the item a name.' using errcode = '22023';
  end if;
  if v_garment not in ('shirt', 'shorts', 'socks', 'other') then
    raise exception 'That kind of item is not known.' using errcode = '22023';
  end if;
  select array_agg(s order by ord) into v_sizes
    from (select distinct on (lower(btrim(x))) left(btrim(x), 12) as s, ord
            from jsonb_array_elements_text(case when jsonb_typeof(p_data->'sizes') = 'array' then p_data->'sizes' else '[]'::jsonb end) with ordinality as e(x, ord)
           where btrim(x) <> ''
           order by lower(btrim(x)), ord) d;
  if coalesce(cardinality(v_sizes), 0) = 0 or cardinality(v_sizes) > 30 then
    raise exception 'List the sizes you offer — at least one.' using errcode = '22023';
  end if;
  if v_price > 100000 then
    raise exception 'That price is too high for one item.' using errcode = '22023';
  end if;
  if v_image is not null and v_image !~ '^https://' then
    raise exception 'The picture needs a link that starts with https://' using errcode = '22023';
  end if;

  if v_id is null then
    insert into public.kit_items (academy_id, name, garment, sizes, price_cents, required, image_url, print_name, print_number, sort, created_by)
    values (p_academy, v_name, v_garment, v_sizes, v_price, coalesce((p_data->>'required')::boolean, false), v_image,
            coalesce((p_data->>'print_name')::boolean, false), coalesce((p_data->>'print_number')::boolean, false),
            (select coalesce(max(sort), 0) + 1 from public.kit_items where academy_id = p_academy), auth.uid())
    returning id into v_id;
  else
    update public.kit_items
       set name = v_name, garment = v_garment, sizes = v_sizes, price_cents = v_price,
           required = coalesce((p_data->>'required')::boolean, false), image_url = v_image,
           print_name = coalesce((p_data->>'print_name')::boolean, false),
           print_number = coalesce((p_data->>'print_number')::boolean, false),
           updated_at = now()
     where id = v_id and academy_id = p_academy;
    if not found then
      raise exception 'not authorised' using errcode = '42501';
    end if;
  end if;
  return v_id;
end;
$fn$;
revoke execute on function public.save_kit_item(uuid, uuid, jsonb) from public, anon;
grant execute on function public.save_kit_item(uuid, uuid, jsonb) to authenticated;

/** Take an item off the list families choose from (or put it back). Lines already ordered keep it. */
create or replace function public.archive_kit_item(p_item uuid, p_archived boolean default true)
returns void
language plpgsql security definer set search_path = public as $fn$
declare
  v_academy uuid;
begin
  select academy_id into v_academy from public.kit_items where id = p_item;
  if auth.uid() is null or v_academy is null or not coalesce(app_private.may_run_kit(v_academy), false)
     or not app_private.feature_on(v_academy, 'kit_orders') then
    raise exception 'not authorised' using errcode = '42501';
  end if;
  update public.kit_items set archived_at = case when p_archived then now() end, updated_at = now() where id = p_item;
end;
$fn$;
revoke execute on function public.archive_kit_item(uuid, boolean) from public, anon;
grant execute on function public.archive_kit_item(uuid, boolean) to authenticated;

/** Whether families order kit when registering for this program. */
create or replace function public.set_program_kit(p_program uuid, p_on boolean)
returns void
language plpgsql security definer set search_path = public as $fn$
declare
  v_academy uuid;
begin
  select academy_id into v_academy from public.programs where id = p_program;
  if auth.uid() is null or v_academy is null or not coalesce(app_private.may_run_kit(v_academy), false)
     or not app_private.feature_on(v_academy, 'kit_orders') then
    raise exception 'not authorised' using errcode = '42501';
  end if;
  update public.programs set kit_order = coalesce(p_on, false) where id = p_program;
end;
$fn$;
revoke execute on function public.set_program_kit(uuid, boolean) from public, anon;
grant execute on function public.set_program_kit(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- The order list. A line counts once its child is in the program (approved);
-- lines on a registration the club has not decided, or a place not yet
-- confirmed, are counted as `waiting` and named nowhere.
-- ---------------------------------------------------------------------------
create or replace function app_private.kit_lines(p_academy uuid)
returns table (
  line_id uuid, item_id uuid, item text, item_sort integer, size text, size_pos integer, quantity integer,
  line_cents integer, player_id uuid, player text, team text, request_id uuid, batch_id uuid,
  print_name text, print_number integer, created_at timestamptz
)
language sql stable security definer set search_path = public as $fn$
  select l.id, i.id, i.name, i.sort, l.size, coalesce(array_position(i.sizes, l.size), 999), l.quantity,
         l.unit_price_cents * l.quantity, pl.id, pl.full_name,
         coalesce(pt.name, t.name, 'No team yet'), l.request_id, l.batch_id,
         case when i.print_name then coalesce(l.print_name, upper(regexp_replace(btrim(pl.full_name), '^.*\s', ''))) end,
         case when i.print_number then coalesce(l.print_number, (select sn.number from public.squad_numbers sn
                                                                  where sn.player_id = pl.id order by sn.season desc limit 1)) end,
         l.created_at
    from public.kit_order_lines l
    join public.kit_items i on i.id = l.item_id
    join public.players pl on pl.id = l.player_id
    join public.programs p on p.id = l.program_id
    left join public.teams pt on pt.id = p.team_id
    left join public.teams t on t.id = pl.team_id
   where l.academy_id = p_academy
     and app_private.is_in_program(l.program_id, l.player_id);
$fn$;
revoke execute on function app_private.kit_lines(uuid) from public, anon, authenticated;

create or replace function public.kit_orders(p_academy uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_money boolean;
begin
  if auth.uid() is null or not app_private.feature_on(p_academy, 'kit_orders')
     or not coalesce(app_private.may_run_kit(p_academy), false) then
    return null;
  end if;
  v_money := coalesce(app_private.may_run_club(p_academy, 'money'), false);
  return (
    with lines as (
      select k.*, case when v_money then app_private.kit_fee_state(k.request_id, k.player_id, k.line_cents) end as paid
        from app_private.kit_lines(p_academy) k
    )
    select jsonb_build_object(
      'money', v_money,
      'supplier', 'Libero Apparel',
      'garments', (select coalesce(sum(quantity), 0) from lines),
      'new_garments', (select coalesce(sum(quantity), 0) from lines where batch_id is null),
      'unpaid_new', case when v_money then (select coalesce(sum(quantity), 0) from lines where batch_id is null and paid not in ('paid', 'included')) end,
      'waiting', (select coalesce(sum(l.quantity), 0) from public.kit_order_lines l
                   where l.academy_id = p_academy
                     and (l.player_id is null or not app_private.is_in_program(l.program_id, l.player_id))),
      'summary', coalesce((
        select jsonb_agg(jsonb_build_object('item_id', s.item_id, 'item', s.item, 'size', s.size, 'quantity', s.q, 'new_quantity', s.nq)
                         order by s.item_sort, s.item, s.size_pos, s.size)
          from (select item_id, item, item_sort, size, size_pos, sum(quantity) as q,
                       coalesce(sum(quantity) filter (where batch_id is null), 0) as nq
                  from lines group by item_id, item, item_sort, size, size_pos) s), '[]'::jsonb),
      'teams', coalesce((
        select jsonb_agg(jsonb_build_object('team', tm.team, 'garments', tm.q, 'new_garments', tm.nq, 'lines', tm.rows) order by tm.team)
          from (select team, sum(quantity) as q, coalesce(sum(quantity) filter (where batch_id is null), 0) as nq,
                       jsonb_agg(jsonb_build_object(
                         'line_id', line_id, 'player_id', player_id, 'player', player, 'item', item, 'size', size,
                         'quantity', quantity, 'amount_cents', line_cents, 'print_name', print_name, 'print_number', print_number,
                         'paid', paid, 'new', batch_id is null,
                         'order', (select b.reference from public.kit_order_batches b where b.id = batch_id))
                         order by player, item_sort, item) as rows
                  from lines group by team) tm), '[]'::jsonb),
      'orders', coalesce((
        select jsonb_agg(jsonb_build_object('id', b.id, 'reference', b.reference, 'sent_at', b.sent_at, 'garments', b.garments, 'note', b.note,
                                            'by', (select pr.full_name from public.profiles pr where pr.id = b.sent_by))
                         order by b.sent_at desc)
          from public.kit_order_batches b where b.academy_id = p_academy), '[]'::jsonb)
    )
  );
end;
$fn$;
revoke execute on function public.kit_orders(uuid) from public, anon;
grant execute on function public.kit_orders(uuid) to authenticated;

/**
 * Mark what is new as sent to the supplier: the lines get an order
 * reference and leave the "new" list. `p_only_paid` leaves out anything
 * whose fee is not fully paid (it stays new for the next order) — a choice
 * only someone who may see the money can make.
 */
create or replace function public.kit_mark_sent(p_academy uuid, p_only_paid boolean default false, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = public as $fn$
declare
  v_batch uuid;
  v_ref   text;
  v_year  text;
  v_n     integer;
  v_count integer;
begin
  if auth.uid() is null or not coalesce(app_private.may_run_kit(p_academy), false) then
    raise exception 'not authorised' using errcode = '42501';
  end if;
  if not app_private.feature_on(p_academy, 'kit_orders') then
    raise exception 'Add Kit ordering first (More → Add features).' using errcode = '42501';
  end if;
  if coalesce(p_only_paid, false) and not coalesce(app_private.may_run_club(p_academy, 'money'), false) then
    raise exception 'Only the people who look after the club''s money can order by who has paid.' using errcode = '42501';
  end if;
  -- One order at a time for a club: two taps cannot mint two references.
  perform pg_advisory_xact_lock(hashtext('kit_mark_sent:' || p_academy::text));
  v_year := to_char(now() at time zone coalesce((select timezone from public.academies where id = p_academy), 'Australia/Sydney'), 'YYYY');
  select count(*) into v_n from public.kit_order_batches where academy_id = p_academy and reference like 'KIT-' || v_year || '-%';
  v_ref := 'KIT-' || v_year || '-' || lpad((v_n + 1)::text, 3, '0');

  insert into public.kit_order_batches (academy_id, reference, note, sent_by)
  values (p_academy, v_ref, nullif(left(btrim(coalesce(p_note, '')), 200), ''), auth.uid())
  returning id into v_batch;

  with picked as (
    select k.line_id, k.quantity
      from app_private.kit_lines(p_academy) k
     where k.batch_id is null
       and (not coalesce(p_only_paid, false)
            or app_private.kit_fee_state(k.request_id, k.player_id, k.line_cents) in ('paid', 'included'))
  ), stamped as (
    update public.kit_order_lines l set batch_id = v_batch
      from picked p where l.id = p.line_id
    returning l.quantity
  )
  select coalesce(sum(quantity), 0) into v_count from stamped;

  if v_count = 0 then
    raise exception 'Nothing new to order.' using errcode = '22023';
  end if;
  update public.kit_order_batches set garments = v_count where id = v_batch;
  return jsonb_build_object('id', v_batch, 'reference', v_ref, 'garments', v_count);
end;
$fn$;
revoke execute on function public.kit_mark_sent(uuid, boolean, text) from public, anon;
grant execute on function public.kit_mark_sent(uuid, boolean, text) to authenticated;

/**
 * The supplier's file, as rows. `p_order` null: what is new (not yet marked
 * as sent), with the reference "NOT SENT"; an order's id: that order as it
 * was sent. One row per line of an order:
 *   club · order_reference · team · player_name · item · size · quantity ·
 *   print_name · print_number
 * The print columns are filled only for items the club prints on.
 */
create or replace function public.kit_supplier_rows(p_academy uuid, p_order uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_club text;
  v_ref  text;
begin
  if auth.uid() is null or not coalesce(app_private.may_run_kit(p_academy), false) then
    raise exception 'not authorised' using errcode = '42501';
  end if;
  if not app_private.feature_on(p_academy, 'kit_orders') then
    raise exception 'Add Kit ordering first (More → Add features).' using errcode = '42501';
  end if;
  select name into v_club from public.academies where id = p_academy;
  if p_order is not null then
    select reference into v_ref from public.kit_order_batches where id = p_order and academy_id = p_academy;
    if v_ref is null then
      raise exception 'not authorised' using errcode = '42501';
    end if;
  end if;
  return jsonb_build_object(
    'club', v_club,
    'reference', coalesce(v_ref, 'NOT SENT'),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
               'club', v_club, 'order_reference', coalesce(v_ref, 'NOT SENT'), 'team', k.team, 'player_name', k.player,
               'item', k.item, 'size', k.size, 'quantity', k.quantity,
               'print_name', k.print_name, 'print_number', k.print_number)
               order by k.team, k.player, k.item_sort, k.item)
        from app_private.kit_lines(p_academy) k
       where k.batch_id is not distinct from p_order), '[]'::jsonb)
  );
end;
$fn$;
revoke execute on function public.kit_supplier_rows(uuid, uuid) from public, anon;
grant execute on function public.kit_supplier_rows(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- The public registration page: each program says the kit it offers.
--
-- 0366's function is kept whole under another name and asked first, so what
-- it returns for a club without the switch is byte for byte what it was. A
-- later change to the public page's data goes into THIS function's inner
-- call (app_private.public_programs_0366) or replaces both.
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'app_private' and p.proname = 'public_programs_0366') then
    alter function public.public_programs(text) rename to public_programs_0366;
    alter function public.public_programs_0366(text) set schema app_private;
  end if;
end $$;
revoke execute on function app_private.public_programs_0366(text) from public, anon, authenticated;

create or replace function public.public_programs(p_slug text)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_page jsonb := app_private.public_programs_0366(p_slug);
  v_club uuid;
begin
  if v_page is null then
    return null;
  end if;
  v_club := (v_page->'academy'->>'id')::uuid;
  if not app_private.feature_on(v_club, 'kit_orders')
     or not exists (select 1 from public.programs p where p.academy_id = v_club and p.kit_order) then
    return v_page;
  end if;
  return jsonb_set(v_page, '{programs}', coalesce((
    select jsonb_agg(case when k.offer is null then p.value else p.value || jsonb_build_object('kit', k.offer) end order by p.ord)
      from jsonb_array_elements(v_page->'programs') with ordinality as p(value, ord)
      left join lateral (select app_private.kit_offer((p.value->>'id')::uuid) as offer) k on true), '[]'::jsonb));
end;
$fn$;
revoke execute on function public.public_programs(text) from public;
grant execute on function public.public_programs(text) to anon, authenticated;
