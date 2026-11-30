-- 0313 — a tournament in four steps (the simplicity rebuild, Part 2; Joey,
-- 30 Nov 2026: "setting up a tournament took too long").
--
-- The lean app's /competitions/new is a wizard: dates → divisions & teams →
-- share → venue, then the draw is built by itself, previewed and published.
-- Everything the wizard writes goes through ONE function, so "Next" on a step
-- is one request:
--
--   tournament_wizard(draft, 'save')     the competition (made here the first
--                                        time, with its public address), its
--                                        divisions and its teams, in groups;
--   tournament_wizard(draft, 'preview')  the same, then the whole draw built
--                                        with the generator every draw uses,
--                                        checked, read back — and UNDONE: a
--                                        preview keeps no game;
--   tournament_wizard(draft, 'publish')  the same, kept; the venue and its
--                                        fields are saved for next time.
--
-- The draft is the wizard's whole state (jsonb):
--   { competition_id?, organiser_id, name,
--     days: [{ date: 'YYYY-MM-DD', start: 'HH:MM', finish: 'HH:MM' }, …],
--     divisions: [{ name, format: 'groups_finals' | 'round_robin' | 'knockout',
--                   game_mins, groups: [[team, …], …] }, …],
--     venue: { id? , name?, address? }, fields: n }
--
-- The link is shared at step 3, before there is a draw. So the competition is
-- public (slug + published_at) from the first save, and what keeps an
-- unpublished draw off the public page is that it does not exist: a preview
-- is built inside a block that is rolled back, and Publish is the first time
-- a fixture is kept. No public reader changes.
--
-- Nothing here is a second draw engine: the group games are
-- generate_fixtures (0276), the finals create_finals (0276), the check
-- draw_quality. What is new is the glue — a common time grid so divisions of
-- different game lengths share the fields, finals put in the first free slot
-- after their own groups, a knockout bracket written as the 'W:' sources the
-- finals already use, and a tournament of several days laid over them.
--
-- Who may: creating is today's insert rule on competitions (the
-- organisation's owners and admins, 0208); changing is whoever runs the
-- competition (may_run, 0164). It only ever touches a competition it made
-- (wizard_draft is not null), so it cannot be pointed at a league's season.

alter table public.competitions add column if not exists wizard_draft jsonb;
comment on column public.competitions.wizard_draft is
  'The four-step wizard''s draft (0313). Null for every competition not made by it; '
  'carries published_at once its draw has been published.';

-- A public address from the name: "NRIFA Gala Day, 14 Dec" → nrifa-gala-day-14-dec,
-- then -2, -3 … while somebody has it.
create or replace function app_private.wizard_slug(p_name text, p_competition uuid default null)
returns text
language plpgsql stable security definer set search_path = public as $fn$
declare
  v_base text := btrim(regexp_replace(lower(coalesce(p_name, '')), '[^a-z0-9]+', '-', 'g'), '-');
  v_try  text;
  v_n    integer := 1;
begin
  v_base := btrim(left(v_base, 48), '-');
  if length(v_base) < 3 then
    v_base := btrim('tournament-' || v_base, '-');
  end if;
  loop
    v_try := case when v_n = 1 then v_base else v_base || '-' || v_n end;
    exit when not exists (select 1 from public.competitions c where c.public_slug = v_try and c.id is distinct from p_competition);
    v_n := v_n + 1;
  end loop;
  return v_try;
end;
$fn$;
revoke execute on function app_private.wizard_slug(text, uuid) from public, anon, authenticated;

-- The fields with no game at that moment, in the order given — the same
-- question the generator asks before it puts a game on one.
create or replace function app_private.wizard_free_fields(p_competition uuid, p_at timestamptz, p_fields text[], p_venue text)
returns text[]
language sql stable security definer set search_path = public as $fn$
  select coalesce(array_agg(f.name order by f.ord), '{}'::text[])
    from unnest(p_fields) with ordinality f(name, ord)
   where not exists (
     select 1 from public.fixtures x
      where x.competition_id = p_competition and x.starts_at = p_at
        and x.field_label = f.name and coalesce(x.venue_label, '') = coalesce(p_venue, ''));
