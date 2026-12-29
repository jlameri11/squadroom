-- Hiro item 5: notices with "Seen by" and a one-tap nudge, league → clubs.
-- Switch `notice_nudge` (the organiser's), off by default.
--
-- Club → families has both already and is not touched: `club_messages`
-- (0243) shows "Seen by N of M" and "Re-ping the unseen", once a day a person.
--
-- League → clubs had half. A competition's Notices (0213) show the league
-- "Seen by N of M" — a count of PEOPLE, never names, and it must stay that.
-- What a league secretary actually needs before a wet Saturday is a different
-- question: which CLUBS have opened it. That is a fact about a club, not about
-- a person, and the league already knows every entered club by name — it
-- entered them.
--
--   notice_clubs_seen(channel, messages)   per notice: how many entered clubs
--       have opened it (somebody who runs or coaches at the club has read the
--       channel since), and the NAMES OF THE CLUBS that have not. No person is
--       named or counted per club.
--   nudge_notice_clubs(message)            one tap: the heads (owners and
--       admins) of each club that has not opened it get one line in the app —
--       the league's name and that a notice is waiting, never the notice's
--       words — that opens the channel. Once a day a notice and a person; a
--       club that has opened it is never nudged; the league is told how many
--       clubs, not who.
--
-- The nudge is the existing kind `announcement_repeat` (what a club's re-ping
-- uses), so the kind list is not touched. Replays before 0361: reads only
-- what exists by 0343 and re-creates nothing.

create table if not exists public.notice_nudges (
  message_id  uuid not null references public.messages(id) on delete cascade,
  academy_id  uuid not null references public.academies(id) on delete cascade,   -- the CLUB nudged
  nudged_by   uuid references public.profiles(id) on delete set null,
  nudged_on   date not null default current_date,
  nudged_at   timestamptz not null default now(),
  people      integer not null default 0,
  primary key (message_id, academy_id, nudged_on)
);
comment on table public.notice_nudges is
  'Hiro item 5: a league nudged a club about a notice, once a day. Closed to every browser.';
alter table public.notice_nudges enable row level security;
drop policy if exists notice_nudges_server_only on public.notice_nudges;
create policy notice_nudges_server_only on public.notice_nudges as restrictive for all to authenticated, anon
  using (false) with check (false);
revoke all on public.notice_nudges from public, anon, authenticated;

/** The competition of a notices channel the caller hosts, with the switch asked; null otherwise. */
create or replace function app_private.notice_nudge_competition(p_channel uuid)
returns uuid
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_competition uuid;
  v_organiser   uuid;
begin
  select c.competition_id into v_competition from public.channels c where c.id = p_channel and c.type = 'notices';
  if v_competition is null or auth.uid() is null or not app_private.is_channel_host(p_channel) then
    return null;
  end if;
  select organiser_id into v_organiser from public.competitions where id = v_competition;
  if not app_private.feature_on(v_organiser, 'notice_nudge') then
    return null;
  end if;
  return v_competition;
end;
$fn$;
revoke all on function app_private.notice_nudge_competition(uuid) from public, anon, authenticated;

/**
 * Each entered club and whether it has opened a notice: somebody who runs or
 * coaches at the club has read the channel since it was posted. The league's
 * own organisation is not one of its clubs.
 */
create or replace function app_private.notice_clubs(p_competition uuid, p_channel uuid, p_message uuid)
returns table(academy_id uuid, club text, seen boolean)
language sql stable security definer set search_path = public as $fn$
  select a.id, a.name,
         exists (
           select 1
             from public.academy_members am
             join public.notice_reads nr on nr.channel_id = p_channel and nr.profile_id = am.profile_id
            where am.academy_id = a.id and am.status = 'active' and am.role in ('owner', 'admin', 'coach')
              and nr.last_read_at >= (select m.created_at from public.messages m where m.id = p_message))
    from public.competition_clubs cc
    join public.academies a on a.id = cc.academy_id
    join public.competitions c on c.id = cc.competition_id
   where cc.competition_id = p_competition and cc.status = 'active' and cc.academy_id <> c.organiser_id
$fn$;
revoke all on function app_private.notice_clubs(uuid, uuid, uuid) from public, anon, authenticated;

/**
 * For the league, per notice: { message_id, seen, total, waiting: [club names],
 * nudged_today }. An empty array without the switch or to anybody but the
 * channel's host.
 */
create or replace function public.notice_clubs_seen(p_channel uuid, p_message_ids uuid[])
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_competition uuid := app_private.notice_nudge_competition(p_channel);
begin
  if v_competition is null then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'message_id', m.id,
             'seen', (select count(*) from app_private.notice_clubs(v_competition, p_channel, m.id) nc where nc.seen),
             'total', (select count(*) from app_private.notice_clubs(v_competition, p_channel, m.id) nc),
             'waiting', coalesce((select jsonb_agg(nc.club order by nc.club)
                                    from app_private.notice_clubs(v_competition, p_channel, m.id) nc where not nc.seen), '[]'::jsonb),
             'nudged_today', exists (select 1 from public.notice_nudges nn where nn.message_id = m.id and nn.nudged_on = current_date)))
      from public.messages m
     where m.channel_id = p_channel and m.id = any (p_message_ids) and m.deleted_at is null), '[]'::jsonb);
