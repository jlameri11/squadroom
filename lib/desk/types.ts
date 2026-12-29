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

/**
 * `desk_kpis` (0550): the KPI row. Every figure comes with the same figure
 * for the period before; a part the reader may not see is null (a dash), and
 * a trend is drawn only when BOTH periods measured something.
 */
type Pair<T> = { this: T; last: T }
export type DeskKpis =
  | {
      kind: 'club'
      academy_id: string
      players: { now: number; new_30d: number } | null
      answered: Pair<{ answered: number; expected: number }> | null
      fees: { this_cents: number; last_cents: number } | null
      attendance: Pair<{ here: number; marked: number }> | null
    }
  | {
      kind: 'league'
      academy_id: string
      results: Pair<{ in: number; total: number }> | null
      entry_fees: { paid: number; total: number; owed_cents: number } | null
    }

/** `desk_events` (0563): the club's own events this week, and what each is waiting on. Null to anyone who does not run the club. */
export type DeskEvents = {
  week: { id: string; title: string; starts_at: string; venue: string | null; going: number | null; capacity: number | null; href: string }[]
  todo: { kind: 'event_refunds' | 'event_not_answered'; event_id: string; title: string; starts_at: string; count: number; href: string }[]
}

/** One highlight as `app_private.highlight_json` hands it over (0580). Never a contact detail; feedback is seen by the family too. */
export type DeskHighlight = {
  id: string
  player_id: string
  player: string
  team: string | null
  event: { id: string; title: string; starts_at: string } | null
  minute: number | null
  kind: string
  note: string | null
  created_at: string
  reviewed: boolean
  hidden?: boolean
  feedback: { id: string; body: string; at: string; by: string }[]
}

/** `analysis_pro_children` (Agent 3): the reader's children and whether Analysis Pro is on for each. */
export type AnalysisProChildren = {
  on_sale: boolean
  children: { kind: 'player' | 'own'; id: string; name: string; team: string | null; club: string | null; pro: { on: boolean; via: 'team' | 'own' | null; refusal: string | null } }[]
}
