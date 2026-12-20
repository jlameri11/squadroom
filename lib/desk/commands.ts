/**
 * The "Do anything" bar's matcher (the Club desk, Joey 20 Dec 2026).
 *
 * Plain words in, the right screen out: "message U12 parents", "add a team",
 * "who owes?". It is a list of intents with their everyday synonyms and the
 * club's own team and ground names — NOT a model. Nothing typed here leaves
 * the browser, no key is needed and nothing is paid for (Joey's rule: spend
 * no money on API keys). What it cannot place it does not guess at: the bar
 * shows the nearest screens, or nothing.
 *
 * An action either opens a screen (`href`, pre-filled through the query the
 * screen already reads) or runs something (`run`). Anything that changes
 * data or sends a message carries `confirm` — the sentence the bar asks once
 * before it does it. This file decides nothing about who may do what: the
 * screens and the database do, as they always have.
 *
 * Import-free on purpose, so scripts/test-desk-commands.mjs can load it as it
 * is (Node strips the types).
 */

export type DeskTeam = { id: string; name: string; age_group?: string | null; chat?: string | null }
export type DeskGround = { id: string; name: string }
export type DeskResult = { id: string; title: string }
export type DeskNudge = { event_id: string; team_id: string | null; title: string; missing: number }

export type DeskContext = {
  kind: 'club' | 'league'
  teams: DeskTeam[]
  grounds: DeskGround[]
  /** The feature switches that are on (lib/features.ts keys). */
  features: string[]
  /** A league's current competition. */
  competition?: string | null
  /** Today in the club's timezone, yyyy-mm-dd: "close the ground on Saturday" needs a date. */
  today?: string
  /** Games played with no score in. */
  results?: DeskResult[]
  /** Coming events with families still to answer. */
  nudges?: DeskNudge[]
  /** How many families one confirm would approve (0: the action is not offered). */
  approvable?: number
  /** Whether anybody owes (false: "send a reminder" is not offered). */
  owing?: boolean
}

export type DeskRun =
  | { kind: 'approve_all' }
  | { kind: 'remind_owing' }
  | { kind: 'close_ground'; venue: string; ground: string; date: string }
  | { kind: 'nudge'; event: string }
  | { kind: 'enter_result'; id: string }
  | { kind: 'new_game'; team?: string }
  | { kind: 'enter_team' }

export type DeskAction = {
  /** Stable across keystrokes: the intent and what it is about. */
  id: string
  intent: string
  label: string
  /** A few quiet words beside the label: where it goes. */
  hint?: string
  href?: string
  run?: DeskRun
  /** Asked once before a `run` that changes data or sends something. */
  confirm?: string
  score: number
}

// ------------------------------------------------------------------ reading
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9+]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')

type Read = { text: string; words: string[]; last: string }
function read(input: string): Read {
  const text = norm(input)
  const words = text ? text.split(' ') : []
  return { text, words, last: words[words.length - 1] ?? '' }
}

/** How well one word or phrase is in what was typed: 2 whole, 1 as the start of the last word being typed, 0 not at all. */
function hit(r: Read, phrase: string): number {
  const p = norm(phrase)
  if (!p) return 0
  if (p.includes(' ')) {
    if ((' ' + r.text + ' ').includes(' ' + p + ' ')) return 2
    // The phrase still being typed: "who ow" is on its way to "who owes".
    const parts = p.split(' ').length
    for (let n = Math.min(parts, r.words.length); n >= 1; n--) {
      const tail = r.words.slice(-n).join(' ')
      if (tail.length >= 3 && tail !== p && p.startsWith(tail)) return 1
    }
    return 0
  }
  for (const w of r.words) if (w === p || w === p + 's') return 2
  if (r.last.length >= 2 && p.startsWith(r.last) && p !== r.last) return 1
  return 0
}
const best = (r: Read, phrases: string[]) => phrases.reduce((n, p) => Math.max(n, hit(r, p)), 0)

/** "u12", "u12s", "under 12", "under-12s", "12s" → "U12". */
function ageGroupIn(r: Read): string | null {
  const m = (' ' + r.text + ' ').match(/ (?:u|under |unders )(\d{1,2})s? /) ?? (' ' + r.text + ' ').match(/ (\d{1,2})s /)
  if (m) return 'U' + Number(m[1])
  const over = (' ' + r.text + ' ').match(/ (?:over |o)(35|45|55)s? /)
  if (over) return 'Over-' + over[1]
  return null
}

