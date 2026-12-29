import type { LeagueCompetition, LeagueGame } from '@/lib/hooks/use-league-games'

/** What `simple_home` (0310) answers: who is looking, and that person's three blocks. */
export type Waiting = { kind: 'join' | 'program' | 'signup'; id: string; name: string; detail: string | null; href: string }
export type Fixture = { id: string; type: string; title: string; starts_at: string; venue: string | null; team_name: string | null }

export type OwnerData = {
  may_register: boolean
  waiting: { count: number; rows: Waiting[] } | null
  /** A hat that does not decide registrations leads with its own first job. */
  top_job: { id: string; label: string; detail: string | null; href: string; count: number } | null
  /** `my_club_access`, for who may add a team. */
  access: { areas?: string[]; scopes?: { role: string; scope_kind: string; stream_id: string | null; age_group: string | null }[] } | null
  team_count: number
  teams: { id: string; name: string; age_group: string }[]
  fixtures: Fixture[]
}

export type Answer = 'yes' | 'no' | 'maybe' | null
export type Squad = {
  team_id: string
  team_name: string
  /** The squad's chat, when this person is in it. */
  chat: string | null
  event: { id: string; type: string; title: string; starts_at: string; venue: string | null; roster: { name: string; status: Answer }[] } | null
}
export type CoachData = { squads: Squad[] }

export type Kid = { player_id: string; name: string; status: Answer; by_name: string | null }
export type ParentCard = { event: Fixture; kids: Kid[] }
export type Todo = { kind: 'fees' | 'consents'; count: number; detail: string | null; href: string }
export type ParentData = { cards: ParentCard[]; idle: string[]; todo: Todo[] }

export type OrganiserData = {
  runs: boolean
  can_enter?: boolean
  current?: string | null
  competitions?: LeagueCompetition[]
  weekend?: { count: number; games: LeagueGame[] }
  results?: { count: number; games: LeagueGame[] }
  divisions?: { competition_id: string; competition: string; division: string; teams: number }[]
}

export type SimpleHomeData = {
  academy: { id: string; name: string; type: string; logo_url: string | null; timezone: string } | null
  me: { name: string | null } | null
  role: string | null
  persona: string
  hats: string[]
  /** Elsewhere this person belongs; `role` is their own role there (it names the `owner` hat: Owner or Admin). */
  switch: { id: string; name: string; type: string; role?: string | null; persona: string }[]
  kind: 'owner' | 'coach' | 'parent' | 'organiser'
  called_off: { id: string; title: string; starts_at: string } | null
  owner?: OwnerData
  coach?: CoachData
  parent?: ParentData
  organiser?: OrganiserData
}
