import type { BoardEvent, Setup } from './derive'

/**
 * What this phone has done on a game's board that the database has not yet
 * been seen to hold (hiro item 25).
 *
 * The board is drawn from two things: the last answer the database gave, and
 * this list. An action goes in here the moment it is tapped — before it is
 * sent, and whether or not there is signal — so the pitch moves at once, a
 * reload with no signal still shows it, and the phone's queue (the outbox)
 * stays the one thing that actually sends. An entry leaves when a later
 * answer from the database shows it arrived, or shows it was turned down.
 *
 * Kept in localStorage per game: small, synchronous, and still there after
 * the tab is closed at half time.
 */
export type Pending =
  | { id: string; kind: 'event'; event: BoardEvent; sentAt?: number }
  | { id: string; kind: 'undo'; target: string; sentAt?: number }
  | { id: string; kind: 'setup'; setup: Setup; sentAt?: number }

const key = (eventId: string) => `squadroom.board.${eventId}`

export function readJournal(eventId: string): Pending[] {
  try {
    const raw = JSON.parse(localStorage.getItem(key(eventId)) ?? '[]') as Pending[]
    return Array.isArray(raw) ? raw : []
  } catch {
    return []
  }
}

export function writeJournal(eventId: string, items: Pending[]) {
  try {
    if (items.length) localStorage.setItem(key(eventId), JSON.stringify(items))
    else localStorage.removeItem(key(eventId))
  } catch {
    // A private window keeps nothing: the board still works while it is open.
  }
}

/** The database's rows with this phone's unsent actions laid over them. */
export function withJournal(server: BoardEvent[], journal: Pending[], waiting: Set<string>): BoardEvent[] {
  const byId = new Map(server.map((e) => [e.id, e]))
  for (const j of journal) {
    if (j.kind === 'event' && !byId.has(j.id)) byId.set(j.id, { ...j.event, waiting: waiting.has(j.id) })
  }
  for (const j of journal) {
    if (j.kind !== 'undo') continue
    const hit = byId.get(j.target)
    if (hit) byId.set(j.target, { ...hit, undone: true })
  }
  return [...byId.values()]
}

/**
 * After an answer from the database (asked for at `askedAt`): what is still
 * only on this phone. An entry stays while it is in the queue or on its way
 * (`busy`), or went after the answer was asked for; otherwise the answer
 * covers it — it is there, or it was turned down.
 */
export function settle(journal: Pending[], askedAt: number, busy: (j: Pending) => boolean): Pending[] {
  return journal.filter((j) => busy(j) || (j.sentAt != null && j.sentAt >= askedAt))
}