$fn$;
revoke execute on function app_private.wizard_free_fields(uuid, timestamptz, text[], text) from public, anon, authenticated;

-- The draw of one tournament, its divisions taken in the order given: the
-- group games by the generator every draw uses (0276), the finals by
-- create_finals in the first free slots after their own groups, a knockout
-- as a bracket of 'W:' sources. Everything on one grid of kick-offs from
-- p_start, p_grid minutes apart. Called only by tournament_wizard, which has
-- already asked who is calling.
create or replace function app_private.wizard_draw(p_competition uuid, p_divs jsonb, p_start timestamptz, p_grid integer, p_fields text[], p_venue text)
returns void
language plpgsql security definer set search_path = public as $fn$
declare
  d          jsonb;
  v_div      text;
  v_format   text;
  v_mins     integer;
  v_gap      integer;
  v_teams    integer;
  v_ngroups  integer;
  v_t        timestamptz;
  v_t1       timestamptz;
  v_t2       timestamptz;
  v_free     text[];
  v_free2    text[];
  v_ids      uuid[];
  v_b        integer;
  v_order    integer[];
  v_next     integer[];
  v_m        integer;
  v_o        integer;
  v_side_e   uuid[];
  v_side_s   text[];
  v_new_e    uuid[];
  v_new_s    text[];
  v_size     integer;
  v_i        integer;
  v_he       uuid;
  v_ae       uuid;
  v_hs       text;
  v_as       text;
  v_fx       uuid;
  v_round_at timestamptz;
  v_tt       timestamptz;
