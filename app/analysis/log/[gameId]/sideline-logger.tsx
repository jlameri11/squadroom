'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AppBar, Screen } from '@/components/app-shell'
import { createClient } from '@/lib/supabase/client'
import { derive } from '@/lib/match-board/derive'
import { sidelineSummary, type SidelineRow } from '@/lib/analysis-pro/rules'

/**
 * A parent logs their own child's game from the sideline (0523): kick-off,
 * the score, the child coming on and off, a goal or an assist of theirs, a
 * card, the breaks and full time — a few big buttons under the thumb.
 *
 * The clock and the child's minutes are worked out by the MATCH BOARD'S OWN
 * derive() over these rows (the same rules a coach's board uses for time on
 * the field), from the time each tap was made by this phone: they survive a
 * reload and a locked phone. A tap is kept on the phone first (this game's
 * journal) and sent in order; with no signal it waits and goes when there is
 * some. Only this family sees any of it; it is nobody's official record.
 */
type Game = { id: string; opponent: string; played_on: string; periods: number; period_minutes: number; state: string; player_id: string | null; family_child_id: string | null }
type Row = SidelineRow & { waiting?: boolean }

const journalKey = (game: string) => `squadroom.sideline.${game}`
function readJournal(game: string): Row[] {
  try {
    return JSON.parse(localStorage.getItem(journalKey(game)) ?? '[]') as Row[]
  } catch {
    return []
  }
}
function writeJournal(game: string, rows: Row[]) {
  try {
    if (rows.length) localStorage.setItem(journalKey(game), JSON.stringify(rows))
    else localStorage.removeItem(journalKey(game))
  } catch {
    /* a full or private store: the taps are still on screen and are sent as they are made */
  }
}

