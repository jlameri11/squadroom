-- 0573: a hat written through `roles` meets the same refusal as one written
-- through `role`.
--
-- Found by test-people-03 the first time it ran on the shared database. The
-- trigger that refuses a player's membership without an adult record or an
-- approved login (0078, 0215, 0239 — and, since 0570, refuses a child's
-- account any hat but the player's) fired on INSERT and on UPDATE OF role.
-- Since 0237 a membership's hats are the `roles` array, and `role` is kept
-- from it by a trigger: an update that names only `roles` never fired the
-- refusal. So a 14-year-old's account could be given the coach's hat, and
-- any account the player's hat, by writing `roles` — which is what
-- lib/membership.ts `addHat` does. Both columns now fire it. Nothing about
-- what is refused changes.
drop trigger if exists academy_members_adults_only on public.academy_members;
create trigger academy_members_adults_only
  before insert or update of role, roles on public.academy_members
  for each row execute function app_private.refuse_player_accounts();
