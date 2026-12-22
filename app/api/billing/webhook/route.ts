import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { billingEventTarget, type EventLike } from '@/lib/billing/rules'
import { billingStripe, syncClubBilling, type Db } from '@/lib/billing/server'
import { drainBillingJobs } from '@/lib/billing/jobs'
import { syncAnalysisPro } from '@/lib/analysis-pro/server'
import '@/lib/analysis-pro/jobs'

/**
 * Stripe's word on what Squadroom itself sells by subscription, after the
 * day it was bought (0520, 0523): a club's bill renewed, its card or bank
 * debit failed, an invoice issued or paid, the subscription cancelled; and
 * the same for a parent's Analysis Pro.
 *
 * Its own endpoint with its own secret, STRIPE_BILLING_WEBHOOK_SECRET.
 * app/api/payments/webhook hears the clubs' CONNECTED accounts (a family's
 * fee); app/api/coach-pro/webhook hears a team's own Coach Pro. These are
 * events on Squadroom's own account about a club's bill, and none of the
 * three shares a handler. Unset: refused politely, and billing still works
 * on the payer's return (the confirm route) and by the daily sweep.
 *
 * Signature on the raw body first. Then the event only says WHICH
 * subscription; what it is now is read back from Stripe, so events out of
 * order cannot walk a club backwards. 200 for anything ignored on purpose.
 */
export async function POST(request: Request) {
  const s = billingStripe()
  const secret = process.env.STRIPE_BILLING_WEBHOOK_SECRET
  if (!s.stripe || !secret) {
    return NextResponse.json({ error: 'Squadroom billing’s webhook is not set up on this deployment.' }, { status: 503 })
  }
  const signature = request.headers.get('stripe-signature')
  if (!signature) return new Response('No signature', { status: 400 })
  const raw = await request.text()

  let event
  try {
    event = s.stripe.webhooks.constructEvent(raw, signature, secret)
  } catch (err) {
    console.error('billing webhook rejected', err instanceof Error ? err.message : 'bad signature')
    return new Response('Bad signature', { status: 400 })
  }

  const target = billingEventTarget(event as unknown as EventLike)
  if (!target) return NextResponse.json({ received: true, ignored: true })

  const admin = createAdminClient() as unknown as Db
  try {
    // An invoice does not say what its subscription is for: each reader ignores what is not its own.
    const results: string[] = []
    if (target.kind !== 'analysis_pro') results.push((await syncClubBilling(s.stripe, admin, target.subscription)).action)
    if (target.kind !== 'club_billing') results.push((await syncAnalysisPro(s.stripe, admin, target.subscription)).action)
    const action = results.find((a) => a !== 'ignored') ?? 'ignored'
    if (action !== 'ignored') await drainBillingJobs(s.stripe, admin, 10).catch(() => null)
    return NextResponse.json({ received: true, action })
  } catch (err) {
    // A 500 asks Stripe to try again, which is right for a database that did not answer.
    console.error('billing webhook failed', err instanceof Error ? err.message : err)
    return NextResponse.json({ error: 'Try again' }, { status: 500 })
  }
}