end;
$fn$;
revoke all on function public.notice_clubs_seen(uuid, uuid[]) from public, anon;
grant execute on function public.notice_clubs_seen(uuid, uuid[]) to authenticated;

/**
 * One tap: nudge the heads of every club that has not opened this notice.
 * Returns { clubs, people, already_today } — counts, never who.
 */
create or replace function public.nudge_notice_clubs(p_message uuid)
returns jsonb
language plpgsql security definer set search_path = public as $fn$
declare
  v_me          uuid := auth.uid();
  m             public.messages;
  v_competition uuid;
  v_league      text;
  v_name        text;
  v_club        record;
  v_n           integer;
  v_clubs       integer := 0;
  v_people      integer := 0;
  v_already     integer := 0;
begin
  select * into m from public.messages where id = p_message and deleted_at is null;
  if m.id is null then
    raise exception 'That notice is not there any more.' using errcode = '42501';
  end if;
  v_competition := app_private.notice_nudge_competition(m.channel_id);
  if v_competition is null then
    raise exception 'Only the league that posted a notice can nudge the clubs about it.' using errcode = '42501';
  end if;
  select a.name, c.name into v_league, v_name
    from public.competitions c join public.academies a on a.id = c.organiser_id where c.id = v_competition;

  for v_club in select * from app_private.notice_clubs(v_competition, m.channel_id, m.id) nc where not nc.seen loop
    if exists (select 1 from public.notice_nudges nn
                where nn.message_id = m.id and nn.academy_id = v_club.academy_id and nn.nudged_on = current_date) then
      v_already := v_already + 1;
      continue;
    end if;
    -- The words of the notice are not repeated: a line in the app is pushed,
    -- and a club-staff notice is not for a lock screen.
    insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, scheduled_for, dedupe_key)
    select v_club.academy_id, am.profile_id, 'announcement_repeat',
           v_league || ' · a notice is waiting',
           'Your club has not opened a notice about ' || v_name || ' yet.',
           '/chat/' || m.channel_id::text,
           jsonb_build_object('notice_message_id', m.id, 'competition_id', v_competition, 'nudge', true), now(),
           'noticenudge:' || m.id::text || ':' || am.profile_id::text || ':' || current_date::text
      from public.academy_members am
     where am.academy_id = v_club.academy_id and am.status = 'active' and am.role in ('owner', 'admin')
       and am.profile_id <> v_me
    on conflict (dedupe_key) do nothing;
    get diagnostics v_n = row_count;
    insert into public.notice_nudges (message_id, academy_id, nudged_by, people)
    values (m.id, v_club.academy_id, v_me, v_n)
    on conflict do nothing;
    v_clubs := v_clubs + 1;
    v_people := v_people + v_n;
  end loop;

  return jsonb_build_object('clubs', v_clubs, 'people', v_people, 'already_today', v_already);
end;
$fn$;
revoke all on function public.nudge_notice_clubs(uuid) from public, anon;
grant execute on function public.nudge_notice_clubs(uuid) to authenticated;
