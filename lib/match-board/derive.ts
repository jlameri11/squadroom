/**
 * The match board, worked out from its events (hiro items 25 and 26; 0453, 0456).
 *
 * ONE STREAM. Every action on the board is a row of `event_ticker` — the same
 * table the free ticker writes — so the score a family sees, the public live
 * page, a follower's header and the result all read the board's goals with
 * nothing counted twice. This file turns those rows (the server's, plus the
 * ones still on this phone) into everything the board shows: the clock, the
 * score, who is on, the bench, the cards, the shoot-out and each player's
 * time on the field.
 *
 * THE DATABASE DOES THE SAME SUM. `app_private.board_minutes` (0456) walks the
 * same rows in the same order with the same rules, and is what is saved at
 * full time. `scripts/test-hiro-26-time-on-field.mjs` plays a scripted game
 * through both and fails if they differ by a millisecond. A rule changed here
 * is changed there, or that suite says so.
 *
 * NO IMPORTS, deliberately: the suite runs this file directly.
 */

export type BoardEvent = {
  /** The id made on the phone (`client_id`); a free-ticker row has only its own. */
  id: string
  kind: string
  /** When it happened, by the clock of the phone that tapped it (ms). */
  at: number
  period: number | null
  minute: number | null
  stoppage: number | null
  player: string | null
  assist: string | null
  note: string | null
  detail: Record<string, unknown> | null
  /** Undone: kept in the history, counted in nothing. */
  undone: boolean
  source?: string
  /** Still on this phone, waiting for signal. */
  waiting?: boolean
}

/** A player on the pitch: a slot of the formation, or a free spot (x, y in percent). */
export type Placed = { p: string; slot: number; x?: number; y?: number }

export type Setup = {
  /** Players a side: 5, 7, 9 or 11. */
  format: number
  /** "3-2-3" (defence to attack, the keeper not counted) or "free". */
  formation: string
  /** 2 halves or 4 quarters. */
  periods: number
  period_minutes: number
  /** Each of the two periods of extra time. */
  extra_minutes: number
  lineup: { on: Placed[]; bench: string[] }
}

export const FORMATS = [5, 7, 9, 11] as const

/** Common shapes for each size of game. The first is the default. */
export const FORMATIONS: Record<number, string[]> = {
  5: ['1-2-1', '2-2', '2-1-1', '1-1-2'],
  7: ['2-3-1', '3-2-1', '2-2-2', '3-1-2', '1-3-2'],
  9: ['3-2-3', '3-3-2', '2-3-3', '3-4-1', '4-3-1', '2-4-2'],
  11: ['4-3-3', '4-4-2', '4-2-3-1', '3-5-2', '3-4-3', '4-1-4-1', '5-3-2'],
}

export type Slot = { x: number; y: number; label: string }

/** The lines of a formation, defence first: "4-2-3-1" → [4, 2, 3, 1]. Null when it is not one for this size. */
export function linesOf(format: number, formation: string): number[] | null {
  if (!/^\d(-\d){0,4}$/.test(formation)) return null
  const lines = formation.split('-').map(Number)
  if (lines.some((n) => n < 1) || lines.reduce((a, b) => a + b, 0) !== format - 1) return null
  return lines
}

/**
 * Where each slot of a formation sits on the pitch, in percent: our goal at
 * the bottom, slot 0 the keeper, then each line from the back. A shape that
 * does not fit the size falls back to the size's default.
 */
export function slotsFor(format: number, formation: string): Slot[] {
  const lines = linesOf(format, formation) ?? linesOf(format, FORMATIONS[format]?.[0] ?? '') ?? [Math.max(1, format - 1)]
  const out: Slot[] = [{ x: 50, y: 90, label: 'GK' }]
  const top = 13
  const bottom = 70
  lines.forEach((count, i) => {
    const y = lines.length === 1 ? (top + bottom) / 2 : bottom - ((bottom - top) * i) / (lines.length - 1)
    const label = i === 0 && lines.length > 1 ? 'D' : i === lines.length - 1 ? 'F' : 'M'
    for (let k = 0; k < count; k++) out.push({ x: ((k + 1) / (count + 1)) * 100, y, label })
  })
  return out
}

