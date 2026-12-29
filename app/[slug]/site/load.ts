import { createClient } from '@supabase/supabase-js'
import type { Metadata } from 'next'
import { siteUrl } from '@/lib/site'

/**
 * The club website's reads (hiro item 36; 0486–0487; switch `club_site`).
 *
 * Like `/c/[slug]` and the front door itself: NO COOKIES. The client is made
 * here, so a page is not per-request and can be cached and re-made every
 * minute (ISR) — a club's whole mailing list opens the link at once. Nothing
 * is stored about whoever is reading. Every function is one a stranger may
 * call and answers null unless the club has added its website.
 */
export type SiteTeam = {
  id: string
  name: string
  age_group: string | null
  follow: { slug: string; division: string; entry: string; competition: string } | null
  training: { days: number[]; at: string; ground: string | null }[] | null
}
export type SiteNews = { id: string; title: string; excerpt?: string; body?: string; image_url: string | null; image_width: number | null; image_height: number | null; published_at: string }
export type SiteSponsor = { id: string; name: string; url: string | null; logo_url: string | null; tagline: string | null }
export type ClubSite = {
  club: { name: string; slug: string; primary_colour: string; secondary_colour: string | null; logo_url: string | null; timezone: string }
  tagline: string | null
  about: string | null
  domain: string | null
  register_open: boolean
  programs: number
  teams: SiteTeam[]
  sponsors: SiteSponsor[]
  news: SiteNews[]
  competitions: { slug: string; name: string; season: string | null; organiser: string | null }[]
  /** Public events (people and events): drawn when a `public_club_events` function exists; absent until then. */
  events?: { id: string; name: string; starts_at: string; venue: string | null; url?: string | null }[] | null
}
export type SiteFixture = {
  id: string
  starts_at: string
  competition: string
  competition_slug: string
  division: string | null
  round: string | null
  home: string | null
  away: string | null
  ground: string | null
  field: string | null
  our_team: string | null
  our_side: 'home' | 'away'
  state: 'played' | 'called_off' | 'postponed' | 'to_come'
  scores_hidden: boolean
  home_score: number | null
  away_score: number | null
}
export type SiteFixtures = { timezone: string; upcoming: SiteFixture[]; results: SiteFixture[] }
export type SiteLadder = {
  competition: string
  competition_slug: string
  division: string
  season: string | null
  rows: { pos: number; team: string; ours: boolean; played: number; won: number; drawn: number; lost: number; gf: number; ga: number; gd: number; points: number }[]
}
export type ClubLive = {
  club: string
  timezone: string
  today: string
  at: string
  games: {
    id: string; starts_at: string; ground: string | null; field: string | null; division: string | null; round: string | null
    home: string | null; away: string | null; state: 'not_started' | 'live' | 'half_time' | 'full_time' | 'called_off' | 'postponed' | 'result_due'
    scores_hidden: boolean; home_score: number | null; away_score: number | null; half: 1 | 2 | null; minute: number | null; reason: string | null
    competition: string; competition_slug: string; our_side: 'home' | 'away'; our_team: string | null
  }[]
}

function anon() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } })
}
async function ask<T>(fn: string, args: Record<string, unknown>): Promise<T | null> {
  const { data, error } = await anon().rpc(fn as never, args as never)
  if (error) return null
  return (data as unknown as T) ?? null
}

export const loadSite = (slug: string) => ask<ClubSite>('public_club_site', { p_slug: slug })
export const loadFixtures = (slug: string) => ask<SiteFixtures>('public_club_fixtures', { p_slug: slug })
export const loadLadders = (slug: string) => ask<SiteLadder[]>('public_club_ladders', { p_slug: slug })
export const loadNews = (slug: string) => ask<SiteNews[]>('public_club_news', { p_slug: slug })
export const loadPost = (slug: string, id: string) => (/^[0-9a-f-]{36}$/i.test(id) ? ask<SiteNews>('public_club_news', { p_slug: slug, p_id: id }) : Promise.resolve(null))
export const loadLive = (slug: string) => ask<ClubLive>('public_club_live_today', { p_slug: slug })

/** The one address of a page: the club's own verified domain where it has one, else Squadroom's. */
export function canonical(site: ClubSite, path = ''): string {
  return site.domain ? `https://${site.domain}${path}` : `${siteUrl()}/${site.club.slug}${path}`
}
/** Where a family registers: always on Squadroom's own address, where an account can be made. */
export function registerUrl(site: ClubSite): string {
  return `${siteUrl()}/${site.club.slug}/register`
}

/** Title, description, canonical and Open Graph for a page of a club's site. */
export function siteMeta(site: ClubSite | null, path: string, title: string | null, description: string): Metadata {
  if (!site) return { title: 'Not found', robots: { index: false, follow: false } }
  const full = title ? `${title} · ${site.club.name}` : site.club.name
  const url = canonical(site, path)
  return {
    title: full,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: 'website',
      siteName: site.club.name,
      title: full,
      description,
      url,
      ...(site.club.logo_url ? { images: [{ url: site.club.logo_url, alt: `${site.club.name} crest` }] } : {}),
    },
    twitter: { card: 'summary', title: full, description },
    robots: { index: true, follow: true },
  }
}
