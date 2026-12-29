-- Hiro item 3: self-serve start. No switch: it is the road in for a club that
-- does not exist yet.
--
-- "A new club goes from sign-up to first team and join link in under 10
-- minutes with no help. Time it and fix anything slower."
--
-- The road was: create an account → name the club → a checklist of eleven
-- links, of which "first team" and "its link" are two different screens two
-- and three taps away. And the founder met a wall on the way: a new club asks
-- for two-step sign-in (0231), so until the founder has done it the role
-- helpers hide their owner's hat — the Teams screen, its insert policy and the
-- link's policy all say no to the person who made the club a minute ago.
--
-- So the first team and its link are ONE step and one function, straight
-- after the name: `start_first_team(club, name, age group)`. It is allowed on
-- a password alone because of what it can touch: it answers only the club's
-- founding owner, and only while the club has NO team at all — an empty club
-- its founder made minutes ago, holding nobody's child. From the second team
-- on it is the ordinary Teams screen under the ordinary rules (two-step
-- included); nothing about those changes here.
--
-- The time is kept by the database, not a stopwatch: `academies.first_link_at`
-- is when the first join link of the club's first team existed, so "minutes
-- from making the club to having a link to hand out" is a fact about every
-- real club (`start_timing`), and the suite's ten-minute claim is read from
-- it as well as from its own clock.

alter table public.academies add column if not exists first_link_at timestamptz;
comment on column public.academies.first_link_at is
  'Hiro item 3: when the club''s first team had a join link. With created_at, how long the road in took.';

/**
 * The founder's first team and its join link, in one call.
 * Returns { team_id, team, age_group, token, code, expires_at, made }.
 * Called again (any name, or none) it returns the same team and a live link
 * — never a second team — so the screen can be reloaded or come back to.
 */
create or replace function public.start_first_team(p_academy uuid, p_name text default null, p_age_group text default null)
returns jsonb
language plpgsql security definer set search_path = public as $fn$
declare
  v_me    uuid := auth.uid();
  v_team  public.teams;
  v_link  public.join_links;
  v_made  boolean := false;
  v_name  text := btrim(coalesce(p_name, ''));
  v_teams integer;
begin
  -- The owner's own row, read plainly: the role helpers hide it until
  -- two-step, which is the wall this step exists to come before.
  if v_me is null or not exists (
    select 1 from public.academy_members am
     where am.academy_id = p_academy and am.profile_id = v_me and am.status = 'active' and am.role = 'owner'
  ) then
    raise exception 'Only the owner who set the club up can do this.' using errcode = '42501';
  end if;
  if exists (select 1 from public.academies a where a.id = p_academy and a.type = 'league') then
    raise exception 'A league has no squads of its own: enter clubs'' teams in a competition instead.' using errcode = '22023';
  end if;

  select count(*) into v_teams from public.teams t where t.academy_id = p_academy;
  if v_teams = 0 then
    if v_name = '' then
      return null;                       -- nothing made yet, and nothing asked for
    end if;
    if char_length(v_name) > 60 then
      raise exception 'Keep the team''s name to 60 characters.' using errcode = '22023';
    end if;
    if coalesce(p_age_group, '') !~ '^(U([5-9]|[1-9][0-9])|Open|Over-[3-9][05])$' then
      raise exception 'Choose an age group.' using errcode = '22023';
    end if;
    insert into public.teams (academy_id, name, age_group, created_by)
    values (p_academy, v_name, p_age_group, v_me)
    returning * into v_team;
    v_made := true;
  else
    -- The club has teams: this is no longer the founder's first step. The one
    -- the founder made here is theirs to see again; anything else is Teams.
    select * into v_team from public.teams t
     where t.academy_id = p_academy and t.created_by = v_me
     order by t.created_at limit 1;
    if v_team.id is null or v_teams > 1 and not coalesce(app_private.is_academy_staff(p_academy), false) then
      raise exception 'Your club has its teams: open Teams to add another.' using errcode = '42501';
    end if;
  end if;

  select * into v_link from public.join_links l
   where l.team_id = v_team.id and l.role = 'parent' and l.revoked_at is null and l.expires_at > now()
     and (l.max_uses is null or l.use_count < l.max_uses)
   order by l.created_at desc limit 1;
  if v_link.id is null then
    insert into public.join_links (academy_id, team_id, role, created_by)
    values (p_academy, v_team.id, 'parent', v_me)
    returning * into v_link;
  end if;
  update public.academies set first_link_at = now() where id = p_academy and first_link_at is null;

  return jsonb_build_object(
    'team_id', v_team.id, 'team', v_team.name, 'age_group', v_team.age_group,
    'token', v_link.token, 'code', v_link.code, 'expires_at', v_link.expires_at, 'made', v_made);
end;
$fn$;
revoke all on function public.start_first_team(uuid, text, text) from public, anon;
grant execute on function public.start_first_team(uuid, text, text) to authenticated;

/**
 * How long the road in took, for the club's own owner: seconds from making
 * the club to its first link (null until there is one).
 */
create or replace function public.start_timing(p_academy uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_me uuid := auth.uid();
  a    public.academies;
begin
  if v_me is null or not exists (
    select 1 from public.academy_members am
     where am.academy_id = p_academy and am.profile_id = v_me and am.status = 'active' and am.role in ('owner', 'admin')
  ) then
    return null;
  end if;
  select * into a from public.academies where id = p_academy;
  return jsonb_build_object(
    'created_at', a.created_at, 'first_link_at', a.first_link_at,
    'seconds', case when a.first_link_at is not null then round(extract(epoch from (a.first_link_at - a.created_at))) end);
end;
$fn$;
revoke all on function public.start_timing(uuid) from public, anon;
grant execute on function public.start_timing(uuid) to authenticated;
