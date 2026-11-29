-- 0294 — what the security pass found in the database (26–29 Nov 2026).
-- docs/SECURITY_REVIEW.md has each finding; the letters below are its.
--
-- A CHILD IS NEVER ALONE WITH AN ADULT IN A PRIVATE CHAT. The rule lived in
-- two triggers that looked only at 'direct' and 'custom' chats and only at
-- INSERT and DELETE. Around them:
--   C-1  a coach could make a 'team'-typed chat of himself and one child;
--   C-2  a host could UPDATE a member row's profile_id to a child (no trigger
--        fires on update);
--   C-3  any member could set their own row's role to 'host', then retype the
--        chat so the rule stopped applying;
--   C-4  a coach could write himself in as a child's guardian (and take the
--        real parents out), which is who the rule trusts;
--   C-5  a coach could make a child an adult by editing the date of birth;
--   C-6  "is a minor" was asked per club, so a child was an adult in a club
--        that had no player record for them.
-- No child has a login yet (player_logins is empty), so none of this had
-- happened. It is closed before one does.

-- C-2, C-3: a member's row is theirs to mute and to mark read, nothing else.
-- Who is in a chat changes by insert and delete, where the triggers are.
revoke update on public.channel_members from authenticated, anon;
grant update (muted, last_read_at) on public.channel_members to authenticated;

-- C-3: a host changes what a chat is called and how it is posted in — not
-- what kind of chat it is or whose.
revoke update on public.channels from authenticated, anon;
grant update (name, description, icon_url, posting_mode, restrictions, status, archived_at, updated_at) on public.channels to authenticated;

create or replace function app_private.channel_member_is_fixed()
returns trigger language plpgsql set search_path = public, app_private as $$
begin
  if new.profile_id is distinct from old.profile_id
     or new.channel_id is distinct from old.channel_id
     or new.academy_id is distinct from old.academy_id then
    raise exception 'a chat member is added or removed, never rewritten' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists channel_members_fixed on public.channel_members;
create trigger channel_members_fixed before update on public.channel_members
  for each row execute function app_private.channel_member_is_fixed();

-- C-6: a child is a child everywhere.
create or replace function app_private.is_minor_anywhere(p_profile uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.players pl
     where pl.profile_id = p_profile
       and (pl.dob is null or pl.dob > current_date - interval '18 years'));
$$;
revoke all on function app_private.is_minor_anywhere(uuid) from public, anon;

-- C-1, C-6: the rule for every chat whose members are written down, whatever
-- its type. A child comes with their parents or not at all.
create or replace function public.on_channel_member_minor_added()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_type      public.channel_type;
  v_guardians uuid[];
  v_name      text;
begin
  select type into v_type from public.channels where id = new.channel_id;
  if v_type is null then
    return new;
  end if;

  if not (app_private.is_minor_profile(new.academy_id, new.profile_id) or app_private.is_minor_anywhere(new.profile_id)) then
    return new;
  end if;

  select array_agg(g) into v_guardians
    from app_private.guardians_of(new.academy_id, new.profile_id) as g;

  select coalesce(nullif(btrim(p.full_name), ''), pl.full_name, 'This player')
    into v_name
    from public.profiles p
    left join public.players pl
      on pl.profile_id = p.id and pl.academy_id = new.academy_id
   where p.id = new.profile_id
   limit 1;

  if v_guardians is null then
    raise exception '% has no parent or guardian in Squadroom, so they can''t be added to a private chat. Message them in the team channel instead, or add a guardian first.', coalesce(v_name, 'This player')
      using errcode = '42501';
  end if;

  insert into public.channel_members (academy_id, channel_id, profile_id, role)
  select new.academy_id, new.channel_id, g, 'member'
    from unnest(v_guardians) as g
  on conflict (channel_id, profile_id) do nothing;

  if v_type::text = 'direct' then
    update public.channels
       set name = coalesce(name, v_name || ' + parents')
     where id = new.channel_id;
  end if;

  return new;
end $$;

create or replace function public.on_channel_member_guardian_removed()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_type public.channel_type;
begin
  -- During a cascade the channel is already gone. Nothing to protect.
  select type into v_type from public.channels where id = old.channel_id;
  if v_type is null then
    return old;
  end if;

  delete from public.channel_members cm
   where cm.channel_id = old.channel_id
     and cm.profile_id <> old.profile_id
     and (app_private.is_minor_profile(cm.academy_id, cm.profile_id) or app_private.is_minor_anywhere(cm.profile_id))
     and not exists (
       select 1 from public.channel_members g
        where g.channel_id = cm.channel_id
          and g.profile_id in (select app_private.guardians_of(cm.academy_id, cm.profile_id))
     );

  return old;
