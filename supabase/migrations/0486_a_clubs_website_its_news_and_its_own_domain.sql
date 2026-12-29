-- 0486: the club website — what the club keeps (hiro item 36; switch
-- `club_site`).
--
-- hiro: "The club's public site on /[slug] and its own domain (setup steps
-- for the club): Home with live match centre and news, Teams, Fixtures &
-- results, Ladders, News (simple staff posts), Sponsors, About, Register.
-- Crest and colours, auto-updated, fast on a phone, no separate login."
--
-- What was there: the front door (`/{slug}`: `public_academy`, 0133 — the
-- programs open and the competitions' links), the public match centres
-- (`/c/{slug}`), sponsors on them (`academy_sponsors`, 0205), and
-- `public_club_live_today` (0454) written for this item.
--
-- This migration is the club's own side; 0487 is what a stranger may read.
--
--   · `club_site_settings` — the About words, a line under the name, and
--     whether training times are shown.
--   · `club_news`          — a staff post: a title, the words, one picture,
--     published or not. A picture cannot be published until a member of
--     staff has confirmed "no child is identifiable in it, or we have
--     consent"; a post comes down in one call.
--   · `club_domains`       — a domain the club owns, pointed at Squadroom:
--     the domain → the club, and whether the DNS record was seen
--     (`verified_at`). Only a verified domain is ever routed.
--   · the `club-news` bucket — public, like the crests: a club's staff write
--     into their own club's folder.
--
-- THE PUBLIC RULES ARE ABSOLUTE and are kept here, in the database:
--   never a child's name or photo, never a roster, never anyone's contact
--   details. The words a club types (About, a news post) are refused if they
--   hold an email address or a phone number; nothing else on the site is
--   typed — it is team names, fixtures, scores and ladders the leagues
--   already publish.
--
-- Who writes: the club's owners and admins, the President and the Secretary.

create table if not exists public.club_site_settings (
  academy_id    uuid primary key references public.academies(id) on delete cascade,
  tagline       text check (tagline is null or length(tagline) <= 120),
  about         text check (about is null or length(about) <= 6000),
  show_training boolean not null default false,
  updated_by    uuid references public.profiles(id) on delete set null,
  updated_at    timestamptz not null default now()
);

create table if not exists public.club_news (
  id              uuid primary key default gen_random_uuid(),
  academy_id      uuid not null references public.academies(id) on delete cascade,
  title           text not null check (length(btrim(title)) between 3 and 120),
  body            text not null check (length(btrim(body)) between 1 and 8000),
  image_url       text,
  image_width     integer check (image_width is null or image_width between 1 and 10000),
  image_height    integer check (image_height is null or image_height between 1 and 10000),
  -- "No child is identifiable in this picture, or we have consent": who said so, and when.
  photo_ok_by     uuid references public.profiles(id) on delete set null,
  photo_ok_at     timestamptz,
  published_at    timestamptz,
  published_by    uuid references public.profiles(id) on delete set null,
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint club_news_id_academy_key unique (id, academy_id),
  -- The table itself will not hold a published picture nobody vouched for.
  constraint club_news_picture_vouched check (published_at is null or image_url is null or photo_ok_at is not null)
);
create index if not exists club_news_academy_idx on public.club_news (academy_id, published_at desc nulls last);

create table if not exists public.club_domains (
  id          uuid primary key default gen_random_uuid(),
  academy_id  uuid not null references public.academies(id) on delete cascade,
  domain      text not null unique check (domain = lower(domain) and domain ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$'),
  verified_at timestamptz,
  checked_at  timestamptz,
  last_result text check (last_result is null or length(last_result) <= 300),
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists club_domains_academy_idx on public.club_domains (academy_id);

-- Closed to every browser, and saying so (test-rls 249). The public reads are 0487's functions.
alter table public.club_site_settings enable row level security;
alter table public.club_news enable row level security;
alter table public.club_domains enable row level security;
revoke all on public.club_site_settings, public.club_news, public.club_domains from public, anon, authenticated;
drop policy if exists club_site_settings_server_only on public.club_site_settings;
create policy club_site_settings_server_only on public.club_site_settings
  as restrictive for all to anon, authenticated using (false) with check (false);
drop policy if exists club_news_server_only on public.club_news;
create policy club_news_server_only on public.club_news
  as restrictive for all to anon, authenticated using (false) with check (false);
drop policy if exists club_domains_server_only on public.club_domains;
create policy club_domains_server_only on public.club_domains
  as restrictive for all to anon, authenticated using (false) with check (false);

/** Who writes a club's website: owners, admins, the President, the Secretary. */
create or replace function app_private.may_edit_club_site(p_academy uuid)
returns boolean
language plpgsql stable security definer set search_path = public as $fn$
begin
  return auth.uid() is not null
     and (coalesce(app_private.is_academy_staff(p_academy), false)
       or coalesce(app_private.may_run_club(p_academy, 'club'), false));
end;
$fn$;
revoke execute on function app_private.may_edit_club_site(uuid) from public, anon;
-- Called inside the bucket's policies below, so a signed-in person must be able to ask it.
grant execute on function app_private.may_edit_club_site(uuid) to authenticated;

/** The same, for a club that has added its website. Raises otherwise. */
create or replace function app_private.club_site_gate(p_academy uuid)
returns void
language plpgsql stable security definer set search_path = public as $fn$
begin
  if not app_private.may_edit_club_site(p_academy) then
    raise exception 'Only the people who run the club can change its website.' using errcode = '42501';
  end if;
  if not app_private.feature_on(p_academy, 'club_site') then
    raise exception 'Add the Club website first (More → Add features).' using errcode = '42501';
  end if;
end;
$fn$;
revoke execute on function app_private.club_site_gate(uuid) from public, anon;

/**
 * Words a club types for the public: no email address, no phone number.
 * The site never shows anyone's contact details; a family reaches the club
 * through Register.
 */
create or replace function app_private.public_words(p_text text, p_what text)
returns text
language plpgsql immutable set search_path = public as $fn$
declare
  v text := btrim(coalesce(p_text, ''));
begin
  if v ~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}' then
    raise exception 'Leave the email address out of %: the public site never shows anyone''s contact details. Families reach the club through Register.', p_what using errcode = '22023';
  end if;
  if regexp_replace(v, '[\s().-]', '', 'g') ~ '(\+?61|0)[2-478][0-9]{8}' or regexp_replace(v, '[\s().-]', '', 'g') ~ '1[38]00[0-9]{6}' then
    raise exception 'Leave the phone number out of %: the public site never shows anyone''s contact details. Families reach the club through Register.', p_what using errcode = '22023';
  end if;
  return v;
end;
$fn$;
revoke execute on function app_private.public_words(text, text) from public, anon;

-- The pictures: public to read (they are on a public website), written by the club's own people into its own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('club-news', 'club-news', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "club news pictures are public" on storage.objects;
create policy "club news pictures are public"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'club-news');
drop policy if exists "a club's people add its news pictures" on storage.objects;
create policy "a club's people add its news pictures"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'club-news' and (select app_private.may_edit_club_site(((storage.foldername(name))[1])::uuid)));
drop policy if exists "a club's people remove its news pictures" on storage.objects;
create policy "a club's people remove its news pictures"
  on storage.objects for delete to authenticated
  using (bucket_id = 'club-news' and (select app_private.may_edit_club_site(((storage.foldername(name))[1])::uuid)));

