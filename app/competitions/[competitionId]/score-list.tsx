'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { sendOrQueue, useQueued } from '@/lib/offline/use-outbox'
import { gameDayShort, kickOff, placeDate } from '@/lib/time'
import type { Fixture } from './competition-view'

/**
 * On the day: one tap per goal (the simplicity rebuild, Joey, 30 Nov 2026).
 *
 * The lean app's run sheet for a tournament. Each game is its two teams with
 * a big "+" beside each — a tap is a goal, the small "−" takes one back — and
 * "Full time" stores the result. Who may: exactly who the run sheet's Score
 * button lets (`can_score`), and the database says the same (`tap_score`,
 * 0317).
 *
 * A TAP IS THE WHOLE SCORE, NOT "ONE MORE" — "Lions 2, Tigers 1" — so a tap
 * sent twice, or late, cannot count a goal twice. Every one goes through the
 * outbox (`sendOrQueue`): with no signal it is kept on the phone, in order,
 * and sent when the signal returns. Taps for one game go one at a time, and
 * three quick ones while the first is in the air become one send of the
 * latest score. Full time is the run sheet's own write to the fixture, so
 * the ladder, the clubs' calendars and the finals follow as they do today.
 */
type Score = { home: number; away: number }
type Want = Score & { final: boolean }

