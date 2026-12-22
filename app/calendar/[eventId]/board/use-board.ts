'use client'

import { needsSafetyCheck } from '@/components/safety-check'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { readScreen, writeScreen } from '@/lib/offline/idb'
import type { Queued } from '@/lib/offline/outbox'
import { sendOrQueue, unqueue, useQueued } from '@/lib/offline/use-outbox'
import { derive, type Board, type BoardEvent, type Placed, type Setup } from '@/lib/match-board/derive'
import { readJournal, settle, withJournal, writeJournal, type Pending } from '@/lib/match-board/journal'

/** `standdown` (0465): "Stand-down until 12 Jan" — the database refuses them on the pitch or the bench. */
export type BoardPlayer = { id: string; name: string; first: string; number: number | null; rsvp: string | null; standdown?: string | null }
type ServerEvent = Omit<BoardEvent, 'at'> & { at: string }
export type ServerBoard = {
  event: { id: string; title: string; opponent: string | null; starts_at: string; team_id: string; team: string | null; academy_id: string; in_competition: boolean; cancelled: boolean; our_score: number | null; their_score: number | null }
  scores_shown: boolean
  blue_cards: boolean
  window_open: boolean
  saved: boolean
  setup: Setup
  result_saved_at: string | null
  sheet: { player_id: string; role: string; position: string | null }[]
  players: BoardPlayer[]
  events: ServerEvent[]
  server_now: string
}

export type Stamp = { at: number; period: number; minute: number; stoppage: number | null }
type Fields = { player?: string | null; assist?: string | null; note?: string | null; detail?: Record<string, unknown> | null; period?: number; stamp?: Stamp }

const screenKey = (eventId: string) => 'match_board:' + JSON.stringify({ p_event: eventId })
const online = () => typeof navigator === 'undefined' || navigator.onLine !== false

/**
 * A game's board on this phone (hiro item 25).
 *
 * What is drawn is always worked out HERE, from the last answer the database
 * gave (kept on disk, so it is there after a reload with no signal) and the
 * actions this phone has made since (the journal, and the outbox that sends
 * them in order). The database's answer replaces both as it arrives: another
 * coach's substitution shows up within seconds, and the clock is a sum over
 * the rows' own times, so it reads the same on every phone.
 */
