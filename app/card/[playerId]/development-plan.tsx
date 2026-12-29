'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Sheet } from '@/components/sheet'
import { WhenPro } from '@/components/coach-pro-lock'

/**
 * A child's development plan (hiro item 31; 0471), on the card beside the
 * coach's notes and reports it is built on: goals with a measure and a
 * target date, drafted by the coach, shared, and LOCKED when the family
 * agrees (and the player too, where they have their own login). A change is
 * the next version; the old ones are kept.
 *
 * The database decides who reads what: a family never reads a draft, and
 * the coach's private notes stay notes (the Development section, staff only).
 */
type Goal = { id: string; goal: string; measure: string | null; target_on: string | null }
type Progress = 'not_started' | 'under_way' | 'done'
type Plan = {
  id: string
  version: number
  status: 'draft' | 'shared' | 'agreed' | 'superseded'
  goals: Goal[]
  review_on: string | null
  coach_comment: string | null
  family_comment: string | null
  player_comment: string | null
  family_agreed_at: string | null
  player_agreed_at: string | null
  agreed_at: string | null
  coach: string | null
  progress: Record<string, Progress>
  next_review_on: string | null
  reviews: { id: string; body: string; at: string; by: string | null }[]
}
type Plans = {
  can_write: boolean
  is_family: boolean
  is_player: boolean
  player_agrees: boolean
  first: string
  current: Plan | null
  waiting: Plan | null
  draft: Plan | null
  history: { id: string; version: number; agreed_at: string | null; goals: Goal[] }[]
}

const day = (iso: string) => new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })
const WORD: Record<Progress, string> = { not_started: 'Not started', under_way: 'Under way', done: 'Done' }
const line = { borderColor: 'var(--line)' }
const field = 'mt-0.5 w-full rounded-lg border bg-transparent px-3 py-2 text-base'

export function DevelopmentPlan({ playerId, teamId, orgId }: { playerId: string; teamId: string | null; orgId: string }) {
  return (
    <WhenPro teamId={teamId} feature="idp" orgId={orgId} staffOnly line="Development plans are part of Coach Pro.">
      <Inner playerId={playerId} />
    </WhenPro>
  )
}

function Goals({ plan, showProgress }: { plan: Pick<Plan, 'goals'> & Partial<Pick<Plan, 'progress'>>; showProgress?: boolean }) {
  return (
    <ol className="mt-2 grid gap-2" data-plan-goals>
      {plan.goals.map((g, i) => {
        const p = plan.progress?.[g.id] ?? 'not_started'
        return (
          <li key={g.id} className="rounded-xl border p-3 text-sm" style={line} data-goal={g.id}>
            <p className="font-semibold">{i + 1}. {g.goal}</p>
            {g.measure && <p className="mt-0.5 text-ink-2">How we will know: {g.measure}</p>}
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3">
              {g.target_on && <span>By {day(g.target_on)}</span>}
              {showProgress && (
                <span className="rounded-full px-2 py-0.5 font-semibold" data-goal-progress={p}
                  style={p === 'done' ? { background: 'var(--yes-bg)', color: 'var(--yes)' } : { background: 'var(--surface-2)', color: 'var(--ink-2)' }}>
                  {WORD[p]}
                </span>
              )}
            </p>
          </li>
        )
      })}
    </ol>
  )
}

