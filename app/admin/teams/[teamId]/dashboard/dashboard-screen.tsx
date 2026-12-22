'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { ProTeamGate } from '@/components/pro-team-gate'
import { formatValue } from '@/components/fitness/chart'
import { FLAG, LOAD_GUIDE } from '@/components/load/effort'

/**
 * The coach development dashboard (hiro item 35; 0483): the squad in one
 * view — attendance, minutes, testing, load, development plans, who is
 * standing down or suspended. It only reads; every number is kept by the
 * feature it belongs to, and a column the club has not added is not shown.
 */
type Test = { key: string; label: string; unit: string; value: number; held_on: string; trend: 'better' | 'worse' | 'same' | null }
type Player = {
  id: string; name: string
  attendance?: { marked: number; there: number; pct: number }
  minutes?: { minutes: number; available: number; share: number | null }
  tests?: Test[]
  load?: { flag: string; acute: number; ratio: number | null }
  plan?: { status: 'none' | 'draft' | 'shared' | 'agreed'; agreed: boolean; next_review_on?: string }
  standdown?: { until: string | null; status: string }
  suspended?: { id: string; left: number; reason: string }
}
type Dash = {
  team: { id: string; name: string }
  has: Record<'minutes' | 'fitness' | 'load' | 'idp' | 'standdown' | 'suspensions' | 'playbook', boolean>
  squad: { players: number; attendance: number | null; games_on_board: number | null; tested: number; load_flags: number; nothing_logged: number; plans_agreed: number; plans_waiting: number; standing_down: number; suspended: number }
  players: Player[]
}
type Sort = 'name' | 'attendance' | 'minutes' | 'load' | 'plan' | 'flags'
const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })
const PLAN = { none: 'No plan', draft: 'Plan drafted', shared: 'Plan with the family', agreed: 'Plan agreed' } as const
const LOAD_ORDER: Record<string, number> = { spike: 0, drop: 1, nothing_logged: 2, steady: 3 }
const PLAN_ORDER = { shared: 0, draft: 1, none: 2, agreed: 3 } as const
const TREND = { better: '↑ better', worse: '↓ down', same: '→ same' } as const

export function DashboardLoader({ teamId }: { teamId: string }) {
  return <ProTeamGate teamId={teamId} feature="coach_dashboard" name="The coach dashboard">{() => <Screen teamId={teamId} />}</ProTeamGate>
}

function Chip({ children, tone, mark }: { children: React.ReactNode; tone?: 'no' | 'yes' | 'quiet'; mark: string }) {
  const style = tone === 'no' ? { background: 'var(--no-bg)', color: 'var(--no)' } : tone === 'yes' ? { background: 'var(--yes-bg)', color: 'var(--yes)' } : { background: 'var(--surface-2)', color: 'var(--ink-2)' }
  return <span className="rounded-full px-2 py-0.5 text-xs font-semibold" style={style} data-chip={mark}>{children}</span>
}