/** The usual game for an age group in Australia: players a side and minutes a half. */
export function defaultsForAge(age: number | null): { format: number; period_minutes: number } {
  if (age == null) return { format: 11, period_minutes: 45 }
  if (age <= 7) return { format: 5, period_minutes: 15 }
  if (age <= 9) return { format: 7, period_minutes: 20 }
  if (age <= 11) return { format: 9, period_minutes: 25 }
  if (age <= 13) return { format: 11, period_minutes: 30 }
  if (age <= 14) return { format: 11, period_minutes: 35 }
  if (age <= 16) return { format: 11, period_minutes: 40 }
  return { format: 11, period_minutes: 45 }
}

export type Minutes = {
  /** Playing time on the field (ms): only while the clock runs. */
  onMs: number
  /** Playing time not on the field (ms). */
  benchMs: number
  /** Share of the game played, 0 to 1. */
  share: number
  /** Whole minutes on the field, as saved at full time. */
  minutes: number
  on: boolean
  /** Playing time since they last came on, or went off (ms). */
  stintMs: number
}

export type Phase = 'before' | 'running' | 'paused' | 'break' | 'shootout' | 'finished'

export type Board = {
  phase: Phase
  /** The period being played, or the last one played. 0 before kick-off. */
  period: number
  /** Playing time in this period (ms). */
  periodMs: number
  /** Minutes this period is meant to last. */
  periodLength: number
  /** The minute a tap made now belongs to, and the minutes over the period's length. */
  minute: number
  stoppage: number | null
  /** "23:41", or "25:00 +1:12" in added time. */
  clock: string
  /** "1st half", "Half time", "Extra time 1", "Penalties", "Full time". */
  periodLabel: string
  /** What ending this period leads to. */
  lastNormal: boolean
  inExtra: boolean
  lastExtra: boolean
  /** A break before extra time, chosen by the coach. */
  extraNext: boolean
  score: { ours: number; theirs: number }
  pens: { ours: boolean[]; theirs: boolean[] }
  format: number
  formation: string
  periods: number
  period_minutes: number
  extra_minutes: number
  on: Placed[]
  /** Longest off first. */
  bench: string[]
  sentOff: string[]
  /** The on-field players with the longest unbroken spell, when they are the few. */
  longestOn: string[]
  minutes: Record<string, Minutes>
  /** Playing time so far (ms). */
  gameMs: number
  cards: Record<string, { yellow: number; red: number; blue: number }>
  theirCards: { yellow: number; red: number; blue: number }
  /** The standing actions, oldest first. */
  timeline: BoardEvent[]
  /** The last standing action: what Undo takes back. */
  last: BoardEvent | null
}

