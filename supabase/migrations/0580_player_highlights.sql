-- 0580: player highlights (Joey's master brief, 22 Dec 2026, Agent 5 part
-- d; the brief of 20 Dec, Part C).
--
--   "Trim from the game's match video or upload a phone clip (max 60s,
--    compressed), tag game, minute and type, add a note. Visible to the
--    player, their parents and the team's staff only, unless a coach shares
--    it with the team. Coaches get 'Highlights to review' on Home and the
--    desk; feedback is visible to player AND parents (no private
--    coach–player thread); coaches can hide/remove; anyone can report;
--    welfare officer sees reports. Under-13s: the parent makes the clip.
--    Basic highlights free when the club has Match video on; full reel with
--    Analysis Pro."
--
-- A HIGHLIGHT IS ONE OF TWO THINGS, and neither is transcoded by a server:
--   trim     a start and an end, in milliseconds, over a video the game
--            already has (`event_videos`, 0206). Nothing is copied: the
--            player opens the game's own file at the start and stops at
--            the end; for a linked video the offsets are kept and the link
--            is opened at the start.
--   upload   a clip from the phone in the private `player-highlights`
--            bucket: sixty seconds at most, 30 MB at most.
--
-- SIXTY SECONDS, HONESTLY. The browser measures a clip's length and trims
-- or refuses before sending; the database refuses any row that says more
-- than sixty seconds; the bucket refuses any file over 30 MB and anything
-- that is not a video. What the server cannot do without decoding the file
-- (which costs a paid service, and Joey's rule is no money) is MEASURE the
-- length itself — so the length is the browser's word, bounded by the size
-- the server does measure (`storage.objects.metadata`).
--
-- WHO SEES ONE is `app_private.may_see_highlight`, used by the table's
-- policy, the file's policy and every function — policy, not hidden UI:
-- the player (an adult, or a teenager's own login), their parents, the
-- squad's coaches and the club's staff; the squad's families only once a
-- coach shares it; the welfare officer once it has been reported. Never
-- public: no function here is callable by a stranger.
--
-- FEEDBACK IS THE COACH'S AND EVERYONE WHO SEES THE CLIP READS IT. Only a
-- coach writes it; there is no reply box, so no thread between a coach and
-- a child exists anywhere — the parents read every word their child reads.
--
-- The switch is the club's `match_video` (existing). The reel is behind
-- `app_private.reel_on(player)`: the team's Coach Pro today, and Agent 3's
-- `app_private.analysis_pro_for(player)` the day it exists.

create table if not exists public.player_highlights (
  id            uuid primary key default gen_random_uuid(),
  academy_id    uuid not null references public.academies(id) on delete cascade,
  player_id     uuid not null,
  -- The squad the player was in when it was made: its coaches review it, and "share with the team" means this team.
  team_id       uuid,
  event_id      uuid,
  source        text not null check (source in ('trim', 'upload')),
  video_id      uuid references public.event_videos(id) on delete cascade,
  start_ms      integer check (start_ms is null or start_ms >= 0),
  end_ms        integer,
  storage_path  text,
  duration_ms   integer not null check (duration_ms between 500 and 60000),
  size_bytes    bigint check (size_bytes is null or size_bytes between 1 and 31457280),
  minute        integer check (minute is null or minute between 0 and 150),
  kind          text not null check (kind in ('goal', 'assist', 'save', 'skill', 'defending')),
  note          text check (note is null or length(note) <= 280),
  created_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  -- The coach's part.
  reviewed_at   timestamptz,
  reviewed_by   uuid references public.profiles(id) on delete set null,
  reaction      text check (reaction is null or reaction in ('well_done', 'great_technique', 'keep_working')),
  shared_with_team boolean not null default false,
  shared_by     uuid references public.profiles(id) on delete set null,
  shared_at     timestamptz,
  hidden_at     timestamptz,
  hidden_by     uuid references public.profiles(id) on delete set null,
  hidden_reason text check (hidden_reason is null or length(hidden_reason) <= 200),
  in_plan_at    timestamptz,
  constraint player_highlights_id_academy_key unique (id, academy_id),
  constraint player_highlights_player_fkey foreign key (player_id, academy_id)
    references public.players (id, academy_id) on delete cascade,
  constraint player_highlights_team_fkey foreign key (team_id, academy_id)
    references public.teams (id, academy_id) on delete set null (team_id),
  constraint player_highlights_event_fkey foreign key (event_id, academy_id)
    references public.events (id, academy_id) on delete set null (event_id),
  constraint player_highlights_shape check (
       (source = 'trim' and video_id is not null and start_ms is not null and end_ms is not null and end_ms > start_ms
        and end_ms - start_ms <= 60000 and storage_path is null)
    or (source = 'upload' and storage_path is not null and video_id is null))
);
create index if not exists player_highlights_player_idx on public.player_highlights (player_id, created_at desc);
create index if not exists player_highlights_review_idx on public.player_highlights (team_id, created_at) where reviewed_at is null and hidden_at is null;
create unique index if not exists player_highlights_path_key on public.player_highlights (storage_path) where storage_path is not null;
alter table public.player_highlights enable row level security;

create table if not exists public.highlight_feedback (
  id           uuid primary key default gen_random_uuid(),
  highlight_id uuid not null,
  academy_id   uuid not null references public.academies(id) on delete cascade,
  author_id    uuid references public.profiles(id) on delete set null,
  body         text not null check (length(btrim(body)) between 1 and 1000),
  created_at   timestamptz not null default now(),
  constraint highlight_feedback_highlight_fkey foreign key (highlight_id, academy_id)
    references public.player_highlights (id, academy_id) on delete cascade
);
create index if not exists highlight_feedback_idx on public.highlight_feedback (highlight_id, created_at);
alter table public.highlight_feedback enable row level security;

-- A report of a highlight IS a welfare report (0169's `conduct_reports`,
-- read by the Welfare officer and the President, 0241). This only says
-- which clip it was about, so the officer can be shown the clip.
create table if not exists public.highlight_reports (
  id           uuid primary key default gen_random_uuid(),
  highlight_id uuid not null,
  academy_id   uuid not null references public.academies(id) on delete cascade,
  report_id    uuid not null references public.conduct_reports(id) on delete cascade,
  reported_by  uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  constraint highlight_reports_highlight_fkey foreign key (highlight_id, academy_id)
    references public.player_highlights (id, academy_id) on delete cascade
);
create index if not exists highlight_reports_idx on public.highlight_reports (highlight_id);
alter table public.highlight_reports enable row level security;

-- ------------------------------------------------------------------ who
-- The squad's coaches and managers, and the club's staff.
create or replace function app_private.coaches_highlight(p_academy uuid, p_team uuid)
returns boolean
language plpgsql stable security definer set search_path = public as $fn$
begin
  return auth.uid() is not null
     and (coalesce(app_private.is_academy_staff(p_academy), false)
          or (p_team is not null and coalesce(app_private.is_team_coach(p_team), false)));
end;
$fn$;
revoke all on function app_private.coaches_highlight(uuid, uuid) from public, anon;
grant execute on function app_private.coaches_highlight(uuid, uuid) to authenticated;

-- Whose clip it is to make: a parent for their child (any age — under 13 it
-- is the only way), an adult for themselves, a teenager with their own
-- login for themselves, and the squad's coach.
create or replace function app_private.may_make_highlight(p_player uuid)
returns boolean
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_p public.players;
begin
  select * into v_p from public.players where id = p_player;
  if auth.uid() is null or v_p.id is null or not app_private.feature_on(v_p.academy_id, 'match_video') then
    return false;
  end if;
  return coalesce(app_private.is_guardian_of(p_player), false)
      or coalesce(app_private.teen_player(auth.uid(), v_p.academy_id) = p_player, false)
      or app_private.coaches_highlight(v_p.academy_id, v_p.team_id);
end;
$fn$;
revoke all on function app_private.may_make_highlight(uuid) from public, anon;
grant execute on function app_private.may_make_highlight(uuid) to authenticated;

-- THE ONE RULE for who may watch a highlight and read what hangs on it.
create or replace function app_private.may_see_highlight(p_highlight uuid)
returns boolean
language plpgsql stable security definer set search_path = public as $fn$
declare
  h public.player_highlights;
begin
  select * into h from public.player_highlights where id = p_highlight;
  if auth.uid() is null or h.id is null then
    return false;
  end if;
  -- The staff: always, a hidden one included.
  if app_private.coaches_highlight(h.academy_id, h.team_id) then
    return true;
  end if;
  -- The welfare officer: one that has been reported, hidden or not.
  if exists (select 1 from public.highlight_reports r where r.highlight_id = h.id)
     and coalesce(app_private.is_safeguarding_officer(h.academy_id), false) then
    return true;
  end if;
  -- A hidden clip is watched by nobody else.
  if h.hidden_at is not null then
    return false;
  end if;
  -- The player and their parents.
  if coalesce(app_private.is_guardian_of(h.player_id), false)
     or coalesce(app_private.teen_player(auth.uid(), h.academy_id) = h.player_id, false) then
    return true;
  end if;
  -- The squad, only once a coach has shared it.
  return h.shared_with_team and h.team_id is not null and coalesce(app_private.is_team_member(h.team_id), false);
end;
$fn$;
revoke all on function app_private.may_see_highlight(uuid) from public, anon;
grant execute on function app_private.may_see_highlight(uuid) to authenticated;

-- Is a hidden clip one of the caller's own family's? (They are told it was hidden; they do not watch it.)
create or replace function app_private.family_of_highlight(p_highlight uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select exists (
    select 1 from public.player_highlights h
     where h.id = p_highlight
       and (coalesce(app_private.is_guardian_of(h.player_id), false)
            or coalesce(app_private.teen_player(auth.uid(), h.academy_id) = h.player_id, false)));
$fn$;
revoke all on function app_private.family_of_highlight(uuid) from public, anon, authenticated;

-- ------------------------------------------------------------------ policies: read by the rule, written by functions
drop policy if exists player_highlights_select on public.player_highlights;
create policy player_highlights_select on public.player_highlights for select to authenticated
  using ((select app_private.may_see_highlight(id)));
drop policy if exists highlight_feedback_select on public.highlight_feedback;
create policy highlight_feedback_select on public.highlight_feedback for select to authenticated
  using ((select app_private.may_see_highlight(highlight_id)));
-- Who reported what is the welfare officer's to know, and the reporter's own.
drop policy if exists highlight_reports_select on public.highlight_reports;
create policy highlight_reports_select on public.highlight_reports for select to authenticated
  using (reported_by = (select auth.uid()) or (select app_private.is_safeguarding_officer(academy_id)));
revoke all on public.player_highlights, public.highlight_feedback, public.highlight_reports from anon, authenticated;
grant select on public.player_highlights, public.highlight_feedback, public.highlight_reports to authenticated;

-- ------------------------------------------------------------------ the files
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('player-highlights', 'player-highlights', false, 31457280, array['video/mp4', 'video/quicktime', 'video/webm'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types, public = false;

-- <academy>/<player>/<file>
create or replace function app_private.highlight_file_player(p_name text)
returns uuid
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_academy uuid;
  v_player  uuid;
begin
  begin
    v_academy := ((storage.foldername(p_name))[1])::uuid;
    v_player := ((storage.foldername(p_name))[2])::uuid;
  exception when others then
    return null;
  end;
  return (select p.id from public.players p where p.id = v_player and p.academy_id = v_academy);
end;
$fn$;
revoke all on function app_private.highlight_file_player(text) from public, anon;
grant execute on function app_private.highlight_file_player(text) to authenticated;

create or replace function app_private.may_see_highlight_file(p_name text)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select exists (select 1 from public.player_highlights h where h.storage_path = p_name and app_private.may_see_highlight(h.id));
$fn$;
revoke all on function app_private.may_see_highlight_file(text) from public, anon;
grant execute on function app_private.may_see_highlight_file(text) to authenticated;

drop policy if exists player_highlights_file_read on storage.objects;
create policy player_highlights_file_read on storage.objects for select to authenticated
  using (bucket_id = 'player-highlights'
         and (app_private.may_see_highlight_file(name)
              -- an upload is read back by whoever made it, before its row exists
              or (coalesce(owner::text, owner_id) = (select auth.uid())::text and not exists (select 1 from public.player_highlights h where h.storage_path = name))));
drop policy if exists player_highlights_file_insert on storage.objects;
create policy player_highlights_file_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'player-highlights' and app_private.may_make_highlight(app_private.highlight_file_player(name)));
-- Taking the file away: whoever uploaded it and has not yet made a row of it, and the staff.
drop policy if exists player_highlights_file_delete on storage.objects;
create policy player_highlights_file_delete on storage.objects for delete to authenticated
  using (bucket_id = 'player-highlights'
         and ((coalesce(owner::text, owner_id) = (select auth.uid())::text and not exists (select 1 from public.player_highlights h where h.storage_path = name))
              or exists (select 1 from public.players p
                          where p.id = app_private.highlight_file_player(name) and app_private.coaches_highlight(p.academy_id, p.team_id))));

-- ------------------------------------------------------------------ the reel's gate
-- False until somebody is entitled: the team's Coach Pro (the club bought
-- Analysis Pro for the team, 0450), or a parent's Analysis Pro for this
-- child — Agent 3's `app_private.analysis_pro_for(player)`, asked the day
-- it exists and never before.
create or replace function app_private.reel_on(p_player uuid)
returns boolean
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_team uuid;
  v_pro  boolean := false;
begin
  select team_id into v_team from public.players where id = p_player;
  if v_team is not null and coalesce(app_private.coach_pro_on(v_team), false) then
    return true;
  end if;
  if to_regprocedure('app_private.analysis_pro_for(uuid)') is not null then
    execute 'select coalesce(app_private.analysis_pro_for($1), false)' into v_pro using p_player;
  end if;
  return coalesce(v_pro, false);
end;
$fn$;
revoke all on function app_private.reel_on(uuid) from public, anon, authenticated;

-- ------------------------------------------------------------------ telling people (kinds the queue already knows)
create or replace function app_private.tell_about_highlight(p_highlight uuid, p_to uuid[], p_title text, p_body text, p_url text, p_key text)
returns integer
language plpgsql volatile security definer set search_path = public as $fn$
declare
  h public.player_highlights;
  v_n integer;
begin
  select * into h from public.player_highlights where id = p_highlight;
  if h.id is null or coalesce(array_length(p_to, 1), 0) = 0 then
    return 0;
  end if;
  -- A push names no child: every line here is "a highlight", never whose.
  insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, scheduled_for, dedupe_key)
  select h.academy_id, t.profile_id, 'player_clip', p_title, p_body, p_url,
         jsonb_build_object('highlight_id', h.id), now(), 'highlight:' || h.id::text || ':' || p_key || ':' || t.profile_id::text
    from (select distinct unnest(p_to) as profile_id) t
    join public.profiles p on p.id = t.profile_id
   where t.profile_id is distinct from auth.uid()
  on conflict (dedupe_key) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$fn$;
revoke all on function app_private.tell_about_highlight(uuid, uuid[], text, text, text, text) from public, anon, authenticated;

-- The player's own login (a teenager's, or an adult's) and their parents.
create or replace function app_private.highlight_family(p_player uuid)
returns uuid[]
language sql stable security definer set search_path = public as $fn$
  select array(
    select g.profile_id from public.player_guardians g where g.player_id = p_player
    union
    select p.profile_id from public.players p where p.id = p_player and p.profile_id is not null
    union
    select pl.profile_id from public.player_logins pl where pl.player_id = p_player and pl.status = 'approved' and pl.profile_id is not null);
$fn$;
revoke all on function app_private.highlight_family(uuid) from public, anon, authenticated;

-- ------------------------------------------------------------------ make one
-- p_data: { source: 'trim' | 'upload', video_id, start_ms, end_ms,
--           storage_path, duration_ms, event_id, minute, kind, note }
create or replace function public.make_highlight(p_player uuid, p_data jsonb)
returns uuid
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_me     uuid := auth.uid();
  v_p      public.players;
  v_source text := p_data ->> 'source';
  v_video  public.event_videos;
  v_event  uuid := nullif(p_data ->> 'event_id', '')::uuid;
  v_start  integer := nullif(p_data ->> 'start_ms', '')::integer;
  v_end    integer := nullif(p_data ->> 'end_ms', '')::integer;
  v_len    integer := nullif(p_data ->> 'duration_ms', '')::integer;
  v_path   text := nullif(p_data ->> 'storage_path', '');
  v_size   bigint;
  v_id     uuid;
begin
  select * into v_p from public.players where id = p_player;
  if v_me is null or v_p.id is null or not app_private.may_make_highlight(p_player) then
    -- One sentence for "not yours", "no such player" and "the club has not added Match video".
    raise exception 'You can''t add a highlight for that player.' using errcode = '42501';
  end if;
  if coalesce(p_data ->> 'kind', '') not in ('goal', 'assist', 'save', 'skill', 'defending') then
    raise exception 'Say what it is: a goal, an assist, a save, skill or defending.' using errcode = '22023';
  end if;
  -- A sensible ceiling, so a bucket is not filled by one family: forty a player a season (a year).
  if (select count(*) from public.player_highlights h where h.player_id = p_player and h.created_at > now() - interval '365 days') >= 40 then
    raise exception 'That''s forty highlights this year. Remove one to add another.' using errcode = '22023';
  end if;

  if v_source = 'trim' then
    select * into v_video from public.event_videos where id = nullif(p_data ->> 'video_id', '')::uuid;
    if v_video.id is null or v_video.academy_id <> v_p.academy_id
       or app_private.event_team(v_video.event_id) is distinct from v_p.team_id then
      raise exception 'That video isn''t one of this player''s games.' using errcode = '22023';
    end if;
    if v_start is null or v_end is null or v_end <= v_start then
      raise exception 'Choose where the highlight starts and ends.' using errcode = '22023';
    end if;
    if v_end - v_start > 60000 then
      raise exception 'A highlight is 60 seconds at most.' using errcode = '22023';
    end if;
    v_event := v_video.event_id;
    v_len := v_end - v_start;
    v_path := null;
  elsif v_source = 'upload' then
    if v_path is null or app_private.highlight_file_player(v_path) is distinct from p_player then
      raise exception 'That clip isn''t this player''s.' using errcode = '22023';
    end if;
    -- The file must be there, and its real size is the server's own measurement.
    select nullif(o.metadata ->> 'size', '')::bigint into v_size
      from storage.objects o where o.bucket_id = 'player-highlights' and o.name = v_path;
    if not found then
      raise exception 'The clip didn''t finish uploading. Try again.' using errcode = '22023';
    end if;
    if v_size is not null and v_size > 31457280 then
      raise exception 'That clip is too big. 30 MB at most.' using errcode = '22023';
    end if;
    if v_len is null then
      raise exception 'We couldn''t tell how long that clip is.' using errcode = '22023';
    end if;
    if v_len > 60000 then
      raise exception 'A highlight is 60 seconds at most.' using errcode = '22023';
    end if;
    -- A minute of phone video cannot weigh less than this: a "10-second" file of 30 MB is not ten seconds.
    if v_size is not null and v_len < 60000 and v_size::numeric / greatest(v_len, 500) * 1000 > 2500000 then
      raise exception 'That clip is longer than it says. A highlight is 60 seconds at most.' using errcode = '22023';
    end if;
    if v_event is not null and not exists (
      select 1 from public.events e where e.id = v_event and e.academy_id = v_p.academy_id
         and (e.team_id is null or e.team_id is not distinct from v_p.team_id)) then
      raise exception 'That game isn''t one of this player''s.' using errcode = '22023';
    end if;
    v_start := null; v_end := null;
  else
    raise exception 'A highlight is a trim of the game''s video or a clip you upload.' using errcode = '22023';
  end if;

  insert into public.player_highlights (academy_id, player_id, team_id, event_id, source, video_id, start_ms, end_ms, storage_path,
                                        duration_ms, size_bytes, minute, kind, note, created_by)
  values (v_p.academy_id, p_player, v_p.team_id, v_event, v_source, case when v_source = 'trim' then v_video.id end, v_start, v_end, v_path,
          v_len, v_size, nullif(p_data ->> 'minute', '')::integer, p_data ->> 'kind',
          nullif(left(btrim(coalesce(p_data ->> 'note', '')), 280), ''), v_me)
  returning id into v_id;

  -- The squad's coaches have one to review.
  perform app_private.tell_about_highlight(v_id,
    array(select tm.profile_id from public.team_members tm where tm.team_id = v_p.team_id and tm.role = 'coach'),
    'A highlight to review', 'A player in your squad has a new highlight. Watch it and leave a word.', '/highlights/review', 'new');
  return v_id;
end;
$fn$;
revoke all on function public.make_highlight(uuid, jsonb) from public, anon;
grant execute on function public.make_highlight(uuid, jsonb) to authenticated;

-- ------------------------------------------------------------------ read
create or replace function app_private.highlight_json(p_highlight uuid)
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object(
    'id', h.id, 'player_id', h.player_id,
    'player', coalesce(nullif(p.preferred_name, ''), split_part(p.full_name, ' ', 1)),
    'team', t.name,
    'source', h.source, 'video_id', h.video_id, 'start_ms', h.start_ms, 'end_ms', h.end_ms,
    'storage_path', h.storage_path, 'duration_ms', h.duration_ms,
    'video', case when v.id is null then null else jsonb_build_object('kind', v.kind, 'url', v.url, 'storage_path', v.storage_path) end,
    'event', case when e.id is null then null else jsonb_build_object('id', e.id, 'title', e.title, 'starts_at', e.starts_at) end,
    'minute', h.minute, 'kind', h.kind, 'note', h.note, 'created_at', h.created_at,
    'by_me', h.created_by = auth.uid(),
    'reviewed', h.reviewed_at is not null, 'reaction', h.reaction,
    'shared_with_team', h.shared_with_team, 'hidden', h.hidden_at is not null, 'hidden_reason', h.hidden_reason,
    'in_plan', h.in_plan_at is not null,
    'feedback', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'body', f.body, 'at', f.created_at,
                                          'by', coalesce((select pr.full_name from public.profiles pr where pr.id = f.author_id), 'Coach')) order by f.created_at)
        from public.highlight_feedback f where f.highlight_id = h.id), '[]'::jsonb))
    from public.player_highlights h
    join public.players p on p.id = h.player_id
    left join public.teams t on t.id = h.team_id
    left join public.event_videos v on v.id = h.video_id
    left join public.events e on e.id = h.event_id
   where h.id = p_highlight;
