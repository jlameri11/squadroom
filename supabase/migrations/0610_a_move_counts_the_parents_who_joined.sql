-- 0610. A move counts the parents who joined, not the change in the total.
--
-- `move_players` (0197) reported `guardians_joined` as the number of squad
-- memberships in the club after the move minus the number before. Since 0607
-- a child who moves squad takes the family's place in the OLD squad with
-- them, so a parent who leaves one squad and joins the other netted to 0 and
-- the mover was told nobody joined a chat. Found by test-regrading on
-- 30 Dec 2026.
--
-- It now counts the squad memberships that exist after the move and did not
-- before. Nothing else in the function changes; it is re-created whole
-- because it is defined only in 0197. Same signature, same grants. No table,
-- no policy, no data.

create or replace function public.move_players(p_academy uuid, p_moves jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_check  jsonb;
  v_move   jsonb;
  v_pid    uuid;
  v_tid    uuid;
  v_moved  integer := 0;
  v_left   integer := 0;
  v_before uuid[];
  v_joined integer;
begin
  if not coalesce(app_private.is_academy_staff(p_academy), false) then
    raise exception 'only an admin can move players' using errcode = '42501';
  end if;
  -- The preview's checks are the checks: it raises before anything moves.
  v_check := public.preview_player_moves(p_academy, p_moves);
  select coalesce(array_agg(tm.id), '{}') into v_before from public.team_members tm
    join public.teams t on t.id = tm.team_id where t.academy_id = p_academy;
  for v_move in select * from jsonb_array_elements(p_moves) loop
    v_pid := (v_move ->> 'player_id')::uuid;
    v_tid := nullif(v_move ->> 'team_id', '')::uuid;
    update public.players set team_id = v_tid, updated_at = now()
     where id = v_pid and academy_id = p_academy and team_id is distinct from v_tid;
    if found then
      if v_tid is null then v_left := v_left + 1; else v_moved := v_moved + 1; end if;
    end if;
  end loop;
  select count(*) into v_joined from public.team_members tm
    join public.teams t on t.id = tm.team_id where t.academy_id = p_academy and tm.id <> all (v_before);
  return jsonb_build_object('moved', v_moved, 'left_out', v_left, 'guardians_joined', v_joined, 'preview', v_check);
end;
$fn$;
revoke execute on function public.move_players(uuid, jsonb) from public, anon;
grant execute on function public.move_players(uuid, jsonb) to authenticated;
