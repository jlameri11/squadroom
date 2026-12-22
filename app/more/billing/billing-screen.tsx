'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { AppBar, Screen } from '@/components/app-shell'
import { createClient } from '@/lib/supabase/client'
import { useCurrentOrg } from '@/lib/use-current-org'
import { FAMILIES_LINE, billTotal, money, standingLine, type Interval, type Standing } from '@/lib/billing/rules'

/**
 * More → Billing (Joey's master brief, 22 Dec 2026; 0520): what a club pays
 * Squadroom, for its owners and its Treasurer — the plan, the teams counted,
 * the next invoice, how it is paid, every invoice, and Cancel. No lock-in.
 *
 * One call, `billing_state`, which answers nobody else and nothing at all
 * while billing is not live. It is also where Stripe Checkout sends the
 * payer back: `?session_id=` is handed to the confirm route, which asks
 * Stripe what happened. A parent never reaches a button here: there is no
 * price for a parent to pay anywhere in core Squadroom.
 */
type State = {
  standing: Standing
  club?: { name: string; type: string }
  teams?: number
  team_names?: string[]
  price?: { month_cents: number | null; year_cents: number | null; custom: boolean; placeholder: boolean; gst_bps: number }
  coach_pro?: { price_cents: number | null; placeholder: boolean; on_bill: number; teams: { id: string; name: string; source: string | null; status: string | null; on: boolean }[] }
  subscription?: null | {
    status: string; interval: Interval | null; period_end: string | null; cancel_at_period_end: boolean
    teams_billed: number | null; price_cents: number | null
    payment_method: { type: string; brand: string | null; last4: string | null } | null
  }
  details?: { name: string | null; abn: string | null; email: string | null }
  invoices?: { id: string; number: string | null; status: string; total_cents: number; issued_at: string | null; paid_at: string | null }[]
}

const day = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : ''

function paidBy(pm: NonNullable<State['subscription']>['payment_method']): string {
  if (!pm) return 'No way to pay on file'
  if (pm.type === 'card') return `${pm.brand ? pm.brand[0].toUpperCase() + pm.brand.slice(1) : 'Card'} ending ${pm.last4 ?? '····'}`
  if (pm.type === 'au_becs_debit') return `Bank account ending ${pm.last4 ?? '···'} (direct debit)`
  return 'On file'
}

