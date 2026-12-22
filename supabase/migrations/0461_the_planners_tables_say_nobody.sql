-- 0461 — the line-up planner's three tables say who may touch them: nobody
-- (hiro item 27).
--
-- 0459 left them with row-level security on and no policy, which already
-- lets no browser in. test-rls 249 (0293) asks every table to SAY so: a
-- table with no policy reads as one somebody forgot. So each gets the
-- policy that says it — nobody, for anything — as 0328 and 0451 did. A
-- plan, a private reason and the words sent to a family are reached only
-- through the functions of 0459 and 0460.

drop policy if exists lineup_plans_functions_only on public.lineup_plans;
create policy lineup_plans_functions_only on public.lineup_plans
  as restrictive for all to anon, authenticated using (false) with check (false);

drop policy if exists lineup_plan_players_functions_only on public.lineup_plan_players;
create policy lineup_plan_players_functions_only on public.lineup_plan_players
  as restrictive for all to anon, authenticated using (false) with check (false);

drop policy if exists lineup_family_notes_functions_only on public.lineup_family_notes;
create policy lineup_family_notes_functions_only on public.lineup_family_notes
  as restrictive for all to anon, authenticated using (false) with check (false);
