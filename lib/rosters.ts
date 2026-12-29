// Hiro item 14 (0379): the club's rosters as one answer, and the rows of the file made from it.
// No imports, so a suite reads it directly; the screen writes the rows out with lib/csv.ts.
type Cell = string | number | null | undefined

export type RosterJob = { id: string; title: string; spots: number; start: string | null; end: string | null; helpers: string[] }
export type RosterDuty = { id: string; title: string; player: string; family: string | null; swap_asked: boolean }
export type RosterEvent = {
  event_id: string
  title: string
  type: string
  ground_day: boolean
  date: string
  starts_at: string
  team_id: string | null
  team: string | null
  opponent: string | null
  venue: string | null
  jobs: RosterJob[]
  duties: RosterDuty[]
}
export type ClubRosters = {
  from: string
  to: string
  today: string
  since: string
  teams: { id: string; name: string }[]
  events: RosterEvent[]
  helpers: { name: string; done: number; coming: number }[]
  duty_families: { player: string; team: string | null; done: number; coming: number }[]
  families_yet_to_help: number
}

/** Places to fill and places filled: a job's spots, and one for each duty (a duty always has its family). */
export function rosterFilled(events: RosterEvent[]): { spots: number; filled: number } {
  let spots = 0
  let filled = 0
  for (const e of events) {
    for (const j of e.jobs) { spots += j.spots; filled += Math.min(j.helpers.length, j.spots) }
    spots += e.duties.length
    filled += e.duties.length
  }
  return { spots, filled }
}

export const ROSTER_COLUMNS = ['Date', 'Squad or ground', 'Game', 'Job or duty', 'Kind', 'Who', 'Open spots', 'Swap asked'] as const

/** One line a person on a job, one a duty, one for a job nobody has taken. Dates day first. */
export function rosterRows(events: RosterEvent[]): Cell[][] {
  const dmy = (ymd: string) => ymd.split('-').reverse().join('/')
  const rows: Cell[][] = [[...ROSTER_COLUMNS]]
  for (const e of events) {
    const where = e.ground_day ? (e.venue ?? e.title) : (e.team ?? '')
    const game = e.ground_day ? 'Ground day' : e.opponent ? `v ${e.opponent}` : e.title
    for (const j of e.jobs) {
      const open = Math.max(0, j.spots - j.helpers.length)
      if (j.helpers.length === 0) rows.push([dmy(e.date), where, game, j.title, 'Job', '', open, ''])
      j.helpers.forEach((h, i) => rows.push([dmy(e.date), where, game, j.title, 'Job', h, i === 0 ? open : 0, '']))
    }
    for (const d of e.duties) rows.push([dmy(e.date), where, game, d.title, 'Duty', d.family ?? `${d.player}'s family`, 0, d.swap_asked ? 'yes' : ''])
  }
  return rows
}
