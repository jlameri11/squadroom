-- 0560: three ways in for a parent with no link (Joey's master brief, 22 Dec 2026, Agent 5 part a).
--
--   "First screen for a parent with no link: three big choices — 'I have a
--    link or code', 'Find my club' (search; register if open, else 'Ask to
--    join' into the club's Join requests), 'Just follow a team' (follow with
--    no account). Nobody gets into a team chat without the club's approval
--    or a valid link."
--
-- What was already true and is NOT rebuilt here: every join link has ONE
-- six-character code (0089, one generator for both pools since 0271) that
-- is a second spelling of the same row — the link's expiry, use limit and
-- revocation are the code's because there is nothing else to expire; and a
-- wrong code typed into the request route counts against where it came
-- from (0294, `join_code_miss`, 30 an hour). The page that READS a code
-- (/join/<code>) now counts the same way in the same counter (the page's
-- own code; nothing in this file), so a code cannot be searched for there
-- either.
--
-- What is new:
--   · `clubs_to_join(query)`   a signed-in person's search. THE RULE, kept
--     from 0266: a club is found only if it chose to be listed (its
--     `find_a_club` switch). What is relaxed is "has something open": a
--     listed club with nothing open is found too, and offers Ask to join.
--     A club that never added the switch cannot be found by name, by
--     suburb or by slug, and cannot be asked — the refusal is the same
--     sentence as for a club that does not exist.
--   · `ask_to_join(slug, …)`   a PENDING row in the club's own Join
--     requests (`join_requests`, no link, no squad). It opens nothing: the
--     approve route that already decides every request makes the person a
--     member of the club, and with no squad on the request they are in no
--     team chat until the club puts them in a squad.
--   · `my_join_requests()` / `withdraw_join_request(id)`   what the asker
--     sees while waiting.
--   · `public_teams_to_follow(query)`   for "Just follow a team": teams in
--     PUBLISHED competitions by name — what the public match centre already
--     shows a stranger — and the address of the page where following has
--     always lived on the phone (0317). Never a person, never a club's own
--     squad list.
--
-- Additive: five functions. No table, no column, nothing existing changed.

-- ------------------------------------------------------------------ find my club
create or replace function public.clubs_to_join(p_query text)
returns jsonb
language sql stable security definer set search_path = public as $fn$
  with me as (select auth.uid() as id),
  q as (select nullif(btrim(coalesce(p_query, '')), '') as term),
  found as (
    select a.id, a.name, a.slug, a.suburb, a.logo_url, a.primary_colour, a.type
      from public.academies a
     where (select id from me) is not null
       and length(coalesce((select term from q), '')) >= 2
       and a.type <> 'league'
       and a.slug is not null
       and app_private.feature_on(a.id, 'find_a_club')
       and (a.name ilike '%' || (select term from q) || '%'
            or coalesce(a.suburb, '') ilike '%' || (select term from q) || '%')
     order by a.name
     limit 20
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'name', f.name,
           'slug', f.slug,
           'suburb', f.suburb,
           'logo_url', f.logo_url,
           'primary_colour', f.primary_colour,
           'type', f.type,
           'open', (select count(*) from public.programs p
                     where p.academy_id = f.id and p.status = 'open'
                       and (p.opens_at is null or p.opens_at <= now())
                       and (p.closes_at is null or p.closes_at > now())),
           'member', exists (select 1 from public.academy_members am
                              where am.academy_id = f.id and am.profile_id = (select id from me) and am.status = 'active'),
           'asked', exists (select 1 from public.join_requests r
                             where r.academy_id = f.id and r.profile_id = (select id from me) and r.status = 'pending')
         ) order by f.name), '[]'::jsonb)
    from found f;
$fn$;
revoke all on function public.clubs_to_join(text) from public, anon;
grant execute on function public.clubs_to_join(text) to authenticated;
comment on function public.clubs_to_join(text) is
  'Find my club (0560): clubs that chose to be listed (find_a_club), by name or suburb, two letters at least, for a signed-in person. How many programs are open, whether the caller is already in, whether they have already asked. Never a person; a club that is not listed is not found.';

-- ------------------------------------------------------------------ ask to join
create or replace function public.ask_to_join(
  p_slug text,
  p_children jsonb default '[]'::jsonb,
  p_message text default null,
  p_conduct_document uuid default null,
  p_conduct_name text default null
)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_me      uuid := auth.uid();
  v_club    public.academies;
  v_kids    jsonb := '[]'::jsonb;
  v_kid     jsonb;
  v_name    text;
  v_dob     date;
  v_open    uuid;
  v_id      uuid;
  v_doc     uuid;
  v_profile record;
