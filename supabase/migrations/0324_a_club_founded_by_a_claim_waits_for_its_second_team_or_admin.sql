-- 0324: a club founded by claiming one team is not asked for the second
-- sign-in step until it has a second team or a second person running it.
--
-- Joey, 1 Dec 2026: "Two-step: exempt a club founded by claiming one team.
-- Ask for it once the club has a second team or a second admin."
--
-- Every new club requires two-step of the people who run it (0231/0232). A
-- coach who taps "This is my team" on a tournament's link and is approved
-- founds a one-team club (0317) and met the code once, before adding a
-- player. Now:
--   · the club's origin is kept on the club: `academies.founded_by_claim`,
--     set by `finish_entry_claim` on the one path that makes a new club, and
--     by nothing a browser can send (the trigger below);
--   · `app_private.two_step_applies(club)` is the one place the requirement
--     is decided: the club requires it (`two_step_required`, untouched) AND
--     it is not a claim-founded club that still has at most one active team
--     and one person running it (an active owner or admin, or league staff —
--     the people 0231 asks);
--   · the lock (`two_step_ok_for`) and the screen (`two_step_status`) both
--     ask it, so they cannot disagree. The moment a second team or a second
--     owner/admin exists, it applies as at any club: no powers until the
--     code, asked once at the next open, the normal flow.
-- Counted live, not latched: nothing to go stale, and the rule reads as it
-- was said ("while it has one team and one admin"). A club that someone who
-- chose an authenticator app runs is still held to that choice (0224).
-- Clubs founded any other way: nothing changes. Clubs founded by a claim
-- before today are not marked — nothing recorded how they were made.

alter table public.academies add column if not exists founded_by_claim boolean not null default false;
comment on column public.academies.founded_by_claim is
  'This club was made by an approved claim on a tournament team (finish_entry_claim, 0317). While it has at most one active team and one owner/admin, two-step sign-in is not asked of it (app_private.two_step_applies, 0324). Set by that function only; a browser''s write to it is ignored.';

-- An owner may update their club's row (academies_update), and anyone may
-- insert one they created; neither may say how a club was founded. A write
-- from a browser runs as `authenticated`; the founding path runs as its
-- definer, and a script as the service role.
create or replace function app_private.keep_founded_by_claim()
returns trigger
language plpgsql set search_path = public as $fn$
begin
  if current_user in ('authenticated', 'anon') then
    new.founded_by_claim := case when tg_op = 'UPDATE' then old.founded_by_claim else false end;
  end if;
  return new;
end;
$fn$;
revoke all on function app_private.keep_founded_by_claim() from public, anon, authenticated;
drop trigger if exists academies_keep_founded_by_claim on public.academies;
create trigger academies_keep_founded_by_claim
  before insert or update of founded_by_claim on public.academies
  for each row execute function app_private.keep_founded_by_claim();

/** Whether two-step sign-in is asked of the people who run this organisation, today. */
create or replace function app_private.two_step_applies(p_academy uuid)
returns boolean
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_required boolean;
  v_claim    boolean;
begin
  select a.two_step_required, a.founded_by_claim into v_required, v_claim
    from public.academies a where a.id = p_academy;
  if not coalesce(v_required, false) then
    return false;
  end if;
  -- Every club but a claim-founded one stops here: one row read, as before.
  if not coalesce(v_claim, false) then
    return true;
  end if;
  if (select count(*) from public.teams t where t.academy_id = p_academy and t.status = 'active') > 1 then
    return true;
  end if;
  return (select count(*) from (
            select m.profile_id from public.academy_members m
             where m.academy_id = p_academy and m.status = 'active'
               and m.roles && array['owner', 'admin']::public.academy_role[]
            union
            select lr.profile_id from public.league_roles lr where lr.academy_id = p_academy) x) > 1;
end;
$fn$;
revoke all on function app_private.two_step_applies(uuid) from public, anon, authenticated;

-- 0232's rule, asking the one place.
create or replace function app_private.two_step_ok_for(p_academy uuid)
returns boolean
language plpgsql stable security definer set search_path = public as $fn$
begin
  if app_private.two_step_applies(p_academy) then
    return coalesce(auth.jwt() ->> 'aal', '') = 'aal2' or app_private.two_step_passed();
  end if;
  return app_private.two_step_ok();
end;
$fn$;

-- 0232's answer for the wall, asking the same place: `required` is true
-- only where two-step applies to an organisation this person runs. Walked
-- over the caller's own organisations, never the whole table.
create or replace function public.two_step_status()
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_where text;
  v_aal2 boolean := coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
  v_passed boolean := app_private.two_step_passed();
  r record;
