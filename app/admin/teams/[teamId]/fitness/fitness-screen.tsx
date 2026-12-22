'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { Sheet } from '@/components/sheet'
import { ProTeamGate } from '@/components/pro-team-gate'
import { formatValue, shortDay } from '@/components/fitness/chart'

/**
 * A squad's fitness testing (hiro item 32; 0474): test sessions, and fast
 * entry for the whole squad on a phone — one player a row, a number pad.
 */
type TestDef = { key: string; label: string; unit: string; better: 'higher' | 'lower'; min: number; max: number }
type Session = { id: string; held_on: string; tests: string[]; note: string | null; results: { player: string; test: string; value: number }[] }
type Team = { team: { id: string; name: string }; tests: TestDef[]; players: { id: string; name: string; number: number | null }[]; sessions: Session[] }
const line = { borderColor: 'var(--line)' }

/** "9.45" on the number pad is 9 minutes 45 seconds for the 2 km run; everything else is the number itself. */
const toValue = (t: TestDef, typed: string): number | null => {
  const s = typed.trim().replace(',', '.')
  if (!s || Number.isNaN(Number(s))) return null
  if (t.key === 'run_2km') { const [m, sec = '0'] = s.split('.'); return Number(m) * 60 + Number(sec.padEnd(2, '0').slice(0, 2)) }
  return Number(s)
}
const toTyped = (t: TestDef, v: number) => (t.key === 'run_2km' ? `${Math.floor(v / 60)}.${String(Math.round(v % 60)).padStart(2, '0')}` : String(v))
const hint = (t: TestDef) => (t.key === 'run_2km' ? 'min.sec' : t.unit === 'seconds' ? 'sec' : t.unit === 'metres' ? 'm' : 'level')

export function FitnessLoader({ teamId }: { teamId: string }) {
  return <ProTeamGate teamId={teamId} feature="fitness_testing" name="Fitness testing">{() => <Screen teamId={teamId} />}</ProTeamGate>
}

