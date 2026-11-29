-- 0297 — 0296's guard named `new.id` and `new.profile_id` in one expression;
-- PL/pgSQL checks both against whichever table fired it, so the insert into
-- account_emails failed outright ("record new has no field id"). Minutes old
-- on dev; test-rls caught it. Read through jsonb, which has no such opinion.
create or replace function app_private.two_step_before_contact_change()
returns trigger language plpgsql security definer set search_path = public, app_private as $$
declare
  j_new jsonb := to_jsonb(new);
  j_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  v_who uuid := coalesce(j_new ->> 'profile_id', j_new ->> 'id')::uuid;
  v_col text := case when tg_table_name = 'profiles' then 'phone' else 'email' end;
begin
  if auth.uid() is null or auth.uid() is distinct from v_who then
    return new;
  end if;
  if tg_op = 'UPDATE' and (j_new ->> v_col) is not distinct from (j_old ->> v_col) then
    return new;
  end if;
  if coalesce(public.two_step_needed(), false) then
    raise exception 'pass two-step on this device before changing where its code is sent' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function app_private.two_step_before_contact_change() from public, anon, authenticated;
