-- Hiro item 6: the unified member record. No switch and no screen: this is
-- what every joining path WRITES.
--
-- "Registering once sets up parents, family link, team, team chat and
-- availability on every path (registration, offer, join link, claim,
-- import)." Surveyed on 20 Dec, each path wrote a different part:
--
--   · a join link and a registration write the adult's membership, the family
--     link, the squad and (by 0098's and 0005's triggers) the chats;
--   · an accepted offer writes the squad only, and 0098's trigger skips a
--     guardian who is not yet a member of the club — a family placed after a
--     trial could be on the squad and in none of its chats;
--   · an adult who becomes a member AFTER their child was put on a squad is
--     never caught (0098 fires on the link and on the squad, not on the
--     membership);
--   · an import writes players and nothing about their parents.
--
-- So the rule moves out of the paths and onto the three tables a path can
-- write — `players`, `player_guardians`, `academy_members` — as ONE function,
-- `app_private.settle_family`. Whatever wrote the row, afterwards the record
-- is whole:
--
--   the adult is a member of the club  (made one, as a parent, if they had no
--                                       membership at all; a person the club
--                                       REMOVED is never put back by this)
--   the adult is in the child's squad  (`team_members`)
--   and therefore in its chats         (0005 / 0245's trigger on team_members)
--   and therefore sees its training
--   and games to answer                (`my_training`, Home's "needs you")
--
-- AVAILABILITY, the decision: an answer is the family's to give, so nothing
-- answers for them. What "sets up availability" means here is that the moment
-- the record is whole, the squad's coming sessions and games are in front of
-- the family to answer (0304's one tap answers all training). The suite
-- proves that for every path.
--
-- IMPORT: a file may now carry each player's parent (name, email, mobile).
-- `import_guardians` links the parent AT ONCE when an account has already
-- PROVED that address (its sign-in address, or a verified `account_emails`
-- row); otherwise the line WAITS in `family_invites` and is honoured the
-- moment an account proves the address, by a trigger — nothing is minted, no
-- secret travels, nothing is emailed or texted, and a mobile number alone
-- never links anybody (0214's hazard: a number typed by somebody else must
-- not hand over a child's record).
--
-- Replays before 0361: it reads and writes only what exists by 0343, and it
-- re-creates no existing function.

-- ---------------------------------------------------------------- settle
create or replace function app_private.settle_family(p_player uuid)
returns void
language plpgsql security definer set search_path = public as $fn$
declare
  v_academy uuid;
  v_team    uuid;
begin
  select pl.academy_id, pl.team_id into v_academy, v_team from public.players pl where pl.id = p_player;
  if v_academy is null then
    return;
  end if;

  -- The adult belongs to the club their child plays at. Only where there is
  -- no membership row at all: 'removed' is the club's decision and 'invited'
  -- is somebody else's flow.
  insert into public.academy_members (academy_id, profile_id, role, status)
  select v_academy, pg.profile_id, 'parent'::public.academy_role, 'active'::public.member_status
    from public.player_guardians pg
   where pg.player_id = p_player and pg.academy_id = v_academy
     and not exists (select 1 from public.academy_members am
                      where am.academy_id = v_academy and am.profile_id = pg.profile_id)
  on conflict (academy_id, profile_id) do nothing;

  if v_team is null then
    return;
  end if;

  -- And is in the squad, which is what puts them in its chats.
  insert into public.team_members (academy_id, team_id, profile_id, role)
  select v_academy, v_team, pg.profile_id, 'parent'::public.academy_role
    from public.player_guardians pg
    join public.academy_members am
      on am.academy_id = v_academy and am.profile_id = pg.profile_id and am.status = 'active'
   where pg.player_id = p_player and pg.academy_id = v_academy
  on conflict (team_id, profile_id) do nothing;
end;
$fn$;
revoke all on function app_private.settle_family(uuid) from public, anon, authenticated;

create or replace function public.settle_family_of_player()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if tg_op = 'UPDATE' and new.team_id is not distinct from old.team_id then
    return new;
  end if;
  perform app_private.settle_family(new.id);
  return new;
end;
$fn$;

create or replace function public.settle_family_of_guardian()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  perform app_private.settle_family(new.player_id);
  return new;
end;
$fn$;

/** A person becomes (or becomes again) an active member: their children's squads follow. */
create or replace function public.settle_family_of_member()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  v_player uuid;
begin
  if new.status <> 'active' or (tg_op = 'UPDATE' and old.status = 'active') then
    return new;
  end if;
  -- A parent named in the club's file who joins some other way is linked now.
  perform app_private.honour_family_invites(new.profile_id);
  for v_player in
    select pg.player_id from public.player_guardians pg
     where pg.profile_id = new.profile_id and pg.academy_id = new.academy_id
  loop
    perform app_private.settle_family(v_player);
  end loop;
  return new;
end;
$fn$;

revoke all on function public.settle_family_of_player(), public.settle_family_of_guardian(), public.settle_family_of_member() from public, anon, authenticated;

-- Named to sort AFTER 0098's two (players_guardians_follow,
-- player_guardians_join_team): they do the common case, this fills the rest.
drop trigger if exists players_settle_family on public.players;
create trigger players_settle_family
  after insert or update of team_id on public.players
  for each row execute function public.settle_family_of_player();

drop trigger if exists player_guardians_settle_family on public.player_guardians;
create trigger player_guardians_settle_family
  after insert on public.player_guardians
  for each row execute function public.settle_family_of_guardian();

drop trigger if exists academy_members_settle_family on public.academy_members;
create trigger academy_members_settle_family
  after insert or update of status on public.academy_members
  for each row execute function public.settle_family_of_member();

-- ---------------------------------------------------------------- import
create table if not exists public.family_invites (
  id              uuid primary key default gen_random_uuid(),
  academy_id      uuid not null references public.academies(id) on delete cascade,
  player_id       uuid not null,
  guardian_name   text check (guardian_name is null or char_length(guardian_name) <= 120),
  email           citext not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone           text check (phone is null or char_length(phone) <= 40),
  relationship    text check (relationship is null or char_length(relationship) <= 40),
  import_batch_id uuid references public.import_batches(id) on delete set null,
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  linked_profile  uuid references public.profiles(id) on delete set null,
  linked_at       timestamptz,
  constraint family_invites_player_fkey foreign key (player_id, academy_id)
    references public.players(id, academy_id) on delete cascade,
  constraint family_invites_once unique (player_id, email)
);
create index if not exists family_invites_waiting on public.family_invites (email) where linked_at is null;
comment on table public.family_invites is
  'A parent named in a club''s own file, waiting for an account that has proved that address. Closed to every browser.';

alter table public.family_invites enable row level security;
drop policy if exists family_invites_server_only on public.family_invites;
create policy family_invites_server_only on public.family_invites as restrictive for all to authenticated, anon
  using (false) with check (false);
revoke all on public.family_invites from public, anon, authenticated;

/** The addresses an account has PROVED: its sign-in address once confirmed, and a verified contact address. */
create or replace function app_private.proved_emails(p_profile uuid)
returns setof citext
language sql stable security definer set search_path = public as $fn$
  select u.email::citext from auth.users u
   where u.id = p_profile and u.email is not null and u.email_confirmed_at is not null
     and u.email !~* '@squadroom\.invalid$'
  union
  select ae.email from public.account_emails ae
   where ae.profile_id = p_profile and ae.verified_at is not null
$fn$;
revoke all on function app_private.proved_emails(uuid) from public, anon, authenticated;

/** Honour every waiting line for an account's proved addresses. Returns how many family links it made. */
create or replace function app_private.honour_family_invites(p_profile uuid)
returns integer
language plpgsql security definer set search_path = public as $fn$
declare
  v_inv  record;
  v_made integer := 0;
begin
  if p_profile is null or not exists (select 1 from public.profiles pr where pr.id = p_profile) then
    return 0;
  end if;
  for v_inv in
    select fi.* from public.family_invites fi
     where fi.linked_at is null
       and fi.email in (select app_private.proved_emails(p_profile))
       -- A person the club removed is not brought back by an old file.
       and not exists (select 1 from public.academy_members am
                        where am.academy_id = fi.academy_id and am.profile_id = p_profile and am.status = 'removed')
     for update of fi
  loop
    insert into public.player_guardians (academy_id, player_id, profile_id, relationship)
    values (v_inv.academy_id, v_inv.player_id, p_profile, coalesce(v_inv.relationship, 'parent'))
    on conflict (player_id, profile_id) do nothing;
    -- The link's own trigger settles the rest; said again in case the link was already there.
    perform app_private.settle_family(v_inv.player_id);
    update public.family_invites set linked_profile = p_profile, linked_at = now() where id = v_inv.id;
    v_made := v_made + 1;
  end loop;
  return v_made;
end;
$fn$;
revoke all on function app_private.honour_family_invites(uuid) from public, anon, authenticated;

create or replace function public.honour_family_invites_for_email()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if new.verified_at is not null then
    perform app_private.honour_family_invites(new.profile_id);
  end if;
  return new;
end;
$fn$;

create or replace function public.honour_family_invites_for_profile()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  perform app_private.honour_family_invites(new.id);
  return new;
end;
$fn$;
revoke all on function public.honour_family_invites_for_email(), public.honour_family_invites_for_profile() from public, anon, authenticated;

drop trigger if exists account_emails_honour_family_invites on public.account_emails;
create trigger account_emails_honour_family_invites
  after insert or update of verified_at, email on public.account_emails
  for each row execute function public.honour_family_invites_for_email();

-- A new account: its profile row is made with it, its sign-in address already proved by the code.
drop trigger if exists profiles_honour_family_invites on public.profiles;
create trigger profiles_honour_family_invites
  after insert on public.profiles
  for each row execute function public.honour_family_invites_for_profile();

-- The sign-in address itself: an account is made first and proved a moment
-- later by its emailed code (0272), which is an UPDATE of auth.users — after
-- the profile exists. So the proving is watched where it happens (as 0214
-- watches the same columns to keep `account_emails` in step).
create or replace function public.honour_family_invites_for_sign_in()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if new.email is not null and new.email_confirmed_at is not null
     and (tg_op = 'INSERT' or old.email_confirmed_at is null or old.email is distinct from new.email) then
    perform app_private.honour_family_invites(new.id);
  end if;
  return new;
end;
$fn$;
revoke all on function public.honour_family_invites_for_sign_in() from public, anon, authenticated;

-- Named to sort after 0002's profile-making trigger (on_auth_user_created): the profile must exist first.
drop trigger if exists on_auth_user_proved_family on auth.users;
create trigger on_auth_user_proved_family
  after insert or update of email, email_confirmed_at on auth.users
  for each row execute function public.honour_family_invites_for_sign_in();

/**
 * The parents in a club's file. `p_rows`: [{ full_name, dob, gender?,
 * guardian_name?, guardian_email, guardian_phone?, relationship? }] — the
 * player is found exactly as `import_players` finds one, so this is called
 * after it with the same rows. Up to 500 a call.
 *
 * Returns { linked, waiting, already, skipped: [{ row, name, why }] }.
 * Who: the club's owners and admins, and the Registrar ('registrations') —
 * narrower than the roster import on purpose: this is who may read a child.
 */
create or replace function public.import_guardians(p_academy uuid, p_rows jsonb, p_batch uuid default null)
returns jsonb
language plpgsql security definer set search_path = public as $fn$
declare
  v_me      uuid := auth.uid();
  v_row     jsonb;
  v_index   integer := 0;
  v_name    text;
  v_email   text;
  v_dob     date;
  v_player  uuid;
  v_profile uuid;
  v_invite  uuid;
  v_linked  integer := 0;
  v_waiting integer := 0;
  v_already integer := 0;
  v_skipped jsonb := '[]'::jsonb;
begin
  if v_me is null or not (coalesce(app_private.is_academy_staff(p_academy), false)
                          or coalesce(app_private.may_run_club(p_academy, 'registrations'), false)) then
    raise exception 'Only the club''s owners, admins and Registrar can add parents from a file.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'rows must be an array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 500 then
    raise exception 'that is % rows — send them 500 at a time', jsonb_array_length(p_rows) using errcode = '22023';
  end if;
  if p_batch is not null and not exists (
    select 1 from public.import_batches b where b.id = p_batch and b.academy_id = p_academy and b.undone_at is null
  ) then
    raise exception 'that import is not this club''s, or was undone' using errcode = '42501';
  end if;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_index := v_index + 1;
    v_name  := btrim(coalesce(v_row->>'full_name', ''));
    v_email := lower(btrim(coalesce(v_row->>'guardian_email', '')));
    if v_name = '' or v_email = '' then
      continue;                       -- no player, or no parent's address on this line: nothing to do
    end if;
    if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or v_email ~ '@squadroom\.invalid$' then
      v_skipped := v_skipped || jsonb_build_object('row', v_index, 'name', v_name, 'why', 'that does not read as an email address');
      continue;
    end if;
    begin
      v_dob := (v_row->>'dob')::date;
    exception when others then
      v_dob := null;
    end;
    if v_dob is null then
      v_skipped := v_skipped || jsonb_build_object('row', v_index, 'name', v_name, 'why', 'no date of birth to find the player by');
      continue;
    end if;
    v_player := app_private.find_existing_player(
      p_academy, v_name, v_dob, nullif(btrim(coalesce(v_row->>'gender', '')), '')::public.player_gender);
    if v_player is null then
      v_skipped := v_skipped || jsonb_build_object('row', v_index, 'name', v_name, 'why', 'that player is not on the club''s list');
      continue;
    end if;
    -- An adult player is their own member; a file does not give them a guardian.
    if v_dob <= current_date - interval '18 years' then
      v_skipped := v_skipped || jsonb_build_object('row', v_index, 'name', v_name, 'why', 'an adult player has no parent on their record');
      continue;
    end if;

    insert into public.family_invites (academy_id, player_id, guardian_name, email, phone, relationship, import_batch_id, created_by)
    values (p_academy, v_player,
            nullif(left(btrim(coalesce(v_row->>'guardian_name', '')), 120), ''),
            v_email,
            nullif(left(btrim(coalesce(v_row->>'guardian_phone', '')), 40), ''),
            nullif(left(btrim(coalesce(v_row->>'relationship', '')), 40), ''),
            p_batch, v_me)
    on conflict (player_id, email) do nothing
    returning id into v_invite;
    if v_invite is null then
      v_already := v_already + 1;
      continue;
    end if;

    -- Somebody who has already proved this address is linked now.
    select u.id into v_profile from auth.users u
     where lower(u.email) = v_email and u.email_confirmed_at is not null limit 1;
    if v_profile is null then
      select ae.profile_id into v_profile from public.account_emails ae
       where ae.email = v_email::citext and ae.verified_at is not null limit 1;
    end if;
    -- Two statements on purpose: a query does not see what a function it called
    -- has just written, so "was it linked" is asked after, not beside.
    if v_profile is not null then
      perform app_private.honour_family_invites(v_profile);
    end if;
    if exists (select 1 from public.family_invites fi where fi.id = v_invite and fi.linked_at is not null) then
      v_linked := v_linked + 1;
    else
      v_waiting := v_waiting + 1;
    end if;
    v_profile := null;
  end loop;

  return jsonb_build_object('linked', v_linked, 'waiting', v_waiting, 'already', v_already, 'skipped', v_skipped);
end;
$fn$;
revoke all on function public.import_guardians(uuid, jsonb, uuid) from public, anon;
grant execute on function public.import_guardians(uuid, jsonb, uuid) to authenticated;

-- ---------------------------------------------------------------- the check
/**
 * Whose record is not whole, for the people who run the club: every player on
 * an active squad with what is missing — `no_family` (nobody linked and no
 * login of their own), `not_a_member` (a linked adult the club removed or
 * has only invited), `not_in_squad` (a member not in the child's squad) —
 * and how many parents named in a file are still waiting to join. Names of
 * the club's own players only; null to anybody else.
 */
create or replace function public.member_record_gaps(p_academy uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
begin
  if auth.uid() is null or not (coalesce(app_private.is_academy_staff(p_academy), false)
                                or coalesce(app_private.may_run_club(p_academy, 'registrations'), false)) then
    return null;
  end if;
  return jsonb_build_object(
    'players', (select count(*) from public.players pl join public.teams t on t.id = pl.team_id and t.status = 'active'
                 where pl.academy_id = p_academy),
    'waiting', (select count(*) from public.family_invites fi where fi.academy_id = p_academy and fi.linked_at is null),
    'gaps', coalesce((
      select jsonb_agg(jsonb_build_object('player_id', g.id, 'name', g.full_name, 'team', g.team, 'missing', g.missing)
                       order by g.team, g.full_name)
        from (
          select pl.id, pl.full_name, t.name as team,
                 array_remove(array[
                   case when pl.profile_id is null and not exists (
                          select 1 from public.player_guardians pg where pg.player_id = pl.id) then 'no_family' end,
                   case when exists (
                          select 1 from public.player_guardians pg
                           where pg.player_id = pl.id and not exists (
                             select 1 from public.academy_members am
                              where am.academy_id = p_academy and am.profile_id = pg.profile_id and am.status = 'active')) then 'not_a_member' end,
                   case when exists (
                          select 1 from public.player_guardians pg
                            join public.academy_members am
                              on am.academy_id = p_academy and am.profile_id = pg.profile_id and am.status = 'active'
                           where pg.player_id = pl.id and not exists (
                             select 1 from public.team_members tm
                              where tm.team_id = pl.team_id and tm.profile_id = pg.profile_id)) then 'not_in_squad' end
                 ], null) as missing
            from public.players pl
            join public.teams t on t.id = pl.team_id and t.status = 'active'
           where pl.academy_id = p_academy
        ) g
       where cardinality(g.missing) > 0), '[]'::jsonb));
end;
$fn$;
revoke all on function public.member_record_gaps(uuid) from public, anon;
grant execute on function public.member_record_gaps(uuid) to authenticated;

-- ---------------------------------------------------------------- what is already there
-- Records made before this rule are made whole once: an adult already linked
-- to a child on a squad, and already an active member, joins that squad (and
-- so its chats). Nobody is made a member here — only the going-forward rule
-- does that, at the moment a club links a parent.
insert into public.team_members (academy_id, team_id, profile_id, role)
select pl.academy_id, pl.team_id, pg.profile_id, 'parent'::public.academy_role
  from public.players pl
  join public.player_guardians pg on pg.player_id = pl.id and pg.academy_id = pl.academy_id
  join public.academy_members am on am.academy_id = pl.academy_id and am.profile_id = pg.profile_id and am.status = 'active'
  join public.teams t on t.id = pl.team_id and t.status = 'active'
 where pl.team_id is not null
on conflict (team_id, profile_id) do nothing;
