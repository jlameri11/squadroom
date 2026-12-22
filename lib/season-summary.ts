/**
 * Season analysis in words (hiro item 16; 0385; switch `season_analysis`).
 *
 * `season_analysis` returns numbers; this file says them in plain English
 * BY RULE — no model, no key, always available — and says the finals outlook
 * exactly as the arithmetic has it, never as a chance. The optional "Rewrite
 * with AI" starts from this text and these same numbers. No imports, so a
 * suite checks the wording directly. No person is ever named: the database's
 * answer holds squads and numbers only.
 */
export type Outlook = {
  competition_id: string
  competition: string
  kind: string
  division: string
  entry_id: string
  state?: 'made' | 'in_place' | 'can' | 'cannot' | 'missed'
  places?: number
  places_from?: 'draw' | 'assumed'
  position?: number
  teams?: number
  points?: number
  played?: number
  games_left?: number
  points_for_a_win?: number
  best_possible?: number
  last_place_points?: number | null
  needs_wins?: number | null
  every_team_through?: boolean
  season_over?: boolean
}
export type SeasonTeam = {
  id: string
  name: string
  age_group: string | null
  season: string | null
  roster: number
  matches: number
  trainings: number
  attendance: { marked: number; there: number; rate: number | null }
  scores_shown: boolean
  results: { played: number; won: number; drawn: number; lost: number; gf: number; ga: number } | null
  competitions: Outlook[]
}
export type SeasonAnalysis = { club: string; places_assumed: number; teams: SeasonTeam[] }

const n = (k: number, one: string, many?: string) => `${k} ${k === 1 ? one : (many ?? `${one}s`)}`
const ordinal = (k: number) => {
  const v = k % 100
  const s = v >= 11 && v <= 13 ? 'th' : k % 10 === 1 ? 'st' : k % 10 === 2 ? 'nd' : k % 10 === 3 ? 'rd' : 'th'
  return `${k}${s}`
}
const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)

export const OUTLOOK_SHORT: Record<NonNullable<Outlook['state']>, string> = {
  made: 'In the finals',
  in_place: 'In a finals place',
  can: 'Can still make it',
  cannot: 'Cannot make it',
  missed: 'Missed the finals',
}

/** The finals outlook for one entry, as a sentence that shows its working. */
export function outlookWords(o: Outlook): string {
  if (!o.state || o.position == null || o.teams == null || o.places == null) return 'No table is kept for this division.'
  const left = o.games_left ?? 0
  const where = `${ordinal(o.position)} of ${o.teams} on ${n(o.points ?? 0, 'point')}`
  const assumed = o.places_from === 'assumed' ? ` No finals are drawn for this division yet, so this is worked out as if the top ${o.places} go through.` : ''
  if (o.every_team_through) return `${where}. Every team in this division goes through to the finals.${assumed}`
  switch (o.state) {
    case 'made':
      return o.season_over
        ? `Finished ${where}: in the finals (top ${o.places}).${assumed}`
        : `${where} with ${n(left, 'game')} left. In the finals: fewer than ${o.places} other teams can still reach ${n(o.points ?? 0, 'point')}.${assumed}`
    case 'missed':
      return `Finished ${where}: outside the top ${o.places}.${assumed}`
    case 'in_place':
      return `${where} with ${n(left, 'game')} left: inside the top ${o.places} now, but not safe yet — enough teams below can still reach ${n(o.points ?? 0, 'point')}.${assumed}`
    case 'cannot':
      return `${where} with ${n(left, 'game')} left. Cannot make the finals: its best possible total is ${n(o.best_possible ?? 0, 'point')}, and ${n(o.places, 'team')} already ${o.places === 1 ? 'has' : 'have'} more.${assumed}`
    case 'can': {
      const need = o.needs_wins ?? 0
      const gap = (o.last_place_points ?? 0) - (o.points ?? 0)
      const how =
        need === 0
          ? `it is level on points with ${ordinal(o.places)} place`
          : `it needs at least ${n(need, 'win')} from its ${n(left, 'game')} to reach the ${n(o.last_place_points ?? 0, 'point')} that ${ordinal(o.places)} place has now (${n(gap, 'point')} away), and for the teams above to drop points`
      return `${where} with ${n(left, 'game')} left. Can still make the finals: ${how}.${assumed}`
    }
  }
}

