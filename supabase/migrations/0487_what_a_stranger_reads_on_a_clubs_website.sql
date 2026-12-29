-- 0487: the club website — what a stranger may read (hiro item 36; switch
-- `club_site`).
--
-- Five functions a person with no account may call, each listed in
-- `app_private.anon_callable` with its reason, each NULL unless the club has
-- added its website (so `/{slug}` is exactly the front door it was):
--
--   public_club_site(slug)       the frame and Home: the club's name, crest
--                                and colours, the line under its name, the
--                                About words, its teams (names and age
--                                groups; training times only if the club
--                                chose), its sponsors, its latest news, the
--                                competitions it plays in, whether
--                                registration is open, its own domain.
--   public_club_fixtures(slug)   what is coming and what has been: fixtures
--                                of its teams in PUBLISHED competitions.
--   public_club_ladders(slug)    the tables of the divisions its teams are in.
--   public_club_news(slug, id)   the published posts, or one of them.
--   public_club_by_domain(host)  which club a verified domain is — for the
--                                host routing in proxy.ts.
--
-- THE PUBLIC RULES, kept by what these functions read:
--   · they read no player, no guardian, no member, no profile, no contact:
--     team names, competition names, grounds, kick-offs, scores, ladder
--     rows, sponsors' names and links, and the words and one picture a
--     member of staff published;
--   · nothing of a competition before its Publish (`published_at`), nothing
--     of one run elsewhere (`comms_only`), and a division that keeps its
--     scores private shows "played", never a score or a table;
--   · a club's own training and friendlies are not fixtures and are not
--     listed — only training TIMES, by weekday, and only if the club ticked
--     "show training times".

/** A club by its slug, only if it has added its website. */
create or replace function app_private.site_club(p_slug text)
returns public.academies
language sql stable security definer set search_path = public as $fn$
  select a.* from public.academies a
   where a.slug = lower(btrim(p_slug)) and app_private.feature_on(a.id, 'club_site');
$fn$;
revoke execute on function app_private.site_club(text) from public, anon, authenticated;

create or replace function public.public_club_site(p_slug text)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  a        public.academies;
  s        public.club_site_settings;
  v_today  date;
  v_events jsonb;
begin
  a := app_private.site_club(p_slug);
  if a.id is null then
    return null;
  end if;
  select * into s from public.club_site_settings where academy_id = a.id;
  v_today := (now() at time zone coalesce(a.timezone, 'Australia/Sydney'))::date;

  -- A HOOK for public events (Agent 5, people and events): if a function
  -- public.public_club_events(text) exists when this runs, its answer is
  -- carried as `events` and the site draws it; until then there is no key
  -- and nothing is drawn. Nothing else needs changing here.
  if to_regprocedure('public.public_club_events(text)') is not null then
    begin
      execute 'select public.public_club_events($1)' into v_events using a.slug;
    exception when others then
      v_events := null;
    end;
  end if;

  return jsonb_build_object(
    'club', jsonb_build_object(
      'name', a.name, 'slug', a.slug, 'primary_colour', a.primary_colour,
      'secondary_colour', to_jsonb(a)->>'secondary_colour',
      'logo_url', a.logo_url, 'timezone', coalesce(a.timezone, 'Australia/Sydney')),
    'tagline', s.tagline,
    'about', s.about,
    'domain', (select d.domain from public.club_domains d where d.academy_id = a.id and d.verified_at is not null order by d.created_at limit 1),
    'register_open', exists (select 1 from jsonb_array_elements(coalesce(public.public_programs(a.slug)->'programs', '[]'::jsonb))),
    'programs', coalesce(jsonb_array_length(public.public_programs(a.slug)->'programs'), 0),
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'name', t.name, 'age_group', t.age_group,
               -- Where this team can be followed with no account: its entry in a published competition.
               'follow', (select jsonb_build_object('slug', c.public_slug, 'division', ce.division, 'entry', ce.id, 'competition', c.name)
                            from public.competition_entries ce
                            join public.competitions c on c.id = ce.competition_id
                           where ce.team_id = t.id and ce.withdrawn_at is null
                             and c.published_at is not null and c.public_slug is not null and c.mode::text <> 'comms_only' and c.ended_at is null
                           order by c.starts_on desc nulls last, c.created_at desc limit 1),
               'training', case when coalesce(s.show_training, false) then coalesce((
                 select jsonb_agg(jsonb_build_object('days', to_jsonb(es.days), 'at', to_char(es.at_time, 'HH24:MI'),
                                                     'ground', coalesce((select v.name from public.venues v where v.id = es.venue_id), es.venue))
                                  order by es.at_time)
                   from public.event_series es
                  where es.team_id = t.id and es.type = 'training'
                    and (es.ends_on is null or es.ends_on >= v_today)), '[]'::jsonb) end)
               order by app_private.age_number(t.age_group) nulls last, t.name)
        from public.teams t
       where t.academy_id = a.id and t.status = 'active'), '[]'::jsonb),
    'sponsors', coalesce((
      select jsonb_agg(jsonb_build_object('id', sp.id, 'name', sp.name, 'url', sp.url, 'logo_url', sp.logo_url, 'tagline', sp.tagline) order by sp.sort, sp.name)
        from public.academy_sponsors sp where sp.academy_id = a.id and sp.active), '[]'::jsonb),
    'news', coalesce((
      select jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title, 'excerpt', left(regexp_replace(n.body, '\s+', ' ', 'g'), 180),
                                          'image_url', n.image_url, 'image_width', n.image_width, 'image_height', n.image_height,
                                          'published_at', n.published_at) order by n.published_at desc)
        from (select * from public.club_news n0 where n0.academy_id = a.id and n0.published_at is not null
               order by n0.published_at desc limit 3) n), '[]'::jsonb),
    'competitions', coalesce((
      select jsonb_agg(jsonb_build_object('slug', c.public_slug, 'name', c.name, 'season', c.season,
                                          'organiser', (select o.name from public.academies o where o.id = c.organiser_id))
                       order by c.starts_on desc nulls last, c.name)
        from public.competitions c
       where c.public_slug is not null and c.published_at is not null and c.ended_at is null
         and (c.organiser_id = a.id
              or exists (select 1 from public.competition_entries ce join public.teams t on t.id = ce.team_id
                          where ce.competition_id = c.id and t.academy_id = a.id and ce.withdrawn_at is null))), '[]'::jsonb)
  ) || case when v_events is not null then jsonb_build_object('events', v_events) else '{}'::jsonb end;
