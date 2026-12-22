import type Stripe from 'stripe'
import { billingStripe, type Db } from '@/lib/billing/server'
import { ANALYSIS_PRO_NOT_ON_SALE, stripeEntitlement, type EntitlementRecord, type SubscriptionLike } from '@/lib/analysis-pro/rules'

/**
 * The server's half of a parent's Analysis Pro (0523). On the web it is a
 * Stripe subscription on SQUADROOM'S OWN account — the same guarded client
 * as club billing (test keys only), no `stripeAccount`, nothing shared with
 * lib/stripe or a club's fees: an extra a parent buys is a separate product
 * on a separate code path, never a line on a club's invoice (CLAUDE.md).
 */
export function analysisStripe(): { stripe: Stripe; error?: undefined } | { stripe?: undefined; error: string } {
  const s = billingStripe()
  return s.stripe ? s : { error: ANALYSIS_PRO_NOT_ON_SALE }
}

export type Recorded = { action: string; entitlement: string | null; double: boolean }

/** Hand the database what a shop says a child's subscription is. The one way an entitlement changes after money. */
export async function recordEntitlement(admin: Db, record: EntitlementRecord): Promise<Recorded> {
  const { data, error } = await admin.rpc('analysis_pro_record', { p: record })
  if (error) throw new Error(error.message)
  const r = (data ?? {}) as { action?: string; entitlement?: string; double?: boolean }
  return { action: r.action ?? 'ignored', entitlement: r.entitlement ?? null, double: r.double === true }
}

/** Read a parent's subscription back from Stripe and record what it is now (the confirm route, cancel, restore, the webhook). */
export async function syncAnalysisPro(stripe: Stripe, admin: Db, subscriptionId: string): Promise<{ action: string; entitlement: string | null; double: boolean }> {
  const sub = await stripe.subscriptions.retrieve(subscriptionId)
  const rec = stripeEntitlement(sub as unknown as SubscriptionLike)
  if (!rec) return { action: 'ignored', entitlement: null, double: false }
  return recordEntitlement(admin, rec)
}
