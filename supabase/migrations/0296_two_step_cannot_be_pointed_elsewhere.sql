-- 0296 — two-step's code goes to the account's mobile or email, and both
-- were the account's own to change with the first factor alone: sign in with
-- a stolen password, set the mobile to your own, ask for the code (security
-- pass, finding A-3). Somebody who must pass two-step and has not, in this
-- session, changes neither. The server (service role) and anybody not asked
-- for two-step are untouched.
create or replace function app_private.two_step_before_contact_change()
returns trigger language plpgsql security definer set search_path = public, app_private as $$
declare v_who uuid := case when tg_table_name = 'profiles' then new.id else new.profile_id end;
begin
  if auth.uid() is null or auth.uid() is distinct from v_who then
    return new;
  end if;
  if tg_table_name = 'profiles' and new.phone is not distinct from old.phone then
    return new;
  end if;
  if tg_table_name = 'account_emails' and tg_op = 'UPDATE' and new.email is not distinct from old.email then
    return new;
  end if;
  if coalesce(public.two_step_needed(), false) then
    raise exception 'pass two-step on this device before changing where its code is sent' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function app_private.two_step_before_contact_change() from public, anon, authenticated;

drop trigger if exists profiles_two_step_before_phone on public.profiles;
create trigger profiles_two_step_before_phone before update of phone on public.profiles
  for each row execute function app_private.two_step_before_contact_change();
drop trigger if exists account_emails_two_step_before_email on public.account_emails;
create trigger account_emails_two_step_before_email before insert or update on public.account_emails
  for each row execute function app_private.two_step_before_contact_change();