begin
  for d in select x.value from jsonb_array_elements(p_divs) x loop
    v_div := btrim(d->>'name');
    v_format := coalesce(d->>'format', 'groups_finals');
    v_mins := greatest(10, least(120, coalesce((d->>'game_mins')::integer, 20)));
    v_gap := p_grid - v_mins;
    select count(*), count(distinct coalesce(e.group_label, '')) into v_teams, v_ngroups
      from public.competition_entries e where e.competition_id = p_competition and e.division = v_div;
    if v_teams < 2 then
      raise exception '% needs at least two teams', v_div using errcode = '22023';
    end if;

    if v_format <> 'knockout' then
      -- Every team plays every other in its group: the generator every draw uses.
      perform public.generate_fixtures(p_competition, v_div, p_start, v_mins, v_gap, p_fields, p_venue, false, 0, 1, null);

      if v_format = 'groups_finals' and v_teams >= 3 then
        -- The finals go in the first free slots after this division's own
        -- group games, so the youngest are not kept waiting for the oldest.
        select max(f.starts_at) + make_interval(mins => p_grid) into v_t
          from public.fixtures f where f.competition_id = p_competition and f.division = v_div;
        if v_ngroups >= 2 and array_length(p_fields, 1) >= 2 then
          loop
            v_free := app_private.wizard_free_fields(p_competition, v_t, p_fields, p_venue);
            exit when coalesce(array_length(v_free, 1), 0) >= 2;
            v_t := v_t + make_interval(mins => p_grid);
          end loop;
          v_t2 := v_t + make_interval(mins => p_grid);
          loop
            v_free2 := app_private.wizard_free_fields(p_competition, v_t2, p_fields, p_venue);
            exit when coalesce(array_length(v_free2, 1), 0) >= 1;
            v_t2 := v_t2 + make_interval(mins => p_grid);
          end loop;
          perform public.create_finals(p_competition, v_div, v_t, v_mins, v_gap, array[v_free[1], v_free[2]], p_venue, 2, v_t2);
          if not (v_free[1] = any (v_free2)) then
            update public.fixtures set field_label = v_free2[1]
             where competition_id = p_competition and division = v_div and stage = 'final' and round = 'Final';
          end if;
        elsif v_ngroups >= 2 then
          -- One field: the semi-finals one after the other, then the final.
          loop
            exit when coalesce(array_length(app_private.wizard_free_fields(p_competition, v_t, p_fields, p_venue), 1), 0) >= 1;
            v_t := v_t + make_interval(mins => p_grid);
          end loop;
          v_t1 := v_t + make_interval(mins => p_grid);
          loop
            exit when coalesce(array_length(app_private.wizard_free_fields(p_competition, v_t1, p_fields, p_venue), 1), 0) >= 1;
            v_t1 := v_t1 + make_interval(mins => p_grid);
          end loop;
          v_t2 := v_t1 + make_interval(mins => p_grid);
          loop
            exit when coalesce(array_length(app_private.wizard_free_fields(p_competition, v_t2, p_fields, p_venue), 1), 0) >= 1;
            v_t2 := v_t2 + make_interval(mins => p_grid);
          end loop;
          perform public.create_finals(p_competition, v_div, v_t, v_mins, v_gap, p_fields, p_venue, 2, v_t2);
          update public.fixtures set starts_at = v_t1
           where competition_id = p_competition and division = v_div and stage = 'final' and round = 'Semi-final 2';
        else
          -- One table: first plays second.
          loop
            v_free := app_private.wizard_free_fields(p_competition, v_t, p_fields, p_venue);
            exit when coalesce(array_length(v_free, 1), 0) >= 1;
            v_t := v_t + make_interval(mins => p_grid);
          end loop;
          perform public.create_finals(p_competition, v_div, v_t, v_mins, v_gap, array[v_free[1]], p_venue, 2, null);
        end if;
      end if;

    else
      -- A knockout: the bracket written as the finals already are — a
      -- game whose side is "the winner of that game" ('W:<fixture>'),
      -- filled in by the same resolver as results come in. Seeded in the
      -- order the teams were typed; with a number that is not 2, 4, 8 or
      -- 16 the top seeds sit the first round out.
      select array_agg(e.id order by coalesce(e.seed, 0), e.display_name) into v_ids
        from public.competition_entries e where e.competition_id = p_competition and e.division = v_div;
      v_b := 2;
      while v_b < v_teams loop
        v_b := v_b * 2;
      end loop;
      v_order := array[1, 2];
      while array_length(v_order, 1) < v_b loop
        v_m := array_length(v_order, 1) * 2;
        v_next := '{}';
        foreach v_o in array v_order loop
          v_next := v_next || v_o || (v_m + 1 - v_o);
        end loop;
        v_order := v_next;
      end loop;
      v_side_e := '{}';
      v_side_s := '{}';
      foreach v_o in array v_order loop
        v_side_e := v_side_e || v_ids[v_o];
        v_side_s := v_side_s || null::text;
      end loop;
      v_size := v_b;
      v_t := p_start;
      while v_size >= 2 loop
        v_new_e := '{}';
        v_new_s := '{}';
        v_round_at := null;
        for v_i in 1..(v_size / 2) loop
          v_he := v_side_e[2 * v_i - 1];
          v_ae := v_side_e[2 * v_i];
          v_hs := v_side_s[2 * v_i - 1];
          v_as := v_side_s[2 * v_i];
          if (v_he is null and v_hs is null) or (v_ae is null and v_as is null) then
            -- Nobody to play: the side that is there goes straight through.
            v_new_e := v_new_e || coalesce(v_he, v_ae);
            v_new_s := v_new_s || coalesce(v_hs, v_as);
          else
            v_tt := v_t;
            loop
              v_free := app_private.wizard_free_fields(p_competition, v_tt, p_fields, p_venue);
              exit when coalesce(array_length(v_free, 1), 0) >= 1;
              v_tt := v_tt + make_interval(mins => p_grid);
            end loop;
            insert into public.fixtures (competition_id, division, round, stage,
              home_entry_id, away_entry_id, home_source, away_source,
              starts_at, duration_mins, venue_label, field_label)
            values (p_competition, v_div,
              case v_size when 2 then 'Final' when 4 then 'Semi-final ' || v_i when 8 then 'Quarter-final ' || v_i
                   else 'Round of ' || v_size || ', game ' || v_i end,
              'final', v_he, v_ae, v_hs, v_as, v_tt, v_mins, p_venue, v_free[1])
            returning id into v_fx;
            v_new_e := v_new_e || null::uuid;
            v_new_s := v_new_s || ('W:' || v_fx);
            v_round_at := greatest(coalesce(v_round_at, v_tt), v_tt);
          end if;
        end loop;
        v_side_e := v_new_e;
        v_side_s := v_new_s;
        v_size := v_size / 2;
        if v_round_at is not null then
          v_t := v_round_at + make_interval(mins => p_grid);
        end if;
      end loop;
    end if;
  end loop;