end $$;
revoke all on function public.on_channel_member_minor_added() from public, anon, authenticated;
revoke all on function public.on_channel_member_guardian_removed() from public, anon, authenticated;

-- C-4: who a child's parents are. A coach may still link a parent (adding a
-- player by hand does), but nobody writes THEMSELVES in as a guardian — that
-- comes from a registration or a join a club approved, through the server —
-- and only the club's owner or admin unlinks one.
drop policy if exists player_guardians_write on public.player_guardians;
drop policy if exists player_guardians_insert on public.player_guardians;
drop policy if exists player_guardians_update on public.player_guardians;
drop policy if exists player_guardians_delete on public.player_guardians;
create policy player_guardians_insert on public.player_guardians for insert to authenticated
  with check ((select app_private.is_academy_coach(academy_id)) and profile_id <> (select auth.uid()));
create policy player_guardians_update on public.player_guardians for update to authenticated
  using ((select app_private.is_academy_staff(academy_id)))
  with check ((select app_private.is_academy_staff(academy_id)) and profile_id <> (select auth.uid()));
create policy player_guardians_delete on public.player_guardians for delete to authenticated
  using ((select app_private.is_academy_staff(academy_id)));

-- C-5: a child with their own sign-in does not become an adult because a
-- coach edited a date. The club's owner or admin corrects a wrong one.
create or replace function app_private.a_child_stays_a_child()
returns trigger language plpgsql security definer set search_path = public, app_private as $$
begin
  if old.profile_id is not null
     and (old.dob is null or old.dob > current_date - interval '18 years')
     and new.dob is not null and new.dob <= current_date - interval '18 years'
     and auth.uid() is not null
     and coalesce(auth.jwt() ->> 'role', '') <> 'service_role'
     and not coalesce(app_private.is_academy_staff(old.academy_id), false) then
    raise exception 'this player has their own sign-in as a child — the club''s owner or admin corrects their date of birth' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists players_child_stays_child on public.players;
create trigger players_child_stays_child before update of dob on public.players
  for each row execute function app_private.a_child_stays_a_child();

