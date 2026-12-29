-- 0465 — concussion stand-down (hiro item 29; Joey, 20 Dec 2026).
--
-- "Concussion stand-down: can't be selected until the return date."
--
-- A concussion record (0168) keeps a child off every team sheet until the
-- club accepts a medical clearance. With the club's switch
-- `concussion_standdown` AND the team's Coach Pro it also STANDS THE PLAYER
-- DOWN to a return date:
--
--   · the length is the CLUB'S number of days (`academies.standdown_days`,
--     default 21 from the day of the head knock). It is the club's own
--     setting. The screens say so, mention that common community guidance
--     for under-19s also asks for at least 14 days symptom-free, and say
--     "check your association's policy". Nothing here is medical advice or
--     an official rule, and nothing here claims to be;
--   · graduated return steps the club ticks: rest → light activity →
--     training without contact → full training; the last, "cleared", is the
--     club accepting the medical clearance (0168's own path, unchanged);
--   · until the return date AND the club's clearance the player cannot be
--     selected — refused in the planner (0459's hook, replaced here), on the
--     team sheet (`event_lineup_players`), in the board's set-up
--     (`match_boards`) and as a substitute coming on (`event_ticker`). The
--     last three are triggers at the table, so every road is covered and no
--     other builder's function is re-created;
--   · "Stand-down until <date>" is read by the club's coaches and the
--     child's OWN family, nobody else;
--   · the family and the squad's coaches are told when it starts and the day
--     before the return date. No notification names a child.
--
-- With the switch off, or no Coach Pro, a concussion is exactly 0168's.

select app_private.add_notification_kinds(array['standdown_started', 'standdown_return']);

-- ---------------------------------------------------------------------------
-- 1. The club's number, and the stand-down itself.
-- ---------------------------------------------------------------------------
alter table public.academies
  add column if not exists standdown_days integer not null default 21 check (standdown_days between 7 and 120);
comment on column public.academies.standdown_days is
  'Concussion stand-down: days from the head knock to the return date. The club''s own setting (default 21); not medical advice.';

create table if not exists public.concussion_standdowns (
  concussion_id uuid primary key references public.player_concussions(id) on delete cascade,
  academy_id    uuid not null references public.academies(id) on delete cascade,
  player_id     uuid not null,
  days          integer not null check (days between 1 and 365),
  return_on     date not null,
  -- { "rest": { "at": timestamptz, "by": uuid }, "light": …, "no_contact": …, "full": … }
  steps         jsonb not null default '{}'::jsonb,
  reminded_on   date,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  foreign key (player_id, academy_id) references public.players(id, academy_id) on delete cascade
);
create index if not exists concussion_standdowns_player_idx on public.concussion_standdowns (player_id, return_on);
create index if not exists concussion_standdowns_return_idx on public.concussion_standdowns (return_on);
alter table public.concussion_standdowns enable row level security;
revoke all on public.concussion_standdowns from anon, authenticated;
grant select on public.concussion_standdowns to authenticated;
-- Read like the concussion it belongs to: the child's own family and the
-- club's coaches. Written by nobody from a browser.
drop policy if exists concussion_standdowns_select on public.concussion_standdowns;
create policy concussion_standdowns_select on public.concussion_standdowns for select to authenticated
  using ((select app_private.is_guardian_of(concussion_standdowns.player_id))
         or (select app_private.is_academy_coach(concussion_standdowns.academy_id)));

-- ---------------------------------------------------------------------------
-- 2. Is the stand-down on for this player's squad?
-- ---------------------------------------------------------------------------
create or replace function app_private.standdown_on(p_player uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select coalesce((select app_private.pro_feature_on(pl.team_id, 'concussion_standdown')
                     from public.players pl where pl.id = p_player and pl.team_id is not null), false);
$fn$;
revoke execute on function app_private.standdown_on(uuid) from public, anon, authenticated;

-- The stand-down that keeps this player out on a day: a concussion the club
-- has not cleared, or (with the stand-down on) one whose return date has not
-- come. `until` is the return date, or null where there is no stand-down.
create or replace function app_private.standdown_of(p_player uuid, p_on date)
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object('id', c.id, 'occurred_on', c.occurred_on, 'status', c.status,
                            'until', case when app_private.standdown_on(p_player) then s.return_on end,
                            'days', case when app_private.standdown_on(p_player) then s.days end)
    from public.player_concussions c
    left join public.concussion_standdowns s on s.concussion_id = c.id
   where c.player_id = p_player
     and (c.status <> 'cleared'
          or (s.concussion_id is not null and coalesce(p_on, current_date) < s.return_on and app_private.standdown_on(p_player)))
   order by c.occurred_on desc
   limit 1;
$fn$;
revoke execute on function app_private.standdown_of(uuid, date) from public, anon, authenticated;

-- 0459's hook: the planner and `selection_refusal` read this and nothing
-- else changes — they already print "standing down until <date>".
create or replace function app_private.standdown_now(p_event uuid, p_player uuid)
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select app_private.standdown_of(p_player,
    (select (e.starts_at at time zone coalesce(a.timezone, 'Australia/Sydney'))::date
       from public.events e join public.academies a on a.id = e.academy_id where e.id = p_event));
$fn$;
revoke execute on function app_private.standdown_now(uuid, uuid) from public, anon, authenticated;

-- The sentence for a refusal at a table, or null. Only with the stand-down on:
-- without it the free team sheet and the board check nothing, as before.
create or replace function app_private.standdown_refusal(p_event uuid, p_player uuid)
returns text
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_head  jsonb;
  v_first text;
begin
  if not app_private.standdown_on(p_player) then return null; end if;
  v_head := app_private.standdown_now(p_event, p_player);
  if v_head is null then return null; end if;
  select coalesce(nullif(btrim(pl.preferred_name), ''), split_part(pl.full_name, ' ', 1)) into v_first from public.players pl where pl.id = p_player;
  return coalesce(v_first, 'That player') || case when v_head ->> 'until' is not null
    then ' is standing down until ' || to_char((v_head ->> 'until')::date, 'FMDD Mon') || ' after a head knock and cannot be selected'
         || case when v_head ->> 'status' <> 'cleared' then ' until the club accepts a medical clearance' else '' end
    else ' has a recorded concussion and cannot be selected until the club accepts a medical clearance' end;
end;
$fn$;
revoke execute on function app_private.standdown_refusal(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. A concussion recorded starts the stand-down, and the people who need to
--    know are told. No child is named.
-- ---------------------------------------------------------------------------
create or replace function app_private.start_standdown()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  v_days   integer;
  v_team   uuid;
  v_tname  text;
  v_return date;
begin
  if not app_private.standdown_on(new.player_id) then
    return new;
  end if;
  select a.standdown_days into v_days from public.academies a where a.id = new.academy_id;
  v_days := coalesce(v_days, 21);
  v_return := new.occurred_on + v_days;
  insert into public.concussion_standdowns (concussion_id, academy_id, player_id, days, return_on)
  values (new.id, new.academy_id, new.player_id, v_days, v_return)
  on conflict (concussion_id) do nothing;

  select pl.team_id, t.name into v_team, v_tname from public.players pl left join public.teams t on t.id = pl.team_id where pl.id = new.player_id;
  -- The family.
  insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, dedupe_key)
  select new.academy_id, who, 'standdown_started', 'A head knock was recorded: stand-down started',
         'Your child stands down from games until ' || to_char(v_return, 'FMDD Mon') || ' and until the club accepts a medical clearance. Open their card for the return steps.',
         '/card/' || new.player_id, jsonb_build_object('player_id', new.player_id, 'concussion_id', new.id),
         'standdown:' || new.id || ':' || who
    from app_private.lineup_recipients(new.player_id) who
   where who is distinct from auth.uid()
  on conflict (dedupe_key) do nothing;
  -- The squad's coaches and managers.
  if v_team is not null then
    insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, dedupe_key)
    select new.academy_id, tm.profile_id, 'standdown_started', 'A player is standing down',
           'A head knock was recorded for a player in ' || coalesce(v_tname, 'your squad') || '. They cannot be selected until ' || to_char(v_return, 'FMDD Mon') || ' and the club''s clearance.',
           '/admin/teams/' || v_team, jsonb_build_object('team_id', v_team, 'concussion_id', new.id),
           'standdown:' || new.id || ':' || tm.profile_id
      from public.team_members tm
     where tm.team_id = v_team and tm.role::text in ('coach', 'manager') and tm.profile_id is distinct from auth.uid()
    on conflict (dedupe_key) do nothing;
  end if;
  return new;
end;
$fn$;
revoke execute on function app_private.start_standdown() from public, anon, authenticated;

drop trigger if exists player_concussions_start_standdown on public.player_concussions;
create trigger player_concussions_start_standdown
  after insert on public.player_concussions
  for each row execute function app_private.start_standdown();

-- ---------------------------------------------------------------------------
-- 4. Refused at the table: the team sheet, the board's set-up, a substitute.
-- ---------------------------------------------------------------------------
create or replace function app_private.lineup_refuses_standdown()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  v_event uuid;
  v_why   text;
begin
  if new.role::text not in ('starting', 'bench') then return new; end if;
  select l.event_id into v_event from public.event_lineups l where l.id = new.lineup_id;
  v_why := app_private.standdown_refusal(v_event, new.player_id);
  if v_why is not null then
    raise exception '%', v_why using errcode = '22023';
  end if;
  return new;
end;
$fn$;
revoke execute on function app_private.lineup_refuses_standdown() from public, anon, authenticated;
drop trigger if exists event_lineup_players_refuse_standdown on public.event_lineup_players;
create trigger event_lineup_players_refuse_standdown
  before insert or update of role, player_id on public.event_lineup_players
  for each row execute function app_private.lineup_refuses_standdown();

create or replace function app_private.board_refuses_standdown()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  v_p   uuid;
  v_why text;
begin
  if tg_op = 'UPDATE' and new.lineup is not distinct from old.lineup then return new; end if;
  for v_p in
    select (o ->> 'p')::uuid from jsonb_array_elements(coalesce(new.lineup -> 'on', '[]'::jsonb)) o
    union
    select (b #>> '{}')::uuid from jsonb_array_elements(coalesce(new.lineup -> 'bench', '[]'::jsonb)) b
  loop
    v_why := app_private.standdown_refusal(new.event_id, v_p);
    if v_why is not null then
      raise exception '%', v_why using errcode = '22023';
    end if;
  end loop;
  return new;
end;
$fn$;
revoke execute on function app_private.board_refuses_standdown() from public, anon, authenticated;
drop trigger if exists match_boards_refuse_standdown on public.match_boards;
create trigger match_boards_refuse_standdown
  before insert or update of lineup on public.match_boards
  for each row execute function app_private.board_refuses_standdown();

create or replace function app_private.sub_refuses_standdown()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  v_why text;
begin
  if new.kind <> 'sub' or jsonb_typeof(new.detail -> 'on') <> 'string' then return new; end if;
  v_why := app_private.standdown_refusal(new.event_id, (new.detail ->> 'on')::uuid);
  if v_why is not null then
    raise exception '%', v_why using errcode = '22023';
  end if;
  return new;
end;
$fn$;
revoke execute on function app_private.sub_refuses_standdown() from public, anon, authenticated;
drop trigger if exists event_ticker_refuse_standdown on public.event_ticker;
create trigger event_ticker_refuse_standdown
  before insert on public.event_ticker
  for each row execute function app_private.sub_refuses_standdown();

-- ---------------------------------------------------------------------------
-- 5. What the card and the squad's list read.
-- ---------------------------------------------------------------------------
create or replace function app_private.standdown_json(c public.player_concussions, s public.concussion_standdowns)
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object(
    'concussion_id', c.id, 'player_id', c.player_id, 'occurred_on', c.occurred_on, 'status', c.status,
    'days', s.days, 'return_on', s.return_on,
    'cleared', c.status = 'cleared', 'cleared_at', c.cleared_at,
    'over', c.status = 'cleared' and current_date >= s.return_on,
    'steps', jsonb_build_array(
      jsonb_build_object('key', 'rest', 'label', 'Rest', 'done_at', s.steps -> 'rest' ->> 'at'),
      jsonb_build_object('key', 'light', 'label', 'Light activity', 'done_at', s.steps -> 'light' ->> 'at'),
      jsonb_build_object('key', 'no_contact', 'label', 'Training without contact', 'done_at', s.steps -> 'no_contact' ->> 'at'),
      jsonb_build_object('key', 'full', 'label', 'Full training', 'done_at', s.steps -> 'full' ->> 'at'),
      jsonb_build_object('key', 'cleared', 'label', 'Cleared by the club', 'done_at', c.cleared_at)));
$fn$;
revoke execute on function app_private.standdown_json(public.player_concussions, public.concussion_standdowns) from public, anon, authenticated;

-- A child's stand-down, for the club's coaches and the child's own family.
-- Null when there is none, when it is over, or when the switch is off.
create or replace function public.player_standdown(p_player uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_acad uuid;
  c      public.player_concussions;
  s      public.concussion_standdowns;
  v_staff boolean;
begin
  select academy_id into v_acad from public.players where id = p_player;
  v_staff := coalesce(app_private.is_academy_coach(v_acad), false);
  if v_acad is null or auth.uid() is null or not (coalesce(app_private.is_guardian_of(p_player), false) or v_staff) then
    raise exception 'that is not yours to see' using errcode = '42501';
  end if;
  if not app_private.standdown_on(p_player) then
    return null;
  end if;
  select sd.* into s
    from public.concussion_standdowns sd join public.player_concussions pc on pc.id = sd.concussion_id
   where sd.player_id = p_player and (pc.status <> 'cleared' or current_date < sd.return_on)
   order by pc.occurred_on desc limit 1;
  if s.concussion_id is null then return null; end if;
  select * into c from public.player_concussions where id = s.concussion_id;
  return app_private.standdown_json(c, s) || jsonb_build_object(
    'can_tick', v_staff,
    'club_days', (select a.standdown_days from public.academies a where a.id = v_acad));
end;
$fn$;
revoke execute on function public.player_standdown(uuid) from public, anon;
grant execute on function public.player_standdown(uuid) to authenticated;

-- The squad's players standing down, for its coach or manager.
create or replace function public.team_standdowns(p_team uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_acad uuid;
begin
  select t.academy_id into v_acad from public.teams t where t.id = p_team;
  if v_acad is null or auth.uid() is null
     or not (coalesce(app_private.is_team_coach(p_team), false) or coalesce(app_private.is_academy_staff(v_acad), false)) then
    raise exception 'only the squad''s coach or manager sees who is standing down' using errcode = '42501';
  end if;
  if not coalesce(app_private.pro_feature_on(p_team, 'concussion_standdown'), false) then
    raise exception 'Coach Pro is not on for this team' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'club_days', (select a.standdown_days from public.academies a where a.id = v_acad),
    'can_set_days', coalesce(app_private.is_academy_staff(v_acad), false),
    'players', coalesce((
      select jsonb_agg(app_private.standdown_json(c, s) || jsonb_build_object('name', pl.full_name) order by s.return_on, pl.full_name)
        from public.concussion_standdowns s
        join public.player_concussions c on c.id = s.concussion_id
        join public.players pl on pl.id = s.player_id
       where pl.team_id = p_team and (c.status <> 'cleared' or current_date < s.return_on)), '[]'::jsonb));
end;
$fn$;
revoke execute on function public.team_standdowns(uuid) from public, anon;
grant execute on function public.team_standdowns(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. The club ticks the return steps, in order; moves a return date; sets
--    its number of days.
-- ---------------------------------------------------------------------------
create or replace function public.tick_standdown_step(p_concussion uuid, p_step text, p_done boolean default true)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  s       public.concussion_standdowns;
  c       public.player_concussions;
  v_order constant text[] := array['rest', 'light', 'no_contact', 'full'];
  v_i     integer;
begin
  select * into s from public.concussion_standdowns where concussion_id = p_concussion;
  if s.concussion_id is null or auth.uid() is null or not coalesce(app_private.is_academy_coach(s.academy_id), false) then
    raise exception 'only the club ticks a return step' using errcode = '42501';
  end if;
  if not app_private.standdown_on(s.player_id) then
    raise exception 'Coach Pro is not on for this team' using errcode = '42501';
  end if;
  v_i := array_position(v_order, p_step);
  if v_i is null then
    raise exception 'that is not a return step (the last one is the club accepting the clearance)' using errcode = '22023';
  end if;
  if coalesce(p_done, true) then
    if v_i > 1 and not (s.steps ? v_order[v_i - 1]) then
      raise exception 'the steps go in order: tick the one before first' using errcode = '22023';
    end if;
    update public.concussion_standdowns
       set steps = steps || jsonb_build_object(p_step, jsonb_build_object('at', now(), 'by', auth.uid())), updated_at = now()
     where concussion_id = p_concussion returning * into s;
  else
    -- Unticking takes the later ones with it.
    update public.concussion_standdowns
       set steps = steps - v_order[v_i:array_length(v_order, 1)], updated_at = now()
     where concussion_id = p_concussion returning * into s;
  end if;
  select * into c from public.player_concussions where id = p_concussion;
  return app_private.standdown_json(c, s);
end;
$fn$;
revoke execute on function public.tick_standdown_step(uuid, text, boolean) from public, anon;
grant execute on function public.tick_standdown_step(uuid, text, boolean) to authenticated;

create or replace function public.set_standdown_return(p_concussion uuid, p_return_on date)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  s public.concussion_standdowns;
  c public.player_concussions;
begin
  select * into s from public.concussion_standdowns where concussion_id = p_concussion;
  if s.concussion_id is null or auth.uid() is null or not coalesce(app_private.is_academy_coach(s.academy_id), false) then
    raise exception 'only the club moves a return date' using errcode = '42501';
  end if;
  if not app_private.standdown_on(s.player_id) then
    raise exception 'Coach Pro is not on for this team' using errcode = '42501';
  end if;
  select * into c from public.player_concussions where id = p_concussion;
  if p_return_on is null or p_return_on <= c.occurred_on or p_return_on > c.occurred_on + 365 then
    raise exception 'the return date is after the day of the head knock, within a year' using errcode = '22023';
  end if;
  update public.concussion_standdowns
     set return_on = p_return_on, days = p_return_on - c.occurred_on, reminded_on = null, updated_at = now()
   where concussion_id = p_concussion returning * into s;
  perform app_private.log_activity(s.academy_id, 'standdown.return_moved', 'player', s.player_id, 'A stand-down', jsonb_build_object('return_on', p_return_on));
  return app_private.standdown_json(c, s);
end;
$fn$;
revoke execute on function public.set_standdown_return(uuid, date) from public, anon;
grant execute on function public.set_standdown_return(uuid, date) to authenticated;

create or replace function public.set_standdown_days(p_academy uuid, p_days integer)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
begin
  if auth.uid() is null or not coalesce(app_private.is_academy_staff(p_academy), false) then
    raise exception 'only the club''s owners and admins set the stand-down length' using errcode = '42501';
  end if;
  if not coalesce(app_private.feature_on(p_academy, 'concussion_standdown'), false) then
    raise exception 'the club has not added the concussion stand-down' using errcode = '42501';
  end if;
  if p_days is null or p_days < 7 or p_days > 120 then
    raise exception 'a stand-down is 7 to 120 days' using errcode = '22023';
  end if;
  update public.academies set standdown_days = p_days where id = p_academy;
  perform app_private.log_activity(p_academy, 'standdown.days_set', 'club', p_academy, 'Concussion stand-down', jsonb_build_object('days', p_days));
  return jsonb_build_object('ok', true, 'days', p_days);
end;
$fn$;
revoke execute on function public.set_standdown_days(uuid, integer) from public, anon;
grant execute on function public.set_standdown_days(uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. The day before the return date: the family and the squad's coaches.
-- ---------------------------------------------------------------------------
create or replace function public.queue_standdown_reminders()
returns integer
language plpgsql volatile security definer set search_path = public as $fn$
declare
  r   record;
  v_n integer := 0;
  v_k integer;
begin
  for r in
    select s.concussion_id, s.academy_id, s.player_id, s.return_on, c.status, pl.team_id, t.name as team_name
      from public.concussion_standdowns s
      join public.player_concussions c on c.id = s.concussion_id
      join public.players pl on pl.id = s.player_id
      left join public.teams t on t.id = pl.team_id
      join public.academies a on a.id = s.academy_id
     where s.return_on = ((now() at time zone coalesce(a.timezone, 'Australia/Sydney'))::date + 1)
       and s.reminded_on is null
       and app_private.standdown_on(s.player_id)
  loop
    insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, dedupe_key)
    select r.academy_id, who, 'standdown_return', 'The stand-down return date is tomorrow',
           case when r.status = 'cleared' then 'Your child''s stand-down ends tomorrow and the club has accepted the clearance.'
                else 'Your child''s return date is tomorrow. They still need the club to accept a medical clearance before they can be selected.' end,
           '/card/' || r.player_id, jsonb_build_object('player_id', r.player_id, 'concussion_id', r.concussion_id),
           'standdown-return:' || r.concussion_id || ':' || who
      from app_private.lineup_recipients(r.player_id) who
    on conflict (dedupe_key) do nothing;
    get diagnostics v_k = row_count;
    v_n := v_n + v_k;
    if r.team_id is not null then
      insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, dedupe_key)
      select r.academy_id, tm.profile_id, 'standdown_return', 'A stand-down return date is tomorrow',
             'A player in ' || coalesce(r.team_name, 'your squad') || ' reaches their return date tomorrow.'
               || case when r.status = 'cleared' then '' else ' The medical clearance has not been accepted yet.' end,
             '/admin/teams/' || r.team_id, jsonb_build_object('team_id', r.team_id, 'concussion_id', r.concussion_id),
             'standdown-return:' || r.concussion_id || ':' || tm.profile_id
        from public.team_members tm
       where tm.team_id = r.team_id and tm.role::text in ('coach', 'manager')
      on conflict (dedupe_key) do nothing;
      get diagnostics v_k = row_count;
      v_n := v_n + v_k;
    end if;
    update public.concussion_standdowns set reminded_on = current_date where concussion_id = r.concussion_id;
  end loop;
  return v_n;
end;
$fn$;
revoke execute on function public.queue_standdown_reminders() from public, anon, authenticated;
grant execute on function public.queue_standdown_reminders() to service_role;

select cron.unschedule('queue-standdown-reminders')
 where exists (select 1 from cron.job where jobname = 'queue-standdown-reminders');
select cron.schedule(
  'queue-standdown-reminders',
  '10 21 * * *',  -- 21:10 UTC is about 8 in the morning in Sydney
  $cron$select public.queue_standdown_reminders()$cron$
);

-- ---------------------------------------------------------------------------
-- 8. The match board is told who is standing down, so its default bench and
--    "Fill the pitch" leave them out (the table would refuse the whole
--    set-up otherwise). 0453's function with one more key on each player.
-- ---------------------------------------------------------------------------
create or replace function public.match_board(p_event uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  e     public.events;
  b     public.match_boards;
  t     public.teams;
  v_def jsonb;
  v_sd  boolean;
begin
  e := app_private.board_event_row(p_event);
  select * into b from public.match_boards where event_id = p_event;
  select * into t from public.teams where id = e.team_id;
  v_def := app_private.board_defaults(p_event);
  v_sd := coalesce(app_private.pro_feature_on(e.team_id, 'concussion_standdown'), false);
  return jsonb_build_object(
    'event', jsonb_build_object(
      'id', e.id, 'title', e.title, 'opponent', e.opponent, 'starts_at', e.starts_at, 'team_id', e.team_id,
      'team', t.name, 'academy_id', e.academy_id, 'in_competition', e.fixture_id is not null,
      'cancelled', e.cancelled_at is not null,
      'our_score', e.our_score, 'their_score', e.their_score),
    -- 0251: MiniRoos keep no score.
    'scores_shown', e.fixture_id is not null or app_private.scores_shown(e.team_id),
    -- A blue card is offered where the club keeps them.
    'blue_cards', coalesce(app_private.feature_on(e.academy_id, 'blue_cards'), false),
    'window_open', now() >= e.starts_at - interval '30 minutes' and e.cancelled_at is null,
    'saved', b.event_id is not null,
    'setup', case when b.event_id is null then v_def else jsonb_build_object(
      'format', b.format, 'formation', b.formation, 'periods', b.periods,
      'period_minutes', b.period_minutes, 'extra_minutes', b.extra_minutes, 'lineup', b.lineup) end,
    'result_saved_at', b.result_saved_at,
    -- The team sheet (0125), when there is one: who starts, in the coach's order.
    'sheet', coalesce((
      select jsonb_agg(jsonb_build_object('player_id', lp.player_id, 'role', lp.role, 'position', lp.position) order by lp.role, lp.sort_order)
        from public.event_lineups l join public.event_lineup_players lp on lp.lineup_id = l.id
       where l.event_id = p_event), '[]'::jsonb),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', pl.id, 'name', pl.full_name, 'first', coalesce(nullif(btrim(pl.preferred_name), ''), split_part(pl.full_name, ' ', 1)),
               'number', (select sn.number from public.squad_numbers sn where sn.player_id = pl.id and sn.season = t.season limit 1),
               'rsvp', (select r.status::text from public.event_rsvps r where r.event_id = p_event and r.player_id = pl.id limit 1),
               -- 0465: "Stand-down until 12 Jan" — cannot go on the pitch or the bench.
               'standdown', case when v_sd then (
                  select case when h ->> 'until' is not null then 'Stand-down until ' || to_char((h ->> 'until')::date, 'FMDD Mon') else 'Concussion, not cleared' end
                    from app_private.standdown_now(p_event, pl.id) h) end)
             order by pl.full_name)
        from public.players pl where pl.team_id = e.team_id), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', coalesce(k.client_id, k.id), 'kind', k.kind, 'at', k.created_at, 'period', k.period, 'minute', k.minute,
               'stoppage', k.stoppage, 'player', k.player_id, 'assist', k.assist_id, 'note', k.note, 'detail', k.detail,
               'source', k.source, 'undone', k.undone_at is not null)
             order by k.created_at, (coalesce(k.client_id, k.id)::text collate "C"))
        from public.event_ticker k where k.event_id = p_event), '[]'::jsonb),
    'server_now', now());
end;
$fn$;
revoke execute on function public.match_board(uuid) from public, anon;
grant execute on function public.match_board(uuid) to authenticated;