begin
  if auth.uid() is null then
    return null;
  end if;
  for r in
    select a.id, a.name from public.academies a
     where a.two_step_required
       and a.id in (select am.academy_id from public.academy_members am
                     where am.profile_id = auth.uid() and am.status = 'active' and am.role in ('owner', 'admin')
                    union
                    select lr.academy_id from public.league_roles lr where lr.profile_id = auth.uid())
     order by a.name
  loop
    if app_private.two_step_applies(r.id) then
      v_where := r.name;
      exit;
    end if;
  end loop;
  return jsonb_build_object(
    'required', v_where is not null,
    'where', v_where,
    'enrolled', exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified'),
    'aal2', v_aal2,
    'passed', v_passed,
    'ok', v_aal2 or v_passed,
    'trusted_until', (select p.trusted_until from public.two_step_passes p
                       where p.session_id = app_private.session_id() and p.profile_id = auth.uid() and p.trusted_until > now()));
end;
$fn$;
revoke execute on function public.two_step_status() from public, anon;
grant execute on function public.two_step_status() to authenticated;

-- 0317's function, unchanged but for the one line that marks a club it founds.
create or replace function public.finish_entry_claim(p_entry uuid, p_academy uuid default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  k         public.entry_claims;
  e         public.competition_entries;
  c         public.competitions;
  v_academy uuid;
  v_team    uuid;
  v_age     text;
  v_season  text;
  v_n       integer;
  v_tz      text;
begin
  if v_uid is null then
    raise exception 'must be signed in' using errcode = '42501';
  end if;
  select * into k from public.entry_claims
   where entry_id = p_entry and profile_id = v_uid and status in ('approved', 'done') for update;
  if k.id is null then
    raise exception 'the organiser has not approved this yet' using errcode = '42501';
  end if;
  if k.status = 'done' then
    return jsonb_build_object('state', 'done', 'team_id', k.team_id, 'academy_id', k.academy_id);
  end if;
  select * into e from public.competition_entries where id = p_entry for update;
  select * into c from public.competitions where id = k.competition_id;
  if e.academy_id is not null then
    raise exception 'that team already belongs to a club' using errcode = '22023';
  end if;

  -- Read from the membership itself: the organiser's approval is the proof
  -- here, and a second sign-in step must not strand a coach half-way.
  if p_academy is not null then
    if not exists (select 1 from public.academy_members m
                    where m.academy_id = p_academy and m.profile_id = v_uid and m.status = 'active'
                      and m.roles && array['owner', 'admin']::public.academy_role[]) then
      raise exception 'you do not run that club' using errcode = '42501';
    end if;
    v_academy := p_academy;
  else
    select count(*), (array_agg(m.academy_id))[1] into v_n, v_academy
      from public.academy_members m
     where m.profile_id = v_uid and m.status = 'active'
       and m.roles && array['owner', 'admin']::public.academy_role[]
       and m.academy_id <> c.organiser_id;
    if v_n > 1 then
      return jsonb_build_object('state', 'choose');
    end if;
    if v_n = 0 then
      select timezone into v_tz from public.academies where id = c.organiser_id;
      v_academy := public.create_academy(e.display_name, 'club', coalesce(v_tz, 'Australia/Sydney'));
      -- 0324: founded by this claim, and only here — a club the coach already
      -- ran, or picked, is whatever it was.
      update public.academies set founded_by_claim = true where id = v_academy;
    end if;
  end if;

  -- "U10" in the division or the team's name is the squad's age group.
  v_age := substring(e.division || ' ' || e.display_name from '[Uu]([0-9]{1,2})(?![0-9])');
  v_age := case when v_age is not null and v_age::integer between 5 and 99 then 'U' || v_age::integer else 'Open' end;
  v_season := coalesce(nullif(btrim(coalesce(c.season, '')), ''), to_char(coalesce(c.starts_on, current_date), 'YYYY'));

  select id into v_team from public.teams
   where academy_id = v_academy and name = btrim(e.display_name) and season = v_season;
  if v_team is null then
    insert into public.teams (academy_id, name, age_group, season, status, created_by)
    values (v_academy, btrim(e.display_name), v_age, v_season, 'active', v_uid)
    returning id into v_team;
  end if;

  insert into public.competition_clubs (competition_id, academy_id, status, invited_by, joined_at)
  values (c.id, v_academy, 'active', k.decided_by, now())
  on conflict (competition_id, academy_id) do update
    set status = 'active', joined_at = coalesce(public.competition_clubs.joined_at, now());

  update public.competition_entries set academy_id = v_academy, team_id = v_team where id = p_entry;
  update public.entry_claims set status = 'done', academy_id = v_academy, team_id = v_team where id = k.id;

  return jsonb_build_object('state', 'done', 'team_id', v_team, 'academy_id', v_academy);
end;
$$;
revoke execute on function public.finish_entry_claim(uuid, uuid) from public, anon;
grant execute on function public.finish_entry_claim(uuid, uuid) to authenticated;