end;
$fn$;
revoke execute on function public.public_club_site(text) from public;
grant execute on function public.public_club_site(text) to anon, authenticated;

/** The club's fixtures in published competitions: what is coming, and the last results. */
create or replace function public.public_club_fixtures(p_slug text)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  a public.academies;
begin
  a := app_private.site_club(p_slug);
  if a.id is null then
    return null;
  end if;
  return (
    with g as (
      select f.id, f.starts_at, f.status::text as status, f.division, f.round,
             c.name as competition, c.public_slug as competition_slug,
             he.display_name as home, ae.display_name as away,
             coalesce(v.name, f.venue_label) as ground, f.field_label,
             (ht.academy_id = a.id) as home_ours, (awt.academy_id = a.id) as away_ours,
             coalesce(ht.name, awt.name) as our_team_fallback,
             case when ht.academy_id = a.id then ht.name else awt.name end as our_team,
             r.scores_public,
             f.home_score, f.away_score
        from public.fixtures f
        join public.competitions c on c.id = f.competition_id
        left join public.competition_entries he on he.id = f.home_entry_id
        left join public.competition_entries ae on ae.id = f.away_entry_id
        left join public.teams ht on ht.id = he.team_id
        left join public.teams awt on awt.id = ae.team_id
        left join public.venues v on v.id = f.venue_id
        cross join lateral app_private.division_rules(f.competition_id, f.division) r
       where c.published_at is not null and c.public_slug is not null and c.mode::text <> 'comms_only'
         and f.status::text <> 'bye'
         and (ht.academy_id = a.id or awt.academy_id = a.id)
         and f.starts_at > now() - interval '60 days' and f.starts_at < now() + interval '60 days'
    ), shaped as (
      select g.*, jsonb_build_object(
               'id', g.id, 'starts_at', g.starts_at, 'competition', g.competition, 'competition_slug', g.competition_slug,
               'division', g.division, 'round', g.round, 'home', g.home, 'away', g.away,
               'ground', g.ground, 'field', g.field_label, 'our_team', g.our_team,
               'our_side', case when g.home_ours then 'home' else 'away' end,
               'state', case when g.status in ('final', 'forfeit') then 'played'
                             when g.status = 'cancelled' then 'called_off'
                             when g.status = 'postponed' then 'postponed' else 'to_come' end,
               'scores_hidden', not coalesce(g.scores_public, true),
               'home_score', case when g.status in ('final', 'forfeit') and coalesce(g.scores_public, true) then g.home_score end,
               'away_score', case when g.status in ('final', 'forfeit') and coalesce(g.scores_public, true) then g.away_score end) as row
        from g
    )
    select jsonb_build_object(
      'timezone', coalesce(a.timezone, 'Australia/Sydney'),
      'upcoming', coalesce((select jsonb_agg(x.row order by x.starts_at)
                              from (select * from shaped where status not in ('final', 'forfeit') and starts_at >= now() - interval '3 hours'
                                     order by starts_at limit 40) x), '[]'::jsonb),
      'results', coalesce((select jsonb_agg(x.row order by x.starts_at desc)
                             from (select * from shaped where status in ('final', 'forfeit') order by starts_at desc limit 40) x), '[]'::jsonb))
  );
