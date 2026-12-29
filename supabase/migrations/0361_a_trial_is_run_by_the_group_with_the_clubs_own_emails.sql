-- 0361: a trial is run by the group, with the club's own emails.
--
-- hiro item 8 (Joey, 20 Dec 2026), behind the `offers` switch. Trials
-- themselves stay where they are (a program of kind 'trial', 0083; ratings
-- and the pencil, 0249). What was missing is everything a club does to a
-- GROUP of trialists — invite them to a session, confirm them, tell them
-- kindly it is a no, offer them places — and the email that goes with it.
--
--   · `trialist_steps`: where each trialist is up to (invited to which
--     session, confirmed, told it is a no). The registration itself is not
--     touched: a "no" sent by mistake is undone by confirming.
--   · `club_email_templates`: the club's own wording for the six emails.
--     ONLY EDITED ONES ARE STORED — the standard wording lives in one place,
--     `lib/mail/club-templates.ts`, where every email is rendered, so "Reset
--     to the standard wording" is deleting the row.
--   · `offer_links`: the link in an offer's email. A random secret whose
--     HASH is kept, for ONE offer and ONE account, with the offer's expiry.
--     It is never enough on its own: the page still needs the person signed
--     in, and the database checks the link was made for that account.
--
-- All three are closed to every browser: read and written through the
-- functions here and in 0362–0363, or by the club's server.

alter table public.offers
  add column if not exists accept_started_at timestamptz,
  add column if not exists decline_reason    text,
  add column if not exists reminded_at       timestamptz,
  add column if not exists accepted_mailed_at timestamptz;
do $$ begin
  alter table public.offers add constraint offers_decline_reason_check
    check (decline_reason is null or length(decline_reason) <= 300);
exception when duplicate_object then null; end $$;

create table if not exists public.trialist_steps (
  registration_id  uuid primary key,
  academy_id       uuid not null references public.academies(id) on delete cascade,
  invited_at       timestamptz,
  invited_event_id uuid references public.events(id) on delete set null,
  confirmed_at     timestamptz,
  declined_at      timestamptz,
  updated_by       uuid references public.profiles(id) on delete set null,
  updated_at       timestamptz not null default now(),
  constraint trialist_steps_registration_fkey foreign key (registration_id, academy_id)
    references public.program_registrations (id, academy_id) on delete cascade
);
alter table public.trialist_steps enable row level security;
revoke all on public.trialist_steps from anon, authenticated;

create table if not exists public.club_email_templates (
  academy_id uuid not null references public.academies(id) on delete cascade,
  kind       text not null check (kind in ('trial_invite', 'trial_confirmed', 'trial_unsuccessful', 'offer', 'offer_reminder', 'offer_accepted')),
  subject    text not null check (length(btrim(subject)) between 3 and 150),
  body       text not null check (length(btrim(body)) between 10 and 5000),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (academy_id, kind)
);
alter table public.club_email_templates enable row level security;
revoke all on public.club_email_templates from anon, authenticated;

create table if not exists public.offer_links (
  id         uuid primary key default gen_random_uuid(),
  academy_id uuid not null references public.academies(id) on delete cascade,
  offer_id   uuid not null,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at    timestamptz,
  created_at timestamptz not null default now(),
  constraint offer_links_offer_fkey foreign key (offer_id, academy_id)
    references public.offers (id, academy_id) on delete cascade
);
create index if not exists offer_links_offer_idx on public.offer_links (offer_id, profile_id);
alter table public.offer_links enable row level security;
revoke all on public.offer_links from anon, authenticated;

-- Each of the three says so itself: nobody, from any browser (test-rls 249).
drop policy if exists trialist_steps_server_only on public.trialist_steps;
create policy trialist_steps_server_only on public.trialist_steps
  as restrictive for all to anon, authenticated using (false) with check (false);
drop policy if exists club_email_templates_server_only on public.club_email_templates;
create policy club_email_templates_server_only on public.club_email_templates
  as restrictive for all to anon, authenticated using (false) with check (false);
drop policy if exists offer_links_server_only on public.offer_links;
create policy offer_links_server_only on public.offer_links
  as restrictive for all to anon, authenticated using (false) with check (false);