end;
$fn$;
revoke execute on function app_private.wizard_draw(uuid, jsonb, timestamptz, integer, text[], text) from public, anon, authenticated;

create or replace function public.tournament_wizard(p_draft jsonb, p_action text default 'save')
returns jsonb
language plpgsql security definer set search_path = public as $fn$
declare
  v_uid      uuid := auth.uid();
  v_comp     uuid := nullif(p_draft->>'competition_id', '')::uuid;
  v_org      uuid := nullif(p_draft->>'organiser_id', '')::uuid;
  v_name     text := btrim(coalesce(p_draft->>'name', ''));
  v_days     jsonb := case when jsonb_typeof(p_draft->'days') = 'array' then p_draft->'days' else '[]'::jsonb end;
  v_divs     jsonb := case when jsonb_typeof(p_draft->'divisions') = 'array' then p_draft->'divisions' else '[]'::jsonb end;
  c          public.competitions;
  v_tz       text;
  d          jsonb;
  g          record;
  v_s        timestamptz;
  v_f        timestamptz;
  v_day_start  timestamptz[] := '{}';
  v_day_finish timestamptz[] := '{}';
  v_first    date;
  v_last     date;
  -- divisions and teams
  v_rank     integer := 0;
  v_div      text;
  v_format   text;
  v_mins     integer;
  v_keep     text[] := '{}';
  v_groups   jsonb;
  v_many     boolean;
  v_gi       integer;
  v_team     text;
  v_names    text[];
  v_lower    text[];
  v_seed     integer;
  v_any      boolean;
  -- the draw
  v_nfields  integer;
  v_venue_id uuid;
  v_venue    public.venues;
  v_label    text;
  v_address  text;
  v_have     text[];
  v_fields   text[];
  v_k        integer;
  v_field    text;
  v_maxmins  integer;
  v_grid     integer;
  v_gap      integer;
  v_slots    integer;
  v_from     integer[] := '{}';
  v_start    timestamptz;
  v_teams    integer;
  v_ngroups  integer;
  v_t        timestamptz;
  v_t1       timestamptz;
  v_t2       timestamptz;
  v_free     text[];
  v_free2    text[];
  v_end      timestamptz;
  v_finish   timestamptz;
  v_preview  jsonb;
  v_best     jsonb;
  v_alt      jsonb;
  v_tried    boolean;
  v_last_at  timestamptz;
  v_best_at  timestamptz;
  -- the pitches
  v_n        integer;
  v_x        numeric;
  v_y        numeric;
  v_px       numeric;
  v_py       numeric;
  v_found    boolean;
  -- a knockout
  v_ids      uuid[];
  v_b        integer;
  v_order    integer[];
  v_next     integer[];
  v_m        integer;
  v_o        integer;
  v_side_e   uuid[];
  v_side_s   text[];
  v_new_e    uuid[];
  v_new_s    text[];
  v_size     integer;
  v_i        integer;
  v_he       uuid;
  v_ae       uuid;
  v_hs       text;
  v_as       text;
  v_fx       uuid;
  v_round_at timestamptz;
  v_tt       timestamptz;
