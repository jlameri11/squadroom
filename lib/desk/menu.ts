/**
 * The side menu's items, by who is looking (the look, Joey 22 Dec 2026;
 * design/dashboard-club, -parent and -player). One pure function and no
 * imports, so a suite reads the three menus without a browser
 * (scripts/test-desk-commands.mjs imports the matcher the same way).
 *
 * THE RULE: an item is listed only when its screen exists. A thing that is
 * still being built in another branch is ABSENT, never a dead link — it is
 * in `WAITING` below with the address it will take, for whoever merges that
 * branch to switch on by passing `has`.
 */
import type { DeskKind } from './use-desk'

export type MenuIcon =
  | 'week' | 'home' | 'chat' | 'people' | 'family' | 'fixtures' | 'forms' | 'money' | 'trophy' | 'plus' | 'board'
  | 'settings' | 'score' | 'whistle' | 'stats' | 'play' | 'growth' | 'clock'

export type MenuItem = {
  key: string
  href: string
  label: string
  icon: MenuIcon
  /** A count beside the label, in black. Zero and undefined draw nothing. */
  count?: number
  /** Other roots that light this item (a squad's page lights "Teams & people"). */
  also?: string[]
}
export type MenuSection = { label?: string; items: MenuItem[]; foot?: boolean }

export type MenuFacts = {
  unread?: number
  /** Club: families waiting to join. */
  waiting?: number
  /** Club: may decide join requests / may see the money. */
  registrations?: boolean
  money?: boolean
  /** Club and coach: the club added a Coach Pro feature (the screen is /more/coach-pro). */
  coachPro?: boolean
  /** League. */
  competition?: string | null
  results?: number
  referees?: boolean
  noReferee?: number
  /** Family: fees still to pay. */
  fees?: number
  /** Player: the team's chat, when they are in one. */
  teamChat?: string | null
  /** Screens other branches are building. Nothing is drawn for a key that is not here. */
  has?: Partial<Record<Waiting, string>>
}

/**
 * Items whose screens do not exist in this branch (22 Dec 2026). `has` gives
 * one its address when it does:
 *   events        the club's and the family's Events (Agent 5: host an event)
 *   following     a family's followed teams (no signed-in Following screen yet)
 *   stats         a player's own stats (Agent 2: leaderboards and career record)
 *   highlights    a player's highlights (Agent 5)
 *   development   a player's development plan (Agent 2)
 *   training_log  a player's training log, RPE (Agent 2 / Agent 5)
 */
export type Waiting = 'events' | 'following' | 'stats' | 'highlights' | 'development' | 'training_log'
export const WAITING: Record<Waiting, { label: string; icon: MenuIcon; for: DeskKind[] }> = {
  events: { label: 'Events', icon: 'plus', for: ['club', 'coach'] },
  following: { label: 'Following', icon: 'plus', for: ['family'] },
  stats: { label: 'My stats', icon: 'stats', for: ['player'] },
  highlights: { label: 'Highlights', icon: 'play', for: ['player'] },
  development: { label: 'Development', icon: 'growth', for: ['player'] },
  training_log: { label: 'Training log', icon: 'clock', for: ['player'] },
}

const waiting = (kind: DeskKind, key: Waiting, f: MenuFacts): MenuItem[] =>
  f.has?.[key] && WAITING[key].for.includes(kind) ? [{ key, href: f.has[key]!, label: WAITING[key].label, icon: WAITING[key].icon }] : []

