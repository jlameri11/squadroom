-- 0572: 0570's small age helper keeps a fixed search path, like every
-- function of ours (0293; test-rls 247 found it the first time 0570 met the
-- shared database). Nothing about what it answers changes.
create or replace function app_private.is_under_eighteen(p_dob date)
returns boolean
language sql stable set search_path = public as $$
  select p_dob is null or p_dob > (current_date - interval '18 years')::date;
$$;
