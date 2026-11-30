-- 0317: what happens when somebody opens a tournament's shared link, and the
-- scores on the day (the simplicity rebuild, Joey, 30 Nov 2026).
--
--   · A parent opens /c/{slug}?division=…&team=<entry> with no account and
--     follows the team. Following lives on the phone; this migration gives the
--     page what it needs to draw the team's header and nothing about anyone:
--     `public_team_link` — the competition's kind, dates and timezone, each
--     team's name, group and whether it is taken, and the scores of games
--     being played now.
--   · A coach taps "This is my team". The link is public, so a tap is not a
--     claim: it makes a PENDING claim (`entry_claims`) the organiser approves
--     with one tap. Approved, the coach's own return finishes it the way an
--     organiser's invite always has (0029): their club — a new one-team club
--     if they run none — a squad named after the entry, the club in the
--     competition, the entry theirs. Nobody is ever told who claimed a team.
--   · On the day, one tap per goal: `tap_score` keeps a game's running score
--     (`fixture_tallies`, beside the fixture, never on it — a half-finished
--     score on the fixture would send the wrong team through a semi-final)
--     and, at full time, writes the fixture exactly as the run sheet's Score
--     button does, so the ladder, the mirrored events and the finals seeding
--     (0049's trigger, already automatic) behave as they do today.
--
-- Additive: one column that defaults to today's behaviour, two tables, seven
-- functions. Nothing an existing function returns changes.

-- ------------------------------------------------------------------ the switch
alter table public.competitions add column if not exists team_links boolean not null default false;
comment on column public.competitions.team_links is
  'The public page offers "Follow <team>" and "This is my team" for every team without the link naming one. The tournament wizard turns it on; off, the page is the match centre it always was unless the address carries team=.';

-- ------------------------------------------------------------------ claims
create table if not exists public.entry_claims (
  id             uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions(id) on delete cascade,
  entry_id       uuid not null references public.competition_entries(id) on delete cascade,
  profile_id     uuid not null references public.profiles(id) on delete cascade,
  status         text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'done')),
  academy_id     uuid references public.academies(id) on delete set null,
  team_id        uuid references public.teams(id) on delete set null,
  decided_by     uuid references public.profiles(id) on delete set null,
  decided_at     timestamptz,
  created_at     timestamptz not null default now()
);
-- One live claim per team: a second person cannot claim it too.
create unique index if not exists entry_claims_one_live on public.entry_claims (entry_id) where status in ('pending', 'approved', 'done');
create index if not exists entry_claims_waiting_idx on public.entry_claims (competition_id) where status = 'pending';
create index if not exists entry_claims_profile_idx on public.entry_claims (profile_id);
alter table public.entry_claims enable row level security;
-- No policy at all: read and written through the functions below, each of
-- which names its caller. Another club, and a stranger, read nothing.
revoke all on public.entry_claims from anon, authenticated;

-- ------------------------------------------------------------------ the running score
create table if not exists public.fixture_tallies (
  fixture_id     uuid primary key references public.fixtures(id) on delete cascade,
  competition_id uuid not null references public.competitions(id) on delete cascade,
  home           integer not null default 0 check (home between 0 and 99),
  away           integer not null default 0 check (away between 0 and 99),
  updated_by     uuid references public.profiles(id) on delete set null,
  updated_at     timestamptz not null default now()
);
create index if not exists fixture_tallies_competition_idx on public.fixture_tallies (competition_id);
alter table public.fixture_tallies enable row level security;
revoke all on public.fixture_tallies from anon, authenticated;
grant select on public.fixture_tallies to authenticated;
-- Whoever may read the draw may read the score being kept on it; nobody
-- writes it but `tap_score`.
drop policy if exists fixture_tallies_select on public.fixture_tallies;
create policy fixture_tallies_select on public.fixture_tallies for select to authenticated
  using ((select app_private.is_competition_participant(competition_id)));