-- ---------------------------------------------------------------------------
-- The club's wording.
-- ---------------------------------------------------------------------------
/** The emails this club has reworded, by kind. The club's owner and admins. */
create or replace function public.email_templates(p_academy uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
begin
  if auth.uid() is null or not coalesce(app_private.is_academy_staff(p_academy), false) then
    return null;
  end if;
  return coalesce((
    select jsonb_object_agg(t.kind, jsonb_build_object('subject', t.subject, 'body', t.body, 'updated_at', t.updated_at))
      from public.club_email_templates t where t.academy_id = p_academy), '{}'::jsonb);
end;
$fn$;

/**
 * Reword one email. A subject line can show on a lock screen and in a
 * notification, so a child's name is never allowed in it; the body goes to
 * the child's own parent and may name them.
 */
create or replace function public.save_email_template(p_academy uuid, p_kind text, p_subject text, p_body text)
returns void
language plpgsql volatile security definer set search_path = public as $fn$
begin
  if auth.uid() is null or not coalesce(app_private.is_academy_staff(p_academy), false) then
    raise exception 'only the club''s owner or an admin rewords its emails' using errcode = '42501';
  end if;
  if not app_private.feature_on(p_academy, 'offers') then
    raise exception 'add "Trial offers" under More → Add features first' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('trial_invite', 'trial_confirmed', 'trial_unsuccessful', 'offer', 'offer_reminder', 'offer_accepted') then
    raise exception 'no such email' using errcode = '22023';
  end if;
  if coalesce(p_subject, '') ~* '\{\{\s*child' then
    raise exception 'keep the child''s name out of the subject line — it can show on a lock screen. Use it in the message instead.' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_subject, ''))) < 3 or length(btrim(coalesce(p_body, ''))) < 10 then
    raise exception 'an email needs a subject and a message' using errcode = '22023';
  end if;
  insert into public.club_email_templates (academy_id, kind, subject, body, updated_by)
  values (p_academy, p_kind, btrim(p_subject), btrim(p_body), auth.uid())
  on conflict (academy_id, kind)
  do update set subject = excluded.subject, body = excluded.body, updated_by = excluded.updated_by, updated_at = now();
end;
$fn$;

/** Back to the standard wording: the club's version is removed. */
create or replace function public.reset_email_template(p_academy uuid, p_kind text)
returns void
language plpgsql volatile security definer set search_path = public as $fn$
begin
  if auth.uid() is null or not coalesce(app_private.is_academy_staff(p_academy), false) then
    raise exception 'only the club''s owner or an admin rewords its emails' using errcode = '42501';
  end if;
  delete from public.club_email_templates where academy_id = p_academy and kind = p_kind;
end;
$fn$;

/**
 * A short trial form in one tap: the two things a club asks a trialist that
 * the registration form does not already (the child, the birthday and the
 * parent's contact are the form's own; the Code of Conduct is item 9's).
 * Only where the trial asks nothing yet — a club's own questions are kept.
 */
create or replace function public.set_trial_form(p_program uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_p public.programs;
  v_q jsonb := jsonb_build_array(
    jsonb_build_object('id', 'current_club', 'label', 'Current club and team', 'type', 'text', 'required', true),
    jsonb_build_object('id', 'position', 'label', 'Preferred position', 'type', 'choice', 'required', true,
                       'options', jsonb_build_array('Goalkeeper', 'Defender', 'Midfielder', 'Forward', 'Anywhere')));
begin
  select * into v_p from public.programs where id = p_program;
  if v_p.id is null or v_p.kind <> 'trial' then
    raise exception 'the short form is for a trial' using errcode = '22023';
  end if;
  if auth.uid() is null or not (coalesce(app_private.is_academy_staff(v_p.academy_id), false)
                                or coalesce(app_private.may_run_club(v_p.academy_id, 'registrations'), false)) then
    raise exception 'only the club''s staff or its Registrar set a form' using errcode = '42501';
  end if;
  if not app_private.feature_on(v_p.academy_id, 'offers') then
    raise exception 'add "Trial offers" under More → Add features first' using errcode = '42501';
  end if;
  if jsonb_array_length(coalesce(v_p.questions, '[]'::jsonb)) > 0 then
    return v_p.questions;
  end if;
  update public.programs set questions = v_q, updated_at = now() where id = p_program;
  return v_q;
end;
$fn$;

revoke execute on function public.email_templates(uuid) from public, anon;
revoke execute on function public.save_email_template(uuid, text, text, text) from public, anon;
revoke execute on function public.reset_email_template(uuid, text) from public, anon;
revoke execute on function public.set_trial_form(uuid) from public, anon;
grant execute on function public.email_templates(uuid) to authenticated;
grant execute on function public.save_email_template(uuid, text, text, text) to authenticated;
grant execute on function public.reset_email_template(uuid, text) to authenticated;
grant execute on function public.set_trial_form(uuid) to authenticated;