export function deskMenu(kind: DeskKind, f: MenuFacts = {}): MenuSection[] {
  const settings: MenuSection = { foot: true, items: [{ key: 'settings', href: '/more', label: 'Settings', icon: 'settings', also: ['/settings', '/admin'] }] }
  switch (kind) {
    case 'club':
      return [
        {
          label: 'Club',
          items: [
            { key: 'home', href: '/', label: 'This week', icon: 'week' },
            { key: 'chat', href: '/chat', label: 'Chat', icon: 'chat', count: f.unread },
            { key: 'teams', href: '/teams', label: 'Teams & people', icon: 'people', also: ['/admin/teams', '/directory', '/admin/members'] },
            { key: 'fixtures', href: '/calendar', label: 'Fixtures', icon: 'fixtures' },
            ...(f.registrations ? [{ key: 'registrations', href: '/admin/requests', label: 'Join requests', icon: 'forms' as const, count: f.waiting, also: ['/admin/registrations', '/admin/programs'] }] : []),
            ...(f.money ? [{ key: 'money', href: '/admin/payments', label: 'Money', icon: 'money' as const }] : []),
            { key: 'competitions', href: '/competitions', label: 'Competitions', icon: 'trophy' },
            ...waiting(kind, 'events', f),
          ],
        },
        { label: 'Coaching', items: [{ key: 'coach_pro', href: '/more/coach-pro', label: 'Coach Pro', icon: 'board' }] },
        settings,
      ]
    case 'coach':
      // A coach is club staff for their teams: the club menu without what is not theirs. No Money (the
      // Treasurer's and the owner's), no Join requests row of the club's (a coach's own requests are
      // on their team's screen and on Home), Competitions to read.
      return [
        {
          label: 'Club',
          items: [
            { key: 'home', href: '/', label: 'This week', icon: 'week' },
            { key: 'chat', href: '/chat', label: 'Chat', icon: 'chat', count: f.unread },
            { key: 'teams', href: '/teams', label: 'Teams & people', icon: 'people', also: ['/admin/teams', '/directory'] },
            { key: 'fixtures', href: '/calendar', label: 'Fixtures', icon: 'fixtures' },
            { key: 'competitions', href: '/competitions', label: 'Competitions', icon: 'trophy' },
            ...waiting(kind, 'events', f),
          ],
        },
        ...(f.coachPro ? [{ label: 'Coaching', items: [{ key: 'coach_pro', href: '/more/coach-pro', label: 'Coach Pro', icon: 'board' as const }] }] : []),
        settings,
      ]
    case 'league': {
      const base = f.competition ? `/competitions/${f.competition}` : '/competitions'
      return [
        {
          label: 'League',
          items: [
            { key: 'home', href: '/', label: 'This weekend', icon: 'week' },
            { key: 'chat', href: '/chat', label: 'Chat', icon: 'chat', count: f.unread },
            { key: 'teams', href: '/teams', label: 'Clubs & teams', icon: 'people' },
            { key: 'fixtures', href: '/calendar', label: 'Fixtures', icon: 'fixtures' },
            { key: 'results', href: `${base}?tab=run`, label: 'Results', icon: 'score', count: f.results },
            ...(f.referees ? [{ key: 'referees', href: `${base}?tab=referees`, label: 'Referees', icon: 'whistle' as const, count: f.noReferee }] : []),
            { key: 'competitions', href: '/competitions', label: 'Competitions', icon: 'trophy' },
          ],
        },
        settings,
      ]
    }
    case 'family':
      return [
        {
          items: [
            { key: 'home', href: '/', label: 'Home', icon: 'home' },
            { key: 'fixtures', href: '/calendar', label: 'Fixtures', icon: 'fixtures' },
            { key: 'chat', href: '/chat', label: 'Chat', icon: 'chat', count: f.unread },
            { key: 'family', href: '/settings/family', label: 'My family', icon: 'family' },
            { key: 'payments', href: '/settings/payments', label: 'Payments', icon: 'money', count: f.fees, also: ['/payments'] },
            ...waiting(kind, 'following', f),
          ],
        },
        settings,
      ]
    case 'player':
      return [
        {
          items: [
            { key: 'home', href: '/', label: 'Home', icon: 'home' },
            { key: 'fixtures', href: '/calendar', label: 'Fixtures', icon: 'fixtures' },
            { key: 'chat', href: f.teamChat ? `/chat/${f.teamChat}` : '/chat', label: 'Team chat', icon: 'chat', count: f.unread, also: ['/chat'] },
            ...waiting(kind, 'stats', f),
            ...waiting(kind, 'highlights', f),
            ...waiting(kind, 'development', f),
            ...waiting(kind, 'training_log', f),
          ],
        },
        // Not in the design, and needed: a player must be able to reach their own settings and sign out.
        settings,
      ]
  }
}

/** Which item is lit for a path: the most specific root wins (/admin/payments is Money, not Settings). */
export function currentItem(sections: MenuSection[], pathname: string): string | null {
  let best: { key: string; n: number } | null = null
  for (const it of sections.flatMap((s) => s.items)) {
    // Two league items are tabs of one screen: neither is lit by the path alone.
    if (it.href.includes('?tab=')) continue
    const root = it.href.split('?')[0]
    const n = root === '/'
      ? (pathname === '/' ? 1 : 0)
      : [root, ...(it.also ?? [])].reduce((m, r) => (pathname === r || pathname.startsWith(r + '/') ? Math.max(m, r.length) : m), 0)
    if (n > (best?.n ?? 0)) best = { key: it.key, n }
  }
  return best?.key ?? null
}
