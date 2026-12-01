-- 0328: `team_followers` and `follower_pushes` (0327) say who may touch them —
-- nobody, directly.
--
-- 0327 enabled row level security on both with no policy and no grant, which
-- already refuses everyone; test-rls 249 (0293) asks every table to SAY so,
-- so that a table with nothing written reads as a decision and not as an
-- oversight. Same words as 0293's server-only tables and 0318's.
drop policy if exists team_followers_server_only on public.team_followers;
create policy team_followers_server_only on public.team_followers
  as restrictive for all to anon, authenticated using (false) with check (false);

drop policy if exists follower_pushes_server_only on public.follower_pushes;
create policy follower_pushes_server_only on public.follower_pushes
  as restrictive for all to anon, authenticated using (false) with check (false);