function Screen({ teamId }: { teamId: string }) {
  const [d, setD] = useState<Dash | null>(null)
  const [refusal, setRefusal] = useState<string | null>(null)
  const [sort, setSort] = useState<Sort>('name')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const { data, error } = await createClient().rpc('coach_dashboard' as never, { p_team: teamId } as never)
    if (error) setRefusal(error.message.length < 120 ? error.message : 'The dashboard is for this squad’s coach or manager.')
    else setD(data as unknown as Dash)
  }, [teamId])
  useEffect(() => {
    ;(async () => {
      await load()
    })()
  }, [load])
  async function lift(id: string) {
    setBusy(true)
    await createClient().rpc('lift_club_suspension' as never, { p_suspension: id } as never)
    setBusy(false)
    await load()
  }
  if (refusal) return <main className="mx-auto max-w-md p-6 text-center text-sm text-ink-2" data-pro-gate="refused">{refusal}</main>
  if (!d) return <div className="p-4" data-skeleton><div className="h-40 animate-pulse rounded-xl" style={{ background: 'var(--surface-2)' }} /></div>

  const flags = (p: Player) => (p.standdown ? 2 : 0) + (p.suspended ? 2 : 0) + (p.load && ['spike', 'drop'].includes(p.load.flag) ? 1 : 0)
  const by: Record<Sort, (a: Player, b: Player) => number> = {
    name: (a, b) => a.name.localeCompare(b.name),
    attendance: (a, b) => (a.attendance?.pct ?? 101) - (b.attendance?.pct ?? 101),
    minutes: (a, b) => (a.minutes?.share ?? 2) - (b.minutes?.share ?? 2),
    load: (a, b) => (LOAD_ORDER[a.load?.flag ?? 'steady'] ?? 9) - (LOAD_ORDER[b.load?.flag ?? 'steady'] ?? 9),
    plan: (a, b) => PLAN_ORDER[a.plan?.status ?? 'none'] - PLAN_ORDER[b.plan?.status ?? 'none'],
    flags: (a, b) => flags(b) - flags(a),
  }
  const players = [...d.players].sort((a, b) => by[sort](a, b) || a.name.localeCompare(b.name))
  const sorts: [Sort, string, boolean][] = [['name', 'Name', true], ['attendance', 'Attendance, lowest first', true], ['minutes', 'Minutes, least first', d.has.minutes], ['load', 'Load flags first', d.has.load], ['plan', 'Plans to do first', d.has.idp], ['flags', 'Out or flagged first', d.has.standdown || d.has.suspensions || d.has.load]]
  const s = d.squad
  const tiles: { label: string; value: string; href?: string; show: boolean; mark: string }[] = [
    { label: 'Attendance', value: s.attendance == null ? '–' : `${s.attendance}%`, show: true, mark: 'attendance' },
    { label: 'Games on the board', value: String(s.games_on_board ?? 0), show: d.has.minutes, mark: 'games' },
    { label: 'Players tested', value: `${s.tested} of ${s.players}`, href: `/admin/teams/${teamId}/fitness`, show: d.has.fitness, mark: 'tested' },
    { label: 'Load flags', value: String(s.load_flags), href: `/admin/teams/${teamId}/load`, show: d.has.load, mark: 'load' },
    { label: 'Plans agreed', value: `${s.plans_agreed} of ${s.players}`, show: d.has.idp, mark: 'plans' },
    { label: 'Standing down', value: String(s.standing_down), show: d.has.standdown, mark: 'standdown' },
    { label: 'Suspended', value: String(s.suspended), show: d.has.suspensions, mark: 'suspended' },
  ].filter((t) => t.show)

  return (
    <div className="mx-auto w-full max-w-md p-3.5" data-coach-dashboard>
      <p className="text-sm text-ink-2">{d.team.name} · {s.players} players</p>
      <dl className="mt-3 grid grid-cols-3 gap-2" data-squad-tiles>
        {tiles.map((t) => {
          const inner = (<><dd className="display text-xl font-bold tabular-nums">{t.value}</dd><dt className="text-xs text-ink-2">{t.label}</dt></>)
          return t.href
            ? <Link key={t.mark} href={t.href} className="card block px-2 py-2.5 text-center" data-tile={t.mark}>{inner}</Link>
            : <div key={t.mark} className="card px-2 py-2.5 text-center" data-tile={t.mark}>{inner}</div>
        })}
      </dl>
      {d.has.playbook && <Link href={`/admin/teams/${teamId}/playbook`} className="tap mt-2 inline-block text-xs underline underline-offset-2 text-ink-3">The playbook</Link>}

      <div className="sect mt-5">
        <span className="eyebrow">Players</span>
        <label className="flex items-center gap-1.5 text-xs text-ink-2">
          Sort
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="rounded-lg border bg-transparent px-2 py-1 text-sm text-ink" style={{ borderColor: 'var(--line)' }} data-sort>
            {sorts.filter(([, , show]) => show).map(([k, word]) => <option key={k} value={k}>{word}</option>)}
          </select>
        </label>
      </div>
      <ul className="stack" data-dashboard-rows>
        {players.map((p) => (
          <li key={p.id} className="card p-3.5" data-row={p.id}>
            <div className="flex items-baseline gap-2">
              <Link href={`/card/${p.id}`} className="min-w-0 flex-1 truncate text-sm font-semibold" data-row-name>{p.name}</Link>
              <span className="flex-none text-xs tabular-nums text-ink-2" data-row-attendance>{p.attendance ? `${p.attendance.pct}% there (${p.attendance.there} of ${p.attendance.marked})` : 'No register yet'}</span>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {p.standdown && <Chip tone="no" mark="standdown">{p.standdown.until ? `Stand-down until ${day(p.standdown.until)}` : 'Concussion, not cleared'}</Chip>}
              {p.suspended && (
                <span className="inline-flex items-center gap-1.5">
                  <Chip tone="no" mark="suspended">Suspended, {p.suspended.left} {p.suspended.left === 1 ? 'game' : 'games'} left</Chip>
                  <button type="button" disabled={busy} onClick={() => void lift(p.suspended!.id)} className="tap text-xs underline underline-offset-2 text-ink-3" data-lift={p.suspended.id}>Lift</button>
                </span>
              )}
              {p.load && <Link href={`/card/${p.id}#load`}><Chip tone={p.load.flag === 'spike' ? 'no' : 'quiet'} mark={`load-${p.load.flag}`}>Load: {(FLAG[p.load.flag] ?? FLAG.steady).word.toLowerCase()}</Chip></Link>}
              {p.plan && <Link href={`/card/${p.id}#plan`}><Chip tone={p.plan.status === 'agreed' ? 'yes' : 'quiet'} mark={`plan-${p.plan.status}`}>{PLAN[p.plan.status]}{p.plan.next_review_on ? ` · review ${day(p.plan.next_review_on)}` : ''}</Chip></Link>}
              {p.minutes && p.minutes.share != null && <Chip mark="minutes">{Math.round(p.minutes.share * 100)}% of minutes</Chip>}
            </div>
            {p.tests && p.tests.length > 0 && (
              <Link href={`/card/${p.id}#fitness`} className="mt-1.5 block text-xs text-ink-2" data-row-tests>
                {p.tests.map((t) => `${t.label} ${formatValue(Number(t.value), t.unit)}${t.trend ? ` ${TREND[t.trend]}` : ''}`).join(' · ')}
              </Link>
            )}
          </li>
        ))}
      </ul>
      {d.has.load && <p className="mt-2 text-xs text-ink-3">Load flags: {LOAD_GUIDE}</p>}
    </div>
  )
}
