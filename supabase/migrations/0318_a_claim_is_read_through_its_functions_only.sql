-- 0318: `entry_claims` (0317) says who may touch it — nobody, directly.
--
-- 0317 enabled row level security on it with no policy and no grant, which
-- already refuses everyone; test-rls 249 (0293) asks every table to SAY so,
-- so that a table with nothing written reads as a decision and not as an
-- oversight. Same words as 0293's server-only tables.
drop policy if exists entry_claims_server_only on public.entry_claims;
create policy entry_claims_server_only on public.entry_claims
  as restrictive for all to anon, authenticated using (false) with check (false);
