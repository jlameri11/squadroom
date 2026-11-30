-- The simplicity rebuild (Joey, 30 Nov 2026), Part 1.1.
--
-- "Every feature outside the core is switched off by default and lives under
-- More → Add features (one tap to turn on)."
--
-- 0242 stores what an organisation turned OFF (absent = on). The lean app
-- needs the opposite: absent = off, and a row for each feature the
-- organisation ADDED. That is a second, separate list so the app that is
-- live today (which still reads features_off) is untouched while the lean
-- app is built behind its switch. A new club has no rows, and neither do
-- NRIFA or the SPL: all three see the same lean app.
create table if not exists public.academy_extras (
  academy_id uuid not null references public.academies(id) on delete cascade,
  feature    text not null check (feature ~ '^[a-z][a-z0-9_]{1,40}$'),
  added_by   uuid references public.profiles(id) on delete set null,
  added_at   timestamptz not null default now(),
  primary key (academy_id, feature)
);
alter table public.academy_extras enable row level security;
revoke all on public.academy_extras from anon, authenticated;
grant select on public.academy_extras to authenticated;
drop policy if exists academy_extras_select on public.academy_extras;
create policy academy_extras_select on public.academy_extras for select to authenticated
  using ((select app_private.is_academy_member(academy_id)));
-- No insert, update or delete policy: only set_extra writes.

-- What this organisation has added — the screens ask once per organisation.
create or replace function public.extras_on(p_academy uuid)
returns text[]
language sql stable security definer set search_path = public as $fn$
  select case when auth.uid() is not null and app_private.is_academy_member(p_academy)
              then coalesce((select array_agg(x.feature order by x.feature) from public.academy_extras x where x.academy_id = p_academy), '{}')
              else '{}' end;
$fn$;
revoke execute on function public.extras_on(uuid) from public, anon;
grant execute on function public.extras_on(uuid) to authenticated;

-- One tap to add a feature, one to take it away. The people who run the
-- organisation, as for 0242's switches.
create or replace function public.set_extra(p_academy uuid, p_feature text, p_on boolean)
returns boolean
language plpgsql volatile security definer set search_path = public as $fn$
begin
  if auth.uid() is null or not app_private.may_run_club(p_academy, 'club') then
    raise exception 'only the people who run the organisation add its features' using errcode = '42501';
  end if;
  if p_feature !~ '^[a-z][a-z0-9_]{1,40}$' then
    raise exception 'no such feature' using errcode = '22023';
  end if;
  if p_on then
    insert into public.academy_extras (academy_id, feature, added_by)
    values (p_academy, p_feature, auth.uid())
    on conflict (academy_id, feature) do nothing;
  else
    delete from public.academy_extras where academy_id = p_academy and feature = p_feature;
  end if;
  perform app_private.log_activity(p_academy, case when p_on then 'feature.added' else 'feature.removed' end, 'feature', null, p_feature, '{}'::jsonb);
  return p_on;
end;
$fn$;
revoke execute on function public.set_extra(uuid, text, boolean) from public, anon;
grant execute on function public.set_extra(uuid, text, boolean) to authenticated;
