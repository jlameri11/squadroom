-- 0364: the club's Code of Conduct, written by the club and signed by name.
--
-- hiro item 9 (Joey, 20 Dec 2026), behind the `conduct_deposits` switch.
--
-- 0084 gave a club versioned documents and a tick. Nobody could WRITE one in
-- the app (they were seeded), and a tick is not a signature. Here:
--
--   · a club writes its Code of Conduct in Settings → Club — one for
--     everyone, or separate ones for players, parents and coaches. Saving
--     makes a NEW VERSION; the old one is retired, and every signature keeps
--     pointing at the version that was signed (0084's rule, unchanged);
--   · it is signed with the adult's typed name, the time and the version
--     (`consent_acceptances.signed_name`);
--   · with the switch on, the DATABASE refuses a registration without it:
--     the public form and PlayFootball's Step 2 (`registration_requests`), a
--     program joined in the app and an accepted offer
--     (`program_registrations`), and a join by link or code that adds a child
--     (`join_requests`).
--
-- A DOCUMENT WRITTEN HERE IS LIVE THROUGH `live_at`, NEVER `published_at`.
-- Every older reader of consent_documents — the form's tick boxes
-- (public_programs), check_registration, outstanding_consents and Home's
-- "Sign 1 form", my_family and set_consent — asks for `published_at is not
-- null`. So a Code of Conduct written in the editor is invisible to all of
-- them: with the switch off registration is exactly what it was, and with it
-- on the document is never ALSO a tick box. The old seeded documents are
-- untouched and keep working as ticks.
--
-- Everything asks app_private.conduct_document(), which answers null when the
-- club has not added the switch — so every requirement below is dormant
-- until it has, and until the club has written something to sign.

alter table public.consent_documents
  add column if not exists audience text,
  add column if not exists live_at  timestamptz;

do $$ begin
  alter table public.consent_documents
    add constraint consent_documents_audience_check
    check (audience is null or audience in ('everyone', 'players', 'parents', 'coaches'));
exception when duplicate_object then null; end $$;

-- A document from the editor is a Code of Conduct and is never "published"
-- in 0084's sense (see above).
do $$ begin
  alter table public.consent_documents
    add constraint consent_documents_editor_shape
    check (audience is null or (kind = 'code_of_conduct' and published_at is null and not required));
exception when duplicate_object then null; end $$;

-- Versions count per audience: the parents' v3 and the coaches' v1 are
-- different documents. (0084's key was academy, kind, version.)
alter table public.consent_documents drop constraint if exists consent_documents_version_key;
create unique index if not exists consent_documents_version_key
  on public.consent_documents (academy_id, kind, coalesce(audience, ''), version);

alter table public.consent_acceptances
  add column if not exists signed_name text;
do $$ begin
  alter table public.consent_acceptances
    add constraint consent_acceptances_signed_name_check
    check (signed_name is null or length(btrim(signed_name)) between 2 and 120);
exception when duplicate_object then null; end $$;

-- The signature rides on the request until the club approves it and there
-- is a child to sign for.
alter table public.registration_requests
  add column if not exists conduct_document_id uuid references public.consent_documents(id) on delete set null,
  add column if not exists conduct_signed_name text,
  add column if not exists conduct_signed_at   timestamptz;
alter table public.join_requests
  add column if not exists conduct_document_id uuid references public.consent_documents(id) on delete set null,
  add column if not exists conduct_signed_name text,
  add column if not exists conduct_signed_at   timestamptz;

-- ---------------------------------------------------------------------------
-- The one question: which document does this person sign at this club?
-- Null when the switch is off or nothing has been written — and then nothing
-- below asks for anything.
-- ---------------------------------------------------------------------------
create or replace function app_private.conduct_document(p_academy uuid, p_audience text)
returns uuid
language sql stable security definer set search_path = public as $fn$
  select d.id
    from public.consent_documents d
   where d.academy_id = p_academy
     and d.kind = 'code_of_conduct'
     and d.audience in (p_audience, 'everyone')
     and d.live_at is not null
     and d.retired_at is null
     and app_private.feature_on(p_academy, 'conduct_deposits')
   order by (d.audience = p_audience) desc, d.version desc
   limit 1;
$fn$;

/** Has the current Code of Conduct been signed for this player — by a parent, or by the player for themselves? */
create or replace function app_private.conduct_signed(p_player uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select exists (
    select 1
      from public.players pl
      join public.consent_acceptances a on a.player_id = pl.id and a.academy_id = pl.academy_id
     where pl.id = p_player
       and a.accepted
       and a.signed_name is not null
       and a.document_id in (app_private.conduct_document(pl.academy_id, 'parents'),
                             app_private.conduct_document(pl.academy_id, 'players')));
$fn$;

revoke execute on function app_private.conduct_document(uuid, text) from public, anon;
revoke execute on function app_private.conduct_signed(uuid) from public, anon;

-- ---------------------------------------------------------------------------
-- The club writes it.
-- ---------------------------------------------------------------------------
create or replace function public.publish_conduct(p_academy uuid, p_audience text, p_title text, p_body text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_me    uuid := auth.uid();
  v_old   public.consent_documents;
  v_title text := btrim(coalesce(p_title, ''));
  v_body  text := btrim(coalesce(p_body, ''));
  v_next  integer;
  v_id    uuid;
begin
  if v_me is null or not coalesce(app_private.is_academy_staff(p_academy), false) then
    raise exception 'only the club''s owner or an admin writes its Code of Conduct' using errcode = '42501';
  end if;
  if not app_private.feature_on(p_academy, 'conduct_deposits') then
    raise exception 'add "Code of conduct and deposits" under More → Add features first' using errcode = '42501';
  end if;
  if p_audience is null or p_audience not in ('everyone', 'players', 'parents', 'coaches') then
    raise exception 'a Code of Conduct is for everyone, players, parents or coaches' using errcode = '22023';
  end if;
  if length(v_title) < 3 or length(v_title) > 120 then
    raise exception 'give it a title' using errcode = '22023';
  end if;
  if length(v_body) < 20 then
    raise exception 'write the Code of Conduct first — a few sentences at least' using errcode = '22023';
  end if;
  if length(v_body) > 20000 then
    raise exception 'that is too long to sign on a phone — keep it under 20,000 characters' using errcode = '22023';
  end if;

  select * into v_old from public.consent_documents d
   where d.academy_id = p_academy and d.kind = 'code_of_conduct' and d.audience = p_audience
     and d.live_at is not null and d.retired_at is null
   order by d.version desc limit 1;
  -- The same words again are the same version: nobody is asked to sign twice.
  if v_old.id is not null and v_old.body = v_body and v_old.title = v_title then
    return jsonb_build_object('id', v_old.id, 'version', v_old.version, 'changed', false);
  end if;

  select coalesce(max(d.version), 0) + 1 into v_next from public.consent_documents d
   where d.academy_id = p_academy and d.kind = 'code_of_conduct' and d.audience = p_audience;

  update public.consent_documents set retired_at = now()
   where academy_id = p_academy and kind = 'code_of_conduct' and audience = p_audience
     and live_at is not null and retired_at is null;

  insert into public.consent_documents (academy_id, kind, title, version, body, required, audience, live_at, created_by)
  values (p_academy, 'code_of_conduct', v_title, v_next, v_body, false, p_audience, now(), v_me)
  returning id into v_id;

  perform app_private.log_activity(p_academy, 'conduct_published', 'academy', p_academy, v_title,
                                   jsonb_build_object('audience', p_audience, 'version', v_next));
  return jsonb_build_object('id', v_id, 'version', v_next, 'changed', true);
end;
$fn$;

/** Stop keeping a separate one (players, parents or coaches then sign the one for everyone), or stop asking at all. */
create or replace function public.retire_conduct(p_academy uuid, p_audience text)
returns integer
language plpgsql volatile security definer set search_path = public as $fn$
declare
  n integer;
begin
  if auth.uid() is null or not coalesce(app_private.is_academy_staff(p_academy), false) then
    raise exception 'only the club''s owner or an admin changes its Code of Conduct' using errcode = '42501';
  end if;
  update public.consent_documents set retired_at = now()
   where academy_id = p_academy and kind = 'code_of_conduct' and audience = p_audience
     and live_at is not null and retired_at is null;
  get diagnostics n = row_count;
  return n;
end;
$fn$;

/** The editor's screen: what is live for each audience, every version before it, and how many signed each. */
create or replace function public.conduct_documents(p_academy uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
begin
  if auth.uid() is null or not coalesce(app_private.is_academy_staff(p_academy), false) then
    return null;
  end if;
  return jsonb_build_object(
    'on', app_private.feature_on(p_academy, 'conduct_deposits'),
    'documents', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', d.id, 'audience', d.audience, 'title', d.title, 'body', d.body, 'version', d.version,
               'live_at', d.live_at, 'retired_at', d.retired_at,
               'signed', (select count(*) from public.consent_acceptances a
                           where a.document_id = d.id and a.accepted and a.signed_name is not null))
             order by d.audience, d.version desc)
        from public.consent_documents d
       where d.academy_id = p_academy and d.kind = 'code_of_conduct' and d.audience is not null and d.live_at is not null
    ), '[]'::jsonb));
end;
$fn$;

-- ---------------------------------------------------------------------------
-- A person reads it, and signs.
-- ---------------------------------------------------------------------------
/** What p_for ('parents', 'players' or 'coaches') signs at this club now. Null: nothing to sign. */
create or replace function public.conduct_to_sign(p_academy uuid, p_for text default 'parents')
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object('id', d.id, 'title', d.title, 'body', d.body, 'version', d.version, 'audience', d.audience)
    from public.consent_documents d
   -- a signed-in person, or the club's own server drawing the join page
   where (auth.uid() is not null or coalesce(auth.role(), '') = 'service_role')
     and d.id = app_private.conduct_document(p_academy, case when p_for in ('players', 'coaches') then p_for else 'parents' end);
$fn$;

/**
 * Sign the current Code of Conduct: a guardian for their child, a player
 * (an adult, or 13 and over with their own login) for themselves, or — with
 * no player — a coach or helper for themselves. The typed name, the time and
 * the version are what is kept. Signing a second time re-dates it.
 */
create or replace function public.sign_conduct(p_academy uuid, p_player uuid, p_name text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_me       uuid := auth.uid();
  v_name     text := btrim(coalesce(p_name, ''));
  v_player   public.players;
  v_academy  uuid := p_academy;
  v_audience text;
  v_doc      public.consent_documents;
begin
  if v_me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if length(v_name) < 2 or length(v_name) > 120 then
    raise exception 'type your full name to sign' using errcode = '22023';
  end if;
  if p_player is null then
    if not coalesce(app_private.is_academy_member(v_academy), false) then
      raise exception 'that club is not yours' using errcode = '42501';
    end if;
    v_audience := 'coaches';
  else
    select * into v_player from public.players where id = p_player;
    if v_player.id is null or not coalesce(app_private.is_guardian_of(p_player), false) then
      raise exception 'only a parent or the player signs for a player' using errcode = '42501';
    end if;
    v_academy := v_player.academy_id;
    v_audience := case when v_player.profile_id = v_me then 'players' else 'parents' end;
  end if;

  select * into v_doc from public.consent_documents
   where id = app_private.conduct_document(v_academy, v_audience);
  if v_doc.id is null then
    raise exception 'this club has no Code of Conduct to sign' using errcode = '22023';
  end if;

  insert into public.consent_acceptances (academy_id, document_id, profile_id, player_id, accepted, accepted_at, signed_name)
  values (v_academy, v_doc.id, v_me, p_player, true, now(), v_name)
  on conflict (document_id, profile_id, player_id)
  do update set accepted = true, accepted_at = now(), signed_name = excluded.signed_name;

  return jsonb_build_object('document_id', v_doc.id, 'version', v_doc.version, 'title', v_doc.title, 'signed_at', now());
end;
$fn$;

/**
 * Settings → Family: for each child of mine (and for me, where I play), the
 * Code of Conduct there is to sign and what was signed — the words of the
 * version that was signed, whoever signed it, and when.
 */
create or replace function public.my_conduct()
returns jsonb
language sql stable security definer set search_path = public as $fn$
  select coalesce(jsonb_agg(x.row order by x.club, x.player), '[]'::jsonb)
    from (
      select a.name as club, pl.full_name as player,
             jsonb_build_object(
               'player_id', pl.id, 'player', pl.full_name, 'academy_id', pl.academy_id, 'club', a.name,
               'mine', pl.profile_id = auth.uid(),
               'current', (select jsonb_build_object('id', d.id, 'title', d.title, 'body', d.body, 'version', d.version)
                             from public.consent_documents d where d.id = cur.id),
               'signed', (select jsonb_build_object('name', s.signed_name, 'at', s.accepted_at, 'version', d.version,
                                                    'title', d.title, 'body', d.body, 'by_me', s.profile_id = auth.uid(),
                                                    'current', d.id = cur.id)
                            from public.consent_acceptances s
                            join public.consent_documents d on d.id = s.document_id
                           where s.player_id = pl.id and s.accepted and s.signed_name is not null and d.audience is not null
                             -- a parent's signature for a parent, the player's own for the player
                             and (s.profile_id = auth.uid()) = true
                           order by s.accepted_at desc limit 1),
               'signed_by_other', (select jsonb_build_object('name', s.signed_name, 'at', s.accepted_at, 'version', d.version)
                                     from public.consent_acceptances s
                                     join public.consent_documents d on d.id = s.document_id
                                    where s.player_id = pl.id and s.accepted and s.signed_name is not null
                                      and d.audience is not null and s.profile_id <> auth.uid()
                                    order by s.accepted_at desc limit 1)
             ) as row
        from public.players pl
        join public.academies a on a.id = pl.academy_id
        cross join lateral (
          select app_private.conduct_document(pl.academy_id, case when pl.profile_id = auth.uid() then 'players' else 'parents' end) as id
        ) cur
       where (pl.profile_id = auth.uid()
              or exists (select 1 from public.player_guardians pg where pg.player_id = pl.id and pg.profile_id = auth.uid()))
         and (cur.id is not null
              or exists (select 1 from public.consent_acceptances s
                           join public.consent_documents d on d.id = s.document_id
                          where s.player_id = pl.id and s.signed_name is not null and d.audience is not null))
    ) x;
$fn$;

/**
 * The club's side: who has signed and who has not, for one program's
 * registrations or for every registered player. The club's staff and the
 * Registrar. A count, and a row each.
 */
create or replace function public.conduct_signatures(p_academy uuid, p_program uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_rows jsonb;
begin
  if auth.uid() is null
     or not (coalesce(app_private.is_academy_staff(p_academy), false)
             or coalesce(app_private.may_run_club(p_academy, 'registrations'), false)) then
    return null;
  end if;
  if app_private.conduct_document(p_academy, 'parents') is null
     and app_private.conduct_document(p_academy, 'players') is null then
    return jsonb_build_object('asked', false, 'signed', 0, 'unsigned', 0, 'rows', '[]'::jsonb);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'player_id', x.player_id, 'player', x.player, 'registration_id', x.registration_id,
           'signed', x.sig is not null,
           'signed_name', x.sig->>'name', 'signed_at', x.sig->>'at', 'version', (x.sig->>'version')::integer,
           'player_signed', x.own)
         order by (x.sig is not null), x.player), '[]'::jsonb)
    into v_rows
    from (
      select distinct on (pl.id) pl.id as player_id, pl.full_name as player, r.id as registration_id,
             (select jsonb_build_object('name', s.signed_name, 'at', s.accepted_at, 'version', d.version)
                from public.consent_acceptances s
                join public.consent_documents d on d.id = s.document_id
               where s.player_id = pl.id and s.accepted and s.signed_name is not null
                 and s.document_id in (app_private.conduct_document(p_academy, 'parents'),
                                       app_private.conduct_document(p_academy, 'players'))
               order by s.accepted_at desc limit 1) as sig,
             exists (select 1 from public.consent_acceptances s
                      where s.player_id = pl.id and s.accepted and s.signed_name is not null
                        and s.profile_id = pl.profile_id
                        and s.document_id = app_private.conduct_document(p_academy, 'players')) as own
        from public.program_registrations r
        join public.players pl on pl.id = r.player_id
       where r.academy_id = p_academy
         and r.status in ('pending', 'approved', 'waitlisted')
         and (p_program is null or r.program_id = p_program)
       order by pl.id, r.created_at desc
    ) x;
  return jsonb_build_object(
    'asked', true,
    'signed', (select count(*) from jsonb_array_elements(v_rows) e where (e->>'signed')::boolean),
    'unsigned', (select count(*) from jsonb_array_elements(v_rows) e where not (e->>'signed')::boolean),
    'rows', v_rows);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- The database refuses a registration without it.
