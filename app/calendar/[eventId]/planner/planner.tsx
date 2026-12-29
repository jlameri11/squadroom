'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { Sheet } from '@/components/sheet'
import { Chip, PitchLines } from '@/components/match-board/pitch'
import { FORMATIONS, FORMATS, slotsFor } from '@/lib/match-board/derive'
import { gameDayShort } from '@/lib/time'

/**
 * The line-up planner (hiro item 27; Joey, 20 Dec 2026).
 *
 * For the squad's coach or manager, days before the game: the same pitch the
 * match board uses (the shapes and the spots are one list,
 * lib/match-board/derive.ts), with everybody who said Going already on it.
 * Players move by dragging or by two taps into the side, onto the bench or
 * out of it. Each player's private status is in view while picking — a
 * family's answer, a suspension with the games left, a head knock, a ban,
 * PlayFootball pending — and their minutes so far this season, so fair play
 * is not a thing remembered.
 *
 * PRIVATE until published: the database keeps a plan where no family, no
 * other club and no browser can read it (0459). A not-selected player's
 * reason and note stay with the staff for good.
 *
 * Publish is one button and one sheet: who is told, and how, is the coach's
 * choice for this game (0460).
 */
type Status = {
  rsvp?: string
  rsvp_note?: string
  suspended?: { games_left: number; reason: string; scope: string; where?: string | null }
  head?: { occurred_on: string; status: string; until: string | null }
  banned?: string
  pending?: boolean
  refusal?: string
}
type PlannerPlayer = {
  id: string; name: string; first: string; number: number | null; status: Status
  minutes: { minutes: number; available: number; share: number | null; games: number } | null
}
/** `x` / `y` (0–100): where a player stands when the shape is free placement. */
type On = { p: string; slot: number; pos?: string; x?: number; y?: number }
type Why = { reason: string | null; note: string | null }
type ServerPlan = {
  id: string; name: string; format: number; formation: string; note: string | null
  lineup: { on: On[]; bench: string[] }
  published_at: string | null; updated_at: string
  told: { squad: string; not_selected: string; suspended: string } | null
  not_selected: { player: string; reason: string | null; note: string | null }[]
}
export type PlannerData = {
  event: { id: string; title: string; opponent: string | null; starts_at: string; team_id: string; team: string | null; academy_id: string; in_competition: boolean; cancelled: boolean }
  timezone: string
  defaults: { format: number; formation: string }
  board: boolean
  started: boolean
  sheet_published_at: string | null
  plans: ServerPlan[]
  players: PlannerPlayer[]
  season_games: number | null
  least: string[]
  notes: { player: string; kind: string; body: string; sent_at: string }[]
  lines: { not_selected: string; unavailable: string }
}
type Draft = { id: string | null; name: string; format: number; formation: string; on: On[]; bench: string[]; why: Record<string, Why>; publishedAt: string | null }

export const REASONS: [string, string][] = [
  ['rotation', 'Their turn to sit out'],
  ['coach', "Coach's decision"],
  ['not_available', 'Not available'],
  ['injured', 'Injured'],
  ['suspended', 'Suspended'],
  ['stand_down', 'Head knock, standing down'],
  ['pending', 'PlayFootball pending'],
  ['other', 'Something else'],
]
const line = { borderColor: 'var(--line)' }
const shapeFor = (format: number, formation: string) => (formation === 'free' || FORMATIONS[format]?.includes(formation) ? formation : FORMATIONS[format][0])
const clampPct = (n: number) => Math.max(4, Math.min(96, Math.round(n)))
const dayOf = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })

/** A player's private status in a few words, for the staff's eyes. */
export function statusWords(s: Status): { text: string; tone: 'no' | 'warn' | 'plain' }[] {
  const out: { text: string; tone: 'no' | 'warn' | 'plain' }[] = []
  if (s.head) out.push({ text: s.head.until ? `Stand-down until ${dayOf(s.head.until)}` : 'Concussion, not cleared', tone: 'no' })
  if (s.suspended) out.push({ text: `Suspended, ${s.suspended.games_left} ${s.suspended.games_left === 1 ? 'game' : 'games'} left`, tone: 'no' })
  if (s.banned) out.push({ text: s.banned.charAt(0).toUpperCase() + s.banned.slice(1), tone: 'no' })
  if (s.pending) out.push({ text: 'PlayFootball pending', tone: 'warn' })
  if (s.rsvp === 'no') out.push({ text: s.rsvp_note ? `Not available: ${s.rsvp_note}` : 'Not available', tone: 'warn' })
  else if (s.rsvp === 'maybe') out.push({ text: 'Maybe', tone: 'warn' })
  else if (!s.rsvp) out.push({ text: 'No answer yet', tone: 'plain' })
  return out
}

