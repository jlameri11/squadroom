-- 0376: the rollover wizard (hiro item 13; switch `rollover_wizard`).
--
-- hiro: "Season rollover wizard: players moved into next season's teams
-- automatically, reviewed and confirmed on one screen."
--
-- What was there, and is what still does the work: `preview_season_plan`,
-- `roll_over_season(club, from, to, plan)` (0139, 0197: the new squads, their
-- registration programs, the numbers, the players moved, the old season
-- ended), `preview_player_moves` / `move_players`, `rollover_report`, and the
-- New season screen (`app/admin/season`). All unchanged.
--
-- What this adds, behind the switch:
--
--   · `rollover_wizard(club, from, to)` — the proposal for ONE screen: next
--     season's squads from this season's by age (a squad moves up an age
--     group and its name with it), every child placed with the reason in
--     words, and the exceptions told apart so the screen can list them
--     first: no team, too many for a squad, playing up or down by birth
--     year, money owing, PlayFootball not done, the oldest age group.
--   · `confirm_rollover(club, from, to, plan)` — ONE confirm: keeps what is
--     needed to put it back, calls `roll_over_season` (the one writer, as
--     before), places the children who were on no squad, and tells each
--     family ONCE (a notification that names no child).
--   · `undo_rollover(rollover)` — until the first event of the new season
--     has started, and only while nothing hangs on the new squads that an
--     undo would destroy (a registration, a fee, a message).
--   · `season_rollovers` — the record: the plan, the snapshot, who, when.
--     Closed to every browser.
--
-- Who: the club's owners and admins, as `roll_over_season` itself requires.

create table if not exists public.season_rollovers (
  id            uuid primary key default gen_random_uuid(),
  academy_id    uuid not null references public.academies(id) on delete cascade,
  from_season   text not null,
  to_season     text not null,
  plan          jsonb not null,
  -- What it was before: {players: {id: old team}, old_teams: [id], new_teams: [id], new_programs: [id], told: [profile]}.
  snapshot      jsonb not null,
  result        jsonb,
  confirmed_by  uuid references public.profiles(id) on delete set null,
  confirmed_at  timestamptz not null default now(),
  undone_by     uuid references public.profiles(id) on delete set null,
  undone_at     timestamptz
);
create index if not exists season_rollovers_academy_idx on public.season_rollovers (academy_id, confirmed_at desc);

alter table public.season_rollovers enable row level security;
revoke all on public.season_rollovers from public, anon, authenticated;
drop policy if exists season_rollovers_server_only on public.season_rollovers;
create policy season_rollovers_server_only on public.season_rollovers
  as restrictive for all to anon, authenticated using (false) with check (false);

/** Owners and admins of a club that has added the wizard. Raises otherwise. */
create or replace function app_private.rollover_gate(p_academy uuid)
returns void
language plpgsql stable security definer set search_path = public as $fn$
begin
  if auth.uid() is null or not coalesce(app_private.is_academy_staff(p_academy), false) then
    raise exception 'only an admin can roll a season over' using errcode = '42501';
  end if;
  if not app_private.feature_on(p_academy, 'rollover_wizard') then
    raise exception 'Add the Rollover wizard first (More → Add features).' using errcode = '42501';
  end if;
end;
$fn$;
revoke execute on function app_private.rollover_gate(uuid) from public, anon;

/**
 * Whether a rollover can still be undone, and if not, why — in a sentence a
 * committee member can act on. Null means it can.
 */
create or replace function app_private.rollover_blocked(p_rollover uuid)
returns text
language plpgsql stable security definer set search_path = public as $fn$
declare
  v     public.season_rollovers;
  v_new uuid[];
  v_n   integer;
  v_at  timestamptz;