-- ---------------------------------------------------------------------------

-- 1. The public form, PlayFootball's Step 2, and an adult registering as a
--    coach, manager, volunteer or referee: the request carries the document
--    and the typed name.
create or replace function public.registration_requests_conduct()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  v_doc uuid;
begin
  v_doc := app_private.conduct_document(new.academy_id,
             case when coalesce(new.register_as, 'player') <> 'player' then 'coaches'
                  when coalesce(new.for_self, false) then 'players'
                  else 'parents' end);
  if v_doc is null then
    -- Nothing to sign here: nothing is kept either.
    new.conduct_document_id := null;
    new.conduct_signed_name := null;
    new.conduct_signed_at := null;
    return new;
  end if;
  if new.conduct_document_id is distinct from v_doc
     or length(btrim(coalesce(new.conduct_signed_name, ''))) < 2 then
    raise exception 'Sign the Code of Conduct to register — read it and type your full name.' using errcode = '22023';
  end if;
  new.conduct_signed_name := btrim(new.conduct_signed_name);
  new.conduct_signed_at := now();
  return new;
end;
$fn$;
drop trigger if exists registration_requests_conduct on public.registration_requests;
create trigger registration_requests_conduct
  before insert on public.registration_requests
  for each row execute function public.registration_requests_conduct();