export function ScoreList({
  competitionId, fixtures, timezone, more,
}: {
  competitionId: string
  fixtures: Fixture[]
  timezone?: string | null
  /** The full run sheet and its tools, kept one tap away. */
  more?: React.ReactNode
}) {
  const router = useRouter()
  const [scores, setScores] = useState<Record<string, Score>>({})
  const [ended, setEnded] = useState<Record<string, Score>>({})
  const [kept, setKept] = useState<Record<string, boolean>>({})
  const [error, setError] = useState<string | null>(null)
  const [showMore, setShowMore] = useState(false)
  const want = useRef<Record<string, Want>>({})
  const sent = useRef<Record<string, string>>({})
  const sending = useRef<Record<string, boolean>>({})

  // The scores already being kept — by this phone earlier, or by another.
  const read = useCallback(async () => {
    const { data } = await createClient().from('fixture_tallies').select('fixture_id, home, away').eq('competition_id', competitionId)
    if (!data) return
    setScores((was) => {
      const next = { ...was }
      for (const t of data) if (!want.current[t.fixture_id]) next[t.fixture_id] = { home: t.home, away: t.away }
      return next
    })
  }, [competitionId])
  useEffect(() => {
    queueMicrotask(() => void read())
  }, [read])

  // Kept taps have gone: show what the database now says (the ladder, the finals).
  const waiting = useQueued().filter((q) => q.write.kind === 'rpc' && q.write.fn === 'tap_score').length
  const wasWaiting = useRef(0)
  useEffect(() => {
    if (wasWaiting.current > 0 && waiting === 0) {
      queueMicrotask(() => setKept({}))
      router.refresh()
    }
    wasWaiting.current = waiting
  }, [waiting, router])

  async function pump(id: string) {
    if (sending.current[id]) return
    sending.current[id] = true
    try {
      for (;;) {
        const w = want.current[id]
        const key = `${w.home}-${w.away}-${w.final}`
        if (sent.current[id] === key) break
        const out = await sendOrQueue({ kind: 'rpc', fn: 'tap_score', args: { p_fixture: id, p_home: w.home, p_away: w.away, p_final: w.final } })
        sent.current[id] = key
        if (out.status === 'refused') {
          // The database has an opinion: say it, and show what it holds.
          setError(out.error)
          delete want.current[id]
          setEnded((was) => { const n = { ...was }; delete n[id]; return n })
          void read()
          router.refresh()
          break
        }
        setKept((was) => ({ ...was, [id]: out.status === 'queued' }))
        if (out.status === 'sent' && w.final) router.refresh()
      }
    } finally {
      sending.current[id] = false
    }
  }

  function tap(f: Fixture, side: 'home' | 'away', by: 1 | -1) {
    const now = want.current[f.fixture_id] ?? { ...(scores[f.fixture_id] ?? { home: 0, away: 0 }), final: false }
    if (now.final) return
    const next = { ...now, [side]: Math.max(0, Math.min(99, now[side] + by)) }
    if (next.home === now.home && next.away === now.away) return
    setError(null)
    want.current[f.fixture_id] = next
    setScores((was) => ({ ...was, [f.fixture_id]: { home: next.home, away: next.away } }))
    void pump(f.fixture_id)
  }

  function fullTime(f: Fixture) {
    const now = want.current[f.fixture_id] ?? { ...(scores[f.fixture_id] ?? { home: 0, away: 0 }), final: false }
    setError(null)
    want.current[f.fixture_id] = { ...now, final: true }
    setEnded((was) => ({ ...was, [f.fixture_id]: { home: now.home, away: now.away } }))
    void pump(f.fixture_id)
  }

  // Today's games in the competition's place; with none today, the next day
  // that still has a game to play, else the last day played.
  const dated = fixtures.filter((f) => f.starts_at)
  const dayOf = (f: Fixture) => placeDate(f.starts_at as string, timezone)
  const today = placeDate(new Date(), timezone)
  const days = [...new Set(dated.map(dayOf))].sort()
  const open = (f: Fixture) => !['final', 'forfeit', 'bye', 'cancelled'].includes(f.status) && !ended[f.fixture_id]
  const day = days.includes(today)
    ? today
    : days.find((d) => d > today && dated.some((f) => dayOf(f) === d && open(f))) ?? days.find((d) => dated.some((f) => dayOf(f) === d && open(f))) ?? days[days.length - 1]
  const games = dated.filter((f) => dayOf(f) === day).sort((a, b) => (a.starts_at as string).localeCompare(b.starts_at as string) || (a.field_label ?? '').localeCompare(b.field_label ?? ''))
  const manyDivisions = new Set(fixtures.map((f) => f.division)).size > 1

  return (
    <div className="p-3.5" data-score-list={games.length}>
      <div className="sect">
        <p className="eyebrow">{day === today ? 'Today' : games[0]?.starts_at ? gameDayShort(games[0].starts_at, timezone) : 'Games'}</p>
        {waiting > 0 && (
          <span className="rounded-full px-2.5 py-1 text-xs font-semibold" style={{ background: 'var(--surface-2)', color: 'var(--ink-2)' }} data-score-waiting={waiting}>
            Saved on phone
          </span>
        )}
      </div>
      {error && <p className="card pad mb-2.5 text-sm" role="alert" style={{ color: 'var(--no)' }} data-score-error>{error}</p>}
      {games.length === 0 && <p className="rounded-xl bg-[var(--surface-2)] p-5 text-center text-sm text-ink-2">No games yet.</p>}

      <div className="stack">
        {games.map((f) => {
          const done = ended[f.fixture_id] ?? (f.status === 'final' || f.status === 'forfeit' ? { home: f.home_score ?? 0, away: f.away_score ?? 0 } : null)
          const s = done ?? scores[f.fixture_id] ?? { home: 0, away: 0 }
          const known = Boolean(f.home_entry_id && f.away_entry_id)
          const playable = !done && known && f.can_score && !['bye', 'cancelled', 'postponed'].includes(f.status)
          const level = f.round && /final/i.test(f.round) && s.home === s.away
          return (
            <div key={f.fixture_id} className="card pad" data-score-game={f.fixture_id} data-score-state={done ? 'final' : 'open'}>
              <div className="flex items-center justify-between gap-2">
                <p className="min-w-0 truncate text-xs text-ink-2">
                  <span className="font-semibold tabular-nums text-ink">{kickOff(f.starts_at as string, timezone)}</span>
                  {[f.field_label, manyDivisions ? f.division : null, /final/i.test(f.round ?? '') ? f.round : f.group_label ? `Group ${f.group_label}` : null].filter(Boolean).map((x) => ` · ${x}`).join('')}
                </p>
                {done ? (
                  <span className="flex-none rounded-full px-2.5 py-1 text-xs font-semibold" style={{ background: 'var(--yes-bg)', color: 'var(--yes)' }} data-score-final>Full time</span>
                ) : kept[f.fixture_id] ? (
                  <span className="flex-none text-xs text-ink-3" data-score-kept>Saved on phone</span>
                ) : null}
              </div>

              {(['home', 'away'] as const).map((side) => (
                <div key={side} className="mt-2.5 flex items-center gap-2">
                  <p className={`min-w-0 flex-1 truncate text-[1.0625rem] ${done && s[side] > s[side === 'home' ? 'away' : 'home'] ? 'font-bold' : 'font-medium'}`}>
                    {(side === 'home' ? f.home_name : f.away_name) ?? 'To be decided'}
                  </p>
                  {playable && (
                    <button
                      onClick={() => tap(f, side, -1)}
                      disabled={s[side] === 0}
                      className="grid h-9 w-9 flex-none place-items-center rounded-full border text-lg leading-none text-ink-2 disabled:opacity-30"
                      style={{ borderColor: 'var(--line)' }}
                      aria-label={`Take a goal off ${(side === 'home' ? f.home_name : f.away_name) ?? side}`}
                      data-score-minus={side}
                    >
                      −
                    </button>
                  )}
                  {(known || done) && (
                    <span className="w-9 flex-none text-center text-[1.625rem] font-bold leading-none tabular-nums" data-score-value={side}>{s[side]}</span>
                  )}
                  {playable && (
                    <button
                      onClick={() => tap(f, side, 1)}
                      className="grid h-[3.25rem] w-[3.25rem] flex-none place-items-center rounded-2xl text-[1.75rem] font-semibold leading-none"
                      style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }}
                      aria-label={`Goal to ${(side === 'home' ? f.home_name : f.away_name) ?? side}`}
                      data-score-plus={side}
                    >
                      +
                    </button>
                  )}
                </div>
              ))}

              {playable && (
                <button onClick={() => fullTime(f)} className="btn btn-quiet mt-3 w-full" data-full-time={f.fixture_id}>Full time</button>
              )}
              {done && f.can_score && (
                <Link href={`/competitions/${competitionId}/match/${f.fixture_id}`} className="tap mt-2.5 inline-block text-xs text-ink-3 underline underline-offset-2" data-score-fix>
                  {level ? 'Penalties ›' : 'Fix ›'}
                </Link>
              )}
            </div>
          )
        })}
      </div>

      {more && (
        <>
          <button onClick={() => setShowMore((v) => !v)} className="btn btn-quiet mt-4 w-full" data-score-more>{showMore ? 'Hide' : 'Whole draw'}</button>
          {showMore && <div className="-mx-3.5 mt-3">{more}</div>}
        </>
      )}
    </div>
  )
}