export function useBoard(eventId: string) {
  const [server, setServer] = useState<ServerBoard | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'refused' | 'failed'>('loading')
  const [refusal, setRefusal] = useState<string | null>(null)
  const [journal, setJournal] = useState<Pending[]>([])
  const [now, setNow] = useState(() => Date.now())
  const [error, setError] = useState<string | null>(null)
  const queued = useQueued()
  const flying = useRef(new Set<string>())
  const journalRef = useRef<Pending[]>([])
  const queuedRef = useRef(queued)
  useEffect(() => {
    queuedRef.current = queued
  }, [queued])

  const keep = useCallback((next: Pending[] | ((was: Pending[]) => Pending[])) => {
    const value = typeof next === 'function' ? next(journalRef.current) : next
    journalRef.current = value
    writeJournal(eventId, value)
    setJournal(value)
  }, [eventId])

  const refresh = useCallback(async () => {
    if (!online()) {
      // Nothing to ask with no signal. With nothing kept either, say so rather than wait for ever.
      setTimeout(() => setState((s) => (s === 'loading' ? 'failed' : s)), 1500)
      return
    }
    const askedAt = Date.now()
    const { data, error } = await createClient().rpc('match_board' as never, { p_event: eventId } as never)
    if (error) {
      const e = error as { code?: string; message?: string }
      // The database said no (not this squad's coach, no Coach Pro): say so. Anything else is the signal.
      if (e.code === '42501' || e.code === '22023') {
        // What the phone kept from before is no longer this person's to see.
        void writeScreen(screenKey(eventId), null)
        setRefusal(e.message ?? null)
        setServer(null)
        setState('refused')
      } else setState((s) => (s === 'loading' ? 'failed' : s))
      return
    }
    const fresh = data as unknown as ServerBoard | null
    if (!fresh) return
    void writeScreen(screenKey(eventId), fresh)
    const q = queueOf(queuedRef.current, eventId)
    keep((was) => settle(was, askedAt, (j) =>
      flying.current.has(j.id) || (j.kind === 'event' ? q.events.has(j.id) : j.kind === 'undo' ? q.undos.has(j.target) : q.setup)))
    setServer(fresh)
    setState('ready')
  }, [eventId, keep])

  // First: what the phone has. Then the database, and again every fifteen seconds.
  useEffect(() => {
    let live = true
    queueMicrotask(() => {
      if (!live) return
      keep(readJournal(eventId))
      void refresh()
    })
    void readScreen(screenKey(eventId)).then((hit) => {
      if (!live || !hit?.data) return
      setServer((was) => was ?? (hit.data as ServerBoard))
      setState((s) => (s === 'loading' || s === 'failed' ? 'ready' : s))
    })
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, 15_000)
    const back = () => void refresh()
    window.addEventListener('online', back)
    document.addEventListener('visibilitychange', back)
    return () => {
      live = false
      clearInterval(poll)
      window.removeEventListener('online', back)
      document.removeEventListener('visibilitychange', back)
    }
  }, [eventId, keep, refresh])

  // The queue emptied of something of ours: it went (or was turned down). Ask.
  const mine = useMemo(() => queueOf(queued, eventId), [queued, eventId])
  const queueSize = mine.events.size + mine.undos.size + (mine.setup ? 1 : 0)
  const lastSize = useRef(0)
  useEffect(() => {
    if (queueSize < lastSize.current) {
      const at = Date.now()
      keep((was) => was.map((j) => (j.sentAt == null && !flying.current.has(j.id) && !(j.kind === 'event' ? mine.events.has(j.id) : j.kind === 'undo' ? mine.undos.has(j.target) : mine.setup) ? { ...j, sentAt: at - 1 } : j)))
      void refresh()
    }
    lastSize.current = queueSize
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queueSize])

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  const setup: Setup | null = useMemo(() => {
    if (!server) return null
    const mineSetup = [...journal].reverse().find((j) => j.kind === 'setup')
    if (mineSetup && mineSetup.kind === 'setup') return mineSetup.setup
    // Never set up: everybody who has not said no is on the bench, in number order.
    if (!server.saved && server.setup.lineup.on.length === 0 && server.setup.lineup.bench.length === 0) {
      const out = new Set(server.sheet.filter((s) => s.role === 'out').map((s) => s.player_id))
      const bench = server.players
        .filter((p) => p.rsvp !== 'no' && !p.standdown && !out.has(p.id))
        .sort((a, b) => (a.number ?? 999) - (b.number ?? 999) || a.name.localeCompare(b.name))
        .map((p) => p.id)
      return { ...server.setup, lineup: { on: [], bench } }
    }
    return server.setup
  }, [server, journal])

  const events: BoardEvent[] = useMemo(() => {
    const rows = (server?.events ?? []).map((e) => ({ ...e, at: Date.parse(e.at) }))
    return withJournal(rows, journal, new Set([...mine.events]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [server, journal, queueSize])

  const board: Board | null = useMemo(() => (setup ? derive(setup, events, now) : null), [setup, events, now])
  const boardRef = useRef<Board | null>(null)
  const eventsRef = useRef<BoardEvent[]>([])
  useEffect(() => {
    boardRef.current = board
    eventsRef.current = events
  }, [board, events])

  /** The clock as it stands this instant: what a tap is stamped with. */
  const stamp = useCallback((): Stamp => {
    const last = eventsRef.current.reduce((m, e) => Math.max(m, e.at), 0)
    // Never at or before the action before it: the order is the order tapped.
    const at = Math.max(Date.now(), last + 1)
    const b = setup ? derive(setup, eventsRef.current, at) : boardRef.current
    return { at, period: Math.max(1, b?.period ?? 1), minute: b?.minute ?? 0, stoppage: b?.stoppage ?? null }
  }, [setup])

  const send = useCallback(async (entry: Pending, fn: string, args: Record<string, unknown>) => {
    flying.current.add(entry.id)
    keep((was) => [...was.filter((j) => j.id !== entry.id), entry])
    setError(null)
    const outcome = await sendOrQueue({ kind: 'rpc', fn, args })
    flying.current.delete(entry.id)
    if (outcome.status === 'refused') {
      keep((was) => was.filter((j) => j.id !== entry.id))
      setError(outcome.error.length > 140 ? "That didn't save. Try again." : outcome.error)
      return false
    }
    if (outcome.status === 'sent') {
      keep((was) => was.map((j) => (j.id === entry.id ? { ...j, sentAt: Date.now() } : j)))
      void refresh()
    }
    window.dispatchEvent(new CustomEvent('squadroom:score', { detail: eventId }))
    return true
  }, [eventId, keep, refresh])

  /** One action on the board: one row, with its own id and the time it was tapped. */
  const act = useCallback(async (kind: string, f: Fields = {}) => {
    const s = f.stamp ?? stamp()
    const period = f.period ?? s.period
    const starts = kind === 'kick_off' || kind === 'period_start'
    const event: BoardEvent = {
      id: crypto.randomUUID(), kind, at: s.at, period,
      minute: starts ? null : s.minute, stoppage: starts ? null : s.stoppage,
      player: f.player ?? null, assist: f.assist ?? null, note: f.note ?? null, detail: f.detail ?? null,
      undone: false, source: 'board',
    }
    return await send({ id: event.id, kind: 'event', event }, 'board_event', {
      p_event: eventId, p_client_id: event.id, p_kind: kind, p_at: new Date(event.at).toISOString(), p_period: period,
      ...(event.minute != null ? { p_minute: event.minute } : {}),
      ...(event.stoppage != null ? { p_stoppage: event.stoppage } : {}),
      ...(event.player ? { p_player: event.player } : {}),
      ...(event.assist ? { p_assist: event.assist } : {}),
      ...(event.note ? { p_note: event.note } : {}),
      ...(event.detail ? { p_detail: event.detail } : {}),
    })
  }, [eventId, send, stamp])

  /** Take back the last action. One still on the phone never leaves it. */
  const undo = useCallback(async (): Promise<BoardEvent | null> => {
    const last = boardRef.current?.last
    if (!last) return null
    const item = queuedRef.current.find((i) => i.write.kind === 'rpc' && i.write.fn === 'board_event' && i.write.args.p_event === eventId && i.write.args.p_client_id === last.id)
    if (item && (await unqueue(item.id))) {
      keep((was) => was.filter((j) => j.id !== last.id))
      window.dispatchEvent(new CustomEvent('squadroom:score', { detail: eventId }))
      return last
    }
    const ok = await send({ id: `undo:${last.id}`, kind: 'undo', target: last.id }, 'board_undo', { p_event: eventId, p_client_id: last.id })
    return ok ? last : null
  }, [eventId, keep, send])

  /** Before kick-off: the size of game, the shape, the periods, who starts. */
  const saveSetup = useCallback(async (next: Setup) => {
    // An older set-up still waiting to go is replaced, not sent first.
    for (const i of queuedRef.current) {
      if (i.write.kind === 'rpc' && i.write.fn === 'board_setup' && i.write.args.p_event === eventId) await unqueue(i.id)
    }
    keep((was) => was.filter((j) => j.kind !== 'setup'))
    return await send({ id: `setup:${Date.now()}`, kind: 'setup', setup: next }, 'board_setup', { p_event: eventId, p_setup: next })
  }, [eventId, keep, send])

  const saveResult = useCallback(async () => {
    setError(null)
    const outcome = await sendOrQueue({ kind: 'rpc', fn: 'board_save_result', args: { p_event: eventId } })
    if (outcome.status === 'refused') {
      // hiro 28: the result waits for the game's safety check (0462) — the board opens it.
      if (needsSafetyCheck(outcome.error)) return 'check' as const
      setError(outcome.error)
      return 'refused' as const
    }
    if (outcome.status === 'sent') await refresh()
    return outcome.status
  }, [eventId, refresh])

  return {
    state, refusal, server, setup, board, events, now, error, setError,
    waiting: mine.events.size + mine.undos.size + (mine.setup ? 1 : 0),
    stamp, act, undo, saveSetup, saveResult, refresh,
  }
}

/** This game's writes still in the phone's queue, by what they are. */
function queueOf(items: Queued[], eventId: string) {
  const events = new Set<string>()
  const undos = new Set<string>()
  let setup = false
  for (const i of items) {
    const w = i.write
    if (w.kind !== 'rpc' || w.args.p_event !== eventId) continue
    if (w.fn === 'board_event') events.add(String(w.args.p_client_id))
    else if (w.fn === 'board_undo') undos.add(String(w.args.p_client_id))
    else if (w.fn === 'board_setup') setup = true
  }
  return { events, undos, setup }
}

/** The set-up's side after a move made before kick-off, worked out by the same rules as the game's. */
export function moved(setup: Setup, detail: Record<string, unknown>, kind: 'sub' | 'swap'): Setup {
  const b = derive(setup, [{ id: 'x', kind, at: 1, period: null, minute: null, stoppage: null, player: null, assist: null, note: null, detail, undone: false }], 1)
  return { ...setup, lineup: { on: b.on as Placed[], bench: b.bench } }
}