export function BillingScreen() {
  const org = useCurrentOrg()
  const [state, setState] = useState<State | null | undefined>(undefined)
  const [interval, setIntervalChoice] = useState<Interval>('month')
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [details, setDetails] = useState<{ name: string; abn: string; email: string } | null>(null)

  const orgId = org?.id
  const load = useCallback(async () => {
    if (!orgId) return
    const { data } = await createClient().rpc('billing_state' as never, { p_academy: orgId } as never)
    const s = (data as unknown as State | null) ?? null
    setState(s)
    if (s?.details) setDetails({ name: s.details.name ?? '', abn: s.details.abn ?? '', email: s.details.email ?? '' })
  }, [orgId])

  useEffect(() => {
    if (!orgId) return
    const q = new URLSearchParams(window.location.search)
    const session = q.get('session_id')
    const cancelled = q.get('cancelled')
    if (session || cancelled) window.history.replaceState(null, '', '/more/billing')
    let live = true
    ;(async () => {
      if (cancelled) setNote('Nothing was charged.')
      if (session) {
        // Back from Checkout: the session's id is all the browser says. Stripe says the rest.
        const r = await fetch('/api/billing/confirm', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: session }) }).catch(() => null)
        const j = r ? ((await r.json().catch(() => ({}))) as { ok?: boolean; error?: string; payment_method?: boolean }) : {}
        if (!live) return
        if (r?.ok && j.ok) setNote(j.payment_method ? 'Your new way to pay is saved.' : 'Thank you. Your subscription is set up.')
        else setError(j.error ?? 'We could not check that with Stripe. Open this screen again to try.')
      }
      if (live) await load()
    })()
    return () => {
      live = false
    }
  }, [orgId, load])

  async function post(path: string, body: Record<string, unknown>, key: string, done?: string) {
    setBusy(key)
    setError(null)
    setNote(null)
    try {
      const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      const j = (await r.json().catch(() => ({}))) as { error?: string; url?: string }
      if (!r.ok) setError(j.error ?? 'That did not work. Try again.')
      else if (j.url) {
        window.location.href = j.url
        return
      } else {
        if (done) setNote(done)
        await load()
      }
    } catch {
      setError('No connection. Try again.')
    }
    setBusy(null)
  }

  async function saveDetails() {
    if (!orgId || !details) return
    setBusy('details')
    setError(null)
    const { error: e } = await createClient().rpc('set_billing_details' as never, { p_academy: orgId, p_name: details.name, p_abn: details.abn, p_email: details.email } as never)
    setBusy(null)
    if (e) setError(/ABN|characters|email/i.test(e.message) ? e.message : 'That did not save. Check the ABN (11 digits) and the email.')
    else {
      setNote('Saved. Your next invoice is made out to these details.')
      await load()
    }
  }

  const shell = (body: React.ReactNode) => (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
      <AppBar title="Billing" back="/more" />
      <Screen>{body}</Screen>
    </div>
  )
  if (!org || state === undefined) return shell(<div className="p-4"><div className="card h-64 animate-pulse" data-skeleton /></div>)
  if (state === null) return shell(<p className="m-4 card p-6 text-center text-sm text-ink-2" data-billing-ask>Your club’s Squadroom bill is looked after by its owner and its Treasurer. There is nothing for you to pay.</p>)
  if (!state.standing.applies) return shell(<p className="m-4 card p-6 text-center text-sm text-ink-2" data-billing-none>{standingLine(state.standing)}</p>)

  const sub = state.subscription && state.subscription.status !== 'cancelled' ? state.subscription : null
  const teams = state.teams ?? 1
  const unit = interval === 'year' ? state.price?.year_cents : state.price?.month_cents
  const owing = ['unpaid', 'notice', 'read_only'].includes(state.standing.phase ?? '')
  const cp = state.coach_pro
  const nextTotal = sub && sub.price_cents !== null
    ? billTotal({ teams: sub.teams_billed ?? teams, unitCents: sub.price_cents, coachProTeams: cp?.on_bill ?? 0, coachProCents: cp?.price_cents ?? 0, interval: sub.interval ?? 'month' })
    : null

  return shell(
    <div className="p-4" data-billing-screen data-phase={state.standing.phase}>
      {note && <p className="card mb-3 p-3 text-sm" role="status" style={{ borderColor: 'var(--yes)' }} data-billing-note>{note}</p>}
      {error && <p className="card mb-3 p-3 text-sm" role="alert" style={{ borderColor: 'var(--no)' }} data-billing-error>{error}</p>}

      <div className="card p-4" style={owing ? { borderColor: 'var(--accent)' } : undefined} data-billing-standing>
        <p className="font-semibold">{standingLine(state.standing)}</p>
        {owing && <p className="mt-2 text-sm text-ink-2" data-families-line>{FAMILIES_LINE}</p>}
      </div>

      <div className="sect mt-6">
        <h2 className="eyebrow">Your plan</h2>
        {state.price?.placeholder && <span className="tag" data-price-placeholder>Placeholder price</span>}
      </div>
      <div className="card p-4 text-sm" data-billing-plan>
        <p>
          <span className="font-semibold" data-billing-teams>{teams} {teams === 1 ? 'team' : 'teams'}</span>
          <span className="text-ink-2"> · {state.price?.month_cents !== null && state.price?.month_cents !== undefined ? `${money(state.price.month_cents)} per team per month` : 'price to come'}{state.price?.custom ? ' (your club’s price)' : ''}</span>
        </p>
        <p className="mt-1 text-ink-2">Counted from your active teams{state.team_names?.length ? `: ${state.team_names.slice(0, 6).join(', ')}${state.team_names.length > 6 ? '…' : ''}` : ''}. GST included. Parents never pay Squadroom.</p>

        {sub ? (
          <dl className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3" data-billing-subscription>
            <div>
              <dt className="eyebrow">{sub.cancel_at_period_end ? 'Ends' : 'Next invoice'}</dt>
              <dd className="mt-0.5" data-billing-next>
                {sub.cancel_at_period_end ? `${day(sub.period_end)}. Nothing more will be charged.`
                  : `${day(sub.period_end)}${nextTotal !== null ? ` · about ${money(nextTotal)} (${sub.interval === 'year' ? 'yearly' : 'monthly'})` : ''}`}
              </dd>
            </div>
            <div>
              <dt className="eyebrow">Paid by</dt>
              <dd className="mt-0.5" data-billing-method>{paidBy(sub.payment_method)}</dd>
            </div>
          </dl>
        ) : (
          <div className="mt-4" data-billing-start>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="How often to pay">
              {(['month', 'year'] as const).map((i) => (
                <button key={i} type="button" role="radio" aria-checked={interval === i} onClick={() => setIntervalChoice(i)}
                  className="min-w-fit flex-1 rounded-lg border px-3 py-2.5 text-left" data-interval={i}
                  style={{ borderColor: interval === i ? 'var(--brand)' : 'var(--line)', boxShadow: interval === i ? 'inset 0 0 0 1px var(--brand)' : undefined }}>
                  <span className="block font-semibold">{i === 'month' ? 'Monthly' : 'Yearly'}</span>
                  <span className="block text-ink-2">
                    {(() => {
                      const u = i === 'year' ? state.price?.year_cents : state.price?.month_cents
                      return u !== null && u !== undefined ? `${money(billTotal({ teams, unitCents: u }))} a ${i}` : 'price to come'
                    })()}
                  </span>
                </button>
              ))}
            </div>
            <button type="button" className="btn mt-3 w-full" disabled={busy !== null || unit === null || unit === undefined}
              onClick={() => post('/api/billing/checkout', { academyId: org.id, interval }, 'start')} data-billing-pay>
              {state.standing.phase === 'trial' ? 'Set up payment' : 'Pay now'}
            </button>
            <p className="mt-2 text-ink-2">Card or bank account (BECS Direct Debit), through Stripe. {state.standing.phase === 'trial' ? 'Nothing is charged until your free start ends. ' : ''}Cancel any time: no lock-in.</p>
          </div>
        )}
      </div>

      {sub && (
        <div className="mt-3 flex flex-wrap gap-2" data-billing-actions>
          <button type="button" className="btn btn-quiet min-w-fit flex-1" disabled={busy !== null} onClick={() => post('/api/billing/payment-method', { academyId: org.id }, 'method')} data-billing-change-method>Change how you pay</button>
          {sub.cancel_at_period_end ? (
            <button type="button" className="btn btn-quiet min-w-fit flex-1" disabled={busy !== null}
              onClick={() => post('/api/billing/cancel', { academyId: org.id, resume: true }, 'cancel', 'Your subscription carries on.')} data-billing-keep>Keep my subscription</button>
          ) : confirmCancel ? (
            <button type="button" className="btn btn-quiet min-w-fit flex-1" disabled={busy !== null} style={{ color: 'var(--no)' }}
              onClick={() => { setConfirmCancel(false); void post('/api/billing/cancel', { academyId: org.id }, 'cancel', 'Cancelled. Nothing more will be charged.') }} data-billing-cancel-yes>Yes, cancel</button>
          ) : (
            <button type="button" className="btn btn-quiet min-w-fit flex-1" disabled={busy !== null} onClick={() => setConfirmCancel(true)} data-billing-cancel>Cancel subscription</button>
          )}
        </div>
      )}
      {sub && <p className="mt-2 px-1 text-sm text-ink-2">Cancel any time. No lock-in, no notice period: it stops at the end of what you have paid for.</p>}

      {sub && sub.status === 'active' && cp && cp.price_cents !== null && cp.teams.length > 0 && (
        <>
          <div className="sect mt-6">
            <h2 className="eyebrow">Coach Pro on this bill</h2>
            <span className="text-sm text-ink-2">{money(cp.price_cents)} per team per month{cp.placeholder ? ' (placeholder)' : ''}</span>
          </div>
          <ul className="card overflow-hidden" data-billing-coach-pro>
            {cp.teams.map((t) => {
              const onBill = t.source === 'bill' && (t.status === 'active' || t.status === 'past_due')
              const elsewhere = t.on && !onBill
              return (
                <li key={t.id} className="row justify-between gap-3" data-bill-team={t.id} data-on-bill={onBill ? '1' : '0'}>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{t.name}</span>
                    <span className="block truncate text-sm text-ink-3">{onBill ? 'Coach Pro, on this bill' : elsewhere ? 'Has Coach Pro already' : 'No Coach Pro'}</span>
                  </span>
                  {!elsewhere && (
                    <button type="button" className="tap min-w-fit flex-none text-sm font-semibold underline" disabled={busy !== null}
                      onClick={() => post('/api/billing/coach-pro', { teamId: t.id, on: !onBill }, `cp-${t.id}`, onBill ? `Coach Pro taken off ${t.name}.` : `Coach Pro added for ${t.name}.`)} data-bill-team-toggle>
                      {onBill ? 'Remove' : 'Add'}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}

      <div className="sect mt-6">
        <h2 className="eyebrow">Invoices</h2>
      </div>
      {state.invoices && state.invoices.length > 0 ? (
        <ul className="card overflow-hidden" data-billing-invoices>
          {state.invoices.map((i) => (
            <li key={i.id}>
              <Link href={`/more/billing/invoice/${i.id}`} className="row justify-between gap-3" data-invoice-row>
                <span className="min-w-0">
                  <span className="block truncate font-medium">{day(i.issued_at)} · {money(i.total_cents)}</span>
                  <span className="block truncate text-sm text-ink-3">Tax invoice {i.number ?? ''}</span>
                </span>
                <span className="flex-none rounded-full px-2.5 py-1 text-sm font-semibold"
                  style={i.status === 'paid' ? { background: 'var(--yes-bg)', color: 'var(--yes)' } : i.status === 'open' ? { background: 'var(--no-bg)', color: 'var(--no)' } : { background: 'var(--surface-2)', color: 'var(--ink-2)' }}>
                  {i.status === 'paid' ? 'Paid' : i.status === 'open' ? 'Due' : i.status === 'void' ? 'Void' : 'Written off'}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="card p-4 text-sm text-ink-2" data-billing-no-invoices>No invoices yet. Each one is a tax invoice with GST shown.</p>
      )}

      {details && (
        <>
          <div className="sect mt-6">
            <h2 className="eyebrow">Invoice details</h2>
          </div>
          <div className="card grid grid-cols-[minmax(0,1fr)] gap-3 p-4 text-sm" data-billing-details>
            <label className="grid gap-1 text-ink-2">Name on the invoice
              <input value={details.name} onChange={(e) => setDetails({ ...details, name: e.target.value })} maxLength={160} className="rounded-lg border border-[var(--line)] bg-transparent px-3 py-2.5 text-ink" />
            </label>
            <label className="grid gap-1 text-ink-2">Your club’s ABN (if it has one)
              <input value={details.abn} onChange={(e) => setDetails({ ...details, abn: e.target.value })} inputMode="numeric" maxLength={14} className="rounded-lg border border-[var(--line)] bg-transparent px-3 py-2.5 text-ink" />
            </label>
            <label className="grid gap-1 text-ink-2">Email for invoices
              <input value={details.email} onChange={(e) => setDetails({ ...details, email: e.target.value })} type="email" maxLength={200} className="rounded-lg border border-[var(--line)] bg-transparent px-3 py-2.5 text-ink" />
            </label>
            <button type="button" className="btn btn-quiet" disabled={busy !== null} onClick={saveDetails} data-billing-save-details>Save</button>
          </div>
        </>
      )}
    </div>
  )
}
