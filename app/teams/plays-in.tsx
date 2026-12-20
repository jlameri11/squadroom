'use client'

import Link from 'next/link'
import { getOrg } from '@/lib/org'
import { useFeatures } from '@/lib/features'
import { useScreen } from '@/lib/hooks/use-screen'

/**
 * What a club's teams play in, one tap from the table (hiro item 1, Joey
 * 20 Dec 2026: "a club's Teams and Fixtures show every league and tournament
 * its teams play in, with one tap to the table").
 *
 * Behind `competition_links`, off until the club adds it (More → Add
 * features). Off: nothing is asked for and nothing is drawn. On: one call,
 * `team_competitions` (0340), shared by Teams, Fixtures and a squad's page
 * through `useScreen`, so whichever opens second has it already.
 *
 * Team, competition and division names only: being in a competition together
 * shows the draw, never another club's people.
 */
export type PlaysIn = {
  team_id: string
  team: string
  /** The caller's own squad (they coach it, are in it, or their child is). */
  mine: boolean
  kind: 'league' | 'tournament' | 'imported'
  competition_id: string | null
  competition: string | null
  season: string | null
  organiser: string | null
  division: string | null
  /** False where there is no ladder to open: run elsewhere, or a division with its ladder off. */
  table: boolean
}

/** The rows, or none while the switch is off (and then no request either). */
export function usePlaysIn(orgId?: string | null): PlaysIn[] {
  const org = orgId ?? getOrg()
  const { on } = useFeatures(org)
  const enabled = Boolean(org) && on('competition_links')
  const { data } = useScreen<PlaysIn[]>('team_competitions', { p_academy: org ?? undefined }, { enabled })
  return enabled && Array.isArray(data) ? data : []
}

/** Where one tap lands: that division's table (the draw where a division has no ladder). */
export function tableHref(r: PlaysIn): string {
  if (r.kind === 'imported' || !r.competition_id) return `/teams/table/${r.team_id}`
  const division = r.division ? `&division=${encodeURIComponent(r.division)}` : ''
  return `/competitions/${r.competition_id}?tab=${r.table ? 'ladder' : 'run'}${division}`
}

const nameOf = (r: PlaysIn) => (r.kind === 'imported' ? 'League table' : r.competition ?? 'Competition')
const goes = (r: PlaysIn) => (r.table ? 'Table' : 'Draw')

/** Under a team's row on Teams, and on a squad's own page: one line per competition. */
export function TeamPlaysIn({ rows, inset = true }: { rows: PlaysIn[]; inset?: boolean }) {
  if (rows.length === 0) return null
  return (
    <ul data-plays-in={rows[0].team_id}>
      {rows.map((r) => (
        <li key={`${r.kind}:${r.competition_id ?? r.team_id}:${r.division ?? ''}`}>
          <Link
            href={tableHref(r)}
            className={`flex min-h-11 items-center gap-2 border-b py-2 pr-4 text-sm ${inset ? 'pl-[4.25rem]' : 'pl-4'}`}
            style={{ borderColor: 'var(--line-2)', background: 'var(--surface)' }}
            data-table-link={r.kind}
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{nameOf(r)}</span>
              {r.division && <span className="block truncate text-xs text-ink-3">{r.division}</span>}
            </span>
            <span className="flex-none font-semibold" style={{ color: 'var(--brand-text)' }}>{goes(r)} ›</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** A squad's own page (a coach with one squad lands here from the tab). */
export function SquadPlaysIn({ teamId, academyId }: { teamId: string; academyId?: string | null }) {
  // The imported division table is drawn on this page already, just below.
  const rows = usePlaysIn(academyId).filter((r) => r.team_id === teamId && r.kind !== 'imported')
  if (rows.length === 0) return null
  return (
    <section className="mt-6" data-squad-plays-in>
      <h2 className="eyebrow px-1 pb-2">Plays in</h2>
      <div className="card overflow-hidden [&_li:last-child_a]:border-b-0">
        <TeamPlaysIn rows={rows} inset={false} />
      </div>
    </section>
  )
}

/**
 * Fixtures: one compact strip, a chip per competition and division, each one
 * tap to its table. `only` narrows it to some squads by name (a coach's own).
 */
export function PlaysInStrip({ orgId, only }: { orgId?: string | null; only?: Set<string> | null }) {
  const all = usePlaysIn(orgId)
  const rows = only && only.size > 0 && all.some((r) => only.has(r.team)) ? all.filter((r) => only.has(r.team)) : all
  if (rows.length === 0) return null
  // Two squads in one division are one table.
  const seen = new Set<string>()
  const chips = rows.filter((r) => {
    const k = r.kind === 'imported' ? `i:${r.team_id}` : `${r.competition_id}:${r.division ?? ''}`
    return !seen.has(k) && seen.add(k)
  })
  return (
    <section className="px-4 pt-3" data-plays-in-strip aria-label="Plays in">
      <h2 className="eyebrow pb-1.5">Plays in</h2>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {chips.map((r) => (
          <Link
            key={`${r.kind}:${r.competition_id ?? r.team_id}:${r.division ?? ''}`}
            href={tableHref(r)}
            className="card flex max-w-[16rem] flex-none items-center gap-2.5 px-3 py-2 text-sm"
            data-table-link={r.kind}
          >
            <span className="min-w-0">
              <span className="block truncate font-medium">{nameOf(r)}</span>
              <span className="block truncate text-xs text-ink-3">{r.division ?? r.team}</span>
            </span>
            <span className="flex-none font-semibold" style={{ color: 'var(--brand-text)' }}>{goes(r)} ›</span>
          </Link>
        ))}
      </div>
    </section>
  )
}
