-- 0337: Block a person in chat (Joey, 7 Dec 2026; Apple's review asks for it).
--
-- A person blocks another person. From then on, for the blocker only:
--   · that person's messages are not shown: in the chat, in the chat list's
--     preview and unread count, in search, and no push is queued for them;
--   · the private line between the two is closed both ways: no new direct
--     chat, and no post into the one they already have.
--
-- What a block never does:
--   · hide the club's staff in a club chat. A coach, manager, club officer,
--     admin, owner or Welfare officer stays visible in every chat that is
--     not a one-to-one. A parent cannot switch off the coach in the squad
--     chat and then miss that training moved;
--   · hide anything from staff in the chats they are responsible for. A
--     coach who blocks a parent still reads that parent in the squad chat;
--   · touch a league's rooms (Notices, Clubs, Referees), which are work;
--   · touch reporting. report_message, message_reports and everything the
--     Welfare officer and moderators read are not changed by this file;
--   · remove anyone from a chat, or stop a guardian who was brought into a
--     child's private chat (0076) from reading and posting in it. The
--     refusal is between the two people the direct chat is keyed on.
--
-- The blocked person is told nothing. Unblocking puts everything back: no
-- message is deleted or changed by a block.

create table if not exists public.user_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint user_blocks_not_yourself check (blocker_id <> blocked_id)
);
create index if not exists user_blocks_blocked_idx on public.user_blocks (blocked_id);

alter table public.user_blocks enable row level security;

-- A person reads and removes their own blocks and nobody else's. Making one
-- goes through block_person, which checks the two people know each other.
drop policy if exists user_blocks_select on public.user_blocks;
create policy user_blocks_select on public.user_blocks
  for select to authenticated using (blocker_id = (select auth.uid()));
drop policy if exists user_blocks_delete on public.user_blocks;
create policy user_blocks_delete on public.user_blocks
  for delete to authenticated using (blocker_id = (select auth.uid()));
revoke all on public.user_blocks from anon, authenticated;
grant select, delete on public.user_blocks to authenticated;

-- ---------------------------------------------------------------------------
-- Who stays visible whatever anyone has blocked.
create or replace function app_private.staff_in_channel(p_channel uuid, p_profile uuid)
returns boolean
language plpgsql stable security definer set search_path = public as $fn$
declare
  c public.channels%rowtype;
begin
  select * into c from public.channels where id = p_channel;
  if c.id is null or p_profile is null then
    return false;
  end if;
  -- A league's rooms, and a league's line to a club, are work.
  if c.type in ('notices', 'clubs', 'referees') or c.competition_id is not null then
    return true;
  end if;
  -- A one-to-one is private: nobody is staff in it.
  if c.type = 'direct' then
    return false;
  end if;
  return exists (select 1 from public.academy_members am
                  where am.academy_id = c.academy_id and am.profile_id = p_profile
                    and am.status = 'active' and am.role in ('owner', 'admin', 'coach'))
      or exists (select 1 from public.safeguarding_officers o
                  where o.academy_id = c.academy_id and o.profile_id = p_profile)
      or exists (select 1 from public.club_roles r
                  where r.academy_id = c.academy_id and r.profile_id = p_profile
                    and (r.team_id is null or r.team_id = c.team_id))
      or (c.team_id is not null and exists (
            select 1 from public.team_members tm
             where tm.team_id = c.team_id and tm.profile_id = p_profile
               and tm.role in ('owner', 'admin', 'coach')))
      -- Whoever runs a club channel. A private group's host is just the
      -- person who made it, so not there.
      or (c.type <> 'custom' and exists (
            select 1 from public.channel_members cm
             where cm.channel_id = c.id and cm.profile_id = p_profile
               and cm.role in ('host', 'co_host')));
end;
$fn$;
revoke all on function app_private.staff_in_channel(uuid, uuid) from public, anon, authenticated;

create or replace function app_private.blocked_between(p_a uuid, p_b uuid)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select exists (select 1 from public.user_blocks b
                  where (b.blocker_id = p_a and b.blocked_id = p_b)
                     or (b.blocker_id = p_b and b.blocked_id = p_a));
