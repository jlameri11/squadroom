-- 0600 — a squad's chat rooms, by who they are for (hiro item 17; Joey, 20 Dec 2026).
--
-- (Numbered 0600, not the 0388 the build table gives it: it stands on 0571's
-- `channels.audience` and its two-staff safeguard, and a migration must
-- replay from empty in number order.)
--
-- "Team chat: players only, parents only, or both. Plus coaches-only chat
--  and staff-only notes."
--
-- "Both" is the squad's chat, as it has always been. Behind the club's
-- switch `chat_groups` the squad's coach can open up to three more rooms,
-- each an ordinary chat (`channels`, type 'custom', the squad's `team_id`)
-- with an `audience` (0571 made the column, for 'players'):
--
--   'parents'  the squad's parents and its coaches. No child is in it.
--   'players'  the squad's players who have their own login, and its coaches.
--              0571's safeguard is the rule and is not changed here: it
--              exists, and takes a message, only with TWO staff in it who
--              hold a current Working With Children Check. And 0076 stands:
--              an under-18's parents are brought into any chat their child
--              is in, so they read every word — but in a players' room only
--              the players and the staff write (a trigger below), which is
--              what makes it the players' room.
--   'staff'    the squad's coaches and managers only: the coaches' own room.
--
-- Staff-only NOTES are what they already are: a note on a player's card
-- (`player_reports`, kind 'note', 0196), which no family ever reads.
--
-- WHO IS IN A ROOM IS WORKED OUT, THEN KEPT: `app_private.sync_team_room`
-- writes the membership from the squad (`team_members`), and a trigger on
-- `team_members` runs it again whenever somebody joins or leaves the squad.
-- Nobody is added by hand, so a room cannot drift into something else.

alter table public.channels drop constraint if exists channels_audience_check;
alter table public.channels add constraint channels_audience_check check (audience in ('all', 'players', 'parents', 'staff'));
-- One room of each kind a squad.
create unique index if not exists channels_one_team_room on public.channels (team_id, audience)
  where type = 'custom' and audience <> 'all' and team_id is not null;

-- Who belongs in a squad's room of a kind.
create or replace function app_private.team_room_people(p_team uuid, p_audience text)
returns setof uuid
language sql stable security definer set search_path = public as $fn$
  select distinct tm.profile_id
    from public.team_members tm
    join public.academy_members am on am.academy_id = tm.academy_id and am.profile_id = tm.profile_id and am.status = 'active'
   where tm.team_id = p_team
     and (tm.role::text = 'coach'
          or (p_audience = 'parents' and tm.role::text = 'parent')
          or (p_audience = 'players' and tm.role::text = 'player'));
$fn$;
revoke execute on function app_private.team_room_people(uuid, text) from public, anon, authenticated;

-- Make a room's members what the squad says. Staff first, so a players' room
-- has its two cleared staff before a player is in it.
create or replace function app_private.sync_team_room(p_channel uuid)
returns void
language plpgsql volatile security definer set search_path = public as $fn$
declare
  c public.channels;
begin
  select * into c from public.channels where id = p_channel and type = 'custom' and team_id is not null and audience <> 'all';
  if c.id is null then return; end if;
  insert into public.channel_members (academy_id, channel_id, profile_id, role)
  select c.academy_id, c.id, tm.profile_id, 'host'
    from public.team_members tm
   where tm.team_id = c.team_id and tm.role::text = 'coach'
  on conflict (channel_id, profile_id) do nothing;
  insert into public.channel_members (academy_id, channel_id, profile_id, role)
  select c.academy_id, c.id, p, 'member'
    from app_private.team_room_people(c.team_id, c.audience) p
  on conflict (channel_id, profile_id) do nothing;
  -- Somebody who left the squad leaves its rooms. A parent in a players'
  -- room is there for their child (0076) and goes when the child does.
  delete from public.channel_members cm
   where cm.channel_id = c.id
     and cm.profile_id not in (select app_private.team_room_people(c.team_id, c.audience))
     and not (c.audience = 'players' and exists (
           select 1 from public.channel_members kid
            where kid.channel_id = c.id and kid.profile_id in (select app_private.team_room_people(c.team_id, 'players'))
              and cm.profile_id in (select app_private.guardians_of(c.academy_id, kid.profile_id))));
end;
$fn$;
revoke execute on function app_private.sync_team_room(uuid) from public, anon, authenticated;

create or replace function app_private.team_rooms_follow_the_squad()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  v_team uuid := coalesce(new.team_id, old.team_id);
  r      record;
begin
  for r in select c.id from public.channels c
            where c.team_id = v_team and c.type = 'custom' and c.audience <> 'all' and c.status = 'active' loop
    perform app_private.sync_team_room(r.id);
  end loop;
  return null;
end;
$fn$;
revoke execute on function app_private.team_rooms_follow_the_squad() from public, anon, authenticated;
drop trigger if exists team_members_keep_rooms on public.team_members;
create trigger team_members_keep_rooms
  after insert or delete or update of role on public.team_members
  for each row execute function app_private.team_rooms_follow_the_squad();

-- In a players' room the players and the staff write; a parent reads.
-- In a staff room and a parents' room no child's login writes at all (none is in them).
create or replace function app_private.team_room_who_writes()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  c public.channels;
begin
  select * into c from public.channels where id = new.channel_id;
  if c.type::text <> 'custom' or c.team_id is null or c.audience <> 'players' or new.sender_id is null then
    return new;
  end if;
  if new.sender_id in (select app_private.team_room_people(c.team_id, 'players')) then
    return new;
  end if;
  raise exception 'This is the players'' chat: parents can read it, and the players and their coaches write in it.' using errcode = '42501';
end;
$fn$;
revoke execute on function app_private.team_room_who_writes() from public, anon, authenticated;
drop trigger if exists messages_team_room_who_writes on public.messages;
create trigger messages_team_room_who_writes
  before insert on public.messages
  for each row execute function app_private.team_room_who_writes();

-- ---------------------------------------------------------------------------
-- The coach's side: what rooms the squad has, opening one, closing one.
-- ---------------------------------------------------------------------------
create or replace function public.team_rooms(p_team uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  t public.teams;
begin
  select * into t from public.teams where id = p_team;
  if t.id is null or auth.uid() is null or not coalesce(app_private.is_team_coach(p_team), false) then
    raise exception 'only the squad''s coach or manager sets up its chat rooms' using errcode = '42501';
  end if;
  if not coalesce(app_private.feature_on(t.academy_id, 'chat_groups'), false) then
    raise exception 'the club has not added chat rooms by audience' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'team', t.name,
    'team_chat', (select c.id from public.channels c where c.team_id = p_team and c.type = 'team' and c.status = 'active' limit 1),
    -- The staff a players' room would have, counted the way 0571 counts them.
    'cleared_staff', (select count(*) from public.team_members tm
                       where tm.team_id = p_team and tm.role::text = 'coach' and app_private.has_current_clearance(t.academy_id, tm.profile_id)),
    'players_with_login', (select count(*) from public.team_members tm where tm.team_id = p_team and tm.role::text = 'player'),
    'rooms', coalesce((
      select jsonb_agg(jsonb_build_object('audience', a.k,
               'channel_id', c.id, 'name', c.name, 'open', c.id is not null,
               'people', (select count(*) from public.channel_members cm where cm.channel_id = c.id)) order by a.ord)
        from (values ('parents', 1), ('players', 2), ('staff', 3)) a(k, ord)
        left join public.channels c on c.team_id = p_team and c.type = 'custom' and c.audience = a.k and c.status = 'active'), '[]'::jsonb));
end;
$fn$;
revoke execute on function public.team_rooms(uuid) from public, anon;
grant execute on function public.team_rooms(uuid) to authenticated;

create or replace function public.open_team_room(p_team uuid, p_audience text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  t    public.teams;
  v_id uuid;
  v_n  integer;
begin
  select * into t from public.teams where id = p_team;
  if t.id is null or auth.uid() is null or not coalesce(app_private.is_team_coach(p_team), false) then
    raise exception 'only the squad''s coach or manager sets up its chat rooms' using errcode = '42501';
  end if;
  if not coalesce(app_private.feature_on(t.academy_id, 'chat_groups'), false) then
    raise exception 'the club has not added chat rooms by audience' using errcode = '42501';
  end if;
  if p_audience not in ('parents', 'players', 'staff') then
    raise exception 'a room is for parents, players or coaches' using errcode = '22023';
  end if;
  select c.id into v_id from public.channels c where c.team_id = p_team and c.type = 'custom' and c.audience = p_audience;
  if p_audience = 'players' then
    select count(*) into v_n from public.team_members tm
     where tm.team_id = p_team and tm.role::text = 'coach' and app_private.has_current_clearance(t.academy_id, tm.profile_id);
    if v_n < 2 then
      raise exception 'A players'' chat needs two staff with a current Working With Children Check on the squad first. This squad has %.', v_n using errcode = '42501';
    end if;
  end if;
  if v_id is null then
    -- Made as an ordinary chat, filled, and only then named for its audience:
    -- 0571 refuses a players' chat that does not already hold its two staff.
    insert into public.channels (academy_id, type, team_id, name, created_by)
    values (t.academy_id, 'custom', p_team,
            t.name || case p_audience when 'parents' then ' · Parents' when 'players' then ' · Players' else ' · Coaches' end, auth.uid())
    returning id into v_id;
    insert into public.channel_members (academy_id, channel_id, profile_id, role)
    select t.academy_id, v_id, tm.profile_id, 'host' from public.team_members tm where tm.team_id = p_team and tm.role::text = 'coach'
    on conflict (channel_id, profile_id) do nothing;
    update public.channels set audience = p_audience where id = v_id;
  else
    update public.channels set status = 'active', archived_at = null where id = v_id;
  end if;
  perform app_private.sync_team_room(v_id);
  return jsonb_build_object('ok', true, 'channel_id', v_id);
end;
$fn$;
revoke execute on function public.open_team_room(uuid, text) from public, anon;
grant execute on function public.open_team_room(uuid, text) to authenticated;

create or replace function public.close_team_room(p_team uuid, p_audience text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  t public.teams;
begin
  select * into t from public.teams where id = p_team;
  if t.id is null or auth.uid() is null or not coalesce(app_private.is_team_coach(p_team), false) then
    raise exception 'only the squad''s coach or manager sets up its chat rooms' using errcode = '42501';
  end if;
  -- Closed, never deleted: what was said is kept.
  update public.channels set status = 'archived', archived_at = now()
   where team_id = p_team and type = 'custom' and audience = p_audience and audience <> 'all';
  return jsonb_build_object('ok', true);
end;
$fn$;
revoke execute on function public.close_team_room(uuid, text) from public, anon;
grant execute on function public.close_team_room(uuid, text) to authenticated;