-- ------------------------------------------------------------------ the public read
create or replace function public.public_team_link(p_slug text)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select (
    select jsonb_build_object(
      'type', c.type,
      'starts_on', c.starts_on,
      'ends_on', c.ends_on,
      'timezone', coalesce(o.timezone, 'Australia/Sydney'),
      'team_links', c.team_links,
      'entries', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', e.id, 'name', e.display_name, 'division', e.division, 'group', e.group_label,
                 -- Taken, or asked for: either way there is nothing to offer,
                 -- and never a word about who.
                 'claimed', (e.academy_id is not null or exists (
                   select 1 from public.entry_claims k
                    where k.entry_id = e.id and k.status in ('pending', 'approved', 'done'))))
               order by e.division, e.group_label nulls first, e.display_name)
          from public.competition_entries e
         where e.competition_id = c.id and e.withdrawn_at is null), '[]'::jsonb),
      'live', coalesce((
        select jsonb_object_agg(t.fixture_id, jsonb_build_object('home', t.home, 'away', t.away))
          from public.fixture_tallies t
          join public.fixtures f on f.id = t.fixture_id
          cross join lateral app_private.division_rules(c.id, f.division) r
         where t.competition_id = c.id and f.status in ('scheduled', 'in_progress') and r.scores_public), '{}'::jsonb))
      from public.competitions c
      join public.academies o on o.id = c.organiser_id
     where c.public_slug = p_slug and c.published_at is not null);
$$;
revoke execute on function public.public_team_link(text) from public, anon;
grant execute on function public.public_team_link(text) to anon, authenticated;
insert into app_private.anon_callable (proname, why) values
  ('public_team_link', 'a shared tournament link''s team header and its calendar file: the competition''s kind, dates and timezone, each team''s name, group and whether it is taken, and scores being kept now — never a person')
on conflict (proname) do update set why = excluded.why;

-- ------------------------------------------------------------------ one tap per goal
-- Who may: exactly who may write a fixture's score today — the organiser
-- (fixtures_write) or whoever manages either side (fixtures_score_entry).
create or replace function public.tap_score(p_fixture uuid, p_home integer, p_away integer, p_final boolean default false)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  f     public.fixtures;
begin
  if v_uid is null then
    raise exception 'must be signed in' using errcode = '42501';
  end if;
  select * into f from public.fixtures where id = p_fixture for update;
  if f.id is null or not (coalesce(app_private.is_competition_organiser(f.competition_id), false)
                          or coalesce(app_private.can_manage_entry(f.home_entry_id), false)
                          or coalesce(app_private.can_manage_entry(f.away_entry_id), false)) then
    raise exception 'only the organiser or a team''s coach keeps this score' using errcode = '42501';
  end if;
  if p_home is null or p_away is null or p_home < 0 or p_away < 0 or p_home > 99 or p_away > 99 then
    raise exception 'both scores are needed' using errcode = '22023';
  end if;
  if f.status in ('final', 'forfeit') then
    -- A full time sent twice (the answer to the first was lost) is the same answer.
    if p_final and f.home_score = p_home and f.away_score = p_away then
      return jsonb_build_object('state', 'final', 'home', f.home_score, 'away', f.away_score);
    end if;
    raise exception 'this game is already %', f.status using errcode = '22023';
  end if;
  if f.status in ('bye', 'cancelled', 'postponed') or f.ended_at is not null then
    raise exception 'this game is not being played' using errcode = '22023';
  end if;
  if f.home_entry_id is null or f.away_entry_id is null then
    raise exception 'the teams for this game are not known yet' using errcode = '22023';
  end if;

  if p_final then
    -- The same write as the run sheet's Score button, so everything that
    -- follows a result follows this one.
    update public.fixtures
       set home_score = p_home, away_score = p_away, status = 'final',
           score_entered_by = v_uid, score_entered_at = now()
     where id = p_fixture;
    delete from public.fixture_tallies where fixture_id = p_fixture;
    return jsonb_build_object('state', 'final', 'home', p_home, 'away', p_away);
  end if;

  insert into public.fixture_tallies (fixture_id, competition_id, home, away, updated_by, updated_at)
  values (p_fixture, f.competition_id, p_home, p_away, v_uid, now())
  on conflict (fixture_id) do update
    set home = excluded.home, away = excluded.away, updated_by = excluded.updated_by, updated_at = now();
  return jsonb_build_object('state', 'live', 'home', p_home, 'away', p_away);
