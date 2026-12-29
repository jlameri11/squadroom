-- 0602 — club-branded alerts (hiro item 19; Joey, 20 Dec 2026).
--
-- "Club-branded notifications for weather calls, ground changes and
--  reminders, only to those affected."
--
-- (Numbered 0602, not the 0394 the build table gives it: it adds a kind of
-- notification through 0462's `add_notification_kinds`, and a migration must
-- replay from empty in number order.)
--
-- Behind the club's switch `branded_alerts`:
--
-- 1. THE CLUB'S NAME LEADS. A game called off, moved or back on, and a
--    reminder, already go only to the people that game is for (0064, 0101).
--    With the switch on their notification starts with the club's name —
--    "Demo Academy: Saturday's game is off" — and carries the club's name
--    and crest in its payload, by one trigger on `notification_queue`. Who
--    is told, and when, is not changed by this at all.
--
-- 2. AN ALERT THE CLUB WRITES, TO THOSE AFFECTED AND NOBODY ELSE. A weather
--    call, a ground change or a reminder, aimed at ONE of: a game or session
--    (its squad), a ground on a day (every squad with something on there
--    that day), or a squad. The recipients are worked out from that —
--    never typed, never "everyone" — and the sender is shown the count
--    before sending. It is a push, so it names no child: a message that
--    holds the first name of a child in the squads it is going to is
--    refused.

select app_private.add_notification_kinds(array['club_alert']);

create table if not exists public.club_alerts (
  id          uuid primary key default gen_random_uuid(),
  academy_id  uuid not null references public.academies(id) on delete cascade,
  kind        text not null check (kind in ('weather', 'ground', 'reminder')),
  -- { "event_id": … } | { "venue_id": …, "on": "2026-12-30" } | { "team_id": … }
  scope       jsonb not null,
  title       text not null,
  body        text not null check (char_length(body) between 1 and 400),
  teams       uuid[] not null default '{}',
  recipients  integer not null default 0,
  sent_by     uuid references public.profiles(id) on delete set null,
  sent_at     timestamptz not null default now()
);
create index if not exists club_alerts_academy_idx on public.club_alerts (academy_id, sent_at desc);
alter table public.club_alerts enable row level security;
revoke all on public.club_alerts from anon, authenticated;
drop policy if exists club_alerts_functions_only on public.club_alerts;
create policy club_alerts_functions_only on public.club_alerts
  as restrictive for all to anon, authenticated using (false) with check (false);

-- 1. The club's name leads.
create or replace function app_private.brand_a_notification()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  a public.academies;
begin
  if new.kind not in ('event_cancelled', 'event_changed', 'event_back_on', 'event_reminder', 'club_alert')
     or new.academy_id is null or new.payload ? 'brand'
     or not coalesce(app_private.feature_on(new.academy_id, 'branded_alerts'), false) then
    return new;
  end if;
  select * into a from public.academies where id = new.academy_id;
  if a.id is null then return new; end if;
  new.payload := coalesce(new.payload, '{}'::jsonb) || jsonb_build_object('brand', jsonb_build_object('name', a.name, 'logo_url', a.logo_url));
  if position(lower(a.name) in lower(new.title)) = 0 then
    new.title := left(a.name || ': ' || new.title, 180);
  end if;
  return new;
end;
$fn$;
revoke execute on function app_private.brand_a_notification() from public, anon, authenticated;
drop trigger if exists notification_queue_branded on public.notification_queue;
create trigger notification_queue_branded
  before insert on public.notification_queue
  for each row execute function app_private.brand_a_notification();

-- 2. Which squads an alert's aim reaches, and whether the caller may aim there.
create or replace function app_private.club_alert_teams(p_academy uuid, p_scope jsonb)
returns uuid[]
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_teams uuid[];
  v_tz    text;