/** The first draft: everybody who said Going, in number order, onto the pitch and then the bench. */
function fromAvailability(d: PlannerData): Draft {
  const format = d.defaults.format
  const formation = shapeFor(format, d.defaults.formation)
  const slots = slotsFor(format, formation)
  const going = d.players
    .filter((p) => p.status.rsvp === 'yes' && !p.status.refusal)
    .sort((a, b) => (a.number ?? 999) - (b.number ?? 999) || a.name.localeCompare(b.name))
    .map((p) => p.id)
  return {
    id: null, name: 'Plan 1', format, formation, publishedAt: null, why: {},
    on: going.slice(0, format).map((p, slot) => ({ p, slot, pos: slots[slot]?.label })),
    bench: going.slice(format),
  }
}
function fromServer(p: ServerPlan): Draft {
  const formation = shapeFor(p.format, p.formation)
  const slots = slotsFor(p.format, formation)
  return {
    id: p.id, name: p.name, format: p.format, formation, publishedAt: p.published_at,
    on: p.lineup.on.map((o) => (formation === 'free' ? { p: o.p, slot: o.slot, x: o.x ?? slots[o.slot]?.x ?? 50, y: o.y ?? slots[o.slot]?.y ?? 50 } : { p: o.p, slot: o.slot, pos: slots[o.slot]?.label })),
    bench: [...p.lineup.bench],
    why: Object.fromEntries(p.not_selected.map((n) => [n.player, { reason: n.reason, note: n.note }])),
  }
}

type Picking =
  | { what: 'publish' }
  | { what: 'shape' }
  | { what: 'size' }
  | { what: 'why'; player: string }
  | { what: 'squad' }
  | { what: 'plans' }