$fn$;
revoke all on function app_private.blocked_between(uuid, uuid) from public, anon, authenticated;

-- Is this sender's message kept from this reader in this chat? The block is
-- looked up first, so for nearly everybody this is one index probe.
create or replace function app_private.block_hides(p_channel uuid, p_viewer uuid, p_sender uuid)
returns boolean
language plpgsql stable security definer set search_path = public as $fn$
begin
  if p_sender is null or p_viewer is null or not exists (
       select 1 from public.user_blocks b where b.blocker_id = p_viewer and b.blocked_id = p_sender) then
    return false;
  end if;
  return not app_private.staff_in_channel(p_channel, p_sender)
     and not app_private.staff_in_channel(p_channel, p_viewer);
end;
$fn$;
revoke all on function app_private.block_hides(uuid, uuid, uuid) from public, anon, authenticated;

-- Everyone hidden from the signed-in reader in one chat, asked once a page.
create or replace function app_private.hidden_senders(p_channel uuid)
returns uuid[]
language sql stable security definer set search_path = public as $fn$
  select coalesce(array_agg(b.blocked_id), '{}'::uuid[])
    from public.user_blocks b
   where b.blocker_id = auth.uid()
     and app_private.block_hides(p_channel, auth.uid(), b.blocked_id);
$fn$;
revoke all on function app_private.hidden_senders(uuid) from public, anon;
grant execute on function app_private.hidden_senders(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Blocking, unblocking, the list in Settings.
create or replace function public.block_person(p_profile uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_profile is null or p_profile = v_me then
    raise exception 'You can''t block yourself.' using errcode = '22023';
  end if;
  -- Only somebody you share a club or a chat with: an id learnt elsewhere
  -- is not a person you can act on.
  if not exists (select 1 from public.academy_members a
                   join public.academy_members b on b.academy_id = a.academy_id
                  where a.profile_id = v_me and b.profile_id = p_profile)
     and not exists (select 1 from public.channel_members a
                       join public.channel_members b on b.channel_id = a.channel_id
                      where a.profile_id = v_me and b.profile_id = p_profile) then
    raise exception 'no such person' using errcode = '22023';
  end if;

  insert into public.user_blocks (blocker_id, blocked_id) values (v_me, p_profile)
  on conflict do nothing;

  return jsonb_build_object(
    'blocked', true,
    -- True when this person is staff at a club the two share: the screen
    -- then says their messages in club chats will still be shown.
    'staff', exists (
      select 1 from public.academy_members mine
       where mine.profile_id = v_me and mine.status = 'active'
         and (exists (select 1 from public.academy_members am
                       where am.academy_id = mine.academy_id and am.profile_id = p_profile
                         and am.status = 'active' and am.role in ('owner', 'admin', 'coach'))
              or exists (select 1 from public.safeguarding_officers o
                          where o.academy_id = mine.academy_id and o.profile_id = p_profile)
              or exists (select 1 from public.club_roles r
                          where r.academy_id = mine.academy_id and r.profile_id = p_profile))));
end;
$fn$;
revoke execute on function public.block_person(uuid) from public, anon;
grant execute on function public.block_person(uuid) to authenticated;

create or replace function public.unblock_person(p_profile uuid)
returns boolean
language plpgsql volatile security definer set search_path = public as $fn$
declare
  v_n integer;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  delete from public.user_blocks where blocker_id = auth.uid() and blocked_id = p_profile;
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$fn$;
revoke execute on function public.unblock_person(uuid) from public, anon;
grant execute on function public.unblock_person(uuid) to authenticated;

-- The names, for Settings. A definer because a blocked person may since
-- have left every club the reader is in, and must still be unblockable.
create or replace function public.my_blocks()
returns table (profile_id uuid, full_name text, created_at timestamptz)
language sql stable security definer set search_path = public as $fn$
  select b.blocked_id, coalesce(nullif(btrim(p.full_name), ''), 'Somebody'), b.created_at
    from public.user_blocks b
    join public.profiles p on p.id = b.blocked_id
   where b.blocker_id = auth.uid()
   order by b.created_at desc;
$fn$;
revoke execute on function public.my_blocks() from public, anon;
grant execute on function public.my_blocks() to authenticated;

-- ---------------------------------------------------------------------------
-- The private line is closed in the database, not on the screen: a post into
-- a one-to-one is refused when either of its two people has blocked the
-- other. A guardian brought into a child's chat is not one of the two the
-- chat is keyed on, and is never refused here.
create or replace function app_private.refuse_blocked_direct_message()
returns trigger
language plpgsql security definer set search_path = public as $fn$
declare
  c       public.channels%rowtype;
  v_other uuid;
begin
  select * into c from public.channels where id = new.channel_id;
  if c.type is distinct from 'direct' or c.competition_id is not null
     or c.dm_key is null or c.dm_key !~ '^[0-9a-f-]{36}:[0-9a-f-]{36}$' then
    return new;
  end if;
  if new.sender_id::text = split_part(c.dm_key, ':', 1) then
    v_other := split_part(c.dm_key, ':', 2)::uuid;
  elsif new.sender_id::text = split_part(c.dm_key, ':', 2) then
    v_other := split_part(c.dm_key, ':', 1)::uuid;
  else
    return new;
  end if;
  if exists (select 1 from public.user_blocks b where b.blocker_id = new.sender_id and b.blocked_id = v_other) then
    raise exception 'You have blocked this person. Unblock them in Settings to message them.' using errcode = '42501';
  end if;
  if exists (select 1 from public.user_blocks b where b.blocker_id = v_other and b.blocked_id = new.sender_id) then
    raise exception 'You can''t message this person.' using errcode = '42501';
  end if;
  return new;
end;
$fn$;
revoke all on function app_private.refuse_blocked_direct_message() from public, anon, authenticated;
drop trigger if exists messages_refuse_blocked_direct on public.messages;
create trigger messages_refuse_blocked_direct
  before insert on public.messages
  for each row execute function app_private.refuse_blocked_direct_message();

-- ---------------------------------------------------------------------------
-- The readers, as they stood in the database on 7 Dec 2026, each with the
-- one line that keeps a blocked person's message from its reader:
-- channel_messages (the chat itself, its catch-up and its paging),
-- my_channels (the list's preview and unread count), search_chat,
-- enqueue_message_notification (no push), open_direct_channel (refused),
-- member_contact (the Message button is not offered).

CREATE OR REPLACE FUNCTION public.channel_messages(p_channel uuid, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 50)
 RETURNS TABLE(id uuid, body text, attachments jsonb, sender_id uuid, sender_name text, sender_role academy_role, sender_label text, reply_to_id uuid, reply_to_body text, reply_to_name text, is_announcement boolean, pinned_at timestamp with time zone, created_at timestamp with time zone, edited_at timestamp with time zone, deleted_at timestamp with time zone, event_id uuid, event jsonb, poll_id uuid, poll jsonb, reply_count integer, reply_to_announcement boolean, audience text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
  select
    m.id,
    case when m.deleted_at is null then m.body else null end,
    case when m.deleted_at is null then m.attachments else '[]'::jsonb end,
    m.sender_id,
    p.full_name,
    am.role,
    app_private.channel_member_label(p_channel, m.sender_id),
    m.reply_to_id,
    case when r.deleted_at is null and not coalesce(r.sender_id = any ((select app_private.hidden_senders(p_channel))::uuid[]), false) then r.body else null end,
    rp.full_name,
    m.is_announcement,
    m.pinned_at,
    m.created_at,
    m.edited_at,
    m.deleted_at,
    m.event_id,
    case when m.event_id is null then null else (
      select to_jsonb(e) from (
        select ev.id, ev.title, ev.type, ev.starts_at, ev.ends_at, ev.arrive_at,
               ev.venue, ev.address, ev.opponent, ev.kit_colour, ev.cancelled_at
          from public.events ev where ev.id = m.event_id
      ) e
    ) end,
    m.poll_id,
    case when m.poll_id is null then null else (
      select to_jsonb(q) from (
        select po.id, po.question, po.options, po.type, po.multi, po.anonymous,
               po.closes_at, po.closed_at
          from public.polls po where po.id = m.poll_id
      ) q
    ) end,
    (select count(*)::integer from public.messages x where x.reply_to_id = m.id and x.status = 'published' and x.deleted_at is null),
    coalesce(r.is_announcement, false),
    m.audience
  from public.messages m
  left join public.profiles p on p.id = m.sender_id
  left join public.academy_members am
    on am.academy_id = m.academy_id and am.profile_id = m.sender_id
  left join public.messages r on r.id = m.reply_to_id
  left join public.profiles rp on rp.id = r.sender_id
  where m.channel_id = p_channel
    and m.status = 'published'
    and (p_before is null or m.created_at < p_before)
    -- 0337: somebody this reader has blocked, unless they are the club's staff here.
    and not coalesce(m.sender_id = any ((select app_private.hidden_senders(p_channel))::uuid[]), false)
    -- 0278: a member, or the club's staff in one of the club's own channels.
    and ((select app_private.is_channel_member(p_channel)) or (select app_private.staff_reads_channel(p_channel)))
    and (m.audience = 'everyone' or (select app_private.sees_staff_notices(p_channel)))
  order by m.created_at desc
  limit least(coalesce(p_limit, 50), 100);
$fn$;

CREATE OR REPLACE FUNCTION public.my_channels(p_academy uuid)
 RETURNS TABLE(channel_id uuid, name text, type channel_type, team_id uuid, posting_mode posting_mode, status channel_status, my_role channel_member_role, muted boolean, unread_count integer, last_message_at timestamp with time zone, last_message_body text, last_sender_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
  select x.* from (
    select
      c.id,
      coalesce(c.name, dm.full_name, 'Direct message'),
      c.type, c.team_id, c.posting_mode, c.status,
      cm.role, cm.muted,
      (
        select count(*)::integer
          from public.messages m
         where m.channel_id = c.id
           and m.created_at > cm.last_read_at
           and m.sender_id is distinct from auth.uid()
           and m.deleted_at is null
           and m.status = 'published'
           and not app_private.block_hides(m.channel_id, auth.uid(), m.sender_id)
      ),
      last.created_at,
      case
        when last.id is null then null
        when last.deleted_at is not null then 'Message deleted'
        when nullif(btrim(coalesce(last.body, '')), '') is not null then last.body
        when last.event_id is not null then
          '📅 ' || coalesce((select e.title from public.events e where e.id = last.event_id), 'Fixture')
        when exists (select 1 from public.polls p where p.message_id = last.id) then
          '📊 ' || coalesce((select p.question from public.polls p where p.message_id = last.id), 'Poll')
        when jsonb_array_length(coalesce(last.attachments, '[]'::jsonb)) > 0 then
          app_private.attachment_icon(last.attachments) || ' ' || app_private.attachment_label(last.attachments)
        else null
      end,
      (select p.full_name from public.profiles p where p.id = last.sender_id)
    from public.channels c
    join public.channel_members cm
      on cm.channel_id = c.id and cm.profile_id = auth.uid()
    left join lateral (
      select m.id, m.body, m.created_at, m.sender_id, m.event_id, m.attachments, m.deleted_at
        from public.messages m
       where m.channel_id = c.id and m.status = 'published'
         and not app_private.block_hides(m.channel_id, auth.uid(), m.sender_id)
       order by m.created_at desc
       limit 1
    ) last on true
    left join lateral (
      select pr.full_name
        from public.channel_members other
        join public.profiles pr on pr.id = other.profile_id
       where c.type = 'direct'
         and other.channel_id = c.id
         and other.profile_id <> auth.uid()
       limit 1
    ) dm on true
   where c.academy_id = p_academy
      or (c.type = 'direct' and c.competition_id is not null
          and exists (select 1 from public.competition_clubs cc
                       where cc.competition_id = c.competition_id and cc.academy_id = p_academy and cc.status = 'active'))

    union all

    select
      ch.id, ch.name, ch.type, ch.team_id, ch.posting_mode, ch.status,
      (case when n.standing = 'league' then 'host' else 'member' end)::public.channel_member_role,
      false,
      (
        select count(*)::integer
          from public.messages m
         where m.channel_id = ch.id
           and m.created_at > coalesce(nr.last_read_at, '-infinity'::timestamptz)
           and m.sender_id is distinct from auth.uid()
           and m.deleted_at is null
           and m.status = 'published'
           and (m.audience = 'everyone' or n.standing in ('league', 'staff'))
      ),
      last.created_at,
      case
        when last.id is null then null
        when last.deleted_at is not null then 'Message deleted'
        when nullif(btrim(coalesce(last.body, '')), '') is not null then last.body
        when jsonb_array_length(coalesce(last.attachments, '[]'::jsonb)) > 0 then
          app_private.attachment_icon(last.attachments) || ' ' || app_private.attachment_label(last.attachments)
        else null
      end,
      (select p.full_name from public.profiles p where p.id = last.sender_id)
    from app_private.my_notices() n
    join public.channels ch on ch.id = n.channel_id
    left join public.notice_reads nr on nr.channel_id = ch.id and nr.profile_id = auth.uid()
    left join lateral (
      select m.id, m.body, m.created_at, m.sender_id, m.attachments, m.deleted_at
        from public.messages m
       where m.channel_id = ch.id and m.status = 'published'
         and (m.audience = 'everyone' or n.standing in ('league', 'staff'))
       order by m.created_at desc
       limit 1
    ) last on true

    union all

    select
      ch.id, ch.name, ch.type, ch.team_id, ch.posting_mode, ch.status,
      (case when g.standing = 'league' then 'host' else 'member' end)::public.channel_member_role,
      false,
      (
        select count(*)::integer
          from public.messages m
         where m.channel_id = ch.id
           and m.created_at > coalesce(nr.last_read_at, '-infinity'::timestamptz)
           and m.sender_id is distinct from auth.uid()
           and m.deleted_at is null
           and m.status = 'published'
           and not app_private.block_hides(m.channel_id, auth.uid(), m.sender_id)
      ),
      last.created_at,
      case
        when last.id is null then null
        when last.deleted_at is not null then 'Message deleted'
        when nullif(btrim(coalesce(last.body, '')), '') is not null then last.body
        when last.event_id is not null then
          '📅 ' || coalesce((select e.title from public.events e where e.id = last.event_id), 'Fixture')
        when exists (select 1 from public.polls p where p.message_id = last.id) then
          '📊 ' || coalesce((select p.question from public.polls p where p.message_id = last.id), 'Poll')
        when jsonb_array_length(coalesce(last.attachments, '[]'::jsonb)) > 0 then
          app_private.attachment_icon(last.attachments) || ' ' || app_private.attachment_label(last.attachments)
        else null
      end,
      (select p.full_name from public.profiles p where p.id = last.sender_id)
    from app_private.my_groups() g
    join public.channels ch on ch.id = g.channel_id
    left join public.notice_reads nr on nr.channel_id = ch.id and nr.profile_id = auth.uid()
    left join lateral (
      select m.id, m.body, m.created_at, m.sender_id, m.event_id, m.attachments, m.deleted_at
        from public.messages m
       where m.channel_id = ch.id and m.status = 'published'
         and not app_private.block_hides(m.channel_id, auth.uid(), m.sender_id)
       order by m.created_at desc
       limit 1
    ) last on true
  ) x (channel_id, name, type, team_id, posting_mode, status, my_role, muted,
       unread_count, last_message_at, last_message_body, last_sender_name)
  order by (x.status = 'archived'), x.last_message_at desc nulls last, x.name;
$fn$;

CREATE OR REPLACE FUNCTION public.search_chat(p_query text, p_limit integer DEFAULT 20, p_academy uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
declare
  v_me      uuid := auth.uid();
  v_academy uuid;
  v_q       text := btrim(coalesce(p_query, ''));
begin
  if v_me is null then return null; end if;
  -- The organisation the browser is showing, validated against membership.
  v_academy := app_private.my_academy(p_academy);
  if v_academy is null or length(v_q) < 2 then
    return jsonb_build_object(
      'messages', '[]'::jsonb,
      'people', '[]'::jsonb,
      'fixtures', '[]'::jsonb,
      'squads', '[]'::jsonb
    );
  end if;

  return jsonb_build_object(
    -- FIXTURES FIRST in the object, and first on the screen. "When do we
    -- play" is the question this app exists to answer, and a message about
    -- a game is not an answer to it.
    'fixtures', coalesce((
      select jsonb_agg(f order by f.starts_at)
        from (
          select e.id, e.title, e.starts_at, e.venue, e.opponent,
                 e.team_name, e.type, e.cancelled_at
            from public.my_upcoming_events(v_academy, 120) e
           where e.title ilike '%' || v_q || '%'
              or coalesce(e.opponent, '') ilike '%' || v_q || '%'
              or coalesce(e.venue, '') ilike '%' || v_q || '%'
              or coalesce(e.team_name, '') ilike '%' || v_q || '%'
           order by e.starts_at
           limit 8
        ) f
    ), '[]'::jsonb),

    'squads', coalesce((
      select jsonb_agg(s order by s.name)
        from (
          select t.id, t.name, t.age_group, t.season,
                 (select count(*)::integer from public.players pl where pl.team_id = t.id) as players
            from public.teams t
           where t.academy_id = v_academy
             and t.status = 'active'
             and (t.name ilike '%' || v_q || '%' or coalesce(t.age_group, '') ilike '%' || v_q || '%')
           order by t.name
           limit 6
        ) s
    ), '[]'::jsonb),

    'messages', coalesce((
      select jsonb_agg(m order by m.created_at desc)
        from (
          select msg.id, msg.channel_id, msg.body, msg.created_at,
                 c.name as channel_name,
                 p.full_name as sender_name
            from public.channel_members cm
            join public.channels c
              on c.id = cm.channel_id and c.academy_id = v_academy
            join public.messages msg
              on msg.channel_id = cm.channel_id
            left join public.profiles p on p.id = msg.sender_id
           where cm.profile_id = v_me
             and msg.deleted_at is null
             and msg.status = 'published'
             and not app_private.block_hides(msg.channel_id, v_me, msg.sender_id)
             and msg.body ilike '%' || v_q || '%'
           order by msg.created_at desc
           limit p_limit
        ) m
    ), '[]'::jsonb),

    'people', coalesce((
      select jsonb_agg(x order by x.full_name)
        from (
          select pr.id as profile_id, pr.full_name, am.role, pr.avatar_url
            from public.academy_members am
            join public.profiles pr on pr.id = am.profile_id
           where am.academy_id = v_academy
             and am.status = 'active'
             and am.profile_id <> v_me
             and pr.full_name ilike '%' || v_q || '%'
           order by pr.full_name
           limit 10
        ) x
    ), '[]'::jsonb)
  );
end;
$fn$;

CREATE OR REPLACE FUNCTION public.enqueue_message_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
declare
  v_channel public.channels%rowtype;
  v_sender  text;
  v_title   text;
  v_body    text;
  v_everyone boolean := false;
  v_thread  boolean := false;
begin
  if new.status <> 'published' or new.deleted_at is not null then
    return new;
  end if;

  select * into v_channel from public.channels where id = new.channel_id;
  select full_name into v_sender from public.profiles where id = new.sender_id;

  if v_channel.type = 'notices' then
    insert into public.notification_queue
      (academy_id, profile_id, kind, title, body, url, payload, scheduled_for, dedupe_key)
    select
      new.academy_id, np.profile_id, 'announcement',
      coalesce(v_channel.name, 'Notices'),
      case
        when new.body is not null and length(btrim(new.body)) > 0 then left(new.body, 140)
        else 'A new notice: ' || lower(coalesce(app_private.attachment_label(new.attachments), 'attachment'))
      end,
      '/chat/' || new.channel_id,
      jsonb_build_object('channel_id', new.channel_id, 'message_id', new.id, 'count', 1),
      now(),
      new.id::text || ':' || np.profile_id::text
    from app_private.notices_people(v_channel.competition_id) np
    join public.user_settings us on us.profile_id = np.profile_id
    where np.profile_id <> new.sender_id
      and (new.audience = 'everyone' or np.standing in ('league', 'staff'))
      and us.notify_announcements
    on conflict (dedupe_key) do nothing;
    return new;
  end if;

  if new.mention_everyone and exists (
    select 1 from public.channel_members cm where cm.channel_id = new.channel_id and cm.profile_id = new.sender_id and cm.role = 'host'
  ) then
    v_everyone := true;
  end if;

  if new.reply_to_id is not null and exists (select 1 from public.messages a where a.id = new.reply_to_id and a.is_announcement) then
    v_thread := true;
  end if;

  v_title := case
    when v_channel.type = 'direct' then coalesce(v_sender, 'New message')
    when new.is_announcement then coalesce(v_channel.name, 'Announcement')
    when v_thread then 'Reply in ' || coalesce(v_channel.name, 'the channel')
    else coalesce(v_channel.name, 'New message')
  end;

  v_body := case
    when new.body is not null and length(btrim(new.body)) > 0
      then case when v_channel.type = 'direct' then '' else coalesce(v_sender || ': ', '') end
           || left(new.body, 140)
    when new.event_id is not null then coalesce(v_sender || ' shared a fixture', 'A fixture was shared')
    when new.poll_id  is not null then coalesce(v_sender || ' asked a question', 'A poll was posted')
    else coalesce(v_sender, 'Somebody') || ' sent a ' || lower(coalesce(app_private.attachment_label(new.attachments), 'photo'))
  end;

  insert into public.notification_queue
    (academy_id, profile_id, kind, title, body, url, payload, scheduled_for, dedupe_key)
  select
    new.academy_id, cm.profile_id,
    case
      when cm.profile_id = any (new.mentions) or v_everyone then 'mention'
      when new.is_announcement then 'announcement'
      else 'message'
    end,
    case when cm.profile_id = any (new.mentions) or v_everyone
         then coalesce(v_sender, 'Somebody') || ' mentioned you' || case when v_channel.type = 'direct' then '' else ' in ' || coalesce(v_channel.name, 'a channel') end
         else v_title end,
    v_body,
    '/chat/' || new.channel_id,
    jsonb_build_object('channel_id', new.channel_id, 'message_id', new.id, 'count', 1),
    greatest(
      case
        when new.is_announcement or cm.profile_id = any (new.mentions) or v_everyone or v_channel.type = 'direct' or us.digest_minutes = 0 then now()
        else to_timestamp((floor(extract(epoch from now()) / (us.digest_minutes * 60)) + 1) * us.digest_minutes * 60)
      end,
      case
        when not (new.is_announcement or cm.profile_id = any (new.mentions) or v_everyone)
         and us.quiet_hours_enabled
         and (public.zone_time(a.timezone) >= us.quiet_hours_start
              or public.zone_time(a.timezone) < us.quiet_hours_end)
        then ((current_date + 1) + us.quiet_hours_end) at time zone a.timezone
        else now()
      end
    ),
    case
      when new.is_announcement or cm.profile_id = any (new.mentions) or v_everyone or v_channel.type = 'direct' or us.digest_minutes = 0
        then new.id::text || ':' || cm.profile_id::text
      else 'digest:' || new.channel_id::text || ':' || cm.profile_id::text || ':' || floor(extract(epoch from now()) / (us.digest_minutes * 60))::text
    end
  from app_private.channel_recipients(new.channel_id) cm
  join public.user_settings us on us.profile_id = cm.profile_id
  join public.academies a on a.id = new.academy_id
  where cm.profile_id <> new.sender_id
    -- 0337: no push for a message its reader will not be shown.
    and not app_private.block_hides(new.channel_id, cm.profile_id, new.sender_id)
    and (not cm.muted or new.is_announcement or cm.profile_id = any (new.mentions) or v_everyone)
    and (cm.profile_id = any (new.mentions) or v_everyone
         or (case when new.is_announcement then us.notify_announcements else us.notify_messages end))
    and (not v_thread
         or cm.profile_id = any (new.mentions) or v_everyone
         or cm.profile_id in (
              select x.sender_id from public.messages x where x.id = new.reply_to_id
              union
              select x.sender_id from public.messages x where x.reply_to_id = new.reply_to_id and x.status = 'published' and x.deleted_at is null))
  on conflict (dedupe_key) do update
    set payload = public.notification_queue.payload || jsonb_build_object('count', coalesce((public.notification_queue.payload->>'count')::integer, 1) + 1, 'message_id', excluded.payload->>'message_id'),
        body = (coalesce((public.notification_queue.payload->>'count')::integer, 1) + 1) || ' new messages in ' || coalesce(v_channel.name, 'the channel'),
        title = coalesce(v_channel.name, 'New messages')
    where public.notification_queue.sent_at is null
      and public.notification_queue.dedupe_key like 'digest:%';

  return new;
end;
$fn$;

CREATE OR REPLACE FUNCTION public.open_direct_channel(p_academy uuid, p_other uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
declare
  v_me     uuid := auth.uid();
  v_key    text;
  v_id     uuid;
  v_policy public.dm_policy;
  v_me_staff    boolean;
  v_other_staff boolean;
begin
  if v_me is null then
    raise exception 'must be signed in' using errcode = '42501';
  end if;
  if p_other = v_me then
    raise exception 'you cannot message yourself' using errcode = '22023';
  end if;

  if not app_private.is_academy_member(p_academy) then
    raise exception 'not a member of this academy' using errcode = '42501';
  end if;

  -- The other person must be in the same academy. Otherwise this becomes a
  -- way to message anyone whose id you happen to learn.
  if not exists (
    select 1 from public.academy_members
     where academy_id = p_academy and profile_id = p_other and status = 'active'
  ) then
    raise exception 'that person is not in this academy' using errcode = '22023';
  end if;

  -- 0337: a block closes the private line, both ways. The blocked person is
  -- told only that it cannot be done, never why.
  if exists (select 1 from public.user_blocks b where b.blocker_id = v_me and b.blocked_id = p_other) then
    raise exception 'You have blocked this person. Unblock them in Settings to message them.' using errcode = '42501';
  end if;
  if exists (select 1 from public.user_blocks b where b.blocker_id = p_other and b.blocked_id = v_me) then
    raise exception 'You can''t message this person.' using errcode = '42501';
  end if;

  select dm_policy into v_policy from public.academies where id = p_academy;

  -- 0241: the Welfare officer is reachable like staff, whatever the setting.
  select role in ('owner','admin','coach')
         or exists (select 1 from public.safeguarding_officers o where o.academy_id = p_academy and o.profile_id = v_me)
    into v_me_staff
    from public.academy_members where academy_id = p_academy and profile_id = v_me;
  select role in ('owner','admin','coach')
         or exists (select 1 from public.safeguarding_officers o where o.academy_id = p_academy and o.profile_id = p_other)
    into v_other_staff
    from public.academy_members where academy_id = p_academy and profile_id = p_other;

  -- staff_only means at least one end of the conversation is staff. Two
  -- parents cannot open one; a parent and their coach can.
  if v_policy = 'staff_only' and not (coalesce(v_me_staff,false) or coalesce(v_other_staff,false)) then
    raise exception 'this academy does not allow parents to message each other directly'
      using errcode = '42501';
  end if;

  v_key := least(v_me::text, p_other::text) || ':' || greatest(v_me::text, p_other::text);

  select id into v_id from public.channels
   where academy_id = p_academy and type = 'direct' and dm_key = v_key;

  if v_id is null then
    insert into public.channels (academy_id, type, dm_key, name, created_by)
    values (p_academy, 'direct', v_key, null, v_me)
    returning id into v_id;

    insert into public.channel_members (academy_id, channel_id, profile_id, role)
    values (p_academy, v_id, v_me, 'member'), (p_academy, v_id, p_other, 'member');
  end if;

  return v_id;
end;
$fn$;

CREATE OR REPLACE FUNCTION public.member_contact(p_academy uuid, p_profile uuid)
 RETURNS TABLE(profile_id uuid, full_name text, role academy_role, teams text[], phone text, can_dm boolean, is_me boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
declare
  v_me       uuid := auth.uid();
  v_can_see  boolean;
  v_policy   public.dm_policy;
  v_me_staff boolean;
  v_them_staff boolean;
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
      case when v_can_see or coalesce(v_them_staff, false)
           then p.phone::text else null end,
      -- Same rule open_direct_channel enforces, so the button is only shown
      -- when pressing it would actually work.
      (p_profile <> v_me
       and not app_private.blocked_between(v_me, p_profile)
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
$fn$;
