-- 0334: a league's invite to a club can be emailed from the invite list.
--
-- Joey, 2 Dec 2026: "Make Resend and Twilio plug-and-play: when the keys go
-- in … real sign-up codes, invites and two-step texts just work."
--
-- A club's invite (0029) was a link the organiser copied and sent however
-- they already talk to that club. With a mail key, "Email" beside the link
-- sends it (POST /api/competitions/invite-email, server only). The count is
-- kept on the invite so a stuck button, or an organiser, cannot flood an
-- inbox: three emails an invite, one every two minutes, sixty an hour a
-- competition — the route holds those numbers, and the two columns are not a
-- browser's to write (the organiser's policy covers the whole row, so a
-- trigger keeps them, as 0324 keeps founded_by_claim).

alter table public.competition_invites
  add column if not exists emailed_at timestamptz,
  add column if not exists emailed_count integer not null default 0;
comment on column public.competition_invites.emailed_count is
  'How many times this invite has been emailed (0334). Written by the invite-email route as the service role only; a browser''s write is ignored.';

create or replace function app_private.keep_invite_email_count()
returns trigger
language plpgsql set search_path = public as $fn$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'UPDATE' then
      new.emailed_at := old.emailed_at;
      new.emailed_count := old.emailed_count;
    else
      new.emailed_at := null;
      new.emailed_count := 0;
    end if;
  end if;
  return new;
end;
$fn$;
revoke all on function app_private.keep_invite_email_count() from public, anon, authenticated;
drop trigger if exists competition_invites_keep_email_count on public.competition_invites;
create trigger competition_invites_keep_email_count
  before insert or update on public.competition_invites
  for each row execute function app_private.keep_invite_email_count();
