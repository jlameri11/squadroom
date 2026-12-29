-- 0561: a club (or a league) hosts an event (Joey's master brief, 22 Dec 2026, Agent 5 part b).
--
--   "Host an event (core, not a switch): one-screen create (name, date,
--    venue, photo, description; invite whole club / age groups / teams /
--    staff / public; for a league every club or public; optional capacity,
--    cut-off, guests, ticket types with prices through the club's Stripe,
--    free by default)."
--
-- WHY ITS OWN TABLES and not rows of `events`. A row of `events` is a
-- squad's session: it is answered per PLAYER (`event_rsvps`), read through
-- four readers that all key on a squad (0056's list), mirrored from
-- fixtures, reminded by the register. A hosted event is answered per
-- ADULT with a head count (adults and kids), can be for people in no squad
-- and for the public, can sell tickets and keeps a waiting list. Bending
-- `events` to hold both would have put a nullable meaning on every one of
-- those readers. So: `club_events` beside it, and the screens that show
-- "what is coming" (Home, Fixtures, the desk) each ask one small function
-- that answers nothing for a club that has hosted nothing.
--
-- NOT A SWITCH (Joey: core). What keeps a club that hosts nothing exactly
-- as it is today is that every reader returns an empty list and every
-- component draws nothing for an empty list.
--
-- The four tables are written by functions only. A browser may read an
-- event it is invited to and its own booking; hosts read their event's
-- bookings through `club_event_host`. Money is 0562.

-- ------------------------------------------------------------------ the event
create table if not exists public.club_events (
  id             uuid primary key default gen_random_uuid(),
  academy_id     uuid not null references public.academies(id) on delete cascade,
  title          text not null check (length(btrim(title)) between 1 and 120),
  description    text check (description is null or length(description) <= 4000),
  starts_at      timestamptz not null,
  ends_at        timestamptz,
  venue          text check (venue is null or length(venue) <= 160),
  address        text check (address is null or length(address) <= 300),
  -- A file in the private `event-photos` bucket: <academy>/<event>/<file>.
  photo_path     text,

  -- Who is invited. Age groups and squads are rows of club_event_audiences.
  audience_club         boolean not null default false,
  audience_staff        boolean not null default false,
  audience_public       boolean not null default false,
  -- A league's "every club": the members of every club entered in a
  -- competition this organisation runs. Refused for anything but a league.
  audience_league_clubs boolean not null default false,

  -- All optional; null means no limit.
  capacity       integer check (capacity is null or capacity between 1 and 100000),
  rsvp_closes_at timestamptz,
  -- Off: one answer brings the family (two adults, their children). On: up to max_party people.
  guests_allowed boolean not null default false,
  max_party      integer not null default 10 check (max_party between 1 and 50),

  created_by     uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  cancelled_at   timestamptz,
  cancel_reason  text check (cancel_reason is null or length(cancel_reason) <= 300),
  last_nudged_at timestamptz,

  constraint club_events_id_academy_key unique (id, academy_id),
  constraint club_events_ends_after_starts check (ends_at is null or ends_at >= starts_at),
  constraint club_events_closes_before_start check (rsvp_closes_at is null or rsvp_closes_at <= starts_at)
);
create index if not exists club_events_academy_idx on public.club_events (academy_id, starts_at);
create index if not exists club_events_public_idx on public.club_events (starts_at) where audience_public and cancelled_at is null;
alter table public.club_events enable row level security;
drop trigger if exists club_events_set_updated_at on public.club_events;
create trigger club_events_set_updated_at before update on public.club_events
  for each row execute function public.set_updated_at();

create table if not exists public.club_event_audiences (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null,
  academy_id uuid not null references public.academies(id) on delete cascade,
  team_id    uuid,
  age_group  text,
  constraint club_event_audiences_event_fkey foreign key (event_id, academy_id)
    references public.club_events (id, academy_id) on delete cascade,
  constraint club_event_audiences_team_fkey foreign key (team_id, academy_id)
    references public.teams (id, academy_id) on delete cascade,
  constraint club_event_audiences_one check ((team_id is null) <> (age_group is null))
);
create unique index if not exists club_event_audiences_team_key on public.club_event_audiences (event_id, team_id) where team_id is not null;
create unique index if not exists club_event_audiences_age_key on public.club_event_audiences (event_id, age_group) where age_group is not null;
alter table public.club_event_audiences enable row level security;

-- A ticket type. No rows at all: the event is free and an answer is a head
-- count. With rows: an answer is so many of each, and the head count is
-- theirs (adult or child tickets). A price is in cents and may be 0.
create table if not exists public.club_event_tickets (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null,
  academy_id  uuid not null references public.academies(id) on delete cascade,
  name        text not null check (length(btrim(name)) between 1 and 60),
  who         text not null default 'adult' check (who in ('adult', 'child')),
  price_cents integer not null default 0 check (price_cents = 0 or price_cents between 100 and 500000),
  sort        integer not null default 0,
  retired_at  timestamptz,
  constraint club_event_tickets_id_event_key unique (id, event_id),
  constraint club_event_tickets_event_fkey foreign key (event_id, academy_id)
    references public.club_events (id, academy_id) on delete cascade
);
create index if not exists club_event_tickets_event_idx on public.club_event_tickets (event_id, sort);
alter table public.club_event_tickets enable row level security;

-- One answer per person per event: Going (with how many), Can't go, or on
-- the waiting list. The money columns are written by 0562's functions and
-- by nothing a browser sends.
create table if not exists public.club_event_bookings (
  id            uuid primary key default gen_random_uuid(),
  event_id      uuid not null,
  academy_id    uuid not null references public.academies(id) on delete cascade,
  profile_id    uuid not null references public.profiles(id) on delete cascade,
  status        text not null check (status in ('going', 'not_going', 'waitlist')),
  adults        integer not null default 0 check (adults between 0 and 50),
  kids          integer not null default 0 check (kids between 0 and 50),
  -- [{ticket_id, name, who, qty, price_cents}] as they were when answered: a price changed later does not change what was agreed.
  lines         jsonb not null default '[]'::jsonb check (jsonb_typeof(lines) = 'array'),
  amount_cents  integer not null default 0 check (amount_cents between 0 and 5000000),
  currency      text not null default 'aud',
  -- none: nothing to pay. due: a place held until hold_until while they pay.
  -- paid: Stripe's webhook said so. refund_due: the club owes it back
  -- (the event was cancelled, or the host chose to). refunded: Stripe did it.
  pay_status    text not null default 'none' check (pay_status in ('none', 'due', 'paid', 'refund_due', 'refunded')),
  hold_until    timestamptz,
  stripe_session_id     text,
  stripe_payment_intent text,
  stripe_refund_id      text,
  paid_at       timestamptz,
  refunded_at   timestamptz,
  waitlisted_at timestamptz,
  promoted_at   timestamptz,
  -- Check-in: how many of the party have arrived, who ticked them, and the
  -- secret a door QR carries (never listed to anyone but its owner and the host).
  check_code    text not null default replace(gen_random_uuid()::text, '-', ''),
  arrived_adults integer not null default 0 check (arrived_adults >= 0),
  arrived_kids   integer not null default 0 check (arrived_kids >= 0),
  checked_in_at  timestamptz,
  checked_in_by  uuid references public.profiles(id) on delete set null,
  answered_at   timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint club_event_bookings_once unique (event_id, profile_id),
  constraint club_event_bookings_event_fkey foreign key (event_id, academy_id)
    references public.club_events (id, academy_id) on delete cascade
);
create index if not exists club_event_bookings_event_idx on public.club_event_bookings (event_id, status);
create index if not exists club_event_bookings_profile_idx on public.club_event_bookings (profile_id);
create index if not exists club_event_bookings_session_idx on public.club_event_bookings (stripe_session_id) where stripe_session_id is not null;
create unique index if not exists club_event_bookings_code_key on public.club_event_bookings (check_code);
alter table public.club_event_bookings enable row level security;
drop trigger if exists club_event_bookings_set_updated_at on public.club_event_bookings;
create trigger club_event_bookings_set_updated_at before update on public.club_event_bookings
  for each row execute function public.set_updated_at();

-- An update the host sent to everyone going (kept, so a late RSVP can read what was said).
create table if not exists public.club_event_updates (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null,
  academy_id uuid not null references public.academies(id) on delete cascade,
  body       text not null check (length(btrim(body)) between 1 and 1000),
  sent_by    uuid references public.profiles(id) on delete set null,
  sent_at    timestamptz not null default now(),
  constraint club_event_updates_event_fkey foreign key (event_id, academy_id)
    references public.club_events (id, academy_id) on delete cascade
);
create index if not exists club_event_updates_event_idx on public.club_event_updates (event_id, sent_at desc);
alter table public.club_event_updates enable row level security;

-- ------------------------------------------------------------------ who may host, who is invited
-- Who may host for an organisation: its owners and admins, its President
-- and Secretary (`may_run_club(…, 'club')`, 0236), and a
-- coach — who may invite only the squads they coach (checked where the
-- event is saved).
create or replace function app_private.may_host_events(p_academy uuid)
returns boolean
language plpgsql stable security definer set search_path = public as $fn$
begin
  if auth.uid() is null or p_academy is null then
    return false;
  end if;
  return coalesce(app_private.may_run_club(p_academy, 'club'), false)
      or coalesce(app_private.is_academy_coach(p_academy), false);
end;
$fn$;
revoke all on function app_private.may_host_events(uuid) from public, anon;
grant execute on function app_private.may_host_events(uuid) to authenticated;

-- Who runs THIS event: the club's owners, admins, President and Secretary, and
-- the person who made it (a coach's own event).
create or replace function app_private.hosts_club_event(p_event uuid)
returns boolean
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_e public.club_events;
begin
  if auth.uid() is null then
    return false;
  end if;
  select * into v_e from public.club_events where id = p_event;
  if v_e.id is null then
    return false;
  end if;
  return coalesce(app_private.may_run_club(v_e.academy_id, 'club'), false)
      or (v_e.created_by = auth.uid() and coalesce(app_private.is_academy_coach(v_e.academy_id), false));
end;
$fn$;
revoke all on function app_private.hosts_club_event(uuid) from public, anon;
grant execute on function app_private.hosts_club_event(uuid) to authenticated;

-- Everyone an event is for, by name of account — never "the public", who
-- are nobody in particular. The ONE definition: the invitation, the nudge,
-- the reminders and "not answered" all read it.
create or replace function app_private.club_event_invitees(p_event uuid)
returns table (profile_id uuid)
language sql stable security definer set search_path = public as $fn$
  with e as (select * from public.club_events where id = p_event),
  squads as (
    select t.id
      from e
      join public.club_event_audiences a on a.event_id = e.id
      join public.teams t on t.academy_id = e.academy_id
       and (t.id = a.team_id or (a.age_group is not null and t.age_group = a.age_group))
  )
  -- the whole club
  select am.profile_id from e join public.academy_members am on am.academy_id = e.academy_id and am.status = 'active'
   where e.audience_club
  union
  -- staff: owners, admins, coaches and the committee
  select am.profile_id from e join public.academy_members am on am.academy_id = e.academy_id and am.status = 'active'
   where e.audience_staff and am.roles && array['owner', 'admin', 'coach']::public.academy_role[]
  union
  select cr.profile_id from e join public.club_roles cr on cr.academy_id = e.academy_id
   where e.audience_staff
  union
  -- squads and age groups: the people in them, and the families of the players in them
  select tm.profile_id from squads s join public.team_members tm on tm.team_id = s.id
  union
  select g.profile_id from squads s join public.players p on p.team_id = s.id join public.player_guardians g on g.player_id = p.id
  union
  select p.profile_id from squads s join public.players p on p.team_id = s.id where p.profile_id is not null
  union
  -- a league's "every club": the members of the clubs entered in what it runs
  select am.profile_id
    from e
    join public.competitions c on c.organiser_id = e.academy_id and c.ended_at is null
    join public.competition_clubs cc on cc.competition_id = c.id and cc.status = 'active'
    join public.academy_members am on am.academy_id = cc.academy_id and am.status = 'active'
   where e.audience_league_clubs;
$fn$;
revoke all on function app_private.club_event_invitees(uuid) from public, anon, authenticated;

create or replace function app_private.club_event_invited(p_event uuid, p_profile uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select p_profile is not null and (
    exists (select 1 from public.club_events e where e.id = p_event and e.audience_public)
    or exists (select 1 from app_private.club_event_invitees(p_event) i where i.profile_id = p_profile)
    -- somebody who answered stays able to read what they answered
    or exists (select 1 from public.club_event_bookings b where b.event_id = p_event and b.profile_id = p_profile));
$fn$;
revoke all on function app_private.club_event_invited(uuid, uuid) from public, anon;
grant execute on function app_private.club_event_invited(uuid, uuid) to authenticated;

-- ------------------------------------------------------------------ policies
-- Read: the people it is for, and the people who run it. No write policy
-- on any of the five: every write is a function's.
drop policy if exists club_events_select on public.club_events;
create policy club_events_select on public.club_events for select to authenticated
  using ((select app_private.club_event_invited(id, (select auth.uid()))) or (select app_private.hosts_club_event(id)));
drop policy if exists club_event_audiences_select on public.club_event_audiences;
create policy club_event_audiences_select on public.club_event_audiences for select to authenticated
  using ((select app_private.hosts_club_event(event_id)));
drop policy if exists club_event_tickets_select on public.club_event_tickets;
create policy club_event_tickets_select on public.club_event_tickets for select to authenticated
  using ((select app_private.club_event_invited(event_id, (select auth.uid()))) or (select app_private.hosts_club_event(event_id)));
-- A booking: its own person, and the hosts. Never another guest.
drop policy if exists club_event_bookings_select on public.club_event_bookings;
create policy club_event_bookings_select on public.club_event_bookings for select to authenticated
  using (profile_id = (select auth.uid()) or (select app_private.hosts_club_event(event_id)));
drop policy if exists club_event_updates_select on public.club_event_updates;
create policy club_event_updates_select on public.club_event_updates for select to authenticated
  using ((select app_private.club_event_invited(event_id, (select auth.uid()))) or (select app_private.hosts_club_event(event_id)));

revoke all on public.club_events, public.club_event_audiences, public.club_event_tickets, public.club_event_bookings, public.club_event_updates from anon, authenticated;
grant select on public.club_events, public.club_event_audiences, public.club_event_tickets, public.club_event_updates to authenticated;
-- The booking's door secret and Stripe ids are not columns a browser reads off the table.
grant select (id, event_id, academy_id, profile_id, status, adults, kids, lines, amount_cents, currency, pay_status, hold_until,
              paid_at, refunded_at, waitlisted_at, promoted_at, arrived_adults, arrived_kids, checked_in_at, answered_at, updated_at)
  on public.club_event_bookings to authenticated;

-- ------------------------------------------------------------------ places
-- Heads counted against the capacity: everyone Going, a held place included.
create or replace function app_private.club_event_heads(p_event uuid)
returns integer
language sql stable security definer set search_path = public as $fn$
  select coalesce(sum(b.adults + b.kids), 0)::integer
    from public.club_event_bookings b
   where b.event_id = p_event and b.status = 'going';
$fn$;
revoke all on function app_private.club_event_heads(uuid) from public, anon, authenticated;

-- ------------------------------------------------------------------ telling people
-- One line to a set of people about an event. The kinds are ones the queue
-- already knows (0283's list): no new kind, so nobody's constraint is rewritten.
create or replace function app_private.tell_about_club_event(p_event uuid, p_kind text, p_title text, p_body text, p_to uuid[], p_key text)
returns integer
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_e public.club_events;
  v_n integer;
begin
  select * into v_e from public.club_events where id = p_event;
  if v_e.id is null or coalesce(array_length(p_to, 1), 0) = 0 then
    return 0;
  end if;
  insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, scheduled_for, dedupe_key)
  select v_e.academy_id, t.profile_id, p_kind, left(p_title, 120), left(p_body, 300),
         '/calendar/events/' || v_e.id::text,
         jsonb_build_object('club_event_id', v_e.id),
         now(),
         'club_event:' || v_e.id::text || ':' || p_key || ':' || t.profile_id::text
    from (select distinct unnest(p_to) as profile_id) t
    join public.profiles p on p.id = t.profile_id
  on conflict (dedupe_key) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$fn$;
revoke all on function app_private.tell_about_club_event(uuid, text, text, text, uuid[], text) from public, anon, authenticated;

create or replace function app_private.club_event_when(p_event uuid)
returns text
language sql stable security definer set search_path = public as $fn$
  select to_char(e.starts_at at time zone coalesce(a.timezone, 'Australia/Sydney'), 'FMDy FMDD Mon, FMHH12:MI am')
    from public.club_events e join public.academies a on a.id = e.academy_id
   where e.id = p_event;
$fn$;
revoke all on function app_private.club_event_when(uuid) from public, anon, authenticated;

-- ------------------------------------------------------------------ create and edit, one screen
-- p_data: { title, description, starts_at, ends_at, venue, address,
--           photo_path, audience: { club, staff, public, league_clubs,
--           teams: [uuid], age_groups: [text] }, capacity, rsvp_closes_at,
--           guests_allowed, max_party, tickets: [{ id?, name, who, price_cents }] }
create or replace function public.save_club_event(p_academy uuid, p_event uuid, p_data jsonb)
returns uuid
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_me      uuid := auth.uid();
  v_org     public.academies;
  v_e       public.club_events;
  v_new     boolean := p_event is null;
  v_aud     jsonb := coalesce(p_data -> 'audience', '{}'::jsonb);
  v_staff   boolean;
  v_teams   uuid[];
  v_ages    text[];
  v_team    uuid;
  v_t       jsonb;
  v_keep    uuid[] := '{}';
  v_tid     uuid;
  v_priced  boolean := false;
  v_sort    integer := 0;
  v_moved   boolean := false;
  v_starts  timestamptz;
begin
  if v_me is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if v_new then
    select * into v_org from public.academies where id = p_academy;
    if v_org.id is null or not app_private.may_host_events(p_academy) then
      raise exception 'Only the people who run the club, or a coach, can host an event.' using errcode = '42501';
    end if;
  else
    select * into v_e from public.club_events where id = p_event;
    if v_e.id is null or not app_private.hosts_club_event(p_event) then
      raise exception 'Only its host can change this event.' using errcode = '42501';
    end if;
    if v_e.cancelled_at is not null then
      raise exception 'This event was cancelled.' using errcode = '22023';
    end if;
    select * into v_org from public.academies where id = v_e.academy_id;
  end if;

  v_staff := coalesce(app_private.may_run_club(v_org.id, 'club'), false);
  v_teams := coalesce((select array_agg(distinct x::uuid) from jsonb_array_elements_text(coalesce(v_aud -> 'teams', '[]'::jsonb)) x), '{}');
  v_ages  := coalesce((select array_agg(distinct x) from jsonb_array_elements_text(coalesce(v_aud -> 'age_groups', '[]'::jsonb)) x), '{}');

  if exists (select 1 from unnest(v_teams) t where not exists (select 1 from public.teams x where x.id = t and x.academy_id = v_org.id)) then
    raise exception 'One of those teams is not this club''s.' using errcode = '22023';
  end if;
  -- A coach who is not staff hosts for the squads they coach, and nobody wider.
  if not v_staff then
    if coalesce((v_aud ->> 'club')::boolean, false) or coalesce((v_aud ->> 'staff')::boolean, false)
       or coalesce((v_aud ->> 'public')::boolean, false) or coalesce((v_aud ->> 'league_clubs')::boolean, false)
       or coalesce(array_length(v_ages, 1), 0) > 0 then
      raise exception 'A coach invites their own teams. The club invites everyone else.' using errcode = '42501';
    end if;
    foreach v_team in array v_teams loop
      if not coalesce(app_private.is_team_coach(v_team), false) then
        raise exception 'A coach invites their own teams. The club invites everyone else.' using errcode = '42501';
      end if;
    end loop;
  end if;
  if coalesce((v_aud ->> 'league_clubs')::boolean, false) and v_org.type <> 'league' then
    raise exception 'Only a league invites every club.' using errcode = '22023';
  end if;
  if not (coalesce((v_aud ->> 'club')::boolean, false) or coalesce((v_aud ->> 'staff')::boolean, false)
          or coalesce((v_aud ->> 'public')::boolean, false) or coalesce((v_aud ->> 'league_clubs')::boolean, false)
          or coalesce(array_length(v_teams, 1), 0) > 0 or coalesce(array_length(v_ages, 1), 0) > 0) then
    raise exception 'Choose who is invited.' using errcode = '22023';
  end if;

  v_starts := nullif(p_data ->> 'starts_at', '')::timestamptz;
  if v_starts is null then
    raise exception 'When is it?' using errcode = '22023';
  end if;
  if v_new and v_starts < now() then
    raise exception 'That time has already passed.' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_data ->> 'title', ''))) = 0 then
    raise exception 'Give the event a name.' using errcode = '22023';
  end if;

  if v_new then
    insert into public.club_events (academy_id, title, starts_at, created_by)
    values (v_org.id, btrim(p_data ->> 'title'), v_starts, v_me)
    returning * into v_e;
  else
    v_moved := v_e.starts_at is distinct from v_starts
            or coalesce(v_e.venue, '') is distinct from coalesce(nullif(btrim(p_data ->> 'venue'), ''), '');
  end if;

  update public.club_events set
    title          = btrim(p_data ->> 'title'),
    description    = nullif(btrim(coalesce(p_data ->> 'description', '')), ''),
    starts_at      = v_starts,
    ends_at        = nullif(p_data ->> 'ends_at', '')::timestamptz,
    venue          = nullif(btrim(coalesce(p_data ->> 'venue', '')), ''),
    address        = nullif(btrim(coalesce(p_data ->> 'address', '')), ''),
    photo_path     = case when p_data ? 'photo_path' then nullif(p_data ->> 'photo_path', '') else photo_path end,
    audience_club         = coalesce((v_aud ->> 'club')::boolean, false),
    audience_staff        = coalesce((v_aud ->> 'staff')::boolean, false),
    audience_public       = coalesce((v_aud ->> 'public')::boolean, false),
    audience_league_clubs = coalesce((v_aud ->> 'league_clubs')::boolean, false),
    capacity       = nullif(p_data ->> 'capacity', '')::integer,
    rsvp_closes_at = nullif(p_data ->> 'rsvp_closes_at', '')::timestamptz,
    guests_allowed = coalesce((p_data ->> 'guests_allowed')::boolean, false),
    max_party      = coalesce(nullif(p_data ->> 'max_party', '')::integer, 10)
  where id = v_e.id
  returning * into v_e;

  if v_e.photo_path is not null and v_e.photo_path not like v_e.academy_id::text || '/' || v_e.id::text || '/%' then
    raise exception 'That photo is not this event''s.' using errcode = '22023';
  end if;

  delete from public.club_event_audiences where event_id = v_e.id;
  insert into public.club_event_audiences (event_id, academy_id, team_id) select v_e.id, v_e.academy_id, t from unnest(v_teams) t;
  insert into public.club_event_audiences (event_id, academy_id, age_group) select v_e.id, v_e.academy_id, g from unnest(v_ages) g;

  -- Ticket types. A type somebody has already bought is retired, never deleted or repriced under them.
  for v_t in select * from jsonb_array_elements(coalesce(p_data -> 'tickets', '[]'::jsonb)) loop
    continue when length(btrim(coalesce(v_t ->> 'name', ''))) = 0;
    v_sort := v_sort + 1;
    v_tid := nullif(v_t ->> 'id', '')::uuid;
    if coalesce((v_t ->> 'price_cents')::integer, 0) > 0 then
      v_priced := true;
    end if;
    if v_tid is not null and exists (select 1 from public.club_event_tickets x where x.id = v_tid and x.event_id = v_e.id) then
      update public.club_event_tickets
         set name = btrim(v_t ->> 'name'),
             who = case when v_t ->> 'who' = 'child' then 'child' else 'adult' end,
             price_cents = coalesce((v_t ->> 'price_cents')::integer, 0),
             sort = v_sort, retired_at = null
       where id = v_tid;
    else
      insert into public.club_event_tickets (event_id, academy_id, name, who, price_cents, sort)
      values (v_e.id, v_e.academy_id, btrim(v_t ->> 'name'), case when v_t ->> 'who' = 'child' then 'child' else 'adult' end,
              coalesce((v_t ->> 'price_cents')::integer, 0), v_sort)
      returning id into v_tid;
    end if;
    v_keep := v_keep || v_tid;
  end loop;
  update public.club_event_tickets set retired_at = now()
   where event_id = v_e.id and retired_at is null and not (id = any (v_keep));
  delete from public.club_event_tickets x
   where x.event_id = v_e.id and x.retired_at is not null
     and not exists (select 1 from public.club_event_bookings b, jsonb_array_elements(b.lines) l
                      where b.event_id = v_e.id and (l ->> 'ticket_id')::uuid = x.id);

  -- A price needs somewhere for the money to go: the club's own Stripe account, able to charge.
  if v_priced and not exists (select 1 from public.academy_billing ab where ab.academy_id = v_e.academy_id and ab.stripe_account_id is not null and ab.charges_enabled) then
    raise exception 'Connect the club''s Stripe account under Collect payments before selling tickets. Free events need nothing.' using errcode = '22023';
  end if;

  if v_new then
    perform app_private.tell_about_club_event(v_e.id, 'invite',
      'You''re invited: ' || v_e.title,
      v_org.name || ' · ' || app_private.club_event_when(v_e.id) || coalesce(' · ' || v_e.venue, '') || '. Tap to answer.',
      array(select i.profile_id from app_private.club_event_invitees(v_e.id) i where i.profile_id <> v_me), 'invite');
  else
    -- Somebody newly invited by an edit is invited; the dedupe key keeps everyone else quiet.
    perform app_private.tell_about_club_event(v_e.id, 'invite',
      'You''re invited: ' || v_e.title,
      v_org.name || ' · ' || app_private.club_event_when(v_e.id) || coalesce(' · ' || v_e.venue, '') || '. Tap to answer.',
      array(select i.profile_id from app_private.club_event_invitees(v_e.id) i where i.profile_id <> v_me), 'invite');
    if v_moved then
      perform app_private.tell_about_club_event(v_e.id, 'event_changed',
        'Changed: ' || v_e.title,
        'Now ' || app_private.club_event_when(v_e.id) || coalesce(' at ' || v_e.venue, '') || '.',
        array(select b.profile_id from public.club_event_bookings b where b.event_id = v_e.id and b.status in ('going', 'waitlist')),
        'moved:' || extract(epoch from now())::bigint::text);
    end if;
    -- More room: the waiting list moves up (0562).
    perform app_private.promote_club_event_waitlist(v_e.id);
  end if;
  return v_e.id;
end;
$fn$;
revoke all on function public.save_club_event(uuid, uuid, jsonb) from public, anon;
grant execute on function public.save_club_event(uuid, uuid, jsonb) to authenticated;
comment on function public.save_club_event(uuid, uuid, jsonb) is
  'Host an event, one screen (0561): create (p_event null) or edit. Owners, admins and the committee for anyone; a coach for their own squads only. A priced ticket needs the club''s Stripe account able to charge. Creating invites everyone it is for; moving it tells everyone going.';
