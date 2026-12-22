-- 0570: player accounts from 13, behind the club's switch (Joey's master
-- brief, 22 Dec 2026, Agent 5 part c; the brief of 20 Dec, Part B).
--
--   "Player accounts 13+ (club switch, OFF by default): only players 13+ by
--    date of birth, club switch on AND a parent approves; either can revoke;
--    turns adult at 18. Parent taps 'Give Leo his own login'."
--
-- 0215 built the route (invited → waiting → approved, a guardian's yes).
-- This builds Joey's sentences on it, and changes ONE thing about how a
-- teenager's login is held, on purpose:
--
-- A TEENAGER'S LOGIN IS NOT THE PLAYER'S OWNER. 0215 wrote the login into
-- `players.profile_id`, which is what makes an ADULT their own member
-- (0239): `is_guardian_of(self)`, and through it their own medical record,
-- their fees, their details, registering, every "my family" reader. Joey's
-- list of what a teen cannot do is exactly that list. So from here a
-- 13–17 login is linked ONLY in `player_logins` (approved), never in
-- `players.profile_id`: everything built on "guardian of" or "own record"
-- — today's functions and the ones other builders write next — answers a
-- teenager NO by default, and what a teen CAN do is given by name, through
-- functions that ask `app_private.teen_player()` (0571). Default deny, for
-- the accounts where a mistake matters most. (No approved login existed
-- when this was written: nothing is migrated.)
--
-- THE SWITCH (`player_accounts`). Off, the database refuses every step:
-- inviting, claiming, approving, the membership, the squad place. Taking
-- the switch off ends every login in the club at once.
--
-- EITHER CAN REVOKE. A guardian (`end_player_login`) or the club
-- (`club_end_player_login`: owner, admin, President, Secretary, Welfare
-- officer). Ending removes the membership and the squad place in the same
-- transaction — nothing of the club can be read from that moment — and
-- deletes the account's sessions (`auth.sessions`), so no device can renew.
--
-- AT 18. Computed, not scheduled, wherever it can be: `is_child_account`
-- and `teen_player` read the date of birth, so on the birthday the teen
-- rules stop applying and a guardian can no longer end the login
-- ("They're 18 now"). The one thing that must be WRITTEN is the adult link
-- (`players.profile_id`, 0239) — done by `app_private.graduate_teen_logins`,
-- nightly, and at once when the new adult next opens the app
-- (`my_player_state`). From then `is_guardian_of` no longer answers yes to
-- a parent for an adult who holds their own account. Nothing is deleted:
-- the account keeps its chats, answers and history.

-- ------------------------------------------------------------------ the row
alter table public.player_logins alter column email drop not null;
alter table public.player_logins
  add column if not exists phone text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),
  -- The invitation's secret link: only its hash, for a fortnight.
  add column if not exists token_hash text,
  add column if not exists token_expires_at timestamptz,
  add column if not exists ended_at timestamptz,
  add column if not exists ended_by text check (ended_by is null or ended_by in ('parent', 'club', 'switch', 'erased')),
  add column if not exists adult_at timestamptz;
alter table public.player_logins drop constraint if exists player_logins_status_check;
alter table public.player_logins add constraint player_logins_status_check
  check (status in ('invited', 'waiting', 'approved', 'refused', 'ended', 'adult'));
alter table public.player_logins drop constraint if exists player_logins_reachable;
alter table public.player_logins add constraint player_logins_reachable
  check (email is not null or phone is not null or status in ('ended', 'adult'));
create unique index if not exists player_logins_token_key on public.player_logins (token_hash) where token_hash is not null;
create index if not exists player_logins_profile_idx on public.player_logins (profile_id) where profile_id is not null;

-- ------------------------------------------------------------------ who is a teenager here
create or replace function app_private.is_under_eighteen(p_dob date)
returns boolean
language sql stable as $$
  select p_dob is null or p_dob > (current_date - interval '18 years')::date;
$$;