$fn$;
revoke all on function app_private.highlight_json(uuid) from public, anon, authenticated;

create or replace function public.highlight(p_highlight uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  h public.player_highlights;
begin
  select * into h from public.player_highlights where id = p_highlight;
  if auth.uid() is null then
    return null;
  end if;
  if h.id is null or not app_private.may_see_highlight(p_highlight) then
    -- Their own family's hidden clip: told that it was hidden and why, with nothing to watch.
    if h.id is not null and h.hidden_at is not null and app_private.family_of_highlight(p_highlight) then
      return jsonb_build_object('hidden', true, 'hidden_reason', h.hidden_reason, 'kind', h.kind, 'id', h.id);
    end if;
    return jsonb_build_object('none', true);
  end if;
  return app_private.highlight_json(p_highlight) || jsonb_build_object(
    'can_coach', app_private.coaches_highlight(h.academy_id, h.team_id),
    'can_remove', app_private.coaches_highlight(h.academy_id, h.team_id) or app_private.family_of_highlight(p_highlight),
    'reported_by_me', exists (select 1 from public.highlight_reports r where r.highlight_id = h.id and r.reported_by = auth.uid()));
end;
$fn$;
revoke all on function public.highlight(uuid) from public, anon;
grant execute on function public.highlight(uuid) to authenticated;

-- "My highlights": for a parent, each child's; for a teenager or an adult player, their own; and what the squad shared.
create or replace function public.my_highlights(p_academy uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    return null;
  end if;
  if not app_private.feature_on(p_academy, 'match_video') then
    return jsonb_build_object('on', false, 'players', '[]'::jsonb, 'shared', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'on', true,
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'first_name', coalesce(nullif(p.preferred_name, ''), split_part(p.full_name, ' ', 1)),
               'reel', app_private.reel_on(p.id),
               'highlights', coalesce((
                 select jsonb_agg(
                          case when h.hidden_at is not null
                               then jsonb_build_object('id', h.id, 'hidden', true, 'hidden_reason', h.hidden_reason, 'kind', h.kind, 'created_at', h.created_at)
                               else app_private.highlight_json(h.id) end order by h.created_at desc)
                   from public.player_highlights h where h.player_id = p.id), '[]'::jsonb)) order by p.full_name)
        from public.players p
       where p.academy_id = p_academy
         and (app_private.is_guardian_of(p.id) or coalesce(app_private.teen_player(v_me, p_academy) = p.id, false))), '[]'::jsonb),
    -- What a coach shared with a squad the caller is in: other families' clips, by the coach's choice only.
    'shared', coalesce((
      select jsonb_agg(app_private.highlight_json(h.id) order by h.shared_at desc)
        from (select h.* from public.player_highlights h
               where h.academy_id = p_academy and h.shared_with_team and h.hidden_at is null
                 and h.team_id is not null and app_private.is_team_member(h.team_id)
                 and not (app_private.is_guardian_of(h.player_id) or coalesce(app_private.teen_player(v_me, p_academy) = h.player_id, false))
               order by h.shared_at desc limit 30) h), '[]'::jsonb));
