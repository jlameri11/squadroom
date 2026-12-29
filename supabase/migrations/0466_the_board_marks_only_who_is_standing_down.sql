-- 0466 — the match board marks only the players who ARE standing down
-- (hiro item 29).
--
-- 0465's `match_board` read `app_private.standdown_now` in a FROM clause,
-- and a function that answers null there is still one row: so every player
-- with no head knock at all was marked "Concussion, not cleared", and the
-- board's default bench and "Fill the pitch" left the whole squad out.
-- Found by test-hiro-29 on its first run against the shared database (the
-- local policy tests read the refusals, not this label). The same function
-- with the one missing condition; nothing else changes.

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
                    from app_private.standdown_now(p_event, pl.id) h
                   where h is not null) end)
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