-- UPLOADS.
-- U-1: seeing a child's ID photo (the other team's manager and the referee
-- do, on match day) was also the right to replace or delete it. Writing is
-- now the family's and the child's own club's.
create or replace function app_private.may_write_photo(p_name text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  v_player uuid := app_private.photo_path_player(p_name);
  v_academy uuid;
  v_folder text[] := storage.foldername(p_name);
begin
  if coalesce(v_folder[2], '') in ('pending', 'staff') then
    begin
      v_academy := v_folder[1]::uuid;
    exception when others then
      return false;
    end;
    if v_folder[2] = 'staff' and v_folder[3] is not null and v_folder[3] = auth.uid()::text then
      return coalesce(app_private.is_academy_member(v_academy), false);
    end if;
    return coalesce(app_private.is_academy_staff(v_academy), false)
        or (v_folder[2] = 'pending' and coalesce(app_private.is_academy_coach(v_academy), false))
        or app_private.may_run_club(v_academy, 'registrations');
  end if;
  if v_player is null then return false; end if;
  select academy_id into v_academy from public.players where id = v_player;
  if v_academy is null or v_folder[1] <> v_academy::text then
    return false;
  end if;
  return coalesce(app_private.is_guardian_of(v_player), false)
      or coalesce(app_private.is_academy_coach(v_academy), false)
      or app_private.may_run_club(v_academy, 'registrations');
end $$;
revoke all on function app_private.may_write_photo(text) from public, anon;
grant execute on function app_private.may_write_photo(text) to authenticated;

drop policy if exists "player photos written by family and coaches" on storage.objects;
drop policy if exists "player photos replaced by family and coaches" on storage.objects;
drop policy if exists "player photos removed by family and coaches" on storage.objects;
create policy "player photos written by family and coaches" on storage.objects for insert to authenticated
  with check (bucket_id = 'player-photos' and app_private.may_write_photo(name));
create policy "player photos replaced by family and coaches" on storage.objects for update to authenticated
  using (bucket_id = 'player-photos' and app_private.may_write_photo(name))
  with check (bucket_id = 'player-photos' and app_private.may_write_photo(name));
create policy "player photos removed by family and coaches" on storage.objects for delete to authenticated
  using (bucket_id = 'player-photos' and app_private.may_write_photo(name));

-- U-2: your own staff-photo folder is yours in a club you belong to, not in
-- any club whose id you can type.
create or replace function app_private.may_see_photo(p_name text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  v_player uuid := app_private.photo_path_player(p_name);
  v_academy uuid;
  v_folder text[] := storage.foldername(p_name);
begin
  if coalesce(v_folder[2], '') = 'pending' then
    begin
      v_academy := v_folder[1]::uuid;
    exception when others then
      return false;
    end;
    return coalesce(app_private.is_academy_coach(v_academy), false) or app_private.may_run_club(v_academy, 'registrations');
  end if;
  if coalesce(v_folder[2], '') = 'staff' then
    begin
      v_academy := v_folder[1]::uuid;
    exception when others then
      return false;
    end;
    return (v_folder[3] is not null and v_folder[3] = auth.uid()::text and coalesce(app_private.is_academy_member(v_academy), false))
        or coalesce(app_private.is_academy_staff(v_academy), false)
        or app_private.may_run_club(v_academy, 'registrations');
  end if;
  if v_player is null then return false; end if;
  select academy_id into v_academy from public.players where id = v_player;
  if v_academy is null or v_folder[1] <> v_academy::text then
    return false;
  end if;
  return app_private.may_see_card(v_player);
end $$;

-- U-3: a sponsor's logo is a picture. The screen never made an SVG; the
-- bucket no longer takes one.
update storage.buckets set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'] where id = 'sponsor-logos';

-- U-4: a screenshot to read is one in your own folder.
drop policy if exists event_scans_own on public.event_scans;
create policy event_scans_own on public.event_scans for all to authenticated
  using (profile_id = (select auth.uid()) and (select app_private.is_academy_member(academy_id)))
  with check (profile_id = (select auth.uid()) and (select app_private.is_academy_member(academy_id))
              and (storage_path is null or storage_path like academy_id::text || '/' || (select auth.uid())::text || '/%'));

-- GUESSING.
-- R-1: one counter for tries the server wants to cap — by a hash of the
-- address they came from, never the address. Server only.
create table if not exists public.security_attempts (
  id bigint generated always as identity primary key,
  kind text not null,
  key_hash text not null,
  at timestamptz not null default now()
);
create index if not exists security_attempts_lookup on public.security_attempts (kind, key_hash, at desc);
alter table public.security_attempts enable row level security;
drop policy if exists security_attempts_server_only on public.security_attempts;
create policy security_attempts_server_only on public.security_attempts as restrictive for all to anon, authenticated using (false) with check (false);
revoke all on public.security_attempts from anon, authenticated;

-- Counts this try and says whether it is still within the cap.
create or replace function public.attempt_allowed(p_kind text, p_key text, p_max integer, p_minutes integer)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare n integer;
begin
  delete from public.security_attempts where at < now() - interval '1 day';
  insert into public.security_attempts (kind, key_hash) values (p_kind, md5(coalesce(p_key, 'unknown')));
  select count(*) into n from public.security_attempts
   where kind = p_kind and key_hash = md5(coalesce(p_key, 'unknown')) and at > now() - make_interval(mins => p_minutes);
  return n <= p_max;
end $$;
revoke all on function public.attempt_allowed(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.attempt_allowed(text, text, integer, integer) to service_role;

-- R-2: a team code is six characters; a stranger could ask "is this one?"
-- as fast as they liked. Misses are now counted by where they come from, and
-- after 300 in an hour that address is told nothing for the rest of it.
create or replace function public.public_captain_team(p_slug text, p_code text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_comp public.competitions;
  e      public.competition_entries;
  v_fee  integer;
  v_n    integer;
  v_from text := md5(coalesce(
    nullif(current_setting('request.headers', true), '')::json ->> 'cf-connecting-ip',
    split_part(nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for', ',', 1),
    'unknown'));
begin
  if (select count(*) from public.security_attempts
       where kind = 'team_code_miss' and key_hash = v_from and at > now() - interval '1 hour') >= 300 then
    return null;
  end if;
  select * into v_comp from public.competitions
   where public_slug = p_slug and published_at is not null and public_slug is not null;
  if v_comp.id is null or not app_private.feature_on(v_comp.organiser_id, 'team_creator') then
    return null;
  end if;
  select * into e from public.competition_entries where competition_id = v_comp.id and join_code = upper(btrim(p_code));
  if e.id is null then
    insert into public.security_attempts (kind, key_hash) values ('team_code_miss', v_from);
    return null;
  end if;
  v_fee := app_private.fee_for(v_comp.id, e.division);
  select count(*) into v_n from public.entry_squads s where s.entry_id = e.id;
  return jsonb_build_object(
    'competition', v_comp.name, 'season', v_comp.season,
    'organiser', (select a.name from public.academies a where a.id = v_comp.organiser_id),
    'team_name', e.display_name, 'division', e.division,
    'squad_size', e.squad_size, 'members', v_n, 'open', e.squad_size is null or v_n < e.squad_size,
    'pay_mode', e.pay_mode, 'fee_cents', v_fee,
    'share_cents', case when e.pay_mode = 'split' and v_fee is not null and coalesce(e.squad_size, 0) > 0 then ceil(v_fee::numeric / e.squad_size)::integer end,
    'has_captain', e.captain_id is not null);
end $$;
