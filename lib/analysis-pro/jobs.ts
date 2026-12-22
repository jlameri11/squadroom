import type Stripe from 'stripe'
import { registerBillingJob } from '@/lib/billing/jobs'
import { proRataRefund } from '@/lib/analysis-pro/rules'

/**
 * Analysis Pro's work for the billing queue (0520's `billing_jobs`, drained
 * by lib/billing/jobs.ts). Imported for its effect by the routes that drain.
 *
 * end_analysis_pro — NO DOUBLE PAYING. A child's team got Coach Pro while a
 * parent was paying for that child on the web (0523's trigger queued this).
 * In order, so a crash between two steps is safe to run again:
 *   1. the refund: the share of the last payment for the time not used,
 *      from now to the period's end (proRataRefund), made once (Stripe's
 *      idempotency key is the entitlement and the subscription);
 *   2. the subscription cancelled at Stripe, now, with no final invoice;
 *   3. the entitlement ended in the database, which tells the parent what
 *      happened and what came back (analysis_pro_ended).
 * The child loses nothing: Analysis Pro is theirs through the team.
 */
const gone = (err: unknown) => {
  const e = err as { code?: string; message?: string }
  return e.code === 'resource_missing' || /No such subscription|already been canceled|canceled subscription/i.test(e.message ?? '')
}

type Paid = { cents: number; charge: string | null; paymentIntent: string | null; refunded: number }

/** The payment that paid for the subscription's current period: its amount and what to refund against. */
async function lastPayment(stripe: Stripe, sub: Stripe.Subscription): Promise<Paid | null> {
  const customer = typeof sub.customer === 'string' ? sub.customer : sub.customer.id
  const invoices = await stripe.invoices.list({ subscription: sub.id, status: 'paid', limit: 1 })
  const inv = invoices.data[0]
  if (!inv || !(inv.amount_paid > 0)) return null
  // Which charge paid it: the customer's succeeded charge of that amount made when the invoice was paid.
  const charges = await stripe.charges.list({ customer, limit: 10 })
  const paidAt = inv.status_transitions?.paid_at ?? inv.created
  const charge = charges.data
    .filter((c) => c.paid && c.status === 'succeeded' && c.amount === inv.amount_paid)
    .sort((a, b) => Math.abs(a.created - paidAt) - Math.abs(b.created - paidAt))[0]
  if (!charge) return null
  return { cents: inv.amount_paid, charge: charge.id, paymentIntent: typeof charge.payment_intent === 'string' ? charge.payment_intent : null, refunded: charge.amount_refunded ?? 0 }
}

registerBillingJob('end_analysis_pro', async (stripe, admin, p) => {
  const entitlement = String(p.entitlement ?? '')
  const { data: row } = await admin.from('child_analysis_pro').select('id, status, source, stripe_subscription_id').eq('id', entitlement).maybeSingle()
  if (!row || row.source !== 'stripe' || !row.stripe_subscription_id) return { skipped: 'no web subscription' }
  if (row.status !== 'active' && row.status !== 'past_due') return { skipped: 'already ended' }
  const subId = row.stripe_subscription_id as string
  let refund = 0
  let sub: Stripe.Subscription | null = null
  try {
    sub = await stripe.subscriptions.retrieve(subId)
  } catch (err) {
    if (!gone(err)) throw err
  }
  if (sub && sub.status !== 'canceled') {
    const item = sub.items.data[0]
    const paid = sub.status === 'active' ? await lastPayment(stripe, sub) : null
    if (paid && paid.charge && item) {
      refund = proRataRefund({
        paidCents: paid.cents, periodStart: item.current_period_start, periodEnd: item.current_period_end,
        at: Math.floor(Date.now() / 1000), alreadyRefundedCents: paid.refunded,
      })
      if (refund > 0) {
        await stripe.refunds.create(
          { charge: paid.charge, amount: refund, reason: 'requested_by_customer', metadata: { kind: 'analysis_pro', entitlement, why: 'team_has_coach_pro' } },
          { idempotencyKey: `analysis-pro-refund:${entitlement}:${subId}` })
      }
    }
    try {
      await stripe.subscriptions.cancel(subId, { prorate: false, invoice_now: false })
    } catch (err) {
      if (!gone(err)) throw err
    }
  }
  const { error } = await admin.rpc('analysis_pro_ended', { p_entitlement: entitlement, p_refund_cents: refund, p_reason: String(p.reason ?? 'team_has_coach_pro') })
  if (error) throw new Error(error.message)
  return { ended: entitlement, refund_cents: refund }
})

/** A child was removed while a web subscription ran: it stops being charged. */
registerBillingJob('cancel_analysis_pro', async (stripe, _admin, p) => {
  const id = String(p.subscription ?? '')
  if (!id.startsWith('sub_')) return { skipped: 'no subscription' }
  try {
    await stripe.subscriptions.cancel(id)
  } catch (err) {
    if (!gone(err)) throw err
    return { already: true }
  }
  return { cancelled: id }
})