end;
$$;
revoke execute on function public.tap_score(uuid, integer, integer, boolean) from public, anon;
grant execute on function public.tap_score(uuid, integer, integer, boolean) to authenticated;

-- ------------------------------------------------------------------ "This is my team"
create or replace function public.claim_entry(p_slug text, p_entry uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid  uuid := auth.uid();
  c      public.competitions;
  e      public.competition_entries;
  k      public.entry_claims;
  v_name text;
begin
  if v_uid is null then
    raise exception 'must be signed in' using errcode = '42501';
  end if;
  select * into c from public.competitions where public_slug = p_slug and published_at is not null;
  select * into e from public.competition_entries where id = p_entry and competition_id = c.id and withdrawn_at is null for update;
  if c.id is null or e.id is null then
    raise exception 'no such team' using errcode = '22023';
  end if;
  if c.status = 'ended' then
    raise exception 'this competition has finished' using errcode = '22023';
  end if;

  select * into k from public.entry_claims
   where entry_id = p_entry and status in ('pending', 'approved', 'done');
  if k.id is not null then
    return jsonb_build_object('state', case when k.profile_id = v_uid then k.status else 'claimed' end);
  end if;
  if e.academy_id is not null then
    return jsonb_build_object('state', 'claimed');
  end if;
  -- Three waiting at most: one person does not sit on a whole draw.
  if (select count(*) from public.entry_claims where profile_id = v_uid and status = 'pending') >= 3 then
    raise exception 'you already have three teams waiting for an answer' using errcode = '22023';
  end if;

  insert into public.entry_claims (competition_id, entry_id, profile_id)
  values (c.id, p_entry, v_uid)
  returning * into k;

  -- The organiser hears it, and the notification opens the list to approve from.
  select coalesce(nullif(btrim(full_name), ''), 'Somebody') into v_name from public.profiles where id = v_uid;
  insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, scheduled_for, dedupe_key)
  select c.organiser_id, m.profile_id, 'join_request',
         'A team has been claimed',
         v_name || ' says ' || e.display_name || ' is their team in ' || c.name || ' — approve or decline.',
         '/competitions/' || c.id || '?claims=1',
         jsonb_build_object('entry_claim_id', k.id, 'competition_id', c.id, 'entry_id', e.id),
         now(),
         'entry_claim:' || k.id::text || ':' || m.profile_id::text
    from public.academy_members m
   where m.academy_id = c.organiser_id and m.status = 'active'
     and m.roles && array['owner', 'admin']::public.academy_role[]
     and m.profile_id <> v_uid
  on conflict (dedupe_key) do nothing;

  return jsonb_build_object('state', 'pending');
end;
$$;
revoke execute on function public.claim_entry(text, uuid) from public, anon;
grant execute on function public.claim_entry(text, uuid) to authenticated;

-- What the claim page shows its reader: the team, and where THEIR claim
-- stands. Somebody else's claim reads as "claimed" and no more.
create or replace function public.my_entry_claim(p_slug text, p_entry uuid)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  c       public.competitions;
  e       public.competition_entries;
  k       public.entry_claims;
  v_state text;
  v_clubs jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    raise exception 'must be signed in' using errcode = '42501';
  end if;
  select * into c from public.competitions where public_slug = p_slug and published_at is not null;
  select * into e from public.competition_entries where id = p_entry and competition_id = c.id;
  if c.id is null or e.id is null then
    return null;
  end if;
  select * into k from public.entry_claims
   where entry_id = p_entry and status in ('pending', 'approved', 'done');
  if k.id is not null and k.profile_id = v_uid then
    v_state := k.status;
  elsif e.academy_id is not null and e.team_id is not null and coalesce(app_private.can_manage_entry(e.id), false)
        and not coalesce(app_private.is_competition_organiser(c.id), false) then
    v_state := 'done';
  elsif k.id is not null or e.academy_id is not null then
    v_state := 'claimed';
  elsif exists (select 1 from public.entry_claims where entry_id = p_entry and profile_id = v_uid and status = 'declined') then
    v_state := 'declined';
  else
    v_state := 'none';
  end if;

  if v_state = 'approved' then
    select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name) order by a.name), '[]'::jsonb) into v_clubs
      from public.academy_members m
      join public.academies a on a.id = m.academy_id
     where m.profile_id = v_uid and m.status = 'active'
       and m.roles && array['owner', 'admin']::public.academy_role[]
       and a.id <> c.organiser_id;
  end if;

  return jsonb_build_object(
    'state', v_state,
    'team', e.display_name, 'division', e.division, 'group', e.group_label,
    'competition', c.name,
    'organiser', (select a.name from public.academies a where a.id = c.organiser_id),
    'team_id', case when v_state = 'done' then e.team_id end,
    'academy_id', case when v_state = 'done' then e.academy_id end,
    'clubs', v_clubs);
