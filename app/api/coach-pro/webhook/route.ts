import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { eventSubscriptionId, type EventLike } from '@/lib/coach-pro-rules'
import { coachProStripe, syncSubscription } from '@/lib/coach-pro-server'
import { drainBillingJobs } from '@/lib/billing/jobs'
import type { Db } from '@/lib/billing/server'
import '@/lib/analysis-pro/jobs'

/**
 * Stripe's word on a Coach Pro subscription after the day it was bought
 * (0450): renewed, card failed, cancelled, ended.
 *
 * Its own endpoint with its own secret. app/api/payments/webhook hears the
 * clubs' CONNECTED accounts; these are events on Squadroom's own account,
 * which Stripe signs with a different endpoint's secret, and the two must
 * never share a handler — one marks a family's fee paid, the other switches
 * a team's add-on. STRIPE_COACH_PRO_WEBHOOK_SECRET unset: refused politely,
 * and Coach Pro still works on the buyer's return (the confirm route).
 *
 * Signature on the raw body first. Then the event only says WHICH
 * subscription; what it is now is read back from Stripe, so events out of
 * order cannot walk a team backwards. 200 for anything ignored on purpose.
 */
export async function POST(request: Request) {
  const s = coachProStripe()
  const secret = process.env.STRIPE_COACH_PRO_WEBHOOK_SECRET
  if (!s.stripe || !secret) {
    return NextResponse.json({ error: 'Coach Pro’s webhook is not set up on this deployment.' }, { status: 503 })
  }
  const signature = request.headers.get('stripe-signature')
  if (!signature) return new Response('No signature', { status: 400 })
  const raw = await request.text()

  let event
  try {
    event = s.stripe.webhooks.constructEvent(raw, signature, secret)
  } catch (err) {
    console.error('coach pro webhook rejected', err instanceof Error ? err.message : 'bad signature')
    return new Response('Bad signature', { status: 400 })
  }

  const subscription = eventSubscriptionId(event as unknown as EventLike)
  if (!subscription) return NextResponse.json({ received: true, ignored: true })

  const session = event.type === 'checkout.session.completed' ? (event.data.object as { id?: string }).id ?? null : null
  try {
    const admin = createAdminClient()
    const { action } = await syncSubscription(s.stripe, admin, subscription, session)
    // No double paying (0523), and a deleted team's cancellation (0521): the queue is done while we are here.
    if (action !== 'same' && action !== 'ignored') await drainBillingJobs(s.stripe, admin as unknown as Db, 20).catch(() => null)
    return NextResponse.json({ received: true, action })
  } catch (err) {
    // A 500 asks Stripe to try again, which is right for a database that did not answer.
    console.error('coach pro webhook failed', err instanceof Error ? err.message : err)
    return NextResponse.json({ error: 'Try again' }, { status: 500 })
  }
}
