'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { gameDayShort, kickOff, placeDate } from '@/lib/time'
import type { Centre, Fixture, LadderRow } from './match-centre'
import type { TeamLinkData, TeamLinkEntry } from './load'
import { FollowPush, stopTeamPush } from './follow-push'

/**
 * A team, from the link somebody was sent (the simplicity rebuild, Joey,
 * 30 Nov 2026): "Parents open it with no account, tap Follow to see games,
 * results and ladder, add to calendar."
 *
 * The address names the team (`?division=…&team=<entry>`), or the reader
 * taps one. FOLLOWING LIVES ON THIS PHONE AND NOWHERE ELSE — one line of
 * localStorage per competition. Nothing about the reader is sent anywhere,
 * no session is read, no cookie is set: the page stays the cached, public
 * page its comment promises, and everything here is drawn from the two
 * public reads the server already made.
 *
 * Rendered only when the link carries a team, this phone follows one, or the
 * organiser's switch (`team_links`, the wizard's) is on. For every other
 * competition it is nothing, and the match centre is what it always was.
 */

// ------------------------------------------------------------------ the phone
const FOLLOW = 'squadroom.follow'
const MINE = 'squadroom.mine'
const EVENT = 'squadroom:follow'

function readMap(key: string): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '{}')
    return v && typeof v === 'object' ? (v as Record<string, string>) : {}
  } catch {
    return {}
  }
}
function writeMap(key: string, slug: string, entry: string | null) {
  try {
    const all = readMap(key)
    if (entry) all[slug] = entry
    else delete all[slug]
    localStorage.setItem(key, JSON.stringify(all))
  } catch {
    // A private window keeps nothing; the follow lasts as long as the page.
  }
  window.dispatchEvent(new Event(EVENT))
}
function subscribe(fn: () => void) {
  window.addEventListener(EVENT, fn)
  window.addEventListener('storage', fn)
  window.addEventListener('popstate', fn)
  return () => {
    window.removeEventListener(EVENT, fn)
    window.removeEventListener('storage', fn)
    window.removeEventListener('popstate', fn)
  }
}
// One string per snapshot, so React can compare it: [search, followed, mine, picked].
let picked: string | null | undefined
function pick(id: string | null) {
  picked = id
  window.dispatchEvent(new Event(EVENT))
}
const snapshotFor = (slug: string) => () =>
  JSON.stringify([window.location.search, readMap(FOLLOW)[slug] ?? '', readMap(MINE)[slug] ?? '', picked === undefined ? '?' : (picked ?? '')])
const serverSnapshot = () => ''

/** The claim page marks the team this phone asked for, so the public page can lead back to it. */
export function rememberMine(slug: string, entry: string | null) {
  writeMap(MINE, slug, entry)
}

