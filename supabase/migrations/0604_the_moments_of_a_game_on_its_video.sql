-- 0604 — match video with its moments (hiro item 22; Joey, 20 Dec 2026).
--
-- "Match video and highlight clips (upgrade the existing game video)."
--
-- (Numbered 0604, not the 0403 the build table gives it: it reads the match
-- board's stream as 0453 shaped it, and a migration must replay from empty
-- in number order.)
--
-- The game's video is 0206's `event_videos` (the club's `match_video`). A
-- player's own clip is 0580's `player_highlights` — a trim of that same
-- row, or an upload — and THAT is the clip store: nothing here keeps a
-- second one. What the club's switch `video_clips` adds is the thing that
-- makes a ninety-minute file worth opening:
--   · the coach says where kick-off is in the video (and the second half);
--   · from then on every goal, card and whistle the squad already tapped
--     (`event_ticker`) is a MOMENT with a time in the video — nothing typed
--     twice — and the coach can add a mark of their own ("the press, 34'");
--   · the squad taps a moment and the video goes there; "Make a clip" from
--     a moment is 0580's `make_highlight` with the times filled in.
-- A moment is a time and a few words, kept on the video's own row. It is
-- not a file and not a clip.

alter table public.event_videos
  add column if not exists kickoff_ms integer check (kickoff_ms is null or kickoff_ms >= 0),
  add column if not exists second_half_ms integer check (second_half_ms is null or second_half_ms >= 0),
  -- [{ "id": "m1", "at_ms": 754000, "label": "The press", "kind": "skill" }]
  add column if not exists marks jsonb not null default '[]'::jsonb check (jsonb_typeof(marks) = 'array');

create or replace function app_private.video_row(p_video uuid, p_coach boolean)
returns public.event_videos
language plpgsql stable security definer set search_path = public as $fn$
declare
  v public.event_videos;
  e public.events;
begin
  select * into v from public.event_videos where id = p_video;
  select * into e from public.events where id = v.event_id;
  if v.id is null or e.team_id is null or auth.uid() is null
     or not (coalesce(app_private.is_team_coach(e.team_id), false) or (not p_coach and coalesce(app_private.is_team_member(e.team_id), false))) then
    raise exception '%', case when p_coach then 'only the squad''s coach marks up a game''s video' else 'that video is another squad''s' end using errcode = '42501';
  end if;
  if not (coalesce(app_private.feature_on(v.academy_id, 'match_video'), false) and coalesce(app_private.feature_on(v.academy_id, 'video_clips'), false)) then
    raise exception 'the club has not added video moments' using errcode = '42501';
  end if;
  return v;
end;
$fn$;
revoke execute on function app_private.video_row(uuid, boolean) from public, anon, authenticated;

create or replace function public.set_video_timeline(p_video uuid, p_kickoff_ms integer, p_second_half_ms integer default null)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v public.event_videos;
begin
  v := app_private.video_row(p_video, true);
  if p_kickoff_ms is not null and (p_kickoff_ms < 0 or p_kickoff_ms > 6 * 3600 * 1000) then
    raise exception 'kick-off is somewhere in the first six hours of the video' using errcode = '22023';
  end if;
  if p_second_half_ms is not null and (p_kickoff_ms is null or p_second_half_ms <= p_kickoff_ms) then
    raise exception 'the second half starts after kick-off' using errcode = '22023';
  end if;
  update public.event_videos set kickoff_ms = p_kickoff_ms, second_half_ms = p_second_half_ms where id = v.id;
  return jsonb_build_object('ok', true);
end;
$fn$;
revoke execute on function public.set_video_timeline(uuid, integer, integer) from public, anon;
grant execute on function public.set_video_timeline(uuid, integer, integer) to authenticated;

create or replace function public.mark_video(p_video uuid, p_at_ms integer, p_label text, p_kind text default 'moment')
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v       public.event_videos;
  v_label text := left(btrim(coalesce(p_label, '')), 60);
  v_id    text;
begin
  v := app_private.video_row(p_video, true);
  if p_at_ms is null or p_at_ms < 0 or p_at_ms > 6 * 3600 * 1000 or v_label = '' then
    raise exception 'a mark is a time in the video and a few words' using errcode = '22023';
  end if;
  if p_kind not in ('moment', 'goal', 'assist', 'save', 'skill', 'defending') then
    raise exception 'that is not a kind of moment' using errcode = '22023';
  end if;
  if jsonb_array_length(v.marks) >= 60 then
    raise exception 'sixty marks on one video is the most' using errcode = '22023';
  end if;
  v_id := 'm' || substr(md5(p_at_ms::text || v_label || clock_timestamp()::text), 1, 8);
  update public.event_videos set marks = marks || jsonb_build_object('id', v_id, 'at_ms', p_at_ms, 'label', v_label, 'kind', p_kind) where id = v.id;
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$fn$;
revoke execute on function public.mark_video(uuid, integer, text, text) from public, anon;
grant execute on function public.mark_video(uuid, integer, text, text) to authenticated;

create or replace function public.unmark_video(p_video uuid, p_mark text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v public.event_videos;
begin
  v := app_private.video_row(p_video, true);
  update public.event_videos
     set marks = coalesce((select jsonb_agg(m) from jsonb_array_elements(marks) m where m ->> 'id' <> p_mark), '[]'::jsonb)
   where id = v.id;
  return jsonb_build_object('ok', true);
end;
$fn$;
revoke execute on function public.unmark_video(uuid, text) from public, anon;
grant execute on function public.unmark_video(uuid, text) to authenticated;

-- A video's moments, for the squad: the game's own taps placed on the video
-- once kick-off is set, and the coach's marks. Only the lines a family is
-- shown of a game anyway (the ticker's kinds), in the words they already read.
create or replace function public.video_moments(p_video uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v       public.event_videos;
  e       public.events;
  v_coach boolean;
  v_ko    timestamptz;
  v_h2    timestamptz;
begin
  v := app_private.video_row(p_video, false);
  select * into e from public.events where id = v.event_id;
  v_coach := coalesce(app_private.is_team_coach(e.team_id), false);
  select min(k.created_at) into v_ko from public.event_ticker k where k.event_id = e.id and k.kind = 'kick_off' and k.undone_at is null;
  -- The restart: the board's second period, else the first tap after half time.
  select min(k.created_at) into v_h2 from public.event_ticker k
   where k.event_id = e.id and k.undone_at is null
     and ((k.kind = 'period_start' and coalesce(k.period, 0) >= 2)
          or k.created_at > (select min(h.created_at) from public.event_ticker h where h.event_id = e.id and h.kind = 'half_time' and h.undone_at is null) + interval '1 minute');
  return jsonb_build_object(
    'video_id', v.id, 'coach', v_coach, 'kickoff_ms', v.kickoff_ms, 'second_half_ms', v.second_half_ms,
    'aligned', v.kickoff_ms is not null and v_ko is not null,
    -- Who the caller may make a highlight for from this game (0580's own rule, `may_make_highlight`):
    -- a coach any player of the squad, a parent their own child, a player of 13 or over themselves.
    'clip_for', coalesce((select jsonb_agg(jsonb_build_object('id', pl.id, 'name', coalesce(nullif(btrim(pl.preferred_name), ''), split_part(pl.full_name, ' ', 1))) order by pl.full_name)
                            from public.players pl where pl.team_id = e.team_id and app_private.may_make_highlight(pl.id)), '[]'::jsonb),
    'moments', coalesce((
      select jsonb_agg(x.j order by x.at_ms) from (
        -- The game's taps, once kick-off is placed.
        select (case when v.second_half_ms is not null and v_h2 is not null and k.created_at >= v_h2
                     then v.second_half_ms + extract(epoch from (k.created_at - v_h2)) * 1000
                     else v.kickoff_ms + extract(epoch from (k.created_at - v_ko)) * 1000 end)::integer as at_ms,
               jsonb_build_object('source', 'game', 'kind', k.kind, 'minute', k.minute,
                 'at_ms', greatest(0, (case when v.second_half_ms is not null and v_h2 is not null and k.created_at >= v_h2
                     then v.second_half_ms + extract(epoch from (k.created_at - v_h2)) * 1000
                     else v.kickoff_ms + extract(epoch from (k.created_at - v_ko)) * 1000 end)::integer - 8000),
                 'player_id', k.player_id,
                 'player', (select pl.full_name from public.players pl where pl.id = k.player_id)) as j
          from public.event_ticker k
         where k.event_id = e.id and k.undone_at is null and v.kickoff_ms is not null and v_ko is not null
           and k.kind in ('kick_off', 'goal_for', 'goal_against', 'half_time', 'full_time', 'yellow', 'red')
        union all
        select (m ->> 'at_ms')::integer,
               jsonb_build_object('source', 'mark', 'id', m ->> 'id', 'kind', m ->> 'kind', 'label', m ->> 'label', 'at_ms', (m ->> 'at_ms')::integer)
          from jsonb_array_elements(v.marks) m) x), '[]'::jsonb));
end;
$fn$;
revoke execute on function public.video_moments(uuid) from public, anon;
grant execute on function public.video_moments(uuid) to authenticated;
