'use client'

import Link from 'next/link'
import { LeagueGamesList } from './calendar/league-games-list'
import { gameDay, placeDate } from '@/lib/time'
import type { LeagueData } from '@/lib/hooks/use-league-games'

/** How many games Home lists before it hands over to the Fixtures tab. */
const HOME_ROWS = 3

/**
 * "Coming up" on a league organiser's Home: the league's own next games.
 *
 * The club's section reads the organisation's own events, and a league has
 * none — so this said "Nothing in the next three weeks" directly under a
 * strip that counted nine games this weekend. Both now come from the same
 * fixtures: the next day with games on it, the first few, and one link to
 * the rest. With nothing drawn it says so and points at the draw; it never
 * says "nothing" beside a count.
 */
export function HomeLeagueGames({ data, onChanged }: { data: LeagueData; /** After a result is saved here: read the games again. */ onChanged?: () => void }) {
  const tz = data.academy.timezone
  const games = data.games ?? []
  const firstDay = games[0] ? placeDate(games[0].starts_at, tz) : null
  const day = firstDay ? games.filter((g) => placeDate(g.starts_at, tz) === firstDay) : []
  const shown = day.slice(0, HOME_ROWS)
  const today = placeDate(new Date(), tz)

  return (
    <section className="px-3.5 pb-5 pt-4" data-home-league-games={games.length}>
      <div className="sect">
        <span className="eyebrow">Coming up</span>
        <Link href="/calendar" className="text-xs text-ink-3 underline underline-offset-2">
          {games.length > shown.length ? `All ${games.length} games` : 'All fixtures'}
        </Link>
      </div>

      {games.length === 0 ? (
        <div className="card p-6 text-center">
          <p className="text-sm text-ink-3">
            {data.current ? `No games drawn in the next ${data.days} days.` : 'No competition yet.'}
          </p>
          <Link
            href={data.current ? `/competitions/${data.current}?tab=run` : '/competitions/new'}
            className="mt-2 inline-block text-sm font-semibold underline underline-offset-4"
            style={{ color: 'var(--brand-text)' }}
          >
            {data.current ? 'Go to the draw' : 'Start a competition'}
          </Link>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <LeagueGamesList games={shown} tz={tz} sticky={false} counts={false} canScore={Boolean(data.can_enter)} onChanged={onChanged} showCompetition={(data.competitions ?? []).length > 1} />
          {day.length > shown.length && (
            <Link href="/calendar" className="row justify-between text-sm" style={{ color: 'var(--brand-text)' }}>
              <span className="font-semibold">
                {day.length - shown.length} more {firstDay === today ? 'today' : `on ${gameDay(day[0].starts_at, tz)}`}
              </span>
              <span className="flex-none text-lg text-ink-3">›</span>
            </Link>
          )}
        </div>
      )}
    </section>
  )
}