begin
  if v_me is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;

  select * into v_club from public.academies a
   where a.slug = lower(btrim(coalesce(p_slug, ''))) and a.type <> 'league';
  -- One sentence for "no such club" and "a club that is not listed": asking
  -- must not be a way to find out which clubs are here.
  if v_club.id is null or not app_private.feature_on(v_club.id, 'find_a_club') then
    raise exception 'That club isn''t taking requests here. Ask them for their link or code.' using errcode = '22023';
  end if;

  if exists (select 1 from public.academy_members am
              where am.academy_id = v_club.id and am.profile_id = v_me and am.status = 'active') then
    raise exception 'You''re already in %.', v_club.name using errcode = '22023';
  end if;

  -- Asking twice is the same ask.
  select r.id into v_open from public.join_requests r
   where r.academy_id = v_club.id and r.profile_id = v_me and r.status = 'pending'
   order by r.created_at desc limit 1;
  if v_open is not null then
    return jsonb_build_object('request_id', v_open, 'already', true, 'club', v_club.name);
  end if;

  -- The caps are here, not on a screen: a signed-in person can call this
  -- directly. Five clubs a day; the same club twice in thirty days.
  if (select count(*) from public.join_requests r
       where r.profile_id = v_me and r.join_link_id is null and r.created_at > now() - interval '24 hours') >= 5 then
    raise exception 'That''s a lot of requests for one day. Try again tomorrow.' using errcode = '22023';
  end if;
  if (select count(*) from public.join_requests r
       where r.profile_id = v_me and r.academy_id = v_club.id and r.join_link_id is null
         and r.created_at > now() - interval '30 days') >= 2 then
    raise exception 'You''ve asked % twice this month. Ask them for their link or code.', v_club.name using errcode = '22023';
  end if;

  if p_children is not null and jsonb_typeof(p_children) = 'array' then
    if jsonb_array_length(p_children) > 6 then
      raise exception 'Six children at most in one request.' using errcode = '22023';
    end if;
    for v_kid in select * from jsonb_array_elements(p_children) loop
      v_name := btrim(coalesce(v_kid ->> 'name', ''));
      continue when v_name = '';
      if length(v_name) > 80 then
        raise exception 'That name is too long.' using errcode = '22023';
      end if;
      begin
        v_dob := nullif(v_kid ->> 'dob', '')::date;
      exception when others then
        raise exception '%''s date of birth doesn''t look right.', v_name using errcode = '22023';
      end;
      if v_dob is not null and (v_dob > current_date or v_dob < current_date - interval '100 years') then
        raise exception '%''s date of birth doesn''t look right.', v_name using errcode = '22023';
      end if;
      v_kids := v_kids || jsonb_build_array(jsonb_build_object('name', v_name, 'dob', v_dob));
    end loop;
  end if;

  -- 0364: a club with a Code of Conduct has it signed before a child is
  -- added. The screen is handed the words to sign instead of a refusal.
  v_doc := app_private.conduct_document(v_club.id, 'parents');
  if v_doc is not null and jsonb_array_length(v_kids) > 0
     and (p_conduct_document is distinct from v_doc or length(btrim(coalesce(p_conduct_name, ''))) < 2) then
    return jsonb_build_object('sign', public.conduct_to_sign(v_club.id, 'parents'), 'club', v_club.name);
  end if;

  select p.full_name, p.phone::text as phone,
         (select e.email from public.account_emails e where e.profile_id = p.id) as email
    into v_profile
    from public.profiles p where p.id = v_me;

  insert into public.join_requests (
    academy_id, team_id, join_link_id, profile_id, full_name, phone, email,
    children_names, children, message, secret_hash, conduct_document_id, conduct_signed_name)
  values (
    v_club.id, null, null, v_me,
    coalesce(nullif(btrim(v_profile.full_name), ''), 'Unnamed'),
    v_profile.phone, v_profile.email,
    coalesce((select array_agg(k ->> 'name') from jsonb_array_elements(v_kids) k), '{}'),
    v_kids,
    nullif(left(btrim(coalesce(p_message, '')), 300), ''),
    -- Kept for the column (0018); the session, not a device secret, is the proof since 0272.
    md5(gen_random_uuid()::text) || md5(gen_random_uuid()::text),
    case when jsonb_array_length(v_kids) > 0 then p_conduct_document end,
    case when jsonb_array_length(v_kids) > 0 then nullif(btrim(coalesce(p_conduct_name, '')), '') end)
  returning id into v_id;

  return jsonb_build_object('request_id', v_id, 'already', false, 'club', v_club.name);