// ------------------------------------------------------------------ the header and the view
export function TeamLink({
  slug, centre, link, division, onDivision, onTeamView, whole, onWhole, liveNow,
}: {
  slug: string
  centre: Centre
  link: TeamLinkData | null
  division: string
  /** The link's division, once read from the address. */
  onDivision: (d: string) => void
  /** True while a followed team's view stands in for the whole draw. */
  onTeamView: (on: boolean) => void
  whole: boolean
  onWhole: (on: boolean) => void
  /** 0343: the scores the Today list is showing, so this header and that list never disagree. Absent without the live page. */
  liveNow?: Record<string, { home: number; away: number }>
}) {
  const snap = useSyncExternalStore(subscribe, snapshotFor(slug), serverSnapshot)
  const [search, followed, mine, chosen] = (snap ? JSON.parse(snap) : ['', '', '', '?']) as string[]
  const params = new URLSearchParams(search)
  const fromAddress = params.get('team') ?? ''
  const addressDivision = params.get('division') ?? ''
  const teamId = chosen !== '?' ? chosen : fromAddress || followed
  const team = link?.entries.find((e) => e.id === teamId) ?? null
  const following = Boolean(team) && followed === team?.id

  useEffect(() => {
    if (addressDivision) onDivision(addressDivision)
    // Once, when the address is first read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addressDivision])
  useEffect(() => {
    if (team && team.division !== division && !whole) onDivision(team.division)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team?.id])
  useEffect(() => {
    onTeamView(following)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [following])

  if (!snap || !link) return null

  const choose = (id: string | null) => {
    onWhole(false)
    pick(id)
  }

  // No team in hand: with the organiser's switch on, the division's teams to tap.
  if (!team) {
    if (!link.team_links) return null
    const teams = link.entries.filter((e) => e.division === division || centre.divisions.length <= 1)
    if (teams.length === 0) return null
    return (
      <section className="px-3.5 pt-3.5" data-team-pick>
        <p className="eyebrow px-1">Your team</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {teams.map((t) => (
            <button
              key={t.id}
              onClick={() => choose(t.id)}
              className="rounded-full border px-3.5 py-2 text-sm font-semibold"
              style={{ borderColor: 'var(--line)', background: 'var(--surface)' }}
              data-team-chip={t.id}
            >
              {t.name}
            </button>
          ))}
        </div>
      </section>
    )
  }

  const here = `/c/${slug}?${new URLSearchParams({ division: team.division, team: team.id }).toString()}`
  const claimHref = `/c/${slug}/mine?team=${team.id}`
  const where = [team.division, team.group ? (/^group /i.test(team.group) ? team.group : `Group ${team.group}`) : null].filter(Boolean).join(' · ')

  if (!following) {
    return (
      <section className="px-3.5 pt-3.5" data-team-header={team.id}>
        <div className="card pad">
          <p className="eyebrow">{where}</p>
          <h2 className="display mt-0.5 text-[1.625rem] leading-tight">{team.name}</h2>
          <button
            onClick={() => { writeMap(FOLLOW, slug, team.id); choose(team.id) }}
            className="btn mt-3.5 w-full text-[1.0625rem]"
            style={{ minHeight: 54 }}
            data-follow={team.id}
          >
            Follow {team.name}
          </button>
          <div className="mt-2.5 flex items-center justify-between gap-3">
            {mine === team.id ? (
              <a href={claimHref} className="tap text-sm font-semibold underline underline-offset-4" data-my-team>My team ›</a>
            ) : team.claimed ? (
              <span className="text-sm text-ink-3" data-claimed>Claimed</span>
            ) : (
              <a href={claimHref} className="tap text-sm font-semibold underline underline-offset-4" data-claim={team.id}>This is my team</a>
            )}
            {link.team_links && (
              <button onClick={() => choose(null)} className="tap text-sm text-ink-2" data-other-team>Other teams</button>
            )}
          </div>
        </div>
      </section>
    )
  }

  // ---------------------------------------------------------------- following
  const tz = link.timezone
  const games = centre.fixtures
    .filter((f) => f.home_entry_id === team.id || f.away_entry_id === team.id)
    .sort((a, b) => (a.starts_at ?? '9').localeCompare(b.starts_at ?? '9'))
  const done = (f: Fixture) => f.status === 'final' || f.status === 'forfeit'
  const off = (f: Fixture) => f.status === 'cancelled' || f.status === 'bye'
  const toPlay = games.filter((f) => !done(f) && !off(f))
  const next = toPlay[0] ?? null
  const later = toPlay.slice(1)
  const results = games.filter(done).reverse()
  const table = (centre.ladder[team.division] ?? []).filter((r) => (r.group_label ?? '') === (team.group ?? ''))
  const opponent = (f: Fixture) => (f.home_entry_id === team.id ? f.away : f.home) ?? 'TBC'
  const live = next ? (liveNow ? liveNow[next.id] : link.live[next.id]) : undefined
  const oneDay = new Set(games.filter((g) => g.starts_at).map((g) => placeDate(g.starts_at as string, tz))).size <= 1

  return (
    <section className="px-3.5 pt-3.5" data-team-view={team.id}>
      <div className="flex items-start gap-3 px-1">
        <div className="min-w-0 flex-1">
          <p className="eyebrow">{where}</p>
          <h2 className="display mt-0.5 text-[1.625rem] leading-tight">{team.name}</h2>
        </div>
        <button
          onClick={() => { void stopTeamPush(team.id); writeMap(FOLLOW, slug, null); choose(team.id) }}
          className="mt-1 flex-none rounded-full px-3 py-1.5 text-xs font-semibold"
          style={{ background: 'var(--yes-bg)', color: 'var(--yes)' }}
          aria-label={`Following ${team.name}. Tap to stop.`}
          data-following={team.id}
        >
          Following ✓
        </button>
      </div>

      {/* 1. The next game: who, when, which field. */}
      <div className="card pad mt-3" data-next-game={next?.id ?? ''}>
        <p className="eyebrow">{next ? 'Next game' : 'No more games'}</p>
        {next ? (
          <>
            <p className="display mt-1 text-[1.375rem] leading-tight">v {opponent(next)}</p>
            <p className="mt-1 text-[0.9375rem]">
              {next.starts_at ? (
                <>
                  <span className="font-semibold" data-next-time>{kickOff(next.starts_at, tz)}</span>
                  <span className="text-ink-2"> · {gameDayShort(next.starts_at, tz)}</span>
                </>
              ) : (
                <span className="text-ink-2">Time to come</span>
              )}
            </p>
            {(next.field || next.venue) && (
              <p className="mt-0.5 text-sm text-ink-2" data-next-field>{[next.field, next.venue].filter(Boolean).join(' · ')}</p>
            )}
            {live && (
              <p className="mt-2 text-sm font-semibold" style={{ color: 'var(--brand-text)' }} data-live-score>
                {next.home} {live.home}–{live.away} {next.away} <span className="font-normal text-ink-3">· now</span>
              </p>
            )}
          </>
        ) : (
          <p className="mt-1 text-sm text-ink-2">All played.</p>
        )}
      </div>

      {games.some((g) => g.starts_at) && (
        <a href={`/c/${slug}/calendar/${team.id}.ics`} className="btn btn-quiet mt-2.5 w-full" data-add-calendar>
          Add to calendar
        </a>
      )}

      {/* 2. Its games still to play. */}
      {later.length > 0 && (
        <>
          <p className="eyebrow mt-5 px-1">Games</p>
          <div className="card mt-1.5 overflow-hidden" data-team-games={later.length}>
            {later.map((f) => (
              <a key={f.id} href={`/c/${slug}/game/${f.id}`} className="flex items-center gap-3 border-t px-3.5 py-3 text-sm first:border-t-0" style={{ borderColor: 'var(--line-2)' }} data-team-game={f.id}>
                <span className="w-[4.25rem] flex-none tabular-nums text-ink-2">
                  {f.starts_at ? kickOff(f.starts_at, tz) : '—'}
                  {f.starts_at && !oneDay && <span className="block text-xs text-ink-3">{gameDayShort(f.starts_at, tz)}</span>}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">v {opponent(f)}</span>
                  {f.round && f.round !== f.group_label && <span className="block truncate text-xs text-ink-3">{f.round}</span>}
                </span>
                <span className="flex-none text-xs text-ink-3">{f.status === 'postponed' ? 'Postponed' : (f.field ?? '')}</span>
              </a>
            ))}
          </div>
        </>
      )}

      {/* 3. Its results. */}
      {results.length > 0 && (
        <>
          <p className="eyebrow mt-5 px-1">Results</p>
          <div className="card mt-1.5 overflow-hidden" data-team-results={results.length}>
            {results.map((f) => {
              const home = f.home_entry_id === team.id
              const us = home ? f.home_score : f.away_score
              const them = home ? f.away_score : f.home_score
              const shown = us !== null && them !== null
              const mark = !shown ? '' : us > them ? 'W' : us < them ? 'L' : 'D'
              return (
                <a key={f.id} href={`/c/${slug}/game/${f.id}`} className="flex items-center gap-3 border-t px-3.5 py-3 text-sm first:border-t-0" style={{ borderColor: 'var(--line-2)' }} data-team-result={f.id}>
                  <span className="min-w-0 flex-1 truncate font-medium">v {opponent(f)}</span>
                  <span className="flex-none font-bold tabular-nums" style={{ color: 'var(--brand-text)' }}>{shown ? `${us}–${them}` : 'Played'}</span>
                  {mark && (
                    <span
                      className="w-6 flex-none rounded-md py-0.5 text-center text-xs font-bold"
                      style={mark === 'W' ? { background: 'var(--yes-bg)', color: 'var(--yes)' } : mark === 'L' ? { background: 'var(--no-bg)', color: 'var(--no)' } : { background: 'var(--surface-2)', color: 'var(--ink-2)' }}
                    >
                      {mark}
                    </span>
                  )}
                </a>
              )
            })}
          </div>
        </>
      )}

      {/* 4. Its group's ladder, the team picked out. */}
      {table.length > 0 && (
        <>
          <p className="eyebrow mt-5 px-1">{team.group ? (/^group /i.test(team.group) ? team.group : `Group ${team.group}`) : 'Ladder'}</p>
          <TeamLadder rows={table} teamId={team.id} />
        </>
      )}

      <button onClick={() => onWhole(!whole)} className="btn btn-quiet mt-5 w-full" data-whole-draw>
        {whole ? 'Hide the draw' : 'Whole draw'}
      </button>

      {/* 0327: pushes to this phone with no account; the account sign-in stays, small, inside it. */}
      <FollowPush slug={slug} team={team} signInHref={`/signin?next=${encodeURIComponent(here)}`} />

      {/* Small, last: for a coach. */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 px-1 text-sm">
        {mine === team.id ? (
          <a href={claimHref} className="tap text-ink-2 underline underline-offset-4" data-my-team>My team ›</a>
        ) : team.claimed ? (
          <span className="text-ink-3" data-claimed>Claimed</span>
        ) : (
          <a href={claimHref} className="tap text-ink-2 underline underline-offset-4" data-claim={team.id}>This is my team</a>
        )}
      </div>
    </section>
  )
}

function TeamLadder({ rows, teamId }: { rows: LadderRow[]; teamId: string }) {
  return (
    <div className="card mt-1.5 overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-ink-3">
            <th className="px-3 py-2 text-left font-semibold">Team</th>
            <th className="px-1.5 py-2 text-right font-semibold">P</th>
            <th className="px-1.5 py-2 text-right font-semibold">W</th>
            <th className="px-1.5 py-2 text-right font-semibold">D</th>
            <th className="px-1.5 py-2 text-right font-semibold">L</th>
            <th className="px-1.5 py-2 text-right font-semibold">GD</th>
            <th className="px-3 py-2 text-right font-semibold">Pts</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const us = r.entry_id === teamId
            return (
              <tr
                key={r.entry_id}
                className="border-t"
                style={{ borderColor: 'var(--line-2)', ...(us ? { background: 'color-mix(in srgb, var(--brand) 9%, transparent)' } : {}) }}
                data-team-ladder-row={r.entry_id}
                data-us={us ? '1' : undefined}
                data-points={r.points}
                data-position={i + 1}
              >
                <td className={`px-3 py-2.5 ${us ? 'font-semibold' : ''}`}>
                  <span className="mr-2 tabular-nums text-ink-3">{i + 1}</span>
                  {r.team_name}
                </td>
                <td className="px-1.5 py-2.5 text-right tabular-nums text-ink-2">{r.played}</td>
                <td className="px-1.5 py-2.5 text-right tabular-nums text-ink-2">{r.won}</td>
                <td className="px-1.5 py-2.5 text-right tabular-nums text-ink-2">{r.drawn}</td>
                <td className="px-1.5 py-2.5 text-right tabular-nums text-ink-2">{r.lost}</td>
                <td className="px-1.5 py-2.5 text-right tabular-nums text-ink-2">{r.goal_difference > 0 ? `+${r.goal_difference}` : r.goal_difference}</td>
                <td className="px-3 py-2.5 text-right font-bold tabular-nums">{r.points}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export type { TeamLinkEntry }