--    Once the club approves there is a player (or, for a role, a member) to
--    sign for: the signature becomes an acceptance of that version.
create or replace function public.registration_requests_conduct_kept()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if new.conduct_document_id is null or new.conduct_signed_name is null or new.profile_id is null then
    return new;
  end if;
  if (new.player_id is not null and old.player_id is null)
     or (new.status = 'approved' and old.status is distinct from 'approved') then
    if new.player_id is not null or coalesce(new.register_as, 'player') <> 'player' then
      insert into public.consent_acceptances (academy_id, document_id, profile_id, player_id, accepted, accepted_at, signed_name)
      values (new.academy_id, new.conduct_document_id, new.profile_id, new.player_id, true,
              coalesce(new.conduct_signed_at, now()), new.conduct_signed_name)
      on conflict (document_id, profile_id, player_id) do nothing;
    end if;
  end if;
  return new;
end;
$fn$;
drop trigger if exists registration_requests_conduct_kept on public.registration_requests;
create trigger registration_requests_conduct_kept
  after update on public.registration_requests
  for each row execute function public.registration_requests_conduct_kept();

-- 2. A program joined in the app, and an accepted offer: the family's own
--    registration needs the signature there already. The club's server
--    (approving a request the trigger above already checked) and the club's
--    staff adding somebody else's child by hand are not the family.
create or replace function public.program_registrations_conduct()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if auth.uid() is null then
    return new;
  end if;
  if coalesce(app_private.is_academy_staff(new.academy_id), false)
     and not coalesce(app_private.is_guardian_of(new.player_id), false) then
    return new;
  end if;
  if app_private.conduct_document(new.academy_id, 'parents') is null
     and app_private.conduct_document(new.academy_id, 'players') is null then
    return new;
  end if;
  if not app_private.conduct_signed(new.player_id) then
    raise exception 'Sign the Code of Conduct first — read it and type your full name.' using errcode = '22023';
  end if;
  return new;
