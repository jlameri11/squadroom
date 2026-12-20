-- 0340 — a club's teams and what they play in; a league's clubs and their heads
-- (hiro item 1, Joey 20 Dec 2026: "a club's Teams and Fixtures show every
-- league and tournament its teams play in, with one tap to the table. An
-- organiser sees every club entered and can message their heads.")
--
-- Both sit behind the `competition_links` switch (academy_extras, 0307/0321),
-- off until the organisation adds it; with it off both answer with nothing.
--
-- The rule that is never blurred holds: being in a competition together shows
-- the DRAW, never each other's people. `team_competitions` returns team,
-- competition and division names only. `competition_clubs_entered` names the
-- heads (owner or admin) of entered clubs to the LEAGUE only — the people the
-- Clubs room (0234–0235) already shows it — and never a coach or a family.

-- ------------------------------------------------------------ the club's side

-- One call for Teams, Fixtures and a squad's page: for each of the caller's
-- teams, the competitions it is entered in that are still running, and the
-- imported division table (0228) where the league's file is behind one.
--   staff and coaches: every active team of the club (`mine` marks their own)
--   a parent or player: their children's teams and their own
-- `table` says whether there is a ladder to open: not in a competition run
-- elsewhere (comms only) and not in a division whose ladder is off (MiniRoos).
create or replace function public.team_competitions(p_academy uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_me      uuid := auth.uid();
  v_academy uuid;
  v_staff   boolean;
begin
  if v_me is null then
    return null;
  end if;
  v_academy := app_private.my_academy(p_academy);
  if v_academy is null or not app_private.feature_on(v_academy, 'competition_links') then
    return '[]'::jsonb;
  end if;
  v_staff := coalesce(app_private.is_academy_coach(v_academy), false);

  return coalesce((
    with every as (
      select t.id, t.name, t.age_group, t.season, t.external_ref,
             coalesce(nullif(regexp_replace(t.age_group, '\D', '', 'g'), '')::integer, 999) as age,
             (exists (select 1 from public.team_members tm where tm.team_id = t.id and tm.profile_id = v_me)
              or exists (select 1 from public.players pl
                           join public.player_guardians pg on pg.player_id = pl.id and pg.profile_id = v_me
                          where pl.team_id = t.id)
              or exists (select 1 from public.players pl where pl.team_id = t.id and pl.profile_id = v_me)) as mine
        from public.teams t
       where t.academy_id = v_academy and t.status = 'active'
    ), seen as (
      select * from every e where v_staff or e.mine
    ), rows as (
      select s.id as team_id, s.name as team, s.age, s.mine,
             case when c.type = 'season' then 'league' else 'tournament' end as kind,
             1 as rank,
             c.id as competition_id, c.name as competition, c.season,
             coalesce((select a.name from public.academies a where a.id = c.organiser_id), c.organiser) as organiser,
             e.division,
             (c.mode <> 'comms_only'
              and coalesce((select d.ladder_enabled from public.competition_divisions d
                             where d.competition_id = c.id and d.division = e.division), true)) as has_table
        from seen s
        join public.competition_entries e on e.team_id = s.id and e.withdrawn_at is null
        join public.competitions c on c.id = e.competition_id
       where c.status = 'active'
         -- a tournament still being set up in the wizard is nobody's yet (0330)
         and (c.wizard_draft is null or c.published_at is not null)
         and app_private.is_competition_participant(c.id)
      union all
      select s.id, s.name, s.age, s.mine, 'imported', 2,
             null::uuid, null::text, s.season, null::text, g.division, true
        from seen s
        cross join lateral (
          select ig.division from public.imported_games ig
           where ig.academy_id = v_academy and ig.season = s.season
             and (app_private.team_key(ig.home) = app_private.team_key(s.external_ref)
                  or app_private.team_key(ig.away) = app_private.team_key(s.external_ref))
           order by (ig.division is null), ig.imported_at desc
           limit 1
        ) g
       where nullif(btrim(coalesce(s.external_ref, '')), '') is not null
         and app_private.scores_shown(s.id)
         -- division_table's own rule: the squad's people and its coaches
         and (coalesce(app_private.is_team_member(s.id), false) or coalesce(app_private.is_team_coach(s.id), false))
    )
    select jsonb_agg(jsonb_build_object(
             'team_id', r.team_id, 'team', r.team, 'mine', r.mine, 'kind', r.kind,
             'competition_id', r.competition_id, 'competition', r.competition, 'season', r.season,
             'organiser', r.organiser, 'division', r.division, 'table', r.has_table)
           order by r.age, r.team, r.rank, r.competition, r.division)
      from rows r
  ), '[]'::jsonb);
end;
$fn$;
revoke execute on function public.team_competitions(uuid) from public, anon;
grant execute on function public.team_competitions(uuid) to authenticated;

-- ---------------------------------------------------------- the league's side

-- Every club entered in a competition, for the people who run it: the club,
-- how many teams it has in, and its heads (owner or admin — the same people
-- the Clubs room holds, 0235) to message through open_competition_direct.
-- Anyone who is not the league, and a league that has not added the feature,
-- gets no clubs. Names and roles only; never a number, a coach or a family.
create or replace function public.competition_clubs_entered(p_competition uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_me  uuid := auth.uid();
  v_org uuid;
begin
  if v_me is null then
    return null;
  end if;
  select organiser_id into v_org from public.competitions where id = p_competition;
  if v_org is null
     or not app_private.feature_on(v_org, 'competition_links')
     or app_private.clubs_standing(p_competition, v_me) is distinct from 'league' then
    return jsonb_build_object('clubs', '[]'::jsonb, 'clubs_channel_id', null, 'unclaimed', 0);
  end if;

  return jsonb_build_object(
    'clubs_channel_id', (select ch.id from public.channels ch where ch.type = 'clubs' and ch.competition_id = p_competition),
    'unclaimed', (select count(*) from public.competition_entries e
                   where e.competition_id = p_competition and e.withdrawn_at is null and e.academy_id is null),
    'clubs', coalesce((
      select jsonb_agg(jsonb_build_object(
               'academy_id', a.id, 'club', a.name,
               'teams', (select count(*) from public.competition_entries e
                          where e.competition_id = p_competition and e.withdrawn_at is null and e.academy_id = a.id),
               'heads', coalesce((
                 select jsonb_agg(jsonb_build_object('profile_id', am.profile_id, 'name', p.full_name, 'role', initcap(am.role::text))
                                  order by (am.role <> 'owner'), p.full_name)
                   from public.academy_members am
                   join public.profiles p on p.id = am.profile_id
                  where am.academy_id = a.id and am.status = 'active' and am.role in ('owner', 'admin')
                    and am.profile_id <> v_me), '[]'::jsonb))
             order by a.name)
        from public.competition_clubs cc
        join public.academies a on a.id = cc.academy_id
       where cc.competition_id = p_competition and cc.status = 'active' and cc.academy_id <> v_org
    ), '[]'::jsonb));
end;
$fn$;
revoke execute on function public.competition_clubs_entered(uuid) from public, anon;
grant execute on function public.competition_clubs_entered(uuid) to authenticated;
