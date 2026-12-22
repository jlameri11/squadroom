'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useCurrentOrg } from '@/lib/use-current-org'
import { useFeatures } from '@/lib/features'
import { ScreenSkeleton } from '@/components/screen-skeleton'
import { count } from '@/lib/plural'
import { OUTLOOK_SHORT, outlookWords, seasonSummary, type Outlook, type SeasonAnalysis } from '@/lib/season-summary'

const tone = (s: NonNullable<Outlook['state']>) =>
  s === 'made' ? { background: 'var(--yes-bg)', color: 'var(--yes)' } : s === 'cannot' || s === 'missed' ? { background: 'var(--no-bg)', color: 'var(--no)' } : { background: 'var(--surface-2)', color: 'var(--ink-2)' }

/**
 * The season for the committee: the numbers first, a squad at a time, each
 * beside the screen it comes from; the finals outlook as arithmetic with
 * its working shown; then the same in words, written by rule. "Rewrite with
 * AI" is offered only where the server has a key, and its answer is
 * labelled as AI-written.
 */
export function SeasonAnalysisScreen() {
  const org = useCurrentOrg()
  const { on, loaded } = useFeatures(org?.id)
  const [data, setData] = useState<SeasonAnalysis | null | undefined>(undefined)
  const [places, setPlaces] = useState(4)
  const [aiOn, setAiOn] = useState(false)
  const [ai, setAi] = useState<{ text: string; left: number } | null>(null)
  const [aiBusy, setAiBusy] = useState(false)
  const [aiError, setAiError] = useState<string | null>(null)
  const enabled = Boolean(org) && loaded && on('season_analysis')

  const load = useCallback(
    async (p: number) => {
      if (!org) return
      const { data: d } = await createClient().rpc('season_analysis' as never, { p_academy: org.id, p_places: p } as never)
      setData((d as unknown as SeasonAnalysis | null) ?? null)
    },
    [org]
  )
  useEffect(() => {
    if (!enabled) return
    queueMicrotask(() => {
      void load(places)
    })
  }, [enabled, load, places])
  // Whether the optional rewrite exists at all on this server: asked once, and it spends nothing.
  useEffect(() => {
    if (!enabled || !data) return
    let live = true
    void fetch('/api/season-analysis/rewrite')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => live && setAiOn(Boolean(j?.available)))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [enabled, data])

  const summary = useMemo(() => (data ? seasonSummary(data) : []), [data])

  if (!org || !loaded) return <ScreenSkeleton />
  if (!on('season_analysis')) return null
  if (data === undefined) return <ScreenSkeleton />
  if (data === null) {
    return <p className="card m-5 p-5 text-center text-sm text-ink-2" data-analysis-refused>The season analysis is for the club&apos;s owners and admins, the President and the Secretary.</p>
  }

  const teams = data.teams
  const marked = teams.reduce((k, t) => k + t.attendance.marked, 0)
  const there = teams.reduce((k, t) => k + t.attendance.there, 0)
  const scored = teams.filter((t) => t.results)
  const assumed = teams.some((t) => t.competitions.some((c) => c.places_from === 'assumed'))
  const line = { borderColor: 'var(--line)' }

  async function rewrite() {
    setAiBusy(true)
    setAiError(null)
    const res = await fetch('/api/season-analysis/rewrite', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ academyId: org!.id, places }) }).catch(() => null)
    const body = res ? await res.json().catch(() => ({})) : {}
    setAiBusy(false)
    if (!res || !res.ok || !body.text) return setAiError(body.error ?? 'The AI rewrite did not come back. The written summary is unchanged.')
    setAi({ text: body.text, left: body.left ?? 0 })
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 p-4 pb-10" data-analysis>
      {/* The club in four numbers. */}
      <section data-analysis-totals>
        <span className="eyebrow">{data.club} · this season</span>
        <dl className="mt-1.5 grid grid-cols-2 gap-2">
          {[
            ['Squads', String(teams.length), null],
            ['Players', String(teams.reduce((k, t) => k + t.roster, 0)), null],
            ['Attendance', marked > 0 ? `${Math.round((100 * there) / marked)}%` : '—', marked > 0 ? `${there} of ${marked} marks` : 'no register marked'],
            ['Won · drawn · lost', scored.length ? `${scored.reduce((k, t) => k + t.results!.won, 0)} · ${scored.reduce((k, t) => k + t.results!.drawn, 0)} · ${scored.reduce((k, t) => k + t.results!.lost, 0)}` : '—', null],
          ].map(([label, value, sub]) => (
            <div key={label as string} className="rounded-lg border p-3" style={line}>
              <dt className="text-xs text-ink-2">{label}</dt>
              <dd className="display text-2xl tabular-nums">{value}</dd>
              {sub && <dd className="text-xs text-ink-3">{sub}</dd>}
            </div>
          ))}
        </dl>
      </section>

      {/* A squad at a time: every number beside where it comes from. */}
      <section data-analysis-teams>
        <span className="eyebrow">Squad by squad</span>
        <ul className="mt-1.5 grid grid-cols-[minmax(0,1fr)] gap-3">
          {teams.map((t) => (
            <li key={t.id} className="card p-3.5" style={{ borderTop: '4px solid var(--brand)' }} data-analysis-team={t.id}>
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="display min-w-0 truncate text-xl uppercase">{t.name}</h2>
                <Link href={`/admin/teams/${t.id}`} className="tap flex-none text-xs underline underline-offset-2" data-analysis-source="squad">
                  The squad
                </Link>
              </div>
              <dl className="mt-2 grid grid-cols-[6rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
                <dt className="text-ink-3">Taking part</dt>
                <dd data-analysis-participation>
                  <b className="tabular-nums">{t.roster}</b> {t.roster === 1 ? 'player' : 'players'} · {count(t.matches, 'game')} · {count(t.trainings, 'session')}
                </dd>
                <dt className="text-ink-3">Attendance</dt>
                <dd data-analysis-attendance={t.attendance.rate ?? ''}>
                  {t.attendance.rate != null ? (
                    <>
                      <b className="tabular-nums">{t.attendance.rate}%</b>
                      <span className="text-ink-2"> — {t.attendance.there} of {t.attendance.marked} register marks</span>
                    </>
                  ) : (
                    <span className="text-ink-3">No register marked</span>
                  )}
                </dd>
                <dt className="text-ink-3">Results</dt>
                <dd data-analysis-results>
                  {!t.scores_shown ? (
                    <span className="text-ink-3">Scores are not kept for this age group</span>
                  ) : t.results && t.results.played > 0 ? (
                    <>
                      <b className="tabular-nums">{t.results.won}–{t.results.drawn}–{t.results.lost}</b>
                      <span className="text-ink-2"> from {count(t.results.played, 'game')} · goals {t.results.gf}–{t.results.ga}</span>
                    </>
                  ) : (
                    <span className="text-ink-3">No result recorded yet</span>
                  )}
                </dd>
              </dl>
              {t.competitions.filter((c) => c.state).map((c) => (
                <div key={c.entry_id} className="mt-2.5 rounded-md border p-2.5" style={line} data-analysis-ladder={c.entry_id} data-state={c.state}>
                  <div className="flex items-start justify-between gap-2">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{c.competition}</span>
                      <span className="block truncate text-xs text-ink-2">{c.division}</span>
                    </span>
                    <span className="flex-none rounded-full px-2.5 py-1 text-xs font-semibold" style={tone(c.state!)} data-analysis-outlook>
                      {OUTLOOK_SHORT[c.state!]}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-ink-2" data-analysis-working>{outlookWords(c)}</p>
                  <Link href={`/competitions/${c.competition_id}?tab=ladder&division=${encodeURIComponent(c.division)}`} className="tap mt-1 inline-block text-xs underline underline-offset-2" data-analysis-source="ladder">
                    The ladder
                  </Link>
                </div>
              ))}
            </li>
          ))}
        </ul>
        {teams.length === 0 && <p className="mt-2 text-sm text-ink-3">No active squads this season.</p>}
      </section>

      {/* How the outlook is worked out, said on the screen. */}
      <section className="rounded-lg border p-3" style={line} data-analysis-how>
        <span className="eyebrow">How the finals outlook is worked out</span>
        <p className="mt-1 text-xs text-ink-2">
          From the ladder and the games left, nothing else. A squad&apos;s best possible total is its points plus a win in every game it has left.
          <b> In the finals</b>: too few other teams can still reach its points to push it out.
          <b> In a finals place</b>: inside the places now, but it can still be caught.
          <b> Can still make it</b>: outside the places, but its best possible total reaches the last place — with the fewest wins that takes.
          <b> Cannot</b>: enough teams already have more points than it can reach.
          Level on points counts as reachable: tie-breaks are not guessed. It is never a percentage.
        </p>
        {assumed && (
          <label className="mt-2 block text-xs text-ink-2">
            No finals are drawn yet for some divisions. Work those out as if this many go through:
            <select value={places} onChange={(e) => { setAi(null); setPlaces(Number(e.target.value)) }} className="ml-2 rounded-md border px-2 py-1 text-sm" style={{ ...line, color: 'var(--ink)' }} data-analysis-places>
              {[2, 4, 6, 8].map((k) => (
                <option key={k} value={k}>Top {k}</option>
              ))}
            </select>
          </label>
        )}
      </section>

      {/* In words: by rule, always. */}
      <section className="card p-4" data-analysis-summary>
        <span className="eyebrow">In words</span>
        <div className="mt-1.5 grid grid-cols-[minmax(0,1fr)] gap-2 text-sm">
          {summary.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
        <p className="mt-2 text-xs text-ink-3" data-analysis-rule>Written by rule from the numbers above — no AI, and no names.</p>

        {aiOn && (
          <div className="mt-3 border-t pt-3" style={{ borderColor: 'var(--line-2)' }} data-analysis-ai>
            {ai ? (
              <>
                <span className="rounded-full px-2.5 py-1 text-xs font-semibold" style={{ background: 'var(--surface-2)', color: 'var(--ink-2)' }} data-analysis-ai-label>
                  Written by AI
                </span>
                <div className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-2 text-sm">
                  {ai.text.split(/\n{2,}/).map((p, i) => (
                    <p key={i}>{p}</p>
                  ))}
                </div>
                <p className="mt-2 text-xs text-ink-3">
                  An AI reworded the summary above. It was sent squad names and numbers only. Check anything that matters against the numbers. {count(ai.left, 'rewrite')} left today.
                </p>
              </>
            ) : (
              <>
                <button onClick={() => void rewrite()} disabled={aiBusy} className="rounded-md border px-3 py-2 text-sm font-semibold disabled:opacity-50" style={line} data-analysis-ai-button>
                  {aiBusy ? 'Rewriting…' : 'Rewrite with AI'}
                </button>
                <p className="mt-1.5 text-xs text-ink-3">Optional. Sends squad names and numbers only — never a person&apos;s name — and is limited to five a day.</p>
              </>
            )}
            {aiError && <p className="mt-2 text-sm" style={{ color: 'var(--no)' }} role="alert">{aiError}</p>}
          </div>
        )}
      </section>
    </div>
  )
}