begin
  select * into v from public.season_rollovers where id = p_rollover;
  if v.id is null then return 'That rollover is not here.'; end if;
  if v.undone_at is not null then return 'It has already been undone.'; end if;
  if exists (select 1 from public.season_rollovers o where o.academy_id = v.academy_id and o.confirmed_at > v.confirmed_at and o.undone_at is null) then
    return 'A later rollover has been made since: undo that one first.';
  end if;
  select coalesce(array_agg(x::uuid), '{}') into v_new from jsonb_array_elements_text(v.snapshot->'new_teams') x;
  select min(e.starts_at) into v_at from public.events e where e.team_id = any (v_new) and e.starts_at <= now() and e.cancelled_at is null;
  if v_at is not null then
    return 'The new season has started: its first event was on ' || to_char(v_at at time zone 'Australia/Sydney', 'FMDD Mon') || '. Move players one at a time from here on.';
  end if;
  select count(*) into v_n from public.program_registrations pr
   where pr.program_id in (select x::uuid from jsonb_array_elements_text(v.snapshot->'new_programs') x);
  if v_n > 0 then
    return v_n || case when v_n = 1 then ' family has' else ' families have' end || ' already registered for ' || v.to_season || '. Undoing would lose that: move players one at a time instead.';
  end if;
  select count(*) into v_n from public.payment_requests r where r.team_id = any (v_new);
  if v_n > 0 then
    return 'A fee has been raised on one of the new squads. Remove it first, or move players one at a time.';
  end if;
  select count(*) into v_n from public.competition_entries ce where ce.team_id = any (v_new);
  if v_n > 0 then
    return 'One of the new squads has been entered in a competition. Withdraw it first, or move players one at a time.';
  end if;
  select count(*) into v_n from public.messages m join public.channels c on c.id = m.channel_id where c.team_id = any (v_new);
  if v_n > 0 then
    return 'People have already written in the new squads'' chats. Undoing would delete those messages: move players one at a time instead.';
  end if;
  return null;
