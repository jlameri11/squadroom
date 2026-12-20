import type { LeagueGame } from '@/lib/hooks/use-league-games'

/** One thing on the week's board (`desk_club`, 0338). The counts are null for someone who may not read the register. */
export type DeskEvent = {
  id: string
  type: 'match' | 'training' | 'social' | 'other' | 'tournament'
  title: string
  starts_at: string
  venue: string | null
  venue_id: string | null
  lat: number | null
  lng: number | null
  team_id: string | null
  team_name: string | null
  called_off: boolean
  league_game: boolean
  expected: number | null
  going: number | null
  answered: number | null
}

/** A card of "Where your teams play": a team in a table, or a gala day. */
export type DeskCompetition = {
  competition_id: string
  competition: string
  type: string
  entry_id: string | null
  division: string | null
  team_name: string | null
  /** Gala days: how many of the club's teams are entered. */
  teams: number | null
  place: number | null
  gap: number | null
  played: number | null
  in_group: number | null
  next_at: string | null
  next_opponent: string | null
  round: string | null
  draw_out: boolean
  followers: number | null
}

export type Approvable = { kind: 'join' | 'signup'; id: string; name: string | null; detail: string | null }

export type DeskClub = {
  academy_id: string
  timezone: string
  /** yyyy-mm-dd in the club's timezone. */
  today: string
  monday: string
  may: { staff: boolean; coach: boolean; money: boolean; registrations: boolean }
  week: DeskEvent[]
  pulse: {
    requires_playfootball: boolean
    playfootball: { registered: number; total: number } | null
    fees: { paid_cents: number; charged_cents: number } | null
    checks: { current: number; total: number } | null
  }
  competitions: DeskCompetition[]
  needs: {
    approvable: Approvable[] | null
    program_waiting: number | null
    owes: { children: number; cents: number; oldest_days: number } | null
    results: { count: number; games: { id: string; title: string; starts_at: string }[] } | null
  }
}

export type DeskLeague = {
  academy_id: string
  timezone: string
  today: string
  results: LeagueGame[]
  entered: { competition_id: string; competition: string; type: string; clubs: number; invited: number; teams: number; divisions: number; followers: number | null }[]
}

export type DeskChannel = {
  channel_id: string
  name: string | null
  type: string
  team_id: string | null
  status: string
  muted: boolean
  unread_count: number
  last_message_at: string | null
  last_message_body: string | null
  last_sender_name: string | null
}