const SMALL = new Set(['the', 'team', 'teams', 'squad', 'fc', 'club', 'and', 'for', 'our', 'all'])

/** The club's own teams named in what was typed: by age group ("U12s"), or by a word of the team's name. */
export function teamsIn(input: string, teams: DeskTeam[]): DeskTeam[] {
  const r = read(input)
  const age = ageGroupIn(r)
  const byAge = age ? teams.filter((t) => norm(t.age_group ?? '') === norm(age) || norm(t.name).split(' ').includes(norm(age)) || norm(t.name).split(' ').includes(norm(age) + 's')) : []
  if (byAge.length > 0) {
    // Two teams in the age group: a telling word of one's name ("girls") picks it.
    const told = byAge.filter((t) => norm(t.name).split(' ').some((w) => w.length >= 3 && !SMALL.has(w) && !/^u\d+s?$/.test(w) && r.words.includes(w)))
    return told.length > 0 ? told : byAge
  }
  const whole = teams.filter((t) => (' ' + r.text + ' ').includes(' ' + norm(t.name) + ' '))
  if (whole.length > 0) return whole
  return teams.filter((t) =>
    norm(t.name)
      .split(' ')
      .some((w) => w.length >= 3 && !SMALL.has(w) && !/^u\d+s?$/.test(w) && r.words.includes(w))
  )
}

/** A ground named in what was typed: its whole name, or a telling word of it ("cintra" for "Cintra Park"). */
export function groundsIn(input: string, grounds: DeskGround[]): DeskGround[] {
  const r = read(input)
  const generic = new Set(['park', 'oval', 'field', 'fields', 'reserve', 'ground', 'grounds', 'the', 'hall', 'sports', 'centre', 'center', 'pitch', 'stadium'])
  const whole = grounds.filter((g) => (' ' + r.text + ' ').includes(' ' + norm(g.name) + ' '))
  if (whole.length > 0) return whole
  return grounds.filter((g) =>
    norm(g.name)
      .split(' ')
      .some((w) => w.length >= 3 && !generic.has(w) && r.words.includes(w))
  )
}

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const DAY_SHORT = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

/** The day meant — "today" unless a day is named — as yyyy-mm-dd, from the club's own today. Never a day gone. */
export function dayIn(input: string, today: string): { date: string; word: string } {
  const r = read(input)
  const [y, m, d] = today.split('-').map(Number)
  const base = new Date(Date.UTC(y, m - 1, d))
  const at = (plus: number) => new Date(base.getTime() + plus * 864e5).toISOString().slice(0, 10)
  if (r.words.includes('tomorrow')) return { date: at(1), word: 'tomorrow' }
  for (let i = 0; i < 7; i++) {
    if (r.words.includes(DAYS[i]) || r.words.includes(DAY_SHORT[i])) {
      const ahead = (i - base.getUTCDay() + 7) % 7
      return { date: at(ahead), word: ahead === 0 ? 'today' : 'on ' + DAYS[i][0].toUpperCase() + DAYS[i].slice(1) }
    }
  }
  return { date: today, word: 'today' }
}

