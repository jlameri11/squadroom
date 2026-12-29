-- 0606 — official duties (hiro item 24; Joey, 20 Dec 2026).
--
-- "Official duties: concussion spotter rostered, appointed club referee
--  shown to team management."
--
-- (Numbered 0606, not the 0409 the build table gives it: it adds a kind of
-- notification through 0462's `add_notification_kinds`.)
--
-- Behind the club's switch `official_duties`, a game carries two duties:
--   concussion_spotter  an ADULT the coach rosters to watch for head knocks
--                       and tell the coach. They are told (no child named),
--                       see it on their Home, and can say they cannot.
--   referee             who is refereeing: for a league game the league's
--                       own appointment (0161), read not copied; for a
--                       club's own game a name the club writes in.
-- Shown to TEAM MANAGEMENT — the squad's coach or manager and the club's
-- staff — and to the person rostered. A family is not shown who referees
-- or spots. Referee PAYMENTS stay parked (3 Nov 2026): nothing here is money.

select app_private.add_notification_kinds(array['official_duty']);

create table if not exists public.event_officials (
  event_id    uuid not null,
  academy_id  uuid not null references public.academies(id) on delete cascade,
  role        text not null check (role in ('concussion_spotter', 'referee')),
  profile_id  uuid references public.profiles(id) on delete cascade,
  name        text check (name is null or char_length(name) between 1 and 80),
  declined_at timestamptz,
  set_by      uuid references public.profiles(id) on delete set null,
  set_at      timestamptz not null default now(),
  primary key (event_id, role),
  constraint event_officials_somebody check (profile_id is not null or name is not null),
  foreign key (event_id, academy_id) references public.events(id, academy_id) on delete cascade
);
create index if not exists event_officials_profile_idx on public.event_officials (profile_id) where profile_id is not null;
alter table public.event_officials enable row level security;
revoke all on public.event_officials from anon, authenticated;
drop policy if exists event_officials_functions_only on public.event_officials;
create policy event_officials_functions_only on public.event_officials
  as restrictive for all to anon, authenticated using (false) with check (false);

create or replace function app_private.officials_event_row(p_event uuid)
returns public.events
language plpgsql stable security definer set search_path = public as $fn$
declare
  e public.events;
begin
  select * into e from public.events where id = p_event;
  if e.id is null or e.team_id is null or auth.uid() is null
     or not (coalesce(app_private.is_team_coach(e.team_id), false) or coalesce(app_private.is_academy_staff(e.academy_id), false)) then
    raise exception 'a game''s officials are shown to the team''s management' using errcode = '42501';
  end if;
  if not coalesce(app_private.feature_on(e.academy_id, 'official_duties'), false) then
    raise exception 'the club has not added official duties' using errcode = '42501';
  end if;
  if e.type::text not in ('match', 'tournament') then
    raise exception 'only a game has officials' using errcode = '22023';
  end if;
  return e;
end;
$fn$;
revoke execute on function app_private.officials_event_row(uuid) from public, anon, authenticated;

create or replace function public.event_officials(p_event uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  e public.events;
begin
  e := app_private.officials_event_row(p_event);
  return jsonb_build_object(
    'spotter', (select jsonb_build_object('profile_id', o.profile_id, 'declined', o.declined_at is not null,
                         'name', coalesce((select p.full_name from public.profiles p where p.id = o.profile_id), o.name))
                  from public.event_officials o where o.event_id = p_event and o.role = 'concussion_spotter'),
    -- A league game: the league's own appointment. A club's own game: what the club wrote.
    'referee', case when e.fixture_id is not null then (
                 select jsonb_build_object('name', r.full_name, 'status', ra.status, 'from', 'league')
                   from public.referee_appointments ra join public.referees r on r.id = ra.referee_id
                  where ra.fixture_id = e.fixture_id and ra.role::text = 'referee' and ra.status::text in ('offered', 'accepted', 'confirmed')
                  order by (ra.status::text = 'offered'), ra.offered_at desc limit 1)
               else (select jsonb_build_object('name', coalesce((select p.full_name from public.profiles p where p.id = o.profile_id), o.name), 'from', 'club')
                       from public.event_officials o where o.event_id = p_event and o.role = 'referee') end,
    'in_competition', e.fixture_id is not null,
    -- Who can be rostered to spot: the squad's adults (parents and coaches). Never a child's login.
    'adults', coalesce((
      select jsonb_agg(jsonb_build_object('profile_id', x.profile_id, 'name', x.full_name, 'role', x.role) order by x.full_name)
        from (select distinct on (tm.profile_id) tm.profile_id, p.full_name, tm.role::text as role
                from public.team_members tm join public.profiles p on p.id = tm.profile_id
               where tm.team_id = e.team_id and tm.role::text in ('parent', 'coach')
                 and not app_private.is_child_account(tm.profile_id)
               order by tm.profile_id, (tm.role::text = 'coach') desc) x), '[]'::jsonb));
end;
$fn$;
revoke execute on function public.event_officials(uuid) from public, anon;
grant execute on function public.event_officials(uuid) to authenticated;

-- Roster somebody (p_profile, one of the squad's adults) or write a name in; both null clears the duty.
create or replace function public.set_event_official(p_event uuid, p_role text, p_profile uuid default null, p_name text default null)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  e      public.events;
  v_name text := nullif(left(btrim(coalesce(p_name, '')), 80), '');
  v_tz   text;
begin
  e := app_private.officials_event_row(p_event);
  if p_role not in ('concussion_spotter', 'referee') then
    raise exception 'the duties are the concussion spotter and the referee' using errcode = '22023';
  end if;
  if p_role = 'referee' and e.fixture_id is not null then
    raise exception 'this game is in a competition: the league appoints its referee' using errcode = '22023';
  end if;
  if p_profile is null and v_name is null then
    delete from public.event_officials where event_id = p_event and role = p_role;
    return jsonb_build_object('ok', true, 'cleared', true);
  end if;
  if p_profile is not null then
    if app_private.is_child_account(p_profile)
       or not exists (select 1 from public.academy_members am where am.academy_id = e.academy_id and am.profile_id = p_profile and am.status = 'active') then
      raise exception 'a duty is for an adult of the club' using errcode = '22023';
    end if;
    if p_role = 'concussion_spotter' and not exists (
         select 1 from public.team_members tm where tm.team_id = e.team_id and tm.profile_id = p_profile and tm.role::text in ('parent', 'coach')) then
      raise exception 'the spotter is one of this squad''s adults' using errcode = '22023';
    end if;
  end if;
  insert into public.event_officials (event_id, academy_id, role, profile_id, name, set_by)
  values (p_event, e.academy_id, p_role, p_profile, case when p_profile is null then v_name end, auth.uid())
  on conflict (event_id, role) do update
    set profile_id = excluded.profile_id, name = excluded.name, declined_at = null, set_by = excluded.set_by, set_at = now();
  -- The person is told. No child is named.
  if p_profile is not null and p_profile <> auth.uid() then
    select coalesce(a.timezone, 'Australia/Sydney') into v_tz from public.academies a where a.id = e.academy_id;
    insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, dedupe_key)
    values (e.academy_id, p_profile, 'official_duty',
            case p_role when 'concussion_spotter' then 'You are the concussion spotter' else 'You are refereeing' end
              || ' on ' || to_char(e.starts_at at time zone v_tz, 'Dy FMDD Mon'),
            case p_role when 'concussion_spotter' then 'Watch for head knocks during the game and tell the coach straight away. Open the game if you cannot do it.'
                        else 'The coach has put you down to referee. Open the game if you cannot do it.' end,
            '/calendar/' || e.id, jsonb_build_object('event_id', e.id, 'role', p_role),
            'official:' || e.id || ':' || p_role || ':' || p_profile)
    on conflict (dedupe_key) do nothing;
  end if;
  return jsonb_build_object('ok', true);
end;
$fn$;
revoke execute on function public.set_event_official(uuid, text, uuid, text) from public, anon;
grant execute on function public.set_event_official(uuid, text, uuid, text) to authenticated;

-- The rostered person's own duties to come (for their Home and the game's page), and "I can't".
create or replace function public.my_official_duties(p_academy uuid)
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select coalesce(jsonb_agg(jsonb_build_object('event_id', e.id, 'role', o.role, 'title', e.title, 'opponent', e.opponent, 'starts_at', e.starts_at,
                              'team', (select t.name from public.teams t where t.id = e.team_id), 'declined', o.declined_at is not null) order by e.starts_at), '[]'::jsonb)
    from public.event_officials o join public.events e on e.id = o.event_id
   where auth.uid() is not null and o.profile_id = auth.uid() and o.academy_id = p_academy
     and e.cancelled_at is null and e.starts_at > now() - interval '3 hours'
     and app_private.feature_on(p_academy, 'official_duties');
$fn$;
revoke execute on function public.my_official_duties(uuid) from public, anon;
grant execute on function public.my_official_duties(uuid) to authenticated;

create or replace function public.decline_official_duty(p_event uuid, p_role text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  o public.event_officials;
  e public.events;
begin
  select * into o from public.event_officials where event_id = p_event and role = p_role and profile_id = auth.uid();
  if o.event_id is null or auth.uid() is null then
    raise exception 'that duty is not yours' using errcode = '42501';
  end if;
  select * into e from public.events where id = p_event;
  update public.event_officials set declined_at = now() where event_id = p_event and role = p_role;
  -- The squad's coaches hear, so somebody else can be asked.
  insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, dedupe_key)
  select e.academy_id, tm.profile_id, 'official_duty',
         case p_role when 'concussion_spotter' then 'Your concussion spotter can''t do it' else 'Your referee can''t do it' end,
         'Open the game to ask somebody else.', '/calendar/' || e.id, jsonb_build_object('event_id', e.id, 'role', p_role),
         'official-declined:' || e.id || ':' || p_role || ':' || tm.profile_id || ':' || now()
    from public.team_members tm where tm.team_id = e.team_id and tm.role::text = 'coach' and tm.profile_id <> auth.uid()
  on conflict (dedupe_key) do nothing;
  return jsonb_build_object('ok', true);
end;
$fn$;
revoke execute on function public.decline_official_duty(uuid, text) from public, anon;
grant execute on function public.decline_official_duty(uuid, text) to authenticated;