end;
$fn$;
revoke execute on function app_private.rollover_blocked(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The proposal.
-- ---------------------------------------------------------------------------
create or replace function public.rollover_wizard(p_academy uuid, p_from text default null, p_to text default null)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_from   text := nullif(btrim(coalesce(p_from, '')), '');
  v_to     text := nullif(btrim(coalesce(p_to, '')), '');
  v_year   integer;
  v_oldest integer;
  v_pf     boolean;
  v_last   public.season_rollovers;
  v_block  text;
  v_first  timestamptz;
begin
  if auth.uid() is null or not app_private.feature_on(p_academy, 'rollover_wizard')
     or not coalesce(app_private.is_academy_staff(p_academy), false) then
    return null;
  end if;
  -- The season to roll from: the one most of the active squads are in.
  if v_from is null then
    select t.season into v_from from public.teams t
     where t.academy_id = p_academy and t.status = 'active' and t.season is not null
     group by t.season order by count(*) desc, t.season desc limit 1;
  end if;
  if v_to is null and v_from ~ '^\d{4}$' then
    v_to := (v_from::integer + 1)::text;
  end if;
  v_year := case when v_to ~ '^\d{4}$' then v_to::integer end;
  select max(app_private.age_number(t.age_group)) into v_oldest
    from public.teams t where t.academy_id = p_academy and t.season = v_from and t.status = 'active';
  select coalesce(a.requires_playfootball, false) into v_pf from public.academies a where a.id = p_academy;

  select * into v_last from public.season_rollovers r
   where r.academy_id = p_academy and r.undone_at is null order by r.confirmed_at desc limit 1;
  if v_last.id is not null then
    v_block := app_private.rollover_blocked(v_last.id);
    select min(e.starts_at) into v_first from public.events e
     where e.team_id in (select x::uuid from jsonb_array_elements_text(v_last.snapshot->'new_teams') x) and e.cancelled_at is null;
  end if;

  return jsonb_build_object(
    'from', v_from, 'to', v_to, 'year', v_year,
    'seasons', coalesce((select jsonb_agg(s.season order by s.season desc)
                           from (select distinct t.season from public.teams t
                                  where t.academy_id = p_academy and t.status = 'active' and t.season is not null) s), '[]'::jsonb),
    'squads', coalesce((
      select jsonb_agg(jsonb_build_object(
               'key', 't:' || t.id, 'from', jsonb_build_array(t.id), 'from_name', t.name, 'from_age_group', t.age_group,
               'name', app_private.bump_squad_name(t.name, t.age_group, app_private.next_age_group(t.age_group)),
               'age_group', app_private.next_age_group(t.age_group),
               'capacity', t.capacity,
               'oldest', app_private.age_number(t.age_group) is not null and app_private.age_number(t.age_group) = v_oldest,
               'already_rolled', exists (select 1 from public.teams n where n.rolled_from = t.id and n.season = v_to))
               order by app_private.age_number(t.age_group) nulls last, t.name)
        from public.teams t
       where t.academy_id = p_academy and t.season = v_from and t.status = 'active'), '[]'::jsonb),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', x.id, 'name', x.full_name, 'birth_year', x.birth_year,
               'from_key', x.from_key, 'to_key', x.from_key,
               'natural_age_group', case when x.natural is not null then 'U' || x.natural end,
               'flags', to_jsonb(array_remove(array[
                 case when x.natural is not null and x.new_age is not null and x.natural < x.new_age then 'playing_up' end,
                 case when x.natural is not null and x.new_age is not null and x.natural > x.new_age then 'playing_down' end,
                 case when x.owing > 0 then 'unpaid' end,
                 case when v_pf and x.official is distinct from 'registered' then 'no_playfootball' end,
                 case when x.oldest then 'ageing_out' end], null)),
               'owing_cents', x.owing,
               'reason',
                 case when x.natural is not null and x.new_age is not null and x.natural < x.new_age
                        then 'Born ' || x.birth_year || ', so U' || x.natural || ' by age in ' || v_to || ' — placed with their squad in ' || x.new_group || ' (playing up).'
                      when x.natural is not null and x.new_age is not null and x.natural > x.new_age
                        then 'Born ' || x.birth_year || ', so U' || x.natural || ' by age in ' || v_to || ' — placed with their squad in ' || x.new_group || ' (playing down).'
                      when x.natural is not null and x.new_age is not null
                        then 'Born ' || x.birth_year || ': ' || x.new_group || ' in ' || v_to || ', with their squad.'
                      else 'Stays with ' || x.team_name || ', which becomes ' || x.new_name || '.' end)
               order by x.full_name)
        from (
          select pl.id, pl.full_name, extract(year from pl.dob)::integer as birth_year, 't:' || t.id as from_key, t.name as team_name,
                 app_private.bump_squad_name(t.name, t.age_group, app_private.next_age_group(t.age_group)) as new_name,
                 app_private.next_age_group(t.age_group) as new_group,
                 app_private.age_number(app_private.next_age_group(t.age_group)) as new_age,
                 case when v_year is not null and pl.dob is not null then v_year - extract(year from pl.dob)::integer end as natural,
                 pl.official_status::text as official,
                 app_private.age_number(t.age_group) is not null and app_private.age_number(t.age_group) = v_oldest as oldest,
                 coalesce((
                   select sum(greatest(0, coalesce(app_private.fee_base_cents(r.id, pl.id, null), r.amount_cents) - app_private.voucher_cents(r.id, pl.id)
                                          - coalesce((select sum(pay.amount_cents) from public.payments pay
                                                       where pay.request_id = r.id and pay.player_id = pl.id and pay.status in ('paid', 'processing')), 0)))
                     from public.payment_requests r
                    where r.academy_id = p_academy and r.archived_at is null and r.per_player
                      and (r.team_id is null or r.team_id = pl.team_id)
                      and (r.program_id is null or app_private.is_in_program(r.program_id, pl.id))), 0)::integer as owing
            from public.players pl
            join public.teams t on t.id = pl.team_id
           where t.academy_id = p_academy and t.season = v_from and t.status = 'active') x), '[]'::jsonb),
    -- Children at the club on no squad at all: placed nowhere until the committee says.
    'unplaced', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', pl.id, 'name', pl.full_name, 'birth_year', extract(year from pl.dob)::integer,
               'natural_age_group', case when v_year is not null and pl.dob is not null then 'U' || (v_year - extract(year from pl.dob)::integer) end,
               'reason', 'On no squad this season.' ||
                         case when v_year is not null and pl.dob is not null then ' U' || (v_year - extract(year from pl.dob)::integer) || ' by age in ' || v_to || '.' else '' end)
               order by pl.full_name)
        from public.players pl
       where pl.academy_id = p_academy and pl.team_id is null
         and exists (select 1 from public.player_guardians pg where pg.player_id = pl.id)), '[]'::jsonb),
    'last', case when v_last.id is not null then jsonb_build_object(
      'id', v_last.id, 'from', v_last.from_season, 'to', v_last.to_season, 'confirmed_at', v_last.confirmed_at,
      'by', (select pr.full_name from public.profiles pr where pr.id = v_last.confirmed_by),
      'result', v_last.result, 'can_undo', v_block is null, 'blocked', v_block, 'first_event_at', v_first) end
  );
