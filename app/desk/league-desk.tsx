'use client'

import Link from 'next/link'
import { askDesk, weekendGames } from '@/components/desk/desk-chrome'
import { gameHref, type LeagueGame } from '@/lib/hooks/use-league-games'
import type { DeskData } from '@/lib/desk/use-desk-data'
import { count } from '@/lib/plural'
import { gameDayShort, kickOff, placeDate } from '@/lib/time'
import { Box, Chats, DeskSkeleton, Do, Greeting, Look, Need, NeedsBox } from './desk-parts'

/**
 * The league's desk (the Club desk, item 8 of Joey's brief, 20 Dec 2026):
 * this weekend's games by ground, results to enter, referees missing (where
 * the league added Referees) and the clubs entered.
 *
 * The games are `league_games`, the request the league's Fixtures tab makes;
 * the results and the clubs are `desk_league` (0338). A result is entered in
 * the same quick sheet the phone's Home opens, under the same policy.
 */
export function LeagueDesk({ data }: { data: DeskData }) {
  const home = data.home!
  const league = data.league
  const tz = league?.timezone ?? home.academy?.timezone ?? 'Australia/Sydney'
  if (!league || data.games.state === 'loading') return <DeskSkeleton />

  const games = data.games.state === 'ready' ? data.games.data : null
  const current = games?.current ?? games?.competitions[0]?.id ?? home.organiser?.current ?? null
  const base = current ? `/competitions/${current}` : '/competitions'
  const weekend = weekendGames(games?.games ?? [], league.today, tz)
  const referees = data.on('referees')
  const noReferee = referees ? weekend.filter((g) => !g.has_referee && g.status === 'scheduled') : []
  const results = league.results
  const needs = (results.length > 0 ? 1 : 0) + (noReferee.length > 0 ? 1 : 0)
  const vs = (g: LeagueGame) => `${g.home} v ${g.away}`

  // By ground, the busiest first; a game with no ground yet is its own group.
  const byGround = new Map<string, LeagueGame[]>()
  for (const g of weekend) byGround.set(g.venue ?? 'No ground yet', [...(byGround.get(g.venue ?? 'No ground yet') ?? []), g])
  const grounds = [...byGround.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))

  return (
    <div className="desk-home" data-desk-home="league" data-org={league.academy_id}>
      <div className="desk-main">
        <Greeting name={home.me?.name} tz={tz} needs={needs} ready />

        <Box
          title="This weekend"
          label="This weekend by ground"
          data-desk-weekend={weekend.length}
          action={<Link href={`${base}?tab=run`} className="text-sm font-semibold underline underline-offset-2">The draw</Link>}
        >
          {weekend.length === 0 ? (
            <p className="mt-3 text-sm text-ink-3">No games this weekend.</p>
          ) : (
            <div className="desk-cards mt-4">
              {grounds.map(([ground, list]) => (
                <div key={ground} className="desk-card" data-desk-ground={ground}>
                  <span className="eyebrow block truncate">{count(list.length, 'game')}</span>
                  <span className="mt-1.5 block truncate font-semibold">{ground}</span>
                  <div className="mt-2 flex flex-col">
                    {list.map((g) => (
                      <Link key={g.id} href={gameHref(g)} className="block border-t py-2 text-[0.8125rem]" style={{ borderColor: 'var(--line-2)' }} data-desk-game={g.id}>
                        <span className="block font-semibold">{placeDate(g.starts_at, tz) === league.today ? 'Today' : gameDayShort(g.starts_at, tz).split(' ')[0]} {kickOff(g.starts_at, tz)}{g.field ? ` · ${g.field}` : ''}</span>
                        <span className="block">{vs(g)}{g.status === 'final' || g.status === 'forfeit' ? ` · ${g.home_score ?? 0}–${g.away_score ?? 0}` : ''}</span>
                        <span className="block text-xs text-ink-3">
                          {[g.division, referees && g.status === 'scheduled' ? (g.has_referee ? 'Referee on' : 'No referee yet') : null].filter(Boolean).join(' · ')}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Box>

        <Box
          title="Clubs entered"
          label="Clubs entered"
          data-desk-entered={league.entered.length}
          action={<Link href="/competitions" className="text-sm font-semibold underline underline-offset-2">All competitions</Link>}
        >
          {league.entered.length === 0 ? (
            <p className="mt-3 text-sm text-ink-3">
              Nothing running yet. <Link href="/competitions/new" className="tap underline underline-offset-2">Start a tournament</Link>
            </p>
          ) : (
            <div className="desk-cards mt-4">
              {league.entered.map((c) => (
                <Link key={c.competition_id} href={`/competitions/${c.competition_id}?tab=clubs`} className="desk-card" data-desk-competition={c.competition_id}>
                  <span className="eyebrow block truncate">{c.competition}</span>
                  <span className="desk-h mt-2 block text-[2.5rem]" style={{ textTransform: 'none' }}>{count(c.clubs, 'club')}</span>
                  <span className="block text-[0.8125rem] text-ink-3">
                    {[count(c.teams, 'team'), c.divisions > 0 ? count(c.divisions, 'division') : null, c.invited > 0 ? `${c.invited} invited, not in yet` : null, c.followers ? `${c.followers} following` : null].filter(Boolean).join(' · ')}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </Box>
      </div>

      <aside className="desk-aside" aria-label="Needs you">
        <NeedsBox empty={needs === 0}>
          {results.length > 0 && (
            <Need id="results" title={`${count(results.length, 'result')} to enter`} sub={results.slice(0, 2).map(vs).join(', ')}>
              <Do onClick={() => askDesk({ kind: 'enter_result', id: results[0].id })} data-desk-do="results" data-desk-game={results[0].id}>Enter results</Do>
              <Look href={`${base}?tab=run`}>All games</Look>
            </Need>
          )}
          {noReferee.length > 0 && (
            <Need id="referees" title={`${count(noReferee.length, 'game')} this weekend with no referee`} sub={noReferee.slice(0, 2).map(vs).join(', ')}>
              <Look href={`${base}?tab=referees`} data-desk-look="referees">Appoint referees</Look>
            </Need>
          )}
        </NeedsBox>
        <Chats channels={data.chat?.channels} title="League chat" />
      </aside>
    </div>
  )
}
