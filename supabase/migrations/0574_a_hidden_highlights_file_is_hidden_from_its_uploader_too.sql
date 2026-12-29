-- 0574: a hidden highlight's FILE is hidden from the family that uploaded it,
-- and a coach who removes a highlight can take its file away.
--
-- Found by test-people-04 the first time it ran on the shared database. Two
-- faults in 0580's storage policies, one cause each:
--
--   · "An upload is read back by whoever made it, before its row exists" was
--     written as `not exists (select … from player_highlights)` INSIDE the
--     policy — and a query inside a policy runs as the reader, under the
--     reader's own row policy. A family cannot see the row of a clip their
--     coach hid, so to them "no row exists", and the file read through. The
--     question is now asked by a definer helper, which sees the row.
--   · Storage deletes an object only if the caller may also SELECT it. A
--     coach removing a clip deletes the row first, after which nothing let
--     the coach see the file, so the delete quietly did nothing and the file
--     stayed. The squad's staff may now read any file in their own players'
--     folders (they may already watch every highlight of theirs).
create or replace function app_private.highlight_file_claimed(p_name text)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select exists (select 1 from public.player_highlights h where h.storage_path = p_name);
$fn$;
revoke all on function app_private.highlight_file_claimed(text) from public, anon;
grant execute on function app_private.highlight_file_claimed(text) to authenticated;

create or replace function app_private.staff_of_highlight_file(p_name text)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select exists (select 1 from public.players p
                  where p.id = app_private.highlight_file_player(p_name)
                    and app_private.coaches_highlight(p.academy_id, p.team_id));
$fn$;
revoke all on function app_private.staff_of_highlight_file(text) from public, anon;
grant execute on function app_private.staff_of_highlight_file(text) to authenticated;

drop policy if exists player_highlights_file_read on storage.objects;
create policy player_highlights_file_read on storage.objects for select to authenticated
  using (bucket_id = 'player-highlights'
         and (app_private.may_see_highlight_file(name)
              or app_private.staff_of_highlight_file(name)
              -- an upload is read back by whoever made it, only until a highlight is made of it
              or (coalesce(owner::text, owner_id) = (select auth.uid())::text and not app_private.highlight_file_claimed(name))));

drop policy if exists player_highlights_file_delete on storage.objects;
create policy player_highlights_file_delete on storage.objects for delete to authenticated
  using (bucket_id = 'player-highlights'
         and ((coalesce(owner::text, owner_id) = (select auth.uid())::text and not app_private.highlight_file_claimed(name))
              or app_private.staff_of_highlight_file(name)));
