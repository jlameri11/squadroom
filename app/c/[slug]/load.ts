import { createClient } from '@supabase/supabase-js'
import type { Centre, PublicClub } from './match-centre'
import type { PublicSponsor } from './sponsor-strip'
import type { LiveData } from './live-today'

/**
 * The public page's one read, shared by the page and its embed. An anon
 * client built here rather than lib/supabase/server: no cookies, so the
 * response is cacheable and nothing is stored about whoever is reading.
 */
export async function load(slug: string): Promise<Centre | null> {
  const anon = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false } }
  )
  const { data } = await anon.rpc('public_match_centre', { p_slug: slug })
  return (data as unknown as Centre) ?? null
}

/** Who runs this competition, in their colours: public_brand (0209). Null
 *  until that is applied, and the page is then Squadroom's black and white. */
export type Brand = { name: string; primary: string | null; secondary: string | null; logo: string | null }
export async function loadBrand(slug: string): Promise<Brand | null> {
  const anon = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false } }
  )
  const { data, error } = await anon.rpc('public_brand', { p_slug: slug, p_kind: 'competition' })
  if (error || !data) return null
  return data as unknown as Brand
}

/** X-08: the organiser's sponsors for the strip — a name, a logo, a link. */
/** 0260: what the organiser's switches let this page offer (the ladder breakdown). */
export type PublicSwitches = { ladder_breakdown?: boolean; live_today?: boolean }
export async function loadSwitches(slug: string): Promise<PublicSwitches> {
  const anon = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false } }
  )
  const { data } = await anon.rpc('public_switches', { p_slug: slug })
  return (data as unknown as PublicSwitches) ?? {}
}

/** 0266: the clubs in this competition — a name, a crest, the door to each club's page. */
export async function loadClubs(slug: string): Promise<PublicClub[]> {
  const anon = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false } }
  )
  const { data } = await anon.rpc('public_competition_clubs', { p_slug: slug })
  return (data as unknown as PublicClub[]) ?? []
}

export async function loadSponsors(slug: string): Promise<PublicSponsor[]> {
  const anon = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false } }
  )
  const { data } = await anon.rpc('public_sponsors', { p_slug: slug })
  return (data as unknown as PublicSponsor[]) ?? []
}

/** 0279: the league's published seasons, newest first — the season switcher. */
export type PublicSeason = { name: string; season: string | null; slug: string; status: string; starts_on: string | null; current: boolean }
export async function loadSeasons(slug: string): Promise<PublicSeason[]> {
  const anon = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false } }
  )
  const { data } = await anon.rpc('public_competition_seasons', { p_slug: slug })
  return (data as unknown as PublicSeason[]) ?? []
}

/** 0279: one game of a published competition, and its head to head. */
export type PublicGame = {
  id: string; competition: string; season: string | null; organiser: string; division: string; round: string | null; stage: string | null
  starts_at: string | null; venue: string | null; field: string | null; address: string | null; home: string | null; away: string | null
  home_score: number | null; away_score: number | null; pens_home: number | null; pens_away: number | null; scores_hidden: boolean; status: string
}
export async function loadGame(slug: string, fixtureId: string): Promise<{ game: PublicGame | null; headToHead: import('@/components/head-to-head').HeadToHeadData | null }> {
  const anon = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false } }
  )
  const [{ data: game }, { data: h2h }] = await Promise.all([
    anon.rpc('public_fixture', { p_slug: slug, p_fixture: fixtureId }),
    anon.rpc('public_head_to_head', { p_slug: slug, p_fixture: fixtureId }),
  ])
  return { game: (game as unknown as PublicGame | null) ?? null, headToHead: (h2h as unknown as import('@/components/head-to-head').HeadToHeadData | null) ?? null }
}

/**
 * 0317: what a shared tournament link needs beside the draw — the
 * competition's kind, dates and timezone, each team's name, group and whether
 * it is taken, and the scores being kept now. Never a person.
 */
export type TeamLinkEntry = { id: string; name: string; division: string; group: string | null; claimed: boolean }
export type TeamLinkData = {
  type: string
  starts_on: string | null
  ends_on: string | null
  timezone: string
  /** The organiser's switch (the wizard turns it on): offer Follow for every team without the link naming one. */
  team_links: boolean
  entries: TeamLinkEntry[]
  live: Record<string, { home: number; away: number }>
}
export async function loadTeamLink(slug: string): Promise<TeamLinkData | null> {
  const anon = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false } }
  )
  const { data, error } = await anon.rpc('public_team_link', { p_slug: slug })
  if (error || !data) return null
  return data as unknown as TeamLinkData
}

/**
 * 0343: every game today by ground, with a score and a state each — null
 * unless the organiser added "Live scores page" and the competition is
 * published. Teams and scores only; the browser asks again by itself.
 */
export async function loadLive(slug: string): Promise<LiveData | null> {
  const anon = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false } }
  )
  const { data, error } = await anon.rpc('public_live_today', { p_slug: slug })
  if (error || !data) return null
  return data as unknown as LiveData
}
