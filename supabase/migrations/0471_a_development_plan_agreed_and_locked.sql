-- 0471 — Individual Development Plans (hiro item 31; Joey, 20 Dec 2026).
--
-- "Individual Development Plans: versioned, locked when agreed, visible to
--  the family."
--
-- BUILT ON 0196, not beside it. A child's development already lives on the
-- card: the coach's private notes and shared reports (`player_reports`) and
-- clips. A plan adds goals to that:
--
--   development_plans   one row a VERSION: goals (each with a measure and a
--                       target date), a review date, the coach's comment and
--                       the family's and the player's. Drafted by the coach,
--                       shared, and when the family agrees (and the player
--                       too, where a 13+ player has their own login) it
--                       LOCKS: a trigger refuses any change to an agreed
--                       version. A change is the next version; every version
--                       is kept.
--   player_reports      a plan's REVIEWS are reports (kind 'report', shared
--                       with the family) carrying `plan_id`, each goal's
--                       progress and the next review date. So progress shows
--                       where reports always have, and a coach's private
--                       thoughts about a plan stay what they were: a note
--                       (kind 'note'), which no family ever reads.
--
-- WHO READS. Staff: whoever may write about the child (0196's
-- `may_develop`) with the club's switch `idp` AND the team's Coach Pro.
-- A FAMILY'S READ GOES THROUGH ONE HELPER, `app_private.family_may_read
-- (player, feature)`: the child's own family, where the child's team has the
-- feature. It is the one place "or this child has Analysis Pro" is added
-- when a parent can buy it per child. A family reads a version once it is
-- shared — never a draft.

select app_private.add_notification_kinds(array['development_plan']);

-- ---------------------------------------------------------------------------
-- 1. The one helper for what a family may read of a Coach Pro feature.
-- ---------------------------------------------------------------------------
create or replace function app_private.family_may_read(p_player uuid, p_feature text)
returns boolean
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_team uuid;
begin
  if auth.uid() is null or not coalesce(app_private.is_guardian_of(p_player), false) then
    return false;
  end if;
  select pl.team_id into v_team from public.players pl where pl.id = p_player;
  -- Today: the child's team has the feature (the club's switch and Coach Pro).
  -- Analysis Pro bought per child widens it HERE and nowhere else.
  return coalesce(app_private.pro_feature_on(v_team, p_feature), false);
end;
$fn$;
revoke execute on function app_private.family_may_read(uuid, text) from public, anon;
grant execute on function app_private.family_may_read(uuid, text) to authenticated;

-- Staff's side of the same question.
create or replace function app_private.staff_may_develop(p_player uuid, p_feature text)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select auth.uid() is not null and coalesce(app_private.may_develop(p_player), false)
         and coalesce((select app_private.pro_feature_on(pl.team_id, p_feature) from public.players pl where pl.id = p_player), false);
$fn$;
revoke execute on function app_private.staff_may_develop(uuid, text) from public, anon;
grant execute on function app_private.staff_may_develop(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. The plan, a row a version.
-- ---------------------------------------------------------------------------
create table if not exists public.development_plans (
  id               uuid primary key default gen_random_uuid(),
  academy_id       uuid not null references public.academies(id) on delete cascade,
  player_id        uuid not null,
  version          integer not null check (version >= 1),
  status           text not null default 'draft' check (status in ('draft', 'shared', 'agreed', 'superseded')),
  -- [{ "id": "g1", "goal": "…", "measure": "…", "target_on": "2027-03-01" }]
  goals            jsonb not null default '[]'::jsonb check (jsonb_typeof(goals) = 'array'),
  review_on        date,
  coach_comment    text check (coach_comment is null or char_length(coach_comment) <= 1000),
  family_comment   text check (family_comment is null or char_length(family_comment) <= 1000),
  player_comment   text check (player_comment is null or char_length(player_comment) <= 1000),
  shared_at        timestamptz,
  shared_by        uuid references public.profiles(id) on delete set null,
  family_agreed_at timestamptz,
  family_agreed_by uuid references public.profiles(id) on delete set null,
  player_agreed_at timestamptz,
  agreed_at        timestamptz,
  created_by       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (player_id, version),
  unique (id, academy_id),
  foreign key (player_id, academy_id) references public.players(id, academy_id) on delete cascade
);
create index if not exists development_plans_player_idx on public.development_plans (player_id, version desc);

alter table public.development_plans enable row level security;
revoke all on public.development_plans from anon, authenticated;
drop policy if exists development_plans_functions_only on public.development_plans;
create policy development_plans_functions_only on public.development_plans
  as restrictive for all to anon, authenticated using (false) with check (false);

-- Locked when agreed. The only thing that may ever happen to an agreed
-- version is being superseded by the next one.
create or replace function app_private.development_plan_is_locked()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if tg_op = 'DELETE' then
    -- A child or a club being removed takes its plans with it (a cascade),
    -- and the service role erases on request. Nobody else deletes a version
    -- that was agreed.
    if old.status in ('agreed', 'superseded') and pg_trigger_depth() < 2
       and coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '') <> 'service_role' then
      raise exception 'an agreed plan is kept: a change is the next version' using errcode = '22023';
    end if;
    return old;
  end if;
  if old.status = 'superseded'
     or (old.status = 'agreed' and not (
           new.status = 'superseded'
           and new.goals = old.goals and new.review_on is not distinct from old.review_on
           and new.coach_comment is not distinct from old.coach_comment and new.family_comment is not distinct from old.family_comment
           and new.player_comment is not distinct from old.player_comment and new.version = old.version and new.player_id = old.player_id
           and new.agreed_at is not distinct from old.agreed_at and new.family_agreed_at is not distinct from old.family_agreed_at
           and new.family_agreed_by is not distinct from old.family_agreed_by and new.player_agreed_at is not distinct from old.player_agreed_at)) then
    raise exception 'an agreed plan is locked: a change is the next version' using errcode = '22023';
  end if;
  return new;
end;
$fn$;
revoke execute on function app_private.development_plan_is_locked() from public, anon, authenticated;
drop trigger if exists development_plans_locked on public.development_plans;
create trigger development_plans_locked
  before update or delete on public.development_plans
  for each row execute function app_private.development_plan_is_locked();

-- A review of a plan is a report (0196): shared with the family, with each
-- goal's progress and the next review date.
alter table public.player_reports
  add column if not exists plan_id uuid references public.development_plans(id) on delete set null,
  add column if not exists goal_progress jsonb check (goal_progress is null or jsonb_typeof(goal_progress) = 'object'),
  add column if not exists next_review_on date;
create index if not exists player_reports_plan_idx on public.player_reports (plan_id) where plan_id is not null;

-- ---------------------------------------------------------------------------
-- 3. Reading.
-- ---------------------------------------------------------------------------
create or replace function app_private.development_plan_json(p public.development_plans)
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object(
    'id', p.id, 'version', p.version, 'status', p.status, 'goals', p.goals, 'review_on', p.review_on,
    'coach_comment', p.coach_comment, 'family_comment', p.family_comment, 'player_comment', p.player_comment,
    'shared_at', p.shared_at, 'family_agreed_at', p.family_agreed_at, 'player_agreed_at', p.player_agreed_at, 'agreed_at', p.agreed_at,
    'coach', (select pr.full_name from public.profiles pr where pr.id = coalesce(p.shared_by, p.created_by)),
    'updated_at', p.updated_at,
    -- Each goal's latest progress, and the next review, from the plan's reviews.
    'progress', coalesce((
      select jsonb_object_agg(g.key, g.value)
        from (select distinct on (kv.key) kv.key, kv.value
                from public.player_reports r, jsonb_each(r.goal_progress) kv
               where r.plan_id = p.id and r.kind = 'report' and r.shared_with_family
               order by kv.key, r.created_at desc) g), '{}'::jsonb),
    'next_review_on', coalesce((select r.next_review_on from public.player_reports r
                                 where r.plan_id = p.id and r.kind = 'report' and r.next_review_on is not null
                                 order by r.created_at desc limit 1), p.review_on),
    'reviews', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'body', r.body, 'at', r.created_at, 'progress', r.goal_progress,
                                          'by', (select pr.full_name from public.profiles pr where pr.id = r.author_id)) order by r.created_at desc)
        from public.player_reports r where r.plan_id = p.id and r.kind = 'report' and r.shared_with_family), '[]'::jsonb));
$fn$;
revoke execute on function app_private.development_plan_json(public.development_plans) from public, anon, authenticated;

-- Does this child have a login of their own that is not an adult's? (0215: 13 and over, approved by a guardian.)
create or replace function app_private.player_has_own_login(p_player uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select exists (select 1 from public.players pl
                  where pl.id = p_player and pl.profile_id is not null
                    and exists (select 1 from public.player_guardians pg where pg.player_id = pl.id));
$fn$;
revoke execute on function app_private.player_has_own_login(uuid) from public, anon, authenticated;

create or replace function public.development_plans(p_player uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_staff  boolean;
  v_family boolean;
  v_self   boolean;
begin
  v_staff := app_private.staff_may_develop(p_player, 'idp');
  v_family := app_private.family_may_read(p_player, 'idp');
  if not (coalesce(v_staff, false) or coalesce(v_family, false)) then
    raise exception 'that player''s development plan is not yours to see' using errcode = '42501';
  end if;
  v_self := exists (select 1 from public.players pl where pl.id = p_player and pl.profile_id = auth.uid());
  return jsonb_build_object(
    'can_write', v_staff, 'is_family', v_family and not v_staff, 'is_player', v_self,
    'player_agrees', app_private.player_has_own_login(p_player),
    'first', (select coalesce(nullif(btrim(pl.preferred_name), ''), split_part(pl.full_name, ' ', 1)) from public.players pl where pl.id = p_player),
    -- The plan in force: the latest agreed version.
    'current', (select app_private.development_plan_json(p) from public.development_plans p
                 where p.player_id = p_player and p.status = 'agreed' order by p.version desc limit 1),
    -- Shared and waiting for the family (and the player).
    'waiting', (select app_private.development_plan_json(p) from public.development_plans p
                 where p.player_id = p_player and p.status = 'shared' order by p.version desc limit 1),
    -- The coach's draft: never a family's to read.
    'draft', case when v_staff then (select app_private.development_plan_json(p) from public.development_plans p
                 where p.player_id = p_player and p.status = 'draft' order by p.version desc limit 1) end,
    'history', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'version', p.version, 'agreed_at', p.agreed_at, 'goals', p.goals,
                                          'coach_comment', p.coach_comment, 'family_comment', p.family_comment, 'player_comment', p.player_comment) order by p.version desc)
        from public.development_plans p where p.player_id = p_player and p.status = 'superseded'), '[]'::jsonb));
end;
$fn$;
revoke execute on function public.development_plans(uuid) from public, anon;
grant execute on function public.development_plans(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. The coach drafts, shares, reviews.
-- ---------------------------------------------------------------------------
-- p_data: { goals: [{ id?, goal, measure?, target_on? }], review_on?, coach_comment? }
create or replace function public.save_development_plan(p_player uuid, p_data jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_acad  uuid;
  p       public.development_plans;
  v_goals jsonb := '[]'::jsonb;
  v_g     jsonb;
  v_i     integer := 0;
  v_text  text;
  v_next  integer;
begin
  if not coalesce(app_private.staff_may_develop(p_player, 'idp'), false) then
    raise exception 'only the player''s coach writes a development plan' using errcode = '42501';
  end if;
  select academy_id into v_acad from public.players where id = p_player;
  if jsonb_typeof(coalesce(p_data -> 'goals', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_data -> 'goals', '[]'::jsonb)) > 8 then
    raise exception 'a plan has up to eight goals' using errcode = '22023';
  end if;
  for v_g in select * from jsonb_array_elements(coalesce(p_data -> 'goals', '[]'::jsonb)) loop
    v_text := left(btrim(coalesce(v_g ->> 'goal', '')), 200);
    if v_text = '' then continue; end if;
    v_i := v_i + 1;
    v_goals := v_goals || jsonb_build_object(
      'id', coalesce(nullif(v_g ->> 'id', ''), 'g' || v_i || '-' || substr(md5(v_text || clock_timestamp()::text), 1, 6)),
      'goal', v_text,
      'measure', nullif(left(btrim(coalesce(v_g ->> 'measure', '')), 200), ''),
      'target_on', nullif(v_g ->> 'target_on', '')::date);
  end loop;
  if jsonb_array_length(v_goals) = 0 then
    raise exception 'a plan needs at least one goal' using errcode = '22023';
  end if;

  -- The version being worked on: a draft, or one shared and not yet agreed
  -- (changing it takes it back to a draft: the family agrees to what they read).
  select * into p from public.development_plans
   where player_id = p_player and status in ('draft', 'shared') order by version desc limit 1 for update;
  if p.id is null then
    select coalesce(max(version), 0) + 1 into v_next from public.development_plans where player_id = p_player;
    insert into public.development_plans (academy_id, player_id, version, goals, review_on, coach_comment, created_by)
    values (v_acad, p_player, v_next, v_goals, nullif(p_data ->> 'review_on', '')::date,
            nullif(left(btrim(coalesce(p_data ->> 'coach_comment', '')), 1000), ''), auth.uid())
    returning * into p;
  else
    update public.development_plans
       set goals = v_goals, review_on = nullif(p_data ->> 'review_on', '')::date,
           coach_comment = nullif(left(btrim(coalesce(p_data ->> 'coach_comment', '')), 1000), ''),
           status = 'draft', shared_at = null, family_agreed_at = null, family_agreed_by = null, player_agreed_at = null, updated_at = now()
     where id = p.id returning * into p;
  end if;
  return app_private.development_plan_json(p);
end;
$fn$;
revoke execute on function public.save_development_plan(uuid, jsonb) from public, anon;
grant execute on function public.save_development_plan(uuid, jsonb) to authenticated;

create or replace function public.share_development_plan(p_plan uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  p public.development_plans;
begin
  select * into p from public.development_plans where id = p_plan;
  if p.id is null or not coalesce(app_private.staff_may_develop(p.player_id, 'idp'), false) then
    raise exception 'only the player''s coach shares a development plan' using errcode = '42501';
  end if;
  if p.status <> 'draft' then
    raise exception 'that version is already shared' using errcode = '22023';
  end if;
  update public.development_plans set status = 'shared', shared_at = now(), shared_by = auth.uid(), updated_at = now()
   where id = p.id returning * into p;
  -- The family is asked to read and agree. No child is named.
  insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, dedupe_key)
  select p.academy_id, who, 'development_plan', 'A development plan to read and agree',
         'The coach has shared a development plan for your child. Open their card to read the goals and agree, or ask for a change.',
         '/card/' || p.player_id || '#plan', jsonb_build_object('player_id', p.player_id, 'plan_id', p.id),
         'plan-shared:' || p.id || ':' || p.shared_at || ':' || who
    from app_private.lineup_recipients(p.player_id) who
   where who is distinct from auth.uid()
  on conflict (dedupe_key) do nothing;
  return app_private.development_plan_json(p);
end;
$fn$;
revoke execute on function public.share_development_plan(uuid) from public, anon;
grant execute on function public.share_development_plan(uuid) to authenticated;

create or replace function public.discard_development_plan(p_plan uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  p public.development_plans;
begin
  select * into p from public.development_plans where id = p_plan;
  if p.id is null or not coalesce(app_private.staff_may_develop(p.player_id, 'idp'), false) then
    raise exception 'only the player''s coach discards a draft' using errcode = '42501';
  end if;
  if p.status not in ('draft', 'shared') then
    raise exception 'an agreed plan is kept: a change is the next version' using errcode = '22023';
  end if;
  delete from public.development_plans where id = p.id;
  return jsonb_build_object('ok', true);
end;
$fn$;
revoke execute on function public.discard_development_plan(uuid) from public, anon;
grant execute on function public.discard_development_plan(uuid) to authenticated;

-- A review of the agreed plan: words for the family, each goal's progress,
-- the next review date. Kept as a shared report (0196).
create or replace function public.review_development_plan(p_plan uuid, p_body text, p_progress jsonb default '{}'::jsonb, p_next_review date default null)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  p      public.development_plans;
  v_body text := left(btrim(coalesce(p_body, '')), 2000);
  v_prog jsonb := '{}'::jsonb;
  kv     record;
begin
  select * into p from public.development_plans where id = p_plan;
  if p.id is null or not coalesce(app_private.staff_may_develop(p.player_id, 'idp'), false) then
    raise exception 'only the player''s coach reviews a development plan' using errcode = '42501';
  end if;
  if p.status <> 'agreed' then
    raise exception 'a review is of the agreed plan' using errcode = '22023';
  end if;
  if v_body = '' then
    raise exception 'say how it is going' using errcode = '22023';
  end if;
  for kv in select key, value #>> '{}' as v from jsonb_each(coalesce(p_progress, '{}'::jsonb)) loop
    if kv.v not in ('not_started', 'under_way', 'done') or not exists (select 1 from jsonb_array_elements(p.goals) g where g ->> 'id' = kv.key) then
      raise exception 'progress is not started, under way or done, on a goal of this plan' using errcode = '22023';
    end if;
    v_prog := v_prog || jsonb_build_object(kv.key, kv.v);
  end loop;
  insert into public.player_reports (academy_id, player_id, author_id, kind, term, body, shared_with_family, published_at, plan_id, goal_progress, next_review_on)
  values (p.academy_id, p.player_id, auth.uid(), 'report', 'Plan review', v_body, true, now(), p.id, v_prog, p_next_review);
  insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, dedupe_key)
  select p.academy_id, who, 'development_plan', 'A review of the development plan',
         'The coach has written how the plan is going. Open your child''s card to read it.',
         '/card/' || p.player_id || '#plan', jsonb_build_object('player_id', p.player_id, 'plan_id', p.id),
         'plan-review:' || p.id || ':' || now() || ':' || who
    from app_private.lineup_recipients(p.player_id) who
   where who is distinct from auth.uid()
  on conflict (dedupe_key) do nothing;
  return app_private.development_plan_json(p);
end;
$fn$;
revoke execute on function public.review_development_plan(uuid, text, jsonb, date) from public, anon;
grant execute on function public.review_development_plan(uuid, text, jsonb, date) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. The family (and the player) answer: agree, or say what to change.
-- ---------------------------------------------------------------------------
create or replace function public.answer_development_plan(p_plan uuid, p_agree boolean, p_comment text default null)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  p         public.development_plans;
  v_self    boolean;
  v_minor   boolean;
  v_comment text := nullif(left(btrim(coalesce(p_comment, '')), 1000), '');
  v_locked  boolean := false;
begin
  select * into p from public.development_plans where id = p_plan;
  if p.id is null or not coalesce(app_private.family_may_read(p.player_id, 'idp'), false) then
    raise exception 'that player''s development plan is not yours to answer' using errcode = '42501';
  end if;
  if p.status <> 'shared' then
    raise exception '%', case when p.status in ('agreed', 'superseded') then 'that version is already agreed and locked' else 'that plan has not been shared yet' end using errcode = '22023';
  end if;
  v_self := exists (select 1 from public.players pl where pl.id = p.player_id and pl.profile_id = auth.uid());
  -- A player with a login AND a guardian is a 13–17 year old: both agree.
  v_minor := app_private.player_has_own_login(p.player_id);

  if not coalesce(p_agree, false) then
    if v_comment is null then
      raise exception 'say what you would like changed' using errcode = '22023';
    end if;
    if v_self and v_minor then
      update public.development_plans set player_comment = v_comment, player_agreed_at = null, updated_at = now() where id = p.id returning * into p;
    else
      update public.development_plans set family_comment = v_comment, family_agreed_at = null, family_agreed_by = null, updated_at = now() where id = p.id returning * into p;
    end if;
  elsif v_self and v_minor then
    update public.development_plans
       set player_agreed_at = now(), player_comment = coalesce(v_comment, player_comment), updated_at = now()
     where id = p.id returning * into p;
  else
    update public.development_plans
       set family_agreed_at = now(), family_agreed_by = auth.uid(), family_comment = coalesce(v_comment, family_comment), updated_at = now()
     where id = p.id returning * into p;
  end if;

  -- Agreed by the family, and by the player where they have their own login: it locks.
  if p.family_agreed_at is not null and (not v_minor or p.player_agreed_at is not null) then
    update public.development_plans set status = 'superseded' where player_id = p.player_id and status = 'agreed';
    update public.development_plans set status = 'agreed', agreed_at = now(), updated_at = now() where id = p.id returning * into p;
    v_locked := true;
  end if;

  -- The coach who shared it hears, either way. No child is named.
  if p.shared_by is not null and p.shared_by <> auth.uid() then
    insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, dedupe_key)
    values (p.academy_id, p.shared_by, 'development_plan',
            case when v_locked then 'A development plan was agreed' when coalesce(p_agree, false) then 'A development plan: one of two has agreed' else 'A family asked for a change to a development plan' end,
            case when v_locked then 'It is locked now. A change makes the next version.' when coalesce(p_agree, false) then 'It locks when the other has agreed too.' else 'Open the player''s card to read what they said.' end,
            '/card/' || p.player_id || '#plan', jsonb_build_object('player_id', p.player_id, 'plan_id', p.id),
            'plan-answer:' || p.id || ':' || now() || ':' || auth.uid())
    on conflict (dedupe_key) do nothing;
  end if;
  return app_private.development_plan_json(p) || jsonb_build_object('locked', v_locked);
end;
$fn$;
revoke execute on function public.answer_development_plan(uuid, boolean, text) from public, anon;
grant execute on function public.answer_development_plan(uuid, boolean, text) to authenticated;