-- ---------------------------------------------------------------------------
-- The club's editor.
-- ---------------------------------------------------------------------------
create or replace function public.club_site_admin(p_academy uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
begin
  if not app_private.feature_on(p_academy, 'club_site') or not app_private.may_edit_club_site(p_academy) then
    return null;
  end if;
  return jsonb_build_object(
    'slug', (select a.slug from public.academies a where a.id = p_academy),
    'name', (select a.name from public.academies a where a.id = p_academy),
    'settings', coalesce((select jsonb_build_object('tagline', s.tagline, 'about', s.about, 'show_training', s.show_training)
                            from public.club_site_settings s where s.academy_id = p_academy),
                         jsonb_build_object('tagline', null, 'about', null, 'show_training', false)),
    'news', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', n.id, 'title', n.title, 'body', n.body, 'image_url', n.image_url,
               'photo_ok', n.photo_ok_at is not null, 'published_at', n.published_at, 'updated_at', n.updated_at,
               'by', (select pr.full_name from public.profiles pr where pr.id = n.created_by))
               order by n.created_at desc)
        from public.club_news n where n.academy_id = p_academy), '[]'::jsonb),
    'domains', coalesce((
      select jsonb_agg(jsonb_build_object('id', d.id, 'domain', d.domain, 'verified', d.verified_at is not null,
                                          'checked_at', d.checked_at, 'last_result', d.last_result) order by d.created_at)
        from public.club_domains d where d.academy_id = p_academy), '[]'::jsonb),
    'sponsors', (select count(*) from public.academy_sponsors sp where sp.academy_id = p_academy and sp.active)
  );
end;
$fn$;
revoke execute on function public.club_site_admin(uuid) from public, anon;
grant execute on function public.club_site_admin(uuid) to authenticated;

