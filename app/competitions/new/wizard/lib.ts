/**
 * The tournament wizard's draft and the small rules around it (the
 * simplicity rebuild, Part 2; Joey, 30 Nov 2026). No React here: the suite
 * and the screens agree on these because they are one file.
 *
 * The draft is what `tournament_wizard` (0313) takes whole. It lives in the
 * browser, keyed by organisation, and is written on every change; nothing
 * reaches the database until step 3 needs the public link.
 */

export type Format = 'groups_finals' | 'round_robin' | 'knockout'

export type DraftDivision = {
  name: string
  /** What was typed or pasted, kept as typed. */
  text: string
  format: Format
  game_mins: number
  /** The teams, split into groups. One group for a round robin or a knockout. */
  groups: string[][]
  /** A team was moved by hand: adding a name no longer re-deals the groups. */
  moved?: boolean
}

export type Draft = {
  competition_id?: string
  organiser_id: string
  name: string
  /** The name was typed over: the date no longer rewrites it. */
  named?: boolean
  /** 'YYYY-MM-DD', sorted. */
  dates: string[]
  start: string
  finish: string
  divisions: DraftDivision[]
  venue: { id?: string; name?: string; address?: string }
  fields: number
  /** Fields were set by hand: picking a saved venue no longer changes them. */
  fieldsSet?: boolean
  /** 0 dates · 1 divisions & teams · 2 share · 3 venue · 4 preview */
  step: number
  /** The public address, once step 3 has made the competition. */
  slug?: string
}

export const STEPS = ['Dates', 'Teams', 'Share', 'Venue', 'Preview'] as const

/** The divisions offered, youngest first — also the order they are drawn in. */
export const DIVISIONS = ['U6', 'U7', 'U8', 'U9', 'U10', 'U11', 'U12', 'U13', 'U14', 'U15', 'U16', 'Girls', 'Open'] as const

export const FORMATS: { value: Format; label: string }[] = [
  { value: 'groups_finals', label: 'Groups then finals' },
  { value: 'round_robin', label: 'Everyone plays everyone' },
  { value: 'knockout', label: 'Knockout' },
]

/**
 * Game length by age, one-way with no half time, as a gala day is played:
 * U6–U7 15 minutes, U8–U9 20, U10–U12 25, U13 and over (and Open) 30,
 * Girls 25. The draw adds a five-minute changeover.
 */
export function defaultGameMins(division: string): number {
  const age = Number(division.match(/^u(\d{1,2})$/i)?.[1])
  if (!age) return /open/i.test(division) ? 30 : 25
  if (age <= 7) return 15
  if (age <= 9) return 20
  if (age <= 12) return 25
  return 30
}

/**
 * How many groups for this many teams: five or fewer play in one group;
 * from six, groups of at most four — 6–8 two groups, 9–12 three, 13–16
 * four, and so on. Every team gets two or three group games and the day
 * still ends with semi-finals and a final.
 */
export function groupCount(teams: number): number {
  return teams <= 5 ? 1 : Math.ceil(teams / 4)
}

/** Dealt like cards, in the order typed, so groups are within one team of each other. */
export function dealGroups(teams: string[], format: Format): string[][] {
  const k = format === 'groups_finals' ? groupCount(teams.length) : 1
  const groups: string[][] = Array.from({ length: k }, () => [])
  teams.forEach((t, i) => groups[i % k].push(t))
  return groups
}

/** One per line; commas, tabs and semicolons split too; "1. " and "- " dropped; no blanks, no repeats. */
export function parseTeams(text: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of text.split(/[\n\r,;\t]+/)) {
    const name = raw.replace(/^\s*(?:\d{1,2}[.)]\s+|[-•*–]\s+)/, '').replace(/\s+/g, ' ').trim().slice(0, 60)
    const key = name.toLowerCase()
    if (!name || seen.has(key)) continue
    seen.add(key)
    out.push(name)
  }
  return out
}

/**
 * The groups after the names changed. Re-dealt, unless a team was moved by
 * hand and the number of groups is the same: then everyone stays where they
 * were put, a removed name goes, and a new one joins the smallest group.
 */
export function regroup(d: DraftDivision, teams: string[]): string[][] {
  const k = d.format === 'groups_finals' ? groupCount(teams.length) : 1
  if (!d.moved || d.groups.length !== k) return dealGroups(teams, d.format)
  const keep = new Set(teams)
  const groups = d.groups.map((g) => g.filter((t) => keep.has(t)))
  const placed = new Set(groups.flat())
  for (const t of teams) {
    if (placed.has(t)) continue
    const smallest = groups.reduce((best, g) => (g.length < best.length ? g : best), groups[0])
    smallest.push(t)
  }
  return groups
}

export const teamCount = (d: DraftDivision) => d.groups.reduce((n, g) => n + g.length, 0)

