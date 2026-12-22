-- 0563: a hosted event's reminders, its public face, its photo, and what the
-- Club desk reads (Joey's master brief, 22 Dec 2026, Agent 5 part b).
--
--   "Reminders the day before and 2 hours before. … public events on the
--    club website. … Events show on the dashboards' week tiles and To do."
--
--   · `app_private.sweep_club_events()` every ten minutes on pg_cron (a
--     statement in the database, not a Netlify invocation): releases held
--     places nobody paid for and moves the waiting list up, then queues the
--     two reminders — to the people GOING, once each (the queue's dedupe
--     key), as `event_reminder`, which quiet hours do not delay.
--   · `public_club_events(slug)` and `public_club_event(id)`: what a
--     stranger may read of a PUBLIC event — its name, time, place, words,
--     ticket prices and whether there is room. Never who is going, never a
--     count of people. The club website (Agent 1's) lists from the first;
--     /e/{id} draws from the second.
--   · `desk_events(academy)`: the week's events and what needs the host,
--     for the Club desk's tiles and To do. It does not touch `desk_club`.
--   · the `event-photos` bucket: private; a host writes, whoever may see
--     the event reads, and a PUBLIC event's photo can be read by anyone.

-- ------------------------------------------------------------------ the sweep
create or replace function app_private.sweep_club_events()
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_b        record;
  v_released integer := 0;
  v_day      integer := 0;
  v_two      integer := 0;
  v_n        integer;
begin
  -- 1. A held place nobody paid for is released; the next in line moves up.
  for v_b in
    select b.id, b.event_id, b.profile_id, b.promoted_at, e.title
      from public.club_event_bookings b join public.club_events e on e.id = b.event_id
     where b.status = 'going' and b.pay_status = 'due' and b.hold_until is not null and b.hold_until < now()
       and e.cancelled_at is null
  loop
    update public.club_event_bookings
       set status = 'not_going', pay_status = 'none', hold_until = null, waitlisted_at = null
     where id = v_b.id;
    v_released := v_released + 1;
    if v_b.promoted_at is not null then
      perform app_private.tell_about_club_event(v_b.event_id, 'event_changed', 'Your held place was released: ' || v_b.title,
        'It wasn''t paid for in time, so it went to the next person waiting. Tap to answer again.',
        array[v_b.profile_id], 'released:' || v_b.id::text);
    end if;
    perform app_private.promote_club_event_waitlist(v_b.event_id);
  end loop;

  -- 2. The day before: between a day and two hours out, for an answer older than an hour
  --    (somebody who said Going ten minutes ago does not need telling).
  for v_b in
    select e.id, e.title, e.venue from public.club_events e
     where e.cancelled_at is null and e.starts_at > now() + interval '2 hours' and e.starts_at <= now() + interval '24 hours'
  loop
    v_n := app_private.tell_about_club_event(v_b.id, 'event_reminder', 'Tomorrow: ' || v_b.title,
      app_private.club_event_when(v_b.id) || coalesce(' · ' || v_b.venue, '') || '.',
      array(select b.profile_id from public.club_event_bookings b
             where b.event_id = v_b.id and b.status = 'going' and b.answered_at < now() - interval '1 hour'),
      'day-before');
    v_day := v_day + v_n;
  end loop;

  -- 3. Two hours before.
  for v_b in
    select e.id, e.title, e.venue from public.club_events e
     where e.cancelled_at is null and e.starts_at > now() and e.starts_at <= now() + interval '2 hours'
  loop
    v_n := app_private.tell_about_club_event(v_b.id, 'event_reminder', 'In two hours: ' || v_b.title,
      app_private.club_event_when(v_b.id) || coalesce(' · ' || v_b.venue, '') || '. Your ticket is in the app.',
      array(select b.profile_id from public.club_event_bookings b where b.event_id = v_b.id and b.status = 'going'),
      'two-hours');
    v_two := v_two + v_n;
  end loop;
  return jsonb_build_object('released', v_released, 'day_before', v_day, 'two_hours', v_two);
end;
$fn$;
revoke all on function app_private.sweep_club_events() from public, anon, authenticated;

select cron.unschedule('sweep-club-events')
 where exists (select 1 from cron.job where jobname = 'sweep-club-events');
select cron.schedule(
  'sweep-club-events',
  '*/10 * * * *',
  $cron$select app_private.sweep_club_events()$cron$
);

-- ------------------------------------------------------------------ the public face
create or replace function app_private.public_club_event_json(p_event uuid)
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object(
    'id', e.id, 'title', e.title, 'description', e.description,
    'starts_at', e.starts_at, 'ends_at', e.ends_at, 'venue', e.venue, 'address', e.address,
    'photo_path', e.photo_path,
    'rsvp_closes_at', e.rsvp_closes_at,
    -- Room or no room: never how many are going.
    'full', e.capacity is not null and app_private.club_event_heads(e.id) >= e.capacity,
    'free', not exists (select 1 from public.club_event_tickets t where t.event_id = e.id and t.retired_at is null and t.price_cents > 0),
    'tickets', coalesce((select jsonb_agg(jsonb_build_object('name', t.name, 'who', t.who, 'price_cents', t.price_cents) order by t.sort)
                           from public.club_event_tickets t where t.event_id = e.id and t.retired_at is null), '[]'::jsonb),
    'org', jsonb_build_object('name', a.name, 'slug', a.slug, 'logo_url', a.logo_url, 'primary_colour', a.primary_colour,
                              'timezone', a.timezone))
    from public.club_events e join public.academies a on a.id = e.academy_id
   where e.id = p_event and e.audience_public and e.cancelled_at is null;
$fn$;
revoke all on function app_private.public_club_event_json(uuid) from public, anon, authenticated;

create or replace function public.public_club_event(p_event uuid)
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select app_private.public_club_event_json(p_event);
$fn$;
revoke all on function public.public_club_event(uuid) from public;
grant execute on function public.public_club_event(uuid) to anon, authenticated;

create or replace function public.public_club_events(p_slug text)
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select coalesce(jsonb_agg(app_private.public_club_event_json(e.id) order by e.starts_at), '[]'::jsonb)
    from public.club_events e join public.academies a on a.id = e.academy_id
   where a.slug = p_slug and e.audience_public and e.cancelled_at is null and e.starts_at > now() - interval '3 hours';
$fn$;
revoke all on function public.public_club_events(text) from public;
grant execute on function public.public_club_events(text) to anon, authenticated;

insert into app_private.anon_callable (proname, why) values
  ('public_club_event', 'a PUBLIC hosted event''s page from its shared link: name, time, place, words, ticket prices, room or no room — never who is going or how many'),
  ('public_club_events', 'a club''s upcoming PUBLIC hosted events, for the club website — the same fields, never a person or a head count')
on conflict (proname) do update set why = excluded.why;

-- ------------------------------------------------------------------ the desk
-- For the people who run the organisation (owner, admin, President,
-- Secretary). The week is the next seven days in the organisation's own
-- time; To do is what only a host can clear.
create or replace function public.desk_events(p_academy uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
begin
  if auth.uid() is null or not coalesce(app_private.may_run_club(p_academy, 'club'), false) then
    return null;
  end if;
  return jsonb_build_object(
    'week', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'title', e.title, 'starts_at', e.starts_at, 'venue', e.venue,
               'going', app_private.club_event_heads(e.id), 'capacity', e.capacity,
               'href', '/calendar/events/' || e.id::text) order by e.starts_at)
        from public.club_events e
       where e.academy_id = p_academy and e.cancelled_at is null
         and e.starts_at > now() - interval '3 hours' and e.starts_at < now() + interval '7 days'), '[]'::jsonb),
    'todo', coalesce((
      select jsonb_agg(t order by t ->> 'starts_at') from (
        -- money to give back after a cancellation or a host's refund
        select jsonb_build_object('kind', 'event_refunds', 'event_id', e.id, 'title', e.title, 'starts_at', e.starts_at,
                 'count', count(*), 'href', '/calendar/events/' || e.id::text || '?tab=host') as t
          from public.club_events e join public.club_event_bookings b on b.event_id = e.id and b.pay_status = 'refund_due'
         where e.academy_id = p_academy
         group by e.id
        union all
        -- an event inside a fortnight with people yet to answer
        select jsonb_build_object('kind', 'event_not_answered', 'event_id', e.id, 'title', e.title, 'starts_at', e.starts_at,
                 'count', n.waiting, 'href', '/calendar/events/' || e.id::text || '?tab=host')
          from public.club_events e
          cross join lateral (
            select count(*) as waiting from app_private.club_event_invitees(e.id) i
             where not exists (select 1 from public.club_event_bookings b where b.event_id = e.id and b.profile_id = i.profile_id)) n
         where e.academy_id = p_academy and e.cancelled_at is null
           and e.starts_at > now() and e.starts_at < now() + interval '14 days' and n.waiting > 0
      ) x), '[]'::jsonb));