end;
$fn$;
revoke execute on function public.rollover_wizard(uuid, text, text) from public, anon;
grant execute on function public.rollover_wizard(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- One confirm.
-- ---------------------------------------------------------------------------
/**
 * `p_plan` is `roll_over_season`'s own plan — {squads, players, intake} —
 * plus `extra`: {player: squad key} for children who were on no squad.
 * `p_tell` false keeps the families' notification back (the committee tells
 * them itself).
 */
create or replace function public.confirm_rollover(p_academy uuid, p_from text, p_to text, p_plan jsonb, p_tell boolean default true)
returns jsonb
language plpgsql security definer set search_path = public as $fn$
declare
  v_id      uuid;
  v_before  jsonb;
  v_old     jsonb;
  v_result  jsonb;
  v_new     uuid[];
  v_progs   jsonb;
  v_told    uuid[] := '{}';
  v_pid     uuid;
  v_key     text;
  v_team    uuid;
  v_extra   integer := 0;
begin
  perform app_private.rollover_gate(p_academy);
  if p_plan is null or jsonb_typeof(p_plan) <> 'object' then
    raise exception 'the plan could not be read' using errcode = '22023';
  end if;
  -- One at a time a club: two taps cannot roll a season twice.
  perform pg_advisory_xact_lock(hashtext('confirm_rollover:' || p_academy::text));

  select coalesce(jsonb_object_agg(pl.id, pl.team_id), '{}'::jsonb) into v_before
    from public.players pl join public.teams t on t.id = pl.team_id
   where t.academy_id = p_academy and t.season = p_from and t.status = 'active';
  select coalesce(jsonb_agg(t.id), '[]'::jsonb) into v_old
    from public.teams t where t.academy_id = p_academy and t.season = p_from and t.status = 'active';

  -- The one writer, exactly as the New season screen calls it.
  v_result := public.roll_over_season(p_academy, p_from, p_to, p_plan - 'extra');

  select coalesce(array_agg((s->>'id')::uuid), '{}') into v_new from jsonb_array_elements(v_result->'squads') s;
  select coalesce(jsonb_agg(p.id), '[]'::jsonb) into v_progs from public.programs p where p.team_id = any (v_new);

  -- Children who were on no squad, placed now.
  for v_pid, v_key in select key::uuid, value from jsonb_each_text(coalesce(p_plan->'extra', '{}'::jsonb)) loop
    select (s->>'id')::uuid into v_team from jsonb_array_elements(v_result->'squads') s where s->>'key' = v_key;
    if v_team is null then
      raise exception 'a player is sent to a squad that is not in the plan' using errcode = '22023';
    end if;
    update public.players set team_id = v_team, updated_at = now()
     where id = v_pid and academy_id = p_academy and team_id is null;
    if found then
      v_extra := v_extra + 1;
      v_before := v_before || jsonb_build_object(v_pid::text, null);
    end if;
  end loop;

  -- Families, once: every adult of a child who now has a squad. No child is named — it is a push.
  if coalesce(p_tell, true) then
    with adults as (
      select distinct pg.profile_id
        from public.players pl
        join public.player_guardians pg on pg.player_id = pl.id
       where pl.team_id = any (v_new)
      union
      select pl.profile_id from public.players pl where pl.team_id = any (v_new) and pl.profile_id is not null
    ), queued as (
      insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload)
      select p_academy, a.profile_id, 'team_published',
             'Teams for ' || p_to || ' are set',
             'Open Teams to see your family''s squad for the new season.',
             '/teams', jsonb_build_object('rollover', true, 'season', p_to)
        from adults a
      returning profile_id
    )
    select coalesce(array_agg(profile_id), '{}') into v_told from queued;
  end if;

  insert into public.season_rollovers (academy_id, from_season, to_season, plan, snapshot, result, confirmed_by)
  values (p_academy, p_from, p_to, p_plan,
          jsonb_build_object('players', v_before, 'old_teams', v_old, 'new_teams', to_jsonb(v_new), 'new_programs', v_progs, 'told', to_jsonb(v_told)),
          v_result || jsonb_build_object('placed_from_no_squad', v_extra, 'families_told', coalesce(array_length(v_told, 1), 0)),
          auth.uid())
  returning id into v_id;

  return v_result || jsonb_build_object('rollover_id', v_id, 'placed_from_no_squad', v_extra, 'families_told', coalesce(array_length(v_told, 1), 0));
