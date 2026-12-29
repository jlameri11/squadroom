-- Hiro item 7: the member profile. Switch `player_profile`, off by default.
--
-- "Jersey number, position, captain/vice-captain, attendance %, development
-- status, informational injured flag, history across seasons."
--
-- The card (0146) already has the number. This adds, in ONE row a player and
-- one read:
--
--   position            where they play (and a second position)
--   captaincy           captain or vice-captain of their squad — one of each a
--                       squad, kept so by the function; it goes when the
--                       player changes squad
--   development status  the coach's word for where a player is — read by the
--                       club's coaches only, never by a family (a label on a
--                       child is the coach's working note, not a report; the
--                       shared words are a report, 0196)
--   injured             INFORMATIONAL: a family or a coach says so, with a
--                       short note and "back about". It refuses nothing — it
--                       is not the concussion stand-down (0168) and nothing in
--                       selection reads it. It is health information about a
--                       child: read by the family and the club's coaches, in
--                       no notification and no list anybody else can see.
--   attendance          present or late over the register's own marks, this
--                       season and each past one; no figure where nobody
--                       marked a register
--   seasons             every season the player has a trace in — a squad
--                       number (0085, which rollover carries), or a register
--                       mark or a stat line at a squad's event — with the
--                       squad, the number and the games. Nothing is copied:
--                       it is read from what each season left behind.
--
-- The table is closed to every browser. Replays before 0361: only what
-- exists by 0343 is read; nothing existing is re-created.

create table if not exists public.player_profiles (
  player_id          uuid primary key,
  academy_id         uuid not null references public.academies(id) on delete cascade,
  position           text check (position in ('goalkeeper', 'defender', 'midfielder', 'forward')),
  second_position    text check (second_position in ('goalkeeper', 'defender', 'midfielder', 'forward')),
  captaincy          text check (captaincy in ('captain', 'vice_captain')),
  development_status text check (development_status in ('starting_out', 'developing', 'confident', 'leading')),
  injured            boolean not null default false,
  injured_since      date,
  injured_note       text check (injured_note is null or char_length(injured_note) <= 200),
  back_about         date,
  injury_by          uuid references public.profiles(id) on delete set null,
  injury_at          timestamptz,
  updated_by         uuid references public.profiles(id) on delete set null,
  updated_at         timestamptz not null default now(),
  constraint player_profiles_player_fkey foreign key (player_id, academy_id)
    references public.players(id, academy_id) on delete cascade
);
comment on table public.player_profiles is
  'Hiro item 7: position, captaincy, the coach''s development status and an informational injured flag. Closed to every browser.';

alter table public.player_profiles enable row level security;
drop policy if exists player_profiles_server_only on public.player_profiles;
create policy player_profiles_server_only on public.player_profiles as restrictive for all to authenticated, anon
  using (false) with check (false);
revoke all on public.player_profiles from public, anon, authenticated;

/** A captain is a squad's: the armband stays with the squad the player leaves. */
create or replace function public.player_profile_leaves_squad()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if new.team_id is distinct from old.team_id then
    update public.player_profiles set captaincy = null where player_id = new.id and captaincy is not null;
  end if;
  return new;
end;
$fn$;
revoke all on function public.player_profile_leaves_squad() from public, anon, authenticated;
drop trigger if exists players_profile_leaves_squad on public.players;
create trigger players_profile_leaves_squad
  after update of team_id on public.players
  for each row execute function public.player_profile_leaves_squad();

/** Who the caller is to this player, with the switch asked: 'coach', 'family' or null. */
create or replace function app_private.profile_standing(p_player uuid)
returns text
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_me uuid := auth.uid();
  v_pl public.players;
begin
  if v_me is null then
    return null;
  end if;
  select * into v_pl from public.players where id = p_player;
  if v_pl.id is null or not app_private.feature_on(v_pl.academy_id, 'player_profile') then
    return null;
  end if;
  if coalesce(app_private.is_academy_staff(v_pl.academy_id), false)
     or (v_pl.team_id is not null and coalesce(app_private.is_team_coach(v_pl.team_id), false)) then
    return 'coach';
  end if;
  if coalesce(app_private.is_guardian_of(p_player), false) or v_pl.profile_id = v_me then
    return 'family';
  end if;
  return null;
end;
$fn$;
revoke all on function app_private.profile_standing(uuid) from public, anon, authenticated;

