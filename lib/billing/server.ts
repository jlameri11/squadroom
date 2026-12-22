import Stripe from 'stripe'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  BILLING_NOT_ON, billingSettings, clubSubscriptionRecord, invoiceRecord, isTestKey, splitItems, unpaidSince,
  type BillingSettings, type InvoiceLike, type InvoiceRecord, type SubscriptionLike,
} from '@/lib/billing/rules'

/**
 * The server's half of club billing (0520–0521): Stripe on SQUADROOM'S OWN
 * account, for the routes under app/api/billing and nothing else.
 *
 * Deliberately not lib/stripe: that is Connect, direct charges on a club's
 * account for a family's fees. The two share the SDK and one environment
 * variable and no code — "platform billing and academy collections never
 * share a code path" (CLAUDE.md). No call made through this file carries a
 * `stripeAccount`.
 */
// The generated types do not know 0520's functions until the lead regenerates them; the calls are named here once.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = SupabaseClient<any, any, any>

/**
 * Stripe for billing, or why not. The ONE place a billing route gets a
 * client, so the test-mode guard cannot be walked around: with a live key
 * this answers "not switched on" and no client exists to call with.
 */
export function billingStripe(): { stripe: Stripe; error?: undefined } | { stripe?: undefined; error: string } {
  const key = process.env.STRIPE_SECRET_KEY
  if (!isTestKey(key)) return { error: BILLING_NOT_ON }
  return { stripe: new Stripe(key, { apiVersion: '2026-08-26.dahlia', typescript: true, appInfo: { name: 'Squadroom billing' } }) }
}

export async function loadBillingSettings(admin: Db): Promise<BillingSettings> {
  const { data } = await admin.from('platform_settings').select('key, value').or('key.like.billing_%,key.like.coach_pro_%')
  return billingSettings(data)
}

/** Coach Pro as a line on a club's bill needs a product at Stripe to hang its price on: one, made once, found by its id. */
async function coachProProduct(stripe: Stripe): Promise<string> {
  const id = 'squadroom_coach_pro_on_bill'
  try {
    await stripe.products.create({ id, name: 'Coach Pro (per team)', description: 'Squadroom Coach Pro for one team, on the club’s bill.' })
  } catch (err) {
    if ((err as { code?: string }).code !== 'resource_already_exists') throw err
  }
  return id
}

/**
 * Read a club's subscription back from Stripe — the subscription, its way
 * to pay and its invoices — and record what it is now. Used by the confirm
 * route, the cancel route, the webhook and the sweep alike, so there is one
 * way a club's billing changes after money: Stripe's own answer.
 */
export async function syncClubBilling(stripe: Stripe, admin: Db, subscriptionId: string): Promise<{ action: string; academyId: string | null }> {
  const sub = await stripe.subscriptions.retrieve(subscriptionId, { expand: ['default_payment_method'] })
  const like = sub as unknown as SubscriptionLike
  if (like.metadata?.kind !== 'club_billing') return { action: 'ignored', academyId: null }
  const settings = await loadBillingSettings(admin)
  const academyId = like.metadata.academy_id

  const list = await stripe.invoices.list({ subscription: subscriptionId, limit: 24 })
  const invoices: InvoiceRecord[] = []
  for (const inv of list.data) {
    const rec = invoiceRecord(inv as unknown as InvoiceLike, settings.gstBps)
    if (!rec || rec.status === 'draft') continue
    invoices.push(rec)
    const { error } = await admin.rpc('billing_invoice_record', { p_academy: academyId, p: rec })
    if (error) throw new Error(error.message)
  }
  const rec = clubSubscriptionRecord(like, unpaidSince(invoices))
  if (!rec) return { action: 'ignored', academyId: null }
  const { data, error } = await admin.rpc('billing_record', { p_academy: rec.academy_id, p: rec })
  if (error) throw new Error(error.message)
  return { action: String(data), academyId: rec.academy_id }
}

/**
 * Bring a club's bill into line with the club: one team line counting its
 * active teams, one Coach Pro line counting the teams whose Coach Pro is on
 * the bill (made when the first is added, removed with the last). Stripe
 * charges or credits the difference pro rata on the next invoice. Then the
 * subscription is read back and recorded.
 */
export async function syncClubQuantities(stripe: Stripe, admin: Db, academyId: string): Promise<{ action: string; teams: number; coachPro: number } | null> {
  const { data: b } = await admin.from('org_billing').select('status, stripe_subscription_id, billing_interval').eq('academy_id', academyId).maybeSingle()
  if (!b?.stripe_subscription_id || (b.status !== 'active' && b.status !== 'past_due')) return null
  const sub = await stripe.subscriptions.retrieve(b.stripe_subscription_id)
  if (sub.status === 'canceled' || sub.status === 'incomplete_expired') {
    const done = await syncClubBilling(stripe, admin, sub.id)
    return { action: done.action, teams: 0, coachPro: 0 }
  }
  const { teams: teamItem, coachPro: cpItem } = splitItems(sub as unknown as SubscriptionLike)
  const { count: teamCount } = await admin.from('teams').select('id', { count: 'exact', head: true }).eq('academy_id', academyId).eq('status', 'active')
  const teams = Math.max(1, teamCount ?? 0)
  const { data: cpRows } = await admin.from('team_coach_pro').select('team_id, teams!inner(status)').eq('academy_id', academyId).eq('source', 'bill').in('status', ['active', 'past_due']).eq('teams.status', 'active')
  const coachPro = cpRows?.length ?? 0

  if (teamItem?.id && teamItem.quantity !== teams) {
    await stripe.subscriptionItems.update(teamItem.id, { quantity: teams, proration_behavior: 'create_prorations' })
  }
  if (coachPro > 0 && !cpItem) {
    const settings = await loadBillingSettings(admin)
    if (settings.coachProCents) {
      const interval = (teamItem?.price?.recurring?.interval === 'year' ? 'year' : 'month') as 'month' | 'year'
      await stripe.subscriptionItems.create({
        subscription: sub.id,
        quantity: coachPro,
        price_data: {
          currency: 'aud', product: await coachProProduct(stripe),
          unit_amount: settings.coachProCents * (interval === 'year' ? 12 : 1), recurring: { interval },
        },
        metadata: { line: 'coach_pro' },
        proration_behavior: 'create_prorations',
      })
    }
  } else if (cpItem?.id && coachPro === 0) {
    await stripe.subscriptionItems.del(cpItem.id, { proration_behavior: 'create_prorations' })
  } else if (cpItem?.id && cpItem.quantity !== coachPro) {
    await stripe.subscriptionItems.update(cpItem.id, { quantity: coachPro, proration_behavior: 'create_prorations' })
  }
  const done = await syncClubBilling(stripe, admin, sub.id)
  return { action: done.action, teams, coachPro }
}