create or replace function public.save_club_site(p_academy uuid, p_tagline text, p_about text, p_show_training boolean)
returns void
language plpgsql security definer set search_path = public as $fn$
declare
  v_tag   text;
  v_about text;
begin
  perform app_private.club_site_gate(p_academy);
  v_tag := nullif(left(app_private.public_words(p_tagline, 'the line under the club''s name'), 120), '');
  v_about := nullif(app_private.public_words(p_about, 'About'), '');
  if length(coalesce(v_about, '')) > 6000 then
    raise exception 'About is at most 6,000 characters.' using errcode = '22023';
  end if;
  insert into public.club_site_settings (academy_id, tagline, about, show_training, updated_by)
  values (p_academy, v_tag, v_about, coalesce(p_show_training, false), auth.uid())
  on conflict (academy_id) do update
    set tagline = excluded.tagline, about = excluded.about, show_training = excluded.show_training,
        updated_by = excluded.updated_by, updated_at = now();
end;
$fn$;
revoke execute on function public.save_club_site(uuid, text, text, boolean) from public, anon;
grant execute on function public.save_club_site(uuid, text, text, boolean) to authenticated;

/**
 * Write or change a post. `p_data`: title, body, image_url (one picture
 * from this club's own folder of the `club-news` bucket, or null),
 * image_width, image_height, photo_ok (the staff member's word that no
 * child is identifiable in the picture, or that there is consent). A new or
 * changed picture needs the word again.
 */
create or replace function public.save_club_news(p_academy uuid, p_id uuid, p_data jsonb)
returns uuid
language plpgsql security definer set search_path = public as $fn$
declare
  v_id    uuid := p_id;
  v_title text;
  v_body  text;
  v_img   text := nullif(btrim(coalesce(p_data->>'image_url', '')), '');
  v_ok    boolean := coalesce((p_data->>'photo_ok')::boolean, false);
  v_old   public.club_news;
begin
  perform app_private.club_site_gate(p_academy);
  v_title := app_private.public_words(p_data->>'title', 'the title');
  v_body := app_private.public_words(p_data->>'body', 'the post');
  if length(v_title) < 3 or length(v_title) > 120 then
    raise exception 'Give the post a title.' using errcode = '22023';
  end if;
  if length(v_body) < 1 or length(v_body) > 8000 then
    raise exception 'Write the post — up to 8,000 characters.' using errcode = '22023';
  end if;
  if v_img is not null and v_img not like '%/object/public/club-news/' || p_academy::text || '/%' then
    raise exception 'That is not a picture uploaded for this club.' using errcode = '22023';
  end if;
  if v_id is not null then
    select * into v_old from public.club_news where id = v_id and academy_id = p_academy;
    if v_old.id is null then
      raise exception 'not authorised' using errcode = '42501';
    end if;
  end if;
  -- A published post cannot gain a picture nobody vouched for.
  if v_img is not null and not v_ok and (v_old.photo_ok_at is null or v_old.image_url is distinct from v_img) then
    if v_old.published_at is not null then
      raise exception 'Confirm that no child is identifiable in the picture, or that you have consent, before it stays published.' using errcode = '22023';
    end if;
  end if;
  if v_id is null then
    insert into public.club_news (academy_id, title, body, image_url, image_width, image_height, photo_ok_by, photo_ok_at, created_by)
    values (p_academy, v_title, v_body, v_img, (p_data->>'image_width')::integer, (p_data->>'image_height')::integer,
            case when v_img is not null and v_ok then auth.uid() end, case when v_img is not null and v_ok then now() end, auth.uid())
    returning id into v_id;
  else
    update public.club_news
       set title = v_title, body = v_body, image_url = v_img,
           image_width = (p_data->>'image_width')::integer, image_height = (p_data->>'image_height')::integer,
           photo_ok_by = case when v_img is null then null
                              when v_ok then auth.uid()
                              when v_old.image_url is not distinct from v_img then v_old.photo_ok_by end,
           photo_ok_at = case when v_img is null then null
                              when v_ok then now()
                              when v_old.image_url is not distinct from v_img then v_old.photo_ok_at end,
           updated_at = now()
     where id = v_id;
  end if;
  return v_id;
end;
$fn$;
revoke execute on function public.save_club_news(uuid, uuid, jsonb) from public, anon;
grant execute on function public.save_club_news(uuid, uuid, jsonb) to authenticated;

/** Publish a post, or take it down — one call either way. `p_delete` removes it for good. */
create or replace function public.publish_club_news(p_id uuid, p_on boolean, p_delete boolean default false)
returns void
language plpgsql security definer set search_path = public as $fn$
declare
  v public.club_news;
