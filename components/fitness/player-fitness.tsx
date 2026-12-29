'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { WhenPro } from '@/components/coach-pro-lock'
import { ResultChart, formatValue, shortDay, type Point } from './chart'

/**
 * A child's fitness results on their card (hiro item 32; 0474): each test
 * over time, and where the latest stands in the squad and the club's age
 * group — the club's own numbers, said with how many players they are, and
 * not said at all under five. A family sees its own child only.
 */
type Standing = { n: number; percentile: number | null }
type Test = { key: string; label: string; unit: string; better: 'higher' | 'lower'; results: Point[]; squad: Standing; age: Standing }
type Fitness = { first: string; team: string | null; age_group: string | null; min_n: number; tests: Test[] }

export function FitnessCard({ playerId, teamId, orgId }: { playerId: string; teamId: string | null; orgId: string }) {
  return (
    <WhenPro teamId={teamId} feature="fitness_testing" orgId={orgId} staffOnly>
      <Inner playerId={playerId} />
    </WhenPro>
  )
}

function standing(s: Standing, where: string, min: number) {
  if (s.percentile == null) return s.n < min ? null : null
  return `As good as or better than ${s.percentile}% of the ${s.n} players tested in ${where}`
}

function Inner({ playerId }: { playerId: string }) {
  const [f, setF] = useState<Fitness | null>(null)
  useEffect(() => {
    let live = true
    void createClient().rpc('player_fitness' as never, { p_player: playerId } as never).then(({ data, error }) => {
      if (live && !error) setF(data as unknown as Fitness)
    })
    return () => {
      live = false
    }
  }, [playerId])
  if (!f || f.tests.length === 0) return null
  return (
    <section className="mt-5" id="fitness" data-fitness-card>
      <div className="sect">
        <div>
          <span className="eyebrow">Fitness testing</span>
          <h2 className="display text-lg leading-tight">{f.first}&apos;s results</h2>
        </div>
      </div>
      <ul className="stack">
        {f.tests.map((t) => {
          const latest = t.results[t.results.length - 1]
          const lines = [standing(t.squad, 'the squad', f.min_n), f.age_group ? standing(t.age, `the club’s ${f.age_group}s`, f.min_n) : null].filter(Boolean)
          return (
            <li key={t.key} className="card p-3.5" data-fitness-test={t.key}>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold">{t.label}</h3>
                <span className="text-xs text-ink-3">{t.better === 'lower' ? 'Lower is better' : 'Higher is better'}</span>
              </div>
              {t.results.length === 1 ? (
                <p className="mt-1" data-fitness-single>
                  <span className="display text-2xl font-bold tabular-nums">{formatValue(latest.value, t.unit)}</span>
                  <span className="ml-2 text-xs text-ink-3">{shortDay(latest.held_on)} · one result so far</span>
                </p>
              ) : (
                <div className="mt-1"><ResultChart points={t.results} unit={t.unit} label={`${f.first}, ${t.label}`} /></div>
              )}
              {lines.length > 0 ? (
                <ul className="mt-2 grid gap-0.5 text-sm" data-fitness-standing>
                  {lines.map((l) => <li key={l}>{l}.</li>)}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-ink-3" data-fitness-few>Not enough players tested yet to compare (fewer than {f.min_n}).</p>
              )}
              {t.results.length > 1 && (
                <details className="mt-2 text-sm">
                  <summary className="tap text-xs text-ink-3">All {t.results.length} results</summary>
                  <table className="mt-1 w-full text-left tabular-nums">
                    <thead><tr className="text-xs text-ink-3"><th className="font-normal">Date</th><th className="font-normal">Result</th></tr></thead>
                    <tbody>{t.results.map((r, i) => <tr key={i}><td>{shortDay(r.held_on)}</td><td>{formatValue(r.value, t.unit)}</td></tr>)}</tbody>
                  </table>
                </details>
              )}
            </li>
          )
        })}
      </ul>
      <p className="mt-2 text-xs text-ink-3">Compared with your club’s own players only. No outside standards are used.</p>
    </section>
  )
}
