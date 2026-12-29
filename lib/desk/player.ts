/**
 * THE PLAYER DASHBOARD'S DATA CONTRACT (the look brief, 22 Dec 2026;
 * design/dashboard-player.dc.html; docs/DESIGN.md "The desktop frame").
 *
 * A player's own login (13+, approved by a parent and the club: Agent 5) gets
 * the dark player frame on a screen 1024px and wider. Its Home draws
 * `PlayerDeskData`, and ONLY what is in it: a part that is `null` is not
 * drawn at all — no empty panel, no made-up number, no dead link.
 *
 * Filled since 29 Dec 2026 by `usePlayerDesk` (app/desk/player-desk.tsx)
 * from `player_home` (0571) and `my_highlights` (0580):
 *
 *   next, vote     the next game or session with the answer, an open Player
 *                  of the Match vote
 *   season         the player's own stats (games, goals, assists, minutes,
 *                  PotM); `note` stays null (no leaderboard line is read)
 *   highlights     their clips and the coach's last feedback, when the club
 *                  has Game video on
 *   goals          the development plan's goals (no progress figure is kept)
 *   training       the next session waiting for a 1–10 rating
 *   links          the menu's addresses: Highlights today; My stats,
 *                  Development and Training log have no page of their own
 *                  yet (lib/desk/menu.ts `Waiting`)
 *
 * SAFEGUARDING, part of the contract: nothing here is another person's
 * contact detail, a medical note, a fee or an admin screen; feedback on a
 * highlight is text a parent sees too. The reader must be the player's own
 * login — the database decides that (`player_logins`), never this screen.
 *
 * No imports: a suite can read the sample.
 */
export type PlayerAnswer = 'yes' | 'no' | 'maybe' | null

export type PlayerDeskData = {
  academy_id: string
  timezone: string
  player: {
    id: string
    first_name: string
    full_name: string
    /** The shirt number, when the squad has one for them. */
    number: number | null
    team_name: string | null
    position: string | null
  }
  next: {
    event_id: string
    type: string
    title: string
    starts_at: string
    venue: string | null
    kit: string | null
    arrive_at: string | null
    status: PlayerAnswer
    /** Who answered, when it was not the player ("Dad said"). A parent may always change it. */
    answered_by: string | null
  } | null
  vote: { event_id: string; label: string; href: string } | null
  season: {
    games: number
    goals: number
    assists: number
    /** Null where minutes are not kept (no match board, no Analysis Pro). */
    minutes: number | null
    potm: number
    /** One line under the numbers ("Team golden boot", "2nd · 1 behind"). */
    note: { label: string; value: string } | null
  } | null
  highlights: {
    id: string
    title: string
    /** The coach's feedback, visible to the player AND their parents; null while waiting. */
    feedback: string | null
    coach: string | null
    state: 'sent' | 'reviewed'
    href: string
  }[] | null
  /** Where "+ Make one" goes. */
  make_highlight: string | null
  /** `progress` (0–100) is null where a plan keeps none: the goal is listed without a bar. */
  goals: { id: string; title: string; progress: number | null }[] | null
  goals_agreed: string | null
  training: {
    event_id: string
    /** "Monday" */
    session: string
    /** 1–10, the player's own rating of how hard it was; null until given. */
    rpe: number | null
    /** "Normal", "High": the week's load in a word, when it is worked out. */
    load: string | null
  } | null
  links: Partial<Record<'stats' | 'highlights' | 'development' | 'training_log', string>>
}

/**
 * SAMPLE DATA — the preview route only (/desk/preview/player, the club's
 * staff). Invented people, marked "Sample data" on the screen. Never shown
 * to a real player.
 */
export function playerSample(now = new Date()): PlayerDeskData {
  const sunday = new Date(now.getTime() + ((7 - now.getDay()) % 7 || 7) * 864e5)
  sunday.setHours(10, 0, 0, 0)
  const anchor = '/desk/preview/player'
  return {
    academy_id: 'sample',
    timezone: 'Australia/Sydney',
    player: { id: 'sample', first_name: 'Leo', full_name: 'Leo Whitfield', number: 7, team_name: 'U14 SPL', position: 'Winger' },
    next: { event_id: 'sample', type: 'match', title: 'v St Ives', starts_at: sunday.toISOString(), venue: 'Field 1', kit: 'White', arrive_at: new Date(sunday.getTime() - 30 * 60000).toISOString(), status: 'yes', answered_by: null },
    vote: { event_id: 'sample', label: 'Player of the Match v Ravens', href: `${anchor}#vote` },
    season: { games: 9, goals: 6, assists: 4, minutes: 612, potm: 2, note: { label: 'Team golden boot', value: '2nd · 1 behind' } },
    highlights: [
      { id: 's1', title: 'Goal v Ravens · 23’', feedback: 'Great run behind. Next time look up for the cutback.', coach: 'Coach Marcus', state: 'reviewed', href: `${anchor}#highlights` },
      { id: 's2', title: 'Assist v Hawks · 61’', feedback: null, coach: null, state: 'sent', href: `${anchor}#highlights` },
    ],
    make_highlight: `${anchor}#highlights`,
    goals: [
      { id: 'g1', title: 'Weaker foot crossing', progress: 60 },
      { id: 'g2', title: 'Tracking back after losing it', progress: 40 },
      { id: 'g3', title: 'Beep test level 10', progress: 85 },
    ],
    goals_agreed: 'Agreed with your coach · 3 Dec',
    training: { event_id: 'sample', session: 'Monday', rpe: 7, load: 'Normal' },
    links: { stats: `${anchor}#stats`, highlights: `${anchor}#highlights`, development: `${anchor}#development`, training_log: `${anchor}#training_log` },
  }
}
