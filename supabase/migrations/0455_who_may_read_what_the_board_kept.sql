-- 0455 — one place that says whether a game's board may be READ by the
-- people it is about (hiro items 25–26; Joey, 20 Dec 2026).
--
-- The coach's board is the team's: every function that writes it, and the
-- coach's own readers, ask `app_private.pro_feature_on(team, 'match_board')`
-- through `app_private.board_event_row` (0453), and that stays.
--
-- What a FAMILY can be shown of a game the board kept — today the timeline
-- to share; later a child's own minutes, goals, cards and highlights — asks
-- this helper instead, and nothing else:
--
--   app_private.board_readable(p_event, p_player)
--
-- Today it is the same answer (the club's switch and the team's Coach Pro)
-- and `p_player` is not looked at. It is here so that "or this child has
-- Analysis Pro" (the add-on a parent buys for one child, a later builder's)
-- is one change in one function, not a hunt through every reader. A new
-- function a family may call to read the board's stream asks this, with the
-- child it is about when there is one. It decides only whether the board's
-- record may be read at all: who the caller is — this squad's coach, this
-- child's guardian — is still each function's own check.

create or replace function app_private.board_readable(p_event uuid, p_player uuid default null)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select coalesce((
    select app_private.pro_feature_on(e.team_id, 'match_board')
      from public.events e where e.id = p_event and e.team_id is not null), false);
$fn$;
revoke execute on function app_private.board_readable(uuid, uuid) from public, anon;
grant execute on function app_private.board_readable(uuid, uuid) to authenticated;

-- The timeline to share (0454), asking the helper.
create or replace function public.board_share_timeline(p_event uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  e      public.events;
  v_show boolean;
begin
  select * into e from public.events where id = p_event;
  if e.id is null or e.team_id is null or auth.uid() is null
     or not (coalesce(app_private.is_team_coach(e.team_id), false) or coalesce(app_private.is_team_member(e.team_id), false)) then
    raise exception 'that game is another squad''s' using errcode = '42501';
  end if;
  if not app_private.board_readable(p_event, null) then
    raise exception 'Coach Pro is not on for this team' using errcode = '42501';
  end if;
  v_show := e.fixture_id is not null or app_private.scores_shown(e.team_id);
  return (
    with rows as (
      select k.kind, k.minute, k.stoppage, k.period, k.created_at, k.detail,
             coalesce(k.client_id, k.id)::text collate "C" as ord
        from public.event_ticker k where k.event_id = p_event and k.undone_at is null
    ), scored as (
      select r.*,
             count(*) filter (where r.kind = 'goal_for') over w as ours,
             count(*) filter (where r.kind = 'goal_against') over w as theirs
        from rows r window w as (order by r.created_at, r.ord)
    )
    select jsonb_build_object(
      'team', (select t.name from public.teams t where t.id = e.team_id),
      'opponent', e.opponent, 'starts_at', e.starts_at, 'scores_shown', v_show,
      'kicked_off', exists (select 1 from rows where kind = 'kick_off'),
      'finished', exists (select 1 from rows where kind = 'full_time'),
      'score', case when v_show then jsonb_build_object(
                 'ours', (select count(*) from rows where kind = 'goal_for'),
                 'theirs', (select count(*) from rows where kind = 'goal_against')) end,
      'pens', case when exists (select 1 from rows where kind in ('pen_for', 'pen_against')) then jsonb_build_object(
                 'ours', (select count(*) from rows where kind = 'pen_for' and (detail ->> 'scored')::boolean),
                 'theirs', (select count(*) from rows where kind = 'pen_against' and (detail ->> 'scored')::boolean)) end,
      'cards', jsonb_build_object(
        'ours', jsonb_build_object(
          'yellow', (select count(*) from rows where kind = 'yellow' and coalesce(detail ->> 'side', 'us') <> 'them'),
          'red', (select count(*) from rows where kind = 'red' and coalesce(detail ->> 'side', 'us') <> 'them'),
          'blue', (select count(*) from rows where kind = 'blue' and coalesce(detail ->> 'side', 'us') <> 'them')),
        'theirs', jsonb_build_object(
          'yellow', (select count(*) from rows where kind = 'yellow' and detail ->> 'side' = 'them'),
          'red', (select count(*) from rows where kind = 'red' and detail ->> 'side' = 'them'),
          'blue', (select count(*) from rows where kind = 'blue' and detail ->> 'side' = 'them'))),
      'subs', (select count(*) from rows where kind = 'sub'),
      'moments', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'kind', s.kind, 'minute', s.minute, 'stoppage', s.stoppage, 'period', s.period,
                 'ours', case when v_show then s.ours end, 'theirs', case when v_show then s.theirs end)
               order by s.created_at, s.ord)
          from scored s
         where s.kind in ('kick_off', 'goal_for', 'goal_against', 'half_time', 'full_time')), '[]'::jsonb))
  );
end;
$fn$;
revoke execute on function public.board_share_timeline(uuid) from public, anon;
grant execute on function public.board_share_timeline(uuid) to authenticated;