/** The club's season in a few plain paragraphs, made from the numbers by rule. */
export function seasonSummary(a: SeasonAnalysis): string[] {
  const teams = a.teams
  if (teams.length === 0) return [`${a.club} has no active squads this season, so there is nothing to sum up yet.`]
  const out: string[] = []
  const players = teams.reduce((k, t) => k + t.roster, 0)
  const games = teams.reduce((k, t) => k + t.matches, 0)
  const sessions = teams.reduce((k, t) => k + t.trainings, 0)
  out.push(`${a.club} has ${n(teams.length, 'squad')} and ${n(players, 'player')} on their rosters. So far they have played ${n(games, 'game')} and held ${n(sessions, 'training session')}.`)

  // Attendance: only from registers somebody marked.
  const marked = teams.filter((t) => t.attendance.marked > 0)
  if (marked.length === 0) {
    out.push('No register has been marked this season, so there is no attendance figure. Marking the register at training is what fills this in.')
  } else {
    const there = marked.reduce((k, t) => k + t.attendance.there, 0)
    const all = marked.reduce((k, t) => k + t.attendance.marked, 0)
    const solid = marked.filter((t) => t.attendance.marked >= 10 && t.attendance.rate != null).sort((x, y) => (y.attendance.rate ?? 0) - (x.attendance.rate ?? 0))
    let line = `Attendance is ${Math.round((100 * there) / all)}% across the club: ${there} of ${all} register marks were present or late.`
    if (solid.length >= 2 && solid[0].attendance.rate !== solid[solid.length - 1].attendance.rate) {
      line += ` ${solid[0].name} is the best attended at ${solid[0].attendance.rate}%; ${solid[solid.length - 1].name} is the lowest at ${solid[solid.length - 1].attendance.rate}%.`
    }
    const none = teams.filter((t) => t.attendance.marked === 0)
    if (none.length > 0) line += ` ${list(none.map((t) => t.name))} ${none.length === 1 ? 'has' : 'have'} no register marked, so ${none.length === 1 ? 'it is' : 'they are'} not in that figure.`
    out.push(line)
  }

  // Results: only where scores are kept.
  const scored = teams.filter((t) => t.scores_shown && t.results && t.results.played > 0)
  const hidden = teams.filter((t) => !t.scores_shown)
  if (scored.length > 0) {
    const w = scored.reduce((k, t) => k + t.results!.won, 0)
    const d = scored.reduce((k, t) => k + t.results!.drawn, 0)
    const l = scored.reduce((k, t) => k + t.results!.lost, 0)
    const gf = scored.reduce((k, t) => k + t.results!.gf, 0)
    const ga = scored.reduce((k, t) => k + t.results!.ga, 0)
    let line = `In games with a score recorded the club has won ${w}, drawn ${d} and lost ${l}, scoring ${gf} and conceding ${ga}.`
    const ranked = scored.filter((t) => t.results!.played >= 3).sort((x, y) => y.results!.won / y.results!.played - x.results!.won / x.results!.played)
    if (ranked.length >= 2) line += ` ${ranked[0].name} has the best record (${ranked[0].results!.won} wins from ${ranked[0].results!.played}).`
    out.push(line)
  } else if (hidden.length < teams.length) {
    out.push('No result has been recorded yet this season.')
  }
  if (hidden.length > 0) out.push(`Scores are not kept for ${list(hidden.map((t) => t.name))}, so ${hidden.length === 1 ? 'it has' : 'they have'} no results, ladder or finals here — that is the rule for the youngest age groups, not a gap.`)

  // The ladder and the finals: arithmetic, said as such.
  const entries = teams.flatMap((t) => t.competitions.filter((c) => c.state).map((c) => ({ t, c })))
  if (entries.length > 0) {
    const by = (s: Outlook['state']) => entries.filter((e) => e.c.state === s)
    const say = (es: typeof entries) => list(es.map((e) => `${e.t.name} (${ordinal(e.c.position ?? 0)} in ${e.c.competition})`))
    const bits: string[] = []
    if (by('made').length) bits.push(`${say(by('made'))} ${by('made').length === 1 ? 'is' : 'are'} in the finals`)
    if (by('in_place').length) bits.push(`${say(by('in_place'))} ${by('in_place').length === 1 ? 'sits' : 'sit'} in a finals place but ${by('in_place').length === 1 ? 'is' : 'are'} not safe yet`)
    const can = by('can')
    if (can.length) bits.push(`${list(can.map((e) => `${e.t.name} (${ordinal(e.c.position ?? 0)} in ${e.c.competition}, ${e.c.needs_wins ? `needs at least ${n(e.c.needs_wins, 'win')} from ${n(e.c.games_left ?? 0, 'game')}` : 'level on points with the last place'})`))} can still make it`)
    if (by('cannot').length) bits.push(`${say(by('cannot'))} cannot make the finals from here`)
    if (by('missed').length) bits.push(`${say(by('missed'))} finished outside them`)
    let line = `On the ladders: ${bits.join('; ')}.`
    if (entries.some((e) => e.c.places_from === 'assumed')) line += ` Where no finals have been drawn yet this assumes the top ${a.places_assumed} go through.`
    line += ' This is arithmetic from points and games left, not a prediction.'
    out.push(line)
  } else if (scored.length > 0) {
    out.push('None of the squads is in a competition that keeps a table here, so there is no ladder or finals outlook.')
  }
  return out
}

/** What may be sent for an AI rewrite: squads and numbers only. The database's answer already holds no person. */
export function rewriteFacts(a: SeasonAnalysis): string {
  return JSON.stringify({
    club: a.club,
    finals_places_assumed_where_not_drawn: a.places_assumed,
    squads: a.teams.map((t) => ({
      squad: t.name, age_group: t.age_group, players: t.roster, games_played: t.matches, training_sessions: t.trainings,
      attendance_percent: t.attendance.rate, register_marks: t.attendance.marked,
      results: t.results, scores_kept: t.scores_shown,
      ladders: t.competitions.filter((c) => c.state).map((c) => ({ competition: c.competition, division: c.division, outlook: outlookWords(c) })),
    })),
  })
}
