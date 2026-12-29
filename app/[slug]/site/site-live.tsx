'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { kickOff } from '@/lib/time'
import { pauseFor, type LiveData } from '@/lib/live-today'
import type { ClubLive } from './load'

const WORDS: Record<ClubLive['games'][number]['state'], string> = {
  not_started: '',
  live: 'LIVE',
  half_time: 'HALF TIME',
  full_time: 'FULL TIME',
  called_off: 'CALLED OFF',
  postponed: 'POSTPONED',
  result_due: 'RESULT TO COME',
}

/**
 * Today's games of the club's teams, live (hiro item 36): what
 * `public_club_live_today` answers — the league's own public scores — asked
 * again at the pace the league's live page uses (twelve seconds while a
 * game is on, a minute while games are to come, five when the day is done,
 * never while the tab is hidden). No socket, nothing stored about the
 * reader, and never a player.
 *
 * The cached page draws `initial`; the box keeps its place whether or not
 * games arrive, so nothing below it moves.
 */
export function SiteLive({ slug, initial }: { slug: string; initial: ClubLive | null }) {
  const [data, setData] = useState<ClubLive | null>(initial)
  useEffect(() => {
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let latest: ClubLive | null = initial
    const visible = () => document.visibilityState === 'visible'
    const again = () => {
      clearTimeout(timer)
      if (!stopped && visible()) timer = setTimeout(() => void ask(), pauseFor(latest as unknown as LiveData | null))
    }
    const ask = async () => {
      if (stopped || !visible()) return
      try {
        const { data: fresh, error } = await createClient().rpc('public_club_live_today' as never, { p_slug: slug } as never)
        if (!stopped && !error && fresh) {
          latest = fresh as unknown as ClubLive
          setData(latest)
        }
      } catch {
        /* no signal: what is on screen stays */
      }
      again()
    }
    const onVisible = () => {
      if (visible()) void ask()
    }
    document.addEventListener('visibilitychange', onVisible)
    void ask()
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `initial` is the cached page's copy; the effect owns the fresh one
  }, [slug])

  const games = data?.games ?? []
  if (games.length === 0) return null
  const tz = data?.timezone ?? 'Australia/Sydney'
  const on = games.filter((g) => g.state === 'live' || g.state === 'half_time').length

  return (
    <section className="mt-5 rounded-md border" style={{ borderColor: 'var(--line)', borderTop: '4px solid var(--brand)' }} data-site-live data-live-count={on}>
      <div className="flex items-baseline justify-between gap-3 px-3.5 pt-3">
        <h2 className="display text-xl uppercase">Today</h2>
        <span className="text-xs text-ink-2" aria-live="polite">
          {on > 0 ? `${on} ${on === 1 ? 'game' : 'games'} on now` : `${games.length} ${games.length === 1 ? 'game' : 'games'}`}
        </span>
      </div>
      <ul className="px-3.5 pb-1.5">
        {games.map((g) => {
          const scored = !g.scores_hidden && g.home_score !== null && g.away_score !== null && g.state !== 'not_started' && g.state !== 'result_due'
          const live = g.state === 'live' || g.state === 'half_time'
          return (
            <li key={g.id} className="border-b py-2.5 last:border-b-0" style={{ borderColor: 'var(--line-2)' }} data-site-live-game={g.id} data-state={g.state}>
              <Link href={`/c/${g.competition_slug}/game/${g.id}`} className="block">
                {(['home', 'away'] as const).map((side) => (
                  <span key={side} className="flex items-center justify-between gap-3">
                    <span className={`min-w-0 truncate text-sm ${g.our_side === side ? 'font-semibold' : ''}`}>{(side === 'home' ? g.home : g.away) ?? '—'}</span>
                    <span className="display w-8 flex-none text-right text-xl tabular-nums">{scored ? (side === 'home' ? g.home_score : g.away_score) : ''}</span>
                  </span>
                ))}
                <span className="mt-0.5 flex items-center justify-between gap-3 text-xs">
                  <span className="min-w-0 truncate text-ink-3">{[g.ground, g.field].filter(Boolean).join(' · ')}</span>
                  <span className="flex-none font-semibold" style={{ color: live ? 'var(--no)' : 'var(--ink-2)' }}>
                    {g.state === 'not_started' ? kickOff(g.starts_at, tz) : WORDS[g.state]}
                    {g.state === 'live' && g.minute != null ? ` ${g.minute}'` : ''}
                    {g.scores_hidden && g.state !== 'not_started' ? ' · no score kept' : ''}
                  </span>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