begin
  select * into v from public.club_news where id = p_id;
  if v.id is null then
    raise exception 'not authorised' using errcode = '42501';
  end if;
  -- Taking a post down is never refused to the people who run the club, switch or no switch.
  if not coalesce(p_on, false) or coalesce(p_delete, false) then
    if not app_private.may_edit_club_site(v.academy_id) then
      raise exception 'Only the people who run the club can change its website.' using errcode = '42501';
    end if;
    if coalesce(p_delete, false) then
      delete from public.club_news where id = p_id;
    else
      update public.club_news set published_at = null, published_by = null, updated_at = now() where id = p_id;
    end if;
    return;
  end if;
  perform app_private.club_site_gate(v.academy_id);
  if v.image_url is not null and v.photo_ok_at is null then
    raise exception 'Before this goes public, confirm that no child is identifiable in the picture, or that you have consent.' using errcode = '22023';
  end if;
  update public.club_news set published_at = coalesce(published_at, now()), published_by = auth.uid(), updated_at = now() where id = p_id;
end;
$fn$;
revoke execute on function public.publish_club_news(uuid, boolean, boolean) from public, anon;
grant execute on function public.publish_club_news(uuid, boolean, boolean) to authenticated;

/** The club's news inside the app, for its own members: the published posts. */
create or replace function public.club_news_feed(p_academy uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
begin
  if auth.uid() is null or not app_private.feature_on(p_academy, 'club_site')
     or not coalesce(app_private.is_academy_member(p_academy), false) then
    return null;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title, 'body', n.body, 'image_url', n.image_url,
                                        'image_width', n.image_width, 'image_height', n.image_height, 'published_at', n.published_at)
                     order by n.published_at desc)
      from public.club_news n
     where n.academy_id = p_academy and n.published_at is not null), '[]'::jsonb);
end;
$fn$;
revoke execute on function public.club_news_feed(uuid) from public, anon;
grant execute on function public.club_news_feed(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- The club's own domain.
-- ---------------------------------------------------------------------------
create or replace function public.add_club_domain(p_academy uuid, p_domain text)
returns uuid
language plpgsql security definer set search_path = public as $fn$
declare
  v_domain text := lower(btrim(regexp_replace(coalesce(p_domain, ''), '^https?://|/.*$', '', 'g')));
  v_id     uuid;
begin
  perform app_private.club_site_gate(p_academy);
  if v_domain !~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$' then
    raise exception 'Type the domain as it is written, like www.yourclub.com.au.' using errcode = '22023';
  end if;
  if v_domain ~ '(^|\.)(squadroom\.|netlify\.app$|localhost$)' then
    raise exception 'That address is Squadroom''s own. Use a domain your club owns.' using errcode = '22023';
  end if;
  if exists (select 1 from public.club_domains d where d.domain = v_domain and d.academy_id <> p_academy) then
    raise exception 'That domain is already set up for another club.' using errcode = '22023';
  end if;
  if (select count(*) from public.club_domains d where d.academy_id = p_academy) >= 3 and not exists (select 1 from public.club_domains d where d.domain = v_domain) then
    raise exception 'A club can have up to three domains.' using errcode = '22023';
  end if;
  insert into public.club_domains (academy_id, domain, created_by) values (p_academy, v_domain, auth.uid())
  on conflict (domain) do update set checked_at = public.club_domains.checked_at
  returning id into v_id;
  return v_id;
end;
$fn$;
revoke execute on function public.add_club_domain(uuid, text) from public, anon;
grant execute on function public.add_club_domain(uuid, text) to authenticated;

create or replace function public.remove_club_domain(p_domain uuid)
returns void
language plpgsql security definer set search_path = public as $fn$
declare
  v_academy uuid;
begin
  select academy_id into v_academy from public.club_domains where id = p_domain;
  if v_academy is null or not app_private.may_edit_club_site(v_academy) then
    raise exception 'not authorised' using errcode = '42501';
  end if;
  delete from public.club_domains where id = p_domain;
end;
$fn$;
revoke execute on function public.remove_club_domain(uuid) from public, anon;
grant execute on function public.remove_club_domain(uuid) to authenticated;

/**
 * What the server found when it looked the domain up. Written only by the
 * server's own route (`/api/club-site/domain-check`), after it asked DNS:
 * a browser cannot say a domain is verified.
 */
create or replace function public.record_club_domain_check(p_domain uuid, p_verified boolean, p_result text)
returns void
language sql security definer set search_path = public as $fn$
  update public.club_domains
     set verified_at = case when p_verified then coalesce(verified_at, now()) else null end,
         checked_at = now(), last_result = left(p_result, 300)
   where id = p_domain;
$fn$;
revoke execute on function public.record_club_domain_check(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.record_club_domain_check(uuid, boolean, text) to service_role;
