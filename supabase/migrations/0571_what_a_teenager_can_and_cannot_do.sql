-- 0571: what a teenager's login can and cannot do (Joey's master brief, 22
-- Dec 2026, Agent 5 part c; the tables and the route are 0570's).
--
--   "A teen can see fixtures, answer Going/Out (parent sees and can change
--    it), team chat, vote Player of the Match, log training effort, see own
--    stats/plan/highlights, follow teams, make highlights. A teen cannot
--    pay, register, edit details, see medical notes or anyone's contacts,
--    see admin, or be in any private chat with an adult; teen-to-teen DMs
--    off. Players-only chats always include at least two staff with WWCC."
--
-- CANNOT. Most of it is already true because of 0570's choice: a
-- teenager's login is not the player's owner, so "guardian of", "my
-- family", the medical record's policy, the fee quote and the card all say
-- no without being told to. What is added here is a FLOOR under each
-- sentence, in the database, so that no later screen or function can open
-- it by accident:
--   pay              no `payments` row can be written for a child's account
--   register         no registration, program place or join request from one
--   change details   a child's account cannot rename itself or change its number
--   medical          a restrictive policy on `player_medical`
--   contacts         the directory and the contact card give a child no phone
--                    number — not a coach's either — and list no child to families
--   admin            the player's hat only (0570): never staff, never a committee seat
--   private chat     a child's account is in no one-to-one and no private
--                    group — with an adult or with another teen. 0076's rule
--                    (guardians brought into a child's private chat) stands
--                    beneath this as the floor it always was.
--
-- CAN. Given by name, each through `app_private.teen_player()`:
--   `player_home`           their own Home (and the desktop player dashboard's data)
--   `player_answer`         Going / Out for themselves; the family's one answer (0283)
--   `log_training_effort`   RPE 1–10 after a session
--   team chat, the Player of the Match vote, fixtures and following a team
--   need nothing new: they come with the squad place (0215) and the public pages.
--
-- THE PARENT SEES IT ALL: the answer (who gave it), the effort log, and —
-- in 0580 — every highlight and every word of a coach's feedback.

-- ------------------------------------------------------------------ CANNOT: private chats
create or replace function app_private.refuse_child_private_chats()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  v_type     text;
  v_audience text;
begin
  if not app_private.is_child_account(new.profile_id) then
    return new;
  end if;
  select c.type::text, c.audience into v_type, v_audience from public.channels c where c.id = new.channel_id;
  -- The squad's chat, the age group's and the club's notices; and a players'
  -- chat, which is never private (two cleared staff, below).
  if v_type in ('team', 'age_group', 'academy_wide') or v_audience = 'players' then
    return new;
  end if;
  raise exception 'A player under 18 isn''t in private chats. Use the team chat: their parents are there too.' using errcode = '42501';
end;
$fn$;
revoke all on function app_private.refuse_child_private_chats() from public, anon, authenticated;

-- A players' chat (hiro item 17 builds the kinds; this is its safeguard).
-- `audience` says who a chat is for. 'players' is a chat of a squad's
-- players and its staff — and it may exist, and stay open, only with TWO
-- staff in it who each hold a current Working With Children Check.
alter table public.channels add column if not exists audience text not null default 'all';
alter table public.channels drop constraint if exists channels_audience_check;
alter table public.channels add constraint channels_audience_check check (audience in ('all', 'players'));

create or replace function app_private.players_chat_staff(p_channel uuid)
returns integer
language sql stable security definer set search_path = public as $fn$
  select count(*)::integer
    from public.channel_members cm
    join public.channels c on c.id = cm.channel_id
    join public.academy_members am on am.academy_id = c.academy_id and am.profile_id = cm.profile_id and am.status = 'active'
   where cm.channel_id = p_channel
     and am.roles && array['owner', 'admin', 'coach']::public.academy_role[]
     and app_private.has_current_clearance(c.academy_id, cm.profile_id);
$fn$;
revoke all on function app_private.players_chat_staff(uuid) from public, anon, authenticated;

-- Refused at creation: a chat becomes a players' chat only once two cleared staff are in it.
create or replace function app_private.players_chat_needs_two()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if new.audience = 'players' and (tg_op = 'INSERT' or old.audience is distinct from new.audience)
     and app_private.players_chat_staff(new.id) < 2 then
    raise exception 'A players'' chat needs two staff with a current Working With Children Check in it first.' using errcode = '42501';
  end if;
  return new;
end;
$fn$;
revoke all on function app_private.players_chat_needs_two() from public, anon, authenticated;
drop trigger if exists channels_players_chat_needs_two on public.channels;
create trigger channels_players_chat_needs_two
  before insert or update of audience on public.channels
  for each row execute function app_private.players_chat_needs_two();

-- Kept open only while the two are there: without them it is read-only, with a sentence.
create or replace function app_private.players_chat_stays_supervised()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if exists (select 1 from public.channels c where c.id = new.channel_id and c.audience = 'players')
     and app_private.players_chat_staff(new.channel_id) < 2 then
    raise exception 'This chat is read-only until two staff with a current Working With Children Check are in it.' using errcode = '42501';
  end if;
  return new;
end;
$fn$;
revoke all on function app_private.players_chat_stays_supervised() from public, anon, authenticated;
drop trigger if exists messages_players_chat_supervised on public.messages;
create trigger messages_players_chat_supervised
  before insert on public.messages
  for each row execute function app_private.players_chat_stays_supervised();

drop trigger if exists channel_members_no_child_private on public.channel_members;
create trigger channel_members_no_child_private
  before insert on public.channel_members
  for each row execute function app_private.refuse_child_private_chats();

-- What a players' chat's screen says (the hook for item 17's builder): open, or why it is not.
create or replace function public.players_chat_state(p_channel uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_n integer;
begin
  if auth.uid() is null or not coalesce(app_private.is_channel_member(p_channel), false) then
    return null;
  end if;
  if not exists (select 1 from public.channels c where c.id = p_channel and c.audience = 'players') then
    return jsonb_build_object('players_chat', false);
  end if;
  v_n := app_private.players_chat_staff(p_channel);
  return jsonb_build_object('players_chat', true, 'cleared_staff', v_n, 'open', v_n >= 2,
    'sentence', case when v_n >= 2 then null else 'This chat is read-only until two staff with a current Working With Children Check are in it.' end);
end;
$fn$;
revoke all on function public.players_chat_state(uuid) from public, anon;
grant execute on function public.players_chat_state(uuid) to authenticated;

-- ------------------------------------------------------------------ CANNOT: pay
create or replace function app_private.refuse_child_payments()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if new.profile_id is not null and app_private.is_child_account(new.profile_id) then
    raise exception 'A player under 18 can''t pay. A parent pays from their own account.' using errcode = '42501';
  end if;
  return new;
end;
$fn$;
revoke all on function app_private.refuse_child_payments() from public, anon, authenticated;
drop trigger if exists payments_never_a_child on public.payments;
create trigger payments_never_a_child
  before insert or update of profile_id on public.payments
  for each row execute function app_private.refuse_child_payments();

-- The checkout asks this BEFORE it speaks to Stripe, so a child is told no with nothing started.
create or replace function public.i_may_pay()
returns boolean
language sql stable security definer set search_path = public as $fn$
  select auth.uid() is not null and not app_private.is_child_account(auth.uid());
$fn$;
revoke all on function public.i_may_pay() from public, anon;
grant execute on function public.i_may_pay() to authenticated;

-- A hosted event's tickets are money too (0562): a child answers free events only.
create or replace function app_private.refuse_child_ticket_money()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if new.amount_cents > 0 and app_private.is_child_account(new.profile_id) then
    raise exception 'A player under 18 can''t buy tickets. A parent answers for the family.' using errcode = '42501';
  end if;
  return new;
end;
$fn$;
revoke all on function app_private.refuse_child_ticket_money() from public, anon, authenticated;
drop trigger if exists club_event_bookings_never_a_childs_money on public.club_event_bookings;
create trigger club_event_bookings_never_a_childs_money
  before insert or update of amount_cents, profile_id on public.club_event_bookings
  for each row execute function app_private.refuse_child_ticket_money();

-- ------------------------------------------------------------------ CANNOT: register
-- One function for the three doors: the public form (`registration_requests`),
-- a program joined in the app (`program_registrations`) and a request to
-- join by link, code or Find my club (`join_requests`). Whoever the row
-- says is asking, or whoever is signed in.
create or replace function app_private.refuse_child_registering()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  v_row jsonb := to_jsonb(new);
  v_who uuid := coalesce(nullif(v_row ->> 'profile_id', '')::uuid, nullif(v_row ->> 'submitted_by', '')::uuid, auth.uid());
begin
  if app_private.is_child_account(v_who) or app_private.is_child_account(auth.uid()) then
    raise exception 'A player under 18 can''t register or ask to join. A parent does that from their own account.' using errcode = '42501';
  end if;
  return new;
end;
$fn$;
revoke all on function app_private.refuse_child_registering() from public, anon, authenticated;
drop trigger if exists registration_requests_never_a_child on public.registration_requests;
create trigger registration_requests_never_a_child before insert on public.registration_requests
  for each row execute function app_private.refuse_child_registering();
drop trigger if exists program_registrations_never_a_child on public.program_registrations;
create trigger program_registrations_never_a_child before insert on public.program_registrations
  for each row execute function app_private.refuse_child_registering();
drop trigger if exists join_requests_never_a_child on public.join_requests;
create trigger join_requests_never_a_child before insert on public.join_requests
  for each row execute function app_private.refuse_child_registering();

-- ------------------------------------------------------------------ CANNOT: change their details
-- The player's record is not theirs to write (they are not its guardian).
-- Their own account's name and number are fixed once the login exists: a
-- child cannot rename themselves in the team chat.
create or replace function app_private.refuse_child_renaming()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if auth.uid() = new.id and app_private.is_child_account(new.id)
     and (new.first_name is distinct from old.first_name or new.middle_name is distinct from old.middle_name
          or new.last_name is distinct from old.last_name or new.full_name is distinct from old.full_name
          or new.phone is distinct from old.phone) then
    raise exception 'Your parent changes your details, in My family.' using errcode = '42501';
  end if;
  return new;
end;
$fn$;
revoke all on function app_private.refuse_child_renaming() from public, anon, authenticated;
drop trigger if exists profiles_child_details_fixed on public.profiles;
create trigger profiles_child_details_fixed
  before update on public.profiles
  for each row execute function app_private.refuse_child_renaming();

-- ------------------------------------------------------------------ CANNOT: medical notes
drop policy if exists player_medical_never_a_child on public.player_medical;
create policy player_medical_never_a_child on public.player_medical as restrictive for all to authenticated
  using (not (select app_private.is_child_account((select auth.uid()))))
  with check (not (select app_private.is_child_account((select auth.uid()))));

-- ------------------------------------------------------------------ CANNOT: anyone's contact details
create or replace function app_private.can_see_contact_details(p_academy uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select not app_private.is_child_account(auth.uid())
     and (app_private.is_academy_coach(p_academy)
      or exists (
        select 1 from public.academies a
         where a.id = p_academy
           and a.directory_visibility = 'all'
           and app_private.is_academy_member(p_academy)
      ));
$$;

-- The directory (0017). Two lines changed: a child is given no phone
-- number at all, a coach's included; and a child's account is listed to
-- the club's staff only, never to other families.
create or replace function public.member_directory(p_academy uuid)
returns table (
  profile_id uuid, full_name text, avatar_url text,
  role public.academy_role, phone text, teams text[]
)
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_can_see boolean;
  v_child   boolean := app_private.is_child_account(auth.uid());
  v_staff   boolean;
begin
  if not app_private.is_academy_member(p_academy) then
    raise exception 'not a member of this academy' using errcode = '42501';
  end if;

  v_can_see := app_private.can_see_contact_details(p_academy);
  v_staff := coalesce(app_private.is_academy_coach(p_academy), false);

  return query
    select p.id, p.full_name, p.avatar_url, am.role,
      case when not v_child and (v_can_see or am.role in ('owner','admin','coach'))
           then p.phone::text else null end,
      coalesce(array_agg(t.name order by t.name) filter (where t.id is not null), '{}')
    from public.academy_members am
    join public.profiles p on p.id = am.profile_id
    left join public.team_members tm on tm.profile_id = p.id and tm.academy_id = p_academy
    left join public.teams t on t.id = tm.team_id and t.status = 'active'
   where am.academy_id = p_academy and am.status = 'active'
     and (v_staff or p.id = auth.uid() or not app_private.is_child_account(p.id))
   group by p.id, p.full_name, p.avatar_url, am.role, p.phone;
end;
$fn$;

-- The contact card (0040). A child gets no number and no "Message"; nobody gets "Message" to a child.
create or replace function public.member_contact(p_academy uuid, p_profile uuid)
returns table (
  profile_id uuid,
  full_name  text,
  role       public.academy_role,
  teams      text[],
  phone      text,
  can_dm     boolean,
  is_me      boolean
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_me       uuid := auth.uid();
  v_can_see  boolean;
  v_policy   public.dm_policy;
  v_me_staff boolean;
  v_them_staff boolean;
  v_child    boolean := app_private.is_child_account(auth.uid()) or app_private.is_child_account(p_profile);
begin
  if not app_private.is_academy_member(p_academy) then
    raise exception 'not a member of this academy' using errcode = '42501';
  end if;

  v_can_see := app_private.can_see_contact_details(p_academy);
  select a.dm_policy into v_policy from public.academies a where a.id = p_academy;
  select am.role in ('owner','admin','coach') into v_me_staff
    from public.academy_members am where am.academy_id = p_academy and am.profile_id = v_me;
  select am.role in ('owner','admin','coach') into v_them_staff
    from public.academy_members am where am.academy_id = p_academy and am.profile_id = p_profile;

  return query
    select
      p.id, p.full_name, am.role,
      coalesce(array_agg(t.name order by t.name) filter (where t.id is not null), '{}'),
      case when not app_private.is_child_account(v_me) and (v_can_see or coalesce(v_them_staff, false))
           then p.phone::text else null end,
      (p_profile <> v_me and not v_child
       and (v_policy = 'open' or coalesce(v_me_staff,false) or coalesce(v_them_staff,false))),
      p_profile = v_me
    from public.academy_members am
    join public.profiles p on p.id = am.profile_id
    left join public.team_members tm on tm.profile_id = p.id and tm.academy_id = p_academy
    left join public.teams t on t.id = tm.team_id and t.status = 'active'
   where am.academy_id = p_academy
     and am.profile_id = p_profile
     and am.status = 'active'
   group by p.id, p.full_name, am.role, p.phone;
end;
$$;

-- ------------------------------------------------------------------ CAN: training effort (RPE)
-- Agent 2 builds training load (hiro item 33, 0477–0479), which was not in
-- the tree when this was written. This is the teenager's entry point and
-- no more: one number a session, kept beside the player. When item 33
-- lands it reads this table or replaces it; `log_training_effort` is the
-- one writer to move.
create table if not exists public.player_effort_logs (
  id         uuid primary key default gen_random_uuid(),
  academy_id uuid not null references public.academies(id) on delete cascade,
  player_id  uuid not null,
  event_id   uuid not null,
  rpe        integer not null check (rpe between 1 and 10),
  logged_by  uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint player_effort_logs_once unique (player_id, event_id),
  constraint player_effort_logs_player_fkey foreign key (player_id, academy_id)
    references public.players (id, academy_id) on delete cascade,
  constraint player_effort_logs_event_fkey foreign key (event_id, academy_id)
    references public.events (id, academy_id) on delete cascade
);
create index if not exists player_effort_logs_player_idx on public.player_effort_logs (player_id, created_at desc);
alter table public.player_effort_logs enable row level security;
revoke all on public.player_effort_logs from anon, authenticated;
grant select on public.player_effort_logs to authenticated;
-- Read: the player's parents, the squad's coaches, and the teenager whose it is. Written by the function only.
drop policy if exists player_effort_logs_select on public.player_effort_logs;
create policy player_effort_logs_select on public.player_effort_logs for select to authenticated
  using ((select app_private.is_guardian_of(player_id))
         or (select app_private.is_academy_coach(academy_id))
         or player_id = (select app_private.teen_player((select auth.uid()), academy_id)));

-- Who the caller logs or answers FOR: a teenager, themselves; an adult player, themselves; nobody else here.
create or replace function app_private.own_player(p_academy uuid)
returns uuid
language sql stable security definer set search_path = public as $fn$
  select coalesce(
    app_private.teen_player(auth.uid(), p_academy),
    (select p.id from public.players p
      where p.academy_id = p_academy and p.profile_id = auth.uid() and not app_private.is_under_eighteen(p.dob)
      order by p.created_at limit 1));
$fn$;
revoke all on function app_private.own_player(uuid) from public, anon, authenticated;

create or replace function public.log_training_effort(p_event uuid, p_rpe integer)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_e      public.events;
  v_player uuid;
  v_team   uuid;
begin
  select * into v_e from public.events where id = p_event;
  if auth.uid() is null or v_e.id is null then
    raise exception 'That session isn''t yours.' using errcode = '42501';
  end if;
  v_player := app_private.own_player(v_e.academy_id);
  select team_id into v_team from public.players where id = v_player;
  if v_player is null or (v_e.team_id is not null and v_e.team_id is distinct from v_team) or v_e.private_to is not null then
    raise exception 'That session isn''t yours.' using errcode = '42501';
  end if;
  if v_e.starts_at > now() then
    raise exception 'Log it after the session.' using errcode = '22023';
  end if;
  if v_e.starts_at < now() - interval '7 days' then
    raise exception 'That session was more than a week ago.' using errcode = '22023';
  end if;
  if p_rpe is null or p_rpe not between 1 and 10 then
    raise exception 'Effort is a number from 1 to 10.' using errcode = '22023';
  end if;
  insert into public.player_effort_logs (academy_id, player_id, event_id, rpe, logged_by)
  values (v_e.academy_id, v_player, p_event, p_rpe, auth.uid())
  on conflict (player_id, event_id) do update set rpe = excluded.rpe, logged_by = excluded.logged_by, updated_at = now();
  return jsonb_build_object('event_id', p_event, 'rpe', p_rpe);
end;
$fn$;
revoke all on function public.log_training_effort(uuid, integer) from public, anon;
grant execute on function public.log_training_effort(uuid, integer) to authenticated;

-- ------------------------------------------------------------------ CAN: Going / Out for themselves
-- The row is the family's own kind of answer (`event_rsvps`): one answer a
-- child, the latest, whoever gave it (0283) — so a parent's Home shows the
-- teenager's answer with their name beside it, and a parent's tap after
-- that is simply the newer answer.
create or replace function public.player_answer(p_event uuid, p_going boolean, p_note text default null)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_e      public.events;
  v_player uuid;
  v_team   uuid;
begin
  select * into v_e from public.events where id = p_event;
  if auth.uid() is null or v_e.id is null then
    raise exception 'That isn''t one of your sessions.' using errcode = '42501';
  end if;
  v_player := app_private.own_player(v_e.academy_id);
  select team_id into v_team from public.players where id = v_player;
  if v_player is null or v_e.private_to is not null or (v_e.team_id is not null and v_e.team_id is distinct from v_team) then
    raise exception 'That isn''t one of your sessions.' using errcode = '42501';
  end if;
  if v_e.cancelled_at is not null then
    raise exception 'That one was called off.' using errcode = '22023';
  end if;
  if not coalesce(p_going, false) and nullif(btrim(coalesce(p_note, '')), '') is null then
    raise exception 'Say why you can''t make it — your coach needs to know.' using errcode = '22023';
  end if;
  insert into public.event_rsvps (academy_id, event_id, profile_id, player_id, status, note)
  values (v_e.academy_id, p_event, auth.uid(), v_player, case when p_going then 'yes' else 'no' end::public.rsvp_status,
          case when p_going then null else left(btrim(p_note), 200) end)
  on conflict (event_id, profile_id, player_id) do update
    set status = excluded.status, note = excluded.note, updated_at = now();
  return jsonb_build_object('event_id', p_event, 'status', case when p_going then 'yes' else 'no' end);
end;
$fn$;
revoke all on function public.player_answer(uuid, boolean, text) from public, anon;
grant execute on function public.player_answer(uuid, boolean, text) to authenticated;

-- ------------------------------------------------------------------ CAN: their own Home
-- One call for the teenager's phone Home AND the desktop player dashboard
-- (design/dashboard-player.dc.html, Agent 4): who they are, what is coming
-- with the family's answer and who gave it, their season in numbers, the
-- sessions waiting for an effort number and the last ones logged, the
-- coach's shared reports, and (0580) their highlights. Nothing here is
-- anybody's contact detail, medical note or money.
create or replace function public.player_home(p_academy uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_me     uuid := auth.uid();
  v_login  public.player_logins;
  v_p      public.players;
  v_org    public.academies;
  v_teen   boolean;
begin
  if v_me is null then
    return null;
  end if;
  -- The newest login this account holds (optionally in one club).
  select pl.* into v_login from public.player_logins pl
   where pl.profile_id = v_me and (p_academy is null or pl.academy_id = p_academy)
   order by (pl.status = 'approved') desc, pl.created_at desc limit 1;
  if v_login.player_id is null then
    return jsonb_build_object('player', null);
  end if;
  select * into v_p from public.players where id = v_login.player_id;
  select * into v_org from public.academies where id = v_login.academy_id;
  -- coalesce: no live login answers NULL, and `not NULL` is not true (the three-valued hole 0092 closed).
  v_teen := coalesce(app_private.teen_player(v_me, v_login.academy_id) = v_p.id, false);
  if not v_teen then
    -- Waiting, refused, ended, the switch off, or 18: no teen Home. The screen says which.
    return jsonb_build_object('player', null, 'status', v_login.status, 'ended_by', v_login.ended_by,
                              'adult', not app_private.is_under_eighteen(v_p.dob), 'club', v_org.name);
  end if;
  return jsonb_build_object(
    'player', jsonb_build_object(
      'id', v_p.id,
      'first_name', coalesce(nullif(v_p.preferred_name, ''), split_part(v_p.full_name, ' ', 1)),
      'name', v_p.full_name,
      'team_id', v_p.team_id,
      'team', (select t.name from public.teams t where t.id = v_p.team_id),
      'number', (select sn.number from public.squad_numbers sn where sn.player_id = v_p.id order by sn.created_at desc limit 1)),
    'academy', jsonb_build_object('id', v_org.id, 'name', v_org.name, 'logo_url', v_org.logo_url, 'timezone', v_org.timezone,
                                  'primary_colour', v_org.primary_colour),
    'next', coalesce((
      select jsonb_agg(x order by x ->> 'starts_at') from (
        select jsonb_build_object(
                 'id', e.id, 'type', e.type, 'title', e.title, 'starts_at', e.starts_at, 'venue', e.venue,
                 'status', r.status, 'note', r.note,
                 -- Who answered, when it was not the teenager: "Mum said".
                 'by_name', case when r.profile_id is not null and r.profile_id <> v_me
                                 then (select split_part(pr.full_name, ' ', 1) from public.profiles pr where pr.id = r.profile_id) end,
                 'by_me', r.profile_id = v_me) as x
          from public.events e
          left join lateral (
            select er.status, er.note, er.profile_id from public.event_rsvps er
             where er.event_id = e.id and er.player_id = v_p.id order by er.updated_at desc limit 1) r on true
         where e.academy_id = v_org.id and e.cancelled_at is null and e.private_to is null
           and (e.team_id = v_p.team_id or e.team_id is null)
           and e.starts_at > now() - interval '2 hours' and e.starts_at < now() + interval '21 days'
         order by e.starts_at limit 6) q), '[]'::jsonb),
    'stats', (
      select jsonb_build_object(
               'games', count(*) filter (where coalesce(s.minutes, 0) > 0 or s.goals > 0 or s.assists > 0 or s.potm),
               'goals', coalesce(sum(s.goals), 0), 'assists', coalesce(sum(s.assists), 0),
               'minutes', coalesce(sum(s.minutes), 0), 'potm', count(*) filter (where s.potm))
        from public.event_player_stats s where s.player_id = v_p.id),
    'effort', jsonb_build_object(
      -- Sessions of the last week with no number yet.
      'to_log', coalesce((
        select jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'starts_at', e.starts_at, 'type', e.type) order by e.starts_at desc)
          from public.events e
         where e.academy_id = v_org.id and e.cancelled_at is null and e.private_to is null and e.team_id = v_p.team_id
           and e.starts_at < now() and e.starts_at > now() - interval '7 days'
           and not exists (select 1 from public.player_effort_logs l where l.player_id = v_p.id and l.event_id = e.id)), '[]'::jsonb),
      'recent', coalesce((
        select jsonb_agg(jsonb_build_object('event_id', l.event_id, 'rpe', l.rpe, 'at', e.starts_at, 'title', e.title) order by e.starts_at desc)
          from (select * from public.player_effort_logs where player_id = v_p.id order by created_at desc limit 8) l
          join public.events e on e.id = l.event_id), '[]'::jsonb)),
    -- What the coach has shared with the family (0196): the teenager reads what their parents read.
    'development', coalesce((
      select jsonb_agg(jsonb_build_object('id', pr.id, 'term', pr.term, 'body', pr.body, 'published_at', pr.published_at) order by pr.published_at desc)
        from (select * from public.player_reports where player_id = v_p.id and kind = 'report' and shared_with_family
               order by published_at desc nulls last limit 3) pr), '[]'::jsonb),
    'potm_votes_open', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title) order by e.starts_at desc)
        from public.events e
       where e.team_id = v_p.team_id and e.potm_vote_open and e.starts_at < now()
         and now() < coalesce(e.ends_at, e.starts_at + interval '2 hours') + interval '24 hours'), '[]'::jsonb));
end;
$fn$;
revoke all on function public.player_home(uuid) from public, anon;
grant execute on function public.player_home(uuid) to authenticated;
comment on function public.player_home(uuid) is
  'A 13–17 player''s own Home (0571), and the data for the desktop player dashboard: { player, academy, next[], stats, effort{to_log[], recent[]}, development[], potm_votes_open[] } — or { player: null, status, ended_by, adult, club } for an account whose login is not live. No contact detail, medical note or money is in it.';

-- What the app asks once on opening, for an account that is a player's: is
-- this a teenager's Home, and — on or after the 18th birthday — the adult
-- link is written now rather than waiting for the night.
create or replace function public.my_player_state()
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_me  uuid := auth.uid();
  v_row public.player_logins;
begin
  if v_me is null then
    return null;
  end if;
  perform app_private.graduate_teen_logins(v_me);
  select * into v_row from public.player_logins where profile_id = v_me
   order by (status = 'approved') desc, created_at desc limit 1;
  return jsonb_build_object(
    'child', app_private.is_child_account(v_me),
    'teen', app_private.teen_player(v_me) is not null,
    'academy_id', v_row.academy_id,
    'status', v_row.status);
end;
$fn$;
revoke all on function public.my_player_state() from public, anon;
grant execute on function public.my_player_state() to authenticated;

-- The parent sees the effort their child logged.
create or replace function public.player_effort(p_player uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_academy uuid;
begin
  select academy_id into v_academy from public.players where id = p_player;
  if auth.uid() is null or v_academy is null
     or not (coalesce(app_private.is_guardian_of(p_player), false)
             or coalesce(app_private.is_academy_coach(v_academy), false)
             or coalesce(app_private.teen_player(auth.uid(), v_academy) = p_player, false)) then
    return null;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('event_id', l.event_id, 'title', e.title, 'at', e.starts_at, 'rpe', l.rpe,
                                        'by_player', l.logged_by is distinct from auth.uid()) order by e.starts_at desc)
      from (select * from public.player_effort_logs where player_id = p_player order by created_at desc limit 20) l
      join public.events e on e.id = l.event_id), '[]'::jsonb);
end;
$fn$;
revoke all on function public.player_effort(uuid) from public, anon;
grant execute on function public.player_effort(uuid) to authenticated;
