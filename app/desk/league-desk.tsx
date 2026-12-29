'use client'

import Link from 'next/link'
import { askDesk, weekendGames } from '@/components/desk/desk-chrome'
import { gameHref, type LeagueGame } from '@/lib/hooks/use-league-games'
import { resultsToEnter, type DeskData } from '@/lib/desk/use-desk-data'
import { count } from '@/lib/plural'
import { gameDayShort, kickOff, placeDate } from '@/lib/time'
import { money } from '@/lib/money'
import { Band, Box, DeskSkeleton, Do, Kpi, Look, Need, NeedsBox, headline, pct, points } from './desk-parts'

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
  // The number is Home's own count; `results` is the newest forty of them, to name and to open.
  const toEnter = resultsToEnter(data)
  const needs = (results.length > 0 ? 1 : 0) + (noReferee.length > 0 ? 1 : 0)
  const vs = (g: LeagueGame) => `${g.home} v ${g.away}`

  // By ground, the busiest first; a game with no ground yet is its own group.
  const byGround = new Map<string, LeagueGame[]>()
  for (const g of weekend) byGround.set(g.venue ?? 'No ground yet', [...(byGround.get(g.venue ?? 'No ground yet') ?? []), g])
  const grounds = [...byGround.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))

  // design/dashboard-organiser (23 Dec 2026): the band, a KPI row, Needs you, the weekend by ground, the competitions.
  const disputes = weekend.filter((g) => g.disputed)
  const needsAll = needs + (disputes.length > 0 ? 1 : 0)
  const rounds = [...new Set(weekend.map((g) => g.round).filter(Boolean))]
  const entered = league.entered.find((c) => c.competition_id === current) ?? null
  const days = [...new Set(weekend.map((g) => placeDate(g.starts_at, tz)))]
  const dayWord = days.length === 1 ? (days[0] === league.today ? 'Today' : gameDayShort(weekend[0].starts_at, tz).split(' ')[0]) : 'This weekend'
  const k = data.kpis?.kind === 'league' ? data.kpis : null
  const res = k?.results ?? null
  const fees = k?.entry_fees ?? null
  const withRef = weekend.filter((g) => g.has_referee).length
  const SHOW = 5

  return (
    <div className="desk-home" data-desk-home="league" data-org={league.academy_id}>
      <Band
        tz={tz}
        also={rounds.length === 1 ? String(rounds[0]) : null}
        headline={headline([[weekend.length, 'game this weekend', 'games this weekend']])}
        sub={weekend.length > 0 ? [count(grounds.length, 'ground'), entered ? count(entered.clubs, 'club') : null].filter(Boolean).join(' · ') : null}
        data-desk-needs-line={needsAll}
      />

      <div className="desk-kpis" data-desk-kpis>
        <Kpi id="results" label="Results in · last 7 days" value={res && res.this.total > 0 ? `${res.this.in}/${res.this.total}` : null} trend={res && res.this.total > 0 && res.last.total > 0 ? points(pct(res.this.in, res.this.total), pct(res.last.in, res.last.total), 'the week before') : null} note={res && res.this.total === 0 ? 'No games played this week' : null} />
        <Kpi
          id="referees"
          label="Referees appointed"
          value={referees && weekend.length > 0 ? `${withRef}/${weekend.length}` : null}
          trend={referees && weekend.length > 0 && withRef < weekend.length ? { dir: 'down', text: `${count(weekend.length - withRef, 'game')} uncovered` } : null}
          note={!referees ? 'Referees not added' : weekend.length === 0 ? 'No games this weekend' : 'Every game covered'}
        />
        <Kpi id="entry_fees" label="Entry fees paid" value={fees && fees.total > 0 ? `${fees.paid}/${fees.total}` : null} note={!fees ? 'For the league’s staff to see' : fees.total === 0 ? 'No entry fees set' : fees.owed_cents > 0 ? `${money(fees.owed_cents)} still to come` : 'All in'} />
        <Kpi id="notice" label="Last notice seen" value={null} note="Counted on the notice itself" />
      </div>

      <div className="desk-panels">
        <NeedsBox empty={needsAll === 0} title="Needs you">
          {results.length > 0 && (
            <Need id="results" title={`${count(toEnter, 'result')} to enter`} sub={results.slice(0, 2).map(vs).join(', ')}>
              <Do onClick={() => askDesk({ kind: 'enter_result', id: results[0].id })} data-desk-do="results" data-desk-game={results[0].id}>Enter results</Do>
              <Look href={`${base}?tab=run`}>All games</Look>
            </Need>
          )}
          {noReferee.length > 0 && (
            <Need id="referees" title={`${count(noReferee.length, 'game')} this weekend with no referee`} sub={noReferee.slice(0, 2).map(vs).join(', ')}>
              <Look href={`${base}?tab=referees`} data-desk-look="referees">Appoint referees</Look>
            </Need>
          )}
          {disputes.length > 0 && (
            <Need id="disputes" title={`${count(disputes.length, 'match sheet dispute')}`} sub={disputes.slice(0, 2).map(vs).join(', ')}>
              <Look href={gameHref(disputes[0])} data-desk-look="dispute">Look</Look>
            </Need>
          )}
        </NeedsBox>

        <Box title={`${dayWord} by ground`} label="This weekend by ground" data-desk-weekend={weekend.length}>
          {weekend.length === 0 ? (
            <p className="mt-3 text-sm text-ink-3">No games this weekend.</p>
          ) : (
            <>
              {grounds.slice(0, 3).map(([ground, list]) => (
                <div key={ground} className="mt-3.5" data-desk-ground={ground}>
                  <div className="eyebrow pb-1">{ground} · {count(list.length, 'game')}</div>
                  {list.slice(0, SHOW).map((g) => (
                    <Link key={g.id} href={gameHref(g)} className="desk-gr" data-desk-game={g.id}>
                      <span className="score desk-gr-time">{g.status === 'final' || g.status === 'forfeit' ? `${g.home_score ?? 0}–${g.away_score ?? 0}` : kickOff(g.starts_at, tz).replace(/\s?(am|pm)$/i, '')}</span>
                      <span className="min-w-0 truncate">{vs(g)}</span>
                      {referees && g.status === 'scheduled' ? (
                        <span className={g.has_referee ? 'flex-none text-xs text-ink-3' : 'flex-none text-xs font-semibold'} style={g.has_referee ? undefined : { color: 'var(--no)' }}>{g.has_referee ? 'Referee on' : 'No ref'}</span>
                      ) : (
                        <span className="flex-none text-xs text-ink-3">{g.field ?? ''}</span>
                      )}
                    </Link>
                  ))}
                </div>
              ))}
              <Link href={`${base}?tab=run`} className="tap mt-3 inline-block text-sm font-semibold underline underline-offset-2" data-desk-look="draw">All {count(weekend.length, 'game')}</Link>
            </>
          )}
        </Box>

        {league.entered.length === 0 ? (
          <Box title="Competitions" label="Clubs entered" data-desk-entered={0}>
            <p className="mt-3 text-sm text-ink-3">
              Nothing running yet. <Link href="/competitions/new" className="tap underline underline-offset-2">Start a tournament</Link>
            </p>
          </Box>
        ) : (
          <Box title={league.entered.length === 1 ? league.entered[0].competition : 'Competitions'} label="Clubs entered" data-desk-entered={league.entered.length} action={<Link href="/competitions" className="tap text-sm font-semibold underline underline-offset-2">All competitions</Link>}>
            {league.entered.slice(0, 4).map((c) => (
              <Link key={c.competition_id} href={`/competitions/${c.competition_id}?tab=clubs`} className="block border-t py-3 first:border-t-0" style={{ borderColor: 'var(--line-2)' }} data-desk-competition={c.competition_id}>
                {league.entered.length > 1 && <span className="block truncate font-semibold">{c.competition}</span>}
                <span className="desk-stats desk-stats-3">
                  {([['Clubs', c.clubs], ['Teams', c.teams], ['Following', c.followers]] as [string, number | null][]).map(([label, n]) => (
                    <span key={label} className="block">
                      <span className="score desk-stat-s block">{n ?? '—'}</span>
                      <span className="eyebrow mt-1 block">{label}</span>
                    </span>
                  ))}
                </span>
                <span className="mt-2 block text-[0.8125rem] text-ink-3">
                  {[c.divisions > 0 ? count(c.divisions, 'division') : null, c.invited > 0 ? `${c.invited} invited, not in yet` : null].filter(Boolean).join(' · ')}
                </span>
              </Link>
            ))}
          </Box>
        )}
      </div>
    </div>
  )
}
