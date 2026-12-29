'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AppBar, Screen } from '@/components/app-shell'
import { CoachProLock } from '@/components/coach-pro-lock'
import { useCurrentOrg } from '@/lib/use-current-org'
import { PRO_FEATURES, useFeatures } from '@/lib/features'
import { forgetCoachPro, useCoachPro, type CoachProTeam } from '@/lib/coach-pro'
import { failedCardLine, priceLabel } from '@/lib/coach-pro-rules'

/**
 * More → Coach Pro (Joey, 20 Dec 2026; 0450): each team the person runs, on
 * or off and until when, Add or Cancel, and what Coach Pro unlocks.
 *
 * For the people who run a team: an owner or admin sees every team, a coach
 * or manager their own (`coach_pro`, the database's list). A parent who
 * finds the address is told to ask their club and offered nothing to pay.
 * It is also where Stripe Checkout sends the buyer back: `?session_id=` is
 * handed to the confirm route, which asks Stripe whether it was paid.
 */
const day = (iso: string) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })

export function CoachProScreen() {
  const org = useCurrentOrg()
  const pro = useCoachPro(org?.id, { always: true })
  const { on } = useFeatures(org?.id)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Back from Checkout: the session's id is all the browser says. Stripe says the rest.
  useEffect(() => {
    if (!org) return
    const q = new URLSearchParams(window.location.search)
    const session = q.get('session_id')
    const cancelled = q.get('cancelled')
    if (!session && !cancelled) return
    window.history.replaceState(null, '', '/more/coach-pro')
    if (cancelled) {
      queueMicrotask(() => setNote('Nothing was charged.'))
      return
    }
    let live = true
    void fetch('/api/coach-pro/confirm', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: session }) })
      .then(async (r) => ({ ok: r.ok, j: (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string; card?: boolean; paid?: boolean } }))
      .then(({ ok, j }) => {
        if (!live) return
        if (ok && j.ok && j.card) setNote(j.paid ? 'Paid. Coach Pro carries on.' : 'The new card is saved. The payment has not gone through yet.')
        else if (ok && j.ok) setNote('Coach Pro is on.')
        else setError(j.error ?? 'We could not check that payment. Open this screen again to try.')
        forgetCoachPro(org.id)
      })
      .catch(() => live && setError('No connection. Open this screen again to finish.'))
    return () => {
      live = false
    }
  }, [org])

  async function change(team: CoachProTeam, resume: boolean) {
    setBusy(team.team_id)
    setError(null)
    setNote(null)
    try {
      const r = await fetch('/api/coach-pro/cancel', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ teamId: team.team_id, resume }) })
      const j = (await r.json().catch(() => ({}))) as { error?: string }
      if (!r.ok) setError(j.error ?? 'That did not work. Try again.')
      else setNote(resume ? `${team.team_name} keeps Coach Pro.` : `${team.team_name}: Coach Pro ends when the paid time runs out.`)
      forgetCoachPro(org?.id)
    } catch {
      setError('No connection. Try again.')
    }
    setBusy(null)
  }

  // "Update card": Stripe's own page collects it; back here the confirm route tries the unpaid invoice on it.
  async function updateCard(team: CoachProTeam) {
    setBusy(team.team_id)
    setError(null)
    setNote(null)
    try {
      const r = await fetch('/api/coach-pro/card', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ teamId: team.team_id }) })
      const j = (await r.json().catch(() => ({}))) as { url?: string; error?: string }
      if (r.ok && j.url) {
        window.location.assign(j.url)
        return
      }
      setError(j.error ?? 'That did not work. Try again.')
    } catch {
      setError('No connection. Try again.')
    }
    setBusy(null)
  }

  const shell = (body: React.ReactNode) => (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
      <AppBar title="Coach Pro" back="/more" />
      <Screen>{body}</Screen>
    </div>
  )
  if (!org || !pro.loaded) return shell(<div className="p-4"><div className="card h-64 animate-pulse" data-skeleton /></div>)

  const mayRun = org.role === 'owner' || org.role === 'admin'
  return shell(
    <div className="p-4" data-coach-pro-screen>
      {note && <p className="card mb-3 p-3 text-sm" role="status" style={{ borderColor: 'var(--yes)' }} data-coach-pro-note>{note}</p>}
      {error && <p className="card mb-3 p-3 text-sm" role="alert" style={{ borderColor: 'var(--no)' }}>{error}</p>}

      {pro.teams.length === 0 ? (
        <p className="card p-6 text-center text-sm text-ink-2" data-coach-pro-ask>Coach Pro is added by the people who run a team. Ask your club.</p>
      ) : (
        <>
          <div className="sect">
            <h2 className="eyebrow">Your teams</h2>
            {pro.price && <span className="text-sm text-ink-2" data-coach-pro-price>{priceLabel(pro.price)}</span>}
          </div>
          <div className="stack grid-cols-[minmax(0,1fr)]">
            {pro.teams.map((t) =>
              t.is_on ? (
                <div key={t.team_id} className="card flex flex-wrap items-center gap-x-3 gap-y-2 px-3.5 py-3" data-pro-team={t.team_id} data-on="1">
                  <span className="min-w-0 flex-1 basis-40">
                    <span className="block truncate font-medium">{t.team_name}</span>
                    <span className="block text-sm text-ink-2" data-pro-until>
                      {t.status === 'comped'
                        ? t.until ? `On until ${day(t.until)}` : 'On'
                        : t.status === 'past_due' ? (t.stops_at ? `On until ${day(t.stops_at)}` : 'On')
                        : t.cancel_at_period_end ? `Ends ${t.until ? day(t.until) : 'soon'}` : `On · renews ${t.until ? day(t.until) : 'monthly'}`}
                    </span>
                  </span>
                  {t.status === 'past_due' && t.can_manage && (
                    <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-2 border-t pt-2" style={{ borderColor: 'var(--line)' }} data-pro-card-failed>
                      <p className="min-w-0 flex-1 basis-40 text-sm" role="status" data-pro-failed-line>
                        {failedCardLine({ teamName: t.team_name, stopsAt: t.stops_at ?? null }, day)}
                      </p>
                      {t.source === 'bill' ? (
                        <Link href="/more/billing" className="min-w-fit flex-none rounded-full border px-3 py-2 text-sm font-semibold" style={{ borderColor: 'var(--line)', color: 'var(--brand-text)' }} data-pro-update-card>
                          Open Billing
                        </Link>
                      ) : (
                        <button type="button" disabled={busy === t.team_id} onClick={() => updateCard(t)}
                          className="min-w-fit flex-none rounded-full border px-3 py-2 text-sm font-semibold" style={{ borderColor: 'var(--line)', color: 'var(--brand-text)' }} data-pro-update-card>
                          Update card
                        </button>
                      )}
                    </div>
                  )}
                  {t.status === 'active' && t.can_manage && (
                    <button type="button" disabled={busy === t.team_id} onClick={() => change(t, t.cancel_at_period_end)}
                      className="min-w-fit flex-none rounded-full border px-3 py-2 text-sm font-semibold" style={{ borderColor: 'var(--line)', color: 'var(--brand-text)' }} data-pro-change>
                      {t.cancel_at_period_end ? 'Keep Coach Pro' : 'Cancel at the end of the month'}
                    </button>
                  )}
                </div>
              ) : (
                <div key={t.team_id} data-pro-team={t.team_id} data-on="0">
                  <CoachProLock teamId={t.team_id} feature="Coach Pro" orgId={org.id}
                    line={t.status === 'past_due' ? `${failedCardLine({ teamName: t.team_name, stopsAt: t.stops_at ?? null }, day)} Add Coach Pro again to carry on.` : `${t.team_name} does not have Coach Pro.`} />
                </div>
              )
            )}
          </div>
        </>
      )}

      <div className="sect mt-6">
        <h2 className="eyebrow">What it unlocks</h2>
      </div>
      <ul className="card overflow-hidden" data-pro-unlocks>
        {PRO_FEATURES.map((f) => (
          <li key={f.key} className="row justify-between gap-3" data-pro-feature={f.key}>
            <span className="min-w-0">
              <span className="block truncate font-medium">{f.label}</span>
              <span className="block truncate text-sm text-ink-3">{f.what}</span>
            </span>
            {on(f.key) && <span className="tag flex-none">Added</span>}
          </li>
        ))}
      </ul>
      {mayRun && (
        <p className="mt-3 px-1 text-sm text-ink-2">
          A feature shows once your club adds it. <Link href="/more/features" className="tap font-semibold underline" data-pro-add-features>Add features</Link>
        </p>
      )}
    </div>
  )
}
