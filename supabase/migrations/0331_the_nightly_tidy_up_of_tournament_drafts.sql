-- 0331 — the nightly tidy-up of tournament drafts (Joey, 1 Dec 2026):
-- "Nightly tidy-up removes unpublished drafts untouched for 14 days."
--
-- A wizard's draft that nobody published is a competition row with its
-- divisions and team names and nothing else — no public address (0330), no
-- game. Left alone for fourteen days it is removed, and its entries and
-- divisions go with it (they cascade from the competition, as they do when
-- the organiser taps "Start again").
--
-- What may be removed is said ONCE, in wizard_drafts_to_sweep, and it is
-- narrow on purpose:
--   * made by the wizard                 wizard_draft is not null
--   * never published                    no published_at in the draft, none on
--                                        the competition, no public address
--   * nothing was ever played or drawn   not one fixture (so no result)
--   * not a closed season                (0279 keeps those for good)
--   * last touched over 14 days ago      wizard_touched_at, which every save,
--                                        preview and publish sets (0330)
-- A competition made any other way is never looked at. The function that
-- removes is the function that lists, so a dry run is exactly the next run:
--   select * from app_private.wizard_drafts_to_sweep();
--
-- Both live in app_private and nobody but the database's own job may call
-- them. This migration schedules nothing; 0332 does.

create or replace function app_private.wizard_drafts_to_sweep(p_now timestamptz default now())
returns table (id uuid, name text, organiser_id uuid, wizard_touched_at timestamptz)
language sql stable security definer set search_path = public as $fn$
  select c.id, c.name, c.organiser_id, c.wizard_touched_at
    from public.competitions c
   where c.wizard_draft is not null
     and not (c.wizard_draft ? 'published_at')
     and c.published_at is null
     and c.public_slug is null
     and c.status is distinct from 'ended'
     and c.wizard_touched_at < p_now - interval '14 days'
     and not exists (select 1 from public.fixtures f where f.competition_id = c.id)
   order by c.wizard_touched_at;
$fn$;
revoke execute on function app_private.wizard_drafts_to_sweep(timestamptz) from public, anon, authenticated;

create or replace function app_private.sweep_wizard_drafts()
returns integer
language plpgsql security definer set search_path = public as $fn$
declare
  v_n integer;
begin
  delete from public.competitions c
   where c.id in (select s.id from app_private.wizard_drafts_to_sweep() s);
  get diagnostics v_n = row_count;
  return v_n;
end;
$fn$;
revoke execute on function app_private.sweep_wizard_drafts() from public, anon, authenticated;