export function SidelineLogger({ gameId }: { gameId: string }) {
  const router = useRouter()
  const [game, setGame] = useState<Game | null | undefined>(undefined)
  const [sent, setSent] = useState<Row[]>([])
  const [waiting, setWaiting] = useState<Row[]>([])
  const [now, setNow] = useState(() => Date.now())
  const [error, setError] = useState<string | null>(null)
  const [ask, setAsk] = useState<null | 'kick' | 'goal'>(null)
  const sending = useRef(false)

  useEffect(() => {
    let live = true
    createClient().rpc('family_game' as never, { p_game: gameId } as never).then(({ data }) => {
      if (!live) return
      const d = data as unknown as { game: Game; events: Row[] } | null
      setGame(d?.game ?? null)
      setSent(d?.events ?? [])
      const have = new Set((d?.events ?? []).map((e) => e.id))
      setWaiting(readJournal(gameId).filter((r) => !have.has(r.id)))
    })
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => {
      live = false
      clearInterval(t)
    }
  }, [gameId])

  // Send what is waiting, oldest first; a tap never overtakes one before it.
  const flush = useCallback(async () => {
    if (sending.current) return
    sending.current = true
    try {
      let queue = readJournal(gameId)
      while (queue.length) {
        const r = queue[0]
        const db = createClient()
        const { error: e } = r.undone
          ? await db.rpc('family_game_undo' as never, { p_game: gameId, p_client_id: r.id } as never)
          : await db.rpc('family_game_event' as never, { p_game: gameId, p_client_id: r.id, p_kind: r.kind, p_at: typeof r.at === 'number' ? new Date(r.at).toISOString() : r.at, p_period: r.period, p_minute: r.minute, p_mine: r.mine, p_assist_mine: r.assist_mine, p_detail: r.detail ?? {} } as never)
        if (e) {
          // The database refused it (not ours, Analysis Pro ended): say so and drop it. No answer at all: keep it and try again.
          if (e.code && !/^(08|57)/.test(e.code)) {
            setError(e.message.length < 160 ? e.message : 'That was not saved.')
            queue = queue.slice(1)
            writeJournal(gameId, queue)
            setWaiting(queue.filter((q) => !q.undone))
            continue
          }
          break
        }
        queue = readJournal(gameId).filter((q) => !(q.id === r.id && Boolean(q.undone) === Boolean(r.undone)))
        writeJournal(gameId, queue)
        if (!r.undone) setSent((s) => (s.some((x) => x.id === r.id) ? s : [...s, { ...r, waiting: false }]))
        else setSent((s) => s.map((x) => (x.id === r.id ? { ...x, undone: true } : x)))
        setWaiting(queue.filter((q) => !q.undone))
      }
    } finally {
      sending.current = false
    }
  }, [gameId])
  useEffect(() => {
    const t = setInterval(() => void flush(), 5000)
    const online = () => void flush()
    window.addEventListener('online', online)
    return () => {
      clearInterval(t)
      window.removeEventListener('online', online)
    }
  }, [flush])

  const rows = useMemo(() => {
    const undoneWaiting = new Set(readJournal(gameId).filter((r) => r.undone).map((r) => r.id))
    const all = [...sent, ...waiting.filter((w) => !sent.some((s) => s.id === w.id))].map((r) => (undoneWaiting.has(r.id) ? { ...r, undone: true } : r))
    return all.sort((a, b) => (Date.parse(String(a.at)) || Number(a.at)) - (Date.parse(String(b.at)) || Number(b.at)) || a.id.localeCompare(b.id))
    // `waiting` changes whenever the journal does.
  }, [sent, waiting, gameId])

  const view = useMemo(() => (game ? sidelineSummary(derive as never, game, rows, now) : null), [game, rows, now])

  function tap(kind: string, o: { mine?: boolean; assist_mine?: boolean; detail?: Record<string, unknown> } = {}) {
    if (!view) return
    const row: Row = {
      id: crypto.randomUUID(), kind, at: new Date().toISOString(), period: kind === 'period_start' ? view.period + 1 : view.period || null,
      minute: view.phase === 'before' ? null : view.minute, mine: o.mine === true, assist_mine: o.assist_mine === true, detail: o.detail ?? {}, undone: false, waiting: true,
    }
    const queue = [...readJournal(gameId), row]
    writeJournal(gameId, queue)
    setWaiting(queue.filter((q) => !q.undone))
    setAsk(null)
    setError(null)
    void flush()
  }

  function undo() {
    const last = [...rows].reverse().find((r) => !r.undone)
    if (!last) return
    const queue = readJournal(gameId)
    const unsent = queue.find((q) => q.id === last.id && !q.undone)
    // Never sent: it simply never happened. Sent: the undo is queued behind whatever is waiting.
    const next = unsent ? queue.filter((q) => q.id !== last.id) : [...queue, { ...last, undone: true }]
    writeJournal(gameId, next)
    setWaiting(next.filter((q) => !q.undone))
    if (!unsent) setSent((s) => s.map((x) => (x.id === last.id ? { ...x, undone: true } : x)))
    void flush()
  }

  async function finish() {
    if (!game || !view) return
    tap('full_time')
    await flush()
    const after = sidelineSummary(derive as never, game, [...rows, { id: 'ft', kind: 'full_time', at: Date.now(), period: view.period, minute: view.minute, mine: false, assist_mine: false, detail: {}, undone: false }], Date.now())
    const kind = game.player_id ? 'player' : 'own'
    const { error: e } = await createClient().rpc('log_family_game' as never, {
      p_kind: kind, p_id: game.player_id ?? game.family_child_id,
      p: { id: game.id, opponent: game.opponent, played_on: game.played_on, minutes: after.minutes, goals: after.goals, assists: after.assists, our_score: after.ours, their_score: after.theirs, state: 'finished' },
    } as never)
    if (e) return setError('The game is kept on this phone. Open it again with signal to save the totals.')
    router.push(`/analysis/${kind}/${game.player_id ?? game.family_child_id}`)
  }

  const shell = (body: React.ReactNode) => (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
      <AppBar title={game ? `v ${game.opponent}` : 'Game'} back={game ? `/analysis/${game.player_id ? 'player' : 'own'}/${game.player_id ?? game.family_child_id}` : '/analysis'} />
      <Screen>{body}</Screen>
    </div>
  )
  if (game === undefined) return shell(<div className="p-4"><div className="card h-64 animate-pulse" data-skeleton /></div>)
  if (game === null || !view) return shell(<p className="m-4 card p-6 text-center text-sm text-ink-2">That is not a game of yours.</p>)

  const big = 'btn min-w-fit flex-1 py-4 text-base'
  const quiet = 'btn btn-quiet min-w-fit flex-1 py-4 text-base'
  const playing = view.phase === 'running' || view.phase === 'paused'
  return shell(
    <div className="p-4" data-sideline data-phase={view.phase}>
      {error && <p className="card mb-3 p-3 text-sm" role="alert" style={{ borderColor: 'var(--no)' }} data-sideline-error>{error}</p>}
      <div className="card p-4 text-center">
        <p className="text-sm text-ink-2" data-sideline-period>{view.phase === 'before' ? 'Not started' : view.periodLabel}</p>
        <p className="mt-1 text-4xl font-bold tabular-nums" data-sideline-score>{view.ours}–{view.theirs}</p>
        <p className="mt-1 text-lg tabular-nums text-ink-2" data-sideline-clock>{view.phase === 'before' ? '0:00' : view.clock}</p>
        <p className="mt-2 text-sm" data-sideline-child>
          <span className="rounded-full px-2.5 py-1 font-semibold" style={view.childOn ? { background: 'var(--yes-bg)', color: 'var(--yes)' } : { background: 'var(--surface-2)', color: 'var(--ink-2)' }}>{view.childOn ? 'On the field' : 'Off'}</span>
          <span className="ml-2 tabular-nums text-ink-2" data-sideline-minutes>{view.minutes}′ played · {view.goals}G · {view.assists}A</span>
        </p>
        {waiting.length > 0 && <p className="mt-2 text-sm text-ink-3" data-sideline-waiting>{waiting.length} kept on this phone, sending when there is signal</p>}
      </div>

      {view.phase === 'before' && (
        ask === 'kick' ? (
          <div className="mt-4 flex flex-wrap gap-2" data-ask="kick">
            <button type="button" className={big} onClick={() => tap('kick_off', { detail: { starts: true } })} data-kick-starts>They are starting</button>
            <button type="button" className={quiet} onClick={() => tap('kick_off', { detail: { starts: false } })} data-kick-bench>They are on the bench</button>
          </div>
        ) : (
          <button type="button" className={`${big} mt-4 w-full`} onClick={() => setAsk('kick')} data-kick-off>Kick-off</button>
        )
      )}

      {playing && (
        <>
          {ask === 'goal' ? (
            <div className="mt-4 flex flex-wrap gap-2" data-ask="goal">
              <button type="button" className={big} onClick={() => tap('goal_for', { mine: true })} data-goal-mine>Theirs</button>
              <button type="button" className={quiet} onClick={() => tap('goal_for', { assist_mine: true })} data-goal-assist>Their assist</button>
              <button type="button" className={quiet} onClick={() => tap('goal_for')} data-goal-team>A teammate’s</button>
            </div>
          ) : (
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className={big} onClick={() => setAsk('goal')} data-goal-us>Goal us</button>
              <button type="button" className={quiet} onClick={() => tap('goal_against')} data-goal-them>Goal them</button>
            </div>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={quiet} onClick={() => tap('sub', { detail: view.childOn ? { off: 'child' } : { on: 'child' } })} data-sub>{view.childOn ? 'Came off' : 'Came on'}</button>
            <button type="button" className={quiet} onClick={() => tap('yellow', { mine: true })} data-yellow>Yellow</button>
            <button type="button" className={quiet} onClick={() => tap('red', { mine: true })} data-red>Red</button>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={quiet} onClick={() => tap(view.period < game.periods ? 'half_time' : 'period_end')} data-break>{game.periods === 2 ? 'Half time' : 'End of quarter'}</button>
            <button type="button" className={quiet} onClick={finish} data-full-time>Full time</button>
          </div>
        </>
      )}
      {view.phase === 'break' && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={big} onClick={() => tap('period_start')} data-restart>{game.periods === 2 ? 'Second half' : 'Next quarter'}</button>
          <button type="button" className={quiet} onClick={finish} data-full-time>Full time</button>
        </div>
      )}
      {view.phase === 'finished' && <p className="card mt-4 p-4 text-center text-sm text-ink-2" data-sideline-done>Full time. {view.minutes} minutes, {view.goals} goals, {view.assists} assists.</p>}

      {view.last && view.phase !== 'finished' && (
        <button type="button" className="tap mt-4 block w-full text-center text-sm font-semibold underline" onClick={undo} data-undo>Undo the last tap</button>
      )}
      <p className="mt-4 px-1 text-center text-sm text-ink-3">Only you see this. It is your own record, not the club’s.</p>
    </div>
  )
}
