-- 0524: what a family may read of a Coach Pro feature, with Analysis Pro
-- (the master brief of 22 Dec 2026, AGENT 3 b; the lead's word of 29 Dec).
--
-- 0471 (Agent 2: development plans, and after it fitness, training load and
-- the career record) put a family's read behind ONE helper,
-- `app_private.family_may_read(player, feature)`, and said in its own
-- comment: "Analysis Pro bought per child widens it HERE and nowhere else".
-- This is that widening: the child's own family, where the child's team has
-- the feature (as before) — OR the club has the feature switched on and this
-- child has Analysis Pro (`app_private.analysis_pro_for`, 0523). The club's
-- switch still has to be on: a club that never added the feature has
-- nothing to read. Same signature, same grants; nothing else of 0471 changes.
--
-- It is re-created only where it exists: 0471 is another builder's file, and
-- this migration must also replay on a branch that does not have it yet
-- (there, 0471 arrives with its own body and this file is replayed after it).

do $do$
begin
  if to_regprocedure('app_private.family_may_read(uuid, text)') is null then
    return;
  end if;
  execute $sql$
    create or replace function app_private.family_may_read(p_player uuid, p_feature text)
    returns boolean
    language plpgsql stable security definer set search_path = public as $fn$
    declare
      v_team uuid;
      v_academy uuid;
    begin
      if auth.uid() is null or not coalesce(app_private.is_guardian_of(p_player), false) then
        return false;
      end if;
      select pl.team_id, pl.academy_id into v_team, v_academy from public.players pl where pl.id = p_player;
      -- The child's team has the feature (the club's switch and Coach Pro) …
      if coalesce(app_private.pro_feature_on(v_team, p_feature), false) then
        return true;
      end if;
      -- … or the club has it switched on and THIS child has Analysis Pro (0523).
      return coalesce(app_private.feature_on(v_academy, p_feature), false)
         and coalesce(app_private.analysis_pro_for(p_player), false);
    end;
    $fn$;
  $sql$;
  revoke execute on function app_private.family_may_read(uuid, text) from public, anon;
  grant execute on function app_private.family_may_read(uuid, text) to authenticated;
end
$do$;