/** What is left of a "find …" once the asking words are gone: the name. */
export function personIn(input: string): string {
  return input
    .replace(/[?!.]+$/g, '')
    .replace(/^\s*(please\s+)?(find|search( for)?|look ?up|show me|who is|whos|who's|where is|wheres|where's|call|ring|phone( number)?( for| of)?|number( for| of)?|contact( details)?( for| of)?|details( for| of)?)\s+/i, '')
    .replace(/^(the|a|an)\s+/i, '')
    .replace(/\s+(s|'s|’s)?\s*(phone|number|mobile|details|contact)s?$/i, '')
    .replace(/['’]s$/i, '')
    .trim()
}

// ------------------------------------------------------------------ intents
const VERB_NEW = ['add', 'new', 'create', 'make', 'start', 'set up', 'setup', 'schedule', 'book', 'plus', '+']
const VERB_MESSAGE = ['message', 'msg', 'text', 'tell', 'write', 'email', 'post', 'send', 'say', 'let', 'ping', 'announce']
const VERB_FIND = ['find', 'search', 'look up', 'lookup', 'who is', 'whos', 'where is', 'wheres', 'call', 'ring', 'phone', 'number', 'contact']

type Hit = { score: number }
type Intent = {
  id: string
  for?: 'club' | 'league'
  feature?: string
  /** Every group must be in what was typed; a group is its alternatives. */
  all: string[][]
  /** Words that must not be there (they belong to a nearer intent). */
  not?: string[]
  /** Extra weight: this intent over a looser one that also matched. */
  weight?: number
  build: (ctx: DeskContext, input: string, h: Hit) => Omit<DeskAction, 'score' | 'intent'>[]
}

const open = (id: string, label: string, href: string, hint?: string) => [{ id, label, href, hint }]
const comp = (ctx: DeskContext, tab?: string) => (ctx.competition ? `/competitions/${ctx.competition}${tab ? `?tab=${tab}` : ''}` : '/competitions')

const INTENTS: Intent[] = [
  // ---------------------------------------------------------------- messages
  {
    id: 'message_team',
    for: 'club',
    all: [VERB_MESSAGE],
    weight: 6,
    build: (ctx, input) =>
      teamsIn(input, ctx.teams).map((t) => ({
        id: `message_team:${t.id}`,
        label: `Message ${t.name}`,
        hint: t.chat ? 'Team chat' : 'Team page',
        href: t.chat ? `/chat/${t.chat}?do=write` : `/admin/teams/${t.id}`,
      })),
  },
  {
    id: 'message_club',
    for: 'club',
    all: [[...VERB_MESSAGE, 'notice', 'announcement', 'newsletter', 'broadcast']],
    build: (ctx, input) => {
      const r = read(input)
      const wide = best(r, ['notice', 'announcement', 'everyone', 'everybody', 'club', 'all', 'families', 'parents', 'coaches', 'members', 'newsletter', 'broadcast', 'announce']) > 0
      const none = teamsIn(input, ctx.teams).length === 0
      return wide || none ? open('message_club', 'Message the club', '/admin/message', 'Everyone, a team or an age group') : []
    },
  },
  {
    id: 'league_notice',
    for: 'league',
    all: [[...VERB_MESSAGE, 'notice', 'announcement', 'broadcast']],
    weight: 4,
    build: (ctx) => open('league_notice', 'Send a notice', comp(ctx, 'send'), 'To every club in the competition'),
  },
  { id: 'chat', all: [['chat', 'chats', 'messages', 'inbox', 'unread', 'conversations']], build: () => open('chat', 'Open Chat', '/chat') },

  // ------------------------------------------------------------------- teams
  {
    id: 'add_team',
    for: 'club',
    all: [VERB_NEW, ['team', 'squad', 'side']],
    weight: 4,
    build: () => open('add_team', 'Add a team', '/teams?do=team', 'Opens the new team form'),
  },
  {
    id: 'enter_team',
    for: 'league',
    all: [[...VERB_NEW, 'enter'], ['team', 'squad', 'side', 'entry']],
    weight: 4,
    build: () => [{ id: 'enter_team', label: 'Enter a team', hint: 'Into one of your competitions', run: { kind: 'enter_team' } }],
  },
  {
    id: 'add_players',
    for: 'club',
    all: [VERB_NEW, ['player', 'players', 'kid', 'kids', 'child', 'children']],
    weight: 3,
    build: (ctx, input) => {
      const teams = teamsIn(input, ctx.teams)
      return teams.length > 0
        ? teams.map((t) => ({ id: `add_players:${t.id}`, label: `Add players to ${t.name}`, href: `/admin/teams/${t.id}?do=players` }))
        : open('add_players', 'Add players', '/teams', 'Pick the team first')
    },
  },
  {
    id: 'invite_families',
    for: 'club',
    all: [['invite', 'add', 'bring'], ['parent', 'parents', 'family', 'families', 'mums', 'dads', 'guardians']],
    weight: 3,
    build: (ctx, input) => {
      const teams = teamsIn(input, ctx.teams)
      return teams.length > 0
        ? teams.map((t) => ({ id: `invite_families:${t.id}`, label: `Invite families to ${t.name}`, href: `/admin/teams/${t.id}?do=invite` }))
        : open('invite_families', 'Invite families', '/teams', 'Pick the team first')
    },
  },
  {
    id: 'invite_coach',
    for: 'club',
    all: [['invite', 'add', 'new', 'make', 'appoint', 'give'], ['coach', 'coaches', 'manager', 'managers', 'volunteer', 'staff', 'admin', 'treasurer', 'registrar', 'secretary', 'president', 'committee', 'coordinator']],
    weight: 3,
    build: (ctx, input) => {
      const r = read(input)
      const committee = best(r, ['treasurer', 'registrar', 'secretary', 'president', 'committee', 'coordinator', 'admin']) > 0
      if (committee) return open('roles', 'Give someone a club role', '/admin/roles', 'Roles')
      const teams = teamsIn(input, ctx.teams)
      return teams.length > 0
        ? teams.map((t) => ({ id: `invite_coach:${t.id}`, label: `Invite a coach to ${t.name}`, hint: 'The team’s link and code', href: `/admin/teams/${t.id}` }))
        : open('invite_coach', 'Invite a coach', '/teams', 'Pick the team: its link and code bring a coach in')
    },
  },
  { id: 'teams', for: 'club', all: [['teams', 'squads', 'team', 'squad']], not: ['sheet'], build: () => open('teams', 'Teams', '/teams') },
  { id: 'league_teams', for: 'league', all: [['teams', 'squads', 'entered', 'entries', 'divisions']], build: () => open('league_teams', 'Teams entered', '/teams') },

  // ---------------------------------------------------------------- fixtures
  {
    id: 'new_training',
    for: 'club',
    all: [VERB_NEW, ['training', 'trainings', 'session', 'sessions', 'practice', 'practices']],
    weight: 4,
    build: () => open('new_training', 'Add weekly training', '/calendar?do=training', 'Opens the training form'),
  },
  {
    id: 'new_game',
    for: 'club',
    all: [VERB_NEW, ['game', 'games', 'fixture', 'fixtures', 'match', 'matches', 'friendly', 'friendlies']],
    weight: 4,
    build: (ctx, input) => {
      const t = teamsIn(input, ctx.teams)[0]
      return [{ id: 'new_game', label: t ? `Add a game for ${t.name}` : 'Add a game', hint: 'Opens the new game form', run: { kind: 'new_game', team: t?.id } }]
    },
  },
  {
    id: 'close_ground',
    for: 'club',
    all: [['close', 'shut', 'closed', 'call off', 'calloff', 'cancel', 'washout', 'washed out', 'rained out', 'wet']],
    weight: 5,
    build: (ctx, input) => {
      const day = dayIn(input, ctx.today ?? new Date().toISOString().slice(0, 10))
      return groundsIn(input, ctx.grounds).map((g) => ({
        id: `close_ground:${g.id}:${day.date}`,
        label: `Close ${g.name} ${day.word}`,
        hint: 'Every family, coach and league is told',
        run: { kind: 'close_ground' as const, venue: g.id, ground: g.name, date: day.date },
        confirm: `Close ${g.name} ${day.word}? Everything still to come there that day is called off, and every family and coach is told at once.`,
      }))
    },
  },
  {
    id: 'call_off',
    for: 'club',
    all: [['call off', 'calloff', 'cancel', 'washout', 'washed out', 'rained out', 'wet weather', 'close', 'postpone']],
    weight: 2,
    build: () => open('call_off', 'Call off a day', '/calendar?do=call-off', 'Pick the day and the ground'),
  },
  {
    id: 'enter_results',
    all: [['result', 'results', 'score', 'scores']],
    weight: 3,
    build: (ctx) => {
      const games = (ctx.results ?? []).slice(0, 3)
      if (games.length === 0) return open('enter_results', 'Results', ctx.kind === 'league' ? comp(ctx, 'run') : '/calendar', 'Nothing is waiting for a score')
      return games.map((g) =>
        ctx.kind === 'league'
          ? { id: `enter_result:${g.id}`, label: `Enter the result: ${g.title}`, run: { kind: 'enter_result' as const, id: g.id } }
          : { id: `enter_result:${g.id}`, label: `Enter the result: ${g.title}`, href: `/calendar/${g.id}` }
      )
    },
  },
  {
    id: 'nudge',
    for: 'club',
    all: [['nudge', 'chase', 'remind', 'reminder']],
    not: ['owe', 'owes', 'owing', 'pay', 'paid', 'payment', 'fees', 'fee', 'money', 'unpaid', 'overdue', 'outstanding'],
    weight: 4,
    build: (ctx, input) => {
      const teams = new Set(teamsIn(input, ctx.teams).map((t) => t.id))
      const pool = (ctx.nudges ?? []).filter((n) => n.missing > 0 && (teams.size === 0 || (n.team_id && teams.has(n.team_id))))
      return pool.slice(0, 3).map((n) => ({
        id: `nudge:${n.event_id}`,
        label: `Nudge the ${n.missing} who haven’t answered: ${n.title}`,
        run: { kind: 'nudge' as const, event: n.event_id },
        confirm: `Send a nudge to the ${n.missing === 1 ? 'family' : `${n.missing} families`} who haven’t answered for ${n.title}? Nobody is nudged twice in a day.`,
      }))
    },
  },
  { id: 'fixtures', all: [['fixtures', 'fixture', 'calendar', 'draw', 'schedule', 'games', 'matches', 'this week', 'weekend', 'whats on']], build: () => open('fixtures', 'Fixtures', '/calendar') },
  { id: 'the_draw', for: 'league', all: [['draw', 'reschedule', 'move', 'postpone', 'call off', 'cancel', 'round']], weight: 2, build: (ctx) => open('the_draw', 'The draw', comp(ctx, 'run'), 'Move a game or call off a day') },

  // ------------------------------------------------------------------- money
  {
    id: 'remind_owing',
    for: 'club',
    all: [['remind', 'reminder', 'chase', 'nudge'], ['owe', 'owes', 'owing', 'pay', 'paid', 'payment', 'payments', 'fees', 'fee', 'money', 'unpaid', 'overdue', 'outstanding']],
    weight: 5,
    build: (ctx) =>
      ctx.owing === false
        ? open('who_owes', 'Who owes', '/admin/payments?do=owes', 'Nobody owes anything')
        : [{
            id: 'remind_owing',
            label: 'Send a payment reminder',
            hint: 'To every family that owes',
            run: { kind: 'remind_owing' as const },
            confirm: 'Send a reminder to every family that owes? Each is told once today; a family that named a day to pay by is left until then.',
          }],
  },
  {
    id: 'who_owes',
    for: 'club',
    all: [['owe', 'owes', 'owing', 'owed', 'unpaid', 'outstanding', 'overdue', 'hasnt paid', 'havent paid', 'not paid', 'who paid', 'who has paid', 'debts', 'arrears']],
    weight: 4,
    build: () => open('who_owes', 'Who owes', '/admin/payments?do=owes', 'Opens the list, most overdue first'),
  },
  { id: 'money', for: 'club', all: [['money', 'payments', 'payment', 'fees', 'fee', 'collect', 'charge', 'invoice', 'invoices', 'stripe', 'refund', 'refunds', 'vouchers']], build: () => open('money', 'Money', '/admin/payments', 'Fees, who has paid, refunds') },

  // ----------------------------------------------------------- registrations
  {
    id: 'approve_all',
    for: 'club',
    all: [['approve', 'accept', 'let in', 'admit']],
    weight: 5,
    build: (ctx) =>
      (ctx.approvable ?? 0) > 0
        ? [{
            id: 'approve_all',
            label: `Approve all ${ctx.approvable} waiting`,
            hint: 'You choose which before anything happens',
            run: { kind: 'approve_all' as const },
          }]
        : [],
  },
  { id: 'registrations', for: 'club', all: [['registrations', 'registration', 'rego', 'regos', 'waiting', 'requests', 'approve', 'accept', 'pending', 'join requests', 'sign ups', 'signups', 'enrolments']], weight: 1, build: () => open('registrations', 'Registrations', '/admin/requests', 'Everyone waiting on the club') },
  { id: 'register_link', for: 'club', all: [['register link', 'registration link', 'sign up link', 'signup link', 'join link', 'share link', 'qr', 'register form', 'registration form']], weight: 3, build: () => open('register_link', 'Register link', '/admin/registrations', 'The club’s own sign-up page') },
  { id: 'programs', for: 'club', feature: 'programs', all: [['program', 'programs', 'camp', 'camps', 'trial', 'trials', 'clinic', 'clinics', 'holiday']], weight: 2, build: () => open('programs', 'Programs', '/admin/programs', 'Camps, trials and clinics') },

  // ------------------------------------------------------------------ people
  {
    id: 'find_person',
    all: [VERB_FIND],
    not: ['off', 'waiting', 'owes', 'owe', 'paid'],
    weight: 2,
    build: (ctx, input) => {
      // A league's people are a short list with no search box: the list itself.
      if (ctx.kind === 'league') return open('members', 'Members', '/admin/members', 'The people who run the league')
      const name = personIn(input)
      return name.length >= 2 ? open(`find_person:${norm(name)}`, `Find ${name}`, `/directory?q=${encodeURIComponent(name)}`, 'People') : open('people', 'People', '/directory')
    },
  },
  { id: 'people', for: 'club', all: [['people', 'directory', 'contacts', 'families', 'parents', 'members', 'players']], build: () => open('people', 'People', '/directory') },
  { id: 'members', all: [['members', 'member', 'staff', 'admins']], build: () => open('members', 'Members', '/admin/members') },
  { id: 'roles', for: 'club', all: [['roles', 'role', 'committee', 'treasurer', 'registrar', 'secretary', 'president', 'coordinator']], weight: 1, build: () => open('roles', 'Roles', '/admin/roles', 'The committee and who holds what') },

  // ------------------------------------------------------------ competitions
  { id: 'new_tournament', all: [VERB_NEW, ['tournament', 'competition', 'gala', 'gala day', 'cup', 'league', 'season']], weight: 4, build: () => open('new_tournament', 'New tournament', '/competitions/new', 'Dates, teams, venue, preview') },
  { id: 'competitions', all: [['competitions', 'competition', 'tournament', 'tournaments', 'ladder', 'ladders', 'table', 'tables', 'standings', 'gala', 'cup', 'league']], build: (ctx) => open('competitions', 'Competitions', ctx.kind === 'league' ? comp(ctx, 'ladder') : '/competitions', 'Draws, tables and results') },
  { id: 'clubs_entered', for: 'league', all: [['clubs', 'club', 'invite', 'entered', 'entries']], weight: 2, build: (ctx) => open('clubs_entered', 'Clubs entered', comp(ctx, 'clubs'), 'Invite a club or see who is in') },
  { id: 'referees', for: 'league', feature: 'referees', all: [['referee', 'referees', 'ref', 'refs', 'appoint', 'official', 'officials']], weight: 3, build: (ctx) => open('referees', 'Referees', comp(ctx, 'referees'), 'Appoint a referee to each game') },
  { id: 'discipline', feature: 'discipline', all: [['discipline', 'cards', 'suspension', 'suspensions', 'ban', 'bans', 'red card', 'yellow card']], weight: 2, build: (ctx) => open('discipline', 'Discipline', ctx.kind === 'league' ? comp(ctx, 'discipline') : '/admin/safeguarding') },

  // ------------------------------------------------------- safety & settings
  { id: 'checks', all: [['wwcc', 'working with children', 'checks', 'check', 'clearance', 'clearances', 'wwc']], weight: 3, build: () => open('checks', 'Working With Children Checks', '/admin/clearances') },
  { id: 'report', all: [['report', 'concern', 'welfare', 'safeguarding', 'incident', 'complaint']], weight: 2, build: () => open('report', 'Report a concern', '/settings/report').concat(open('welfare', 'Welfare reports', '/admin/safeguarding')) },
  { id: 'grounds', feature: 'venues', all: [['ground', 'grounds', 'venue', 'venues', 'pitch', 'pitches', 'field', 'fields', 'map pin']], weight: 1, build: () => open('grounds', 'Grounds', '/admin/venues', 'Fields, hours and the map pin') },
  { id: 'settings', all: [['settings', 'setting', 'colours', 'colors', 'logo', 'crest', 'branding', 'timezone', 'playfootball', 'two step']], build: (ctx) => open('settings', ctx.kind === 'league' ? 'League settings' : 'Club settings', '/settings/academy') },
  { id: 'me', all: [['my details', 'my profile', 'profile', 'my name', 'my email', 'my phone', 'me']], build: () => open('me', 'Me', '/settings/me', 'Your own details') },
  { id: 'security', all: [['password', 'sign in', 'signin', 'security', 'blocked']], weight: 1, build: () => open('security', 'Sign-in', '/settings/security') },
  { id: 'notifications', all: [['notifications', 'notification', 'alerts', 'quiet hours', 'mute']], weight: 1, build: () => open('notifications', 'Notifications', '/settings/notifications') },
  { id: 'features', all: [['features', 'feature', 'add features', 'switch on', 'turn on', 'extras']], weight: 1, build: () => open('features', 'Add features', '/more/features', 'Everything outside the core') },
  { id: 'kit', for: 'club', feature: 'kit', all: [['kit', 'uniform', 'uniforms', 'sizes', 'shirts']], weight: 1, build: () => open('kit', 'Kit list', '/admin/kit') },
  { id: 'sponsors', feature: 'sponsors', all: [['sponsor', 'sponsors']], weight: 1, build: () => open('sponsors', 'Sponsors', '/admin/sponsors') },
  { id: 'rosters', for: 'club', feature: 'rosters', all: [['roster', 'rosters', 'duty', 'duties', 'canteen', 'helpers']], weight: 1, build: () => open('rosters', 'Rosters', '/admin/rosters') },
  { id: 'game_day', for: 'club', feature: 'game_day', all: [['game day', 'gameday', 'saturday view', 'today across']], weight: 2, build: () => open('game_day', 'Game day', '/admin/saturday') },
  { id: 'import', feature: 'imports', all: [['import', 'upload', 'spreadsheet', 'csv', 'file']], weight: 1, build: () => open('import', 'Import a file', '/admin/import') },
  { id: 'activity', feature: 'activity', all: [['activity', 'log', 'audit', 'who changed']], weight: 1, build: () => open('activity', 'Activity log', '/admin/activity') },
  { id: 'help', all: [['help', 'support', 'how do i', 'stuck']], build: () => open('help', 'Help', '/settings/help') },
  { id: 'more', all: [['more', 'everything', 'menu']], build: () => open('more', 'More', '/more') },
]

/** What the bar offers before anything is typed: the jobs of the week. */
function suggestions(ctx: DeskContext): DeskAction[] {
  const rows: Omit<DeskAction, 'score' | 'intent'>[] =
    ctx.kind === 'league'
      ? [
          { id: 'the_draw', label: 'The draw', href: comp(ctx, 'run') },
          { id: 'league_notice', label: 'Send a notice', href: comp(ctx, 'send') },
          { id: 'clubs_entered', label: 'Clubs entered', href: comp(ctx, 'clubs') },
          { id: 'new_tournament', label: 'New tournament', href: '/competitions/new' },
        ]
      : [
          { id: 'message_club', label: 'Message the club', href: '/admin/message' },
          { id: 'who_owes', label: 'Who owes', href: '/admin/payments?do=owes' },
          { id: 'registrations', label: 'Registrations', href: '/admin/requests' },
          { id: 'add_team', label: 'Add a team', href: '/teams?do=team' },
          { id: 'new_training', label: 'Add weekly training', href: '/calendar?do=training' },
        ]
  return rows.map((r, i) => ({ ...r, intent: r.id, score: 10 - i }))
}

/**
 * The actions that match what has been typed so far, best first (six at
 * most). Empty text gives the week's usual jobs; text nothing answers to
 * gives an empty list — the bar then says so rather than guessing.
 */
export function matchCommands(input: string, ctx: DeskContext): DeskAction[] {
  const r = read(input)
  if (!r.text) return suggestions(ctx)
  const on = new Set(ctx.features)
  const out = new Map<string, DeskAction>()
  for (const intent of INTENTS) {
    if (intent.for && intent.for !== ctx.kind) continue
    if (intent.feature && !on.has(intent.feature)) continue
    if (intent.not && best(r, intent.not) === 2) continue
    let score = 0
    let whole = 0
    let missed = false
    for (const group of intent.all) {
      const h = best(r, group)
      if (h === 0) {
        missed = true
        break
      }
      score += h === 2 ? 10 : 4
      if (h === 2) whole++
    }
    if (missed) continue
    // A two-part intent ("add" + "team") with only its verb half typed whole is still a guess.
    score += (intent.weight ?? 0) + (intent.all.length > 1 && whole === intent.all.length ? 6 : 0)
    for (const a of intent.build(ctx, input, { score })) {
      const was = out.get(a.id)
      if (!was || was.score < score) out.set(a.id, { ...a, intent: intent.id, score })
    }
  }
  return [...out.values()].sort((a, b) => b.score - a.score || a.label.localeCompare(b.label)).slice(0, 6)
}
