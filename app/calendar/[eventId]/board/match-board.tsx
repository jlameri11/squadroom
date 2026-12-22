'use client'

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { Sheet } from '@/components/sheet'
import { ShareCard } from '@/components/share-card'
import { CardIcon } from '@/components/icons'
import { FORMATIONS, FORMATS, freeSlot, slotsFor, type Board, type BoardEvent, type Placed, type Setup } from '@/lib/match-board/derive'
import { moved, useBoard, type BoardPlayer, type Stamp } from './use-board'

/**
 * The live match board (hiro item 25; Joey, 20 Dec 2026).
 *
 * For the squad's coach or manager, on a phone, in one hand, on a sideline:
 * the pitch with the shape and who is on, the bench with the longest off
 * first, and one bar under the thumb — Goal us, Goal them, Card, Sub, Undo.
 * Players move by dragging OR by two taps (a drag on a wet touchscreen is
 * not to be relied on). Every action is one row of the game's one stream
 * (0453), stamped with the minute it was tapped, kept on the phone when
 * there is no signal and sent in order when it returns.
 *
 * Behind the club's switch and the team's Coach Pro (`WhenPro`, and the
 * database's own gate on every call).
 */
type Picking =
  | { what: 'goal'; step: 'scorer' | 'assist'; stamp: Stamp; scorer?: string | null }
  | { what: 'card'; step: 'kind' | 'who'; stamp: Stamp; card?: 'yellow' | 'red' | 'blue' }
  | { what: 'sub'; step: 'off' | 'on'; off?: string | null }
  | { what: 'level' }
  | { what: 'shape' }
  | { what: 'size' }
  | { what: 'clock' }
  | { what: 'squad' }
  | { what: 'timeline' }
  | { what: 'more' }
  | { what: 'note' }
  | { what: 'minutes' }

const line = { borderColor: 'var(--line)' }
const mins = (ms: number) => Math.floor(ms / 60000)

