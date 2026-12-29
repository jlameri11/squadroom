-- A follow-up to hiro item 6 (0355), Joey, 30 Dec 2026: "removing a guardian
-- link also removes the club and squad membership it created (unless another
-- link keeps it)."
--
-- 0355 made the member record whole from the tables: linking an adult to a
-- child makes them a member of the club and puts them in the child's squad and
-- its chats. It never took any of that back. A link made by mistake, or a
-- child deleted, left the adult a member of a club — with a seat in its
-- chats — that nothing tied them to any more.
--
-- THE RULE
--
-- A membership now knows when a family link is what made it: `via_family` on
-- `academy_members` and on `team_members`, set by the three things that make
-- one for a link (0355's `settle_family`, and 0098's two triggers, which
-- insert first when the adult is already a member). Then:
--
--   · A link is deleted — by the app, by 0127's take-my-data, or by a cascade
--     from a deleted player — or the child changes squad or is taken off one:
--     the adult's family-made place in a squad goes unless another of their
--     children is in that squad. Leaving the squad clears its chat seats
--     (0005/0245's own trigger).
--   · When their last link in the club goes, a family-made CLUB membership
--     goes too, unless they are something else there: any hat but parent, a
--     committee, league or referee role, a player themselves, or a place in a
--     squad that a link did not make. It goes as "removed, then deleted":
--     removed first because that is what clears every chat seat in the club
--     (0005's `on_academy_member_removed`; a plain delete clears none), and
--     deleted after so that no "removed" row is left behind — 0355 never puts
--     back a person the club removed, and this is not the club removing them.
--     Link them again and they are settled again.
--   · A membership a link did NOT make — joined by a code, invited, staff —
--     is never touched. And a family-made membership stops being one the
--     moment the person holds it in their own right: any other path that
--     writes the same row (an approved join, a hat given, a place in the squad
--     given by the club) clears the marker, and nothing here ever sets it on
--     a row that already exists.
--
-- A CHILD WHO MOVES SQUAD: the family's place in the old squad was there
-- because the child was, so it goes with them (unless a sibling is still
-- there) — a parent should not keep reading the chat of a squad their child
-- has left. The club membership stays: the link is still there.
--
-- A person the club itself REMOVED is left exactly as the club left them.
--
-- NOTHING EXISTING IS TOUCHED. No backfill, and no row is deleted or marked by
-- this migration: a membership made before today cannot be told from one a
-- person joined for themselves, so every existing row stays unmarked and is
-- never removed by this rule. It applies to links made from now on.
--
-- Re-created here, each as it was with one column added to its insert:
-- 0355's `app_private.settle_family`, and 0098's
-- `public.guardians_follow_their_child` and
-- `public.guardian_joins_their_childs_team` (defined nowhere else).

alter table public.academy_members add column if not exists via_family boolean not null default false;
alter table public.team_members    add column if not exists via_family boolean not null default false;
comment on column public.academy_members.via_family is
  '0607: this membership exists because a family link made it (0355). False for every row made before 0607 and for any membership held in its own right.';
comment on column public.team_members.via_family is
  '0607: this place in the squad exists because the person''s child is in it. False for every row made before 0607 and for any place given another way.';

-- ---------------------------------------------------------------- the marker is set where a link makes the row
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
  insert into public.academy_members (academy_id, profile_id, role, status, via_family)
  select v_academy, pg.profile_id, 'parent'::public.academy_role, 'active'::public.member_status, true
    from public.player_guardians pg
   where pg.player_id = p_player and pg.academy_id = v_academy
     and not exists (select 1 from public.academy_members am
                      where am.academy_id = v_academy and am.profile_id = pg.profile_id)
  on conflict (academy_id, profile_id) do nothing;

  if v_team is null then
    return;
  end if;

  -- And is in the squad, which is what puts them in its chats.
  insert into public.team_members (academy_id, team_id, profile_id, role, via_family)
  select v_academy, v_team, pg.profile_id, 'parent'::public.academy_role, true
    from public.player_guardians pg
    join public.academy_members am
      on am.academy_id = v_academy and am.profile_id = pg.profile_id and am.status = 'active'
   where pg.player_id = p_player and pg.academy_id = v_academy
  on conflict (team_id, profile_id) do nothing;
end;
$fn$;
revoke all on function app_private.settle_family(uuid) from public, anon, authenticated;

create or replace function public.guardians_follow_their_child()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if new.team_id is null or new.team_id is not distinct from old.team_id then
    return new;
  end if;

  insert into public.team_members (academy_id, team_id, profile_id, role, via_family)
  -- Cast explicitly: a bare literal in a SELECT list is text, and `role` is
  -- academy_role. In a VALUES clause Postgres infers it; here it does not.
  select new.academy_id, new.team_id, pg.profile_id, 'parent'::public.academy_role, true
    from public.player_guardians pg
    join public.academy_members am
      on am.academy_id = new.academy_id
     and am.profile_id = pg.profile_id
     and am.status = 'active'
   where pg.player_id = new.id
     and pg.academy_id = new.academy_id
  on conflict (team_id, profile_id) do nothing;

  return new;
end;
$fn$;

create or replace function public.guardian_joins_their_childs_team()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  v_team uuid;
begin
  select team_id into v_team
    from public.players
   where id = new.player_id and academy_id = new.academy_id;

  if v_team is null then
    return new;
  end if;

  insert into public.team_members (academy_id, team_id, profile_id, role, via_family)
  select new.academy_id, v_team, new.profile_id, 'parent'::public.academy_role, true
   where exists (
     select 1 from public.academy_members am
      where am.academy_id = new.academy_id
        and am.profile_id = new.profile_id
        and am.status = 'active'
   )
  on conflict (team_id, profile_id) do nothing;

  return new;
end;
$fn$;

-- ---------------------------------------------------------------- held in its own right: the marker goes
-- A BEFORE INSERT trigger runs even when the insert then meets the row that
-- is already there (ON CONFLICT), which is exactly the moment another path —
-- an approved join, a place given by the club — says "this person is here
-- anyway". The three functions above insert with via_family true and so
-- never clear it.
create or replace function public.membership_claimed_in_its_own_right()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if tg_op = 'INSERT' then
    if not new.via_family then
      if tg_table_name = 'team_members' then
        update public.team_members set via_family = false
         where team_id = new.team_id and profile_id = new.profile_id and via_family;
      else
        update public.academy_members set via_family = false
         where academy_id = new.academy_id and profile_id = new.profile_id and via_family;
      end if;
    end if;
    return new;
  end if;

  -- UPDATE: a hat given or taken, or a place changed, by anything but this
  -- migration's own removal (which only ever sets 'removed').
  if new.via_family and old.via_family then
    if tg_table_name = 'team_members' then
      if new.role is distinct from old.role then
        new.via_family := false;
      end if;
    elsif new.roles is distinct from old.roles or new.role is distinct from old.role
          or (new.status = 'active' and old.status <> 'active') then
      new.via_family := false;
    end if;
  end if;
  return new;
end;
$fn$;
revoke all on function public.membership_claimed_in_its_own_right() from public, anon, authenticated;

-- Named to run after 0237's `academy_members_0_sync_roles`, which settles `role` and `roles` first.
drop trigger if exists academy_members_claimed on public.academy_members;
create trigger academy_members_claimed
  before insert or update of role, roles, status on public.academy_members
  for each row execute function public.membership_claimed_in_its_own_right();

drop trigger if exists team_members_claimed on public.team_members;
create trigger team_members_claimed
  before insert or update of role on public.team_members
  for each row execute function public.membership_claimed_in_its_own_right();

/**
 * For the app's own writers (`addHat`, `joinTeam` in lib/membership.ts), which
 * find the row already there and write nothing new: say the person holds this
 * membership in their own right. Service role only.
 */
create or replace function public.claim_membership(p_academy uuid, p_profile uuid, p_team uuid default null)
returns void
language sql security definer set search_path = public as $fn$
  update public.academy_members set via_family = false
   where academy_id = p_academy and profile_id = p_profile and via_family and p_team is null;
  update public.team_members set via_family = false
   where team_id = p_team and profile_id = p_profile and academy_id = p_academy and via_family;
$fn$;
revoke all on function public.claim_membership(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.claim_membership(uuid, uuid, uuid) to service_role;

-- ---------------------------------------------------------------- a link goes: what it made goes
/**
 * Take back what family links made for one person in one club and no link
 * keeps any more. Returns { squads, club } — how many squad places went, and
 * whether the club membership did.
 */
create or replace function app_private.unsettle_family(p_profile uuid, p_academy uuid)
returns jsonb
language plpgsql security definer set search_path = public as $fn$
declare
  v_squads integer := 0;
  v_club   boolean := false;
begin
  -- A club or an account that is itself being deleted takes its rows with it.
  if p_profile is null or p_academy is null
     or not exists (select 1 from public.academies a where a.id = p_academy)
     or not exists (select 1 from public.profiles pr where pr.id = p_profile) then
    return jsonb_build_object('squads', 0, 'club', false);
  end if;

  -- A family-made place in a squad none of their children is in any more.
  delete from public.team_members tm
   where tm.academy_id = p_academy and tm.profile_id = p_profile and tm.via_family
     and not exists (
       select 1 from public.player_guardians pg
         join public.players pl on pl.id = pg.player_id
        where pg.profile_id = p_profile and pg.academy_id = p_academy and pl.team_id = tm.team_id);
  get diagnostics v_squads = row_count;

  -- The club membership: family-made, still active (a person the club removed
  -- is left as the club left them), no link left in this club, and nothing
  -- else that makes them somebody here.
  if exists (
       select 1 from public.academy_members am
        where am.academy_id = p_academy and am.profile_id = p_profile
          and am.via_family and am.status = 'active'
          and am.roles <@ array['parent']::public.academy_role[])
     and not exists (select 1 from public.player_guardians pg where pg.profile_id = p_profile and pg.academy_id = p_academy)
     and not exists (select 1 from public.team_members tm where tm.profile_id = p_profile and tm.academy_id = p_academy)
     and not exists (select 1 from public.club_roles cr where cr.profile_id = p_profile and cr.academy_id = p_academy)
     and not exists (select 1 from public.league_roles lr where lr.profile_id = p_profile and lr.academy_id = p_academy)
     and not exists (select 1 from public.referees r where r.profile_id = p_profile and r.academy_id = p_academy)
     and not exists (select 1 from public.players pl where pl.profile_id = p_profile and pl.academy_id = p_academy)
  then
    -- Removed first: that is what clears every chat seat in the club (0005).
    update public.academy_members set status = 'removed', removed_at = now()
     where academy_id = p_academy and profile_id = p_profile;
    -- Then gone: a 'removed' row would stop a later link settling them again.
    delete from public.academy_members where academy_id = p_academy and profile_id = p_profile;
    v_club := true;
  end if;

  return jsonb_build_object('squads', v_squads, 'club', v_club);
end;
$fn$;
revoke all on function app_private.unsettle_family(uuid, uuid) from public, anon, authenticated;

create or replace function public.unsettle_family_of_guardian()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  perform app_private.unsettle_family(old.profile_id, old.academy_id);
  return old;
end;
$fn$;

/** The child changes squad, or comes off one: the family's place in the old squad goes with them. */
create or replace function public.unsettle_family_of_player()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  v_profile uuid;
begin
  if old.team_id is null or old.team_id is not distinct from new.team_id then
    return new;
  end if;
  for v_profile in
    select pg.profile_id from public.player_guardians pg where pg.player_id = new.id and pg.academy_id = new.academy_id
  loop
    perform app_private.unsettle_family(v_profile, new.academy_id);
  end loop;
  return new;
end;
$fn$;
revoke all on function public.unsettle_family_of_guardian(), public.unsettle_family_of_player() from public, anon, authenticated;

drop trigger if exists player_guardians_unsettle_family on public.player_guardians;
create trigger player_guardians_unsettle_family
  after delete on public.player_guardians
  for each row execute function public.unsettle_family_of_guardian();

-- Named to sort after `players_settle_family` (0355): the new squad's place is made, then the old one's taken.
drop trigger if exists players_unsettle_family on public.players;
create trigger players_unsettle_family
  after update of team_id on public.players
  for each row execute function public.unsettle_family_of_player();