/**
 * The profile. Null without the switch and to anybody who is not the
 * player's family or the club's staff or the squad's coach.
 * { can_edit, number, position, second_position, captaincy,
 *   development_status (coaches only; absent for a family),
 *   injured: { since, note, back_about } | null,
 *   attendance: { marked, there, rate } (this season; rate null with no marks),
 *   seasons: [{ season, team_id, team, age_group, number, games, marked, there, rate, current }] }
 */
create or replace function public.player_profile(p_player uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_who  text := app_private.profile_standing(p_player);
  v_pl   public.players;
  v_pp   public.player_profiles;
  v_now  text;
  v_seasons jsonb;
begin
  if v_who is null then
    return null;
  end if;
  select * into v_pl from public.players where id = p_player;
  select * into v_pp from public.player_profiles where player_id = p_player;
  select t.season into v_now from public.teams t where t.id = v_pl.team_id;

  with marks as (
    -- A register mark at a squad's event: which squad and season it was.
    select e.team_id, count(*) filter (where e.type = 'match') as games,
           count(*) as marked, count(*) filter (where ea.status in ('present', 'late')) as there
      from public.event_attendance ea
      join public.events e on e.id = ea.event_id and e.team_id is not null and e.cancelled_at is null
     where ea.player_id = p_player
     group by e.team_id
  ), squads as (
    select t.id as team_id, t.name, t.age_group, t.season,
           coalesce(m.games, 0) as games, coalesce(m.marked, 0) as marked, coalesce(m.there, 0) as there,
           (t.id = v_pl.team_id) as current
      from public.teams t
      left join marks m on m.team_id = t.id
     where t.academy_id = v_pl.academy_id and (t.id = v_pl.team_id or m.team_id is not null)
  ), seasons as (
    -- A season is every squad of it the player has a trace with, and any season with only a number.
    select s.season, s.team_id, s.name, s.age_group, s.games, s.marked, s.there, s.current from squads s
    union all
    select sn.season, null, null, null, 0, 0, 0, false
      from public.squad_numbers sn
     where sn.player_id = p_player and sn.academy_id = v_pl.academy_id
       and not exists (select 1 from squads s where s.season is not distinct from sn.season)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'season', x.season, 'team_id', x.team_id, 'team', x.name, 'age_group', x.age_group,
           'number', (select sn.number from public.squad_numbers sn
                       where sn.player_id = p_player and sn.academy_id = v_pl.academy_id and sn.season is not distinct from x.season),
           'games', x.games, 'marked', x.marked, 'there', x.there,
           'rate', case when x.marked > 0 then round(100.0 * x.there / x.marked) end,
           'current', x.current)
         order by x.current desc, x.season desc nulls last, x.name), '[]'::jsonb)
    into v_seasons
    from seasons x;

  return jsonb_build_object(
    'can_edit', v_who = 'coach',
    'number', (select sn.number from public.squad_numbers sn
                where sn.player_id = p_player and sn.academy_id = v_pl.academy_id and sn.season is not distinct from v_now),
    'position', v_pp.position,
    'second_position', v_pp.second_position,
    'captaincy', v_pp.captaincy,
    'injured', case when coalesce(v_pp.injured, false) then jsonb_build_object(
                 'since', v_pp.injured_since, 'note', v_pp.injured_note, 'back_about', v_pp.back_about) end,
    'attendance', (select jsonb_build_object(
                     'marked', coalesce(sum((s->>'marked')::int), 0), 'there', coalesce(sum((s->>'there')::int), 0),
                     'rate', case when coalesce(sum((s->>'marked')::int), 0) > 0
                                  then round(100.0 * sum((s->>'there')::int) / sum((s->>'marked')::int)) end)
                     from jsonb_array_elements(v_seasons) s where s->>'season' is not distinct from v_now),
    'seasons', v_seasons)
    -- The coach's word for where a player is: never in a family's answer.
    || case when v_who = 'coach' then jsonb_build_object('development_status', v_pp.development_status) else '{}'::jsonb end;
end;
$fn$;
revoke all on function public.player_profile(uuid) from public, anon;
grant execute on function public.player_profile(uuid) to authenticated;

/**
 * The coach's part: position, second_position, captaincy, development_status.
 * Only the keys given change; a key given as null or '' clears it. One captain
 * and one vice-captain a squad: naming one takes it from whoever had it.
 */
