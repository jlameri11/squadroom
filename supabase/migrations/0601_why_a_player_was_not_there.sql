-- 0601 — attendance with reasons, staff-only tags and a player's history
-- (hiro item 18; Joey, 20 Dec 2026).
--
-- "Attendance with reasons and staff-only tags, per-player history."
--
-- (Numbered 0601, not the 0391 the build table gives it: a teenager's read
-- of their own history goes through 0570's `teen_player`, and a migration
-- must replay from empty in number order.)
--
-- The register is 0099's and is not touched: `take_register` still writes
-- present / absent / late / excused through the outbox at the ground. Behind
-- the club's switch `attendance_reasons` a mark can carry two more things,
-- kept beside it in `attendance_details`:
--   reason   why (sick, injured, away, school, family, transport, weather,
--            not said, something else). The child's own family reads it for
--            their own child — it is usually what they told the coach.
--   tags     the coach's own flags (left early, no kit, late pick-up, to
--            follow up, first session, or a short one of their own). STAFF
--            ONLY: no function a family or a player may call returns them.
-- and a player's history is one read: every marked session with its mark
-- and reason, the counts, and (to staff) the tags.
--
-- The table is closed to every browser; a parent's read is the function,
-- which leaves the tags out, not a policy that hides a column.

create table if not exists public.attendance_details (
  event_id    uuid not null,
  player_id   uuid not null,
  academy_id  uuid not null references public.academies(id) on delete cascade,
  reason      text check (reason is null or reason in ('sick', 'injured', 'away', 'school', 'family', 'transport', 'weather', 'not_said', 'other')),
  reason_note text check (reason_note is null or char_length(reason_note) <= 140),
  tags        text[] not null default '{}' check (coalesce(array_length(tags, 1), 0) <= 6),
  set_by      uuid references public.profiles(id) on delete set null,
  updated_at  timestamptz not null default now(),
  primary key (event_id, player_id),
  foreign key (event_id, academy_id) references public.events(id, academy_id) on delete cascade,
  foreign key (player_id, academy_id) references public.players(id, academy_id) on delete cascade
);
create index if not exists attendance_details_player_idx on public.attendance_details (player_id);
alter table public.attendance_details enable row level security;
revoke all on public.attendance_details from anon, authenticated;
drop policy if exists attendance_details_functions_only on public.attendance_details;
create policy attendance_details_functions_only on public.attendance_details
  as restrictive for all to anon, authenticated using (false) with check (false);

-- Who takes this event's register (0099's rule, and the squad's own coach).
create or replace function app_private.register_event_row(p_event uuid)
returns public.events
language plpgsql stable security definer set search_path = public as $fn$
declare
  e public.events;
begin
  select * into e from public.events where id = p_event;
  if e.id is null or auth.uid() is null
     or not (coalesce(app_private.is_academy_coach(e.academy_id), false) or (e.team_id is not null and coalesce(app_private.is_team_coach(e.team_id), false))) then
    raise exception 'only a coach keeps the register' using errcode = '42501';
  end if;
  if not coalesce(app_private.feature_on(e.academy_id, 'attendance_reasons'), false) then
    raise exception 'the club has not added attendance reasons' using errcode = '42501';
  end if;
  return e;
end;
$fn$;
revoke execute on function app_private.register_event_row(uuid) from public, anon, authenticated;

-- The register's second page: each marked player with the reason and tags,
-- and what the family said when they answered "Out" (so the coach does not retype it).
create or replace function public.attendance_details(p_event uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  e public.events;
begin
  e := app_private.register_event_row(p_event);
  return jsonb_build_object(
    'reasons', jsonb_build_array('sick', 'injured', 'away', 'school', 'family', 'transport', 'weather', 'not_said', 'other'),
    'tags', jsonb_build_array('left early', 'no kit', 'late pick-up', 'to follow up', 'first session'),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
               'player_id', pl.id, 'name', pl.full_name, 'status', a.status,
               'reason', d.reason, 'reason_note', d.reason_note, 'tags', coalesce(to_jsonb(d.tags), '[]'::jsonb),
               'family_said', (select nullif(btrim(coalesce(r.note, '')), '') from public.event_rsvps r
                                where r.event_id = p_event and r.player_id = pl.id and r.status::text = 'no' order by r.updated_at desc limit 1))
             order by pl.full_name)
        from public.event_attendance a
        join public.players pl on pl.id = a.player_id
        left join public.attendance_details d on d.event_id = a.event_id and d.player_id = a.player_id
       where a.event_id = p_event), '[]'::jsonb));
end;
$fn$;
revoke execute on function public.attendance_details(uuid) from public, anon;
grant execute on function public.attendance_details(uuid) to authenticated;

