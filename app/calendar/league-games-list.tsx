'use client'

import Link from 'next/link'
import { useState } from 'react'
import { kickOff, gameDay, placeDate } from '@/lib/time'
import { Sheet } from '@/components/sheet'
import { createClient } from '@/lib/supabase/client'
import { gameHref, needsResult, type LeagueGame } from '@/lib/hooks/use-league-games'
import { useFeatures } from '@/lib/features'

/**
 * A league's games, grouped by day — the same look as the club's Fixtures
 * list (calendar-list.tsx): a sticky day heading, then a row per game with
 * the time on the left.
 *
 * A row is the game as the organiser reads it: time, home v away, the
 * division and where it is played; on the right, what state it is in — the
 * score once played, "Result needed" (orange: it is waiting on them) once
 * the game has been and no score is in, "No referee yet" for a game in the
 * next seven days with nobody on it (the same week Home's strip counts).
 * A tap opens the game's own page, where the organiser reads both sheets
 * and rules on a dispute. A game waiting on a result offers "Enter result"
 * in place, for the people who may enter one.
 */
export function LeagueGamesList({
  games,
  tz,
  stickyTop = 0,
  sticky = true,
  showCompetition = false,
  counts = true,
  canScore = false,
  onChanged,
}: {
  games: LeagueGame[]
  tz: string
  stickyTop?: number
  /** False inside a card on Home, where nothing scrolls under a heading. */
  sticky?: boolean
  /** Only when the league has more than one competition on at once. */
  showCompetition?: boolean
  /** False where only some of a day's games are listed (Home), so the heading does not miscount. */
  counts?: boolean
  /** May enter a result (the competition's organiser): a game waiting on one offers it in place. */
  canScore?: boolean
  /** Told after a result is saved, to read the games again. */
  onChanged?: () => void
}) {
  const [scoring, setScoring] = useState<LeagueGame | null>(null)
  // Referees are a feature a league adds in the lean app (always on in the full one).
  const referees = useFeatures().on('referees')
  const days = new Map<string, LeagueGame[]>()
  for (const g of games) {
    const key = placeDate(g.starts_at, tz)
    days.set(key, [...(days.get(key) ?? []), g])
  }
  // Read once when the list mounts: "today" must not change between renders.
  const [now] = useState(() => Date.now())
  const today = placeDate(new Date(now), tz)
  const tomorrow = placeDate(new Date(now + 864e5), tz)

  return (
    <div data-league-games={games.length}>
      {scoring && (
        <EnterResult
          game={scoring}
          onClose={() => setScoring(null)}
          onSaved={() => {
            setScoring(null)
            onChanged?.()
          }}
        />
      )}
      {[...days.entries()].map(([day, list]) => (
        <section key={day} data-league-day={day}>
          <h2
            className={`eyebrow border-b px-4 py-2 ${sticky ? 'sticky z-10 backdrop-blur' : ''}`}
            style={{ top: stickyTop, background: sticky ? 'var(--paper-blur)' : undefined, borderColor: 'var(--line-2)' }}
          >
            {day === today ? 'Today' : day === tomorrow ? 'Tomorrow' : gameDay(list[0].starts_at, tz)}
            {counts && <span className="font-normal normal-case tracking-normal text-ink-3"> · {list.length} {list.length === 1 ? 'game' : 'games'}</span>}
          </h2>

          {list.map((g) => {
            const off = g.status === 'cancelled' || g.status === 'postponed'
            const played = g.status === 'final' || g.status === 'forfeit'
            const state =
              g.status === 'forfeit' ? <span className="tag">Forfeit</span>
              : g.status === 'cancelled' ? <span className="tag" style={{ background: 'var(--no-bg)', color: 'var(--no)' }}>Called off</span>
              : g.status === 'postponed' ? <span className="tag">Postponed</span>
              : g.status === 'bye' ? <span className="tag">Bye</span>
              : g.status === 'final' ? null
              : needsResult(g, now) ? <span className="pill">Result needed</span>
              : g.status === 'in_progress' ? <span className="tag" style={{ background: 'var(--yes-bg)', color: 'var(--yes)' }}>Live</span>
              : referees && !g.has_referee && new Date(g.starts_at).getTime() - now < 7 * 864e5 ? <span className="text-xs text-ink-3">No referee yet</span>
              : null
            const wantsResult = needsResult(g, now)
            return (
              <div
                key={g.id}
                className={`row flex-col items-stretch gap-2 ${off ? 'opacity-60' : ''}`}
                style={{ borderColor: 'var(--line-2)' }}
                data-league-game={g.id}
              >
                <Link href={gameHref(g)} className="flex items-start gap-3">
                  <span className="display mt-0.5 w-14 flex-none text-[0.9375rem] tabular-nums" style={{ color: 'var(--brand-text)' }}>
                    {kickOff(g.starts_at, tz)}
                  </span>

                  <span className="min-w-0 flex-1">
                    <span className="block font-medium leading-snug">
                      {g.home} <span className="font-normal text-ink-3">v</span> {g.away}
                    </span>
                    <span className="block truncate text-sm text-ink-3">
                      {[g.division, [g.venue, g.field].filter(Boolean).join(', ') || null, showCompetition ? g.competition : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    {/* What state it is in, under the game rather than beside
                        it: beside it, "Result needed" took a third of a phone's
                        width and broke every pair of names over three lines. */}
                    {(state || g.disputed) && !(wantsResult && canScore) && (
                      <span className="mt-1 flex flex-wrap items-center gap-1.5" data-league-state>
                        {state}
                        {g.disputed && <span className="pill">Disputed</span>}
                      </span>
                    )}
                  </span>

                  {played && g.home_score !== null && g.away_score !== null && (
                    <span className="display flex-none text-[0.9375rem] tabular-nums" style={{ color: 'var(--brand-text)' }}>
                      {g.home_score}–{g.away_score}
                    </span>
                  )}
                </Link>

                {/* The game has been and no score is in: for the people who
                    may enter one, the orange label IS the button — two
                    numbers and Save, the run sheet's own quick entry. The
                    row itself still opens the game (sheets, a dispute). */}
                {wantsResult && canScore && (
                  <button
                    onClick={() => setScoring(g)}
                    className="ml-[4.25rem] self-start rounded-full px-3 py-1.5 text-xs font-semibold"
                    style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
                    data-enter-result={g.id}
                  >
                    Enter result
                  </button>
                )}
              </div>
            )
          })}
        </section>
      ))}
    </div>
  )
}

/**
 * The organiser's quick entry, in place: the two scores and Save.
 *
 * The same write as the run sheet's "Score" button (competition-view.tsx) —
 * the fixture's two scores, final, with when — under the same policy
 * (fixtures_write: the competition's organiser), so nothing here is a second
 * rule about who may enter a result. A refusal says so in a sentence.
 */
export function EnterResult({ game, onClose, onSaved }: { game: LeagueGame; onClose: () => void; onSaved: () => void }) {
  const [home, setHome] = useState('')
  const [away, setAway] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const whole = (v: string) => /^\d{1,3}$/.test(v)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!whole(home) || !whole(away)) return
    setBusy(true)
    setError(null)
    const { data, error } = await createClient()
      .from('fixtures')
      .update({ home_score: Number(home), away_score: Number(away), status: 'final', score_entered_at: new Date().toISOString() })
      .eq('id', game.id)
      .select('id')
    setBusy(false)
    // No row back with no error is the policy saying no.
    if (error || !data?.length) return setError("That result didn't save. Only the people who run the competition can enter one.")
    onSaved()
  }

  return (
    <Sheet onClose={onClose}>
      <form onSubmit={save} data-result-form={game.id}>
        <h2 className="display text-xl">Enter the result</h2>
        <p className="mb-3 mt-0.5 text-sm text-ink-3">{[game.division, game.round].filter(Boolean).join(' · ')}</p>
        <div className="flex flex-col gap-3">
          {([['home', game.home, home, setHome], ['away', game.away, away, setAway]] as const).map(([side, name, value, set]) => (
            <label key={side} className="flex items-center gap-3">
              <span className="min-w-0 flex-1 font-medium">{name}</span>
              <input
                value={value}
                onChange={(e) => set(e.target.value.replace(/\D/g, '').slice(0, 3))}
                inputMode="numeric"
                autoFocus={side === 'home'}
                placeholder="0"
                aria-label={`${name} score`}
                className="w-20 flex-none rounded-xl border border-[var(--line)] px-3 py-3 text-center text-lg tabular-nums"
                data-result-score={side}
              />
            </label>
          ))}
        </div>

        {error && <p className="mt-3 text-sm" style={{ color: 'var(--no)' }}>{error}</p>}

        <div className="mt-4 flex gap-2">
          <button
            type="submit"
            disabled={busy || !whole(home) || !whole(away)}
            className="flex-1 rounded-xl px-4 py-3 font-medium text-brand-ink disabled:opacity-50"
            style={{ background: 'var(--brand)' }}
          >
            {busy ? 'Saving…' : 'Save the result'}
          </button>
          <button type="button" onClick={onClose} className="rounded-xl border border-[var(--line)] px-4 py-3">
            Cancel
          </button>
        </div>
        <p className="mt-3 text-xs text-ink-2">It goes on the ladder at once. The sheets, the cards and a dispute are on the game&apos;s own page.</p>
      </form>
    </Sheet>
  )
}