end;
$fn$;
revoke all on function public.desk_events(uuid) from public, anon;
grant execute on function public.desk_events(uuid) to authenticated;
comment on function public.desk_events(uuid) is
  'Hosted events for the Club desk (0563): { week: [{id,title,starts_at,venue,going,capacity,href}], todo: [{kind: event_refunds | event_not_answered, event_id, title, starts_at, count, href}] }. Null for anyone who does not run the organisation. Beside desk_club (0338), which it does not touch.';

-- ------------------------------------------------------------------ the photo
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-photos', 'event-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- <academy>/<event>/<file>: the event the path names decides who reads it.
create or replace function app_private.may_see_event_photo(p_name text)
returns boolean
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_event uuid;
begin
  begin
    v_event := ((storage.foldername(p_name))[2])::uuid;
  exception when others then
    return false;
  end;
  if exists (select 1 from public.club_events e where e.id = v_event and e.audience_public and e.cancelled_at is null) then
    return true;
  end if;
  return auth.uid() is not null
     and (app_private.club_event_invited(v_event, auth.uid()) or app_private.hosts_club_event(v_event));
end;
$fn$;
revoke all on function app_private.may_see_event_photo(text) from public;
grant execute on function app_private.may_see_event_photo(text) to anon, authenticated;

create or replace function app_private.may_write_event_photo(p_name text)
returns boolean
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_academy uuid;
  v_event   uuid;
