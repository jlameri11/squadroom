-- 0603 — Player of the Match voting (hiro item 20; Joey, 20 Dec 2026).
--
-- "Player of the Match voting by players and parents, kept on the profile."
--
-- (Numbered 0603, not the 0397 the build table gives it: a teenager is
-- known through 0570's `teen_player`, and a migration must replay from
-- empty in number order.)
--
-- 0202 already has the vote (`potm_votes`: one a person a game,
-- `open_potm_vote`, `vote_player_of_match`) and the award
-- (`event_player_stats.potm`, `set_player_of_match`). Neither is re-made.
-- Behind the club's switch `potm_voting` this adds what turns it into a
-- squad's vote:
--   · the coach opens it for the squad in one tap and the squad is told
--     (a notification that names no child);
--   · players vote as well as parents — a teenager through their own login
--     (0570) — and nobody votes for themselves: not a player for their own
--     name, by a trigger on the votes;
--   · a voter sees that they have voted, never the running count; the
--     coach sees the count, split into players' and parents' votes, and
--     closes the vote: the most votes wins, a tie is the coach's to settle;
--   · it stays on the profile: every Player of the Match a player has won,
--     with the game, on their card.

select app_private.add_notification_kinds(array['potm_vote']);

-- The player a voter IS, if they are one of this squad's players.
create or replace function app_private.voter_player(p_voter uuid, p_academy uuid)
returns uuid
language sql stable security definer set search_path = public as $fn$
  select coalesce(
    app_private.teen_player(p_voter, p_academy),
    (select pl.id from public.players pl where pl.profile_id = p_voter and pl.academy_id = p_academy limit 1));
$fn$;
revoke execute on function app_private.voter_player(uuid, uuid) from public, anon, authenticated;

create or replace function app_private.potm_no_vote_for_yourself()
returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  if coalesce(app_private.feature_on(new.academy_id, 'potm_voting'), false)
     and app_private.voter_player(new.voter_id, new.academy_id) = new.player_id then
    raise exception 'You can''t vote for yourself. Pick a team-mate.' using errcode = '22023';
  end if;
  return new;
end;
$fn$;
revoke execute on function app_private.potm_no_vote_for_yourself() from public, anon, authenticated;
drop trigger if exists potm_votes_not_yourself on public.potm_votes;
create trigger potm_votes_not_yourself
  before insert or update of player_id on public.potm_votes
  for each row execute function app_private.potm_no_vote_for_yourself();

create or replace function app_private.potm_event_row(p_event uuid, p_coach boolean)
returns public.events
language plpgsql stable security definer set search_path = public as $fn$
declare
  e public.events;
begin
  select * into e from public.events where id = p_event;
  if e.id is null or e.team_id is null or auth.uid() is null
     or not (coalesce(app_private.is_team_coach(e.team_id), false) or (not p_coach and coalesce(app_private.is_team_member(e.team_id), false))) then
    raise exception '%', case when p_coach then 'only the squad''s coach runs the vote' else 'that game is another squad''s' end using errcode = '42501';
  end if;
  if not coalesce(app_private.feature_on(e.academy_id, 'potm_voting'), false) then
    raise exception 'the club has not added Player of the Match voting' using errcode = '42501';
  end if;
  if e.type::text not in ('match', 'tournament') then
    raise exception 'only a game has a Player of the Match' using errcode = '22023';
  end if;
  return e;
end;
$fn$;
revoke execute on function app_private.potm_event_row(uuid, boolean) from public, anon, authenticated;