function Inner({ playerId }: { playerId: string }) {
  const [plans, setPlans] = useState<Plans | null>(null)
  const [sheet, setSheet] = useState<'edit' | 'review' | 'change' | 'history' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [goals, setGoals] = useState<{ id?: string; goal: string; measure: string; target_on: string }[]>([])
  const [reviewOn, setReviewOn] = useState('')
  const [comment, setComment] = useState('')
  const [progress, setProgress] = useState<Record<string, Progress>>({})

  const load = useCallback(async () => {
    const { data, error } = await createClient().rpc('development_plans' as never, { p_player: playerId } as never)
    if (!error) setPlans(data as unknown as Plans)
  }, [playerId])
  useEffect(() => {
    ;(async () => {
      await load()
    })()
  }, [load])

  async function run(fn: string, args: Record<string, unknown>) {
    setBusy(true)
    setError(null)
    const { error } = await createClient().rpc(fn as never, args as never)
    setBusy(false)
    if (error) { setError(error.message); return false }
    setSheet(null)
    await load()
    return true
  }

  if (!plans) return null
  const { current, waiting, draft } = plans
  const family = !plans.can_write
  // A family with nothing shared and nothing agreed sees nothing at all.
  if (family && !current && !waiting) return null

  function openEdit() {
    const from = draft ?? waiting ?? current
    setGoals(from ? from.goals.map((g) => ({ id: from.status === 'agreed' ? undefined : g.id, goal: g.goal, measure: g.measure ?? '', target_on: g.target_on ?? '' })) : [{ goal: '', measure: '', target_on: '' }])
    setReviewOn(from?.review_on ?? '')
    setComment(from && from.status !== 'agreed' ? from.coach_comment ?? '' : '')
    setError(null)
    setSheet('edit')
  }
  function openReview() {
    setProgress({ ...(current?.progress ?? {}) })
    setComment('')
    setReviewOn(current?.next_review_on ?? '')
    setError(null)
    setSheet('review')
  }
  const working = draft ?? waiting
  const iAgreed = waiting ? (plans.is_player && plans.player_agrees ? Boolean(waiting.player_agreed_at) : Boolean(waiting.family_agreed_at)) : false

  return (
    <section className="mt-5" id="plan" data-development-plan>
      <div className="sect">
        <div>
          <span className="eyebrow">Development plan</span>
          <h2 className="display text-lg leading-tight">{plans.first}&apos;s goals</h2>
        </div>
        {plans.can_write && (
          <div className="flex flex-none gap-1.5">
            {current && <button type="button" onClick={openReview} className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold" style={line} data-review-plan>Review</button>}
            <button type="button" onClick={openEdit} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold" style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }} data-edit-plan>
              {working ? 'Edit the draft' : current ? 'Change the plan' : 'Write a plan'}
            </button>
          </div>
        )}
      </div>

      {!current && !working && plans.can_write && (
        <p className="card p-3.5 text-sm text-ink-2" data-plan-empty>No plan yet. Write two or three goals, share them with the family, and the plan locks when they agree.</p>
      )}

      {/* The coach's draft: staff only. */}
      {draft && plans.can_write && (
        <div className="card mb-2 p-3.5" data-plan="draft">
          <p className="text-xs font-semibold text-ink-2">Draft · version {draft.version} · only the team’s staff see this</p>
          <Goals plan={draft} />
          {draft.coach_comment && <p className="mt-2 text-sm text-ink-2">{draft.coach_comment}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={busy} className="btn min-w-fit flex-1" onClick={() => void run('share_development_plan', { p_plan: draft.id })} data-share-plan>Share with the family</button>
            <button type="button" disabled={busy} className="min-w-fit rounded-xl border px-4 py-2.5 text-sm" style={{ borderColor: 'var(--line)', color: 'var(--no)' }} onClick={() => void run('discard_development_plan', { p_plan: draft.id })} data-discard-plan>Discard</button>
          </div>
        </div>
      )}

      {/* Shared, waiting to be agreed. */}
      {waiting && (
        <div className="card mb-2 p-3.5" data-plan="waiting">
          <p className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
            Version {waiting.version} · {family ? (iAgreed ? 'You have agreed. Waiting for the other to agree.' : 'For you to read and agree') : 'Shared. Waiting for the family to agree.'}
          </p>
          <Goals plan={waiting} />
          {waiting.review_on && <p className="mt-2 text-sm text-ink-2">First review: {day(waiting.review_on)}</p>}
          {waiting.coach_comment && <p className="mt-2 text-sm"><b>{waiting.coach ?? 'The coach'}:</b> {waiting.coach_comment}</p>}
          {waiting.family_comment && <p className="mt-1.5 text-sm" data-family-comment><b>Family:</b> {waiting.family_comment}</p>}
          {waiting.player_comment && <p className="mt-1.5 text-sm"><b>{plans.first}:</b> {waiting.player_comment}</p>}
          {plans.player_agrees && (
            <p className="mt-2 text-xs text-ink-3">
              Family: {waiting.family_agreed_at ? 'agreed' : 'not yet'} · {plans.first}: {waiting.player_agreed_at ? 'agreed' : 'not yet'}. It locks when both have agreed.
            </p>
          )}
          {family && !iAgreed && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={busy} className="btn min-w-fit flex-1" onClick={() => void run('answer_development_plan', { p_plan: waiting.id, p_agree: true })} data-agree-plan>Agree to this plan</button>
              <button type="button" disabled={busy} className="min-w-fit flex-1 rounded-xl border px-4 py-2.5 text-sm font-semibold" style={line} onClick={() => { setComment(''); setError(null); setSheet('change') }} data-ask-change>Ask for a change</button>
            </div>
          )}
          {family && <p className="mt-2 text-xs text-ink-3">Once agreed the plan is locked. A change later makes a new version for you to agree again.</p>}
        </div>
      )}

      {/* The plan in force. */}
      {current && (
        <div className="card p-3.5" data-plan="agreed">
          <p className="text-xs font-semibold" style={{ color: 'var(--yes)' }} data-plan-locked>
            Agreed {current.agreed_at ? day(current.agreed_at) : ''} · version {current.version} · locked
          </p>
          <Goals plan={current} showProgress />
          {current.next_review_on && <p className="mt-2 text-sm text-ink-2" data-next-review>Next review: {day(current.next_review_on)}</p>}
          {current.coach_comment && <p className="mt-2 text-sm"><b>{current.coach ?? 'The coach'}:</b> {current.coach_comment}</p>}
          {current.family_comment && <p className="mt-1.5 text-sm"><b>Family:</b> {current.family_comment}</p>}
          {current.player_comment && <p className="mt-1.5 text-sm"><b>{plans.first}:</b> {current.player_comment}</p>}
          {current.reviews.length > 0 && (
            <div className="mt-3 border-t pt-2" style={{ borderColor: 'var(--line-2)' }} data-plan-reviews>
              <span className="eyebrow">Reviews</span>
              <ul className="mt-1 grid gap-2">
                {current.reviews.map((r) => (
                  <li key={r.id} className="text-sm">
                    <p className="whitespace-pre-line">{r.body}</p>
                    <p className="text-xs text-ink-3">{r.by ?? 'The coach'} · {day(r.at)}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      {plans.history.length > 0 && (
        <button type="button" className="tap mt-2 text-xs underline underline-offset-2 text-ink-3" onClick={() => setSheet('history')} data-plan-history>
          Earlier versions ({plans.history.length})
        </button>
      )}
      {error && !sheet && <p className="mt-2 text-sm" role="alert" style={{ color: 'var(--no)' }}>{error}</p>}

      {sheet === 'edit' && (
        <Sheet onClose={() => setSheet(null)}>
          <div data-plan-sheet="edit">
            <h2 className="text-lg font-bold">{working ? 'Edit the draft' : current ? `A new version (${current.version + 1})` : 'A development plan'}</h2>
            <p className="mt-1 text-sm text-ink-2">
              {current && !working ? 'The agreed plan stays as it is until the family agrees to this one.' : 'The family sees nothing until you share it.'}
            </p>
            <ol className="mt-3 grid gap-3">
              {goals.map((g, i) => (
                <li key={i} className="rounded-xl border p-3" style={line} data-goal-edit>
                  <label className="text-sm">
                    <span className="text-ink-2">Goal {i + 1}</span>
                    <input value={g.goal} maxLength={200} onChange={(e) => setGoals((all) => all.map((x, k) => (k === i ? { ...x, goal: e.target.value } : x)))} className={field} style={line} data-goal-text />
                  </label>
                  <label className="mt-2 block text-sm">
                    <span className="text-ink-2">How we will know</span>
                    <input value={g.measure} maxLength={200} onChange={(e) => setGoals((all) => all.map((x, k) => (k === i ? { ...x, measure: e.target.value } : x)))} className={field} style={line} data-goal-measure />
                  </label>
                  <div className="mt-2 flex items-end gap-2">
                    <label className="min-w-0 flex-1 text-sm">
                      <span className="text-ink-2">By</span>
                      <input type="date" value={g.target_on} onChange={(e) => setGoals((all) => all.map((x, k) => (k === i ? { ...x, target_on: e.target.value } : x)))} className={field} style={line} data-goal-date />
                    </label>
                    {goals.length > 1 && <button type="button" className="tap flex-none pb-2 text-xs text-ink-3" onClick={() => setGoals((all) => all.filter((_, k) => k !== i))}>Remove</button>}
                  </div>
                </li>
              ))}
            </ol>
            {goals.length < 8 && <button type="button" className="mt-2 w-full rounded-xl border px-4 py-2.5 text-sm font-semibold" style={line} onClick={() => setGoals((all) => [...all, { goal: '', measure: '', target_on: '' }])} data-add-goal>Add a goal</button>}
            <label className="mt-3 block text-sm">
              <span className="text-ink-2">First review</span>
              <input type="date" value={reviewOn} onChange={(e) => setReviewOn(e.target.value)} className={field} style={line} data-review-on />
            </label>
            <label className="mt-3 block text-sm">
              <span className="text-ink-2">A word to the family (they read this)</span>
              <textarea rows={3} value={comment} maxLength={1000} onChange={(e) => setComment(e.target.value)} className={field} style={line} data-coach-comment />
            </label>
            {error && <p className="mt-3 text-sm" role="alert" style={{ color: 'var(--no)' }}>{error}</p>}
            <button type="button" className="btn mt-4 w-full" disabled={busy || !goals.some((g) => g.goal.trim())} data-save-plan
              onClick={() => void run('save_development_plan', { p_player: playerId, p_data: { goals, review_on: reviewOn || null, coach_comment: comment } })}>
              {busy ? 'Saving…' : 'Save the draft'}
            </button>
          </div>
        </Sheet>
      )}

      {sheet === 'review' && current && (
        <Sheet onClose={() => setSheet(null)}>
          <div data-plan-sheet="review">
            <h2 className="text-lg font-bold">Review the plan</h2>
            <p className="mt-1 text-sm text-ink-2">The family reads this. The goals themselves stay locked.</p>
            <ul className="mt-3 grid gap-3">
              {current.goals.map((g, i) => (
                <li key={g.id}>
                  <p className="text-sm font-semibold">{i + 1}. {g.goal}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {(Object.keys(WORD) as Progress[]).map((p) => (
                      <button key={p} type="button" aria-pressed={(progress[g.id] ?? 'not_started') === p} onClick={() => setProgress((all) => ({ ...all, [g.id]: p }))} data-progress={p}
                        className="min-w-fit flex-1 rounded-full border px-3 py-1.5 text-sm font-semibold"
                        style={(progress[g.id] ?? 'not_started') === p ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : line}>
                        {WORD[p]}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
            <label className="mt-3 block text-sm">
              <span className="text-ink-2">How it is going</span>
              <textarea rows={4} value={comment} maxLength={2000} onChange={(e) => setComment(e.target.value)} className={field} style={line} data-review-body />
            </label>
            <label className="mt-3 block text-sm">
              <span className="text-ink-2">Next review</span>
              <input type="date" value={reviewOn} onChange={(e) => setReviewOn(e.target.value)} className={field} style={line} data-next-review-input />
            </label>
            {error && <p className="mt-3 text-sm" role="alert" style={{ color: 'var(--no)' }}>{error}</p>}
            <button type="button" className="btn mt-4 w-full" disabled={busy || !comment.trim()} data-save-review
              onClick={() => void run('review_development_plan', { p_plan: current.id, p_body: comment, p_progress: Object.fromEntries(current.goals.map((g) => [g.id, progress[g.id] ?? 'not_started'])), p_next_review: reviewOn || null })}>
              {busy ? 'Saving…' : 'Save the review'}
            </button>
          </div>
        </Sheet>
      )}

      {sheet === 'change' && waiting && (
        <Sheet onClose={() => setSheet(null)}>
          <div data-plan-sheet="change">
            <h2 className="text-lg font-bold">Ask for a change</h2>
            <p className="mt-1 text-sm text-ink-2">The coach reads this and can change the plan before you agree.</p>
            <label className="mt-3 block text-sm">
              <span className="text-ink-2">What would you like changed?</span>
              <textarea rows={4} value={comment} maxLength={1000} onChange={(e) => setComment(e.target.value)} className={field} style={line} data-change-text />
            </label>
            {error && <p className="mt-3 text-sm" role="alert" style={{ color: 'var(--no)' }}>{error}</p>}
            <button type="button" className="btn mt-4 w-full" disabled={busy || !comment.trim()} data-send-change
              onClick={() => void run('answer_development_plan', { p_plan: waiting.id, p_agree: false, p_comment: comment })}>
              {busy ? 'Sending…' : 'Send to the coach'}
            </button>
          </div>
        </Sheet>
      )}

      {sheet === 'history' && (
        <Sheet onClose={() => setSheet(null)}>
          <div data-plan-sheet="history">
            <h2 className="text-lg font-bold">Earlier versions</h2>
            <ul className="mt-3 grid gap-4">
              {plans.history.map((h) => (
                <li key={h.id} data-history-version={h.version}>
                  <p className="text-xs font-semibold text-ink-2">Version {h.version}{h.agreed_at ? ` · agreed ${day(h.agreed_at)}` : ''}</p>
                  <Goals plan={h} />
                </li>
              ))}
            </ul>
          </div>
        </Sheet>
      )}
    </section>
  )
}
