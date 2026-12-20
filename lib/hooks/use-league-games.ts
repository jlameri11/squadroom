'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { readScreen, writeScreen } from '@/lib/offline/idb'

/**
 * A league's own games (0298), for the three screens that show them: the
 * Fixtures tab, Home's "Coming up" and the league's Admin.
 *
 * A league has no events of its own — its games are the fixtures of the
 * competitions it organises — so the club lists said "nothing" to an
 * organiser with nine games on. `league_games` answers with every division's
 * games, the competitions and the current one; it answers NULL for anyone
 * who does not run the league.
 *
 * Its own small cache rather than `useScreen`, for one reason: useScreen
 * cannot tell "still loading" from "the database answered null", and here
 * null is an answer — a league's referee or a family in it gets the ordinary
 * screen, at once, not a skeleton that never ends. The rest is the same
 * shape: the last answer paints first, a fresh one replaces it, one request
 * shared by everyone asking, and the last good answer kept on disk for a
 * ground with no signal.
 */
export type LeagueGame = {
  id: string
  competition_id: string
  competition: string
  division: string | null
  round: string | null
  starts_at: string
  status: 'scheduled' | 'in_progress' | 'final' | 'forfeit' | 'bye' | 'postponed' | 'cancelled'
  home: string
  away: string
  home_score: number | null
  away_score: number | null
  disputed: boolean
  venue: string | null
  field: string | null
  has_referee: boolean
}
export type LeagueCompetition = { id: string; name: string; season: string | null; divisions: string[] }
export type LeagueData = {
  academy: { id: string; name: string; type: string; timezone: string }
  /** The competition Home's strip is talking about: most games this weekend, else the newest. */
  current: string | null
  /** 0300: may enter a team into a competition (staff or a competition manager). */
  can_enter?: boolean
  /** 0341: the league added "Clubs and their heads" (`competition_links`). */
  links?: boolean
  weekend: number
  days: number
  competitions: LeagueCompetition[]
  games: LeagueGame[]
}

export const LEAGUE_DAYS = 60

// ---------------------------------------------------------------- org type
// An organisation's type never changes, so it is asked once per phone.
const typeKey = (org: string) => `squadroom.orgtype:${org}`
const types = new Map<string, string>()

export function rememberOrgType(org: string, type: string) {
  types.set(org, type)
  try {
    localStorage.setItem(typeKey(org), type)
  } catch {}
}

function knownOrgType(org: string): string | null {
  const hit = types.get(org)
  if (hit) return hit
  try {
    const stored = localStorage.getItem(typeKey(org))
    if (stored) types.set(org, stored)
    return stored
  } catch {
    return null
  }
}

/** 'league', 'club', 'academy'… — undefined until known, null if it cannot be read. */
export function useOrgType(org: string | null | undefined): string | null | undefined {
  const [type, setType] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    if (!org) return
    let live = true
    const known = knownOrgType(org)
    if (known) {
      queueMicrotask(() => live && setType(known))
      return () => {
        live = false
      }
    }
    ;(async () => {
      const { data } = await createClient().from('academies').select('type').eq('id', org).maybeSingle()
      const t = (data as { type?: string } | null)?.type ?? null
      if (t) rememberOrgType(org, t)
      if (live) setType(t)
    })()
    return () => {
      live = false
    }
  }, [org])
  return org ? type : undefined
}

// ------------------------------------------------------------ league games
const cache = new Map<string, LeagueData | null>()
const pending = new Map<string, Promise<LeagueData | null | undefined>>()
const keyOf = (org: string) => `league_games:${JSON.stringify({ p_academy: org, p_days: LEAGUE_DAYS })}`

/** The answer, null for "not yours", undefined when the request itself failed. */
function fetchLeague(org: string): Promise<LeagueData | null | undefined> {
  const key = keyOf(org)
  const inFlight = pending.get(key)
  if (inFlight) return inFlight
  const p = (async () => {
    const { data, error } = await createClient().rpc('league_games', { p_academy: org, p_days: LEAGUE_DAYS })
    if (error) return undefined
    const answer = (data as unknown as LeagueData | null) ?? null
    cache.set(key, answer)
    if (answer) void writeScreen(key, answer)
    return answer
  })()
    .catch(() => undefined)
    .finally(() => {
      if (pending.get(key) === p) pending.delete(key)
    })
  pending.set(key, p)
  return p
}

export type LeagueState =
  /** Not a league, or not known yet whether it is. */
  | { state: 'off' | 'loading'; data: null; refresh: () => void }
  /** A league, and this person does not run it. */
  | { state: 'none'; data: null; refresh: () => void }
  | { state: 'ready'; data: LeagueData; refresh: () => void }

/**
 * `loading` until it is known whether this organisation is a league AND what
 * the database answered; `off` for a club; `none` for a league this person
 * does not run; `ready` with the games.
 */
export function useLeagueGames(org: string | null | undefined): LeagueState {
  const type = useOrgType(org)
  const isLeague = type === 'league'
  const [answer, setAnswer] = useState<{ org: string; data: LeagueData | null } | null>(null)
  const [tick, setTick] = useState(0)
  const refresh = useCallback(() => setTick((n) => n + 1), [])

  useEffect(() => {
    if (!org || !isLeague) return
    let live = true
    const key = keyOf(org)
    if (cache.has(key)) {
      const hit = cache.get(key) ?? null
      queueMicrotask(() => live && setAnswer({ org, data: hit }))
    } else {
      void readScreen(key).then((hit) => {
        if (live && hit && !cache.has(key)) setAnswer({ org, data: hit.data as LeagueData })
      })
    }
    void fetchLeague(org).then((fresh) => {
      // A request that failed keeps what is on screen; with nothing on
      // screen it reads as "not yours", and the ordinary screen shows.
      if (!live) return
      if (fresh !== undefined) setAnswer({ org, data: fresh })
      else setAnswer((was) => was ?? { org, data: null })
    })
    return () => {
      live = false
    }
  }, [org, isLeague, tick])

  if (!org || type === undefined) return { state: 'loading', data: null, refresh }
  if (!isLeague) return { state: 'off', data: null, refresh }
  if (!answer || answer.org !== org) return { state: 'loading', data: null, refresh }
  if (!answer.data) return { state: 'none', data: null, refresh }
  return { state: 'ready', data: answer.data, refresh }
}

// ------------------------------------------------------------------ helpers
/** A game that has kicked off and has no result yet: the organiser's to chase. */
export function needsResult(g: LeagueGame, now = Date.now()): boolean {
  return (g.status === 'scheduled' || g.status === 'in_progress') && new Date(g.starts_at).getTime() + 90 * 60_000 < now
}

/** Where the organiser manages one game: its match page — the sheets, the score, the ruling. */
export const gameHref = (g: Pick<LeagueGame, 'id' | 'competition_id'>) => `/competitions/${g.competition_id}/match/${g.id}`