export function Planner({ eventId, initial }: { eventId: string; initial: PlannerData }) {
  const [data, setData] = useState(initial)
  const [draft, setDraft] = useState<Draft>(() => {
    const p = initial.plans.find((x) => x.published_at) ?? initial.plans[initial.plans.length - 1]
    return p ? fromServer(p) : fromAvailability(initial)
  })
  const [dirty, setDirty] = useState(() => initial.plans.length === 0)
  const [selected, setSelected] = useState<string | null>(null)
  const [picking, setPicking] = useState<Picking | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ sheet: string; told: { selected: number; not_selected: number; unavailable: number }; board: boolean } | null>(null)
  const [ghost, setGhost] = useState<{ id: string; x: number; y: number } | null>(null)
  const drag = useRef<{ id: string; x: number; y: number; moving: boolean } | null>(null)
  const dragged = useRef(false)
  const draftRef = useRef(draft)
  const saving = useRef<Promise<string | null> | null>(null)
  useEffect(() => {
    draftRef.current = draft
  }, [draft])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3200)
    return () => clearTimeout(t)
  }, [toast])

  const players = data.players
  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players])
  const label = useCallback((id: string) => {
    const p = byId.get(id)
    if (!p) return 'Player'
    const twins = players.filter((x) => x.first === p.first).length > 1
    const last = p.name.trim().split(' ').slice(-1)[0] ?? ''
    return twins && last && last !== p.first ? `${p.first} ${last[0]}` : p.first
  }, [byId, players])
  const numberOf = (id: string): number | string | null => {
    const p = byId.get(id)
    if (!p) return null
    if (p.number != null) return p.number
    const parts = p.name.trim().split(/\s+/)
    return ((p.first[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || null
  }
  const slots = slotsFor(draft.format, draft.formation)
  const inSide = new Set([...draft.on.map((o) => o.p), ...draft.bench])
  const out = players.filter((p) => !inSide.has(p.id))
  const markOf = (id: string): 'no' | 'maybe' | null => {
    const s = byId.get(id)?.status
    if (!s) return null
    return s.rsvp === 'no' ? 'no' : s.rsvp === 'yes' ? null : 'maybe'
  }
  const minutesOf = (id: string) => {
    const m = byId.get(id)?.minutes
    return m && m.available > 0 ? `${m.minutes}'` : null
  }

  // ------------------------------------------------------------ saving a draft
  const persist = useCallback(async (): Promise<string | null> => {
    const d = draftRef.current
    const { data: res, error } = await createClient().rpc('save_lineup_plan' as never, {
      p_event: eventId, p_plan: d.id,
      p_data: {
        name: d.name, format: d.format, formation: d.formation,
        lineup: { on: d.on, bench: d.bench },
        not_selected: Object.entries(d.why).map(([player, w]) => ({ player, reason: w.reason, note: w.note })),
      },
    } as never)
    if (error) {
      setError(error.message.length > 160 ? "That didn't save. Try again." : sentence(error.message))
      return null
    }
    const plan = (res as unknown as { plan: ServerPlan }).plan
    setError(null)
    setData((was) => ({ ...was, plans: was.plans.some((p) => p.id === plan.id) ? was.plans.map((p) => (p.id === plan.id ? plan : p)) : [...was.plans, plan] }))
    if (draftRef.current.id == null) {
      draftRef.current = { ...draftRef.current, id: plan.id }
      setDraft((was) => (was.id == null ? { ...was, id: plan.id } : was))
    }
    return plan.id
  }, [eventId])
  const save = useCallback(async () => {
    // One save at a time: the next waits for the one in the air.
    const prev = saving.current
    const run = (async () => {
      if (prev) await prev
      return await persist()
    })()
    saving.current = run
    const id = await run
    if (saving.current === run) saving.current = null
    return id
  }, [persist])
  useEffect(() => {
    if (!dirty) return
    const t = setTimeout(() => {
      setDirty(false)
      void save()
    }, 700)
    return () => clearTimeout(t)
  }, [dirty, draft, save])
  const change = (next: Draft) => {
    setDraft(next)
    setDirty(true)
    setDone(null)
  }

  const setWhy = (id: string, next: Why) => change({ ...draft, why: { ...draft.why, [id]: next } })

  // ------------------------------------------------------------ moving players
  const where = (id: string): 'on' | 'bench' | 'out' => (draft.on.some((o) => o.p === id) ? 'on' : draft.bench.includes(id) ? 'bench' : 'out')
  const refuse = (id: string) => {
    const why = byId.get(id)?.status.refusal
    if (why) setToast(sentence(why))
    return Boolean(why)
  }
  const free = draft.formation === 'free'
  /** A player in a spot: its role in a named shape, its place on the pitch in free placement. */
  const seat = (pl: string, slot: number, at?: { x: number; y: number }): On =>
    free ? { p: pl, slot, x: at?.x ?? slots[slot]?.x ?? 50, y: at?.y ?? slots[slot]?.y ?? 50 } : { p: pl, slot, pos: slots[slot]?.label }
  function move(source: string, target: { player?: string; slot?: number; zone?: 'bench' | 'out'; x?: number; y?: number }) {
    setSelected(null)
    if (source === target.player) return
    const from = where(source)
    let on = draft.on
    let bench = draft.bench
    if (target.player) {
      const to = where(target.player)
      if (from === to && from !== 'on') return
      // Each takes the other's place.
      if ((to !== 'out' && refuse(source)) || (from !== 'out' && refuse(target.player))) return
      const a = on.find((o) => o.p === source)
      const b = on.find((o) => o.p === target.player)
      on = on.filter((o) => o.p !== source && o.p !== target.player)
      bench = bench.map((x) => (x === source ? target.player! : x === target.player ? source : x))
      if (a) on = [...on, seat(target.player, a.slot, a.x != null && a.y != null ? { x: a.x, y: a.y } : undefined)]
      if (b) on = [...on, seat(source, b.slot, b.x != null && b.y != null ? { x: b.x, y: b.y } : undefined)]
      if (from === 'out' && to === 'on') bench = bench.filter((x) => x !== target.player)
      if (to === 'out' && from === 'on') bench = bench.filter((x) => x !== source)
    } else if (target.slot != null) {
      if (from !== 'on' && refuse(source)) return
      if (from !== 'on' && on.length >= draft.format) return setToast(`The pitch is full (${draft.format}). Tap who comes off.`)
      on = [...on.filter((o) => o.p !== source), seat(source, target.slot)]
      bench = bench.filter((x) => x !== source)
    } else if (target.x != null && target.y != null) {
      // Free placement: anywhere on the pitch.
      const mine = on.find((o) => o.p === source)
      if (!mine && refuse(source)) return
      if (!mine && on.length >= draft.format) return setToast(`The pitch is full (${draft.format}). Tap who comes off.`)
      const slot = mine?.slot ?? Array.from({ length: draft.format }, (_, i) => i).find((i) => !on.some((o) => o.slot === i)) ?? on.length
      on = [...on.filter((o) => o.p !== source), seat(source, slot, { x: target.x, y: target.y })]
      bench = bench.filter((x) => x !== source)
    } else if (target.zone === 'bench') {
      if (from === 'bench') return
      if (from === 'out' && refuse(source)) return
      on = on.filter((o) => o.p !== source)
      bench = [...bench, source]
    } else if (target.zone === 'out') {
      if (from === 'out') return
      on = on.filter((o) => o.p !== source)
      bench = bench.filter((x) => x !== source)
    }
    const why = { ...draft.why }
    for (const id of [...on.map((o) => o.p), ...bench]) delete why[id]
    change({ ...draft, on, bench, why })
  }
  function tapPlayer(id: string) {
    if (dragged.current) return
    if (!selected) return setSelected(id)
    if (selected === id) return setSelected(null)
    move(selected, { player: id })
  }
  const down = (e: ReactPointerEvent, id: string) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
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
    dragged.current = true
    setTimeout(() => { dragged.current = false }, 60)
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-drop]') as HTMLElement | null
    const drop = hit?.dataset.drop ?? ''
    if (drop.startsWith('player:')) move(d.id, { player: drop.slice(7) })
    else if (drop.startsWith('slot:')) move(d.id, { slot: Number(drop.slice(5)) })
    else if (drop === 'bench' || drop === 'out') move(d.id, { zone: drop })
    else if (free && hit?.dataset.drop === 'pitch') {
      const r = hit.getBoundingClientRect()
      move(d.id, { x: clampPct(((e.clientX - r.left) / r.width) * 100), y: clampPct(((e.clientY - r.top) / r.height) * 100) })
    }
  }
  const dragProps = (id: string) => ({
    onPointerDown: (e: ReactPointerEvent) => down(e, id),
    onPointerMove: moveDrag,
    onPointerUp: up,
    onPointerCancel: () => { drag.current = null; setGhost(null) },
  })

  function fill() {
    const order = players
      .filter((p) => !p.status.refusal && p.status.rsvp !== 'no')
      .sort((a, b) => (a.status.rsvp === 'yes' ? 0 : 1) - (b.status.rsvp === 'yes' ? 0 : 1) || (a.number ?? 999) - (b.number ?? 999) || a.name.localeCompare(b.name))
      .map((p) => p.id)
    change({ ...draft, on: order.slice(0, draft.format).map((p, slot) => seat(p, slot)), bench: order.slice(draft.format), why: {} })
  }

  // ------------------------------------------------------------ plans
  function openPlan(p: ServerPlan) {
    const next = fromServer(p)
    draftRef.current = next
    setDraft(next)
    setDirty(false)
    setDone(null)
    setPicking(null)
  }
  function copyPlan() {
    change({ ...draft, id: null, name: `Plan ${data.plans.length + 1}`, publishedAt: null })
    setPicking(null)
  }
  async function removePlan(id: string) {
    setBusy(true)
    const { error } = await createClient().rpc('delete_lineup_plan' as never, { p_plan: id } as never)
    setBusy(false)
    if (error) return setError(sentence(error.message))
    const rest = data.plans.filter((p) => p.id !== id)
    setData({ ...data, plans: rest })
    if (draft.id === id) {
      const next = rest[rest.length - 1]
      if (next) openPlan(next)
      else change(fromAvailability(data))
    }
  }

  // ------------------------------------------------------------ publishing
  const suspendedOut = out.filter((p) => p.status.suspended)
  const tellable = out.filter((p) => !p.status.suspended && !p.status.head && !p.status.banned && p.status.rsvp !== 'no')
  const [squad, setSquad] = useState<'tell' | 'show' | 'private'>('tell')
  const [tellOut, setTellOut] = useState<'tell' | 'silent'>('silent')
  const [tellSusp, setTellSusp] = useState<'tell' | 'silent'>('silent')
  const [words, setWords] = useState(initial.lines.not_selected)
  const [shared, setShared] = useState<Record<string, string>>({})

  async function publish() {
    setBusy(true)
    setError(null)
    setDirty(false)
    const id = await save()
    if (!id) return setBusy(false)
    const { data: res, error } = await createClient().rpc('publish_lineup_plan' as never, {
      p_plan: id,
      p_options: { squad, not_selected: tellOut, suspended: tellSusp, line: words, shared },
    } as never)
    setBusy(false)
    if (error) return setError(error.message.length > 160 ? "That didn't publish. Try again." : sentence(error.message))
    const r = res as unknown as { sheet: string; told: { selected: number; not_selected: number; unavailable: number }; board: boolean }
    setDone(r)
    setPicking(null)
    const now = new Date().toISOString()
    setDraft((was) => ({ ...was, publishedAt: now }))
    setData((was) => ({ ...was, plans: was.plans.map((p) => ({ ...p, published_at: p.id === id ? now : null })) }))
  }
  async function takeBack() {
    setBusy(true)
    const { error } = await createClient().rpc('unpublish_lineup_plan' as never, { p_event: eventId } as never)
    setBusy(false)
    if (error) return setError(sentence(error.message))
    setDone(null)
    setPicking(null)
    setDraft((was) => ({ ...was, publishedAt: null }))
    setData((was) => ({ ...was, plans: was.plans.map((p) => ({ ...p, published_at: null })) }))
    setToast('Taken back. Only staff can see it again.')
  }

  const opponent = data.event.opponent ?? 'Opposition'
  const count = draft.on.length + draft.bench.length
  const pill = (tone: 'no' | 'warn' | 'plain') =>
    tone === 'no' ? { background: 'var(--no-bg)', color: 'var(--no)' } : tone === 'warn' ? { background: 'var(--surface-2)', color: 'var(--ink)' } : { background: 'var(--surface-2)', color: 'var(--ink-2)' }
  const radio = (on: boolean) => (on ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : line)

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col" data-planner data-plan={draft.id ?? 'new'} data-published={draft.publishedAt ? '' : undefined}>
      <header data-app-bar className="sticky top-0 z-20 px-3 pb-2.5 pt-2.5" style={{ background: 'var(--bar)', color: 'var(--bar-ink)', borderBottom: '1px solid var(--bar-line)' }}>
        <div className="flex items-center gap-2">
          <Link href={`/calendar/${eventId}`} aria-label="Back to the game" className="grid h-9 w-9 flex-none place-items-center rounded-[10px] text-xl" style={{ background: 'color-mix(in srgb, currentColor 16%, transparent)' }}>‹</Link>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold" data-planner-title>Line-up · {data.event.team ?? 'Us'} v {opponent}</p>
            <p className="truncate text-xs opacity-75">{gameDayShort(data.event.starts_at, data.timezone)} · <span data-planner-state>{draft.publishedAt ? (dirty ? 'Published, with changes not yet published' : 'Published') : 'Draft. Only staff can see it'}</span></p>
          </div>
          <button type="button" onClick={() => setPicking({ what: 'publish' })} disabled={count === 0 || data.event.cancelled}
            className="min-w-fit flex-none rounded-[10px] px-3.5 py-2.5 text-sm font-bold disabled:opacity-50" style={{ background: 'var(--bar-ink)', color: 'var(--bar)' }} data-publish-open>
            Publish
          </button>
        </div>
      </header>

      <div className="flex-1 px-3 pb-6 pt-2.5">
        {done && (
          <section className="card mb-2.5 p-3.5" data-published-card role="status">
            <span className="eyebrow">Published</span>
            <p className="mt-0.5 text-sm">
              {done.sheet === 'private' ? 'Kept private: only staff can see the side.' : done.told.selected > 0 ? 'The squad can see the side, and the selected families were told.' : 'The squad can see the side. Nobody was sent anything.'}
              {done.told.not_selected > 0 && ` ${done.told.not_selected} not-selected ${done.told.not_selected === 1 ? 'family was' : 'families were'} told privately.`}
              {done.told.unavailable > 0 && ` ${done.told.unavailable} ${done.told.unavailable === 1 ? 'family was' : 'families were'} told their child is unavailable.`}
            </p>
            {done.board && <Link href={`/calendar/${eventId}/board`} className="mt-2 inline-block text-sm font-semibold underline underline-offset-4" data-to-board>The match board opens with this side →</Link>}
          </section>
        )}
        {error && <p className="mb-2 rounded-xl px-3 py-2.5 text-sm" role="alert" style={{ background: 'var(--no-bg)', color: 'var(--no)' }} data-planner-error>{error}</p>}

        <div className="mb-2 flex flex-wrap gap-1.5" data-planner-strip>
          <Strip onClick={() => setPicking({ what: 'plans' })} mark="plans">{draft.name}{data.plans.length > 1 ? ` · ${data.plans.length} plans` : ''}</Strip>
          <Strip onClick={() => setPicking({ what: 'size' })} mark="size">{draft.format}-a-side</Strip>
          <Strip onClick={() => setPicking({ what: 'shape' })} mark="shape">{free ? 'Free' : draft.formation}</Strip>
          <Strip onClick={() => setPicking({ what: 'squad' })} mark="squad">Squad {count} of {players.length}</Strip>
        </div>

        {/* The pitch the match board uses: our goal at the bottom. */}
        <div data-pitch data-formation={draft.formation} data-drop={free ? 'pitch' : undefined}
          onClick={(e) => {
            // Free placement: a selected player goes where the pitch is tapped.
            if (!free || !selected || dragged.current || e.target !== e.currentTarget) return
            const r = e.currentTarget.getBoundingClientRect()
            move(selected, { x: clampPct(((e.clientX - r.left) / r.width) * 100), y: clampPct(((e.clientY - r.top) / r.height) * 100) })
          }}
          className="relative w-full overflow-hidden rounded-2xl border" style={{ height: 'min(42dvh, 23.5rem)', minHeight: '17rem', background: 'var(--pitch)', borderColor: 'var(--pitch-line)' }}>
          <PitchLines />
          {slots.map((s, i) => {
            if (draft.on.some((o) => o.slot === i)) return null
            return (
              <button key={`slot-${i}`} type="button" onClick={() => { if (!dragged.current && selected) move(selected, { slot: i }) }} data-drop={`slot:${i}`} data-slot={i}
                aria-label={`Empty spot, ${s.label}`} className="absolute grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-dashed text-[0.6875rem] font-semibold"
                style={{ left: `${s.x}%`, top: `${s.y}%`, borderColor: selected ? 'var(--pitch-ink)' : 'var(--pitch-line)', color: 'var(--pitch-line)' }}>
                {s.label}
              </button>
            )
          })}
          {draft.on.map((o) => {
            const at = free && o.x != null && o.y != null ? { x: o.x, y: o.y } : slots[o.slot] ?? { x: 50, y: 50 }
            return (
              <div key={o.p} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${at.x}%`, top: `${at.y}%` }} data-placed={o.p}>
                <Chip id={o.p} name={label(o.p)} number={numberOf(o.p)} where="on" selected={selected === o.p} hot={data.least.includes(o.p)}
                  badge={minutesOf(o.p)} yellow={false} mark={markOf(o.p)} onTap={() => tapPlayer(o.p)} dragProps={dragProps(o.p)} dim={ghost?.id === o.p} />
              </div>
            )
          })}
          {draft.on.length === 0 && (
            <div className="absolute inset-x-6 top-1/2 -translate-y-1/2 text-center">
              <p className="text-sm font-semibold" style={{ color: 'var(--pitch-ink)' }}>Nobody on the pitch yet</p>
              <button type="button" onClick={fill} className="mt-2 rounded-full px-4 py-2 text-sm font-semibold" style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }} data-fill>Fill from who is available</button>
            </div>
          )}
        </div>
        <p className="mt-1.5 text-center text-xs text-ink-3" aria-live="polite" data-planner-hint>
          {toast ?? (selected ? `${label(selected)}: tap a spot, a player, the bench or Not selected.` : 'Tap a player, then where they go. Or drag.')}
        </p>
        {data.season_games != null && data.season_games > 0 && (
          <p className="mt-0.5 text-center text-xs text-ink-3" data-minutes-key>The number on a chip is minutes this season. An orange ring: had least so far.</p>
        )}

        <section className="mt-2" data-bench data-drop="bench">
          <div className="sect">
            <button type="button" className="eyebrow tap" onClick={() => selected && move(selected, { zone: 'bench' })} data-zone="bench">Bench</button>
            <span className="text-xs text-ink-3">{draft.bench.length}</span>
          </div>
          {draft.bench.length === 0 ? (
            <button type="button" onClick={() => selected && move(selected, { zone: 'bench' })} className="w-full rounded-xl border border-dashed px-3 py-3 text-center text-xs text-ink-3" style={line}>Nobody on the bench.</button>
          ) : (
            <div className="grid grid-cols-5 gap-x-1 gap-y-2">
              {draft.bench.map((p) => (
                <Chip key={p} id={p} name={label(p)} number={numberOf(p)} where="bench" selected={selected === p} hot={data.least.includes(p)}
                  badge={minutesOf(p)} yellow={false} mark={markOf(p)} onTap={() => tapPlayer(p)} dragProps={dragProps(p)} dim={ghost?.id === p} />
              ))}
            </div>
          )}
        </section>

        <section className="mt-4" data-not-selected data-drop="out">
          <div className="sect">
            <button type="button" className="eyebrow tap" onClick={() => selected && move(selected, { zone: 'out' })} data-zone="out">Not selected</button>
            <span className="text-xs text-ink-3">{out.length}</span>
          </div>
          {out.length === 0 ? (
            <button type="button" onClick={() => selected && move(selected, { zone: 'out' })} className="w-full rounded-xl border border-dashed px-3 py-3 text-center text-xs text-ink-3" style={line}>Everybody is in the squad.</button>
          ) : (
            <ul className="card divide-y divide-[color:var(--line-2)]">
              {out.map((p) => {
                const w = draft.why[p.id]
                const reason = REASONS.find(([k]) => k === w?.reason)?.[1]
                return (
                  <li key={p.id} className="flex items-center gap-2 px-3 py-2.5" data-out-row={p.id} data-drop={`player:${p.id}`}>
                    <button type="button" onClick={() => tapPlayer(p.id)} {...dragProps(p.id)} aria-pressed={selected === p.id} className="flex min-w-0 flex-1 items-center gap-2 text-left" style={{ touchAction: 'none' }} data-out-pick={p.id}>
                      <span className="grid h-9 w-9 flex-none place-items-center rounded-full text-xs font-bold tabular-nums" style={selected === p.id ? { background: 'var(--brand)', color: 'var(--brand-ink)' } : { background: 'var(--surface-2)' }}>{numberOf(p.id) ?? p.first[0]}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{p.name}</span>
                        <span className="mt-0.5 flex flex-wrap gap-1" data-private-status>
                          {statusWords(p.status).map((s) => (
                            <span key={s.text} className="rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold" style={pill(s.tone)}>{s.text}</span>
                          ))}
                          {p.minutes && p.minutes.available > 0 && <span className="rounded-full px-2 py-0.5 text-[0.6875rem] text-ink-2" style={{ background: 'var(--surface-2)' }}>{p.minutes.minutes}&apos; of {p.minutes.available}&apos;</span>}
                        </span>
                        {(reason || w?.note) && <span className="mt-0.5 block truncate text-xs text-ink-2" data-private-reason>{[reason, w?.note].filter(Boolean).join(' · ')}</span>}
                      </span>
                    </button>
                    <button type="button" onClick={() => setPicking({ what: 'why', player: p.id })} className="tap flex-none text-xs font-semibold underline underline-offset-2" data-why={p.id}>{reason || w?.note ? 'Edit' : 'Why?'}</button>
                  </li>
                )
              })}
            </ul>
          )}
          <p className="mt-1.5 text-xs text-ink-3">Reasons and notes are for staff only. No family ever sees them.</p>
        </section>
      </div>

      {ghost && (
        <div className="pointer-events-none fixed z-[90] -translate-x-1/2 -translate-y-1/2" style={{ left: ghost.x, top: ghost.y }} aria-hidden>
          <span className="grid h-12 w-12 place-items-center rounded-full text-sm font-bold shadow-lg" style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }}>{numberOf(ghost.id) ?? label(ghost.id)[0]}</span>
        </div>
      )}

      {/* ---------------------------------------------------------- sheets */}
      {picking?.what === 'publish' && (
        <Sheet onClose={() => setPicking(null)}>
          <div data-planner-sheet="publish">
            <span className="eyebrow">{draft.on.length} starting · {draft.bench.length} on the bench</span>
            <h2 className="display text-xl leading-tight">How are families told?</h2>

            <span className="eyebrow mt-4 block">The squad</span>
            <div className="mt-1 grid gap-1.5">
              {([['tell', 'Publish the side and tell the selected families'], ['show', 'Just make the side visible. Tell nobody'], ['private', 'Keep it private for now']] as const).map(([v, text]) => (
                <button key={v} type="button" aria-pressed={squad === v} onClick={() => setSquad(v)} className="rounded-xl border px-3 py-3 text-left text-sm font-semibold" style={radio(squad === v)} data-squad-choice={v}>{text}</button>
              ))}
            </div>

            {tellable.length > 0 && (
              <>
                <span className="eyebrow mt-4 block">Not selected · {tellable.length}</span>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {([['silent', 'Say nothing'], ['tell', 'Tell each family privately']] as const).map(([v, text]) => (
                    <button key={v} type="button" aria-pressed={tellOut === v} onClick={() => setTellOut(v)} className="min-w-fit flex-1 rounded-xl border px-3 py-3 text-sm font-semibold" style={radio(tellOut === v)} data-out-choice={v}>{text}</button>
                  ))}
                </div>
                {tellOut === 'tell' && (
                  <div className="mt-2">
                    <label className="text-xs text-ink-2" htmlFor="planner-line">What each family reads. No name and no reason is added.</label>
                    <textarea id="planner-line" value={words} onChange={(e) => setWords(e.target.value)} rows={4} maxLength={400} className="mt-1 w-full rounded-lg border px-2.5 py-2 text-sm" style={line} data-out-line />
                    <details className="mt-1.5">
                      <summary className="tap text-xs font-semibold underline underline-offset-2" data-shared-open>Add a few words for one family</summary>
                      <div className="mt-1.5 grid gap-1.5">
                        {tellable.map((p) => (
                          <label key={p.id} className="text-xs text-ink-2">
                            {p.name}
                            <input value={shared[p.id] ?? ''} onChange={(e) => setShared({ ...shared, [p.id]: e.target.value })} maxLength={180} placeholder="Only what you want this family to read" className="mt-0.5 w-full rounded-lg border px-2.5 py-2 text-sm" style={line} data-shared={p.id} />
                          </label>
                        ))}
                      </div>
                    </details>
                  </div>
                )}
              </>
            )}

            {suspendedOut.length > 0 && (
              <>
                <span className="eyebrow mt-4 block">Suspended · {suspendedOut.length}</span>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {([['silent', 'Say nothing'], ['tell', 'Tell the family privately']] as const).map(([v, text]) => (
                    <button key={v} type="button" aria-pressed={tellSusp === v} onClick={() => setTellSusp(v)} className="min-w-fit flex-1 rounded-xl border px-3 py-3 text-sm font-semibold" style={radio(tellSusp === v)} data-susp-choice={v}>{text}</button>
                  ))}
                </div>
                {tellSusp === 'tell' && <p className="mt-1.5 rounded-lg px-2.5 py-2 text-xs text-ink-2" style={{ background: 'var(--surface-2)' }} data-susp-line>They read: “{data.lines.unavailable}”</p>}
              </>
            )}

            <p className="mt-4 text-xs text-ink-3">Nothing goes in the team chat. A notification never names a child. A reason is never sent.</p>
            {error && <p className="mt-2 text-sm" role="alert" style={{ color: 'var(--no)' }}>{error}</p>}
            <button type="button" className="btn mt-3 w-full" onClick={() => void publish()} disabled={busy} data-publish>{busy ? 'Publishing…' : squad === 'private' ? 'Save as the side' : 'Publish'}</button>
            {draft.publishedAt && <button type="button" className="mt-2 w-full rounded-xl border px-4 py-2.5 text-sm font-semibold" style={line} onClick={() => void takeBack()} disabled={busy} data-take-back>Take it back</button>}
          </div>
        </Sheet>
      )}

      {picking?.what === 'why' && (() => {
        const p = byId.get(picking.player)
        if (!p) return null
        const w = draft.why[p.id] ?? { reason: null, note: null }
        const set = (next: Why) => setWhy(p.id, next)
        return (
          <Sheet onClose={() => setPicking(null)}>
            <div data-planner-sheet="why">
              <span className="eyebrow">Staff only</span>
              <h2 className="display text-xl leading-tight">Why is {p.first} not selected?</h2>
              <div className="mt-3 grid grid-cols-2 gap-1.5">
                {REASONS.map(([k, text]) => (
                  <button key={k} type="button" aria-pressed={w.reason === k} onClick={() => set({ ...w, reason: w.reason === k ? null : k })} className="rounded-xl border px-2.5 py-3 text-left text-sm font-semibold" style={radio(w.reason === k)} data-reason={k}>{text}</button>
                ))}
              </div>
              <label className="mt-3 block text-xs text-ink-2" htmlFor="planner-note">A private note</label>
              <textarea id="planner-note" value={w.note ?? ''} onChange={(e) => set({ ...w, note: e.target.value || null })} rows={3} maxLength={500} className="mt-1 w-full rounded-lg border px-2.5 py-2 text-sm" style={line} data-private-note />
              <p className="mt-2 text-xs text-ink-3">Kept with the plan for the people who run this team. It is never shown or sent to a family.</p>
              <button type="button" className="btn mt-3 w-full" onClick={() => setPicking(null)}>Done</button>
            </div>
          </Sheet>
        )
      })()}

      {picking?.what === 'squad' && (
        <Sheet onClose={() => setPicking(null)}>
          <div data-planner-sheet="squad">
            <span className="eyebrow">Staff only</span>
            <h2 className="display text-xl leading-tight">The squad for this game</h2>
            <ul className="mt-3 grid gap-1.5">
              {players.map((p) => {
                const at = where(p.id)
                return (
                  <li key={p.id} className="rounded-xl border px-3 py-2.5" style={line} data-squad-row={p.id}>
                    <div className="flex items-baseline gap-2 text-sm">
                      <span className="min-w-0 flex-1 truncate font-semibold">{p.number != null && <span className="tabular-nums text-ink-3">{p.number} </span>}{p.name}</span>
                      <span className="flex-none text-xs text-ink-2">{at === 'on' ? 'Starting' : at === 'bench' ? 'Bench' : 'Not selected'}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {statusWords(p.status).map((s) => (
                        <span key={s.text} className="rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold" style={pill(s.tone)}>{s.text}</span>
                      ))}
                      {p.status.rsvp === 'yes' && <span className="rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold" style={{ background: 'var(--yes-bg)', color: 'var(--yes)' }}>Going</span>}
                      {p.minutes && p.minutes.available > 0 && (
                        <span className="rounded-full px-2 py-0.5 text-[0.6875rem] text-ink-2" style={{ background: 'var(--surface-2)' }}>
                          {p.minutes.minutes}&apos; of {p.minutes.available}&apos; this season{data.least.includes(p.id) ? ' · least so far' : ''}
                        </span>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
            <button type="button" className="btn mt-3 w-full" onClick={() => setPicking(null)}>Done</button>
          </div>
        </Sheet>
      )}

      {picking?.what === 'shape' && (
        <Sheet onClose={() => setPicking(null)}>
          <div data-planner-sheet="shape">
            <span className="eyebrow">{draft.format}-a-side</span>
            <h2 className="display text-xl leading-tight">Shape</h2>
            <div className="mt-3 grid grid-cols-3 gap-1.5">
              {[...FORMATIONS[draft.format], 'free'].map((f) => (
                <button key={f} type="button" aria-pressed={draft.formation === f} className="rounded-xl border px-2 py-3.5 text-sm font-semibold tabular-nums" style={radio(draft.formation === f)} data-shape={f}
                  onClick={() => {
                    setPicking(null)
                    if (f === draft.formation) return
                    const next = slotsFor(draft.format, f)
                    // Free: everybody starts where the shape had them, and can then be put anywhere.
                    change({ ...draft, formation: f, on: draft.on.map((o) => (f === 'free'
                      ? { p: o.p, slot: o.slot, x: o.x ?? slots[o.slot]?.x ?? 50, y: o.y ?? slots[o.slot]?.y ?? 50 }
                      : { p: o.p, slot: o.slot, pos: next[o.slot]?.label })) })
                  }}>
                  {f === 'free' ? 'Free' : f}
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-ink-3">Defence first, the keeper not counted. The match board opens with this shape.</p>
          </div>
        </Sheet>
      )}

      {picking?.what === 'size' && (
        <Sheet onClose={() => setPicking(null)}>
          <div data-planner-sheet="size">
            <h2 className="display text-xl leading-tight">Players a side</h2>
            <div className="mt-3 grid grid-cols-4 gap-1.5">
              {FORMATS.map((f) => (
                <button key={f} type="button" aria-pressed={draft.format === f} className="rounded-xl border px-2 py-3.5 text-sm font-semibold" style={radio(draft.format === f)} data-size={f}
                  onClick={() => {
                    setPicking(null)
                    if (f === draft.format) return
                    const formation = FORMATIONS[f][0]
                    const next = slotsFor(f, formation)
                    const keep = draft.on.filter((o) => o.slot < f).map((o) => ({ ...o, pos: next[o.slot]?.label }))
                    const off = draft.on.filter((o) => o.slot >= f).map((o) => o.p)
                    change({ ...draft, format: f, formation, on: keep, bench: [...off, ...draft.bench] })
                  }}>
                  {f}
                </button>
              ))}
            </div>
          </div>
        </Sheet>
      )}

      {picking?.what === 'plans' && (
        <Sheet onClose={() => setPicking(null)}>
          <div data-planner-sheet="plans">
            <span className="eyebrow">Staff only</span>
            <h2 className="display text-xl leading-tight">Plans for this game</h2>
            <ul className="mt-3 grid gap-1.5">
              {data.plans.map((p) => (
                <li key={p.id} className="flex items-center gap-2">
                  <button type="button" aria-pressed={draft.id === p.id} onClick={() => openPlan(p)} className="min-w-0 flex-1 rounded-xl border px-3 py-3 text-left text-sm font-semibold" style={radio(draft.id === p.id)} data-plan-open={p.id}>
                    {p.name} <span className="font-normal opacity-80">· {p.lineup.on.length} + {p.lineup.bench.length}{p.published_at ? ' · published' : ' · draft'}</span>
                  </button>
                  {!p.published_at && <button type="button" onClick={() => void removePlan(p.id)} disabled={busy} className="tap flex-none text-xs font-semibold underline underline-offset-2" style={{ color: 'var(--no)' }} data-plan-delete={p.id}>Delete</button>}
                </li>
              ))}
            </ul>
            <label className="mt-3 block text-xs text-ink-2" htmlFor="planner-name">This plan&apos;s name</label>
            <input id="planner-name" value={draft.name} maxLength={40} onChange={(e) => change({ ...draft, name: e.target.value })} className="mt-1 w-full rounded-lg border px-2.5 py-2 text-sm" style={line} data-plan-name />
            <button type="button" className="mt-3 w-full rounded-xl border px-4 py-2.5 text-sm font-semibold" style={line} onClick={copyPlan} disabled={data.plans.length >= 6} data-plan-copy>Try another version (a copy of this one)</button>
            <p className="mt-2 text-xs text-ink-3">One plan a game is published. The others stay drafts.</p>
          </div>
        </Sheet>
      )}
    </div>
  )
}

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1) + (/[.!?]$/.test(s) ? '' : '.')

function Strip({ children, onClick, mark }: { children: React.ReactNode; onClick: () => void; mark: string }) {
  return (
    <button type="button" onClick={onClick} className="min-w-fit rounded-full border px-3 py-2 text-xs font-semibold" style={{ borderColor: 'var(--line)', background: 'var(--surface)' }} data-strip={mark}>
      {children}
    </button>
  )
}
