-- 0327: a follower hears it on their phone, with no account (Joey, 1 Dec 2026).
--
--   "Followers: 'Get notifications' becomes phone push with no account: game
--    time or field changes, called off, results. Account sign-in stays optional."
--
-- A parent who follows a team from a tournament's shared link (0317) taps
-- "Get notifications". The browser's push subscription is kept against the
-- TEAM (the competition entry) — never against a person: there is no profile,
-- no name, no address, no cookie. What is kept is exactly what a push service
-- needs to deliver one line to that browser, and it goes when the phone says
-- stop, when the push service says the browser threw it away, when the
-- competition ends or is deleted.
--
--   · `team_followers`   one row per (team, browser). RLS on, no policy, no
--                        grant: nobody reads or writes it but the functions.
--   · `follower_pushes`  the queue. A statement-level trigger on `fixtures`
--                        writes one row per following browser when a followed
--                        team's game moves, changes field, is called off, is
--                        back on, or has its result. The same wake-up as the
--                        members' queue (0057, one call per 15 seconds) and
--                        the same sender (lib/push/drain.ts) drain it.
--   · two functions a stranger may call (0185's list): `follow_team_push`
--     and `unfollow_team_push`. The endpoint is the secret that proves which
--     browser is asking — it is never read back out to anybody.
--
-- A push says team names, a time, a field, a score. It never carries a
-- fixture's free-text notes, and so never a child's name.
--
-- Additive: two tables, five functions, two triggers. Nothing that exists
-- returns anything different.

-- ------------------------------------------------------------------ who follows
create table if not exists public.team_followers (
  id             uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions(id) on delete cascade,
  entry_id       uuid not null references public.competition_entries(id) on delete cascade,
  endpoint       text not null check (endpoint ~ '^https://' and length(endpoint) between 20 and 1000),
  p256dh         text not null check (length(p256dh) between 20 and 200),
  auth           text not null check (length(auth) between 8 and 100),
  -- Sends in a row that did not arrive (not "gone": that removes the row at once).
  failures       integer not null default 0,
  delivered_at   timestamptz,
  created_at     timestamptz not null default now(),
  constraint team_followers_once unique (entry_id, endpoint)
);
create index if not exists team_followers_endpoint_idx on public.team_followers (endpoint);
create index if not exists team_followers_competition_idx on public.team_followers (competition_id);
alter table public.team_followers enable row level security;
-- No policy at all, and no grant: a subscription is read and written through
-- the functions below and by the sender. A member, a coach, the organiser and
-- a stranger all read nothing — who follows a team is nobody's business.
revoke all on public.team_followers from public, anon, authenticated;
comment on table public.team_followers is
  'A browser that asked for pushes about one team from a public team link. No person: an endpoint and its two keys. Read and written through follow_team_push / unfollow_team_push and the sender only.';

-- ------------------------------------------------------------------ the queue
create table if not exists public.follower_pushes (
  id             uuid primary key default gen_random_uuid(),
  follower_id    uuid not null references public.team_followers(id) on delete cascade,
  competition_id uuid not null references public.competitions(id) on delete cascade,
  entry_id       uuid not null references public.competition_entries(id) on delete cascade,
  -- Null when one line stands for several games (a day called off).
  fixture_id     uuid references public.fixtures(id) on delete cascade,
  kind           text not null check (kind in ('time', 'field', 'off', 'back', 'result')),
  title          text not null,
  body           text not null,
  url            text not null,
  tag            text not null,
  scheduled_for  timestamptz not null default now(),
  sent_at        timestamptz,
  -- Marked sent without sending: the same browser was told as a signed-in member.
  skipped        boolean not null default false,
  attempts       integer not null default 0,
  dedupe_key     text not null unique,
  created_at     timestamptz not null default now()
);
create index if not exists follower_pushes_due_idx on public.follower_pushes (scheduled_for) where sent_at is null;
create index if not exists follower_pushes_follower_idx on public.follower_pushes (follower_id);
create index if not exists follower_pushes_fixture_idx on public.follower_pushes (fixture_id);
alter table public.follower_pushes enable row level security;
revoke all on public.follower_pushes from public, anon, authenticated;

-- The same wake-up as the members' queue: one call to the sender per fifteen
-- seconds however many rows land, nothing for a row that is not due (0057).
-- The function reads only `sent_at` and `scheduled_for` of the new rows.
drop trigger if exists follower_pushes_wake on public.follower_pushes;
create trigger follower_pushes_wake
  after insert on public.follower_pushes
  referencing new table as inserted
  for each statement execute function app_private.wake_push_sender();

-- ------------------------------------------------------------------ "Get notifications"
-- Who may: anybody holding the link — that is the point. What stops it being
-- a way to make our sender call an address of a stranger's choosing: the
-- endpoint must be https on one of the push services browsers actually use
-- (Chrome, Edge, Samsung and the rest of Chromium: Google's; Firefox:
-- Mozilla's; Safari: Apple's; Edge on Windows: Microsoft's) — or a name under
-- `.invalid`, which by RFC 2606 can never resolve and is what the suites use.
-- Caps: 500 browsers a team, 20 teams a browser. Asked twice, it is one row.
create or replace function public.follow_team_push(p_slug text, p_entry uuid, p_endpoint text, p_p256dh text, p_auth text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  c          public.competitions;
  e          public.competition_entries;
  v_endpoint text := btrim(coalesce(p_endpoint, ''));
  v_p256dh   text := btrim(coalesce(p_p256dh, ''));
  v_auth     text := btrim(coalesce(p_auth, ''));
begin
  select * into c from public.competitions
   where public_slug = p_slug and published_at is not null and team_links;
  if c.id is not null then
    select * into e from public.competition_entries
     where id = p_entry and competition_id = c.id and withdrawn_at is null;
  end if;
  -- An unpublished competition, one whose team links are off, a wrong slug
  -- and a team that is not in it are one answer.
  if c.id is null or e.id is null then
    raise exception 'no such team' using errcode = '22023';
  end if;
  if c.status = 'ended' then
    raise exception 'this competition has finished' using errcode = '22023';
  end if;

  if length(v_endpoint) > 1000
     or v_endpoint !~ '^https://([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com|invalid)(:443)?/[A-Za-z0-9._~:/?#@!$&''()*+,;=%-]+$' then
    raise exception 'this browser''s notifications cannot be reached' using errcode = '22023';
  end if;
  if v_p256dh !~ '^[A-Za-z0-9_+/=-]{20,200}$' or v_auth !~ '^[A-Za-z0-9_+/=-]{8,100}$' then
    raise exception 'this browser''s notifications cannot be reached' using errcode = '22023';
  end if;

  -- One at a time per team, so two phones asking at once cannot both be the 500th.
  perform pg_advisory_xact_lock(hashtextextended('team_followers:' || p_entry::text, 0));

  if exists (select 1 from public.team_followers where entry_id = p_entry and endpoint = v_endpoint) then
    -- The same phone again (a reload, a new key from the browser): one row, kept fresh.
    update public.team_followers
       set p256dh = v_p256dh, auth = v_auth, failures = 0
     where entry_id = p_entry and endpoint = v_endpoint;
    return jsonb_build_object('state', 'on');
  end if;

  if (select count(*) from public.team_followers where entry_id = p_entry) >= 500 then
    raise exception 'too many phones follow this team already' using errcode = '22023';
  end if;
  if (select count(*) from public.team_followers where endpoint = v_endpoint) >= 20 then
    raise exception 'this phone already follows twenty teams' using errcode = '22023';
  end if;

  insert into public.team_followers (competition_id, entry_id, endpoint, p256dh, auth)
  values (c.id, p_entry, v_endpoint, v_p256dh, v_auth)
  on conflict (entry_id, endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, failures = 0;
  return jsonb_build_object('state', 'on');
end;
$$;
revoke execute on function public.follow_team_push(text, uuid, text, text, text) from public, anon;
grant execute on function public.follow_team_push(text, uuid, text, text, text) to anon, authenticated;

-- "Stop notifications", on the same phone. Whoever holds the endpoint is that
-- browser; the answer is the same whether or not there was a row, so it says
-- nothing about anybody else's. It works after the competition is unpublished
-- too: stopping must never be refused.
create or replace function public.unfollow_team_push(p_entry uuid, p_endpoint text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
begin
  delete from public.team_followers
   where entry_id = p_entry and endpoint = btrim(coalesce(p_endpoint, ''));
  return jsonb_build_object('state', 'off');
end;
$$;
revoke execute on function public.unfollow_team_push(uuid, text) from public, anon;
grant execute on function public.unfollow_team_push(uuid, text) to anon, authenticated;

insert into app_private.anon_callable (proname, why) values
  ('follow_team_push', 'a parent with no account asks for pushes about a team they follow from a published tournament''s team link: stores that browser''s push subscription against the team — https on a known push service only, 500 a team, 20 a browser — and reads nothing back'),
  ('unfollow_team_push', 'the same browser stops its pushes for a team: the push endpoint is the secret that proves it, and the answer is the same whether or not there was one')
on conflict (proname) do update set why = excluded.why;

-- ------------------------------------------------------------------ what a follower hears
-- One statement on `fixtures`, however many games it touches: the old and the
-- new rows side by side, a line for each (browser, game) where something a
-- parent would drive differently for has changed. Several of a team's games
-- called off by one statement (a wet Saturday, 0156) are ONE line, not three
-- that replace each other in the tray.
--
-- Not sent: anything in a competition that is not published with team links
-- on; a game more than two days old (a league typing in last month's scores
-- buzzes nobody); a time taken away. A division that hides its scores says
-- "Full time" and no more. `notes` is free text and is never read here.
create or replace function app_private.queue_follower_pushes()
returns trigger
language plpgsql security definer set search_path = public
as $fn$
begin
  if not exists (select 1 from public.team_followers) then
    return null;
  end if;

  insert into public.follower_pushes (follower_id, competition_id, entry_id, fixture_id, kind, title, body, url, tag, dedupe_key)
  with ev as (
    select n.id as fixture_id, n.competition_id, n.home_entry_id, n.away_entry_id, n.starts_at, n.status,
           c.public_slug as slug,
           coalesce(h.display_name, 'TBC') as home,
           coalesce(aw.display_name, 'TBC') as away,
           to_char(n.starts_at at time zone coalesce(a.timezone, 'Australia/Sydney'), 'Dy FMDD Mon, FMHH12:MIam') as at_,
           to_char(n.starts_at at time zone coalesce(a.timezone, 'Australia/Sydney'), 'Dy FMDD Mon') as day_,
           nullif(concat_ws(' · ', nullif(btrim(coalesce(n.field_label, '')), ''),
                                   nullif(btrim(coalesce((select v.name from public.venues v where v.id = n.venue_id), n.venue_label, '')), '')), '') as where_,
           case n.cancel_reason when 'wet_weather' then 'wet weather' when 'ground_closed' then 'ground closed'
                                when 'forfeit' then 'forfeit' when 'not_enough_players' then 'not enough players' end as reason,
           case when n.home_score is not null and n.away_score is not null
                     and coalesce((select r.scores_public from app_private.division_rules(n.competition_id, n.division) r), true)
                then n.home_score || '–' || n.away_score
                     || case when n.pens_home is not null and n.pens_away is not null
                             then ' (' || n.pens_home || '–' || n.pens_away || ' on penalties)' else '' end
           end as score,
           case
             when n.status in ('cancelled', 'postponed', 'bye')
                  and o.status not in ('cancelled', 'postponed', 'bye', 'final', 'forfeit') then 'off'
             when n.status in ('final', 'forfeit')
                  and (o.status not in ('final', 'forfeit')
                       or o.home_score is distinct from n.home_score or o.away_score is distinct from n.away_score) then 'result'
             when n.status in ('scheduled', 'in_progress') and o.status in ('cancelled', 'postponed') then 'back'
             when n.status in ('scheduled', 'in_progress') and o.status in ('scheduled', 'in_progress')
                  and n.starts_at is not null and o.starts_at is distinct from n.starts_at then 'time'
             when n.status in ('scheduled', 'in_progress') and o.status in ('scheduled', 'in_progress')
                  and (coalesce(o.field_label, '') <> coalesce(n.field_label, '')
                       or coalesce(o.venue_label, '') <> coalesce(n.venue_label, '')
                       or o.venue_id is distinct from n.venue_id) then 'field'
           end as what
      from now_rows n
      join was_rows o on o.id = n.id
      join public.competitions c
        on c.id = n.competition_id and c.published_at is not null and c.public_slug is not null and c.team_links
      join public.academies a on a.id = c.organiser_id
      left join public.competition_entries h on h.id = n.home_entry_id
      left join public.competition_entries aw on aw.id = n.away_entry_id
     where coalesce(greatest(n.starts_at, o.starts_at), now()) > now() - interval '2 days'
  ),
  hits as (
    -- A browser that follows both sides of a game hears about it once.
    select distinct on (f.endpoint, ev.fixture_id)
           f.id as follower_id, f.entry_id, f.endpoint, ev.*
      from ev
      join public.team_followers f
        on f.competition_id = ev.competition_id and f.entry_id in (ev.home_entry_id, ev.away_entry_id)
     where ev.what is not null
     order by f.endpoint, ev.fixture_id, f.created_at
  ),
  counted as (
    select k.*,
           count(*) filter (where k.what = 'off') over (partition by k.endpoint, k.entry_id) as offs,
           row_number() over (partition by k.endpoint, k.entry_id, k.what order by k.starts_at nulls last, k.fixture_id) as nth
      from hits k
  ),
  lines as (
    select k.follower_id, k.competition_id, k.entry_id, k.endpoint, k.what, k.slug,
           case when k.what = 'off' and k.offs > 1 then null else k.fixture_id end as fixture_id,
           case when k.what = 'off' and k.offs > 1
                then (select e.display_name from public.competition_entries e where e.id = k.entry_id)
                else k.home || ' v ' || k.away end as title,
           case
             when k.what = 'off' and k.offs > 1 then
               k.offs || ' games ' || case when k.status = 'postponed' then 'postponed' else 'called off' end
               || coalesce(': ' || k.reason, '') || coalesce(' · ' || k.day_, '')
             when k.what = 'off' then
               case k.status when 'postponed' then 'Postponed' when 'bye' then 'No game: a bye' else 'Called off' end
               || coalesce(': ' || k.reason, '') || coalesce(' · was ' || k.at_, '')
             when k.what = 'back' then 'Back on' || coalesce(': ' || k.at_, '') || coalesce(' · ' || k.where_, '')
             when k.what = 'time' then 'New time: ' || k.at_ || coalesce(' · ' || k.where_, '')
             when k.what = 'field' then 'New field: ' || coalesce(k.where_, 'to come') || coalesce(' · ' || k.at_, '')
             when k.what = 'result' then
               case when k.status = 'forfeit' then 'Forfeit' else 'Full time' end || coalesce(': ' || k.score, '')
           end as body
      from counted k
     where not (k.what = 'off' and k.offs > 1 and k.nth > 1)
  )
  select l.follower_id, l.competition_id, l.entry_id, l.fixture_id, l.what,
         left(l.title, 120), left(l.body, 200),
         '/c/' || l.slug || '?team=' || l.entry_id,
         case when l.fixture_id is null then 'off-' || l.entry_id else 'game-' || l.fixture_id end,
         -- Once per browser, game, kind and wording in a transaction: a
         -- statement run twice says it once; calling the same game off again
         -- next week is news again.
         'fp:' || md5(l.endpoint) || ':' || coalesce(l.fixture_id, l.entry_id) || ':' || l.what || ':' || md5(l.body) || ':' || txid_current()
    from lines l
  on conflict (dedupe_key) do nothing;

  return null;
end;
$fn$;
revoke all on function app_private.queue_follower_pushes() from public, anon, authenticated;

drop trigger if exists fixtures_tell_followers on public.fixtures;
create trigger fixtures_tell_followers
  after update on public.fixtures
  referencing old table as was_rows new table as now_rows
  for each statement execute function app_private.queue_follower_pushes();

-- ------------------------------------------------------------------ the sender's two doors
-- Service role only, like claim_notifications. PL/pgSQL on purpose (0131: a
-- data-modifying CTE in a SQL function may be inlined and run any number of
-- times). Late is history here too (0219): twelve hours, five tries.
create or replace function public.claim_follower_pushes(p_limit integer default 200)
returns table (
  id          uuid,
  follower_id uuid,
  title       text,
  body        text,
  url         text,
  tag         text,
  endpoint    text,
  p256dh      text,
  auth        text
)
language plpgsql security definer set search_path = public
as $fn$
declare
  v_ids uuid[];
begin
  -- Housekeeping, cheap and here so nothing else has to remember it: a
  -- finished competition keeps no browser, and an old line is not kept.
  delete from public.team_followers f
   using public.competitions c
   where c.id = f.competition_id
     and (c.status = 'ended' or (c.ends_on is not null and c.ends_on < current_date - 30));
  delete from public.follower_pushes q where q.created_at < now() - interval '14 days';

  -- Not twice to one phone. A browser that is also signed in with push on
  -- shares its endpoint with a member's subscription; if that member was told
  -- about this game by the members' queue (events_notify_change, through the
  -- fixture's mirrored event), the follower's line is marked done unsent.
  -- Results are not sent to members, so a result always goes.
  update public.follower_pushes q
     set sent_at = now(), skipped = true
    from public.team_followers f
   where f.id = q.follower_id
     and q.sent_at is null and q.scheduled_for <= now()
     and q.kind in ('time', 'field', 'off', 'back')
     and exists (
       select 1
         from public.push_subscriptions s
         join public.notification_queue n on n.profile_id = s.profile_id
         join public.events ev on ev.id::text = n.payload->>'event_id'
         join public.fixtures x on x.id = ev.fixture_id
        where s.endpoint = f.endpoint and s.failed_at is null
          and n.kind in ('event_changed', 'event_cancelled', 'event_back_on')
          and n.created_at between q.created_at - interval '10 minutes' and q.created_at + interval '10 minutes'
          and (x.id = q.fixture_id
               or (q.fixture_id is null and q.entry_id in (x.home_entry_id, x.away_entry_id))));

  with picked as (
    select q.id
      from public.follower_pushes q
     where q.sent_at is null
       and q.scheduled_for <= now()
       and q.scheduled_for > now() - interval '12 hours'
       and q.attempts < 5
     order by q.scheduled_for
     limit p_limit
     for update skip locked
  ),
  marked as (
    update public.follower_pushes q
       set attempts = q.attempts + 1
      from picked
     where q.id = picked.id
    returning q.id
  )
  select coalesce(array_agg(marked.id), '{}'::uuid[]) into v_ids from marked;

  return query
    select q.id, q.follower_id, q.title, q.body, q.url, q.tag, f.endpoint, f.p256dh, f.auth
      from public.follower_pushes q
      join public.team_followers f on f.id = q.follower_id
     where q.id = any(v_ids);
end;
$fn$;
revoke execute on function public.claim_follower_pushes(integer) from public, anon, authenticated;
grant execute on function public.claim_follower_pushes(integer) to service_role;

-- What happened to what was claimed. Sent: marked, and the browser is known
-- good. Gone (the push service answered 404 or 410 — the browser threw the
-- subscription away): the row is removed at once, and its queue with it.
-- Failed some other way: counted, and after twenty in a row with nothing
-- delivered in between the row is removed too, so an address that never
-- answers does not hold one of a team's 500 places for ever.
create or replace function public.follower_pushes_done(p_sent uuid[], p_gone uuid[], p_failed uuid[])
returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_gone integer := 0;
  v_dropped integer := 0;
begin
  update public.follower_pushes set sent_at = now() where id = any(coalesce(p_sent, '{}'));
  update public.team_followers f
     set failures = 0, delivered_at = now()
   where f.id in (select q.follower_id from public.follower_pushes q where q.id = any(coalesce(p_sent, '{}')));

  with gone as (
    delete from public.team_followers where id = any(coalesce(p_gone, '{}')) returning 1
  )
  select count(*) into v_gone from gone;

  update public.team_followers set failures = failures + 1 where id = any(coalesce(p_failed, '{}'));
  with dropped as (
    delete from public.team_followers where id = any(coalesce(p_failed, '{}')) and failures >= 20 returning 1
  )
  select count(*) into v_dropped from dropped;

  return jsonb_build_object('gone', v_gone, 'dropped', v_dropped);
end;
$fn$;
revoke execute on function public.follower_pushes_done(uuid[], uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.follower_pushes_done(uuid[], uuid[], uuid[]) to service_role;
