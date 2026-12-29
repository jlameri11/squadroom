'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AppBar } from '@/components/app-shell'
import { createClient } from '@/lib/supabase/client'
import { useCurrentOrg, type CurrentOrg } from '@/lib/use-current-org'
import { count } from '@/lib/plural'
import {
  PREVIEW_STEP, STEPS, clearDraft, datesLabel, draftStarted, emptyDraft, loadDraft, saveDraft, suggestName, teamCount, toPayload,
  type Draft, type WizardResult,
} from './lib'
import { StepDates } from './step-dates'
import { StepDivisions } from './step-divisions'
import { StepVenue } from './step-venue'
import { PreviewStep } from './preview'

/**
 * A tournament in four steps (the simplicity rebuild, Part 2; Joey, 30 Nov
 * 2026; reordered 1 Dec 2026): dates → divisions & teams → venue → the draw
 * built by itself and previewed, then one Publish, and only then the links.
 * "No link goes out before the draw exists." One question a screen, Back and
 * Next along the bottom, a bar that says how far along.
 *
 * The draft is the browser's (lib.ts), written on every change. The
 * database first hears of it at Preview (tournament_wizard 'preview' makes
 * the competition, its divisions and its teams, builds the whole draw and
 * keeps none of it). Publish is the first time a game is kept and the first
 * time anything is public: the address is made there (0330), and the links
 * are where Publish lands (share-screen.tsx).
 */
export function TournamentWizard({ onLeague, onElsewhere }: { onLeague: () => void; onElsewhere?: () => void }) {
  const org = useCurrentOrg()
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col" data-tournament-wizard>
      <AppBar title="New tournament" back="/competitions" />
      {org ? <WizardFor key={org.id} org={org} onLeague={onLeague} onElsewhere={onElsewhere} /> : <div className="p-4" data-skeleton><div className="card h-72 animate-pulse" /></div>}
    </div>
  )
}

