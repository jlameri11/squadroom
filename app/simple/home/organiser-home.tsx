'use client'

import { useState } from 'react'
import Link from 'next/link'
import { EnterResult } from '@/app/calendar/league-games-list'
import { EnterTeam } from '@/app/competitions/enter-team'
import { gameHref, type LeagueGame } from '@/lib/hooks/use-league-games'
import { count } from '@/lib/plural'
import { Block, LineLink, More, Quiet, whenLine } from './block'
import type { OrganiserData } from './types'

/** How many divisions Home names before it hands over to the Teams tab. */
const DIVISION_ROWS = 4

/**
 * The organiser's lean Home (Joey's brief, Part 1.3): this weekend's games,
 * results to enter, teams entered.
 *
 * A result is entered right here — the row opens the two scores and Save,
 * the same quick entry the Fixtures tab has, under the same policy — and
 * "Enter a team" is the league's own form, drawn only for the people the
 * league lets enter one.
 */
export function OrganiserHome({ data, tz, onChanged }: { data: OrganiserData; tz: string; onChanged: () => void }) {
  const [scoring, setScoring] = useState<LeagueGame | null>(null)
  const [entering, setEntering] = useState(false)

  if (!data.runs) return <Quiet id="weekend">Nothing here to run yet.</Quiet>

  const weekend = data.weekend ?? { count: 0, games: [] }
  const results = data.results ?? { count: 0, games: [] }
  const divisions = data.divisions ?? []
  const competitions = data.competitions ?? []
  const several = competitions.length > 1
  const teams = divisions.reduce((n, d) => n + d.teams, 0)
  const shownDivisions = divisions.slice(0, DIVISION_ROWS)
  const vs = (g: LeagueGame) => `${g.home} v ${g.away}`

  return (
    <>
      {weekend.count === 0 ? (
        <Quiet id="weekend">
          No games this weekend.{' '}
          <Link href={data.current ? `/competitions/${data.current}?tab=run` : '/competitions/new'} className="tap underline underline-offset-2">
            {data.current ? 'The draw' : 'Start a competition'}
          </Link>
        </Quiet>
      ) : (
        <Block id="weekend" title="This weekend" action={<More href="/calendar">All {weekend.count}</More>}>
          <div className="card overflow-hidden" data-home-weekend={weekend.count}>
            {weekend.games.map((g) => (
              <LineLink key={g.id} href={gameHref(g)} title={vs(g)} sub={[whenLine(g.starts_at, tz), g.division].filter(Boolean).join(' · ')} data-home-game={g.id} />
            ))}
          </div>
        </Block>
      )}

      {results.count === 0 ? (
        <Quiet id="results">No results to enter.</Quiet>
      ) : (
        <Block id="results" title="Results to enter" count={results.count} action={results.count > results.games.length ? <More href="/calendar">All</More> : undefined}>
          <div className="card overflow-hidden" data-home-results={results.count}>
            {results.games.map((g) => (
              <div key={g.id} className="row min-h-[3rem] px-3.5 py-2" data-home-result={g.id}>
                <Link href={gameHref(g)} className="min-w-0 flex-1">
                  <span className="block truncate text-[0.9375rem] font-medium leading-snug">{vs(g)}</span>
                  <span className="block truncate text-xs text-ink-3">{[whenLine(g.starts_at, tz), g.division].filter(Boolean).join(' · ')}</span>
                </Link>
                <button
                  onClick={() => setScoring(g)}
                  aria-label={`Enter the result: ${vs(g)}`}
                  className="flex-none rounded-full px-3.5 py-2 text-xs font-semibold"
                  style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
                  data-home-enter={g.id}
                >
                  Enter
                </button>
              </div>
            ))}
          </div>
        </Block>
      )}

      {(divisions.length > 0 || data.can_enter) && (
        <Block
          id="teams"
          title={teams > 0 ? `Teams entered · ${teams}` : 'Teams entered'}
          action={
            <span className="flex items-center gap-4">
              {divisions.length > shownDivisions.length && <More href="/teams">All</More>}
              {data.can_enter && competitions.length > 0 && (
                <button onClick={() => setEntering(true)} className="tap text-xs font-semibold underline underline-offset-2" style={{ color: 'var(--brand-text)' }} data-home-enter-team>
                  + Enter a team
                </button>
              )}
            </span>
          }
        >
          {divisions.length === 0 ? (
            <p className="px-0.5 text-sm text-ink-3">No teams entered yet.</p>
          ) : (
            <div className="card overflow-hidden">
              {shownDivisions.map((d) => (
                <LineLink
                  key={`${d.competition_id}:${d.division}`}
                  href={`/competitions/${d.competition_id}`}
                  title={d.division}
                  sub={several ? d.competition : undefined}
                  right={<span className="flex-none text-sm text-ink-2 tabular-nums">{count(d.teams, 'team')}</span>}
                  data-home-division={d.division}
                />
              ))}
            </div>
          )}
        </Block>
      )}

      {scoring && (
        <EnterResult
          game={scoring}
          onClose={() => setScoring(null)}
          onSaved={() => {
            setScoring(null)
            onChanged()
          }}
        />
      )}
      {entering && <EnterTeam competitions={competitions} current={data.current ?? null} onClose={() => setEntering(false)} onEntered={onChanged} />}
    </>
  )
}
