'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { useFeatures } from '@/lib/features'

/**
 * Season leaderboards (hiro item 21; 0400): goals, assists and minutes for a
 * squad, and club-wide by age group. The club's switch `leaderboards`. Staff
 * and the squad's coach see a squad's board; its families only where the
 * club chose that; the youngest age groups have none unless the club says so.
 */
type Row = { player: string; name: string; team?: string | null; value: number }
export type Boards = { goals: Row[]; assists: Row[]; minutes: Row[]; live?: boolean }
type TeamBoard = Boards & { shown: boolean; staff?: boolean; young?: boolean; min_age?: number; team?: string; age_group?: string | null; audience?: 'staff' | 'team' }
export const WHY_YOUNG = 'For the youngest age groups the game is about taking part, not about who scored most, so they have no leaderboard unless your club changes this.'
const LISTS: { key: keyof Pick<Boards, 'goals' | 'assists' | 'minutes'>; title: string; unit: (n: number) => string }[] = [
  { key: 'goals', title: 'Golden boot', unit: (n) => (n === 1 ? 'goal' : 'goals') },
  { key: 'assists', title: 'Assists', unit: (n) => (n === 1 ? 'assist' : 'assists') },
  { key: 'minutes', title: 'Minutes', unit: () => 'min' },
]

export function BoardLists({ boards, max = 5 }: { boards: Boards; max?: number }) {
  const [all, setAll] = useState(false)
  if (boards.goals.length + boards.assists.length + boards.minutes.length === 0) {
    return <p className="card p-3.5 text-sm text-ink-2" data-board-empty>Nothing to count yet. Goals, assists and minutes appear here as games are played.</p>
  }
  const longest = Math.max(boards.goals.length, boards.assists.length, boards.minutes.length)
  return (
    <div className="stack">
      {LISTS.map((l) => boards[l.key].length > 0 && (
        <div key={l.key} className="card p-3.5" data-board={l.key}>
          <h3 className="text-sm font-semibold">{l.title}</h3>
          <ol className="mt-1.5 grid gap-1">
            {boards[l.key].slice(0, all ? 10 : max).map((r, i, rows) => {
              // Level on the number is level on the board: the same place.
              const place = rows.findIndex((x) => x.value === r.value) + 1
              return (
                <li key={r.player} className="flex items-baseline gap-2 text-sm" data-board-row={r.player}>
                  <span className="w-5 flex-none text-right tabular-nums text-ink-3">{place}</span>
                  <span className="min-w-0 flex-1 truncate">{r.name}{r.team ? <span className="text-ink-3"> · {r.team}</span> : null}</span>
                  <span className="flex-none tabular-nums"><b>{r.value}</b> <span className="text-xs text-ink-3">{l.unit(r.value)}</span></span>
                </li>
              )
            })}
          </ol>
        </div>
      ))}
      {longest > max && !all && <button type="button" className="tap text-xs underline underline-offset-2 text-ink-3" onClick={() => setAll(true)} data-board-more>Show the top ten</button>}
    </div>
  )
}

/** A squad's board, asked again every 20 seconds while one of its games is on. */
function useTeamBoard(teamId: string) {
  const [b, setB] = useState<TeamBoard | null | undefined>(undefined)
  const read = useCallback(async () => {
    const { data, error } = await createClient().rpc('team_leaderboard' as never, { p_team: teamId } as never)
    setB(error ? null : (data as unknown as TeamBoard))
  }, [teamId])
  useEffect(() => {
    ;(async () => {
      await read()
    })()
  }, [read])
  const live = Boolean(b?.live)
  useEffect(() => {
    if (!live) return
    const t = setInterval(() => { if (document.visibilityState === 'visible') void read() }, 20000)
    return () => clearInterval(t)
  }, [live, read])
  return b
}

/** On the squad's page, for its staff. Nothing unless the club added leaderboards. */
export function TeamLeaderboard({ teamId, orgId }: { teamId: string; orgId?: string | null }) {
  const { on } = useFeatures(orgId)
  if (!on('leaderboards')) return null
  return <TeamBoardSection teamId={teamId} />
}