function WizardFor({ org, onLeague, onElsewhere }: { org: CurrentOrg; onLeague: () => void; onElsewhere?: () => void }) {
  const router = useRouter()
  // What was left here last time, if anything was: offered, never assumed.
  const [found] = useState(() => loadDraft(org.id))
  const [asking, setAsking] = useState(() => Boolean(found && draftStarted(found)))
  const [draft, setDraft] = useState<Draft>(() => (found && draftStarted(found) ? found : { ...emptyDraft(org.id), name: suggestName(org.name, []) }))
  const [previewed, setPreviewed] = useState<WizardResult | null>(null)
  const [publishing, setPublishing] = useState(false)
  // Published and on the way to the next page: the draft is gone and must not be written back.
  const [leaving, setLeaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const running = useRef(false)

  // Every change is kept at once: a phone that locks, a tab that reloads, a
  // call that comes in — the draft is where it was.
  useEffect(() => {
    if (!asking && !leaving) saveDraft(draft)
  }, [draft, asking, leaving])

  /** A change to what the tournament IS: what the database last heard is stale. */
  const change = useCallback((patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }))
    setPreviewed(null)
    setError(null)
  }, [])

  function go(step: number) {
    setDraft((d) => ({ ...d, step }))
    setError(null)
    window.scrollTo(0, 0)
  }

  /** What came back from tournament_wizard, taken in. */
  const taken = useCallback((action: Action, d: Draft, out: Answer) => {
    running.current = false
    setPublishing(false)
    if (!out.result) {
      setError(out.error ?? 'That did not save. Try again.')
      return
    }
    const result = out.result
    // The competition exists from here on: the draft remembers which one.
    setDraft((now) => ({ ...now, competition_id: result.competition_id }))
    if (action === 'preview') setPreviewed(result)
    if (action === 'publish') {
      clearDraft(d.organiser_id)
      setLeaving(true)
      router.replace(`/competitions/${result.competition_id}/share?published=1`)
    }
  }, [router])

  async function publish() {
    if (running.current) return
    running.current = true
    setPublishing(true)
    setError(null)
    taken('publish', draft, await ask('publish', draft))
  }

  // Preview needs the draw. Asked for on arriving at the step — after Next,
  // after a reload, after a fix. Guarded by what is being fetched (running),
  // never by a flag a cleanup flips: in development React runs an effect
  // twice, and the first save must not be made twice or thrown away.
  const step = Math.min(draft.step, PREVIEW_STEP)
  const waiting = !asking && !error && step === PREVIEW_STEP && !previewed
  useEffect(() => {
    if (!waiting || leaving || running.current) return
    running.current = true
    ;(async () => {
      const out = await ask('preview', draft)
      taken('preview', draft, out)
    })()
  }, [waiting, leaving, draft, taken])

  async function startAgain() {
    // A draft that reached Preview made a competition nobody has published (and nobody else can see): it goes with the draft.
    if (draft.competition_id) await createClient().from('competitions').delete().eq('id', draft.competition_id)
    clearDraft(org.id)
    setPreviewed(null)
    setError(null)
    setDraft({ ...emptyDraft(org.id), name: suggestName(org.name, []) })
    setAsking(false)
  }

  if (asking) {
    return (
      <div className="p-4" data-resume>
        <section className="card p-4">
          <span className="eyebrow">Unfinished</span>
          <p className="mt-1 text-xl font-semibold">{draft.name || 'A tournament'}</p>
          <p className="text-sm text-ink-2">{[datesLabel(draft.dates), draft.divisions.length > 0 ? count(draft.divisions.length, 'division') : ''].filter(Boolean).join(' · ')}</p>
          <div className="mt-4 grid gap-2">
            <button type="button" onClick={() => setAsking(false)} className="min-h-13 rounded-xl px-4 py-3.5 text-base font-semibold text-brand-ink" style={{ background: 'var(--brand)' }} data-carry-on>Carry on</button>
            <button type="button" onClick={startAgain} className="min-h-13 rounded-xl border px-4 py-3.5 text-base font-semibold" style={{ borderColor: 'var(--line)' }} data-start-again>Start again</button>
          </div>
        </section>
      </div>
    )
  }

  const ready = [
    draft.dates.length > 0 && draft.name.trim().length >= 2 && draft.finish > draft.start,
    draft.divisions.length > 0 && draft.divisions.every((d) => teamCount(d) >= 2),
    Boolean(draft.venue.id || (draft.venue.name ?? '').length >= 2),
    Boolean(previewed?.preview),
  ][step]
  const hint = [
    draft.dates.length === 0 ? 'Tap a day' : draft.finish <= draft.start ? 'Finish is after start' : '',
    draft.divisions.length === 0 ? 'Tap an age group' : draft.divisions.some((d) => teamCount(d) < 2) ? `${draft.divisions.find((d) => teamCount(d) < 2)?.name} needs two teams` : '',
    draft.venue.id || (draft.venue.name ?? '').length >= 2 ? '' : 'Pick a venue', '',
  ][step]
  const titles = ['When is it?', 'Who is playing?', 'Where is it?', 'The draw']

  return (
    <>
      <div className="flex-1 px-4 pb-32 pt-3">
        <ol className="flex gap-1.5" aria-label={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`} data-progress={step + 1}>
          {STEPS.map((s, i) => (
            <li key={s} className="h-1.5 flex-1 rounded-full" style={{ background: i <= step ? 'var(--brand)' : 'var(--surface-2)' }} aria-hidden />
          ))}
        </ol>
        <p className="eyebrow mt-3" data-step-name>{step + 1} of {STEPS.length} · {STEPS[step]}</p>
        <h1 className="mb-3 mt-0.5 text-2xl font-semibold" style={{ color: 'var(--brand-text)' }}>{titles[step]}</h1>

        {step === 0 && <StepDates draft={draft} orgName={org.name} change={change} />}
        {step === 1 && <StepDivisions draft={draft} change={change} />}
        {step === 2 && <StepVenue draft={draft} change={change} />}
        {step === PREVIEW_STEP && (previewed?.preview
          ? <PreviewStep draft={draft} preview={previewed.preview} divisions={previewed.divisions} timezone={previewed.timezone} change={change} />
          : !error && <Working label="Building the draw…" />)}

        {error && (
          <div className="card mt-3 p-3.5" style={{ borderColor: 'var(--no)' }} role="alert" data-wizard-error>
            <p className="font-semibold">{sentence(error)}</p>
            <button type="button" onClick={() => setError(null)} className="mt-2.5 min-h-12 w-full rounded-xl border px-4 font-semibold" style={{ borderColor: 'var(--line)' }}>Try again</button>
          </div>
        )}

        {step === 0 && (
          <div className="mt-5 flex flex-col items-start gap-2">
            <button type="button" onClick={onLeague} className="tap text-sm text-ink-2 underline underline-offset-4" data-league-instead>League season instead</button>
            {onElsewhere && (
              <button type="button" onClick={onElsewhere} className="tap text-left text-sm text-ink-2 underline underline-offset-4" data-run-elsewhere>
                On Dribl or another system? Keep it — use Squadroom to reach every club
              </button>
            )}
          </div>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30" style={{ background: 'var(--surface)', borderTop: '1px solid var(--line)' }} data-wizard-footer>
        <div className="mx-auto flex w-full max-w-md items-center gap-2.5 px-4 pt-2.5" style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}>
          {step > 0 && (
            <button type="button" onClick={() => go(step - 1)} disabled={waiting || publishing} className="min-h-13 flex-none rounded-xl border px-5 py-3.5 text-base font-semibold disabled:opacity-50" style={{ borderColor: 'var(--line)' }} data-back>Back</button>
          )}
          {step < PREVIEW_STEP ? (
            <button type="button" onClick={() => go(step + 1)} disabled={!ready || waiting} className="min-h-13 flex-1 rounded-xl px-5 py-3.5 text-base font-semibold text-brand-ink disabled:opacity-40" style={{ background: 'var(--brand)' }} data-next>
              {!ready && hint ? hint : 'Next'}
            </button>
          ) : (
            <button type="button" onClick={publish} disabled={!ready || waiting || publishing || leaving} className="min-h-13 flex-1 rounded-xl px-5 py-3.5 text-base font-semibold text-brand-ink disabled:opacity-40" style={{ background: 'var(--brand)' }} data-publish>
              {publishing || leaving ? 'Publishing…' : 'Publish'}
            </button>
          )}
        </div>
      </div>
    </>
  )
}

type Action = 'preview' | 'publish'
type Answer = { result?: WizardResult; error?: string }

/** One request for the whole draft: tournament_wizard (0313, 0330). */
async function ask(action: Action, d: Draft): Promise<Answer> {
  const { data, error } = await createClient().rpc('tournament_wizard', { p_draft: toPayload(d), p_action: action })
  if (error || !data) return { error: error?.message }
  return { result: data as unknown as WizardResult }
}

function Working({ label }: { label: string }) {
  return (
    <div className="card p-4" data-skeleton aria-busy>
      <p className="text-base font-semibold">{label}</p>
      <div className="mt-3 h-3 w-2/3 animate-pulse rounded-full" style={{ background: 'var(--surface-2)' }} />
      <div className="mt-2 h-3 w-1/2 animate-pulse rounded-full" style={{ background: 'var(--surface-2)' }} />
    </div>
  )
}

/** Our own sentences are shown as they are; Postgres's are not shown to an organiser. */
function sentence(message: string): string {
  if (/duplicate key|violates|relation|column|syntax|function|null value|JSON|schema cache/i.test(message)) return 'That did not save. Try again.'
  const m = message.trim()
  return (m.charAt(0).toUpperCase() + m.slice(1)).replace(/([^.!?])$/, '$1.')
}
