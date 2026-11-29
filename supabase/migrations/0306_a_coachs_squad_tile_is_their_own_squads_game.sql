-- 0306 — the coach's "Squad" tile on Home opened the club's next game,
-- whoever's it was. On a Sunday with three games an hour apart it took a
-- coach to another squad's game, a page with nothing of his on it (the full
-- suite of 29 Nov caught it, an hour after his own game had kicked off).
-- His own squads' next game comes first; another squad's only if he has none.
-- Done as an edit of the function as it stands, so the wording 0305 gave it
-- is kept; the edit must find its place or the migration fails.
do $$
declare
  d text := pg_get_functiondef('public.home_jobs(uuid, text)'::regprocedure);
  a text := 'as e(id uuid, type public.event_type, title text, starts_at timestamptz, cancelled_at timestamptz, my_replies integer, my_children integer, no_reply integer)
     where e.cancelled_at is null and e.type in (''match'', ''tournament'')
     order by e.starts_at, e.id limit 1;';
  b text := 'as e(id uuid, type public.event_type, title text, starts_at timestamptz, cancelled_at timestamptz, my_replies integer, my_children integer, no_reply integer, team_id uuid)
     where e.cancelled_at is null and e.type in (''match'', ''tournament'')
     order by (e.team_id is not null and coalesce(app_private.is_team_member(e.team_id), false)) desc, e.starts_at, e.id limit 1;';
begin
  if position(a in d) = 0 then
    raise exception 'home_jobs: the coach''s squad query is not where 0306 expects it';
  end if;
  execute replace(d, a, b);
end $$;
