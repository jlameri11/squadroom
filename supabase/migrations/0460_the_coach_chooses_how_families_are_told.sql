-- 0460 — publishing a planned side, and how families are told (hiro item 27).
--
-- One call from the planner: the plan becomes the game's published plan,
-- the selected side flows into the team sheet families already read (0125)
-- and into the match board (0453), and each family is told — or not — the
-- way the coach chose for this game. See 0459 for the choices.
--
-- What a push may carry: the game and the day. Never a child's name, never
-- the reason. A not-selected family's words are the kind standard line, as
-- the coach left it, plus anything the coach typed for that family.

-- The people who are told about a player: their guardians, and the player
-- themself where they hold their own account (an adult, or 13+ with a yes).
create or replace function app_private.lineup_recipients(p_player uuid)
returns setof uuid
language sql stable security definer set search_path = public as $fn$
  select distinct x.profile_id
    from (select pg.profile_id from public.player_guardians pg where pg.player_id = p_player
          union
          select pl.profile_id from public.players pl where pl.id = p_player and pl.profile_id is not null) x
    join public.players p on p.id = p_player
    join public.academy_members am on am.academy_id = p.academy_id and am.profile_id = x.profile_id and am.status = 'active';
$fn$;
revoke execute on function app_private.lineup_recipients(uuid) from public, anon, authenticated;

