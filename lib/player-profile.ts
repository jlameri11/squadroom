// Hiro item 7 (0358): the words of a player's profile. No imports, so a suite reads them directly.

export type ProfileSeason = {
  season: string | null
  team_id: string | null
  team: string | null
  age_group: string | null
  number: number | null
  games: number
  marked: number
  there: number
  rate: number | null
  current: boolean
}

export type Profile = {
  can_edit: boolean
  number: number | null
  position: string | null
  second_position: string | null
  captaincy: string | null
  /** Present only in a coach's answer: the database leaves the key out for a family. */
  development_status?: string | null
  injured: { since: string | null; note: string | null; back_about: string | null } | null
  attendance: { marked: number; there: number; rate: number | null }
  seasons: ProfileSeason[]
}

export const POSITIONS = [
  { key: 'goalkeeper', label: 'Goalkeeper' },
  { key: 'defender', label: 'Defender' },
  { key: 'midfielder', label: 'Midfielder' },
  { key: 'forward', label: 'Forward' },
] as const

export const CAPTAINCY = [
  { key: 'captain', label: 'Captain' },
  { key: 'vice_captain', label: 'Vice-captain' },
] as const

/** The coach's own word for where a player is. Never shown to a family. */
export const STATUSES = [
  { key: 'starting_out', label: 'Starting out' },
  { key: 'developing', label: 'Developing' },
  { key: 'confident', label: 'Confident' },
  { key: 'leading', label: 'Leading' },
] as const

/** "92% — 11 of 12 sessions", or the honest thing where nobody marked a register. */
export function attendanceWords(a: { marked: number; there: number; rate: number | null }): string {
  if (!a.marked || a.rate == null) return 'No register marked yet'
  return `${a.rate}% — ${a.there} of ${a.marked}`
}