end;
$$;
revoke execute on function public.my_entry_claim(text, uuid) from public, anon;
grant execute on function public.my_entry_claim(text, uuid) to authenticated;

-- The organiser's list: who is asking for which team.
create or replace function public.entry_claims_waiting(p_competition uuid)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
begin
  if auth.uid() is null or not coalesce(app_private.is_competition_organiser(p_competition), false) then
    raise exception 'only the organiser sees who has claimed a team' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', k.id, 'entry_id', e.id, 'team', e.display_name, 'division', e.division, 'group', e.group_label,
             'who', coalesce(nullif(btrim(p.full_name), ''), 'No name given'),
             -- The address the claimer signed up with: they are asking the
             -- organiser for a team, and the organiser has to know it is them.
             'email', (select ae.email from public.account_emails ae where ae.profile_id = k.profile_id),
             'asked_at', k.created_at)
           order by k.created_at)
      from public.entry_claims k
      join public.competition_entries e on e.id = k.entry_id
      join public.profiles p on p.id = k.profile_id
     where k.competition_id = p_competition and k.status = 'pending'), '[]'::jsonb);
end;
$$;
revoke execute on function public.entry_claims_waiting(uuid) from public, anon;
grant execute on function public.entry_claims_waiting(uuid) to authenticated;

-- One tap: yes or no.
create or replace function public.decide_entry_claim(p_claim uuid, p_approve boolean)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  k     public.entry_claims;
  c     public.competitions;
  e     public.competition_entries;
begin
  select * into k from public.entry_claims where id = p_claim for update;
  if v_uid is null or k.id is null or not coalesce(app_private.is_competition_organiser(k.competition_id), false) then
    raise exception 'only the organiser decides who a team belongs to' using errcode = '42501';
  end if;
  if k.status <> 'pending' then
    raise exception 'already %', k.status using errcode = '22023';
  end if;
  select * into c from public.competitions where id = k.competition_id;
  select * into e from public.competition_entries where id = k.entry_id;
  if p_approve and e.academy_id is not null then
    raise exception 'that team already belongs to a club' using errcode = '22023';
  end if;

  update public.entry_claims
     set status = case when p_approve then 'approved' else 'declined' end, decided_by = v_uid, decided_at = now()
   where id = p_claim;

  -- The coach hears it, and the notification opens their team's page.
  insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, scheduled_for, dedupe_key)
  values (c.organiser_id, k.profile_id, 'role_decided',
          case when p_approve then e.display_name || ' is yours' else 'Not approved' end,
          case when p_approve then 'Approved for ' || c.name || '. Add your players and invite parents.'
               else 'The organiser of ' || c.name || ' did not approve your claim on ' || e.display_name || '.' end,
          '/c/' || c.public_slug || '/mine?team=' || e.id,
          jsonb_build_object('entry_claim_id', k.id, 'competition_id', c.id, 'entry_id', e.id),
          now(),
          'entry_claim_decided:' || k.id::text)
  on conflict (dedupe_key) do nothing;

  return jsonb_build_object('state', case when p_approve then 'approved' else 'declined' end);
end;
$$;
revoke execute on function public.decide_entry_claim(uuid, boolean) from public, anon;
grant execute on function public.decide_entry_claim(uuid, boolean) to authenticated;

-- The coach's return, once approved: what accepting an organiser's invite has
-- always done (0029 and its screen), in one call. Their club — the one they
-- run, the one they pick if they run several, a new one-team club if none —
-- a squad named after the entry, the club in the competition, the entry
-- theirs (the 0029 trigger then mirrors every game into the squad's calendar).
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