function Screen({ teamId }: { teamId: string }) {
  const [team, setTeam] = useState<Team | null>(null)
  const [refusal, setRefusal] = useState<string | null>(null)
  const [open, setOpen] = useState<{ session: Session | null } | null>(null)
  const load = useCallback(async () => {
    const { data, error } = await createClient().rpc('fitness_team' as never, { p_team: teamId } as never)
    if (error) setRefusal(error.message.length < 120 ? error.message : 'Fitness testing is for this squad’s coach or manager.')
    else setTeam(data as unknown as Team)
  }, [teamId])
  useEffect(() => {
    ;(async () => {
      await load()
    })()
  }, [load])
  if (refusal) return <main className="mx-auto max-w-md p-6 text-center text-sm text-ink-2" data-pro-gate="refused">{refusal}</main>
  if (!team) return <div className="p-4" data-skeleton><div className="h-40 animate-pulse rounded-xl" style={{ background: 'var(--surface-2)' }} /></div>
  const label = (k: string) => team.tests.find((t) => t.key === k)?.label ?? k
  return (
    <div className="mx-auto w-full max-w-md p-3.5" data-fitness>
      <p className="text-sm text-ink-2">{team.team.name}. Each player’s results are on their card, for the coaches and that player’s own family.</p>
      <div className="sect mt-4">
        <span className="eyebrow">Test sessions</span>
        <button type="button" onClick={() => setOpen({ session: null })} className="rounded-full px-3.5 py-1.5 text-sm font-semibold" style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }} data-new-session>New test session</button>
      </div>
      {team.sessions.length === 0 ? (
        <p className="card p-3.5 text-sm text-ink-2" data-empty>No testing yet. Pick the tests, then enter the squad’s numbers down one list.</p>
      ) : (
        <ul className="card divide-y divide-[color:var(--line-2)]">
          {team.sessions.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => setOpen({ session: s })} className="flex w-full items-center gap-3 px-3.5 py-3 text-left" data-session={s.id}>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{shortDay(s.held_on)} · {s.tests.map(label).join(', ')}</span>
                  <span className="block text-xs text-ink-2">{new Set(s.results.map((r) => r.player)).size} of {team.players.length} players entered</span>
                </span>
                <span className="flex-none text-xs text-ink-3">Open</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {team.sessions.length > 0 && (
        <>
          <div className="sect mt-5"><span className="eyebrow">Latest results</span></div>
          <ul className="card divide-y divide-[color:var(--line-2)]" data-latest>
            {team.players.map((p) => {
              const mine = team.tests.map((t) => {
                const s = team.sessions.find((x) => x.results.some((r) => r.player === p.id && r.test === t.key))
                const r = s?.results.find((x) => x.player === p.id && x.test === t.key)
                return r ? `${t.label} ${formatValue(r.value, t.unit)}` : null
              }).filter(Boolean)
              return (
                <li key={p.id}>
                  <Link href={`/card/${p.id}#fitness`} className="block px-3.5 py-2.5" data-latest-row={p.id}>
                    <span className="block text-sm font-semibold">{p.name}</span>
                    <span className="block text-xs text-ink-2">{mine.length ? mine.join(' · ') : 'Not tested yet'}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </>
      )}
      {open && <Entry team={team} session={open.session} onClose={() => setOpen(null)} onSaved={async () => { setOpen(null); await load() }} />}
    </div>
  )
}

function Entry({ team, session, onClose, onSaved }: { team: Team; session: Session | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const [heldOn, setHeldOn] = useState(() => session?.held_on ?? new Intl.DateTimeFormat('en-CA').format(new Date()))
  const [tests, setTests] = useState<string[]>(session?.tests ?? [])
  const [typed, setTyped] = useState<Record<string, string>>(() => Object.fromEntries((session?.results ?? []).map((r) => [`${r.player}:${r.test}`, toTyped(team.tests.find((t) => t.key === r.test)!, r.value)])))
  const [step, setStep] = useState<'tests' | 'entry'>(session ? 'entry' : 'tests')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const chosen = team.tests.filter((t) => tests.includes(t.key))

  async function save() {
    setBusy(true)
    setError(null)
    const results = team.players.flatMap((p) => chosen.map((t) => ({ player: p.id, test: t.key, value: toValue(t, typed[`${p.id}:${t.key}`] ?? '') })))
    const { error } = await createClient().rpc('save_fitness_session' as never, { p_team: team.team.id, p_session: session?.id ?? null, p_held_on: heldOn, p_tests: tests, p_results: results } as never)
    setBusy(false)
    if (error) return setError(error.message)
    await onSaved()
  }
  async function remove() {
    if (!session) return
    setBusy(true)
    const { error } = await createClient().rpc('delete_fitness_session' as never, { p_session: session.id } as never)
    setBusy(false)
    if (error) return setError(error.message)
    await onSaved()
  }

  return (
    <Sheet onClose={onClose}>
      <div data-fitness-entry={step}>
        <h2 className="text-lg font-bold">{session ? `Testing on ${shortDay(session.held_on)}` : 'New test session'}</h2>
        {step === 'tests' ? (
          <>
            <label className="mt-3 block text-sm">
              <span className="text-ink-2">Date</span>
              <input type="date" value={heldOn} onChange={(e) => setHeldOn(e.target.value)} className="mt-0.5 w-full rounded-lg border bg-transparent px-3 py-2 text-base" style={line} data-held-on />
            </label>
            <span className="eyebrow mt-3 block">Which tests?</span>
            <div className="mt-1 grid grid-cols-2 gap-1.5">
              {team.tests.map((t) => {
                const on = tests.includes(t.key)
                return (
                  <button key={t.key} type="button" aria-pressed={on} onClick={() => setTests((all) => (on ? all.filter((k) => k !== t.key) : [...all, t.key]))} data-test={t.key}
                    className="rounded-xl border px-2 py-2.5 text-sm font-semibold" style={on ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : line}>
                    {t.label}
                  </button>
                )
              })}
            </div>
            <button type="button" className="btn mt-4 w-full" disabled={tests.length === 0 || !heldOn} onClick={() => setStep('entry')} data-to-entry>Enter the results</button>
          </>
        ) : (
          <>
            <p className="mt-1 text-sm text-ink-2">One row a player. Leave a box empty for anyone who did not do a test.</p>
            {chosen.some((t) => t.key === 'run_2km') && <p className="mt-1 text-xs text-ink-3">2 km run: type minutes, a dot, then seconds. 9.45 is 9 minutes 45 seconds.</p>}
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-separate border-spacing-y-1 text-sm" data-entry-table>
                <thead>
                  <tr className="text-left text-xs text-ink-3">
                    <th className="font-normal">Player</th>
                    {chosen.map((t) => <th key={t.key} className="px-1 text-center font-normal">{t.label}<span className="block">{hint(t)}</span></th>)}
                  </tr>
                </thead>
                <tbody>
                  {team.players.map((p) => (
                    <tr key={p.id} data-entry-row={p.id}>
                      <th scope="row" className="max-w-[8rem] truncate pr-2 text-left font-semibold">{p.name}</th>
                      {chosen.map((t) => (
                        <td key={t.key} className="px-1">
                          <input inputMode="decimal" aria-label={`${p.name}, ${t.label}`} value={typed[`${p.id}:${t.key}`] ?? ''} data-entry={`${p.id}:${t.key}`}
                            onChange={(e) => setTyped((all) => ({ ...all, [`${p.id}:${t.key}`]: e.target.value.replace(/[^0-9.,]/g, '').slice(0, 7) }))}
                            className="w-full min-w-[4rem] rounded-lg border bg-transparent px-2 py-2 text-center tabular-nums" style={line} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {error && <p className="mt-3 text-sm" role="alert" style={{ color: 'var(--no)' }}>{error}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className="btn min-w-fit flex-1" disabled={busy} onClick={() => void save()} data-save-session>{busy ? 'Saving…' : 'Save the results'}</button>
              <button type="button" className="min-w-fit rounded-xl border px-4 py-2.5 text-sm font-semibold" style={line} onClick={() => setStep('tests')} data-change-tests>Tests</button>
              {session && <button type="button" className="min-w-fit rounded-xl border px-4 py-2.5 text-sm" style={{ borderColor: 'var(--line)', color: 'var(--no)' }} disabled={busy} onClick={() => void remove()} data-delete-session>Delete</button>}
            </div>
          </>
        )}
      </div>
    </Sheet>
  )
}