create or replace function public.set_attendance_detail(p_event uuid, p_player uuid, p_reason text default null, p_reason_note text default null, p_tags text[] default null)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  e      public.events;
  v_tags text[];
begin
  e := app_private.register_event_row(p_event);
  if not exists (select 1 from public.event_attendance a where a.event_id = p_event and a.player_id = p_player) then
    raise exception 'mark them on the register first' using errcode = '22023';
  end if;
  if p_reason is not null and p_reason not in ('sick', 'injured', 'away', 'school', 'family', 'transport', 'weather', 'not_said', 'other') then
    raise exception 'pick a reason from the list' using errcode = '22023';
  end if;
  -- Tags: short, lower case, no duplicates, six at most.
  select coalesce(array_agg(distinct t), '{}') into v_tags
    from (select left(lower(btrim(x)), 24) as t from unnest(coalesce(p_tags, '{}'::text[])) x) s where t <> '';
  if coalesce(array_length(v_tags, 1), 0) > 6 then
    raise exception 'six tags on one mark is the most' using errcode = '22023';
  end if;
  insert into public.attendance_details (event_id, player_id, academy_id, reason, reason_note, tags, set_by)
  values (p_event, p_player, e.academy_id, p_reason, nullif(left(btrim(coalesce(p_reason_note, '')), 140), ''), v_tags, auth.uid())
  on conflict (event_id, player_id) do update
    set reason = excluded.reason, reason_note = excluded.reason_note,
        tags = case when p_tags is null then public.attendance_details.tags else excluded.tags end,
        set_by = excluded.set_by, updated_at = now();
  return jsonb_build_object('ok', true);
end;
$fn$;
revoke execute on function public.set_attendance_detail(uuid, uuid, text, text, text[]) from public, anon;
grant execute on function public.set_attendance_detail(uuid, uuid, text, text, text[]) to authenticated;

-- One player's history. Staff: everything. The child's own family, an adult
-- player, a teenager's own login: the marks and reasons, never the tags.
create or replace function public.player_attendance(p_player uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  pl      public.players;
  v_staff boolean;
  v_own   boolean;
begin
  select * into pl from public.players where id = p_player;
  if pl.id is null or auth.uid() is null then
    raise exception 'that player''s attendance is not yours to see' using errcode = '42501';
  end if;
  v_staff := coalesce(app_private.is_academy_coach(pl.academy_id), false)
             or (pl.team_id is not null and coalesce(app_private.is_team_coach(pl.team_id), false));
  v_own := coalesce(app_private.is_guardian_of(p_player), false)
           or coalesce(app_private.teen_player(auth.uid(), pl.academy_id) = p_player, false);
  if not (v_staff or v_own) then
    raise exception 'that player''s attendance is not yours to see' using errcode = '42501';
  end if;
  if not coalesce(app_private.feature_on(pl.academy_id, 'attendance_reasons'), false) then
    return null;
  end if;
  return jsonb_build_object(
    'first', coalesce(nullif(btrim(pl.preferred_name), ''), split_part(pl.full_name, ' ', 1)),
    'staff', v_staff,
    'counts', (select jsonb_build_object(
                 'marked', count(*), 'present', count(*) filter (where a.status = 'present'), 'late', count(*) filter (where a.status = 'late'),
                 'absent', count(*) filter (where a.status = 'absent'), 'excused', count(*) filter (where a.status = 'excused'),
                 'pct', case when count(*) > 0 then round(100.0 * count(*) filter (where a.status in ('present', 'late')) / count(*)) end)
                 from public.event_attendance a join public.events e on e.id = a.event_id
                where a.player_id = p_player and e.cancelled_at is null),
    'reasons', coalesce((select jsonb_object_agg(x.reason, x.n) from (
                 select d.reason, count(*) as n from public.attendance_details d
                  where d.player_id = p_player and d.reason is not null group by d.reason) x), '{}'::jsonb),
    'sessions', coalesce((
      select jsonb_agg(x.j order by x.at desc) from (
        select e.starts_at as at, jsonb_build_object(
                 'event_id', e.id, 'title', e.title, 'type', e.type, 'starts_at', e.starts_at, 'status', a.status,
                 'reason', d.reason, 'reason_note', d.reason_note)
               || case when v_staff then jsonb_build_object('tags', coalesce(to_jsonb(d.tags), '[]'::jsonb)) else '{}'::jsonb end as j
          from public.event_attendance a
          join public.events e on e.id = a.event_id and e.cancelled_at is null
          left join public.attendance_details d on d.event_id = a.event_id and d.player_id = a.player_id
         where a.player_id = p_player
         order by e.starts_at desc limit 40) x), '[]'::jsonb));
end;
$fn$;
revoke execute on function public.player_attendance(uuid) from public, anon;
grant execute on function public.player_attendance(uuid) to authenticated;
