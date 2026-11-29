-- 0304 — "Going to all training" (Joey's usability pass, 29 Nov 2026).
--
-- A parent's Fixtures was a column of thirty orange "To answer" pills, most
-- of them the same Tuesday and Thursday session, each a page to open and a
-- button to press. One tap per child now says yes to every training session
-- that child has scheduled and has not been answered for; each session is
-- still changed on its own page, as before.
--
-- Two functions:
--   · my_training      what the Fixtures list needs to draw it: each child of
--                      the caller, how many sessions are left to answer and
--                      when the term ends; and, per upcoming event, the
--                      first names of the caller's children it is for — so
--                      two children in one squad read as two names, not the
--                      squad's name twice.
--   · answer_all_training   the tap. Definer, and it names its caller: only
--                      a guardian (or an adult player themself, 0239) may
--                      answer, only for sessions they can read, never one
--                      that is called off, never over an answer anyone has
--                      already given for the child. The row is the caller's
--                      own, so the rules on event_rsvps still run (a banned
--                      person, an overdue fee where the club gates on it) and
--                      the caller can change or remove each one afterwards.
--
-- "Until the end of term": training is laid down by event_series, which
-- carries ends_on; the sessions are real events up to that day and none
-- after it, so "every scheduled session" IS the term. term_ends is the
-- latest ends_on among the child's sessions' series (null when none came
-- from a series, and the screen then says "all scheduled training").

create or replace function public.my_training(p_academy uuid default null, p_days integer default 60)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_me      uuid := auth.uid();
  v_academy uuid;
begin
  if v_me is null then
    return null;
  end if;
  v_academy := app_private.my_academy(p_academy);
  if v_academy is null then
    return null;
  end if;

  return (
    with kids as (
      select pl.id, pl.team_id, t.name as team_name,
             coalesce(nullif(btrim(pl.preferred_name), ''), split_part(pl.full_name, ' ', 1)) as first
        from public.players pl
        left join public.teams t on t.id = pl.team_id
       where pl.academy_id = v_academy
         and (pl.profile_id = v_me
              or exists (select 1 from public.player_guardians pg where pg.player_id = pl.id and pg.profile_id = v_me))
    )
    select jsonb_build_object(
      'children', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', k.id, 'name', k.first, 'team_id', k.team_id, 'team_name', k.team_name,
                 'sessions', tr.sessions, 'left', tr.unanswered,
                 'term_ends', tr.term_ends, 'last_on', tr.last_on)
               order by k.first, k.id)
          from kids k
          cross join lateral (
            select count(*)::integer as sessions,
                   (count(*) filter (where not exists (
                      select 1 from public.event_rsvps r where r.event_id = e.id and r.player_id = k.id)))::integer as unanswered,
                   max(s.ends_on) as term_ends,
                   max((e.starts_at at time zone coalesce(a.timezone, 'Australia/Sydney'))::date) as last_on
              from public.events e
              join public.academies a on a.id = e.academy_id
              left join public.event_series s on s.id = e.series_id
             where e.academy_id = v_academy
               and e.type = 'training'
               and e.cancelled_at is null
               and e.starts_at > now()
               and e.private_to is null
               and (e.team_id is null or e.team_id = k.team_id)
          ) tr
      ), '[]'::jsonb),
      'events', coalesce((
        select jsonb_object_agg(x.id, x.names)
          from (
            select e.id, jsonb_agg(k.first order by k.first, k.id) as names
              from public.events e
              join kids k on (e.team_id is null or e.team_id = k.team_id)
             where e.academy_id = v_academy
               and e.starts_at >= now() - interval '3 hours'
               and e.starts_at <  now() + (p_days || ' days')::interval
               and (e.private_to is null or e.private_to = v_me)
             group by e.id
          ) x
      ), '{}'::jsonb)
    )
  );
end;
$fn$;
revoke execute on function public.my_training(uuid, integer) from public, anon;
grant execute on function public.my_training(uuid, integer) to authenticated;

create or replace function public.answer_all_training(p_player uuid)
returns jsonb
language plpgsql security definer set search_path = public as $fn$
declare
  v_me      uuid := auth.uid();
  v_academy uuid;
  v_team    uuid;
  v_ids     uuid[];
begin
  if v_me is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if p_player is null or not app_private.is_guardian_of(p_player) then
    raise exception 'You can only answer for your own child.' using errcode = '42501';
  end if;
  select pl.academy_id, pl.team_id into v_academy, v_team from public.players pl where pl.id = p_player;

  with ins as (
    insert into public.event_rsvps (academy_id, event_id, profile_id, player_id, status)
    select e.academy_id, e.id, v_me, p_player, 'yes'
      from public.events e
     where e.academy_id = v_academy
       and e.type = 'training'
       and e.cancelled_at is null
       and e.starts_at > now()
       and e.private_to is null
       and (e.team_id is null or e.team_id = v_team)
       and app_private.can_read_event(e.id)
       -- Never over an answer somebody has already given for this child —
       -- an "out" for the week of the school camp stays an out.
       and not exists (select 1 from public.event_rsvps r where r.event_id = e.id and r.player_id = p_player)
    on conflict (event_id, profile_id, player_id) do nothing
    returning event_id
  )
  select array_agg(event_id) into v_ids from ins;

  return jsonb_build_object(
    'count', coalesce(cardinality(v_ids), 0),
    'event_ids', coalesce(to_jsonb(v_ids), '[]'::jsonb)
  );
end;
$fn$;
revoke execute on function public.answer_all_training(uuid) from public, anon;
grant execute on function public.answer_all_training(uuid) to authenticated;