end;
$fn$;
revoke execute on function public.public_club_fixtures(text) from public;
grant execute on function public.public_club_fixtures(text) to anon, authenticated;

/** The table of every division the club's teams are in, where the league keeps one in public. */
create or replace function public.public_club_ladders(p_slug text)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  a public.academies;
begin
  a := app_private.site_club(p_slug);
  if a.id is null then
    return null;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'competition', d.competition, 'competition_slug', d.public_slug, 'division', d.division, 'season', d.season,
             'rows', (select jsonb_agg(jsonb_build_object(
                               'pos', l.ord, 'team', l.team_name, 'ours', l.entry_id = any (d.ours),
                               'played', l.played, 'won', l.won, 'drawn', l.drawn, 'lost', l.lost,
                               'gf', l.goals_for, 'ga', l.goals_against, 'gd', l.goal_difference, 'points', l.points) order by l.ord)
                        from app_private.ladder(d.competition_id, d.division) with ordinality as l(entry_id, team_name, group_label, played, won, drawn, lost, goals_for, goals_against, goal_difference, points, ord)))
             order by d.starts_on desc nulls last, d.competition, d.division)
      from (
        select c.id as competition_id, c.name as competition, c.public_slug, c.season, c.starts_on, ce.division, array_agg(ce.id) as ours
          from public.competition_entries ce
          join public.teams t on t.id = ce.team_id
          join public.competitions c on c.id = ce.competition_id
          cross join lateral app_private.division_rules(c.id, ce.division) r
         where t.academy_id = a.id and ce.withdrawn_at is null
           and c.published_at is not null and c.public_slug is not null and c.mode::text <> 'comms_only' and c.ended_at is null
           and coalesce(r.scores_public, true)
           and coalesce((select dv.ladder_enabled from public.competition_divisions dv where dv.competition_id = c.id and dv.division = ce.division), true)
         group by c.id, c.name, c.public_slug, c.season, c.starts_on, ce.division) d), '[]'::jsonb);
end;
$fn$;
revoke execute on function public.public_club_ladders(text) from public;
grant execute on function public.public_club_ladders(text) to anon, authenticated;

/** The club's published news: the list (newest first), or one post in full. */
create or replace function public.public_club_news(p_slug text, p_id uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare
  a public.academies;
begin
  a := app_private.site_club(p_slug);
  if a.id is null then
    return null;
  end if;
  if p_id is not null then
    return (select jsonb_build_object('id', n.id, 'title', n.title, 'body', n.body, 'image_url', n.image_url,
                                      'image_width', n.image_width, 'image_height', n.image_height, 'published_at', n.published_at)
              from public.club_news n where n.id = p_id and n.academy_id = a.id and n.published_at is not null);
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title, 'excerpt', left(regexp_replace(n.body, '\s+', ' ', 'g'), 180),
                                        'image_url', n.image_url, 'image_width', n.image_width, 'image_height', n.image_height,
                                        'published_at', n.published_at) order by n.published_at desc)
      from (select * from public.club_news n0 where n0.academy_id = a.id and n0.published_at is not null
             order by n0.published_at desc limit 50) n), '[]'::jsonb);
end;
$fn$;
revoke execute on function public.public_club_news(text, uuid) from public;
grant execute on function public.public_club_news(text, uuid) to anon, authenticated;

/** Which club a domain is — only a domain whose DNS record was seen, of a club with its website on. */
create or replace function public.public_club_by_domain(p_host text)
returns text
language sql stable security definer set search_path = public as $fn$
  select a.slug
    from public.club_domains d
    join public.academies a on a.id = d.academy_id
   where d.domain = lower(btrim(split_part(coalesce(p_host, ''), ':', 1)))
     and d.verified_at is not null
     and app_private.feature_on(a.id, 'club_site');
$fn$;
revoke execute on function public.public_club_by_domain(text) from public;
grant execute on function public.public_club_by_domain(text) to anon, authenticated;

insert into app_private.anon_callable (proname, why) values
  ('public_club_site', 'a club''s website (its club_site switch): name, crest, colours, About, team names and age groups, training times only if the club chose, sponsors, the latest news staff published, the competitions it plays in — never a player, a roster or a contact'),
  ('public_club_fixtures', 'a club''s website: its teams'' fixtures and results in published competitions — teams, kick-off, ground, score where the division shows scores — never a friendly, a training session or a person'),
  ('public_club_ladders', 'a club''s website: the public table of each division its teams are in — team names and numbers'),
  ('public_club_news', 'a club''s website: the posts its staff published — a title, words and one picture a staff member vouched for; refused if they hold an email or a phone number'),
  ('public_club_by_domain', 'which club a verified custom domain belongs to, for host routing — a slug, nothing else')
on conflict (proname) do update set why = excluded.why;