begin
  if v_uid is null then
    raise exception 'sign in' using errcode = '42501';
  end if;
  if p_action not in ('save', 'preview', 'publish') then
    raise exception 'save, preview or publish' using errcode = '22023';
  end if;

  -- ------------------------------------------------- who, and which one
  if v_comp is null then
    if v_org is null or not coalesce(app_private.is_academy_staff(v_org), false) then
      raise exception 'only the people who run this organisation set up a tournament' using errcode = '42501';
    end if;
  else
    select * into c from public.competitions where id = v_comp for update;
    if c.id is null or c.wizard_draft is null or not coalesce(app_private.may_run(v_comp, 'competition'), false) then
      raise exception 'only the organiser changes this tournament' using errcode = '42501';
    end if;
    if c.wizard_draft ? 'published_at' then
      raise exception 'This tournament is published. Change it from its own page.' using errcode = '22023';
    end if;
    v_org := c.organiser_id;
  end if;
  if length(v_name) < 2 or length(v_name) > 80 then
    raise exception 'give the tournament a name' using errcode = '22023';
  end if;
  select coalesce(a.timezone, 'Australia/Sydney') into v_tz from public.academies a where a.id = v_org;

  -- ------------------------------------------------------------ the days
  if jsonb_array_length(v_days) = 0 or jsonb_array_length(v_days) > 14 then
    raise exception 'pick the day' using errcode = '22023';
  end if;
  for d in select x.value from jsonb_array_elements(v_days) x order by x.value->>'date' loop
    if coalesce(d->>'date', '') !~ '^\d{4}-\d{2}-\d{2}$'
       or coalesce(d->>'start', '') !~ '^\d{2}:\d{2}$' or coalesce(d->>'finish', '') !~ '^\d{2}:\d{2}$' then
      raise exception 'a day is a date, a start and a finish' using errcode = '22023';
    end if;
    -- A calendar day and a clock time in the organiser's zone, never a UTC guess.
    v_s := ((d->>'date') || ' ' || (d->>'start'))::timestamp at time zone v_tz;
    v_f := ((d->>'date') || ' ' || (d->>'finish'))::timestamp at time zone v_tz;
    if v_f <= v_s then
      raise exception 'the finish is after the start' using errcode = '22023';
    end if;
    v_day_start := v_day_start || v_s;
    v_day_finish := v_day_finish || v_f;
    v_first := coalesce(v_first, (d->>'date')::date);
    v_last := (d->>'date')::date;
  end loop;

  -- ----------------------------------------------------- the competition
  if v_comp is null then
    insert into public.competitions (organiser_id, name, type, mode, season, starts_on, ends_on, public_slug, published_at, created_by, wizard_draft)
    values (v_org, v_name, 'tournament', 'managed', extract(year from v_first)::text, v_first, v_last,
            app_private.wizard_slug(v_name), now(), v_uid, '{}'::jsonb)
    returning * into c;
    v_comp := c.id;
  else
    update public.competitions
       set name = v_name, starts_on = v_first, ends_on = v_last, season = extract(year from v_first)::text
     where id = v_comp
    returning * into c;
  end if;

  -- ------------------------------------------- divisions, teams, groups
  if jsonb_array_length(v_divs) > 16 then
    raise exception 'sixteen divisions at most' using errcode = '22023';
  end if;
  for d in select x.value from jsonb_array_elements(v_divs) x loop
    v_rank := v_rank + 1;
    v_div := btrim(coalesce(d->>'name', ''));
    if length(v_div) < 1 or length(v_div) > 40 then
      raise exception 'a division needs a name' using errcode = '22023';
    end if;
    if v_div = any (v_keep) then
      raise exception 'two divisions are called %', v_div using errcode = '22023';
    end if;
    v_format := coalesce(d->>'format', 'groups_finals');
    if v_format not in ('groups_finals', 'round_robin', 'knockout') then
      raise exception 'a format is groups then finals, everyone plays everyone, or knockout' using errcode = '22023';
    end if;
    v_mins := greatest(10, least(120, coalesce((d->>'game_mins')::integer, 20)));
    v_keep := v_keep || v_div;

    insert into public.competition_divisions (competition_id, division, age_group, match_length_mins, rank)
    values (v_comp, v_div, case when v_div ~* '^u\d{1,2}$' then upper(v_div) end, v_mins, v_rank)
    on conflict (competition_id, division) do update
      set age_group = excluded.age_group, match_length_mins = excluded.match_length_mins, rank = excluded.rank;

    v_groups := case when jsonb_typeof(d->'groups') = 'array' then d->'groups' else '[]'::jsonb end;
    -- Groups are lettered only when there are several and the format plays in groups.
    select count(*) > 1 into v_many
      from jsonb_array_elements(v_groups) x
     where jsonb_typeof(x.value) = 'array'
       and exists (select 1 from jsonb_array_elements_text(x.value) y where btrim(y.value) <> '');
    v_many := v_many and v_format = 'groups_finals';
    v_names := '{}';
    v_lower := '{}';
    v_seed := 0;
    v_gi := 0;
    for g in select x.value from jsonb_array_elements(v_groups) x where jsonb_typeof(x.value) = 'array' loop
      v_any := false;
      for v_team in select left(btrim(y.value), 60) from jsonb_array_elements_text(g.value) y loop
        if v_team = '' or lower(v_team) = any (v_lower) then
          continue;
        end if;
        if not v_any then
          v_any := true;
          v_gi := v_gi + 1;
        end if;
        v_seed := v_seed + 1;
        if v_seed > 64 then
          raise exception '% has more than 64 teams', v_div using errcode = '22023';
        end if;
        insert into public.competition_entries (competition_id, division, display_name, group_label, seed)
        values (v_comp, v_div, v_team, case when v_many then chr(64 + v_gi) end, v_seed)
        on conflict (competition_id, division, display_name) do update
          set group_label = excluded.group_label, seed = excluded.seed;
        v_names := v_names || v_team;
        v_lower := v_lower || lower(v_team);
      end loop;
    end loop;
    delete from public.competition_entries e
     where e.competition_id = v_comp and e.division = v_div and not (e.display_name = any (v_names));
  end loop;
  delete from public.competition_entries e where e.competition_id = v_comp and not (e.division = any (v_keep));
  delete from public.competition_divisions cd where cd.competition_id = v_comp and not (cd.division = any (v_keep));

  update public.competitions
     set wizard_draft = (p_draft - 'published_at') || jsonb_build_object('competition_id', v_comp, 'organiser_id', v_org)
   where id = v_comp;

  -- ------------------------------------------------------------ the draw
  if p_action in ('preview', 'publish') then
    if jsonb_array_length(v_divs) = 0 then
      raise exception 'add a division' using errcode = '22023';
    end if;
    v_nfields := coalesce((p_draft->>'fields')::integer, 0);
    if v_nfields not between 1 and 12 then
      raise exception 'say how many fields' using errcode = '22023';
    end if;
    v_venue_id := nullif(p_draft#>>'{venue,id}', '')::uuid;
    v_address := nullif(btrim(coalesce(p_draft#>>'{venue,address}', '')), '');
    if v_venue_id is not null then
      select * into v_venue from public.venues where id = v_venue_id and academy_id = v_org;
      if v_venue.id is null then
        raise exception 'that venue is not this organisation''s' using errcode = '22023';
      end if;
      v_label := v_venue.name;
    else
      v_label := left(btrim(coalesce(p_draft#>>'{venue,name}', '')), 80);
      if length(v_label) < 2 then
        raise exception 'say where it is played' using errcode = '22023';
      end if;
      -- Typed again, it is the venue already saved, not a second one.
      select v.id into v_venue_id from public.venues v
       where v.academy_id = v_org and lower(v.name) = lower(v_label) order by v.created_at limit 1;
    end if;

    -- The fields by name: the venue's own pitches first, then "Field N".
    select coalesce(array_agg(p.name order by p.sort, p.name), '{}'::text[]) into v_have
      from public.pitches p where p.venue_id = v_venue_id and p.parent_id is null;
    v_fields := coalesce(v_have[1:v_nfields], '{}'::text[]);
    v_k := coalesce(array_length(v_have, 1), 0);
    while coalesce(array_length(v_fields, 1), 0) < v_nfields loop
      v_k := v_k + 1;
      if not (('Field ' || v_k) = any (v_have)) then
        v_fields := v_fields || ('Field ' || v_k);
      end if;
    end loop;

    -- One time grid for the whole tournament — the longest game and a
    -- five-minute changeover — so divisions with different game lengths share
    -- the fields and the generator's "is this field taken at this moment"
    -- stays true across them. A shorter game simply has a longer changeover.
    select max(greatest(10, least(120, coalesce((x.value->>'game_mins')::integer, 20)))) into v_maxmins
      from jsonb_array_elements(v_divs) x;
    v_grid := v_maxmins + 5;
    v_start := v_day_start[1];
    -- v_from[day]: the first kick-off of that day, counted from the first morning.
    v_m := 0;
    for v_i in 1..array_length(v_day_start, 1) loop
      -- How many kick-offs fit this day with the last game over by the finish.
      v_slots := floor((extract(epoch from (v_day_finish[v_i] - v_day_start[v_i])) / 60 + 5) / v_grid)::integer;
      if v_slots < 1 then
        raise exception 'the day is shorter than one game' using errcode = '22023';
      end if;
      v_from := v_from || v_m;
      v_m := v_m + v_slots;
    end loop;

    begin
      -- Publishing saves the ground for next time: the venue, and a pitch per field.
      if p_action = 'publish' then
        if v_venue_id is null then
          insert into public.venues (academy_id, name, address) values (v_org, v_label, v_address)
          returning id into v_venue_id;
        end if;
        foreach v_field in array v_fields loop
          if not exists (select 1 from public.pitches p where p.venue_id = v_venue_id and p.parent_id is null and p.name = v_field) then
            -- The next free spot on the canvas, as add_pitch (0198) lays them.
            select count(*) into v_n from public.pitches where venue_id = v_venue_id and parent_id is null;
            v_found := false;
            v_px := 0;
            v_py := 0;
            for v_y in select unnest(array[4, 54]) loop
              for v_x in select unnest(array[3, 36, 69]) loop
                if not v_found and not exists (
                  select 1 from public.pitches p
                   where p.venue_id = v_venue_id and p.parent_id is null
                     and p.x < v_x + 28 and p.x + p.w > v_x and p.y < v_y + 42 and p.y + p.h > v_y
                ) then
                  v_found := true;
                  v_px := v_x;
                  v_py := v_y;
                end if;
              end loop;
            end loop;
            insert into public.pitches (academy_id, venue_id, name, size, x, y, w, h, sort)
            values (v_org, v_venue_id, v_field, 'full', v_px, v_py, 28, 42, v_n);
          end if;
        end loop;
      end if;

      -- The divisions youngest first, as they were given. When that does not
      -- fit the days, the same draw is tried with the divisions in another
      -- order (each one moved to the end; then back to front) and the one
      -- whose last game kicks off earliest is kept: a division of three-team groups left
      -- to last plays one game at a time while fields stand empty.
      v_best := v_divs;
      v_tried := false;
      begin
        perform app_private.wizard_draw(v_comp, v_divs, v_start, v_grid, v_fields, v_label);
        select max(f.starts_at) into v_last_at from public.fixtures f where f.competition_id = v_comp;
        if jsonb_array_length(v_divs) between 2 and 6
           and v_last_at >= v_start + make_interval(mins => v_m * v_grid) then
          v_tried := true;
          raise exception 'try another order' using errcode = 'SQ314';
        end if;
      exception
        when sqlstate 'SQ314' then
          null;
      end;
      if v_tried then
        v_best_at := v_last_at;
        for v_i in 1..jsonb_array_length(v_divs) loop
          -- One division moved to the end — the later ones first, so the
          -- youngest keep the morning when that is as good; the last pass is
          -- the list reversed. The first of the best is kept.
          if v_i < jsonb_array_length(v_divs) then
            select jsonb_agg(x.value order by (x.ordinality = jsonb_array_length(v_divs) - v_i), x.ordinality) into v_alt
              from jsonb_array_elements(v_divs) with ordinality x;
          else
            select jsonb_agg(x.value order by x.ordinality desc) into v_alt
              from jsonb_array_elements(v_divs) with ordinality x;
          end if;
          begin
            perform app_private.wizard_draw(v_comp, v_alt, v_start, v_grid, v_fields, v_label);
            select max(f.starts_at) into v_last_at from public.fixtures f where f.competition_id = v_comp;
            raise exception 'try another order' using errcode = 'SQ314';
          exception
            when sqlstate 'SQ314' then
              null;
          end;
          if v_last_at < v_best_at then
            v_best := v_alt;
            v_best_at := v_last_at;
          end if;
        end loop;
        perform app_private.wizard_draw(v_comp, v_best, v_start, v_grid, v_fields, v_label);
      end if;

      -- Several days: everything above was laid on one unbroken run of
      -- kick-offs from the first morning. The ones past a day's finish move
      -- to the next day's start, in the same order on the same fields, so
      -- nothing that was apart comes together. What does not fit the last
      -- day stays on it, past the finish, and is said below.
      if array_length(v_day_start, 1) > 1 then
        update public.fixtures f
           set starts_at = v_day_start[x.day] + make_interval(mins => (x.k - v_from[x.day]) * v_grid)
          from (
            select q.id, q.k, (select max(i) from generate_subscripts(v_from, 1) i where v_from[i] <= q.k) as day
              from (
                select y.id, round(extract(epoch from (y.starts_at - v_start)) / 60.0 / v_grid)::integer as k
                  from public.fixtures y where y.competition_id = v_comp
              ) q
          ) x
         where f.id = x.id and x.day > 1;
      end if;

      v_finish := v_day_finish[array_length(v_day_finish, 1)];
      select max(f.starts_at + make_interval(mins => coalesce(f.duration_mins, v_maxmins))) into v_end
        from public.fixtures f where f.competition_id = v_comp;

      v_preview := jsonb_build_object(
        'games', (
          select coalesce(jsonb_agg(jsonb_build_object(
                   'id', f.id, 'division', f.division, 'group', f.group_label, 'round', f.round, 'stage', f.stage,
                   'home_id', f.home_entry_id, 'away_id', f.away_entry_id,
                   'home', h.display_name, 'away', a.display_name,
                   'home_source', f.home_source, 'away_source', f.away_source,
                   'starts_at', f.starts_at, 'mins', f.duration_mins, 'field', f.field_label)
                   order by f.starts_at, f.field_label, f.id), '[]'::jsonb)
            from public.fixtures f
            left join public.competition_entries h on h.id = f.home_entry_id
            left join public.competition_entries a on a.id = f.away_entry_id
           where f.competition_id = v_comp),
        -- The same check the Run tab offers, per division.
        'checks', (
          select coalesce(jsonb_object_agg(cd.division, public.draw_quality(v_comp, cd.division)), '{}'::jsonb)
            from public.competition_divisions cd where cd.competition_id = v_comp),
        'fits', coalesce(v_end <= v_finish, true),
        'ends_at', v_end,
        'finish_at', v_finish,
        'over_mins', greatest(0, ceil(extract(epoch from (v_end - v_finish)) / 60))::integer,
        'fields', to_jsonb(v_fields),
        'venue', v_label,
        'grid_mins', v_grid);

      if p_action = 'preview' then
        -- A preview keeps nothing: the games above are undone here.
        raise exception 'a preview keeps nothing' using errcode = 'SQ313';
      end if;

      update public.competitions
         set wizard_draft = wizard_draft || jsonb_build_object(
               'published_at', now(),
               'venue', jsonb_build_object('id', v_venue_id, 'name', v_label, 'address', v_address)),
             draw_checked_at = now()
       where id = v_comp;
    exception
      when sqlstate 'SQ313' then
        null;
    end;
  end if;

  return jsonb_build_object(
    'competition_id', v_comp,
    'slug', c.public_slug,
    'name', v_name,
    'timezone', v_tz,
    'published', p_action = 'publish',
    'venue_id', case when p_action = 'publish' then v_venue_id else nullif(p_draft#>>'{venue,id}', '')::uuid end,
    'divisions', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'name', cd.division,
               'entries', (
                 select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'name', e.display_name, 'group', e.group_label)
                                           order by coalesce(e.seed, 0), e.display_name), '[]'::jsonb)
                   from public.competition_entries e
                  where e.competition_id = v_comp and e.division = cd.division))
               order by cd.rank), '[]'::jsonb)
        from public.competition_divisions cd where cd.competition_id = v_comp),
    'preview', v_preview);
end;
$fn$;
revoke execute on function public.tournament_wizard(jsonb, text) from public, anon;
grant execute on function public.tournament_wizard(jsonb, text) to authenticated;