end;
$fn$;
revoke all on function public.ask_to_join(text, jsonb, text, uuid, text) from public, anon;
grant execute on function public.ask_to_join(text, jsonb, text, uuid, text) to authenticated;
comment on function public.ask_to_join(text, jsonb, text, uuid, text) is
  'Ask to join (0560): a pending join request in a listed club''s own queue, with no link and no squad. Opens nothing — the club approves, and a squad (so a team chat) is the club''s to give. Five clubs a day, the same club twice in thirty days; an unlisted club answers as a club that does not exist.';

-- ------------------------------------------------------------------ what I am waiting on
create or replace function public.my_join_requests()
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id,
           'club', a.name,
           'team', t.name,
           'status', r.status,
           'asked_at', r.created_at
         ) order by r.created_at desc), '[]'::jsonb)
    from public.join_requests r
    join public.academies a on a.id = r.academy_id
    left join public.teams t on t.id = r.team_id
   where r.profile_id = auth.uid()
     and auth.uid() is not null
     and (r.status = 'pending' or (r.status = 'declined' and r.decided_at > now() - interval '14 days'));
$fn$;
revoke all on function public.my_join_requests() from public, anon;
grant execute on function public.my_join_requests() to authenticated;
comment on function public.my_join_requests() is
  'The caller''s own requests to join (0560): the ones waiting, and a no from the last fortnight. A club''s and a squad''s name only.';

create or replace function public.withdraw_join_request(p_request uuid)
returns boolean
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_n integer;
begin
  -- 'expired' is the only undecided end a request has (0018's constraint ties declined to a decider).
  update public.join_requests
     set status = 'expired'
   where id = p_request and profile_id = auth.uid() and auth.uid() is not null and status = 'pending';
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$fn$;
revoke all on function public.withdraw_join_request(uuid) from public, anon;
grant execute on function public.withdraw_join_request(uuid) to authenticated;
comment on function public.withdraw_join_request(uuid) is
  'The asker takes their own pending request to join back (0560).';

-- ------------------------------------------------------------------ just follow a team
create or replace function public.public_teams_to_follow(p_query text)
returns jsonb
language sql stable security definer set search_path = public as $fn$
  with q as (select nullif(btrim(coalesce(p_query, '')), '') as term)
  select coalesce(jsonb_agg(jsonb_build_object(
           'entry', s.id,
           'team', s.display_name,
           'division', s.division,
           'competition', s.name,
           'slug', s.public_slug,
           'starts_on', s.starts_on
         ) order by s.display_name, s.name), '[]'::jsonb)
    from (
      select e.id, e.display_name, e.division, c.name, c.public_slug, c.starts_on
        from public.competition_entries e
        join public.competitions c on c.id = e.competition_id
       where length(coalesce((select term from q), '')) >= 3
         and c.published_at is not null
         and c.public_slug is not null
         and c.ended_at is null
         and e.withdrawn_at is null
         and (e.display_name ilike '%' || (select term from q) || '%'
              or c.name ilike '%' || (select term from q) || '%')
       order by e.display_name, c.name
       limit 30
    ) s;
$fn$;
revoke all on function public.public_teams_to_follow(text) from public;
grant execute on function public.public_teams_to_follow(text) to anon, authenticated;
comment on function public.public_teams_to_follow(text) is
  'Just follow a team (0560): teams in published, running competitions by team or competition name, three letters at least — the names a stranger can already read on the public match centre, and where to follow them. Never a person.';

insert into app_private.anon_callable (proname, why) values
  ('public_teams_to_follow', 'Just follow a team: team and competition names from published competitions, by search, with the public page''s address — what the match centre already shows, never a person')
on conflict (proname) do update set why = excluded.why;

-- ------------------------------------------------------------------ a code cannot be searched for
-- 0294's `attempt_allowed` counts a miss and says whether that miss was
-- still inside the cap. That alone lets a guesser carry on: past the cap a
-- miss is refused, but a HIT was still answered. This one only looks — the
-- join page and the request route ask it BEFORE reading a typed code, so an
-- address past the cap gets the same refusal for a real code and a wrong one.
create or replace function public.attempts_over(p_kind text, p_key text, p_max integer, p_minutes integer)
returns boolean language sql stable security definer set search_path = public, extensions as $$
  select count(*) >= p_max from public.security_attempts
   where kind = p_kind and key_hash = md5(coalesce(p_key, 'unknown')) and at > now() - make_interval(mins => p_minutes);
$$;
revoke all on function public.attempts_over(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.attempts_over(text, text, integer, integer) to service_role;
comment on function public.attempts_over(text, text, integer, integer) is
  'Whether an address (its hash) has already used up a cap, without counting a try (0560). Server only, beside attempt_allowed (0294).';