/** A calendar date as its own string — never through toISOString, which moves a Sydney day to the one before. */
export function ymd(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

const utc = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
const say = (date: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-AU', { ...o, timeZone: 'UTC' }).format(utc(date))

/** "14 Dec"; "14–15 Dec"; "30 Dec – 2 Jan". */
export function datesLabel(dates: string[]): string {
  if (dates.length === 0) return ''
  const first = dates[0]
  const last = dates[dates.length - 1]
  if (first === last) return say(first, { day: 'numeric', month: 'short' })
  if (first.slice(0, 7) === last.slice(0, 7)) return `${say(first, { day: 'numeric' })}–${say(last, { day: 'numeric', month: 'short' })}`
  return `${say(first, { day: 'numeric', month: 'short' })} – ${say(last, { day: 'numeric', month: 'short' })}`
}

/** "Sat 14 Dec" */
export const dayLabel = (date: string) => say(date, { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')

/** "NRIFA Football Academy" → "NRIFA Gala Day, 14 Dec": an acronym stands for the club; otherwise its whole name. */
export function suggestName(org: string, dates: string[]): string {
  const first = org.trim().split(/\s+/)[0] ?? ''
  const club = /^[A-Z0-9]{2,8}$/.test(first) ? first : org.trim()
  const when = datesLabel(dates)
  return `${club} Gala Day${when ? `, ${when}` : ''}`.slice(0, 80)
}

/** The tournament as the text says it: a name that already ends with the date does not say it twice. */
export function tournamentWords(name: string, when: string): string {
  const tail = `, ${when}`
  return when && name.toLowerCase().endsWith(tail.toLowerCase()) ? name.slice(0, -tail.length) : name
}

/** "9:00 am" from "09:00". */
export function clock(time: string): string {
  const [h, m] = time.split(':').map(Number)
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`
}

export function addMinutes(time: string, mins: number): string {
  const [h, m] = time.split(':').map(Number)
  const t = Math.max(0, Math.min(23 * 60 + 30, h * 60 + m + mins))
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}

export function emptyDraft(organiserId: string): Draft {
  return { organiser_id: organiserId, name: '', dates: [], start: '09:00', finish: '15:00', divisions: [], venue: {}, fields: 2, step: 0 }
}

/** Has anything been put in it? An untouched draft is not worth offering to carry on. */
export const draftStarted = (d: Draft) => d.dates.length > 0 || d.divisions.length > 0 || Boolean(d.competition_id)

/** The draft as tournament_wizard (0313) reads it. */
export function toPayload(d: Draft) {
  return {
    competition_id: d.competition_id,
    organiser_id: d.organiser_id,
    name: d.name.trim(),
    days: d.dates.map((date) => ({ date, start: d.start, finish: d.finish })),
    divisions: sortDivisions(d.divisions).map((x) => ({
      name: x.name,
      format: x.format,
      game_mins: x.game_mins,
      groups: x.format === 'groups_finals' ? x.groups.filter((g) => g.length > 0) : [x.groups.flat()],
    })),
    venue: d.venue,
    fields: d.fields,
  }
}

/** Youngest first, whatever order they were tapped in. */
export function sortDivisions<T extends { name: string }>(list: T[]): T[] {
  const at = (n: string) => {
    const i = (DIVISIONS as readonly string[]).indexOf(n)
    return i < 0 ? DIVISIONS.length : i
  }
  return [...list].sort((a, b) => at(a.name) - at(b.name))
}

const KEY = 'squadroom.tournament-draft.'

export function loadDraft(organiserId: string): Draft | null {
  try {
    const raw = localStorage.getItem(KEY + organiserId)
    if (!raw) return null
    const d = JSON.parse(raw) as Draft
    return d && d.organiser_id === organiserId && Array.isArray(d.dates) && Array.isArray(d.divisions) ? d : null
  } catch {
    return null
  }
}

export function saveDraft(d: Draft) {
  try {
    localStorage.setItem(KEY + d.organiser_id, JSON.stringify(d))
  } catch {}
}

export function clearDraft(organiserId: string) {
  try {
    localStorage.removeItem(KEY + organiserId)
  } catch {}
}

// ------------------------------------------------------- what comes back

export type SavedEntry = { id: string; name: string; group: string | null }
export type SavedDivision = { name: string; entries: SavedEntry[] }

export type PreviewGame = {
  id: string
  division: string
  group: string | null
  round: string | null
  stage: 'group' | 'final'
  home_id: string | null
  away_id: string | null
  home: string | null
  away: string | null
  home_source: string | null
  away_source: string | null
  starts_at: string
  mins: number
  field: string
}

/** draw_quality (0276), the parts the preview says aloud. */
export type DrawCheck = {
  games: number
  pairs: { min: number; max: number; uneven: { a: string; b: string; games: number }[] }
  teams: { entry_id: string; name: string; games: number }[]
  staff_clashes: { person: string; at: string; games: string[] }[]
  family_clashes: { family: string; at: string; games: string[] }[]
  empty_slots: { at: string; field: string }[]
}

export type Preview = {
  games: PreviewGame[]
  checks: Record<string, DrawCheck | null>
  fits: boolean
  ends_at: string | null
  finish_at: string
  over_mins: number
  fields: string[]
  venue: string
  grid_mins: number
}

export type WizardResult = {
  competition_id: string
  slug: string
  name: string
  timezone: string
  published: boolean
  venue_id: string | null
  divisions: SavedDivision[]
  preview: Preview | null
}

/** Who plays in a game whose teams are not known yet: "Group winner", "Runner-up", "2nd", "Winner SF1". */
export function sideLabel(name: string | null, source: string | null, games: PreviewGame[], groups: number): string {
  if (name) return name
  if (!source) return 'To be decided'
  const [kind, a, b] = source.split(':')
  if (kind === 'W' || kind === 'L') {
    const from = games.find((g) => g.id === a)
    const round = (from?.round ?? 'earlier game').replace(/^Semi-final /, 'SF').replace(/^Quarter-final /, 'QF')
    return `${kind === 'W' ? 'Winner' : 'Loser'} ${round}`
  }
  // P:<position>:<rank among the teams at that position across the groups>. Short on purpose:
  // which winner meets which runner-up is settled by the results, and the row has one line.
  const position = Number(a)
  const rank = Number(b)
  const nth = ['1st', '2nd', '3rd', '4th'][position - 1] ?? `${position}th`
  if (groups <= 1) return nth
  if (groups === 2) return position === 1 ? 'Group winner' : 'Runner-up'
  return position === 1 ? `Group winner ${rank}` : 'Best runner-up'
}