export function MatchBoard({ eventId, MinutesList, onRefused }: {
  eventId: string
  /** The database said no to a board this phone had kept: back through the gate. */
  onRefused?: () => void
  /** Item 26's list of every player's time, when it is there. */
  MinutesList?: (props: { eventId: string; board: Board; players: BoardPlayer[]; finished: boolean }) => React.ReactNode
}) {
  const b = useBoard(eventId)
  const { server: maybeServer, board: maybeBoard, setup: maybeSetup } = b
  const [selected, setSelected] = useState<string | null>(null)
  const [picking, setPicking] = useState<Picking | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<'sent' | 'queued' | null>(null)
  const [note, setNote] = useState('')
  const [bar, setBar] = useState<Element | null>(null)
  const [ghost, setGhost] = useState<{ id: string; x: number; y: number } | null>(null)
  const drag = useRef<{ id: string; x: number; y: number; moving: boolean } | null>(null)
  const dragged = useRef(false)
  const pitch = useRef<HTMLDivElement | null>(null)

  // The bar sits where the tab bar does (components/app-shell.tsx leaves it a place on this screen).
  useEffect(() => {
    queueMicrotask(() => setBar(document.querySelector('[data-board-bar]')))
  }, [])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2600)
    return () => clearTimeout(t)
  }, [toast])

  const refusedNow = b.state === 'refused'
  useEffect(() => {
    if (refusedNow) onRefused?.()
  }, [refusedNow, onRefused])

  const players = useMemo(() => maybeServer?.players ?? [], [maybeServer])
  const label = useMemo(() => {
    const firsts = new Map<string, number>()
    for (const p of players) firsts.set(p.first, (firsts.get(p.first) ?? 0) + 1)
    return (id: string | null | undefined) => {
      const p = players.find((x) => x.id === id)
      if (!p) return 'Player'
      const last = p.name.trim().split(' ').slice(-1)[0] ?? ''
      return (firsts.get(p.first) ?? 0) > 1 && last && last !== p.first ? `${p.first} ${last[0]}` : p.first
    }
  }, [players])
  /** What goes in the circle: the squad number, or two initials where the club keeps none. */
  const numberOf = (id: string): number | string | null => {
    const p = players.find((x) => x.id === id)
    if (!p) return null
    if (p.number != null) return p.number
    const parts = p.name.trim().split(/\s+/)
    return ((p.first[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || null
  }

  if (b.state === 'loading') return <BoardSkeleton />
  if (!maybeServer || !maybeBoard || !maybeSetup) {
    return (
      <main className="mx-auto flex min-h-[70dvh] max-w-md flex-col items-center justify-center gap-3 p-6 text-center" data-board-refused>
        <p className="text-sm text-ink-2">
          {b.state === 'refused' ? (b.refusal && b.refusal.length < 120 ? sentence(b.refusal) : 'The match board is for this squad’s coach or manager.') : 'Couldn’t load the board. Check your signal and try again.'}
        </p>
        <Link href={`/calendar/${eventId}`} className="text-sm font-semibold underline underline-offset-4">← The game</Link>
      </main>
    )
  }

  const server = maybeServer
  const board = maybeBoard
  const setup = maybeSetup
  const started = board.phase !== 'before'
  const finished = board.phase === 'finished'
  const live = started && !finished
  const shown = server.scores_shown
  const free = board.formation === 'free'
  const slots = slotsFor(board.format, free ? FORMATIONS[board.format][0] : board.formation)
  const level = board.score.ours === board.score.theirs
  const inSquad = new Set([...board.on.map((o) => o.p), ...board.bench, ...board.sentOff])
  const away = players.filter((p) => !inSquad.has(p.id))
  const opponent = server.event.opponent ?? 'Opposition'
  const resultSaved = Boolean(server.result_saved_at) || saved === 'sent'

  // -------------------------------------------------------------- moving players
  const doSub = async (detail: Record<string, unknown>) => {
    if (finished) return
    if (started) await b.act('sub', { detail, player: (detail.on as string | undefined) ?? null })
    else await b.saveSetup(moved(setup, detail, 'sub'))
  }
  const doSwap = async (detail: Record<string, unknown>) => {
    if (finished) return
    if (started) await b.act('swap', { detail })
    else await b.saveSetup(moved(setup, detail, 'swap'))
  }
  const isOn = (id: string) => board.on.some((o) => o.p === id)
  const full = () => {
    setToast(`The pitch is full (${board.format}). Tap who comes off.`)
  }
  /** One player to a target: another player, an empty spot, the bench, or a point on a free pitch. */
  async function move(source: string, target: { player?: string; slot?: number; bench?: boolean; x?: number; y?: number }) {
    setSelected(null)
    if (finished || source === target.player) return
    const from = isOn(source)
    if (target.player) {
      const to = isOn(target.player)
      if (from && to) return doSwap({ a: source, b: target.player })
      if (from && !to) return doSub({ off: source, on: target.player })
      if (!from && to) return doSub({ off: target.player, on: source })
      return setSelected(target.player)
    }
    if (target.slot != null) {
      if (from) return doSwap({ p: source, slot: target.slot })
      if (board.on.length >= board.format) return full()
      return doSub({ on: source, slot: target.slot })
    }
    if (target.x != null && target.y != null) {
      if (from) return doSwap({ p: source, x: target.x, y: target.y })
      if (board.on.length >= board.format) return full()
      return doSub({ on: source, slot: freeSlot(board.on, board.format), x: target.x, y: target.y })
    }
    if (target.bench && from) return doSub({ off: source })
  }
  function tapPlayer(id: string) {
    if (dragged.current) return
    if (finished) return
    if (!selected) return setSelected(id)
    if (selected === id) return setSelected(null)
    void move(selected, { player: id })
  }
  function tapSlot(slot: number) {
    if (dragged.current || !selected) return
    void move(selected, { slot })
  }
  function tapPitch(e: React.MouseEvent) {
    if (dragged.current || !selected || !free || !pitch.current) return
    const r = pitch.current.getBoundingClientRect()
    void move(selected, { x: clamp(((e.clientX - r.left) / r.width) * 100), y: clamp(((e.clientY - r.top) / r.height) * 100) })
  }

  // Dragging: pointer events, so a mouse, a finger and a pen are one path.
  const down = (e: ReactPointerEvent, id: string) => {
    if (finished || (e.pointerType === 'mouse' && e.button !== 0)) return
    drag.current = { id, x: e.clientX, y: e.clientY, moving: false }
    try { (e.currentTarget as Element).setPointerCapture(e.pointerId) } catch { /* a synthetic pointer */ }
  }
  const moveDrag = (e: ReactPointerEvent) => {
    const d = drag.current
    if (!d) return
    if (!d.moving && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 10) return
    d.moving = true
    setGhost({ id: d.id, x: e.clientX, y: e.clientY })
  }
  const up = (e: ReactPointerEvent) => {
    const d = drag.current
    drag.current = null
    setGhost(null)
    if (!d?.moving) return
    // The click that follows a drag is not a tap.
    dragged.current = true
    setTimeout(() => { dragged.current = false }, 60)
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-drop]') as HTMLElement | null
    const drop = hit?.dataset.drop ?? ''
    if (drop.startsWith('player:')) void move(d.id, { player: drop.slice(7) })
    else if (drop.startsWith('slot:')) void move(d.id, { slot: Number(drop.slice(5)) })
    else if (drop === 'bench') void move(d.id, { bench: true })
    else if (drop === 'pitch' && free && pitch.current) {
      const r = pitch.current.getBoundingClientRect()
      void move(d.id, { x: clamp(((e.clientX - r.left) / r.width) * 100), y: clamp(((e.clientY - r.top) / r.height) * 100) })
    }
  }
  const dragProps = (id: string) => ({
    onPointerDown: (e: ReactPointerEvent) => down(e, id),
    onPointerMove: moveDrag,
    onPointerUp: up,
    onPointerCancel: () => { drag.current = null; setGhost(null) },
  })

  // -------------------------------------------------------------- the clock
  const kickOff = () => b.act('kick_off', {
    period: 1,
    detail: { format: board.format, formation: board.formation, periods: board.periods, period_minutes: board.period_minutes, extra_minutes: board.extra_minutes, on: board.on, bench: board.bench },
  })
  const endsGame = board.phase === 'running' || board.phase === 'paused' ? (board.inExtra ? board.lastExtra : board.lastNormal) : false
  const clockButton: { label: string; go: () => void } | null =
    board.phase === 'before' ? null
    : board.phase === 'running' || board.phase === 'paused'
      ? endsGame
        ? { label: 'Full time', go: () => (level && shown ? setPicking({ what: 'level' }) : void b.act('full_time')) }
        : board.period === board.periods / 2 && !board.inExtra
          ? { label: 'Half time', go: () => void b.act('half_time') }
          : { label: board.inExtra ? 'ET half time' : 'End quarter', go: () => void b.act('period_end') }
    : board.phase === 'shootout' ? { label: 'Full time', go: () => void b.act('full_time') }
    : null
  const nextPeriod = board.period + 1
  const restartLabel = nextPeriod > board.periods ? (nextPeriod === board.periods + 1 ? 'Start extra time' : 'Start extra time, 2nd half')
    : board.periods === 2 ? 'Start 2nd half' : `Start ${['', '1st', '2nd', '3rd', '4th'][nextPeriod]} quarter`

  async function undo() {
    setBusy(true)
    const took = await b.undo()
    setBusy(false)
    if (took) setToast(`Undone: ${describe(took, label, opponent)}`)
  }
  async function save() {
    setBusy(true)
    const how = await b.saveResult()
    setBusy(false)
    if (how !== 'refused') setSaved(how)
  }

  const goalStamp = () => b.stamp()
  const onField = [...board.on].sort((x, y) => y.slot - x.slot)
  const pick = (id: string, sub?: string) => (
    <span className="flex min-w-0 items-center gap-2">
      <span className="grid h-7 w-7 flex-none place-items-center rounded-full text-xs font-bold tabular-nums" style={{ background: 'var(--surface-2)' }}>{numberOf(id) ?? label(id)[0]}</span>
      <span className="min-w-0 flex-1 truncate text-left">{label(id)}</span>
      {sub && <span className="flex-none text-xs text-ink-3">{sub}</span>}
    </span>
  )
  const bigRow = 'w-full rounded-xl border px-3 py-3 text-sm font-semibold'

  const actionBar = (
    <div className="border-t px-2.5 pb-[max(10px,env(safe-area-inset-bottom))] pt-2" style={{ background: 'var(--surface)', borderColor: 'var(--line)' }} data-board-actions>
      {b.error && <p className="mb-1.5 text-center text-xs" role="alert" style={{ color: 'var(--no)' }} data-board-error>{b.error}</p>}
      {toast && <p className="mb-1.5 text-center text-xs font-semibold text-ink-2" role="status" data-board-toast>{toast}</p>}
      {board.phase === 'before' ? (
        <button type="button" onClick={() => void kickOff()} disabled={!server.window_open || server.event.cancelled}
          className="w-full rounded-xl px-3 py-4 text-base font-bold disabled:opacity-50" style={{ background: 'var(--yes)', color: 'var(--yes-ink)' }} data-kick-off>
          {server.event.cancelled ? 'This game is off' : server.window_open ? 'Kick off' : 'Opens 30 minutes before kick-off'}
        </button>
      ) : board.phase === 'break' ? (
        <div className="flex gap-2">
          <button type="button" onClick={() => void b.act('period_start', { period: nextPeriod })}
            className="min-w-0 flex-1 rounded-xl px-3 py-4 text-base font-bold" style={{ background: 'var(--yes)', color: 'var(--yes-ink)' }} data-restart>
            {restartLabel}
          </button>
          <button type="button" onClick={undo} disabled={busy || !board.last} className="rounded-xl border px-4 py-4 text-sm font-semibold disabled:opacity-40" style={line} data-undo>Undo</button>
        </div>
      ) : finished ? (
        <div className="flex gap-2">
          <Link href={`/calendar/${eventId}`} className="min-w-0 flex-1 rounded-xl border px-3 py-3.5 text-center text-sm font-semibold" style={line}>Back to the game</Link>
          {!resultSaved && <button type="button" onClick={undo} disabled={busy} className="rounded-xl border px-4 py-3.5 text-sm font-semibold disabled:opacity-40" style={line} data-undo>Undo</button>}
        </div>
      ) : (
        <div className="grid grid-cols-[1.3fr_1.3fr_1fr_1fr_1fr] gap-1.5" data-one-tap>
          <button type="button" onClick={() => setPicking({ what: 'goal', step: 'scorer', stamp: goalStamp() })} disabled={board.phase === 'shootout'}
            className="rounded-xl px-1 py-4 text-[0.8125rem] font-bold disabled:opacity-40" style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }} data-act="goal_us">Goal us</button>
          <button type="button" onClick={() => void b.act('goal_against')} disabled={board.phase === 'shootout'}
            className="rounded-xl border-2 px-1 py-4 text-[0.8125rem] font-bold disabled:opacity-40" style={{ borderColor: 'var(--ink)' }} data-act="goal_them">Goal them</button>
          <button type="button" onClick={() => setPicking({ what: 'card', step: 'kind', stamp: b.stamp() })}
            className="rounded-xl border px-1 py-4 text-[0.8125rem] font-semibold" style={line} data-act="card">Card</button>
          <button type="button" onClick={() => setPicking({ what: 'sub', step: 'off' })}
            className="rounded-xl border px-1 py-4 text-[0.8125rem] font-semibold" style={line} data-act="sub">Sub</button>
          <button type="button" onClick={undo} disabled={busy || !board.last}
            className="rounded-xl border px-1 py-4 text-[0.8125rem] font-semibold disabled:opacity-40" style={{ ...line, color: 'var(--no)' }} data-act="undo" data-undo>Undo</button>
        </div>
      )}
    </div>
  )

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col" data-match-board data-phase={board.phase}>
      {/* The brand's surface: the score, the clock and the whistle. */}
      <header data-app-bar className="sticky top-0 z-20 px-3 pb-2.5 pt-2.5" style={{ background: 'var(--bar)', color: 'var(--bar-ink)', borderBottom: '1px solid var(--bar-line)' }}>
        <div className="flex items-center gap-2">
          <Link href={`/calendar/${eventId}`} aria-label="Back to the game" className="grid h-9 w-9 flex-none place-items-center rounded-[10px] text-xl" style={{ background: 'color-mix(in srgb, currentColor 16%, transparent)' }}>‹</Link>
          <p className="min-w-0 flex-1 truncate text-sm font-semibold" data-board-title>{server.event.team ?? 'Us'} v {opponent}</p>
          <button type="button" onClick={() => setPicking({ what: 'more' })} aria-label="More" className="grid h-9 flex-none place-items-center rounded-[10px] px-3 text-sm font-semibold" style={{ background: 'color-mix(in srgb, currentColor 16%, transparent)' }} data-board-more>More</button>
        </div>
        <div className="mt-2 flex items-center gap-3">
          <p className="display flex-none text-[2rem] leading-none tabular-nums" data-board-score aria-label={shown ? `${board.score.ours} to ${board.score.theirs}` : 'No score kept'}>
            {shown ? <>{board.score.ours}<span className="px-1.5 opacity-50">–</span>{board.score.theirs}</> : <span className="text-base font-semibold opacity-80">No score kept</span>}
          </p>
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-bold leading-tight tabular-nums" data-board-clock>{board.phase === 'before' ? `${board.periods} × ${board.period_minutes} min` : board.clock}</p>
            <p className="truncate text-xs opacity-75" data-board-period>{board.periodLabel}</p>
          </div>
          {clockButton && (
            <button type="button" onClick={clockButton.go} className="min-w-fit flex-none rounded-[10px] px-3 py-2.5 text-sm font-bold" style={{ background: 'var(--bar-ink)', color: 'var(--bar)' }} data-clock-button>
              {clockButton.label}
            </button>
          )}
        </div>
      </header>

      <div className="flex-1 px-3 pb-3 pt-2.5">
        {/* What is waiting for signal is said by the bar every screen has, just above the buttons. */}
        {finished && (
          <section className="card mb-2.5 p-3.5" data-full-time>
            <span className="eyebrow">Full time</span>
            <p className="display mt-0.5 text-2xl leading-tight">
              {shown ? `${board.score.ours} – ${board.score.theirs}` : 'Well played'}
              {board.pens.ours.length + board.pens.theirs.length > 0 && <span className="text-base font-semibold text-ink-2"> ({board.pens.ours.filter(Boolean).length}–{board.pens.theirs.filter(Boolean).length} on penalties)</span>}
            </p>
            {resultSaved ? (
              <p className="mt-2 text-sm text-ink-2" data-result-saved>
                {server.event.in_competition ? 'Saved. The goals and minutes are on the game; the official score goes on the match sheet.' : 'Saved. The result, the goals and the minutes are on the game.'}
              </p>
            ) : saved === 'queued' ? (
              <p className="mt-2 text-sm text-ink-2" data-result-saved>Kept on this phone. It saves when the signal is back.</p>
            ) : (
              <button type="button" onClick={save} disabled={busy} className="btn mt-3 w-full" data-save-result>
                {server.event.in_competition || !shown ? 'Save the goals and minutes' : `Full time ${board.score.ours}–${board.score.theirs}. Save the result`}
              </button>
            )}
            <ShareCard endpoint={`/api/share/timeline/${eventId}`} label="Share the timeline (no names on it)" filename="match-timeline" />
            <CopyLink path={`/calendar/${eventId}?tab=sheet`} />
          </section>
        )}

        {board.phase === 'shootout' && (
          <section className="card mb-2.5 p-3" data-shootout>
            <div className="sect"><span className="eyebrow">Penalties</span><span className="text-sm font-bold tabular-nums" data-pens-score>{board.pens.ours.filter(Boolean).length} – {board.pens.theirs.filter(Boolean).length}</span></div>
            {(['ours', 'theirs'] as const).map((side) => (
              <div key={side} className="mt-1 flex items-center gap-2 text-sm">
                <span className="w-14 flex-none truncate text-xs text-ink-2">{side === 'ours' ? 'Us' : 'Them'}</span>
                <span className="flex min-w-0 flex-1 flex-wrap gap-1" aria-label={`${side === 'ours' ? 'Our' : 'Their'} kicks`}>
                  {board.pens[side].map((hit, i) => (
                    <span key={i} className="grid h-5 w-5 place-items-center rounded-full text-[0.625rem] font-bold" style={hit ? { background: 'var(--yes)', color: 'var(--yes-ink)' } : { background: 'var(--no)', color: 'var(--no-ink)' }}>{hit ? '✓' : '×'}</span>
                  ))}
                </span>
              </div>
            ))}
            <div className="mt-2.5 grid grid-cols-2 gap-1.5">
              <button type="button" onClick={() => void b.act('pen_for', { detail: { scored: true } })} className="rounded-lg px-2 py-3 text-sm font-semibold" style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }} data-pen="for-scored">We scored</button>
              <button type="button" onClick={() => void b.act('pen_against', { detail: { scored: true } })} className="rounded-lg border-2 px-2 py-3 text-sm font-semibold" style={{ borderColor: 'var(--ink)' }} data-pen="against-scored">They scored</button>
              <button type="button" onClick={() => void b.act('pen_for', { detail: { scored: false } })} className="rounded-lg border px-2 py-3 text-sm" style={line} data-pen="for-missed">We missed</button>
              <button type="button" onClick={() => void b.act('pen_against', { detail: { scored: false } })} className="rounded-lg border px-2 py-3 text-sm" style={line} data-pen="against-missed">They missed</button>
            </div>
          </section>
        )}

        {/* The shape, and the lists a coach opens between whistles. */}
        <div className="mb-2 flex flex-wrap gap-1.5" data-board-strip>
          {!started && <StripButton onClick={() => setPicking({ what: 'size' })} mark="size">{board.format}-a-side</StripButton>}
          <StripButton onClick={() => setPicking({ what: 'shape' })} mark="shape">{free ? 'Free' : board.formation}</StripButton>
          {!started && <StripButton onClick={() => setPicking({ what: 'clock' })} mark="clock">{board.periods === 2 ? 'Halves' : 'Quarters'} · {board.period_minutes} min</StripButton>}
          {!started && <StripButton onClick={() => setPicking({ what: 'squad' })} mark="squad">Squad {board.on.length + board.bench.length}</StripButton>}
          {started && MinutesList && <StripButton onClick={() => setPicking({ what: 'minutes' })} mark="minutes">Minutes</StripButton>}
          {started && <StripButton onClick={() => setPicking({ what: 'timeline' })} mark="timeline">Timeline</StripButton>}
        </div>

        {/* The pitch: our goal at the bottom. */}
        <div ref={pitch} onClick={tapPitch} data-drop="pitch" data-pitch data-formation={board.formation}
          className="relative w-full overflow-hidden rounded-2xl border" style={{ height: 'min(42dvh, 23.5rem)', minHeight: '17rem', background: 'var(--pitch)', borderColor: 'var(--pitch-line)' }}>
          <PitchLines />
          {!free && slots.map((s, i) => {
            const there = board.on.find((o) => o.slot === i)
            if (there) return null
            return (
              <button key={`slot-${i}`} type="button" onClick={(e) => { e.stopPropagation(); tapSlot(i) }} data-drop={`slot:${i}`} data-slot={i}
                aria-label={`Empty spot, ${s.label}`} className="absolute grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-dashed text-[0.6875rem] font-semibold"
                style={{ left: `${s.x}%`, top: `${s.y}%`, borderColor: selected ? 'var(--pitch-ink)' : 'var(--pitch-line)', color: 'var(--pitch-line)' }}>
                {s.label}
              </button>
            )
          })}
          {board.on.map((o) => {
            const at = free || !slots[o.slot] ? { x: o.x ?? slots[o.slot]?.x ?? 50, y: o.y ?? slots[o.slot]?.y ?? 50 } : slots[o.slot]
            const m = board.minutes[o.p]
            const c = board.cards[o.p]
            return (
              <div key={o.p} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${at.x}%`, top: `${at.y}%` }}>
                <Chip id={o.p} name={label(o.p)} number={numberOf(o.p)} where="on" selected={selected === o.p} hot={board.longestOn.includes(o.p)}
                  badge={started ? `${mins(m?.onMs ?? 0)}'` : null} yellow={(c?.yellow ?? 0) > 0} onTap={() => tapPlayer(o.p)} dragProps={dragProps(o.p)} dim={ghost?.id === o.p} />
              </div>
            )
          })}
          {board.on.length === 0 && !started && (
            <div className="absolute inset-x-6 top-1/2 -translate-y-1/2 text-center">
              <p className="text-sm font-semibold" style={{ color: 'var(--pitch-ink)' }}>Nobody on the pitch yet</p>
              <button type="button" onClick={(e) => { e.stopPropagation(); void b.saveSetup(autoFill(setup, server.players, server.sheet)) }}
                className="mt-2 rounded-full px-4 py-2 text-sm font-semibold" style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }} data-auto-fill>
                {server.sheet.some((s) => s.role === 'starting') ? 'Use the team sheet' : 'Fill the pitch'}
              </button>
            </div>
          )}
        </div>
        <p className="mt-1.5 text-center text-xs text-ink-3" data-board-hint aria-live="polite">
          {selected ? `${label(selected)}: tap who to swap with${free ? ', or a spot on the pitch' : ''}.` : finished ? 'The game is over.' : 'Tap a player, then another, to swap or substitute. Or drag.'}
        </p>

        {/* The bench: longest off first. */}
        <section className="mt-2" data-bench data-drop="bench">
          <div className="sect"><span className="eyebrow">Bench · longest off first</span><span className="text-xs text-ink-3">{board.bench.length}</span></div>
          {board.bench.length === 0 ? (
            <p className="rounded-xl border border-dashed px-3 py-3 text-center text-xs text-ink-3" style={line}>Nobody on the bench.</p>
          ) : (
            <div className="grid grid-cols-5 gap-x-1 gap-y-2">
              {board.bench.map((p) => (
                <Chip key={p} id={p} name={label(p)} number={numberOf(p)} where="bench" selected={selected === p} hot={false}
                  badge={started ? `${mins(board.minutes[p]?.onMs ?? 0)}'` : null}
                  under={started ? `off ${mins(board.minutes[p]?.stintMs ?? 0)}'` : null}
                  yellow={(board.cards[p]?.yellow ?? 0) > 0} onTap={() => tapPlayer(p)} dragProps={dragProps(p)} dim={ghost?.id === p} />
              ))}
            </div>
          )}
          {board.sentOff.length > 0 && <p className="mt-2 text-xs text-ink-2" data-sent-off>Sent off: {board.sentOff.map((p) => label(p)).join(', ')}</p>}
        </section>
      </div>

      {ghost && (
        <div className="pointer-events-none fixed z-[90] -translate-x-1/2 -translate-y-1/2" style={{ left: ghost.x, top: ghost.y }} aria-hidden>
          <span className="grid h-12 w-12 place-items-center rounded-full text-sm font-bold shadow-lg" style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }}>{numberOf(ghost.id) ?? label(ghost.id)[0]}</span>
        </div>
      )}

      {bar ? createPortal(actionBar, bar) : <div className="sticky bottom-0 z-20">{actionBar}</div>}

      {/* ---------------------------------------------------------- sheets */}
      {picking?.what === 'goal' && (
        <Sheet onClose={() => setPicking(null)}>
          <div data-board-sheet={`goal-${picking.step}`}>
            <span className="eyebrow">{picking.step === 'scorer' ? `Goal, ${picking.stamp.minute}${picking.stamp.stoppage ? `+${picking.stamp.stoppage}` : ''}'` : 'Assist?'}</span>
            <h2 className="display text-xl leading-tight">{picking.step === 'scorer' ? 'Who scored?' : `Who set up ${label(picking.scorer)}?`}</h2>
            <div className="mt-3 grid grid-cols-2 gap-1.5">
              {onField.filter((o) => picking.step === 'scorer' || o.p !== picking.scorer).map((o) => (
                <button key={o.p} type="button" className={bigRow} style={line} data-pick={o.p}
                  onClick={() => {
                    if (picking.step === 'scorer') return setPicking({ ...picking, step: 'assist', scorer: o.p })
                    void b.act('goal_for', { stamp: picking.stamp, player: picking.scorer ?? null, assist: o.p })
                    setPicking(null)
                  }}>
                  {pick(o.p)}
                </button>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button type="button" className="min-w-fit flex-1 rounded-xl px-3 py-3 text-sm font-semibold" style={{ background: 'var(--surface-2)' }} data-pick-skip
                onClick={() => {
                  void b.act('goal_for', { stamp: picking.stamp, player: picking.step === 'assist' ? picking.scorer ?? null : null })
                  setPicking(null)
                }}>
                {picking.step === 'scorer' ? 'Skip — just the goal' : 'No assist'}
              </button>
              {picking.step === 'scorer' && (
                <button type="button" className="min-w-fit flex-1 rounded-xl px-3 py-3 text-sm font-semibold" style={{ background: 'var(--surface-2)' }} data-pick-own
                  onClick={() => {
                    void b.act('goal_for', { stamp: picking.stamp, detail: { own_goal: true } })
                    setPicking(null)
                  }}>
                  Their own goal
                </button>
              )}
            </div>
          </div>
        </Sheet>
      )}

      {picking?.what === 'card' && (
        <Sheet onClose={() => setPicking(null)}>
          <div data-board-sheet={`card-${picking.step}`}>
            {picking.step === 'kind' ? (
              <>
                <h2 className="display text-xl leading-tight">A card</h2>
                {(['us', 'them'] as const).map((side) => (
                  <div key={side} className="mt-3">
                    <span className="eyebrow">{side === 'us' ? 'Ours' : opponent}</span>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {(['yellow', 'red', ...(server.blue_cards ? (['blue'] as const) : [])] as const).map((card) => (
                        <button key={card} type="button" className="min-w-fit flex-1 rounded-xl border px-3 py-3 text-sm font-semibold" style={line} data-card={`${card}-${side}`}
                          onClick={() => {
                            if (side === 'us') return setPicking({ ...picking, step: 'who', card })
                            void b.act(card, { stamp: picking.stamp, detail: { side: 'them' } })
                            setPicking(null)
                          }}>
                          <span aria-hidden><CardIcon colour={card} /></span> {card[0].toUpperCase() + card.slice(1)}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </>
            ) : (
              <>
                <span className="eyebrow">{picking.card} card</span>
                <h2 className="display text-xl leading-tight">Who?</h2>
                {picking.card === 'red' && <p className="mt-1 text-sm text-ink-2">A player sent off leaves the pitch and their minutes stop.</p>}
                <div className="mt-3 grid grid-cols-2 gap-1.5">
                  {[...onField.map((o) => o.p), ...board.bench].map((p) => (
                    <button key={p} type="button" className={bigRow} style={line} data-pick={p}
                      onClick={() => {
                        void b.act(picking.card!, { stamp: picking.stamp, player: p, detail: { side: 'us' } })
                        setPicking(null)
                      }}>
                      {pick(p)}
                    </button>
                  ))}
                </div>
                <button type="button" className="mt-2 w-full rounded-xl px-3 py-3 text-sm font-semibold" style={{ background: 'var(--surface-2)' }} data-pick-skip
                  onClick={() => {
                    void b.act(picking.card!, { stamp: picking.stamp, detail: { side: 'us' } })
                    setPicking(null)
                  }}>
                  Skip — just the card
                </button>
              </>
            )}
          </div>
        </Sheet>
      )}

      {picking?.what === 'sub' && (
        <Sheet onClose={() => setPicking(null)}>
          <div data-board-sheet={`sub-${picking.step}`}>
            <span className="eyebrow">Substitution</span>
            <h2 className="display text-xl leading-tight">{picking.step === 'off' ? 'Who comes off?' : `Who comes on${picking.off ? ` for ${label(picking.off)}` : ''}?`}</h2>
            <div className="mt-3 grid grid-cols-2 gap-1.5">
              {picking.step === 'off'
                ? [...board.on].sort((x, y) => (board.minutes[y.p]?.stintMs ?? 0) - (board.minutes[x.p]?.stintMs ?? 0)).map((o) => (
                    <button key={o.p} type="button" className={bigRow} style={line} data-pick={o.p} onClick={() => setPicking({ what: 'sub', step: 'on', off: o.p })}>
                      {pick(o.p, started ? `${mins(board.minutes[o.p]?.stintMs ?? 0)}'` : undefined)}
                    </button>
                  ))
                : [...board.bench, ...away.map((p) => p.id)].map((p) => (
                    <button key={p} type="button" className={bigRow} style={line} data-pick={p}
                      onClick={() => {
                        void doSub({ ...(picking.off ? { off: picking.off } : {}), on: p })
                        setPicking(null)
                      }}>
                      {pick(p, board.bench.includes(p) ? (started ? `off ${mins(board.minutes[p]?.stintMs ?? 0)}'` : undefined) : 'late')}
                    </button>
                  ))}
            </div>
            {picking.step === 'off' && board.on.length < board.format && (
              <button type="button" className="mt-2 w-full rounded-xl px-3 py-3 text-sm font-semibold" style={{ background: 'var(--surface-2)' }} data-pick-skip onClick={() => setPicking({ what: 'sub', step: 'on', off: null })}>
                Nobody — we are a player short
              </button>
            )}
            {picking.step === 'on' && picking.off && (
              <button type="button" className="mt-2 w-full rounded-xl px-3 py-3 text-sm font-semibold" style={{ background: 'var(--surface-2)' }} data-pick-skip
                onClick={() => {
                  void doSub({ off: picking.off })
                  setPicking(null)
                }}>
                Nobody — play one short
              </button>
            )}
          </div>
        </Sheet>
      )}

      {picking?.what === 'level' && (
        <Sheet onClose={() => setPicking(null)}>
          <div data-board-sheet="level">
            <span className="eyebrow">Level at {board.score.ours}–{board.score.theirs}</span>
            <h2 className="display text-xl leading-tight">What now?</h2>
            <div className="mt-3 grid gap-1.5">
              <button type="button" className={bigRow} style={{ background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' }} data-level="full_time" onClick={() => { void b.act('full_time'); setPicking(null) }}>Full time — a draw</button>
              {!board.inExtra && <button type="button" className={bigRow} style={line} data-level="extra" onClick={() => { void b.act('period_end', { detail: { then: 'extra' } }); setPicking(null) }}>Extra time (2 × {board.extra_minutes} min)</button>}
              <button type="button" className={bigRow} style={line} data-level="pens" onClick={() => { void b.act('period_end', { detail: { then: 'pens' } }); setPicking(null) }}>Penalties</button>
            </div>
          </div>
        </Sheet>
      )}

      {picking?.what === 'shape' && (
        <Sheet onClose={() => setPicking(null)}>
          <div data-board-sheet="shape">
            <span className="eyebrow">{board.format}-a-side</span>
            <h2 className="display text-xl leading-tight">Shape</h2>
            <div className="mt-3 grid grid-cols-3 gap-1.5">
              {[...FORMATIONS[board.format], 'free'].map((f) => (
                <button key={f} type="button" aria-pressed={board.formation === f} className="rounded-xl border px-2 py-3.5 text-sm font-semibold tabular-nums" data-shape={f}
                  style={board.formation === f ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : line}
                  onClick={() => {
                    setPicking(null)
                    if (f === board.formation) return
                    // Free: everybody starts where the shape had them.
                    const placed: Placed[] = board.on.map((o) => (f === 'free' ? { p: o.p, slot: o.slot, x: o.x ?? slots[o.slot]?.x ?? 50, y: o.y ?? slots[o.slot]?.y ?? 50 } : { p: o.p, slot: o.slot }))
                    if (started) void b.act('formation', { detail: { formation: f, on: placed } })
                    else void b.saveSetup({ ...setup, formation: f, lineup: { on: placed, bench: board.bench } })
                  }}>
                  {f === 'free' ? 'Free' : f}
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-ink-3">Defence first, the keeper not counted. Free lets you put each player anywhere.</p>
          </div>
        </Sheet>
      )}

      {picking?.what === 'size' && (
        <Sheet onClose={() => setPicking(null)}>
          <div data-board-sheet="size">
            <h2 className="display text-xl leading-tight">Players a side</h2>
            <div className="mt-3 grid grid-cols-4 gap-1.5">
              {FORMATS.map((f) => (
                <button key={f} type="button" aria-pressed={board.format === f} className="rounded-xl border px-2 py-3.5 text-sm font-semibold" data-size={f}
                  style={board.format === f ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : line}
                  onClick={() => {
                    setPicking(null)
                    if (f === board.format) return
                    const keepOn = board.on.filter((o) => o.slot < f).map((o) => ({ p: o.p, slot: o.slot }))
                    const off = board.on.filter((o) => o.slot >= f).map((o) => o.p)
                    void b.saveSetup({ ...setup, format: f, formation: FORMATIONS[f][0], lineup: { on: keepOn, bench: [...off, ...board.bench] } })
                  }}>
                  {f}
                </button>
              ))}
            </div>
          </div>
        </Sheet>
      )}

      {picking?.what === 'clock' && (
        <Sheet onClose={() => setPicking(null)}>
          <div data-board-sheet="clock">
            <h2 className="display text-xl leading-tight">The clock</h2>
            <span className="eyebrow mt-3 block">Played in</span>
            <div className="mt-1 grid grid-cols-2 gap-1.5">
              {([2, 4] as const).map((n) => (
                <button key={n} type="button" aria-pressed={board.periods === n} className="rounded-xl border px-2 py-3 text-sm font-semibold" data-periods={n}
                  style={board.periods === n ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : line}
                  onClick={() => void b.saveSetup({ ...setup, periods: n, lineup: { on: board.on, bench: board.bench } })}>
                  {n === 2 ? 'Halves' : 'Quarters'}
                </button>
              ))}
            </div>
            <span className="eyebrow mt-3 block">Minutes each {board.periods === 2 ? 'half' : 'quarter'}</span>
            <div className="mt-1 grid grid-cols-5 gap-1.5">
              {[8, 10, 12, 15, 20, 25, 30, 35, 40, 45].map((n) => (
                <button key={n} type="button" aria-pressed={board.period_minutes === n} className="rounded-xl border px-1 py-3 text-sm font-semibold tabular-nums" data-period-minutes={n}
                  style={board.period_minutes === n ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : line}
                  onClick={() => void b.saveSetup({ ...setup, period_minutes: n, lineup: { on: board.on, bench: board.bench } })}>
                  {n}
                </button>
              ))}
            </div>
            <span className="eyebrow mt-3 block">Extra time, each half (if it comes to it)</span>
            <div className="mt-1 grid grid-cols-5 gap-1.5">
              {[3, 5, 10, 15].map((n) => (
                <button key={n} type="button" aria-pressed={board.extra_minutes === n} className="rounded-xl border px-1 py-3 text-sm font-semibold tabular-nums" data-extra-minutes={n}
                  style={board.extra_minutes === n ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : line}
                  onClick={() => void b.saveSetup({ ...setup, extra_minutes: n, lineup: { on: board.on, bench: board.bench } })}>
                  {n}
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-ink-3">The clock runs past the end of a period until you blow the whistle: that is added time.</p>
            <button type="button" className="btn mt-3 w-full" onClick={() => setPicking(null)}>Done</button>
          </div>
        </Sheet>
      )}

      {picking?.what === 'squad' && (
        <Sheet onClose={() => setPicking(null)}>
          <div data-board-sheet="squad">
            <h2 className="display text-xl leading-tight">Who is here today?</h2>
            <p className="mt-1 text-sm text-ink-2">Only today&apos;s squad is timed. Somebody who arrives late can still come on.</p>
            <ul className="mt-3 grid gap-1">
              {players.map((p) => {
                const here = inSquad.has(p.id)
                return (
                  <li key={p.id}>
                    <button type="button" aria-pressed={here} className="flex w-full items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm" style={line} data-squad={p.id}
                      onClick={() => {
                        const on = board.on.filter((o) => o.p !== p.id)
                        const bench = here ? board.bench.filter((x) => x !== p.id) : [...board.bench, p.id]
                        void b.saveSetup({ ...setup, lineup: { on, bench } })
                      }}>
                      <span className="grid h-5 w-5 flex-none place-items-center rounded-md border text-xs font-bold" style={here ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : line} aria-hidden>{here ? '✓' : ''}</span>
                      <span className="min-w-0 flex-1 truncate">{p.number != null && <span className="tabular-nums text-ink-3">{p.number} </span>}{p.name}</span>
                      {p.rsvp === 'no' && <span className="flex-none text-xs text-ink-3">said no</span>}
                    </button>
                  </li>
                )
              })}
            </ul>
            <button type="button" className="btn mt-3 w-full" onClick={() => setPicking(null)}>Done</button>
          </div>
        </Sheet>
      )}

      {picking?.what === 'timeline' && (
        <Sheet onClose={() => setPicking(null)}>
          <div data-board-sheet="timeline">
            <span className="eyebrow">{server.event.team ?? 'Us'} v {opponent}</span>
            <h2 className="display text-xl leading-tight">Timeline</h2>
            {board.timeline.length === 0 ? <p className="mt-3 text-sm text-ink-2">Nothing yet.</p> : (
              <ol className="mt-3 flex flex-col gap-1.5 text-sm" data-board-timeline>
                {[...board.timeline].reverse().map((e) => (
                  <li key={e.id} className="flex items-start gap-2" data-row={e.kind} style={e.waiting ? { opacity: 0.7 } : undefined}>
                    <span className="w-11 flex-none text-right text-xs tabular-nums text-ink-3">{e.minute != null ? `${e.minute}${e.stoppage ? `+${e.stoppage}` : ''}'` : ''}</span>
                    <span className="min-w-0 flex-1">{describe(e, label, opponent)}{e.waiting && <span className="block text-xs text-ink-3">waiting for signal</span>}</span>
                  </li>
                ))}
              </ol>
            )}
            <p className="mt-3 text-xs text-ink-3">Names are for the squad. The card you share has none.</p>
          </div>
        </Sheet>
      )}

      {picking?.what === 'minutes' && MinutesList && (
        <Sheet onClose={() => setPicking(null)}>
          <MinutesList eventId={eventId} board={board} players={players} finished={finished} />
        </Sheet>
      )}

      {picking?.what === 'more' && (
        <Sheet onClose={() => setPicking(null)}>
          <div className="grid gap-1.5" data-board-sheet="more">
            <h2 className="display text-xl leading-tight">More</h2>
            {live && board.phase !== 'shootout' && board.phase !== 'break' && (
              <button type="button" className={bigRow} style={line} data-more="pause" onClick={() => { void b.act(board.phase === 'paused' ? 'resume' : 'pause'); setPicking(null) }}>
                {board.phase === 'paused' ? 'Start the clock again' : 'Stop the clock'}
              </button>
            )}
            {live && <button type="button" className={bigRow} style={line} data-more="note" onClick={() => setPicking({ what: 'note' })}>A word to the squad&apos;s chat</button>}
            {live && board.phase !== 'shootout' && !endsGame && (
              <button type="button" className={bigRow} style={line} data-more="full_time" onClick={() => { setPicking(null); if (level && shown) setPicking({ what: 'level' }); else void b.act('full_time') }}>End the game now</button>
            )}
            <button type="button" className={bigRow} style={line} data-more="timeline" onClick={() => setPicking({ what: 'timeline' })}>Timeline</button>
            <Link href={`/calendar/${eventId}`} className={`${bigRow} text-center`} style={line}>Back to the game</Link>
          </div>
        </Sheet>
      )}

      {picking?.what === 'note' && (
        <Sheet onClose={() => setPicking(null)}>
          <div data-board-sheet="note">
            <label className="eyebrow" htmlFor="board-note">From the sideline</label>
            <textarea id="board-note" value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="Great spell of pressure." className="mt-2 w-full rounded-lg border px-2 py-1.5 text-sm" style={line} />
            <button type="button" className="btn mt-3 w-full" disabled={!note.trim()} onClick={() => { void b.act('note', { note: note.trim() }); setNote(''); setPicking(null) }}>Post it</button>
          </div>
        </Sheet>
      )}
    </div>
  )
}

const clamp = (n: number) => Math.max(6, Math.min(94, Math.round(n * 10) / 10))
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1) + (/[.!?]$/.test(s) ? '' : '.')

function StripButton({ children, onClick, mark }: { children: React.ReactNode; onClick: () => void; mark: string }) {
  return (
    <button type="button" onClick={onClick} className="min-w-fit rounded-full border px-3 py-2 text-xs font-semibold" style={{ borderColor: 'var(--line)', background: 'var(--surface)' }} data-strip={mark}>
      {children}
    </button>
  )
}

function Chip({ id, name, number, where, selected, hot, badge, under, yellow, dim, onTap, dragProps }: {
  id: string; name: string; number: number | string | null; where: 'on' | 'bench'; selected: boolean; hot: boolean
  badge: string | null; under?: string | null; yellow: boolean; dim?: boolean
  onTap: () => void; dragProps: Record<string, unknown>
}) {
  const ring = selected ? 'var(--brand)' : hot ? 'var(--accent)' : 'transparent'
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); onTap() }} {...dragProps}
      data-chip={id} data-where={where} data-drop={`player:${id}`} data-hot={hot ? '' : undefined} aria-pressed={selected}
      aria-label={`${typeof number === 'number' ? `${number} ` : ''}${name}, ${where === 'on' ? 'on the pitch' : 'on the bench'}${badge ? `, ${badge.replace("'", '')} minutes` : ''}${hot ? ', longest on' : ''}`}
      className="flex w-[3.9rem] select-none flex-col items-center rounded-xl" style={{ touchAction: 'none', opacity: dim ? 0.35 : 1 }}>
      <span className="relative grid h-11 w-11 place-items-center rounded-full text-sm font-bold tabular-nums"
        style={{
          background: selected ? 'var(--brand)' : 'var(--surface)', color: selected ? 'var(--brand-ink)' : 'var(--ink)',
          boxShadow: `0 0 0 3px ${ring}, 0 1px 2px #0000002e`,
        }}>
        {number ?? name[0]}
        {badge && (
          <span className="absolute -right-2 -top-1.5 rounded-full px-1 text-[0.625rem] font-bold leading-4 tabular-nums"
            style={hot ? { background: 'var(--accent)', color: 'var(--accent-ink)' } : { background: 'var(--ink)', color: 'var(--surface)' }} data-chip-minutes>{badge}</span>
        )}
        {yellow && <span className="absolute -bottom-0.5 -left-1 h-3.5 w-2.5 rounded-[2px] border" style={{ background: 'var(--card-yellow)', borderColor: 'var(--surface)' }} aria-hidden />}
      </span>
      <span className="mt-0.5 block w-full truncate text-center text-[0.6875rem] font-semibold leading-tight" style={where === 'on' ? { color: 'var(--pitch-ink)' } : undefined}>{name}</span>
      {under && <span className="block w-full truncate text-center text-[0.625rem] leading-tight text-ink-3">{under}</span>}
    </button>
  )
}

function PitchLines() {
  const c = 'var(--pitch-line)'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 opacity-50">
      <div className="absolute inset-x-0 top-1/2 border-t" style={{ borderColor: c }} />
      <div className="absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full border" style={{ borderColor: c }} />
      <div className="absolute bottom-0 left-1/2 h-[13%] w-[46%] -translate-x-1/2 border border-b-0" style={{ borderColor: c }} />
      <div className="absolute left-1/2 top-0 h-[13%] w-[46%] -translate-x-1/2 border border-t-0" style={{ borderColor: c }} />
    </div>
  )
}

function CopyLink({ path }: { path: string }) {
  const [done, setDone] = useState(false)
  return (
    <button type="button" className="mt-2 w-full rounded-xl border px-4 py-2.5 text-sm font-semibold" style={{ borderColor: 'var(--line)', color: 'var(--brand-text)' }} data-copy-link
      onClick={async () => {
        const url = `${window.location.origin}${path}`
        try {
          if (navigator.share) await navigator.share({ url, title: 'The game, minute by minute' })
          else await navigator.clipboard.writeText(url)
          setDone(true)
        } catch { /* closed the share sheet */ }
      }}>
      {done ? 'Link ready — only the squad can open it' : 'A link for the squad (with names)'}
    </button>
  )
}

/** The side before kick-off: the team sheet's starters when there is one, else the squad in number order. */
function autoFill(setup: Setup, players: BoardPlayer[], sheet: { player_id: string; role: string }[]): Setup {
  const starters = sheet.filter((s) => s.role === 'starting').map((s) => s.player_id)
  const out = new Set(sheet.filter((s) => s.role === 'out').map((s) => s.player_id))
  const here = players.filter((p) => !out.has(p.id) && p.rsvp !== 'no')
  const order = starters.length
    ? [...starters, ...here.map((p) => p.id).filter((id) => !starters.includes(id))]
    : [...here].sort((a, b) => (a.rsvp === 'yes' ? 0 : 1) - (b.rsvp === 'yes' ? 0 : 1) || (a.number ?? 999) - (b.number ?? 999) || a.name.localeCompare(b.name)).map((p) => p.id)
  return { ...setup, lineup: { on: order.slice(0, setup.format).map((p, slot) => ({ p, slot })), bench: order.slice(setup.format) } }
}

/** One row of the game in words, for the squad's own eyes (names). */
export function describe(e: BoardEvent, label: (id: string | null | undefined) => string, opponent: string): string {
  const d = e.detail ?? {}
  const them = d.side === 'them'
  switch (e.kind) {
    case 'kick_off': return 'Kick-off'
    case 'half_time': return 'Half time'
    case 'full_time': return 'Full time'
    case 'period_start': return (e.period ?? 0) > 0 ? `Period ${e.period} under way` : 'Under way'
    case 'period_end': return d.then === 'pens' ? 'To penalties' : d.then === 'extra' ? 'To extra time' : 'End of the period'
    case 'pause': return 'Clock stopped'
    case 'resume': return 'Clock running'
    case 'goal_for': return d.own_goal ? 'Goal (their own goal)' : `Goal${e.player ? ` · ${label(e.player)}` : ''}${e.assist ? `, assist ${label(e.assist)}` : ''}`
    case 'goal_against': return `${opponent} score`
    case 'yellow': case 'red': case 'blue':
      return `${e.kind[0].toUpperCase() + e.kind.slice(1)} card · ${them ? opponent : e.player ? label(e.player) : 'ours'}`
    case 'sub': {
      const on = typeof d.on === 'string' ? label(d.on) : null
      const off = typeof d.off === 'string' ? label(d.off) : null
      return on && off ? `${on} on for ${off}` : on ? `${on} on` : off ? `${off} off` : 'Substitution'
    }
    case 'swap': return 'Positions swapped'
    case 'formation': return `Shape: ${d.formation === 'free' ? 'free' : String(d.formation ?? '')}`
    case 'pen_for': return `Penalty: we ${d.scored ? 'scored' : 'missed'}`
    case 'pen_against': return `Penalty: they ${d.scored ? 'scored' : 'missed'}`
    case 'note': return e.note ?? 'A word'
    default: return e.kind
  }
}

export function BoardSkeleton() {
  return (
    <div className="mx-auto w-full max-w-md" data-skeleton>
      <div className="h-[5.5rem]" style={{ background: 'var(--bar)' }} />
      <div className="p-3">
        <div className="h-8 w-48 animate-pulse rounded-full" style={{ background: 'var(--surface-2)' }} />
        <div className="mt-2 animate-pulse rounded-2xl" style={{ height: 'min(46dvh, 23.5rem)', background: 'var(--surface-2)' }} />
        <div className="mt-3 h-24 animate-pulse rounded-xl" style={{ background: 'var(--surface-2)' }} />
      </div>
    </div>
  )
}