create or replace function public.publish_lineup_plan(p_plan uuid, p_options jsonb default '{}'::jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_plan    public.lineup_plans;
  e         public.events;
  v_squad   text := coalesce(p_options ->> 'squad', 'tell');
  v_out     text := coalesce(p_options ->> 'not_selected', 'silent');
  v_susp    text := coalesce(p_options ->> 'suspended', 'silent');
  v_line    text := left(nullif(btrim(coalesce(p_options ->> 'line', '')), ''), 400);
  v_std_out constant text := 'Your child is not in the side for this game. Everyone gets their turn. Please still come along and support if you can, and we will see you at training.';
  v_std_una constant text := 'Your child is unavailable for selection for this game. Please talk to the coach if you have any questions.';
  v_ids     uuid[];
  v_x       uuid;
  v_why     text;
  v_sheet   uuid;
  v_tz      text;
  v_when    text;
  v_meet    text;
  v_title   text;
  v_i       integer := 0;
  v_o       jsonb;
  v_told    integer := 0;
  v_noted   integer := 0;
  v_unav    integer := 0;
  v_n       integer;
  v_words   text;
  v_body    text;
  v_board   boolean := false;
  v_started boolean;
  r         record;
begin
  select * into v_plan from public.lineup_plans where id = p_plan;
  if v_plan.id is null or auth.uid() is null then
    raise exception 'only the squad''s coach or manager plans the side' using errcode = '42501';
  end if;
  e := app_private.planner_event_row(v_plan.event_id);
  if e.cancelled_at is not null then
    raise exception 'that game is off' using errcode = '22023';
  end if;
  if v_squad not in ('tell', 'show', 'private') or v_out not in ('tell', 'silent') or v_susp not in ('tell', 'silent') then
    raise exception 'that is not a way to tell families' using errcode = '22023';
  end if;

  select array_agg(x) into v_ids from (
    select (o ->> 'p')::uuid as x from jsonb_array_elements(v_plan.lineup -> 'on') o
    union all
    select (b #>> '{}')::uuid from jsonb_array_elements(v_plan.lineup -> 'bench') b) s;
  if coalesce(array_length(v_ids, 1), 0) = 0 then
    raise exception 'put somebody in the side first' using errcode = '22023';
  end if;
  -- Checked again at the moment of publishing: a suspension or a head knock
  -- may have been recorded since the draft was saved.
  foreach v_x in array v_ids loop
    if not exists (select 1 from public.players pl where pl.id = v_x and pl.team_id = e.team_id) then
      raise exception 'somebody in this plan has left the squad — take them out first' using errcode = '22023';
    end if;
    v_why := app_private.selection_refusal(e.id, v_x);
    if v_why is not null then
      raise exception '%', v_why using errcode = '22023';
    end if;
  end loop;

  -- One published plan a game.
  update public.lineup_plans set published_at = null, published_by = null where event_id = e.id and id <> v_plan.id and published_at is not null;
  update public.lineup_plans
     set published_at = now(), published_by = auth.uid(),
         told = jsonb_build_object('squad', v_squad, 'not_selected', v_out, 'suspended', v_susp)
   where id = v_plan.id;

  -- The team sheet families read (0125): the selected side only. Somebody
  -- not selected is not listed, so no other family learns who was left out.
  insert into public.event_lineups (academy_id, event_id, formation, published_at, created_by)
  values (e.academy_id, e.id, case when v_plan.formation = 'free' then null else v_plan.formation end,
          case when v_squad = 'private' then null else now() end, auth.uid())
  on conflict (event_id) do update
    set formation = excluded.formation, published_at = excluded.published_at, updated_at = now()
  returning id into v_sheet;
  delete from public.event_lineup_players where lineup_id = v_sheet;
  for v_o in select * from jsonb_array_elements(v_plan.lineup -> 'on') loop
    v_i := v_i + 1;
    insert into public.event_lineup_players (academy_id, lineup_id, player_id, role, position, sort_order)
    values (e.academy_id, v_sheet, (v_o ->> 'p')::uuid, 'starting', nullif(left(btrim(coalesce(v_o ->> 'pos', '')), 12), ''), v_i);
  end loop;
  for v_o in select * from jsonb_array_elements(v_plan.lineup -> 'bench') loop
    v_i := v_i + 1;
    insert into public.event_lineup_players (academy_id, lineup_id, player_id, role, position, sort_order)
    values (e.academy_id, v_sheet, (v_o #>> '{}')::uuid, 'bench', null, v_i);
  end loop;

  select coalesce(a.timezone, 'Australia/Sydney') into v_tz from public.academies a where a.id = e.academy_id;
  v_when := to_char(e.starts_at at time zone v_tz, 'Dy FMDD Mon');
  v_meet := concat_ws(' · ',
              case when e.arrive_at is not null then 'meet ' || to_char(e.arrive_at at time zone v_tz, 'FMHH12:MI am')
                   else 'kick-off ' || to_char(e.starts_at at time zone v_tz, 'FMHH12:MI am') end,
              e.venue);

  -- (b) The selected side is told: once a player a role. No child is named.
  if v_squad = 'tell' then
    insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, dedupe_key)
    select e.academy_id, who, 'selected',
           'The side for ' || v_when || coalesce(' v ' || e.opponent, '') || ' is out',
           concat_ws(' · ', case when lp.role = 'starting' then 'Your child starts' else 'Your child is in the squad, on the bench to start' end, v_meet),
           '/calendar/' || e.id || '#sheet',
           jsonb_build_object('event_id', e.id, 'role', lp.role),
           'plan:' || e.id || ':' || lp.player_id || ':' || who || ':' || lp.role
      from public.event_lineup_players lp
      cross join lateral app_private.lineup_recipients(lp.player_id) who
     where lp.lineup_id = v_sheet
    on conflict (dedupe_key) do nothing;
    get diagnostics v_told = row_count;
  end if;

  -- Somebody who was told they were out and is now in: the old words go.
  delete from public.lineup_family_notes n where n.event_id = e.id and n.player_id = any (v_ids);

  -- (c) and the suspended: each family privately. Never the team chat.
  v_title := 'A note from the coach about ' || v_when;
  for r in
    select pl.id,
           app_private.suspension_now(e.id, pl.id) is not null as suspended,
           app_private.standdown_now(e.id, pl.id) is not null as head,
           app_private.ban_words(e.academy_id, null, pl.id) is not null as banned,
           (select x.status::text from public.event_rsvps x where x.event_id = e.id and x.player_id = pl.id order by x.updated_at desc limit 1) as rsvp
      from public.players pl
     where pl.team_id = e.team_id and not (pl.id = any (v_ids))
  loop
    v_body := null;
    if r.suspended then
      -- Neutral words, and only if the coach chooses. Never "suspended".
      if v_susp = 'tell' then v_body := v_std_una; end if;
    elsif r.head or r.banned or r.rsvp = 'no' then
      -- The family already knows why their child is not playing: nothing is said.
      v_body := null;
    elsif v_out = 'tell' then
      -- The kind line as the coach left it, and the coach's own words for
      -- this family if any were typed. Never the private reason.
      v_words := left(nullif(btrim(coalesce(p_options -> 'shared' ->> r.id::text, '')), ''), 180);
      v_body := coalesce(v_line, v_std_out) || coalesce(chr(10) || v_words, '');
    end if;
    if v_body is null then continue; end if;
    insert into public.lineup_family_notes (academy_id, event_id, player_id, kind, body, sent_by)
    values (e.academy_id, e.id, r.id, case when r.suspended then 'unavailable' else 'not_selected' end, v_body, auth.uid())
    on conflict (event_id, player_id) do update set kind = excluded.kind, body = excluded.body, sent_by = excluded.sent_by, sent_at = now();
    insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, dedupe_key)
    select e.academy_id, who, 'not_selected', v_title, v_body, '/calendar/' || e.id || '#sheet',
           jsonb_build_object('event_id', e.id),
           'plan-note:' || e.id || ':' || r.id || ':' || who || ':' || md5(v_body)
      from app_private.lineup_recipients(r.id) who
    on conflict (dedupe_key) do nothing;
    get diagnostics v_n = row_count;
    if r.suspended then v_unav := v_unav + 1; else v_noted := v_noted + 1; end if;
  end loop;

  -- The match board opens with the planned side (0453), until kick-off.
  v_started := exists (select 1 from public.event_ticker k where k.event_id = e.id and k.kind = 'kick_off' and k.undone_at is null);
  if not v_started and coalesce(app_private.pro_feature_on(e.team_id, 'match_board'), false) then
    perform public.board_setup(e.id, jsonb_build_object(
      'format', v_plan.format, 'formation', v_plan.formation,
      'lineup', jsonb_build_object(
        'on', coalesce((select jsonb_agg(o - 'pos') from jsonb_array_elements(v_plan.lineup -> 'on') o), '[]'::jsonb),
        'bench', v_plan.lineup -> 'bench')));
    v_board := true;
  end if;

  return jsonb_build_object('ok', true, 'sheet', case v_squad when 'private' then 'private' else 'visible' end,
                            'told', jsonb_build_object('selected', v_told, 'not_selected', v_noted, 'unavailable', v_unav),
                            'board', v_board, 'started', v_started);
end;
$fn$;
revoke execute on function public.publish_lineup_plan(uuid, jsonb) from public, anon;
grant execute on function public.publish_lineup_plan(uuid, jsonb) to authenticated;

-- Taking it back: the plan is a draft again, the sheet is staff-only again,
-- and the private words that were sent come down with it.
create or replace function public.unpublish_lineup_plan(p_event uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  e public.events;
begin
  e := app_private.planner_event_row(p_event);
  update public.lineup_plans set published_at = null, published_by = null, told = null, updated_at = now()
   where event_id = p_event and published_at is not null;
  update public.event_lineups set published_at = null, updated_at = now() where event_id = p_event;
  delete from public.lineup_family_notes where event_id = p_event;
  return jsonb_build_object('ok', true);
end;
$fn$;
revoke execute on function public.unpublish_lineup_plan(uuid) from public, anon;
grant execute on function public.unpublish_lineup_plan(uuid) to authenticated;

-- What a family was told about THEIR OWN child for this game, and nothing
-- else: it reads `lineup_family_notes`, which holds no reason. Nothing for
-- anybody else's child, nothing with the switch or Coach Pro off.
create or replace function public.my_lineup_notes(p_event uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  e public.events;
begin
  select * into e from public.events where id = p_event;
  if e.id is null or e.team_id is null or auth.uid() is null
     or not coalesce(app_private.pro_feature_on(e.team_id, 'lineup_planner'), false) then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'player_id', n.player_id,
             'first', coalesce(nullif(btrim(pl.preferred_name), ''), split_part(pl.full_name, ' ', 1)),
             'kind', n.kind, 'body', n.body, 'sent_at', n.sent_at) order by pl.full_name)
      from public.lineup_family_notes n
      join public.players pl on pl.id = n.player_id
     where n.event_id = p_event and app_private.is_guardian_of(n.player_id)), '[]'::jsonb);
end;
$fn$;
revoke execute on function public.my_lineup_notes(uuid) from public, anon;
grant execute on function public.my_lineup_notes(uuid) to authenticated;
