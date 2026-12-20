'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { clubThemeCss } from '@/lib/brand/colour'
import { gameDay, kickOff } from '@/lib/time'
import { SponsorStrip, type PublicSponsor } from './sponsor-strip'
import { liveCount, liveScores, pauseFor, type LiveData, type LiveGame, type LiveState } from '@/lib/live-today'

/**
 * Every game today, by ground, live, for anyone (hiro item 2; 0343).
 *
 * One public read, `public_live_today`: today's games in the organiser's
 * timezone with a score and a state each. Clubs, teams and scores only —
 * the function reads no player, so there is none to show.
 *
 * LIVE WITHOUT A REFRESH is the same read asked again: every twelve seconds
 * while a game is on or about to start, once a minute while games are still
 * to come, every five minutes when the day is done, and not at all while the
 * tab is hidden. No socket, no table opened to a stranger, nothing stored
 * about whoever is reading.
 */
export type { LiveData, LiveGame, LiveState }
export { liveCount, liveScores, pauseFor }

/**
 * Today's games, kept fresh. `initial` is what the cached page was drawn
 * with (up to a minute old), so the first ask goes out as soon as the page
 * is in front of somebody.
 */
export function useLiveToday(slug: string, initial: LiveData | null, enabled = true): LiveData | null {
  const [data, setData] = useState<LiveData | null>(initial)
  useEffect(() => {
    if (!enabled || !slug) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let latest: LiveData | null = initial
    const visible = () => document.visibilityState === 'visible'
    const again = () => {
      clearTimeout(timer)
      if (!stopped && visible()) timer = setTimeout(() => void ask(), pauseFor(latest))
    }
    const ask = async () => {
      if (stopped || !visible()) return
      try {
        const { data: fresh, error } = await createClient().rpc('public_live_today', { p_slug: slug })
        if (!stopped && !error) {
          latest = (fresh as unknown as LiveData | null) ?? null
          // The switch taken away while the page is open: what was last read stays, and it asks rarely.
          if (latest) setData(latest)
        }
      } catch {
        // No signal at the ground: what is on screen stays, and the next ask tries again.
      }
      again()
    }
    const onVisibility = () => {
      clearTimeout(timer)
      if (visible()) void ask()
    }
    document.addEventListener('visibilitychange', onVisibility)
    void ask()
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
    // `initial` is the server's first copy; a new one arrives only with a new page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, enabled])
  return data
}

/** "Sunday 20 December" from the function's own date, which is already the organiser's day. */
function dayWords(date: string) {
  return gameDay(`${date}T12:00:00Z`, 'UTC')
}

function byGround(games: LiveGame[]) {
  const grounds = new Map<string, Map<string, LiveGame[]>>()
  for (const g of games) {
    const ground = g.ground || 'Ground to be confirmed'
    const fields = grounds.get(ground) ?? new Map<string, LiveGame[]>()
    const field = g.field ?? ''
    fields.set(field, [...(fields.get(field) ?? []), g])
    grounds.set(ground, fields)
  }
  // Kick-off order on each field; the function already sorted grounds and fields.
  for (const fields of grounds.values()) {
    for (const [k, list] of fields) fields.set(k, [...list].sort((a, b) => a.starts_at.localeCompare(b.starts_at)))
  }
  return grounds
}

/** The list itself: a ground, its fields, each field's games in kick-off order. */
export function TodayByGround({ data, slug }: { data: LiveData; slug: string }) {
  if (data.games.length === 0) {
    return (
      <p className="m-4 rounded-xl p-6 text-center text-sm text-ink-2" style={{ background: 'var(--surface-2)' }} data-live-none>
        No games today.{' '}
        {data.next_day ? <>The next games are on <span className="font-semibold" data-live-next-day={data.next_day}>{dayWords(data.next_day)}</span>.{' '}</> : null}
        <a href={`/c/${slug}`} className="underline underline-offset-4" data-live-fixtures>See the fixtures ›</a>
      </p>
    )
  }
  const grounds = byGround(data.games)
  return (
    <div className="px-3.5 pt-1" data-live-list={data.games.length}>
      {[...grounds.entries()].map(([ground, fields]) => (
        <section key={ground} className="mt-4" data-live-ground={ground}>
          <div className="sect">
            <h2 className="eyebrow">{ground}</h2>
            <span className="text-xs text-ink-3">{count([...fields.values()].flat().length)}</span>
          </div>
          <div className="card overflow-hidden">
            {[...fields.entries()].map(([field, games]) => (
              <div key={field} data-live-field={field}>
                {field && (
                  <p className="border-t px-3.5 py-1.5 text-xs font-semibold text-ink-2 first:border-t-0" style={{ borderColor: 'var(--line-2)', background: 'var(--surface-2)' }}>
                    {field}
                  </p>
                )}
                {games.map((g) => <GameRow key={g.id} g={g} tz={data.timezone} slug={slug} />)}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

/** Why a game is off, in the words the organiser picked from. "Other" says nothing more. */
const REASONS: Record<string, string> = { wet_weather: 'Wet weather', ground_closed: 'Ground closed', forfeit: 'Forfeit', not_enough_players: 'Not enough players' }

const count = (n: number) => (n === 1 ? '1 game' : `${n} games`)

function GameRow({ g, tz, slug }: { g: LiveGame; tz: string; slug: string }) {
  const on = g.state === 'live' || g.state === 'half_time'
  const scored = g.home_score !== null && g.away_score !== null
  const off = g.state === 'called_off' || g.state === 'postponed'
  const done = g.state === 'full_time' && scored
  const homeWon = done && (g.home_score as number) > (g.away_score as number)
  const awayWon = done && (g.away_score as number) > (g.home_score as number)
  const why = off && g.reason ? REASONS[g.reason] ?? null : null
  return (
    <a
      href={`/c/${slug}/game/${g.id}`}
      className="flex items-center gap-3 border-t px-3.5 py-3"
      style={{ borderColor: 'var(--line-2)' }}
      data-live-game={g.id}
      data-live-state={g.state}
    >
      <span className="w-[4.75rem] flex-none">
        <span className={`block text-sm tabular-nums ${off ? 'text-ink-3 line-through' : 'text-ink-2'}`} data-live-time>{kickOff(g.starts_at, tz)}</span>
        <StateMark g={g} />
      </span>
      <span className={`min-w-0 flex-1 text-[0.9375rem] leading-snug ${off ? 'text-ink-3' : ''}`}>
        <span className={`block truncate ${homeWon ? 'font-semibold' : ''}`} data-live-home>{g.home ?? 'TBC'}</span>
        <span className={`block truncate ${awayWon ? 'font-semibold' : ''}`} data-live-away>{g.away ?? 'TBC'}</span>
        {(g.division || why) && <span className="mt-0.5 block truncate text-xs text-ink-3" data-live-note>{[g.division, why].filter(Boolean).join(' · ')}</span>}
      </span>
      {scored && (
        <span
          className="flex-none text-right text-[1.0625rem] font-bold leading-snug tabular-nums"
          style={{ color: on ? 'var(--no)' : 'var(--brand-text)' }}
          data-live-score={`${g.home_score}-${g.away_score}`}
          aria-label={`${g.home ?? 'Home'} ${g.home_score}, ${g.away ?? 'Away'} ${g.away_score}`}
        >
          <span className="block">{g.home_score}</span>
          <span className="block">{g.away_score}</span>
        </span>
      )}
    </a>
  )
}

/** The state in a word or two, under the kick-off time. Colour only where it means something. */
function StateMark({ g }: { g: LiveGame }) {
  const small = 'mt-0.5 block text-xs'
  switch (g.state) {
    case 'live':
      return (
        <span className="mt-1 inline-block rounded-full px-2 py-0.5 text-[0.6875rem] font-bold uppercase tracking-wide" style={{ background: 'var(--no)', color: 'var(--no-ink)' }} data-live-mark="live">
          Live{g.minute ? ` ${g.minute}′` : g.half === 2 ? ' · 2nd half' : ''}
        </span>
      )
    case 'half_time':
      return <span className={`${small} font-semibold`} style={{ color: 'var(--no)' }} data-live-mark="half_time">Half time</span>
    case 'full_time':
      return <span className={`${small} text-ink-2`} data-live-mark="full_time">{g.forfeit ? 'Forfeit' : g.scores_hidden ? 'Played' : 'Full time'}</span>
    case 'called_off':
      return <span className={`${small} font-semibold`} style={{ color: 'var(--no)' }} data-live-mark="called_off">Called off</span>
    case 'postponed':
      return <span className={`${small} font-semibold`} style={{ color: 'var(--no)' }} data-live-mark="postponed">Postponed</span>
    case 'result_due':
      return <span className={`${small} text-ink-3`} data-live-mark="result_due">Result to come</span>
    default:
      return <span className={`${small} text-ink-3`} data-live-mark="not_started">Not started</span>
  }
}

/** The page at /c/{slug}/live. */
export function LiveTodayPage({
  slug, initial, brand = null, sponsors = [],
}: {
  slug: string
  initial: LiveData
  brand?: { primary: string | null; secondary: string | null; logo: string | null } | null
  sponsors?: PublicSponsor[]
}) {
  const fresh = useLiveToday(slug, initial)
  const data = fresh ?? initial
  const brandCss = brand?.primary ? clubThemeCss(brand.primary, brand.secondary, '[data-club-scope]') : ''
  const on = liveCount(data)
  return (
    <main className="mx-auto w-full max-w-lg pb-12" data-club-scope data-live-page={data.today}>
      {brandCss && <style>{brandCss}</style>}
      <header className="px-5 pb-5 pt-6" style={{ background: 'var(--bar)', color: 'var(--bar-ink)' }}>
        <a href={`/c/${slug}`} className="text-sm underline underline-offset-4" style={{ opacity: 0.8 }}>‹ {data.competition.name}</a>
        <div className="mt-3 flex items-center gap-2">
          {brand?.logo && (
            // eslint-disable-next-line @next/next/no-img-element -- the organiser's own file
            <img src={brand.logo} alt="" className="h-8 w-8 flex-none rounded-lg bg-white object-contain p-0.5" />
          )}
          <p className="eyebrow" style={{ color: 'inherit', opacity: 0.75 }}>Run by {data.competition.organiser}</p>
        </div>
        <h1 className="display mt-1 text-[1.875rem] leading-none">Today</h1>
        <p className="mt-1.5 text-sm" style={{ opacity: 0.8 }} data-live-summary>
          {dayWords(data.today)}
          {data.games.length > 0 ? ` · ${count(data.games.length)}` : ''}
          {on > 0 ? ` · ${on} live` : ''}
        </p>
      </header>
      <SponsorStrip sponsors={sponsors} slug={slug} />
      <TodayByGround data={data} slug={slug} />
      <p className="px-6 pt-6 text-center text-xs text-ink-3">
        {data.games.length > 0 ? 'Scores update by themselves. ' : ''}Clubs and scores only. No player names are published here.
      </p>
    </main>
  )
}
