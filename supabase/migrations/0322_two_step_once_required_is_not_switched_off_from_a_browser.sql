-- Two-step, once a club requires it, "cannot be turned off" (0231) — but the
-- club's own row is the owner's to update (academies_update), and nothing
-- stopped that update saying two_step_required = false (found 1 Dec 2026
-- while 0324 was written). The same guard as 0324's: a write from a browser
-- (authenticated / anon) cannot take the requirement away, and a club made
-- from a browser starts with it. The functions that turn it on (definer) and
-- a script (service role) are untouched; turning it ON is still allowed.
create or replace function app_private.keep_two_step_required()
returns trigger
language plpgsql set search_path = public as $fn$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.two_step_required := true;
    elsif old.two_step_required and not new.two_step_required then
      new.two_step_required := true;
    end if;
  end if;
  return new;
end;
$fn$;
revoke all on function app_private.keep_two_step_required() from public, anon, authenticated;
drop trigger if exists academies_keep_two_step_required on public.academies;
create trigger academies_keep_two_step_required
  before insert or update of two_step_required on public.academies
  for each row execute function app_private.keep_two_step_required();