begin
  if auth.uid() is null then
    raise exception 'only the club''s staff or a squad''s coach sends an alert' using errcode = '42501';
  end if;
  if not coalesce(app_private.feature_on(p_academy, 'branded_alerts'), false) then
    raise exception 'the club has not added branded alerts' using errcode = '42501';
  end if;
  select coalesce(a.timezone, 'Australia/Sydney') into v_tz from public.academies a where a.id = p_academy;
  if p_scope ? 'event_id' then
    select array_agg(e.team_id) into v_teams from public.events e
     where e.id = (p_scope ->> 'event_id')::uuid and e.academy_id = p_academy and e.team_id is not null;
  elsif p_scope ? 'venue_id' then
    select array_agg(distinct e.team_id) into v_teams from public.events e
     where e.academy_id = p_academy and e.venue_id = (p_scope ->> 'venue_id')::uuid and e.team_id is not null and e.cancelled_at is null
       and (e.starts_at at time zone v_tz)::date = (p_scope ->> 'on')::date;
  elsif p_scope ? 'team_id' then
    select array_agg(t.id) into v_teams from public.teams t where t.id = (p_scope ->> 'team_id')::uuid and t.academy_id = p_academy;
  else
    raise exception 'aim it at a game, a ground on a day, or a squad' using errcode = '22023';
  end if;
  if coalesce(array_length(v_teams, 1), 0) = 0 then
    raise exception 'nobody is affected by that: no squad has anything on there' using errcode = '22023';
  end if;
  -- The club's staff reach any squad; a coach only their own.
  if not coalesce(app_private.is_academy_staff(p_academy), false)
     and exists (select 1 from unnest(v_teams) t where not coalesce(app_private.is_team_coach(t), false)) then
    raise exception 'only the club''s staff or a squad''s coach sends an alert' using errcode = '42501';
  end if;
  return v_teams;
end;
$fn$;
revoke execute on function app_private.club_alert_teams(uuid, jsonb) from public, anon, authenticated;

-- The people of those squads: families, players with a login, coaches.
create or replace function app_private.club_alert_people(p_teams uuid[])
returns setof uuid
language sql stable security definer set search_path = public as $fn$
  select distinct tm.profile_id
    from public.team_members tm
    join public.academy_members am on am.academy_id = tm.academy_id and am.profile_id = tm.profile_id and am.status = 'active'
   where tm.team_id = any (p_teams);
$fn$;
revoke execute on function app_private.club_alert_people(uuid[]) from public, anon, authenticated;

create or replace function public.preview_club_alert(p_academy uuid, p_scope jsonb)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_teams uuid[];
begin
  v_teams := app_private.club_alert_teams(p_academy, p_scope);
  return jsonb_build_object(
    'teams', (select jsonb_agg(t.name order by t.name) from public.teams t where t.id = any (v_teams)),
    'people', (select count(*) from app_private.club_alert_people(v_teams) p where p is distinct from auth.uid()));
end;
$fn$;
revoke execute on function public.preview_club_alert(uuid, jsonb) from public, anon;
grant execute on function public.preview_club_alert(uuid, jsonb) to authenticated;

create or replace function public.send_club_alert(p_academy uuid, p_kind text, p_scope jsonb, p_body text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_teams uuid[];
  v_body  text := btrim(coalesce(p_body, ''));
  v_title text;
  v_url   text;
  v_id    uuid;
  v_n     integer;
  v_name  text;
begin
  v_teams := app_private.club_alert_teams(p_academy, p_scope);
  if p_kind not in ('weather', 'ground', 'reminder') then
    raise exception 'an alert is a weather call, a ground change or a reminder' using errcode = '22023';
  end if;
  if char_length(v_body) < 1 or char_length(v_body) > 400 then
    raise exception 'say it in 400 characters or fewer' using errcode = '22023';
  end if;
  -- It is pushed to a lock screen: it names no child.
  select coalesce(nullif(btrim(pl.preferred_name), ''), split_part(pl.full_name, ' ', 1)) into v_name
    from public.players pl
   where pl.team_id = any (v_teams)
     and char_length(coalesce(nullif(btrim(pl.preferred_name), ''), split_part(pl.full_name, ' ', 1))) >= 3
     and v_body ~* ('\m' || regexp_replace(coalesce(nullif(btrim(pl.preferred_name), ''), split_part(pl.full_name, ' ', 1)), '([^[:alnum:]])', '\\\1', 'g') || '\M')
   limit 1;
  if v_name is not null then
    raise exception 'An alert goes to everybody''s lock screen, so it names no child. Take "%" out.', v_name using errcode = '22023';
  end if;
  v_title := (select a.name from public.academies a where a.id = p_academy) || ': '
             || case p_kind when 'weather' then 'Weather call' when 'ground' then 'Ground change' else 'Reminder' end;
  v_url := case when p_scope ? 'event_id' then '/calendar/' || (p_scope ->> 'event_id') else '/calendar' end;
  insert into public.club_alerts (academy_id, kind, scope, title, body, teams, sent_by)
  values (p_academy, p_kind, p_scope, v_title, v_body, v_teams, auth.uid())
  returning id into v_id;
  insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, dedupe_key)
  select p_academy, p, 'club_alert', v_title, v_body, v_url,
         jsonb_build_object('alert_id', v_id, 'alert_kind', p_kind) || case when p_scope ? 'event_id' then jsonb_build_object('event_id', p_scope ->> 'event_id') else '{}'::jsonb end,
         'club-alert:' || v_id || ':' || p
    from app_private.club_alert_people(v_teams) p
   where p is distinct from auth.uid()
  on conflict (dedupe_key) do nothing;
  get diagnostics v_n = row_count;
  update public.club_alerts set recipients = v_n where id = v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'people', v_n, 'teams', coalesce(array_length(v_teams, 1), 0));