/** The order both sides walk the rows in: by time, then by id (byte order, as `collate "C"`). */
export function inOrder(events: BoardEvent[]): BoardEvent[] {
  return events.filter((e) => !e.undone).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

/** Whole minutes from playing time: to the nearest, a half going up. The database's rule (0456). */
export function wholeMinutes(ms: number): number {
  return Math.floor((ms + 30000) / 60000)
}

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const two = (n: number) => String(n).padStart(2, '0')
const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${two(Math.floor(ms / 1000) % 60)}`
const ORDINAL = ['', '1st', '2nd', '3rd', '4th']

function placedList(v: unknown): Placed[] {
  if (!Array.isArray(v)) return []
  const out: Placed[] = []
  for (const raw of v) {
    const r = raw as Record<string, unknown>
    const p = str(r?.p)
    if (!p || out.some((o) => o.p === p)) continue
    const x = num(r.x)
    const y = num(r.y)
    out.push({ p, slot: num(r.slot) ?? out.length, ...(x != null && y != null ? { x, y } : {}) })
  }
  return out
}

/** The lowest slot of the formation nobody stands in. */
export function freeSlot(on: Placed[], format: number): number {
  for (let i = 0; i < format; i++) if (!on.some((o) => o.slot === i)) return i
  return on.length
}

/**
 * The board, from the set-up and the rows.
 *
 * `events` may hold undone rows (they are skipped) and rows in any order.
 * `now` is the phone's clock, for a period that is still running.
 */
export function derive(setup: Setup, events: BoardEvent[], now: number): Board {
  const evs = inOrder(events)
  let format = setup.format
  let formation = setup.formation
  let periods = setup.periods
  let len = setup.period_minutes
  let et = setup.extra_minutes
  let on: Placed[] = setup.lineup.on.map((o) => ({ ...o }))
  let benchOrder: string[] = setup.lineup.bench.filter((p) => !on.some((o) => o.p === p))
  const squad = new Set<string>([...on.map((o) => o.p), ...benchOrder])
  const sentOff: string[] = []

  let started = false
  let finished = false
  let inPeriod = false
  let running = false
  let shootout = false
  let extraNext = false
  let period = 0
  let periodMs = 0
  let lastAt = 0
  let gameMs = 0
  const onMs = new Map<string, number>()
  /** The game's playing time when each player last came on or went off. */
  const since = new Map<string, number>()
  const score = { ours: 0, theirs: 0 }
  const pens = { ours: [] as boolean[], theirs: [] as boolean[] }
  const cards: Board['cards'] = {}
  const theirCards = { yellow: 0, red: 0, blue: 0 }

  const play = (until: number) => {
    if (!running) return
    const d = Math.max(0, until - lastAt)
    gameMs += d
    periodMs += d
    for (const o of on) onMs.set(o.p, (onMs.get(o.p) ?? 0) + d)
  }
  const takeOff = (p: string) => {
    if (!on.some((o) => o.p === p)) return null
    const was = on.find((o) => o.p === p)!
    on = on.filter((o) => o.p !== p)
    since.set(p, gameMs)
    return was
  }

  for (const ev of evs) {
    play(ev.at)
    lastAt = ev.at
    const d = ev.detail ?? {}
    switch (ev.kind) {
      case 'kick_off': {
        started = true
        period = 1
        periodMs = 0
        inPeriod = true
        running = true
        if (Array.isArray(d.on)) {
          on = placedList(d.on)
          benchOrder = (Array.isArray(d.bench) ? d.bench : []).map(str).filter((p): p is string => !!p && !on.some((o) => o.p === p))
          for (const o of on) squad.add(o.p)
          for (const p of benchOrder) squad.add(p)
        }
        format = num(d.format) ?? format
        formation = str(d.formation) ?? formation
        periods = num(d.periods) ?? periods
        len = num(d.period_minutes) ?? len
        et = num(d.extra_minutes) ?? et
        break
      }
      case 'period_start':
        period = ev.period ?? period + 1
        periodMs = 0
        inPeriod = true
        running = true
        shootout = false
        extraNext = false
        break
      case 'half_time':
      case 'period_end':
        inPeriod = false
        running = false
        shootout = d.then === 'pens'
        extraNext = d.then === 'extra'
        break
      case 'full_time':
        finished = true
        inPeriod = false
        running = false
        shootout = false
        break
      case 'pause':
        if (inPeriod) running = false
        break
      case 'resume':
        if (inPeriod) running = true
        break
      case 'goal_for':
        score.ours += 1
        break
      case 'goal_against':
        score.theirs += 1
        break
      case 'yellow':
      case 'red':
      case 'blue': {
        const kind = ev.kind as 'yellow' | 'red' | 'blue'
        if (d.side === 'them') {
          theirCards[kind] += 1
          break
        }
        if (ev.player) {
          cards[ev.player] ??= { yellow: 0, red: 0, blue: 0 }
          cards[ev.player][kind] += 1
          if (kind === 'red') {
            // Sent off: off the field from this moment, and not onto the bench.
            takeOff(ev.player)
            benchOrder = benchOrder.filter((p) => p !== ev.player)
            if (!sentOff.includes(ev.player)) sentOff.push(ev.player)
            squad.add(ev.player)
          }
        }
        break
      }
      case 'sub': {
        const off = str(d.off)
        const coming = str(d.on)
        const was = off ? takeOff(off) : null
        if (off && was) benchOrder = [...benchOrder.filter((p) => p !== off), off]
        if (coming && !on.some((o) => o.p === coming) && !sentOff.includes(coming)) {
          // Into the slot asked for, or the one just left; never on top of somebody.
          const asked = num(d.slot) ?? was?.slot ?? null
          const slot = asked != null && !on.some((o) => o.slot === asked) ? asked : freeSlot(on, format)
          const x = num(d.x) ?? was?.x
          const y = num(d.y) ?? was?.y
          on = [...on, { p: coming, slot, ...(x != null && y != null ? { x, y } : {}) }]
          benchOrder = benchOrder.filter((p) => p !== coming)
          since.set(coming, gameMs)
          squad.add(coming)
        }
        break
      }
      case 'swap': {
        const a = str(d.a)
        const b = str(d.b)
        const p = str(d.p)
        if (a && b) {
          const A = on.find((o) => o.p === a)
          const B = on.find((o) => o.p === b)
          if (A && B) on = on.map((o) => (o.p === a ? { ...B, p: a } : o.p === b ? { ...A, p: b } : o))
        } else if (p) {
          const slot = num(d.slot)
          const x = num(d.x)
          const y = num(d.y)
          on = on.map((o) => (o.p === p ? { p, slot: slot ?? o.slot, ...(x != null && y != null ? { x, y } : o.x != null && o.y != null && slot == null ? { x: o.x, y: o.y } : {}) } : o))
        }
        break
      }
      case 'formation': {
        formation = str(d.formation) ?? formation
        if (Array.isArray(d.on)) {
          const placed = placedList(d.on)
          on = on.map((o) => placed.find((q) => q.p === o.p) ?? o)
        }
        break
      }
      case 'pen_for':
        pens.ours.push(d.scored === true)
        break
      case 'pen_against':
        pens.theirs.push(d.scored === true)
        break
      default:
        break
    }
  }
  if (running && !finished) play(now)

  const lengthOf = (p: number) => (p > periods ? et : len)
  const baseOf = (p: number) => (p <= 0 ? 0 : p <= periods ? (p - 1) * len : periods * len + (p - periods - 1) * et)
  const plen = lengthOf(period || 1)
  const base = baseOf(period || 1)
  const elapsedMin = Math.floor(periodMs / 60000)
  const minute = base + Math.min(elapsedMin + 1, plen)
  const stoppage = inPeriod && elapsedMin >= plen ? elapsedMin - plen + 1 : null
  const clock = !started
    ? '0:00'
    : periodMs < plen * 60000
      ? mmss(base * 60000 + periodMs)
      : `${base + plen}:00 +${mmss(periodMs - plen * 60000)}`

  const phase: Phase = !started ? 'before' : finished ? 'finished' : shootout ? 'shootout' : running ? 'running' : inPeriod ? 'paused' : 'break'
  const nameOfPeriod = (p: number) => (p > periods ? `Extra time ${p - periods}` : periods === 2 ? `${ORDINAL[p]} half` : `${ORDINAL[p] ?? p} quarter`)
  const periodLabel =
    phase === 'before' ? 'Not started'
    : phase === 'finished' ? 'Full time'
    : phase === 'shootout' ? 'Penalties'
    : phase === 'break' ? (period === periods / 2 ? 'Half time' : period >= periods ? (extraNext || period > periods ? 'Extra time break' : 'End of normal time') : 'Break')
    : nameOfPeriod(period) + (phase === 'paused' ? ' · stopped' : '')

  const minutes: Record<string, Minutes> = {}
  for (const p of squad) {
    const ms = onMs.get(p) ?? 0
    const isOn = on.some((o) => o.p === p)
    minutes[p] = {
      onMs: ms,
      benchMs: Math.max(0, gameMs - ms),
      share: gameMs > 0 ? ms / gameMs : 0,
      minutes: wholeMinutes(ms),
      on: isOn,
      stintMs: Math.max(0, gameMs - (since.get(p) ?? 0)),
    }
  }
  // Longest off first; those level keep the order the coach left them in.
  const bench = benchOrder
    .map((p, i) => ({ p, i, off: minutes[p]?.stintMs ?? gameMs }))
    .sort((a, b) => b.off - a.off || a.i - b.i)
    .map((b) => b.p)
  // Who has been on longest without a break: those level at the top, when they are the few (at most half the side).
  let longestOn: string[] = []
  if (started && on.length > 1) {
    const spells = on.map((o) => ({ p: o.p, ms: minutes[o.p]?.stintMs ?? 0 })).sort((a, b) => b.ms - a.ms)
    const top = spells.filter((x) => x.ms === spells[0].ms && x.ms > 0)
    if (top.length * 2 <= on.length) longestOn = top.map((x) => x.p)
  }

  return {
    phase, period, periodMs, periodLength: plen, minute, stoppage, clock, periodLabel,
    lastNormal: period === periods, inExtra: period > periods, lastExtra: period >= periods + 2, extraNext,
    score, pens, format, formation, periods, period_minutes: len, extra_minutes: et,
    on, bench, sentOff, longestOn, minutes, gameMs, cards, theirCards,
    timeline: evs, last: evs.length ? evs[evs.length - 1] : null,
  }
}

/** The whole minutes each player was on, and the game's, the way the database gives them: for the suite. */
export function minutesOf(setup: Setup, events: BoardEvent[], now: number): { gameMs: number; players: Record<string, number> } {
  const b = derive(setup, events, now)
  const players: Record<string, number> = {}
  for (const [p, m] of Object.entries(b.minutes)) players[p] = m.onMs
  return { gameMs: b.gameMs, players }
}