begin
  begin
    v_academy := ((storage.foldername(p_name))[1])::uuid;
    v_event := ((storage.foldername(p_name))[2])::uuid;
  exception when others then
    return false;
  end;
  return auth.uid() is not null
     and exists (select 1 from public.club_events e where e.id = v_event and e.academy_id = v_academy)
     and app_private.hosts_club_event(v_event);
end;
$fn$;
revoke all on function app_private.may_write_event_photo(text) from public, anon;
grant execute on function app_private.may_write_event_photo(text) to authenticated;

drop policy if exists event_photos_read on storage.objects;
create policy event_photos_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'event-photos' and app_private.may_see_event_photo(name));
drop policy if exists event_photos_insert on storage.objects;
create policy event_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'event-photos' and app_private.may_write_event_photo(name));
drop policy if exists event_photos_update on storage.objects;
create policy event_photos_update on storage.objects for update to authenticated
  using (bucket_id = 'event-photos' and app_private.may_write_event_photo(name))
  with check (bucket_id = 'event-photos' and app_private.may_write_event_photo(name));
drop policy if exists event_photos_delete on storage.objects;
create policy event_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'event-photos' and app_private.may_write_event_photo(name));

-- The sweep by hand, for the server and for suites (the service role only): the same function the cron runs.
create or replace function public.sweep_club_events()
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the server runs the sweep.' using errcode = '42501';
  end if;
  return app_private.sweep_club_events();
end;
$fn$;
revoke all on function public.sweep_club_events() from public, anon, authenticated;
grant execute on function public.sweep_club_events() to service_role;
