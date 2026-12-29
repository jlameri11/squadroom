-- 0605 — match kit per fixture (hiro item 23; Joey, 20 Dec 2026).
--
-- "Match kit per fixture (field and keeper), shown on fixture, reminders
--  and team sheet."
--
-- (Numbered 0605 with the rest of Part 2; the build table gives it 0406.)
--
-- A squad has its kits in words — home, away, a third, the keeper's
-- (`teams.kit_home` / `kit_away` are 0121's columns, never read until now).
-- A game says which the outfield wears and what the keeper wears. Behind
-- the club's switch `match_kit` that is on the fixture and the team sheet
-- (one reader, `event_kit`) and in the words of the reminder and of the
-- "you are in the side" note, added by a trigger on the queue so no
-- reminder function is re-made.

alter table public.teams
  add column if not exists kit_alt text,
  add column if not exists kit_keeper text;
alter table public.events
  add column if not exists kit_field text check (kit_field is null or kit_field in ('home', 'away', 'alt', 'other')),
  add column if not exists kit_field_words text check (kit_field_words is null or char_length(kit_field_words) <= 80),
  add column if not exists kit_keeper_words text check (kit_keeper_words is null or char_length(kit_keeper_words) <= 80),
  add column if not exists kit_note text check (kit_note is null or char_length(kit_note) <= 140);

-- The kit of a game in words, or null when none is set (or the switch is off).
create or replace function app_private.event_kit_words(p_event uuid)
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select case when e.kit_field is null and e.kit_keeper_words is null then null else jsonb_build_object(
           'which', e.kit_field,
           'field', case e.kit_field when 'home' then coalesce(nullif(btrim(t.kit_home), ''), 'Home kit')
                                     when 'away' then coalesce(nullif(btrim(t.kit_away), ''), 'Away kit')
                                     when 'alt' then coalesce(nullif(btrim(t.kit_alt), ''), 'Third kit')
                                     when 'other' then e.kit_field_words end,
           'label', case e.kit_field when 'home' then 'Home' when 'away' then 'Away' when 'alt' then 'Third' when 'other' then 'Other' end,
           'keeper', coalesce(nullif(btrim(e.kit_keeper_words), ''), nullif(btrim(t.kit_keeper), '')),
           'note', e.kit_note) end
    from public.events e join public.teams t on t.id = e.team_id
   where e.id = p_event and app_private.feature_on(e.academy_id, 'match_kit');
$fn$;
revoke execute on function app_private.event_kit_words(uuid) from public, anon, authenticated;

create or replace function public.event_kit(p_event uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  e       public.events;
  t       public.teams;
  v_coach boolean;
begin
  select * into e from public.events where id = p_event;
  if e.id is null or e.team_id is null or auth.uid() is null or not coalesce(app_private.can_read_event(p_event), false) then
    raise exception 'that game is another squad''s' using errcode = '42501';
  end if;
  v_coach := coalesce(app_private.is_team_coach(e.team_id), false);
  if not coalesce(app_private.feature_on(e.academy_id, 'match_kit'), false) then
    if v_coach then raise exception 'the club has not added match kit' using errcode = '42501'; end if;
    return null;
  end if;
  select * into t from public.teams where id = e.team_id;
  return jsonb_build_object(
    'can_set', v_coach, 'kit', app_private.event_kit_words(p_event),
    'team', case when v_coach then jsonb_build_object('home', t.kit_home, 'away', t.kit_away, 'alt', t.kit_alt, 'keeper', t.kit_keeper) end);
end;
$fn$;
revoke execute on function public.event_kit(uuid) from public, anon;
grant execute on function public.event_kit(uuid) to authenticated;

create or replace function public.set_team_kits(p_team uuid, p_home text, p_away text, p_alt text default null, p_keeper text default null)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_acad uuid;
begin
  select academy_id into v_acad from public.teams where id = p_team;
  if v_acad is null or auth.uid() is null or not coalesce(app_private.is_team_coach(p_team), false) then
    raise exception 'only the squad''s coach or manager sets its kits' using errcode = '42501';
  end if;
  if not coalesce(app_private.feature_on(v_acad, 'match_kit'), false) then
    raise exception 'the club has not added match kit' using errcode = '42501';
  end if;
  update public.teams
     set kit_home = nullif(left(btrim(coalesce(p_home, '')), 80), ''), kit_away = nullif(left(btrim(coalesce(p_away, '')), 80), ''),
         kit_alt = nullif(left(btrim(coalesce(p_alt, '')), 80), ''), kit_keeper = nullif(left(btrim(coalesce(p_keeper, '')), 80), '')
   where id = p_team;
  return jsonb_build_object('ok', true);
end;
$fn$;
revoke execute on function public.set_team_kits(uuid, text, text, text, text) from public, anon;
grant execute on function public.set_team_kits(uuid, text, text, text, text) to authenticated;

create or replace function public.set_match_kit(p_event uuid, p_field text, p_field_words text default null, p_keeper_words text default null, p_note text default null)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  e public.events;
begin
  select * into e from public.events where id = p_event;
  if e.id is null or e.team_id is null or auth.uid() is null or not coalesce(app_private.is_team_coach(e.team_id), false) then
    raise exception 'only the squad''s coach or manager sets the kit for a game' using errcode = '42501';
  end if;
  if not coalesce(app_private.feature_on(e.academy_id, 'match_kit'), false) then
    raise exception 'the club has not added match kit' using errcode = '42501';
  end if;
  if e.type::text not in ('match', 'tournament') then
    raise exception 'only a game has a match kit' using errcode = '22023';
  end if;
  if p_field is not null and p_field not in ('home', 'away', 'alt', 'other') then
    raise exception 'the kit is home, away, the third, or one you describe' using errcode = '22023';
  end if;
  if p_field = 'other' and nullif(btrim(coalesce(p_field_words, '')), '') is null then
    raise exception 'say what to wear' using errcode = '22023';
  end if;
  update public.events
     set kit_field = p_field,
         kit_field_words = case when p_field = 'other' then left(btrim(p_field_words), 80) end,
         kit_keeper_words = nullif(left(btrim(coalesce(p_keeper_words, '')), 80), ''),
         kit_note = nullif(left(btrim(coalesce(p_note, '')), 140), ''),
         updated_at = now()
   where id = p_event;
  return jsonb_build_object('ok', true, 'kit', app_private.event_kit_words(p_event));
end;
$fn$;
revoke execute on function public.set_match_kit(uuid, text, text, text, text) from public, anon;
grant execute on function public.set_match_kit(uuid, text, text, text, text) to authenticated;

-- In the reminder, and in the note that says a child is in the side.
create or replace function app_private.kit_in_a_notification()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  k jsonb;
begin
  if new.kind not in ('event_reminder', 'selected') or not (new.payload ? 'event_id') or new.payload ? 'kit' then
    return new;
  end if;
  begin
    k := app_private.event_kit_words((new.payload ->> 'event_id')::uuid);
  exception when others then
    return new;   -- a payload that holds something that is not a game's id
  end;
  if k is null or k ->> 'field' is null then return new; end if;
  -- The reminder's own line is "Sat 9:00am · the ground · arrive 8:30am": the kit joins it the same way. After a sentence it is a sentence.
  new.body := left(case when nullif(btrim(coalesce(new.body, '')), '') is null then 'Kit: ' || (k ->> 'field')
                        when btrim(new.body) ~ '[.!?]$' then btrim(new.body) || ' Kit: ' || (k ->> 'field') || '.'
                        else btrim(new.body) || ' · Kit: ' || (k ->> 'field') end, 400);
  new.payload := new.payload || jsonb_build_object('kit', k ->> 'field');
  return new;
end;
$fn$;
revoke execute on function app_private.kit_in_a_notification() from public, anon, authenticated;
drop trigger if exists notification_queue_match_kit on public.notification_queue;
create trigger notification_queue_match_kit
  before insert on public.notification_queue
  for each row execute function app_private.kit_in_a_notification();