function TeamBoardSection({ teamId }: { teamId: string }) {
  const b = useTeamBoard(teamId)
  if (!b) return null
  if (!b.shown && !b.young) return null
  return (
    <section className="mt-6" data-team-leaderboard>
      <div className="sect">
        <span className="eyebrow">Leaderboard{b.live ? ' · live' : ''}</span>
        <Link href="/admin/leaderboards" className="text-xs" style={{ color: 'var(--brand-text)' }} data-club-boards>The club’s</Link>
      </div>
      {b.young ? (
        <p className="card p-3.5 text-sm text-ink-2" data-board-young>{WHY_YOUNG} Leaderboards start at under {b.min_age}s.</p>
      ) : (
        <>
          <BoardLists boards={b} />
          <p className="mt-1 text-xs text-ink-3" data-board-audience>{b.audience === 'team' ? 'This squad’s families can see this.' : 'Only the club’s staff and coaches see this.'}</p>
        </>
      )}
    </section>
  )
}

/** A family's page for their own squad's board. */
export function FamilyLeaderboard({ teamId }: { teamId: string }) {
  const b = useTeamBoard(teamId)
  if (b === undefined) return <div className="p-4" data-skeleton><div className="h-40 animate-pulse rounded-xl" style={{ background: 'var(--surface-2)' }} /></div>
  if (!b || !b.shown) return <p className="card m-4 p-6 text-center text-sm text-ink-2" data-board-none>There is no leaderboard to show here.</p>
  return (
    <div className="mx-auto w-full max-w-md p-3.5" data-family-leaderboard>
      <p className="mb-3 text-sm text-ink-2">{b.team}{b.live ? ' · a game is on' : ''}. Only this squad sees this.</p>
      <BoardLists boards={b} max={10} />
    </div>
  )
}

/** On a parent's Home: one line a squad whose board the club lets its families see. Nothing asked unless the switch is on. */
export function LeaderboardLines({ academyId }: { academyId: string }) {
  const { on, loaded } = useFeatures(academyId)
  const ask = loaded && on('leaderboards')
  const [teams, setTeams] = useState<{ team_id: string; team: string }[]>([])
  useEffect(() => {
    if (!ask) return
    let live = true
    void createClient().rpc('my_leaderboards' as never, { p_academy: academyId } as never).then(({ data }) => {
      if (live) setTeams((data as unknown as { team_id: string; team: string }[] | null) ?? [])
    })
    return () => {
      live = false
    }
  }, [ask, academyId])
  if (!ask || teams.length === 0) return null
  return (
    <div className="card mt-5 overflow-hidden" data-home-leaderboards>
      {teams.map((t) => (
        <Link key={t.team_id} href={`/teams/leaderboard/${t.team_id}`} className="flex items-center gap-3 px-3.5 py-3" data-home-leaderboard={t.team_id}>
          <span className="min-w-0 flex-1 text-sm"><span className="block font-semibold">Leaderboard</span><span className="block text-xs text-ink-2">{t.team}: goals, assists and minutes</span></span>
          <span className="flex-none text-xs text-ink-3">Open</span>
        </Link>
      ))}
    </div>
  )
}

type Club = { audience: 'staff' | 'team'; min_age: number; can_set: boolean; why_young: string; age_groups: (Partial<Boards> & { age_group: string; teams: string[]; young: boolean })[] }