end;
$fn$;
revoke execute on function public.confirm_rollover(uuid, text, text, jsonb, boolean) from public, anon;
grant execute on function public.confirm_rollover(uuid, text, text, jsonb, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Undo, while it is still safe to.
-- ---------------------------------------------------------------------------
create or replace function public.undo_rollover(p_rollover uuid)
returns jsonb
language plpgsql security definer set search_path = public as $fn$
declare
  v        public.season_rollovers;
  v_block  text;
  v_new    uuid[];
  v_old    uuid[];
  v_back   integer := 0;
  v_events integer := 0;
  v_told   integer := 0;
begin
  select * into v from public.season_rollovers where id = p_rollover;
  if v.id is null then
    raise exception 'not authorised' using errcode = '42501';
  end if;
  perform app_private.rollover_gate(v.academy_id);
  v_block := app_private.rollover_blocked(p_rollover);
  if v_block is not null then
    raise exception '%', v_block using errcode = '22023';
  end if;
  select coalesce(array_agg(x::uuid), '{}') into v_new from jsonb_array_elements_text(v.snapshot->'new_teams') x;
  select coalesce(array_agg(x::uuid), '{}') into v_old from jsonb_array_elements_text(v.snapshot->'old_teams') x;

  -- The old squads first, so a child has somewhere to go back to.
  update public.teams set status = 'active', ended_at = null where id = any (v_old) and academy_id = v.academy_id;

  -- Every child the rollover moved, back where they were — unless someone has moved them again since.
  update public.players pl
     set team_id = nullif(s.value, '')::uuid, updated_at = now()
    from jsonb_each_text(v.snapshot->'players') s
   where pl.id = s.key::uuid and pl.academy_id = v.academy_id
     and (pl.team_id = any (v_new) or pl.team_id is null)
     and pl.team_id is distinct from nullif(s.value, '')::uuid;
  get diagnostics v_back = row_count;

  -- The numbers the rollover carried over.
  delete from public.squad_numbers sn
   where sn.academy_id = v.academy_id and sn.season = v.to_season and sn.created_at >= v.confirmed_at - interval '1 minute'
     and sn.player_id in (select key::uuid from jsonb_each_text(v.snapshot->'players'));

  -- The new squads, their registration programs and anything scheduled on them that has not happened.
  select count(*) into v_events from public.events e where e.team_id = any (v_new);
  delete from public.programs p where p.id in (select x::uuid from jsonb_array_elements_text(v.snapshot->'new_programs') x) and p.academy_id = v.academy_id;
  -- A squad is only ever deleted empty (the 0276 guard): what the rollover itself put on the new squads comes off first.
  delete from public.events e where e.team_id = any (v_new) and e.academy_id = v.academy_id;
  delete from public.team_members tm where tm.team_id = any (v_new) and tm.academy_id = v.academy_id;
  delete from public.teams t where t.id = any (v_new) and t.academy_id = v.academy_id;

  -- The families who were told are told once more, in as few words.
  with queued as (
    insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload)
    select v.academy_id, x::uuid, 'team_published',
           'Teams for ' || v.to_season || ' are being redone',
           'The club is changing next season''s squads. You will hear again when they are set.',
           '/teams', jsonb_build_object('rollover', true, 'undone', true, 'season', v.to_season)
      from jsonb_array_elements_text(coalesce(v.snapshot->'told', '[]'::jsonb)) x
     where exists (select 1 from public.profiles pr where pr.id = x::uuid)
    returning 1
  )
  select count(*) into v_told from queued;

  update public.season_rollovers set undone_at = now(), undone_by = auth.uid() where id = p_rollover;
  return jsonb_build_object('players_back', v_back, 'squads_removed', coalesce(array_length(v_new, 1), 0), 'events_removed', v_events, 'families_told', v_told);
end;
$fn$;
revoke execute on function public.undo_rollover(uuid) from public, anon;
grant execute on function public.undo_rollover(uuid) to authenticated;
