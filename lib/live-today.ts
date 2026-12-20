/**
 * Every game today, by ground (hiro item 2; 0343): what `public_live_today`
 * answers, and how often the page asks again. Kept apart from the screen
 * (app/c/[slug]/live-today.tsx) and free of imports so a suite can read the
 * pace without a browser.
 */
export type LiveState = 'not_started' | 'live' | 'half_time' | 'full_time' | 'called_off' | 'postponed' | 'result_due'
export type LiveGame = {
  id: string
  starts_at: string
  ground: string
  field: string | null
  division: string | null
  round: string | null
  home: string | null
  away: string | null
  state: LiveState
  scores_hidden: boolean
  home_score: number | null
  away_score: number | null
  forfeit: boolean
  half: 1 | 2 | null
  minute: number | null
  reason: string | null
}
export type LiveData = {
  competition: { name: string; organiser: string }
  timezone: string
  today: string
  next_day: string | null
  at: string
  games: LiveGame[]
}

const FAST = 12_000
const SLOW = 60_000
const IDLE = 300_000

/** How long to wait before asking again, from what the last answer held. */
export function pauseFor(data: LiveData | null, now = Date.now()): number {
  const games = data?.games ?? []
  if (games.some((g) => g.state === 'live' || g.state === 'half_time')) return FAST
  // A game inside ten minutes of its kick-off, or past it with nothing in yet.
  if (games.some((g) => g.state === 'not_started' && new Date(g.starts_at).getTime() - now < 600_000)) return FAST
  if (games.some((g) => g.state === 'not_started' || g.state === 'result_due')) return SLOW
  return IDLE
}

/** The scores being kept now, by fixture: what a followed team's header reads so it agrees with this list. */
export function liveScores(data: LiveData | null): Record<string, { home: number; away: number }> {
  const out: Record<string, { home: number; away: number }> = {}
  for (const g of data?.games ?? []) {
    if ((g.state === 'live' || g.state === 'half_time') && g.home_score !== null && g.away_score !== null) {
      out[g.id] = { home: g.home_score, away: g.away_score }
    }
  }
  return out
}

/** How many are on, for the line at the top and the match centre's Today entry. */
export function liveCount(data: LiveData | null) {
  return (data?.games ?? []).filter((g) => g.state === 'live' || g.state === 'half_time').length
}
