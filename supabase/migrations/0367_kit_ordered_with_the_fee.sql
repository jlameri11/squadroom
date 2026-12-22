-- 0367: kit ordered with the fee (hiro item 10; switch `kit_orders`).
--
-- hiro: "Kit ordering inside registration and offers: sizes per item, paid
-- with the fee, club order list, supplier CSV ready for Libero Apparel."
--
-- What was there: a size on the player (`players.shirt_size`, `shorts_size`,
-- `socks_size`, 0123) and the club's count of them (`kit_list`, Admin → Kit).
-- No catalogue, no order, no price, no file for a supplier.
--
-- What this adds, all of it dormant until a club adds `kit_orders`:
--
--   · `kit_items`        — what the club sells or hands out: a name, the
--                          sizes offered, a price (0 = included in the fee),
--                          required or optional, a picture, whether a name
--                          or a number is printed on it.
--   · `programs.kit_order` — the programs whose families order kit.
--   · `kit_order_lines`  — one row per item a family chose for one child in
--                          one program: the size, how many, the price AS IT
--                          WAS when chosen. Before the club approves a public
--                          registration the line belongs to the request
--                          (`registration_request_id`); approval hands it to
--                          the player, a decline removes it.
--   · `kit_order_batches` — an order the club marked as sent to its supplier.
--
-- THE MONEY RULE: kit is never a second fee. A line's price joins the ONE
-- total of the program's own fee for that child — `app_private.kit_cents`
-- is added inside `quote_payment` (so the checkout, the deposit, instalments,
-- the card fee, the receipt and by-hand recording carry it with no change)
-- and inside `app_private.fee_base_cents` (who-owes, reminders). The three
-- readers that worked a fee's amount out by themselves are given it too
-- (`my_payment_requests`, `payment_register`, `needs_you`). The sibling
-- discount is the fee's, never the kit's; a voucher comes off the total.
--
-- A line cannot change once any part of that fee is paid or clearing for
-- that child (the schedule's paid parts would no longer add up), nor once it
-- has gone to the supplier. `kit_cents` does not ask the switch: a club that
-- removes the feature keeps the totals families already paid against, and
-- with the switch never added there is no line to count.
--
-- All three tables are closed to every browser; everything goes through the
-- functions here and in 0368.

alter table public.programs add column if not exists kit_order boolean not null default false;
comment on column public.programs.kit_order is
  'Families choose kit when registering for this program (0367). Read only with the kit_orders switch.';

alter table public.registration_requests add column if not exists kit jsonb;
comment on column public.registration_requests.kit is
  'The kit chosen on the public form, as checked by the database (0367): [{item_id, size, quantity, print_name, print_number}].';

create table if not exists public.kit_items (
  id           uuid primary key default gen_random_uuid(),
  academy_id   uuid not null references public.academies(id) on delete cascade,
  name         text not null check (length(btrim(name)) between 2 and 60),
  -- Which of the player's own sizes this item sets (0123), if any.
  garment      text not null default 'other' check (garment in ('shirt', 'shorts', 'socks', 'other')),
  sizes        text[] not null check (cardinality(sizes) between 1 and 30),
  -- 0 = included in the fee.
  price_cents  integer not null default 0 check (price_cents between 0 and 100000),
  required     boolean not null default false,
  image_url    text check (image_url is null or image_url ~ '^https://'),
  print_name   boolean not null default false,
  print_number boolean not null default false,
  sort         integer not null default 0,
  archived_at  timestamptz,
  created_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint kit_items_id_academy_key unique (id, academy_id)
);
create index if not exists kit_items_academy_idx on public.kit_items (academy_id, sort, created_at);

create table if not exists public.kit_order_batches (
  id          uuid primary key default gen_random_uuid(),
  academy_id  uuid not null references public.academies(id) on delete cascade,
  reference   text not null,
  supplier    text not null default 'Libero Apparel',
  note        text,
  garments    integer not null default 0,
  sent_at     timestamptz not null default now(),
  sent_by     uuid references public.profiles(id) on delete set null,
  constraint kit_order_batches_id_academy_key unique (id, academy_id),
  constraint kit_order_batches_reference_key unique (academy_id, reference)
);

create table if not exists public.kit_order_lines (
  id                      uuid primary key default gen_random_uuid(),
  academy_id              uuid not null references public.academies(id) on delete cascade,
  item_id                 uuid not null,
  program_id              uuid not null,
  player_id               uuid,
  registration_request_id uuid,
  -- The fee this line is paid with: the program's own. Null where the
  -- program has no fee (then only included items are offered).
  request_id              uuid,
  size                    text not null,
  quantity                integer not null default 1 check (quantity between 1 and 5),
  unit_price_cents        integer not null check (unit_price_cents >= 0),
  print_name              text check (print_name is null or length(print_name) <= 20),
  print_number            integer check (print_number is null or print_number between 0 and 99),
  batch_id                uuid,
  created_by              uuid references public.profiles(id) on delete set null,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint kit_order_lines_whose check (player_id is not null or registration_request_id is not null),
  constraint kit_order_lines_item_fkey foreign key (item_id, academy_id)
    references public.kit_items (id, academy_id) on delete restrict,
  constraint kit_order_lines_program_fkey foreign key (program_id, academy_id)
    references public.programs (id, academy_id) on delete cascade,
  constraint kit_order_lines_player_fkey foreign key (player_id, academy_id)
    references public.players (id, academy_id) on delete cascade,
  constraint kit_order_lines_registration_fkey foreign key (registration_request_id, academy_id)
    references public.registration_requests (id, academy_id) on delete cascade,
  constraint kit_order_lines_request_fkey foreign key (request_id, academy_id)
    references public.payment_requests (id, academy_id) on delete set null (request_id),
  constraint kit_order_lines_batch_fkey foreign key (batch_id, academy_id)
    references public.kit_order_batches (id, academy_id) on delete set null (batch_id)
);
create unique index if not exists kit_order_lines_once_player
  on public.kit_order_lines (item_id, program_id, player_id) where player_id is not null;
create unique index if not exists kit_order_lines_once_request
  on public.kit_order_lines (item_id, registration_request_id) where player_id is null;
create index if not exists kit_order_lines_fee_idx on public.kit_order_lines (request_id, player_id);
create index if not exists kit_order_lines_academy_idx on public.kit_order_lines (academy_id, batch_id);
create index if not exists kit_order_lines_registration_idx on public.kit_order_lines (registration_request_id);

-- Closed to every browser, and saying so (test-rls 249).
alter table public.kit_items enable row level security;
alter table public.kit_order_lines enable row level security;
alter table public.kit_order_batches enable row level security;
revoke all on public.kit_items, public.kit_order_lines, public.kit_order_batches from public, anon, authenticated;
drop policy if exists kit_items_server_only on public.kit_items;
create policy kit_items_server_only on public.kit_items
  as restrictive for all to anon, authenticated using (false) with check (false);
drop policy if exists kit_order_lines_server_only on public.kit_order_lines;
create policy kit_order_lines_server_only on public.kit_order_lines
  as restrictive for all to anon, authenticated using (false) with check (false);
drop policy if exists kit_order_batches_server_only on public.kit_order_batches;
create policy kit_order_batches_server_only on public.kit_order_batches
  as restrictive for all to anon, authenticated using (false) with check (false);

-- ---------------------------------------------------------------------------
-- Helpers.
-- ---------------------------------------------------------------------------

/** Who runs the club's kit: its owners and admins, and the Registrar. */
create or replace function app_private.may_run_kit(p_academy uuid)
returns boolean
language plpgsql stable security definer set search_path = public as $fn$
begin
  return coalesce(app_private.is_academy_staff(p_academy), false)
      or coalesce(app_private.may_run_club(p_academy, 'registrations'), false);
end;
$fn$;
revoke execute on function app_private.may_run_kit(uuid) from public, anon;

/**
 * What a child's kit adds to a fee: the lines chosen for them that are paid
 * with it. 0 for a fee nobody chose kit on — which is every fee of a club
 * that never added the switch.
 */
create or replace function app_private.kit_cents(p_request uuid, p_player uuid)
returns integer
language sql stable security definer set search_path = public as $fn$
  select coalesce(sum(l.unit_price_cents * l.quantity), 0)::integer
    from public.kit_order_lines l
   where p_player is not null
     and l.request_id = p_request
     and l.player_id = p_player;
$fn$;
revoke execute on function app_private.kit_cents(uuid, uuid) from public, anon;

/** The same before there is a player: a public registration the club has not decided. */
create or replace function public.kit_cents_for_registration(p_registration uuid)
returns integer
language sql stable security definer set search_path = public as $fn$
  select coalesce(sum(l.unit_price_cents * l.quantity), 0)::integer
    from public.kit_order_lines l
   where l.registration_request_id = p_registration
     and l.player_id is null;
$fn$;
revoke execute on function public.kit_cents_for_registration(uuid) from public, anon, authenticated;
grant execute on function public.kit_cents_for_registration(uuid) to service_role;

/** Paid, or a bank payment clearing, on this fee for this child: the kit on it can no longer change. */
create or replace function app_private.kit_locked(p_request uuid, p_player uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select p_request is not null and p_player is not null and exists (
    select 1 from public.payments pay
     where pay.request_id = p_request
       and pay.player_id = p_player
       and pay.status in ('paid', 'processing'));
$fn$;
revoke execute on function app_private.kit_locked(uuid, uuid) from public, anon;

/**
 * The kit offered with a program: null unless the club added the switch,
 * ticked the program and has something to offer. An item with a price is
 * offered only where the program has a fee to carry it — kit is paid with
 * the fee, never by itself.
 */
create or replace function app_private.kit_offer(p_program uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_program public.programs;
  v_items   jsonb;
begin
  select * into v_program from public.programs where id = p_program;
  if v_program.id is null or not v_program.kit_order
     or not app_private.feature_on(v_program.academy_id, 'kit_orders') then
    return null;
  end if;
  select jsonb_agg(jsonb_build_object(
           'id', i.id, 'name', i.name, 'garment', i.garment, 'sizes', to_jsonb(i.sizes),
           'price_cents', i.price_cents, 'required', i.required, 'image_url', i.image_url,
           'print_name', i.print_name, 'print_number', i.print_number)
           order by i.sort, i.created_at)
    into v_items
    from public.kit_items i
   where i.academy_id = v_program.academy_id
     and i.archived_at is null
     and (i.price_cents = 0 or v_program.payment_request_id is not null);
  return v_items;
end;
$fn$;
revoke execute on function app_private.kit_offer(uuid) from public, anon;

/**
 * A family's choice, checked: every line an item this program offers, in a
 * size the club offers, and (p_complete) every required item chosen. Returns
 * the choice as the database will keep it; refuses in plain words.
 */
create or replace function app_private.kit_checked(p_program uuid, p_lines jsonb, p_complete boolean)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_offer jsonb := app_private.kit_offer(p_program);
  v_out   jsonb := '[]'::jsonb;
  v_line  jsonb;
  v_item  jsonb;
  v_size  text;
  v_qty   integer;
  v_name  text;
  v_num   integer;
  v_seen  uuid[] := '{}';
begin
  if v_offer is null then
    return null;
  end if;
  if p_lines is not null and jsonb_typeof(p_lines) <> 'array' then
    raise exception 'That kit order could not be read.' using errcode = '22023';
  end if;
  for v_line in select * from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) loop
    select i into v_item from jsonb_array_elements(v_offer) i where i->>'id' = v_line->>'item_id';
    if v_item is null then
      raise exception 'That item is not on this club''s kit list any more — reload and choose again.' using errcode = '22023';
    end if;
    if (v_item->>'id')::uuid = any (v_seen) then
      raise exception 'The % is on the order twice.', v_item->>'name' using errcode = '22023';
    end if;
    v_seen := v_seen || (v_item->>'id')::uuid;
    v_size := btrim(coalesce(v_line->>'size', ''));
    if not (v_item->'sizes') ? v_size then
      raise exception 'Choose a size for the %.', v_item->>'name' using errcode = '22023';
    end if;
    v_qty := case when coalesce(v_line->>'quantity', '') ~ '^[0-9]+$' then (v_line->>'quantity')::integer else 1 end;
    if v_qty < 1 or v_qty > 5 then
      raise exception 'Between one and five of the %.', v_item->>'name' using errcode = '22023';
    end if;
    v_name := case when (v_item->>'print_name')::boolean then nullif(left(btrim(coalesce(v_line->>'print_name', '')), 20), '') end;
    v_num := case when (v_item->>'print_number')::boolean and coalesce(v_line->>'print_number', '') ~ '^[0-9]{1,2}$'
                  then (v_line->>'print_number')::integer end;
    v_out := v_out || jsonb_build_object(
      'item_id', v_item->>'id', 'size', v_size, 'quantity', v_qty,
      'unit_price_cents', (v_item->>'price_cents')::integer,
      'print_name', v_name, 'print_number', v_num);
  end loop;
  if p_complete then
    select i->>'name' into v_name from jsonb_array_elements(v_offer) i
     where (i->>'required')::boolean and not ((i->>'id')::uuid = any (v_seen)) limit 1;
    if v_name is not null then
      raise exception 'Choose a size for the % — the club needs it for every player.', v_name using errcode = '22023';
    end if;
  end if;
  return v_out;
end;
$fn$;
revoke execute on function app_private.kit_checked(uuid, jsonb, boolean) from public, anon;

/** Every required item of this program has a line for this child. True where nothing is required. */
create or replace function app_private.kit_complete(p_program uuid, p_player uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select not exists (
    select 1 from jsonb_array_elements(coalesce(app_private.kit_offer(p_program), '[]'::jsonb)) i
     where (i->>'required')::boolean
       and not exists (select 1 from public.kit_order_lines l
                        where l.program_id = p_program and l.player_id = p_player
                          and l.item_id = (i->>'id')::uuid));
$fn$;
revoke execute on function app_private.kit_complete(uuid, uuid) from public, anon;

-- A size chosen on an order is the player's size (0123): the club's count on
-- Admin → Kit and the roster follow the order with nobody typing it twice.
create or replace function public.kit_order_lines_size()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  v_garment text;
begin
  new.updated_at := now();
  if new.player_id is null then
    return new;
  end if;
  select garment into v_garment from public.kit_items where id = new.item_id;
  -- The player's sizes are the roster's fixed lists (0123); a club's own word for a size ("Youth L") is kept on the order only.
  if v_garment = 'shirt' and new.size = any (enum_range(null::public.kit_size)::text[]) then
    update public.players set shirt_size = new.size::public.kit_size where id = new.player_id and shirt_size is distinct from new.size::public.kit_size;
  elsif v_garment = 'shorts' and new.size = any (enum_range(null::public.kit_size)::text[]) then
    update public.players set shorts_size = new.size::public.kit_size where id = new.player_id and shorts_size is distinct from new.size::public.kit_size;
  elsif v_garment = 'socks' and new.size = any (enum_range(null::public.sock_size)::text[]) then
    update public.players set socks_size = new.size::public.sock_size where id = new.player_id and socks_size is distinct from new.size::public.sock_size;
  end if;
  return new;
end;
$fn$;
drop trigger if exists kit_order_lines_size on public.kit_order_lines;
create trigger kit_order_lines_size
  before insert or update of size, player_id on public.kit_order_lines
  for each row execute function public.kit_order_lines_size();
revoke execute on function public.kit_order_lines_size() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The public form: the request carries the choice; the database checks it,
-- keeps it as lines, hands them to the player on approval and drops them on
-- a decline.
-- ---------------------------------------------------------------------------
create or replace function public.registration_requests_kit()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if new.program_id is null or coalesce(new.register_as, 'player') <> 'player' then
    new.kit := null;
    return new;
  end if;
  -- Null where the program offers none (or the club has not added the switch): nothing kept.
  new.kit := app_private.kit_checked(new.program_id, new.kit, true);
  return new;
end;
$fn$;
drop trigger if exists registration_requests_kit on public.registration_requests;
create trigger registration_requests_kit
  before insert on public.registration_requests
  for each row execute function public.registration_requests_kit();
revoke execute on function public.registration_requests_kit() from public, anon, authenticated;

create or replace function public.registration_requests_kit_lines()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  v_fee uuid;
begin
  if tg_op = 'INSERT' then
    if new.kit is null or jsonb_array_length(new.kit) = 0 then
      return new;
    end if;
    select payment_request_id into v_fee from public.programs where id = new.program_id;
    insert into public.kit_order_lines (academy_id, item_id, program_id, registration_request_id, request_id, size, quantity, unit_price_cents, print_name, print_number, created_by)
    select new.academy_id, (l->>'item_id')::uuid, new.program_id, new.id, v_fee, l->>'size', (l->>'quantity')::integer,
           (l->>'unit_price_cents')::integer, l->>'print_name', (l->>'print_number')::integer, new.profile_id
      from jsonb_array_elements(new.kit) l;
    return new;
  end if;
  -- Approved: the lines are the player's. A line the child already had for
  -- the same item in the same program (registered twice) gives way unless it
  -- has gone to the supplier.
  if new.player_id is not null and old.player_id is null then
    delete from public.kit_order_lines mine
     using public.kit_order_lines theirs
     where theirs.registration_request_id = new.id and theirs.player_id is null
       and mine.player_id = new.player_id and mine.program_id = theirs.program_id and mine.item_id = theirs.item_id
       and mine.batch_id is null;
    update public.kit_order_lines l
       set player_id = new.player_id
     where l.registration_request_id = new.id and l.player_id is null
       and not exists (select 1 from public.kit_order_lines k
                        where k.player_id = new.player_id and k.program_id = l.program_id and k.item_id = l.item_id);
  end if;
  if new.status = 'declined' and old.status is distinct from 'declined' then
    delete from public.kit_order_lines where registration_request_id = new.id and player_id is null;
  end if;
  return new;
end;
$fn$;
drop trigger if exists registration_requests_kit_lines on public.registration_requests;
create trigger registration_requests_kit_lines
  after insert or update of player_id, status on public.registration_requests
  for each row execute function public.registration_requests_kit_lines();
revoke execute on function public.registration_requests_kit_lines() from public, anon, authenticated;

-- A program joined in the app: the family's own registration needs the
-- required kit chosen first. The club's server and staff adding somebody
-- else's child are not the family (as for the Code of Conduct, 0364).
create or replace function public.program_registrations_kit()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if auth.uid() is null then
    return new;
  end if;
  if coalesce(app_private.is_academy_staff(new.academy_id), false)
     and not coalesce(app_private.is_guardian_of(new.player_id), false) then
    return new;
  end if;
  if not app_private.kit_complete(new.program_id, new.player_id) then
    raise exception 'Choose the kit sizes first — the club needs them for every player.' using errcode = '22023';
  end if;
  return new;
end;
$fn$;
drop trigger if exists program_registrations_kit on public.program_registrations;
create trigger program_registrations_kit
  before insert on public.program_registrations
  for each row execute function public.program_registrations_kit();
revoke execute on function public.program_registrations_kit() from public, anon, authenticated;

-- An offer answered yes: the same, before the yes is kept — where a deposit
-- holds the place the registration is written later by the payment, with
-- nobody signed in, so the kit must be on the total before the deposit is.
create or replace function public.offers_kit()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  v_row jsonb := to_jsonb(new);
  v_old jsonb := to_jsonb(old);
begin
  if auth.uid() is null or not coalesce(app_private.is_guardian_of(new.player_id), false) then
    return new;
  end if;
  if (new.status::text = 'accepted' and old.status::text is distinct from 'accepted')
     or (v_row->>'accept_started_at' is not null and v_old->>'accept_started_at' is null) then
    if not app_private.kit_complete(new.squad_program_id, new.player_id) then
      raise exception 'Choose the kit sizes first — the club needs them for every player.' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$fn$;
drop trigger if exists offers_kit on public.offers;
create trigger offers_kit
  before update on public.offers
  for each row execute function public.offers_kit();
revoke execute on function public.offers_kit() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- A family's side.
-- ---------------------------------------------------------------------------

/**
 * The kit offered with a program and, for the caller's own child, what they
 * have chosen. Null where none is offered. `locked` says the choice can no
 * longer change here (part of the fee is paid, or it has gone to the supplier).
 */
create or replace function public.kit_for(p_program uuid, p_player uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_program public.programs;
  v_offer   jsonb;
  v_mine    boolean;
begin
  if auth.uid() is null then
    return null;
  end if;
  select * into v_program from public.programs where id = p_program;
  v_offer := app_private.kit_offer(p_program);
  if v_offer is null then
    return null;
  end if;
  v_mine := p_player is not null
            and (coalesce(app_private.is_guardian_of(p_player), false) or coalesce(app_private.may_run_kit(v_program.academy_id), false))
            and exists (select 1 from public.players pl where pl.id = p_player and pl.academy_id = v_program.academy_id);
  return jsonb_build_object(
    'program_id', p_program,
    'has_fee', v_program.payment_request_id is not null,
    'items', v_offer,
    'lines', case when v_mine then coalesce((
      select jsonb_agg(jsonb_build_object(
               'item_id', l.item_id, 'size', l.size, 'quantity', l.quantity, 'unit_price_cents', l.unit_price_cents,
               'print_name', l.print_name, 'print_number', l.print_number, 'sent', l.batch_id is not null) order by l.created_at)
        from public.kit_order_lines l where l.program_id = p_program and l.player_id = p_player), '[]'::jsonb) else '[]'::jsonb end,
    'kit_cents', case when v_mine then coalesce((
      select sum(l.unit_price_cents * l.quantity) from public.kit_order_lines l
       where l.program_id = p_program and l.player_id = p_player), 0) else 0 end,
    'locked', case when v_mine then app_private.kit_locked(v_program.payment_request_id, p_player)
                     or exists (select 1 from public.kit_order_lines l where l.program_id = p_program and l.player_id = p_player and l.batch_id is not null)
                   else false end,
    'complete', case when v_mine then app_private.kit_complete(p_program, p_player) else false end
  );
end;
$fn$;
revoke execute on function public.kit_for(uuid, uuid) from public, anon;
grant execute on function public.kit_for(uuid, uuid) to authenticated;

/**
 * A child's kit for a program, as a whole: the lines given replace what was
 * there. The child's own parent (or the adult player), or the people who run
 * the club's kit on a family's behalf.
 */
create or replace function public.set_kit_order(p_program uuid, p_player uuid, p_lines jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $fn$
declare
  v_program public.programs;
  v_lines   jsonb;
  v_staff   boolean;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select * into v_program from public.programs where id = p_program;
  if v_program.id is null
     or not exists (select 1 from public.players pl where pl.id = p_player and pl.academy_id = v_program.academy_id) then
    raise exception 'not authorised' using errcode = '42501';
  end if;
  v_staff := coalesce(app_private.may_run_kit(v_program.academy_id), false);
  if not (coalesce(app_private.is_guardian_of(p_player), false) or v_staff) then
    raise exception 'not authorised' using errcode = '42501';
  end if;
  if app_private.kit_offer(p_program) is null then
    raise exception 'This program has no kit to order.' using errcode = '22023';
  end if;
  if app_private.kit_locked(v_program.payment_request_id, p_player) then
    raise exception 'Part of this fee is already paid, so the kit on it cannot change here — ask the club.' using errcode = '22023';
  end if;
  if exists (select 1 from public.kit_order_lines l where l.program_id = p_program and l.player_id = p_player and l.batch_id is not null) then
    raise exception 'This kit has already gone to the supplier — ask the club about a change.' using errcode = '22023';
  end if;
  v_lines := app_private.kit_checked(p_program, p_lines, true);

  delete from public.kit_order_lines l
   where l.program_id = p_program and l.player_id = p_player
     and not exists (select 1 from jsonb_array_elements(v_lines) n where (n->>'item_id')::uuid = l.item_id);
  insert into public.kit_order_lines (academy_id, item_id, program_id, player_id, request_id, size, quantity, unit_price_cents, print_name, print_number, created_by)
  select v_program.academy_id, (n->>'item_id')::uuid, p_program, p_player, v_program.payment_request_id, n->>'size', (n->>'quantity')::integer,
         (n->>'unit_price_cents')::integer, n->>'print_name', (n->>'print_number')::integer, auth.uid()
    from jsonb_array_elements(v_lines) n
  on conflict (item_id, program_id, player_id) where player_id is not null
  do update set size = excluded.size, quantity = excluded.quantity, unit_price_cents = excluded.unit_price_cents,
                print_name = excluded.print_name, print_number = excluded.print_number, request_id = excluded.request_id;
  return public.kit_for(p_program, p_player);
end;
$fn$;
revoke execute on function public.set_kit_order(uuid, uuid, jsonb) from public, anon;
grant execute on function public.set_kit_order(uuid, uuid, jsonb) to authenticated;

/** A family's own kit lines across a club, by fee and child: the "includes kit" line on Payments. */
create or replace function public.my_kit_lines(p_academy uuid)
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select coalesce(jsonb_agg(jsonb_build_object(
           'request_id', l.request_id, 'player_id', l.player_id, 'program_id', l.program_id,
           'item', i.name, 'size', l.size, 'quantity', l.quantity, 'amount_cents', l.unit_price_cents * l.quantity)
           order by l.created_at), '[]'::jsonb)
    from public.kit_order_lines l
    join public.kit_items i on i.id = l.item_id
    join public.players pl on pl.id = l.player_id
   where l.academy_id = p_academy
     and auth.uid() is not null
     and (pl.profile_id = auth.uid()
          or exists (select 1 from public.player_guardians pg where pg.player_id = pl.id and pg.profile_id = auth.uid()));
$fn$;
revoke execute on function public.my_kit_lines(uuid) from public, anon;
grant execute on function public.my_kit_lines(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- The one total. Each function below is its latest definition with the kit
-- added and nothing else changed.
-- ---------------------------------------------------------------------------

-- quote_payment (0365).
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
  v_kit       integer := 0;
  v_fee_net   integer;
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
  v_fee_net := v_net;
  -- 0367: the kit chosen for this child joins the one total (never the sibling discount's base).
  v_kit := app_private.kit_cents(p_request, p_player);
  v_voucher := app_private.voucher_cents(p_request, p_player);
  v_net := greatest(0, v_net + v_kit - v_voucher);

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
  ) else '{}'::jsonb end
  || case when v_kit > 0 then jsonb_build_object(
    -- 0367: what of the total is the fee and what is kit, and the kit line by line.
    'fee_cents', v_fee_net,
    'kit_cents', v_kit,
    'kit', (select jsonb_agg(jsonb_build_object('item', i.name, 'size', l.size, 'quantity', l.quantity,
                                                'amount_cents', l.unit_price_cents * l.quantity) order by l.created_at)
              from public.kit_order_lines l join public.kit_items i on i.id = l.item_id
             where l.request_id = p_request and l.player_id = p_player)
  ) else '{}'::jsonb end;
end;
$$;

-- fee_base_cents (0193): who-owes and the reminders.
create or replace function app_private.fee_base_cents(p_request uuid, p_player uuid, p_payer uuid)
returns integer language plpgsql stable security definer set search_path = public as $$
declare
  v_req    public.payment_requests;
  v_ladder integer[];
  v_rank   integer := 1;
  v_bps    integer := 0;
  v_payer  uuid := p_payer;
begin
  select * into v_req from public.payment_requests where id = p_request;
  if v_req.id is null then return null; end if;
  if p_player is null then return v_req.amount_cents; end if;
  if v_payer is null then
    select g.profile_id into v_payer from public.player_guardians g
     where g.player_id = p_player order by g.is_primary desc nulls last, g.created_at limit 1;
  end if;
  select sibling_discount_bps into v_ladder from public.academies where id = v_req.academy_id;
  if v_payer is not null and coalesce(array_length(v_ladder, 1), 0) > 0 then
    v_rank := app_private.sibling_rank(p_request, p_player, v_payer);
    if v_rank > 1 then
      v_bps := v_ladder[least(v_rank - 1, array_length(v_ladder, 1))];
    end if;
  end if;
  return v_req.amount_cents - round(v_req.amount_cents::numeric * v_bps / 10000)::integer
         + app_private.kit_cents(p_request, p_player);
end;
$$;

-- my_payment_requests (0365): the amount a family reads is the total.
create or replace function public.my_payment_requests(p_academy uuid)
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
    r.id, r.title, r.description,
    r.amount_cents + app_private.kit_cents(r.id, case when r.per_player then m.id end),
    r.currency, r.due_on, r.closes_at,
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
         else app_private.card_fee_cents(r.academy_id, greatest(0, r.amount_cents + app_private.kit_cents(r.id, case when r.per_player then m.id end) - app_private.voucher_cents(r.id, case when r.per_player then m.id end))) end,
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

-- payment_register (0365): the Treasurer's list.
create or replace function public.payment_register(p_request uuid)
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
      case when dep.cents > 0 then (dq.q->>'net_cents')::integer else coalesce(p.amount_cents, r.amount_cents + app_private.kit_cents(p_request, pl.id)) end,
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

-- needs_you (0366): Home's fee line.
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
               (r.amount_cents + app_private.kit_cents(r.id, pl.id) - round(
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