-- A child's account: any login row for a player under 18, whatever its
-- state — waiting, approved, refused or ended. Every "cannot" asks this, so
-- an account whose login was ended does not become an ordinary adult's.
create or replace function app_private.is_child_account(p_profile uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select p_profile is not null and exists (
    select 1 from public.player_logins pl join public.players p on p.id = pl.player_id
     where pl.profile_id = p_profile and pl.status <> 'adult' and app_private.is_under_eighteen(p.dob));
$fn$;
revoke all on function app_private.is_child_account(uuid) from public, anon;
grant execute on function app_private.is_child_account(uuid) to authenticated;

-- The player a teenager's login is for: approved, 13 to 17 by the date of
-- birth on record, in a club with the switch on. Every "can" asks this.
create or replace function app_private.teen_player(p_profile uuid, p_academy uuid default null)
returns uuid
language sql stable security definer set search_path = public as $fn$
  select p.id
    from public.player_logins pl join public.players p on p.id = pl.player_id
   where pl.profile_id = p_profile and pl.status = 'approved'
     and (p_academy is null or pl.academy_id = p_academy)
     and app_private.is_thirteen(p.dob) and app_private.is_under_eighteen(p.dob)
     and app_private.feature_on(pl.academy_id, 'player_accounts')
   order by pl.decided_at desc nulls last
   limit 1;
$fn$;
revoke all on function app_private.teen_player(uuid, uuid) from public, anon;
-- Called inside a policy (0571's effort log), so the reader's own role must be able to run it.
grant execute on function app_private.teen_player(uuid, uuid) to authenticated;

-- ------------------------------------------------------------------ ending a login
create or replace function app_private.end_login(p_player uuid, p_by text)
returns boolean
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_row public.player_logins;
begin
  select * into v_row from public.player_logins where player_id = p_player for update;
  if v_row.player_id is null or v_row.status in ('ended', 'adult') then
    return false;
  end if;
  update public.player_logins
     set status = 'ended', ended_at = now(), ended_by = p_by, decided_at = now(),
         decided_by = case when p_by in ('parent', 'club') then auth.uid() else decided_by end,
         token_hash = null, token_expires_at = null
   where player_id = p_player;
  if v_row.profile_id is not null then
    -- Disabled at once: no membership, no squad place, so nothing of the club reads.
    update public.players set profile_id = null where id = p_player and profile_id = v_row.profile_id;
    delete from public.team_members where profile_id = v_row.profile_id and role = 'player' and academy_id = v_row.academy_id;
    delete from public.academy_members where profile_id = v_row.profile_id and role = 'player' and academy_id = v_row.academy_id;
    -- Sessions ended: no device can renew. (The table is Supabase's; where it is not there — a local replay — there is nothing to end.)
    begin
      execute 'delete from auth.sessions where user_id = $1' using v_row.profile_id;
    exception when undefined_table or insufficient_privilege then
      null;
    end;
  end if;
  return true;
end;
$fn$;
revoke all on function app_private.end_login(uuid, text) from public, anon, authenticated;

-- ------------------------------------------------------------------ "Give Leo his own login"
create or replace function public.give_player_login(p_player uuid, p_email text default null, p_phone text default null)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_me     uuid := auth.uid();
  v_player public.players;
  v_email  citext := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_phone  text := nullif(regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g'), '');
  v_mine   text;
  v_token  text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  if v_me is null or not app_private.is_guardian_of(p_player) then
    raise exception 'Only this child''s parent or guardian can set up their login.' using errcode = '42501';
  end if;
  select * into v_player from public.players where id = p_player;
  if v_player.profile_id = v_me then
    raise exception 'That''s you.' using errcode = '22023';
  end if;
  if not app_private.feature_on(v_player.academy_id, 'player_accounts') then
    raise exception 'Your club hasn''t turned on player accounts.' using errcode = '42501';
  end if;
  if v_player.dob is null then
    raise exception 'Add their date of birth first: a login is for 13 and over.' using errcode = '22023';
  end if;
  if not app_private.is_thirteen(v_player.dob) then
    raise exception 'Under 13s don''t have their own login. You manage theirs, as now.' using errcode = '22023';
  end if;
  if not app_private.is_under_eighteen(v_player.dob) then
    raise exception 'They''re 18 or over: they join as themselves, with their own account.' using errcode = '22023';
  end if;
  if v_email is null and v_phone is null then
    raise exception 'Their email or their mobile, so the invitation reaches them.' using errcode = '22023';
  end if;
  if v_email is not null and (v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' or v_email ~* '@squadroom\.invalid$') then
    raise exception 'That doesn''t look like an email address they read.' using errcode = '22023';
  end if;
  if v_phone is not null then
    if v_phone ~ '^0[0-9]{9}$' then v_phone := '+61' || substr(v_phone, 2); end if;
    if v_phone !~ '^\+[1-9][0-9]{7,14}$' then
      raise exception 'That doesn''t look like a mobile number.' using errcode = '22023';
    end if;
  end if;
  select u.email into v_mine from auth.users u where u.id = v_me;
  if v_email is not null and (lower(coalesce(v_mine, '')) = v_email
     or exists (select 1 from public.account_emails ae where ae.profile_id = v_me and ae.email = v_email)) then
    raise exception 'That''s your address. Their login needs their own email.' using errcode = '22023';
  end if;
  if v_phone is not null and exists (select 1 from public.profiles p where p.id = v_me and p.phone::text = v_phone) then
    raise exception 'That''s your number. Their login needs their own.' using errcode = '22023';
  end if;
  if exists (select 1 from public.player_logins pl where pl.player_id = p_player and pl.status = 'approved') then
    raise exception 'They already have a login. End it first to start again.' using errcode = '22023';
  end if;

  insert into public.player_logins (player_id, academy_id, email, phone, invited_by, status, token_hash, token_expires_at)
  values (p_player, v_player.academy_id, v_email, v_phone, v_me, 'invited',
          encode(sha256(convert_to(v_token, 'utf8')), 'hex'), now() + interval '14 days')
  on conflict (player_id) do update
    set email = excluded.email, phone = excluded.phone, invited_by = excluded.invited_by, status = 'invited',
        profile_id = null, created_at = now(), claimed_at = null, decided_at = null, decided_by = null,
        token_hash = excluded.token_hash, token_expires_at = excluded.token_expires_at,
        ended_at = null, ended_by = null, adult_at = null;

  -- The secret is handed back ONCE, to the guardian who asked, to send to their own child.
  return jsonb_build_object('player_id', p_player, 'email', v_email, 'phone', v_phone, 'status', 'invited', 'token', v_token,
                            'first_name', coalesce(nullif(v_player.preferred_name, ''), split_part(v_player.full_name, ' ', 1)));
end;
$fn$;
revoke all on function public.give_player_login(uuid, text, text) from public, anon;
grant execute on function public.give_player_login(uuid, text, text) to authenticated;

-- 0215's name, kept for My family: the same door.
create or replace function public.invite_player_login(p_player uuid, p_email text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v jsonb;
begin
  if auth.uid() is null then
    raise exception 'Only this child''s parent or guardian can set up their login.' using errcode = '42501';
  end if;
  v := public.give_player_login(p_player, p_email, null);
  return v - 'token';
end;
$$;

-- The teenager, signed in, with the link their parent sent: matched, and waiting.
create or replace function public.claim_player_invite(p_token text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_me  uuid := auth.uid();
  v_row public.player_logins;
  v_p   public.players;
begin
  if v_me is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  select * into v_row from public.player_logins
   where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'utf8')), 'hex') for update;
  -- One sentence for a wrong link, a used one and an old one.
  if v_row.player_id is null or v_row.token_expires_at < now()
     or not (v_row.status = 'invited' or (v_row.status = 'waiting' and v_row.profile_id = v_me)) then
    raise exception 'This link has been used or is out of date. Ask your parent to send a new one.' using errcode = '22023';
  end if;
  select * into v_p from public.players where id = v_row.player_id;
  if not app_private.feature_on(v_row.academy_id, 'player_accounts') then
    raise exception 'The club hasn''t turned on player accounts.' using errcode = '42501';
  end if;
  if not app_private.is_thirteen(v_p.dob) or not app_private.is_under_eighteen(v_p.dob) then
    raise exception 'This login is for players aged 13 to 17.' using errcode = '22023';
  end if;
  -- An account already in a club as anything but a player is somebody's parent or coach, not a child's new login.
  if v_row.invited_by = v_me or exists (select 1 from public.academy_members am
              where am.profile_id = v_me and am.status = 'active' and am.role <> 'player') then
    raise exception 'This link is for your child to open on their own phone, with their own account.' using errcode = '22023';
  end if;
  if v_row.status = 'invited' then
    update public.player_logins set profile_id = v_me, status = 'waiting', claimed_at = now() where player_id = v_row.player_id;
    -- The parent is told: one more yes, so a link that went astray opens nothing.
    insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, scheduled_for, dedupe_key)
    select v_row.academy_id, g.profile_id, 'invite', 'A login is waiting for your yes',
           'The player login you set up has been opened. Check it is them, then approve it in My family.',
           '/settings/family', jsonb_build_object('player_login', v_row.player_id), now(),
           'player_login:' || v_row.player_id::text || ':' || g.profile_id::text || ':' || extract(epoch from now())::bigint::text
      from public.player_guardians g where g.player_id = v_row.player_id
    on conflict (dedupe_key) do nothing;
  end if;
  return jsonb_build_object('status', 'waiting',
    'first_name', coalesce(nullif(v_p.preferred_name, ''), split_part(v_p.full_name, ' ', 1)),
    'club', (select a.name from public.academies a where a.id = v_row.academy_id));
end;
$fn$;
revoke all on function public.claim_player_invite(text) from public, anon;
grant execute on function public.claim_player_invite(text) to authenticated;

-- 0215's claim by address (the email gate asks it on every sign-in): the same rules, and the switch.
create or replace function public.claim_player_login()
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_me    uuid := auth.uid();
  v_email text;
  v_row   public.player_logins;
begin
  if v_me is null then
    return null;
  end if;
  select u.email into v_email from auth.users u where u.id = v_me and u.email_confirmed_at is not null;
  if v_email is not null and not exists (select 1 from public.academy_members am
              where am.profile_id = v_me and am.status = 'active' and am.role <> 'player') then
    update public.player_logins pl
       set profile_id = v_me, status = 'waiting', claimed_at = now()
     where pl.player_id = (
             select x.player_id from public.player_logins x
              where x.email = v_email::citext and x.status = 'invited'
                and x.invited_by <> v_me
                and app_private.feature_on(x.academy_id, 'player_accounts')
              order by x.created_at desc limit 1)
    returning * into v_row;
  end if;
  if v_row.player_id is null then
    select * into v_row from public.player_logins pl
     where pl.profile_id = v_me and pl.status in ('waiting', 'approved', 'refused', 'ended')
     order by pl.created_at desc limit 1;
  end if;
  if v_row.player_id is null then
    return null;
  end if;
  return jsonb_build_object(
    'status', v_row.status,
    'ended_by', v_row.ended_by,
    'first_name', (select coalesce(nullif(p.preferred_name, ''), split_part(p.full_name, ' ', 1)) from public.players p where p.id = v_row.player_id),
    'club', (select a.name from public.academies a where a.id = v_row.academy_id)
  );
end;
$$;

create or replace function public.decide_player_login(p_player uuid, p_approve boolean)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_me     uuid := auth.uid();
  v_row    public.player_logins;
  v_player public.players;
begin
  if v_me is null or not app_private.is_guardian_of(p_player) then
    raise exception 'Only this child''s parent or guardian can approve their login.' using errcode = '42501';
  end if;
  select * into v_row from public.player_logins where player_id = p_player for update;
  if v_row.player_id is null or v_row.status <> 'waiting' or v_row.profile_id is null then
    raise exception 'There is no login waiting for approval.' using errcode = '22023';
  end if;
  if v_row.profile_id = v_me then
    raise exception 'A login is approved by a parent, not by the account it is for.' using errcode = '42501';
  end if;

  if not coalesce(p_approve, false) then
    update public.player_logins
       set status = 'refused', decided_at = now(), decided_by = v_me, token_hash = null
     where player_id = p_player;
    return jsonb_build_object('status', 'refused');
  end if;

  select * into v_player from public.players where id = p_player;
  if not app_private.feature_on(v_player.academy_id, 'player_accounts') then
    raise exception 'Your club hasn''t turned on player accounts.' using errcode = '42501';
  end if;
  if not app_private.is_thirteen(v_player.dob) then
    raise exception 'Under 13s don''t have their own login.' using errcode = '22023';
  end if;

  update public.player_logins
     set status = 'approved', decided_at = now(), decided_by = v_me, token_hash = null, token_expires_at = null
   where player_id = p_player;

  -- A member and a squad place, each allowed by the approval just written.
  -- NOT players.profile_id: that is an adult's link to their own record (see the top of this file).
  insert into public.academy_members (academy_id, profile_id, role, status)
  values (v_player.academy_id, v_row.profile_id, 'player', 'active')
  on conflict (academy_id, profile_id) do update set role = 'player', status = 'active';
  if v_player.team_id is not null then
    insert into public.team_members (academy_id, team_id, profile_id, role)
    values (v_player.academy_id, v_player.team_id, v_row.profile_id, 'player')
    on conflict (team_id, profile_id) do nothing;
  end if;
  return jsonb_build_object('status', 'approved');
end;
$$;

-- A guardian ends it. At 18 it is no longer theirs to end.
create or replace function public.end_player_login(p_player uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_row public.player_logins;
  v_p   public.players;
begin
  if auth.uid() is null or not app_private.is_guardian_of(p_player) then
    raise exception 'Only this child''s parent or guardian can end their login.' using errcode = '42501';
  end if;
  select * into v_row from public.player_logins where player_id = p_player;
  if v_row.player_id is null then
    return jsonb_build_object('status', null);
  end if;
  select * into v_p from public.players where id = p_player;
  if v_row.status in ('approved', 'adult') and not app_private.is_under_eighteen(v_p.dob) then
    raise exception 'They''re 18 now. It''s their own account.' using errcode = '42501';
  end if;
  perform app_private.end_login(p_player, 'parent');
  return jsonb_build_object('status', 'ended');
end;
$$;

-- The club ends it: owner, admin, President, Secretary or the Welfare officer.
create or replace function public.club_end_player_login(p_player uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_p   public.players;
  v_row public.player_logins;
begin
  select * into v_p from public.players where id = p_player;
  if auth.uid() is null or v_p.id is null
     or not (coalesce(app_private.may_run_club(v_p.academy_id, 'club'), false) or coalesce(app_private.may_run_club(v_p.academy_id, 'welfare'), false)) then
    raise exception 'Only the people who run the club can end a player''s login.' using errcode = '42501';
  end if;
  select * into v_row from public.player_logins where player_id = p_player;
  if v_row.player_id is null or v_row.status in ('ended', 'adult') then
    return jsonb_build_object('status', v_row.status);
  end if;
  if not app_private.is_under_eighteen(v_p.dob) then
    raise exception 'They''re 18 now. An adult''s membership is managed under Members.' using errcode = '22023';
  end if;
  perform app_private.end_login(p_player, 'club');
  -- The family is told, in a line that names no child.
  insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, scheduled_for, dedupe_key)
  select v_p.academy_id, g.profile_id, 'invite', 'A player login was ended',
         'The club ended the player login in your family. Nothing else has changed: you still manage everything in My family.',
         '/settings/family', jsonb_build_object('player_login', p_player), now(),
         'player_login_ended:' || p_player::text || ':' || g.profile_id::text || ':' || extract(epoch from now())::bigint::text
    from public.player_guardians g where g.player_id = p_player
  on conflict (dedupe_key) do nothing;
  return jsonb_build_object('status', 'ended');
end;
$fn$;
revoke all on function public.club_end_player_login(uuid) from public, anon;
grant execute on function public.club_end_player_login(uuid) to authenticated;

-- The club's list (staff): who has a login, by player. A name and a state — never the address.
create or replace function public.club_player_logins(p_academy uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
begin
  if auth.uid() is null
     or not (coalesce(app_private.may_run_club(p_academy, 'club'), false) or coalesce(app_private.may_run_club(p_academy, 'welfare'), false)) then
    return null;
  end if;
  return jsonb_build_object(
    'on', app_private.feature_on(p_academy, 'player_accounts'),
    'logins', coalesce((
      select jsonb_agg(jsonb_build_object('player_id', p.id, 'name', p.full_name, 'team', t.name, 'status', pl.status,
                                          'since', pl.decided_at) order by p.full_name)
        from public.player_logins pl join public.players p on p.id = pl.player_id left join public.teams t on t.id = p.team_id
       where pl.academy_id = p_academy and pl.status in ('waiting', 'approved')), '[]'::jsonb));
end;
$fn$;
revoke all on function public.club_player_logins(uuid) from public, anon;
grant execute on function public.club_player_logins(uuid) to authenticated;

-- What a parent's card shows for one child: may they be given a login, and where is it up to.
create or replace function public.child_login_state(p_player uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_p   public.players;
  v_row public.player_logins;
begin
  if auth.uid() is null or not app_private.is_guardian_of(p_player) then
    return null;
  end if;
  select * into v_p from public.players where id = p_player;
  if v_p.profile_id = auth.uid() then
    return jsonb_build_object('offer', false);
  end if;
  select * into v_row from public.player_logins where player_id = p_player;
  return jsonb_build_object(
    'first_name', coalesce(nullif(v_p.preferred_name, ''), split_part(v_p.full_name, ' ', 1)),
    -- Offered only where every condition holds: the switch, a date of birth, 13 to 17.
    'offer', app_private.feature_on(v_p.academy_id, 'player_accounts') and app_private.is_thirteen(v_p.dob) and app_private.is_under_eighteen(v_p.dob),
    'status', case when v_row.status in ('invited', 'waiting', 'approved', 'refused') then v_row.status end,
    'email', v_row.email, 'phone', v_row.phone,
    'ended_by', case when v_row.status = 'ended' then v_row.ended_by end);
end;
$fn$;
revoke all on function public.child_login_state(uuid) from public, anon;
grant execute on function public.child_login_state(uuid) to authenticated;

-- ------------------------------------------------------------------ the switch off ends them all
create or replace function app_private.on_player_accounts_off()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  v_player uuid;
begin
  -- Not while the whole organisation is being deleted: its rows are going anyway.
  if old.feature = 'player_accounts' and exists (select 1 from public.academies a where a.id = old.academy_id) then
    for v_player in select player_id from public.player_logins where academy_id = old.academy_id and status in ('invited', 'waiting', 'approved') loop
      perform app_private.end_login(v_player, 'switch');
    end loop;
  end if;
  return old;
end;
$fn$;
revoke all on function app_private.on_player_accounts_off() from public, anon, authenticated;
drop trigger if exists academy_extras_player_accounts_off on public.academy_extras;
create trigger academy_extras_player_accounts_off
  after delete on public.academy_extras
  for each row execute function app_private.on_player_accounts_off();

-- ------------------------------------------------------------------ the database holds the line (0215, 0239, and the switch)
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
      'A player''s own login needs them to be an adult, or 13 or over with a parent''s approval and the club''s player accounts switched on.'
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

create or replace function app_private.refuse_squad_player_places()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if new.role = 'player'
     and not exists (
       select 1 from public.players p
        where p.profile_id = new.profile_id and p.team_id = new.team_id
          and p.dob is not null and p.dob <= current_date - interval '18 years')
     and not exists (
    select 1
      from public.player_logins pl
      join public.players p on p.id = pl.player_id
     where pl.profile_id = new.profile_id
       and pl.status = 'approved'
       and p.team_id = new.team_id
       and app_private.is_thirteen(p.dob)
       and app_private.feature_on(p.academy_id, 'player_accounts')
  ) then
    raise exception 'A player''s place in a squad is their own adult record on it, or a login a parent has approved with the club''s player accounts on.'
      using errcode = '42501';
  end if;
  if new.role <> 'player' and app_private.is_child_account(new.profile_id) then
    raise exception 'A player under 18 holds no other role in a squad.' using errcode = '42501';
  end if;
  return new;
end;
$fn$;

-- A committee role is never a child's.
create or replace function app_private.refuse_child_club_roles()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if app_private.is_child_account(new.profile_id) then
    raise exception 'A player under 18 holds no role in running the club.' using errcode = '42501';
  end if;
  return new;
end;
$fn$;
revoke all on function app_private.refuse_child_club_roles() from public, anon, authenticated;
drop trigger if exists club_roles_never_a_child on public.club_roles;
create trigger club_roles_never_a_child
  before insert or update of profile_id on public.club_roles
  for each row execute function app_private.refuse_child_club_roles();

-- ------------------------------------------------------------------ at 18
create or replace function app_private.graduate_teen_logins(p_profile uuid default null)
returns integer
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v record;
  v_n integer := 0;
begin
  for v in
    select pl.player_id, pl.profile_id
      from public.player_logins pl join public.players p on p.id = pl.player_id
     where pl.status = 'approved' and pl.profile_id is not null
       and not app_private.is_under_eighteen(p.dob)
       and (p_profile is null or pl.profile_id = p_profile)
  loop
    -- The adult link (0239): the record is their own now. The order matters:
    -- 'adult' first, so the trigger on players sees an adult and not a teen.
    update public.player_logins set status = 'adult', adult_at = now() where player_id = v.player_id;
    update public.players set profile_id = v.profile_id where id = v.player_id and profile_id is null;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$fn$;
revoke all on function app_private.graduate_teen_logins(uuid) from public, anon, authenticated;

select cron.unschedule('graduate-teen-logins')
 where exists (select 1 from cron.job where jobname = 'graduate-teen-logins');
select cron.schedule(
  'graduate-teen-logins',
  '5 14 * * *',  -- 14:05 UTC: just after midnight in Sydney, the morning of the birthday
  $cron$select app_private.graduate_teen_logins()$cron$
);

-- A guardian's hold stops at 18 for somebody who holds their own account.
-- (An 18-year-old with no account of their own is still managed by the
-- parent who always did, until they make one.)
create or replace function app_private.is_guardian_of(p_player uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.player_guardians g
     where g.player_id = p_player and g.profile_id = auth.uid()
       and not exists (
         select 1 from public.players p
          where p.id = p_player and p.profile_id is not null and p.profile_id <> auth.uid()
            and p.dob is not null and p.dob <= current_date - interval '18 years'
            and exists (select 1 from public.player_logins pl where pl.player_id = p.id and pl.status = 'adult'))
  ) or exists (
    -- An adult player answering for themselves (0239). Never a teenager: their login is not this link.
    select 1 from public.players where id = p_player and profile_id = auth.uid()
  );
$$;

-- ------------------------------------------------------------------ a child is never alone (0076, 0294) still finds the parents
-- 0294 brings a child's guardians into EVERY chat the child is in, and
-- finds them through `players.profile_id`. A teenager's login is no longer
-- written there (the top of this file), so the same question is asked of
-- the login as well. The rule itself is untouched.
create or replace function app_private.guardians_of(p_academy uuid, p_profile uuid)
returns setof uuid
language sql stable security definer set search_path = public as $$
  select distinct pg.profile_id
    from public.players pl
    join public.player_guardians pg
      on pg.player_id = pl.id and pg.academy_id = pl.academy_id
    join public.academy_members am
      on am.academy_id = pl.academy_id and am.profile_id = pg.profile_id
     and am.status = 'active'
   where pl.academy_id = p_academy
     and (pl.profile_id = p_profile
          or exists (select 1 from public.player_logins l
                      where l.player_id = pl.id and l.profile_id = p_profile and l.status in ('waiting', 'approved')))
     and pg.profile_id <> p_profile;
$$;
revoke all on function app_private.guardians_of(uuid, uuid) from public;
