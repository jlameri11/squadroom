-- 0530: sign-in to match hiro (Joey's master brief, 22 Dec 2026, AGENT 3 c).
--
-- "Google and Apple sign-in (Apple required once Google is offered; match
--  existing accounts by email, no duplicates), passkeys and Face ID / Touch
--  ID / fingerprint in the phone app, 'Email me a code instead' for everyone.
--  Two-step for owners/admins stays."
--
-- What the database holds for it:
--   · passkeys (WebAuthn): a public key per device or password manager.
--     Nothing secret is kept: the private key never leaves the person's
--     device, and Face ID, Touch ID or a fingerprint is how that device
--     agrees to use it. A passkey signs a person IN (a first factor); the
--     session it makes is an ordinary one, and the two-step wall for owners,
--     admins and league staff stands exactly as before (0224, 0231, 0232).
--   · passkey_challenges: the random challenge a browser must sign, used once.
--   · sign_in_aliases: a second way in to ONE account. When Apple hides a
--     person's email ("Hide My Email"), or Google's address is the one a
--     person reads but not the one they sign in with, the provider's sign-in
--     makes an account of its own; proving they own the existing account
--     (the emailed code) ties that sign-in to it, so nobody ends up with two.
--
-- All three are closed to every browser. Google and Apple themselves are
-- Supabase Auth's (no table here); they are offered only where the
-- deployment says they are set up (docs/SIGN_IN.md).

create table if not exists public.passkeys (
  id            uuid primary key default gen_random_uuid(),
  profile_id    uuid not null references public.profiles(id) on delete cascade,
  -- The authenticator's id for the credential, and its public key (COSE), both base64url.
  credential_id text not null unique check (char_length(credential_id) between 16 and 1400),
  public_key    text not null check (char_length(public_key) between 40 and 2000),
  -- COSE algorithm: -7 ES256, -8 EdDSA, -257 RS256.
  algorithm     integer not null check (algorithm in (-7, -8, -257)),
  sign_count    bigint not null default 0,
  transports    text[] not null default '{}',
  -- Synced to the person's other devices by their password manager (iCloud Keychain, Google).
  backed_up     boolean not null default false,
  device_name   text check (device_name is null or char_length(device_name) <= 60),
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz
);
create index if not exists passkeys_profile_idx on public.passkeys (profile_id);
alter table public.passkeys enable row level security;
revoke all on public.passkeys from anon, authenticated;
drop policy if exists passkeys_server_only on public.passkeys;
create policy passkeys_server_only on public.passkeys
  as restrictive for all to anon, authenticated using (false) with check (false);

create table if not exists public.passkey_challenges (
  id         uuid primary key default gen_random_uuid(),
  challenge  text not null,
  purpose    text not null check (purpose in ('register', 'sign_in')),
  profile_id uuid references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '5 minutes',
  used_at    timestamptz
);
create index if not exists passkey_challenges_expiry_idx on public.passkey_challenges (expires_at);
alter table public.passkey_challenges enable row level security;
revoke all on public.passkey_challenges from anon, authenticated;
drop policy if exists passkey_challenges_server_only on public.passkey_challenges;
create policy passkey_challenges_server_only on public.passkey_challenges
  as restrictive for all to anon, authenticated using (false) with check (false);

create table if not exists public.sign_in_aliases (
  -- The account the provider's sign-in made: it holds nothing and is nobody's membership.
  alias_id   uuid primary key references auth.users(id) on delete cascade,
  -- The person's real account.
  profile_id uuid not null references public.profiles(id) on delete cascade,
  provider   text not null check (provider in ('google', 'apple')),
  created_at timestamptz not null default now(),
  constraint sign_in_aliases_not_itself check (alias_id <> profile_id)
);
create index if not exists sign_in_aliases_profile_idx on public.sign_in_aliases (profile_id);
alter table public.sign_in_aliases enable row level security;
revoke all on public.sign_in_aliases from anon, authenticated;
drop policy if exists sign_in_aliases_server_only on public.sign_in_aliases;
create policy sign_in_aliases_server_only on public.sign_in_aliases
  as restrictive for all to anon, authenticated using (false) with check (false);

-- Settings → Sign-in: the ways this person can sign in. Their own only.
create or replace function public.my_sign_in()
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select case when auth.uid() is null then null else jsonb_build_object(
    'passkeys', coalesce((
      select jsonb_agg(jsonb_build_object('id', k.id, 'device_name', k.device_name, 'created_at', k.created_at,
                                          'last_used_at', k.last_used_at, 'backed_up', k.backed_up) order by k.created_at)
        from public.passkeys k where k.profile_id = auth.uid()), '[]'::jsonb),
    -- Google or Apple: tied to this account directly (Supabase's identities), or through an alias.
    'providers', coalesce((
      select jsonb_agg(distinct p) from (
        select jsonb_array_elements_text(coalesce(u.raw_app_meta_data -> 'providers', '[]'::jsonb)) as p
          from auth.users u where u.id = auth.uid()
        union
        select a.provider from public.sign_in_aliases a where a.profile_id = auth.uid()) x
       where p in ('google', 'apple')), '[]'::jsonb),
    'has_password', exists (select 1 from public.user_settings s where s.profile_id = auth.uid() and s.password_set_at is not null)
  ) end;
$fn$;
revoke execute on function public.my_sign_in() from public, anon;
grant execute on function public.my_sign_in() to authenticated;

-- Remove one of my own passkeys (a lost phone). The account's other ways in
-- are untouched; a passkey that is gone signs nobody in again.
create or replace function public.remove_passkey(p_passkey uuid)
returns boolean
language plpgsql volatile security definer set search_path = public as $fn$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  delete from public.passkeys where id = p_passkey and profile_id = auth.uid();
  if not found then
    raise exception 'That is not a passkey of yours.' using errcode = '42501';
  end if;
  return true;
end;
$fn$;
revoke execute on function public.remove_passkey(uuid) from public, anon;
grant execute on function public.remove_passkey(uuid) to authenticated;

-- Challenges that ran out are swept with each new one (there is no cron for
-- a table this small): anything a day old goes.
create or replace function app_private.sweep_passkey_challenges()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  delete from public.passkey_challenges where expires_at < now() - interval '1 day';
  return null;
end;
$fn$;
revoke execute on function app_private.sweep_passkey_challenges() from public, anon, authenticated;
drop trigger if exists passkey_challenges_sweep on public.passkey_challenges;
create trigger passkey_challenges_sweep after insert on public.passkey_challenges
  for each statement execute function app_private.sweep_passkey_challenges();
