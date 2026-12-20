-- 0451: `team_coach_pro` and `team_coach_pro_history` (0450) say who may
-- touch them — nobody, directly.
--
-- 0450 enabled row level security on both with no policy and no grant, which
-- already refuses everyone; test-rls 249 (0293) asks every table to SAY so,
-- so that a table with nothing written reads as a decision and not as an
-- oversight. Same words as 0293's, 0318's and 0328's server-only tables. The
-- club's staff read a team's Coach Pro through `coach_pro` / `coach_pro_state`;
-- the writers are `comp_coach_pro` and `coach_pro_record`.
drop policy if exists team_coach_pro_server_only on public.team_coach_pro;
create policy team_coach_pro_server_only on public.team_coach_pro
  as restrictive for all to anon, authenticated using (false) with check (false);

drop policy if exists team_coach_pro_history_server_only on public.team_coach_pro_history;
create policy team_coach_pro_history_server_only on public.team_coach_pro_history
  as restrictive for all to anon, authenticated using (false) with check (false);
