-- 0333: a claim-founded club that has once been asked for the second
-- sign-in step stays asked, even if it shrinks back to one team and one
-- person running it.
--
-- Joey, 2 Dec 2026: "Two-step: once a club has been asked (grew past one
-- team or one admin), it stays asked even if it shrinks back." And:
-- "Settings → Club shows 'Not required yet' for an exempt club, not
-- 'Required'."
--
-- 0324 counted live: a club that ended its second squad was exempt again.
-- Now the moment it grows is kept on the club (`two_step_asked_at`), written
-- by a trigger on the three tables the count reads (teams, academy_members,
-- league_roles) and by nothing a browser can send. `two_step_applies` reads
-- the mark first and the live count second, so the two cannot disagree on
-- the day it grows.
--
-- `two_step_state(club)` is the one word Settings → Club prints: 'off' (a
-- club from before the rule), 'waiting' (a claim-founded club not yet
-- asked), 'required'. Only somebody who runs the club is told.

alter table public.academies add column if not exists two_step_asked_at timestamptz;
comment on column public.academies.two_step_asked_at is
  'When a claim-founded club (founded_by_claim) first had a second active team or a second person running it. From then two-step sign-in is asked of it for good (0333). Set by app_private.mark_two_step_asked only; a browser''s write to it is ignored.';

-- 0324's guard, now keeping both columns from a browser.
create or replace function app_private.keep_founded_by_claim()
returns trigger
language plpgsql set search_path = public as $fn$
begin
  if current_user in ('authenticated', 'anon') then
    new.founded_by_claim := case when tg_op = 'UPDATE' then old.founded_by_claim else false end;
    new.two_step_asked_at := case when tg_op = 'UPDATE' then old.two_step_asked_at else null end;
  end if;
  return new;
end;
$fn$;
revoke all on function app_private.keep_founded_by_claim() from public, anon, authenticated;
drop trigger if exists academies_keep_founded_by_claim on public.academies;
create trigger academies_keep_founded_by_claim
  before insert or update of founded_by_claim, two_step_asked_at on public.academies
  for each row execute function app_private.keep_founded_by_claim();

/** More than one active team, or more than one person running it, today. */
create or replace function app_private.two_step_grown(p_academy uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select (select count(*) from public.teams t where t.academy_id = p_academy and t.status = 'active') > 1
      or (select count(*) from (
            select m.profile_id from public.academy_members m
             where m.academy_id = p_academy and m.status = 'active'
               and m.roles && array['owner', 'admin']::public.academy_role[]
            union
            select lr.profile_id from public.league_roles lr where lr.academy_id = p_academy) x) > 1;
$fn$;
revoke all on function app_private.two_step_grown(uuid) from public, anon, authenticated;

-- The mark. Definer, so the write passes the guard above whoever added the
-- team or the admin.
create or replace function app_private.mark_two_step_asked()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if exists (select 1 from public.academies a
              where a.id = new.academy_id and a.founded_by_claim and a.two_step_asked_at is null)
     and app_private.two_step_grown(new.academy_id) then
    update public.academies set two_step_asked_at = now()
     where id = new.academy_id and two_step_asked_at is null;
  end if;
  return null;
end;
$fn$;
revoke all on function app_private.mark_two_step_asked() from public, anon, authenticated;

drop trigger if exists teams_mark_two_step_asked on public.teams;
create trigger teams_mark_two_step_asked
  after insert or update of status, academy_id on public.teams
  for each row execute function app_private.mark_two_step_asked();
drop trigger if exists academy_members_mark_two_step_asked on public.academy_members;
create trigger academy_members_mark_two_step_asked
  after insert or update of status, role, roles on public.academy_members
  for each row execute function app_private.mark_two_step_asked();
drop trigger if exists league_roles_mark_two_step_asked on public.league_roles;
create trigger league_roles_mark_two_step_asked
  after insert on public.league_roles
  for each row execute function app_private.mark_two_step_asked();

-- A club already past one team or one admin today is marked now.
update public.academies a set two_step_asked_at = now()
 where a.founded_by_claim and a.two_step_asked_at is null and app_private.two_step_grown(a.id);

/** Whether two-step sign-in is asked of the people who run this organisation. */
create or replace function app_private.two_step_applies(p_academy uuid)
returns boolean
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_required boolean;
  v_claim    boolean;
  v_asked    timestamptz;
begin
  select a.two_step_required, a.founded_by_claim, a.two_step_asked_at into v_required, v_claim, v_asked
    from public.academies a where a.id = p_academy;
  if not coalesce(v_required, false) then
    return false;
  end if;
  -- Every club but a claim-founded one stops here: one row read, as before.
  if not coalesce(v_claim, false) or v_asked is not null then
    return true;
  end if;
  return app_private.two_step_grown(p_academy);
end;
$fn$;
revoke all on function app_private.two_step_applies(uuid) from public, anon, authenticated;

/** The word for Settings → Club: 'off', 'waiting' or 'required'; null to anyone who does not run the club. */
create or replace function public.two_step_state(p_academy uuid)
returns text
language plpgsql stable security definer set search_path = public as $fn$
begin
  if auth.uid() is null or not exists (
       select 1 from public.academy_members m
        where m.academy_id = p_academy and m.profile_id = auth.uid() and m.status = 'active'
          and m.roles && array['owner', 'admin']::public.academy_role[]
       union all
       select 1 from public.league_roles lr where lr.academy_id = p_academy and lr.profile_id = auth.uid()) then
    return null;
  end if;
  if not coalesce((select a.two_step_required from public.academies a where a.id = p_academy), false) then
    return 'off';
  end if;
  return case when app_private.two_step_applies(p_academy) then 'required' else 'waiting' end;
end;
$fn$;
revoke execute on function public.two_step_state(uuid) from public, anon;
grant execute on function public.two_step_state(uuid) to authenticated;