end;
$fn$;
revoke all on function public.my_highlights(uuid) from public, anon;
grant execute on function public.my_highlights(uuid) to authenticated;

-- The games a highlight can be cut from or tagged with: this player's squad's recent games, and their videos.
create or replace function public.highlight_sources(p_player uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_p public.players;
begin
  select * into v_p from public.players where id = p_player;
  if auth.uid() is null or v_p.id is null or not app_private.may_make_highlight(p_player) then
    return null;
  end if;
  return jsonb_build_object(
    'player', jsonb_build_object('id', v_p.id, 'first_name', coalesce(nullif(v_p.preferred_name, ''), split_part(v_p.full_name, ' ', 1)), 'academy_id', v_p.academy_id),
    'games', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'title', e.title, 'starts_at', e.starts_at,
               'videos', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'kind', v.kind, 'url', v.url, 'storage_path', v.storage_path, 'title', v.title) order by v.created_at)
                                     from public.event_videos v where v.event_id = e.id), '[]'::jsonb)) order by e.starts_at desc)
        from (select * from public.events e
               where e.academy_id = v_p.academy_id and e.team_id = v_p.team_id and e.type in ('match', 'tournament')
                 and e.cancelled_at is null and e.starts_at < now() and e.starts_at > now() - interval '120 days'
               order by e.starts_at desc limit 20) e), '[]'::jsonb));
