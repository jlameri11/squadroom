'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { AppBar, Screen } from '@/components/app-shell'
import { LeagueGamesList } from './league-games-list'
import type { LeagueData } from '@/lib/hooks/use-league-games'
import { useSimple } from '@/lib/simple'
import { placeDate } from '@/lib/time'
import { WhenOn } from '@/components/when-on'

/**
 * The Fixtures tab for the people who run a league.
 *
 * It used to be the club's screen, which reads the organisation's own
 * events — and a league has none, so its organiser was told "Nothing coming
 * up for your teams" on a weekend with nine games. This is the league's own
 * draw: every division's games for the next sixty days, by day.
 *
 * What the club's screen offers above its list — add weekly training, import
 * a draw into the club, call off the club's day, the club's weekend card —
 * is not a league's: a league changes its games on the draw, so the two
 * links here go there (the draw and call-offs; the referees).
 */
export function LeagueFixtures({ data, onChanged }: { data: LeagueData; /** After a result is saved here: read the games again. */ onChanged?: () => void }) {
  const [division, setDivision] = useState<string | null>(null)
  const games = data.games ?? []
  const divisions = [...new Set(games.map((g) => g.division).filter((d): d is string => Boolean(d)))].sort((a, b) =>
    a.localeCompare(b, 'en', { numeric: true })
  )
  const shown = division ? games.filter((g) => g.division === division) : games
  const current = data.current
  const several = (data.competitions ?? []).length > 1

  // The day headings stick below the division chips, as the club's do below
  // its filter bar (Screen is the one scroll container).
  const barRef = useRef<HTMLDivElement>(null)
  const [barHeight, setBarHeight] = useState(0)
  useEffect(() => {
    const el = barRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setBarHeight(el.offsetHeight))
    ro.observe(el)
    setBarHeight(el.offsetHeight)
    return () => ro.disconnect()
  }, [divisions.length])

  const simple = useSimple()
  // The lean app: the next match days, whole days at a time, until there are
  // a dozen games on the screen; the rest of the season is one tap away.
  const [more, setMore] = useState(false)
  const listed = (() => {
    if (!simple || more) return shown
    const out: typeof shown = []
    let day = ''
    for (const g of shown) {
      const d = placeDate(g.starts_at, data.academy.timezone)
      if (d !== day && out.length >= 12) break
      day = d
      out.push(g)
    }
    return out
  })()
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col" data-league-fixtures>
      <AppBar
        title="Fixtures"
        meta={simple ? undefined : division ? `${shown.length} of ${games.length} · next ${data.days} days` : `${data.academy.name} · next ${data.days} days`}
      />
      <Screen>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b px-4 py-2.5" style={{ borderColor: 'var(--line-2)' }}>
          <Link
            href={current ? `/competitions/${current}?tab=run` : '/competitions'}
            className="tap text-sm font-semibold"
            style={{ color: 'var(--brand-text)' }}
            data-league-draw
          >
            Change the draw ›
          </Link>
          <WhenOn feature="referees" orgId={data.academy.id}>
          <Link
            href={current ? `/competitions/${current}?tab=referees` : '/competitions'}
            className="tap text-sm font-semibold"
            style={{ color: 'var(--brand-text)' }}
            data-league-referees
          >
            Referees ›
          </Link>
          </WhenOn>
          {several && (
            <Link href="/competitions" className="tap text-sm text-ink-3 underline underline-offset-4">
              All competitions
            </Link>
          )}
        </div>

        {divisions.length > 1 && (
          <div ref={barRef} className="sticky top-0 z-20 border-b backdrop-blur" style={{ background: 'var(--paper-blur)', borderColor: 'var(--line-2)' }}>
            <div className="flex gap-2 overflow-x-auto px-4 py-2" role="group" aria-label="Division">
              {[null, ...divisions].map((d) => (
                <button
                  key={d ?? 'all'}
                  aria-pressed={division === d}
                  onClick={() => setDivision(d)}
                  className="flex-none rounded-full border px-3 py-1.5 text-xs font-semibold"
                  style={division === d
                    ? { background: 'var(--brand)', borderColor: 'var(--brand)', color: 'var(--brand-ink)' }
                    : { borderColor: 'var(--line)', background: 'var(--surface)', color: 'var(--ink-2)' }}
                  data-league-division={d ?? 'all'}
                >
                  {d ?? 'All divisions'}
                </button>
              ))}
            </div>
          </div>
        )}

        {games.length === 0 ? (
          <div className="card m-4 p-6 text-center" data-league-empty>
            <p className="text-sm text-ink-2">
              {current ? `No games drawn in the next ${data.days} days.` : 'No competition yet.'}
            </p>
            <Link
              href={current ? `/competitions/${current}?tab=run` : '/competitions/new'}
              className="mt-3 inline-block rounded-xl px-4 py-2.5 text-sm font-semibold text-brand-ink"
              style={{ background: 'var(--brand)' }}
            >
              {current ? 'Go to the draw' : 'Start a competition'}
            </Link>
          </div>
        ) : (
          <>
          <LeagueGamesList games={listed} tz={data.academy.timezone} stickyTop={barHeight} showCompetition={several} canScore={Boolean(data.can_enter)} onChanged={onChanged} />
          {listed.length < shown.length && (
            <div className="px-4 pb-2 pt-4">
              <button type="button" onClick={() => setMore(true)} className="card w-full p-3 text-center text-sm font-semibold" style={{ color: 'var(--brand-text)' }} data-show-more>
                Show more
              </button>
            </div>
          )}
          </>
        )}
      </Screen>
    </div>
  )
}