-- The vote as one person sees it.
create or replace function public.potm_vote(p_event uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  e       public.events;
  v_coach boolean;
  v_me    uuid;
  v_win   uuid;
begin
  e := app_private.potm_event_row(p_event, false);
  v_coach := coalesce(app_private.is_team_coach(e.team_id), false);
  v_me := app_private.voter_player(auth.uid(), e.academy_id);
  select s.player_id into v_win from public.event_player_stats s where s.event_id = p_event and s.potm limit 1;
  return jsonb_build_object(
    'open', e.potm_vote_open and now() >= e.starts_at and now() < coalesce(e.ends_at, e.starts_at + interval '2 hours') + interval '24 hours',
    'opened', e.potm_vote_open, 'started', now() >= e.starts_at,
    'closes_at', coalesce(e.ends_at, e.starts_at + interval '2 hours') + interval '24 hours',
    'coach', v_coach, 'i_am', v_me,
    'my_vote', (select v.player_id from public.potm_votes v where v.event_id = p_event and v.voter_id = auth.uid()),
    'winner', case when v_win is not null then (select jsonb_build_object('id', pl.id, 'name', pl.full_name) from public.players pl where pl.id = v_win) end,
    'players', coalesce((select jsonb_agg(jsonb_build_object('id', pl.id, 'name', pl.full_name,
                            'number', (select sn.number from public.squad_numbers sn join public.teams t on t.id = pl.team_id and sn.season = t.season where sn.player_id = pl.id limit 1))
                          order by pl.full_name)
                           from public.players pl where pl.team_id = e.team_id and pl.id is distinct from v_me), '[]'::jsonb),
    'votes', (select count(*) from public.potm_votes v where v.event_id = p_event),
    -- The count is the coach's: a voter is never shown who is ahead.
    'tally', case when v_coach then coalesce((
      select jsonb_agg(jsonb_build_object('id', x.player_id, 'name', x.name, 'votes', x.n, 'players', x.from_players, 'parents', x.n - x.from_players) order by x.n desc, x.name)
        from (select v.player_id, pl.full_name as name, count(*) as n,
                     count(*) filter (where app_private.voter_player(v.voter_id, e.academy_id) is not null) as from_players
                from public.potm_votes v join public.players pl on pl.id = v.player_id
               where v.event_id = p_event group by v.player_id, pl.full_name) x), '[]'::jsonb) end);
end;
$fn$;
revoke execute on function public.potm_vote(uuid) from public, anon;
grant execute on function public.potm_vote(uuid) to authenticated;

-- The coach opens the vote and the squad is told. No child is named.
create or replace function public.open_squad_vote(p_event uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  e   public.events;
  v_n integer;
begin
  e := app_private.potm_event_row(p_event, true);
  if e.starts_at > now() then
    raise exception 'the vote opens at kick-off' using errcode = '22023';
  end if;
  update public.events set potm_vote_open = true, updated_at = now() where id = p_event;
  insert into public.notification_queue (academy_id, profile_id, kind, title, body, url, payload, dedupe_key)
  select e.academy_id, tm.profile_id, 'potm_vote', 'Vote for Player of the Match',
         'The coach has opened the vote' || coalesce(' for the game v ' || e.opponent, '') || '. One vote each, open for a day.',
         '/calendar/' || e.id || '#sheet', jsonb_build_object('event_id', e.id), 'potm-vote:' || e.id || ':' || tm.profile_id
    from public.team_members tm
    join public.academy_members am on am.academy_id = tm.academy_id and am.profile_id = tm.profile_id and am.status = 'active'
   where tm.team_id = e.team_id and tm.role::text in ('parent', 'player') and tm.profile_id is distinct from auth.uid()
  on conflict (dedupe_key) do nothing;
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', true, 'told', v_n);
end;
$fn$;
revoke execute on function public.open_squad_vote(uuid) from public, anon;
grant execute on function public.open_squad_vote(uuid) to authenticated;

-- The coach closes it: the most votes wins; a tie needs the coach's choice.
create or replace function public.close_squad_vote(p_event uuid, p_player uuid default null)
returns jsonb
language plpgsql volatile security definer set search_path = public as $fn$
declare
  e      public.events;
  v_top  integer;
  v_tied uuid[];
  v_win  uuid := p_player;
begin
  e := app_private.potm_event_row(p_event, true);
  select max(n) into v_top from (select count(*) as n from public.potm_votes v where v.event_id = p_event group by v.player_id) x;
  if v_top is null and v_win is null then
    raise exception 'nobody has voted yet — pick the Player of the Match yourself, or leave the vote open' using errcode = '22023';
  end if;
  if v_win is null then
    select array_agg(x.player_id) into v_tied
      from (select v.player_id, count(*) as n from public.potm_votes v where v.event_id = p_event group by v.player_id) x where x.n = v_top;
    if array_length(v_tied, 1) > 1 then
      return jsonb_build_object('ok', false, 'tie', (select jsonb_agg(jsonb_build_object('id', pl.id, 'name', pl.full_name) order by pl.full_name)
                                                       from public.players pl where pl.id = any (v_tied)));
    end if;
    v_win := v_tied[1];
  end if;
  update public.events set potm_vote_open = false, updated_at = now() where id = p_event;
  -- 0202's own award: the star on the game, the line in the squad's chat.
  perform public.set_player_of_match(p_event, v_win, null);
  return jsonb_build_object('ok', true, 'winner', v_win);
end;
$fn$;
revoke execute on function public.close_squad_vote(uuid, uuid) from public, anon;
grant execute on function public.close_squad_vote(uuid, uuid) to authenticated;

-- Kept on the profile: every Player of the Match a player has won.
create or replace function public.player_potm(p_player uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  pl public.players;
begin
  select * into pl from public.players where id = p_player;
  if pl.id is null or auth.uid() is null
     or not (coalesce(app_private.is_guardian_of(p_player), false) or coalesce(app_private.is_academy_coach(pl.academy_id), false)
             or coalesce(app_private.teen_player(auth.uid(), pl.academy_id) = p_player, false)
             or (pl.team_id is not null and coalesce(app_private.is_team_coach(pl.team_id), false))) then
    raise exception 'that player''s profile is not yours to see' using errcode = '42501';
  end if;
  if not coalesce(app_private.feature_on(pl.academy_id, 'potm_voting'), false) then
    return null;
  end if;
  return jsonb_build_object(
    'first', coalesce(nullif(btrim(pl.preferred_name), ''), split_part(pl.full_name, ' ', 1)),
    'games', coalesce((
      select jsonb_agg(jsonb_build_object('event_id', e.id, 'title', e.title, 'opponent', e.opponent, 'starts_at', e.starts_at,
                         'voted', exists (select 1 from public.potm_votes v where v.event_id = e.id)) order by e.starts_at desc)
        from public.event_player_stats s join public.events e on e.id = s.event_id
       where s.player_id = p_player and s.potm), '[]'::jsonb));
end;
$fn$;
revoke execute on function public.player_potm(uuid) from public, anon;
grant execute on function public.player_potm(uuid) to authenticated;