end;
$fn$;
revoke all on function public.highlight_sources(uuid) from public, anon;
grant execute on function public.highlight_sources(uuid) to authenticated;

-- ------------------------------------------------------------------ the coach
-- "Highlights to review": the squads the caller coaches (the whole club, for its staff). For Home and the desk.
create or replace function public.highlights_to_review(p_academy uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
begin
  if auth.uid() is null or not app_private.feature_on(p_academy, 'match_video')
     or not coalesce(app_private.is_academy_coach(p_academy), false) then
    return jsonb_build_object('count', 0, 'highlights', '[]'::jsonb);
  end if;
  return (
    select jsonb_build_object('count', count(*), 'highlights', coalesce(jsonb_agg(app_private.highlight_json(h.id) order by h.created_at), '[]'::jsonb))
      from public.player_highlights h
     where h.academy_id = p_academy and h.reviewed_at is null and h.hidden_at is null
       and app_private.coaches_highlight(h.academy_id, h.team_id));
end;
$fn$;
revoke all on function public.highlights_to_review(uuid) from public, anon;
grant execute on function public.highlights_to_review(uuid) to authenticated;
comment on function public.highlights_to_review(uuid) is
  'Highlights waiting for a coach (0580), for the coach''s Home and the Club desk: { count, highlights[] } — the caller''s own squads, or the whole club for its staff; { count: 0 } for anyone else and for a club without Match video.';

-- Watch, react, leave feedback, add it to the development plan, share it with the team: one call, any part of it.
-- p_link is the clip's own address in the app, for the development card's list (0196 keeps a link).
create or replace function public.review_highlight(
  p_highlight uuid, p_reaction text default null, p_feedback text default null,
  p_share boolean default null, p_add_to_plan boolean default false, p_link text default null)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  h      public.player_highlights;
  v_name text;
begin
  select * into h from public.player_highlights where id = p_highlight for update;
  if auth.uid() is null or h.id is null or not app_private.coaches_highlight(h.academy_id, h.team_id) then
    raise exception 'Only the squad''s coach reviews a highlight.' using errcode = '42501';
  end if;
  if p_reaction is not null and p_reaction not in ('well_done', 'great_technique', 'keep_working') then
    raise exception 'That isn''t one of the reactions.' using errcode = '22023';
  end if;
  update public.player_highlights
     set reviewed_at = coalesce(reviewed_at, now()), reviewed_by = coalesce(reviewed_by, auth.uid()),
         reaction = coalesce(p_reaction, reaction),
         shared_with_team = coalesce(p_share, shared_with_team),
         shared_by = case when p_share is true then auth.uid() when p_share is false then null else shared_by end,
         shared_at = case when p_share is true then coalesce(shared_at, now()) when p_share is false then null else shared_at end
   where id = p_highlight;

  if nullif(btrim(coalesce(p_feedback, '')), '') is not null then
    insert into public.highlight_feedback (highlight_id, academy_id, author_id, body)
    values (h.id, h.academy_id, auth.uid(), left(btrim(p_feedback), 1000));
  end if;

  -- The development plan: the development card's own list of clips (0196),
  -- shared with the family — and, where Agent 2's plans are there and the
  -- player has an agreed one, a shared report against that plan.
  if coalesce(p_add_to_plan, false) and h.in_plan_at is null then
    if p_link is null or p_link !~* ('^https?://[^[:space:]]+/highlights/' || h.id::text || '$') then
      raise exception 'The link to the highlight is missing.' using errcode = '22023';
    end if;
    v_name := initcap(replace(h.kind, '_', ' '));
    insert into public.player_clips (academy_id, player_id, event_id, url, title, note, added_by, shared_with_family)
    values (h.academy_id, h.player_id, h.event_id, p_link, 'Highlight: ' || v_name, h.note, auth.uid(), true);
    -- Agent 2's plans (0471): a plan's evidence and reviews are shared reports
    -- against the plan (`player_reports.plan_id`). Where the player has an
    -- AGREED plan, the highlight is written there too, so it shows in the
    -- plan's own history on the card. Asked for by name: this file stands on
    -- a branch where 0471 is not there yet.
    if to_regclass('public.development_plans') is not null then
      execute $q$
        insert into public.player_reports (academy_id, player_id, author_id, kind, term, body, shared_with_family, published_at, plan_id)
        select $1, $2, auth.uid(), 'report', 'Highlight', $3, true, now(), p.id
          from public.development_plans p
         where p.player_id = $2 and p.status = 'agreed'
         order by p.version desc limit 1
      $q$ using h.academy_id, h.player_id,
                'A ' || lower(v_name) || ' highlight was added to the plan' || coalesce(': ' || h.note, '.') || ' ' || p_link;
    end if;
    update public.player_highlights set in_plan_at = now() where id = p_highlight;
  end if;

  -- The player and their parents are told together: nothing goes to the child alone.
  if nullif(btrim(coalesce(p_feedback, '')), '') is not null or p_reaction is not null then
    perform app_private.tell_about_highlight(h.id, app_private.highlight_family(h.player_id),
      'Your coach watched a highlight', 'There''s a word from the coach on it. Parents and player see the same thing.',
      '/highlights/' || h.id::text, 'reviewed:' || extract(epoch from now())::bigint::text);
  end if;
  return public.highlight(p_highlight);
end;
$fn$;
revoke all on function public.review_highlight(uuid, text, text, boolean, boolean, text) from public, anon;
grant execute on function public.review_highlight(uuid, text, text, boolean, boolean, text) to authenticated;

create or replace function public.hide_highlight(p_highlight uuid, p_hide boolean, p_reason text default null)
returns boolean
language plpgsql volatile security definer set search_path = public as $fn$
declare
  h public.player_highlights;
begin
  select * into h from public.player_highlights where id = p_highlight for update;
  if auth.uid() is null or h.id is null or not app_private.coaches_highlight(h.academy_id, h.team_id) then
    raise exception 'Only the squad''s coach hides a highlight.' using errcode = '42501';
  end if;
  update public.player_highlights
     set hidden_at = case when p_hide then coalesce(hidden_at, now()) end,
         hidden_by = case when p_hide then auth.uid() end,
         hidden_reason = case when p_hide then nullif(left(btrim(coalesce(p_reason, '')), 200), '') end,
         shared_with_team = case when p_hide then false else shared_with_team end,
         reviewed_at = coalesce(reviewed_at, now()), reviewed_by = coalesce(reviewed_by, auth.uid())
   where id = p_highlight;
  if p_hide then
    perform app_private.tell_about_highlight(h.id, app_private.highlight_family(h.player_id),
      'A highlight was hidden', 'Your coach hid a highlight. Open it to see why.', '/highlights/' || h.id::text,
      'hidden:' || extract(epoch from now())::bigint::text);
  end if;
  return true;
end;
$fn$;
revoke all on function public.hide_highlight(uuid, boolean, text) from public, anon;
grant execute on function public.hide_highlight(uuid, boolean, text) to authenticated;

-- Remove: the coach, any clip; the family, their own. Returns the file to delete (the browser removes it; the policy lets the coach, and the row's absence lets its uploader).
create or replace function public.remove_highlight(p_highlight uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  h       public.player_highlights;
  v_coach boolean;
begin
  select * into h from public.player_highlights where id = p_highlight for update;
  if auth.uid() is null or h.id is null then
    raise exception 'That highlight isn''t yours to remove.' using errcode = '42501';
  end if;
  v_coach := app_private.coaches_highlight(h.academy_id, h.team_id);
  if not (v_coach or app_private.family_of_highlight(p_highlight)) then
    raise exception 'That highlight isn''t yours to remove.' using errcode = '42501';
  end if;
  -- A reported clip stays for the welfare officer until the club's staff remove it.
  if not v_coach and exists (select 1 from public.highlight_reports r where r.highlight_id = h.id) then
    raise exception 'This one has been reported, so the club keeps it for now. Ask your coach.' using errcode = '22023';
  end if;
  if v_coach and h.created_by is distinct from auth.uid() then
    perform app_private.tell_about_highlight(h.id, app_private.highlight_family(h.player_id),
      'A highlight was removed', 'Your coach removed a highlight. Ask them if you''re not sure why.', '/highlights', 'removed');
  end if;
  delete from public.player_highlights where id = p_highlight;
  return jsonb_build_object('removed', true, 'storage_path', h.storage_path);
end;
$fn$;
revoke all on function public.remove_highlight(uuid) from public, anon;
grant execute on function public.remove_highlight(uuid) to authenticated;

-- ------------------------------------------------------------------ report
-- Anyone who can see a highlight can report it. It becomes a welfare report
-- (0169, 0241): the Welfare officer and the President are told by the
-- trigger that tells them of every report, and may then watch the clip.
create or replace function public.report_highlight(p_highlight uuid, p_reason text)
returns uuid
language plpgsql volatile security definer set search_path = public as $fn$
declare
  h        public.player_highlights;
  v_report uuid;
begin
  select * into h from public.player_highlights where id = p_highlight;
  if auth.uid() is null or h.id is null or not app_private.may_see_highlight(p_highlight) then
    raise exception 'That highlight isn''t one you can see.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 10 then
    raise exception 'Say what is wrong, in a sentence.' using errcode = '22023';
  end if;
  if exists (select 1 from public.highlight_reports r where r.highlight_id = h.id and r.reported_by = auth.uid()) then
    raise exception 'You''ve reported this one. The Welfare officer has it.' using errcode = '22023';
  end if;
  insert into public.conduct_reports (academy_id, reported_by, category, involves_child, description)
  values (h.academy_id, auth.uid(), 'concern', true,
          'A player highlight was reported (/highlights/' || h.id::text || '). ' || left(btrim(p_reason), 900))
  returning id into v_report;
  insert into public.highlight_reports (highlight_id, academy_id, report_id, reported_by)
  values (h.id, h.academy_id, v_report, auth.uid());
  return v_report;
end;
$fn$;
revoke all on function public.report_highlight(uuid, text) from public, anon;
grant execute on function public.report_highlight(uuid, text) to authenticated;

-- ------------------------------------------------------------------ the reel
-- Every highlight a player has, oldest first, to play through — behind
-- `reel_on`. Locked, it answers with the count and nothing to play, so the
-- screen can say one calm line.
create or replace function public.player_reel(p_player uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_p public.players;
begin
  select * into v_p from public.players where id = p_player;
  if auth.uid() is null or v_p.id is null
     or not (coalesce(app_private.is_guardian_of(p_player), false)
             or coalesce(app_private.teen_player(auth.uid(), v_p.academy_id) = p_player, false)
             or app_private.coaches_highlight(v_p.academy_id, v_p.team_id)) then
    return jsonb_build_object('none', true);
  end if;
  if not app_private.reel_on(p_player) then
    return jsonb_build_object('locked', true,
      'count', (select count(*) from public.player_highlights h where h.player_id = p_player and h.hidden_at is null));
  end if;
  return jsonb_build_object('locked', false,
    'first_name', coalesce(nullif(v_p.preferred_name, ''), split_part(v_p.full_name, ' ', 1)),
    'highlights', coalesce((select jsonb_agg(app_private.highlight_json(h.id) order by h.created_at)
                              from public.player_highlights h where h.player_id = p_player and h.hidden_at is null), '[]'::jsonb),
    'totals', (select jsonb_object_agg(k.kind, k.n) from (
                 select h.kind, count(*) as n from public.player_highlights h
                  where h.player_id = p_player and h.hidden_at is null group by h.kind) k));
end;
$fn$;
revoke all on function public.player_reel(uuid) from public, anon;
grant execute on function public.player_reel(uuid) to authenticated;