end;
$fn$;
drop trigger if exists program_registrations_conduct on public.program_registrations;
create trigger program_registrations_conduct
  before insert on public.program_registrations
  for each row execute function public.program_registrations_conduct();

-- 3. A join by link or code that adds a child.
create or replace function public.join_requests_conduct()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  v_doc uuid;
begin
  if coalesce(array_length(new.children_names, 1), 0) = 0
     and coalesce(jsonb_array_length(case when jsonb_typeof(new.children) = 'array' then new.children else '[]'::jsonb end), 0) = 0 then
    new.conduct_document_id := null;
    new.conduct_signed_name := null;
    new.conduct_signed_at := null;
    return new;
  end if;
  v_doc := app_private.conduct_document(new.academy_id, 'parents');
  if v_doc is null then
    new.conduct_document_id := null;
    new.conduct_signed_name := null;
    new.conduct_signed_at := null;
    return new;
  end if;
  if new.conduct_document_id is distinct from v_doc
     or length(btrim(coalesce(new.conduct_signed_name, ''))) < 2 then
    raise exception 'Sign the Code of Conduct to add your child — read it and type your full name.' using errcode = '22023';
  end if;
  new.conduct_signed_name := btrim(new.conduct_signed_name);
  new.conduct_signed_at := now();
  return new;
