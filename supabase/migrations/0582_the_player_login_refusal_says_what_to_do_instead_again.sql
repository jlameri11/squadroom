-- 0570 re-made the refusal of a player's hat and dropped the sentence that
-- tells a coach what to do instead (0215, 0239: "Add the player to the squad
-- under Teams, and invite their parent instead."). A coach who is only told
-- no tries again. The rule is 0570's, unchanged; only the words come back.

create or replace function app_private.refuse_player_accounts()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if 'player' = any (coalesce(new.roles, array[new.role]))
     and not app_private.is_adult_player(new.academy_id, new.profile_id)
     and not exists (
    select 1
      from public.player_logins pl
      join public.players p on p.id = pl.player_id
     where pl.profile_id = new.profile_id
       and pl.status = 'approved'
       and p.academy_id = new.academy_id
       and app_private.is_thirteen(p.dob)
       and app_private.feature_on(p.academy_id, 'player_accounts')
  ) then
    raise exception
      'A player''s own login needs them to be an adult, or 13 or over with a parent''s approval and the club''s player accounts switched on. Add the player to the squad under Teams, and invite their parent instead.'
      using errcode = '42501';
  end if;
  -- A child's account holds the player's hat and no other: never a coach, an admin or a parent.
  if app_private.is_child_account(new.profile_id)
     and exists (select 1 from unnest(coalesce(new.roles, array[new.role])) r where r <> 'player') then
    raise exception 'A player under 18 holds no other role in the club.' using errcode = '42501';
  end if;
  return new;
end;
$fn$;