create or replace function public.set_player_profile(p_player uuid, p_data jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $fn$
declare
  v_me  uuid := auth.uid();
  v_pl  public.players;
  v_cap text;
begin
  if app_private.profile_standing(p_player) is distinct from 'coach' then
    raise exception 'Only the squad''s coach or the club''s staff can change this.' using errcode = '42501';
  end if;
  select * into v_pl from public.players where id = p_player;
  if p_data ? 'captaincy' then
    v_cap := nullif(p_data->>'captaincy', '');
    if v_cap is not null and v_cap not in ('captain', 'vice_captain') then
      raise exception 'Captain or vice-captain.' using errcode = '22023';
    end if;
    if v_cap is not null and v_pl.team_id is null then
      raise exception 'A captain is a squad''s: put the player on a squad first.' using errcode = '22023';
    end if;
    if v_cap is not null then
      update public.player_profiles pp set captaincy = null, updated_by = v_me, updated_at = now()
       where pp.captaincy = v_cap and pp.player_id <> p_player
         and pp.player_id in (select id from public.players where team_id = v_pl.team_id);
    end if;
  end if;

  insert into public.player_profiles (player_id, academy_id) values (p_player, v_pl.academy_id)
  on conflict (player_id) do nothing;
  update public.player_profiles pp
     set position           = case when p_data ? 'position' then nullif(p_data->>'position', '') else pp.position end,
         second_position    = case when p_data ? 'second_position' then nullif(p_data->>'second_position', '') else pp.second_position end,
         captaincy          = case when p_data ? 'captaincy' then v_cap else pp.captaincy end,
         development_status = case when p_data ? 'development_status' then nullif(p_data->>'development_status', '') else pp.development_status end,
         updated_by = v_me, updated_at = now()
   where pp.player_id = p_player;
  return public.player_profile(p_player);
exception when check_violation then
  raise exception 'That is not one of the choices.' using errcode = '22023';
end;
$fn$;
revoke all on function public.set_player_profile(uuid, jsonb) from public, anon;
grant execute on function public.set_player_profile(uuid, jsonb) to authenticated;

/**
 * Injured, or back: the family's word or the coach's. Informational — nothing
 * is refused because of it and nobody is notified.
 */
create or replace function public.set_player_injury(p_player uuid, p_injured boolean, p_note text default null, p_back_about date default null)
returns jsonb
language plpgsql security definer set search_path = public as $fn$
declare
  v_me uuid := auth.uid();
  v_pl public.players;
begin
  if app_private.profile_standing(p_player) is null then
    raise exception 'Only the player''s family or the squad''s coach can say so.' using errcode = '42501';
  end if;
  if char_length(coalesce(p_note, '')) > 200 then
    raise exception 'Keep the note to 200 characters.' using errcode = '22023';
  end if;
  select * into v_pl from public.players where id = p_player;
  insert into public.player_profiles (player_id, academy_id) values (p_player, v_pl.academy_id)
  on conflict (player_id) do nothing;
  update public.player_profiles pp
     set injured       = coalesce(p_injured, false),
         injured_since = case when coalesce(p_injured, false) then coalesce(pp.injured_since, current_date) end,
         injured_note  = case when coalesce(p_injured, false) then nullif(btrim(coalesce(p_note, '')), '') end,
         back_about    = case when coalesce(p_injured, false) then p_back_about end,
         injury_by = v_me, injury_at = now()
   where pp.player_id = p_player;
  return public.player_profile(p_player);
end;
$fn$;
revoke all on function public.set_player_injury(uuid, boolean, text, date) from public, anon;
grant execute on function public.set_player_injury(uuid, boolean, text, date) to authenticated;

/**
 * A squad at a glance for its coach: who plays where, who wears the armband,
 * who is injured. Null without the switch and to anybody but the squad's
 * coach or the club's staff.
 */
create or replace function public.squad_profiles(p_team uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_academy uuid;
begin
  select academy_id into v_academy from public.teams where id = p_team;
  if auth.uid() is null or v_academy is null or not app_private.feature_on(v_academy, 'player_profile')
     or not (coalesce(app_private.is_academy_staff(v_academy), false) or coalesce(app_private.is_team_coach(p_team), false)) then
    return null;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'player_id', pl.id, 'name', pl.full_name, 'position', pp.position, 'captaincy', pp.captaincy,
             'development_status', pp.development_status,
             'injured', coalesce(pp.injured, false), 'back_about', pp.back_about) order by pl.full_name)
      from public.players pl
      left join public.player_profiles pp on pp.player_id = pl.id
     where pl.team_id = p_team), '[]'::jsonb);
end;
$fn$;
revoke all on function public.squad_profiles(uuid) from public, anon;
grant execute on function public.squad_profiles(uuid) to authenticated;