end;
$fn$;
drop trigger if exists join_requests_conduct on public.join_requests;
create trigger join_requests_conduct
  before insert on public.join_requests
  for each row execute function public.join_requests_conduct();

/**
 * The join is approved and the children exist: the signature the request
 * carried is kept against each of them. Called by the approval route with
 * the service role, once per approval; a second call changes nothing.
 */
create or replace function public.keep_join_conduct(p_request uuid, p_players uuid[])
returns integer
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_req public.join_requests;
  n     integer := 0;
begin
  select * into v_req from public.join_requests where id = p_request;
  if v_req.id is null or v_req.conduct_document_id is null or v_req.conduct_signed_name is null or v_req.profile_id is null then
    return 0;
  end if;
  insert into public.consent_acceptances (academy_id, document_id, profile_id, player_id, accepted, accepted_at, signed_name)
  select v_req.academy_id, v_req.conduct_document_id, v_req.profile_id, pl.id, true,
         coalesce(v_req.conduct_signed_at, now()), v_req.conduct_signed_name
    from public.players pl
   where pl.id = any (p_players) and pl.academy_id = v_req.academy_id
  on conflict (document_id, profile_id, player_id) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$fn$;

-- ---------------------------------------------------------------------------
-- Who may call what. Trigger functions are nobody's to call.
-- ---------------------------------------------------------------------------
revoke execute on function public.registration_requests_conduct() from public, anon, authenticated;
revoke execute on function public.registration_requests_conduct_kept() from public, anon, authenticated;
revoke execute on function public.program_registrations_conduct() from public, anon, authenticated;
revoke execute on function public.join_requests_conduct() from public, anon, authenticated;
revoke execute on function public.keep_join_conduct(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.keep_join_conduct(uuid, uuid[]) to service_role;

revoke execute on function public.publish_conduct(uuid, text, text, text) from public, anon;
revoke execute on function public.retire_conduct(uuid, text) from public, anon;
revoke execute on function public.conduct_documents(uuid) from public, anon;
revoke execute on function public.conduct_to_sign(uuid, text) from public, anon;
revoke execute on function public.sign_conduct(uuid, uuid, text) from public, anon;
revoke execute on function public.my_conduct() from public, anon;
revoke execute on function public.conduct_signatures(uuid, uuid) from public, anon;
grant execute on function public.publish_conduct(uuid, text, text, text) to authenticated;
grant execute on function public.retire_conduct(uuid, text) to authenticated;
grant execute on function public.conduct_documents(uuid) to authenticated;
grant execute on function public.conduct_to_sign(uuid, text) to authenticated;
grant execute on function public.sign_conduct(uuid, uuid, text) to authenticated;
grant execute on function public.my_conduct() to authenticated;
grant execute on function public.conduct_signatures(uuid, uuid) to authenticated;