end;
$fn$;
revoke execute on function public.send_club_alert(uuid, text, jsonb, text) from public, anon;
grant execute on function public.send_club_alert(uuid, text, jsonb, text) to authenticated;

-- What the composer offers to aim at, and what was sent lately.
create or replace function public.club_alert_targets(p_academy uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_staff boolean;
  v_tz    text;
begin
  v_staff := coalesce(app_private.is_academy_staff(p_academy), false);
  if auth.uid() is null or not (v_staff or exists (select 1 from public.teams t where t.academy_id = p_academy and app_private.is_team_coach(t.id))) then
    raise exception 'only the club''s staff or a squad''s coach sends an alert' using errcode = '42501';
  end if;
  if not coalesce(app_private.feature_on(p_academy, 'branded_alerts'), false) then
    raise exception 'the club has not added branded alerts' using errcode = '42501';
  end if;
  select coalesce(a.timezone, 'Australia/Sydney') into v_tz from public.academies a where a.id = p_academy;
  return jsonb_build_object(
    'club', (select a.name from public.academies a where a.id = p_academy),
    'teams', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) order by t.name)
                         from public.teams t where t.academy_id = p_academy and t.status = 'active' and (v_staff or app_private.is_team_coach(t.id))), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(x.j order by x.at) from (
                 select e.starts_at as at, jsonb_build_object('id', e.id, 'title', e.title, 'type', e.type, 'starts_at', e.starts_at,
                          'team', (select t.name from public.teams t where t.id = e.team_id)) as j
                   from public.events e
                  where e.academy_id = p_academy and e.team_id is not null and e.cancelled_at is null
                    and e.starts_at between now() - interval '2 hours' and now() + interval '7 days'
                    and (v_staff or app_private.is_team_coach(e.team_id))
                  order by e.starts_at limit 30) x), '[]'::jsonb),
    -- A ground on a day is the club's staff's to aim at (it crosses squads).
    'grounds', case when v_staff then coalesce((select jsonb_agg(x.j order by x.day, x.name) from (
                 select (e.starts_at at time zone v_tz)::date as day, v.name,
                        jsonb_build_object('venue_id', v.id, 'name', v.name, 'on', (e.starts_at at time zone v_tz)::date, 'squads', count(distinct e.team_id)) as j
                   from public.events e join public.venues v on v.id = e.venue_id
                  where e.academy_id = p_academy and e.team_id is not null and e.cancelled_at is null
                    and e.starts_at between now() - interval '2 hours' and now() + interval '3 days'
                  group by v.id, v.name, (e.starts_at at time zone v_tz)::date) x), '[]'::jsonb) else '[]'::jsonb end,
    'sent', coalesce((select jsonb_agg(x.j order by x.at desc) from (
                 select c.sent_at as at, jsonb_build_object('id', c.id, 'kind', c.kind, 'title', c.title, 'body', c.body, 'sent_at', c.sent_at, 'people', c.recipients,
                          'teams', (select jsonb_agg(t.name order by t.name) from public.teams t where t.id = any (c.teams))) as j
                   from public.club_alerts c
                  where c.academy_id = p_academy and (v_staff or c.sent_by = auth.uid())
                  order by c.sent_at desc limit 10) x), '[]'::jsonb));
end;
$fn$;
revoke execute on function public.club_alert_targets(uuid) from public, anon;
grant execute on function public.club_alert_targets(uuid) to authenticated;
