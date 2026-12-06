-- 0336: a message from the support page.
--
-- /support is a public page (Joey, 7 Dec 2026: support, privacy and terms
-- live in the app, and the App Store listing points at them). Its form is
-- for somebody with no account, or who cannot get into theirs; a signed-in
-- person already has Settings → Help (0205), which is a conversation.
--
-- The row is written only by the server route (app/api/support/route.ts,
-- service role), which is where the honeypot and the rate limit live. No
-- browser inserts, updates or deletes one. The platform admins read them
-- beside the support inbox and mark them done.

create table if not exists public.contact_messages (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  name        text not null check (char_length(btrim(name)) between 1 and 120),
  email       text not null check (char_length(email) between 3 and 254),
  message     text not null check (char_length(btrim(message)) between 1 and 4000),
  -- Who was signed in when it was sent, if anyone. Not proof of anything.
  profile_id  uuid references public.profiles(id) on delete set null,
  -- A hash of the sender's address, for the rate limit. Never the address.
  ip_hash     text,
  emailed_at  timestamptz,
  handled_at  timestamptz,
  handled_by  uuid references public.profiles(id) on delete set null
);
create index if not exists contact_messages_recent_idx on public.contact_messages (created_at desc);
create index if not exists contact_messages_ip_idx on public.contact_messages (ip_hash, created_at desc);

alter table public.contact_messages enable row level security;
revoke all on public.contact_messages from anon, authenticated;
grant select on public.contact_messages to authenticated;

drop policy if exists contact_messages_platform on public.contact_messages;
create policy contact_messages_platform on public.contact_messages for select to authenticated
  using ((select app_private.is_platform_admin()));

-- A platform admin ticks one off. Nothing else about the row changes.
create or replace function public.handle_contact_message(p_message uuid, p_done boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (select app_private.is_platform_admin()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.contact_messages
     set handled_at = case when p_done then now() else null end,
         handled_by = case when p_done then auth.uid() else null end
   where id = p_message;
end $$;
revoke execute on function public.handle_contact_message(uuid, boolean) from public, anon;
grant execute on function public.handle_contact_message(uuid, boolean) to authenticated;