/** The club's boards by age group, and its two settings. */
export function ClubLeaderboards({ academyId }: { academyId: string }) {
  const { on, loaded } = useFeatures(academyId)
  const [c, setC] = useState<Club | null>(null)
  const [refusal, setRefusal] = useState<string | null>(null)
  const [group, setGroup] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ask = loaded && on('leaderboards')
  const load = useCallback(async () => {
    const { data, error } = await createClient().rpc('club_leaderboards' as never, { p_academy: academyId } as never)
    if (error) setRefusal(error.message.length < 120 ? error.message : 'The club’s leaderboards are for its staff and coaches.')
    else setC(data as unknown as Club)
  }, [academyId])
  useEffect(() => {
    if (!ask) return
    ;(async () => {
      await load()
    })()
  }, [ask, load])
  async function set(audience: 'staff' | 'team', minAge: number) {
    setBusy(true)
    setError(null)
    const { error } = await createClient().rpc('set_leaderboards' as never, { p_academy: academyId, p_audience: audience, p_min_age: minAge } as never)
    setBusy(false)
    if (error) return setError(error.message)
    await load()
  }
  if (!loaded) return <div className="p-4" data-skeleton><div className="h-40 animate-pulse rounded-xl" style={{ background: 'var(--surface-2)' }} /></div>
  if (!on('leaderboards')) return <p className="card m-4 p-6 text-center text-sm text-ink-2" data-boards-off>Your club hasn’t added this.</p>
  if (refusal) return <p className="card m-4 p-6 text-center text-sm text-ink-2" data-boards-refused>{refusal}</p>
  if (!c) return <div className="p-4" data-skeleton><div className="h-40 animate-pulse rounded-xl" style={{ background: 'var(--surface-2)' }} /></div>
  const old = c.age_groups.filter((g) => !g.young)
  const current = old.find((g) => g.age_group === group) ?? old[0] ?? null
  const young = c.age_groups.filter((g) => g.young).map((g) => g.age_group)
  const pressed = (onNow: boolean) => (onNow ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : { borderColor: 'var(--line)' })
  return (
    <div className="mx-auto w-full max-w-md p-3.5" data-club-leaderboards>
      {old.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Age group">
          {old.map((g) => (
            <button key={g.age_group} type="button" role="tab" aria-selected={current?.age_group === g.age_group} onClick={() => setGroup(g.age_group)} data-age-group={g.age_group}
              className="min-w-fit rounded-full border px-3 py-1.5 text-sm font-semibold" style={pressed(current?.age_group === g.age_group)}>{g.age_group}</button>
          ))}
        </div>
      )}
      {current ? (
        <>
          <p className="mb-2 text-xs text-ink-3">{current.teams.join(', ')}</p>
          <BoardLists boards={{ goals: current.goals ?? [], assists: current.assists ?? [], minutes: current.minutes ?? [], live: current.live }} max={10} />
        </>
      ) : <p className="card p-3.5 text-sm text-ink-2">No age group has a leaderboard yet.</p>}
      {young.length > 0 && <p className="mt-3 text-sm text-ink-2" data-young-note>No leaderboard for {young.join(', ')}. {c.why_young}</p>}

      <div className="sect mt-6"><span className="eyebrow">Who sees a leaderboard</span></div>
      <div className="card p-3.5" data-board-settings>
        <div className="flex flex-wrap gap-1.5">
          {([['staff', 'Staff and coaches only'], ['team', 'Each team’s own families too']] as const).map(([k, word]) => (
            <button key={k} type="button" disabled={!c.can_set || busy} aria-pressed={c.audience === k} onClick={() => void set(k, c.min_age)} data-audience={k}
              className="min-w-fit flex-1 rounded-xl border px-3 py-2.5 text-sm font-semibold" style={pressed(c.audience === k)}>{word}</button>
          ))}
        </div>
        <p className="mt-2 text-xs text-ink-3">Never public, never another club, never another team’s families.</p>
        <label className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          Leaderboards start at under
          <select value={c.min_age} disabled={!c.can_set || busy} onChange={(e) => void set(c.audience, Number(e.target.value))} data-min-age
            className="rounded-lg border bg-transparent px-2 py-1.5" style={{ borderColor: 'var(--line)' }}>
            {Array.from({ length: 15 }, (_, i) => i + 5).map((n) => <option key={n} value={n}>{n}s{n === 5 ? ' (every age group)' : ''}</option>)}
          </select>
        </label>
        <p className="mt-1 text-xs text-ink-3">{c.why_young}</p>
        {!c.can_set && <p className="mt-2 text-xs text-ink-3">Only the club’s owners and admins change these.</p>}
        {error && <p className="mt-2 text-sm" role="alert" style={{ color: 'var(--no)' }}>{error}</p>}
      </div>
    </div>
  )
}
