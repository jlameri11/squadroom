import Stripe from 'stripe'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/database.types'
import { NOT_ON_SALE, isTestKey, priceFromSettings, subscriptionRecord, type CoachProPrice, type SubscriptionLike } from '@/lib/coach-pro-rules'

/**
 * The server's half of Coach Pro (0450): Stripe on SQUADROOM'S OWN account,
 * for the routes under app/api/coach-pro and nothing else.
 *
 * Deliberately not lib/stripe: that is Connect, direct charges on a club's
 * account for a family's fees. The two share the SDK and one environment
 * variable and no code — "platform billing and academy collections never
 * share a code path" (CLAUDE.md). No call made through this file carries a
 * `stripeAccount`.
 */
type Admin = SupabaseClient<Database>

/**
 * Stripe for Coach Pro, or why not. The ONE place a Coach Pro route gets a
 * client, so the test-mode guard (lib/coach-pro-rules.ts: isTestKey) cannot
 * be walked around: with a live key this answers "not on sale" and no
 * client exists to call with.
 */
export function coachProStripe(): { stripe: Stripe; error?: undefined } | { stripe?: undefined; error: string } {
  const key = process.env.STRIPE_SECRET_KEY
  if (!isTestKey(key)) return { error: NOT_ON_SALE }
  return {
    stripe: new Stripe(key, { apiVersion: '2026-08-26.dahlia', typescript: true, appInfo: { name: 'Squadroom Coach Pro' } }),
  }
}

/** The price, from the setting. Never from a request, never from a component. */
export async function coachProPrice(admin: Admin): Promise<CoachProPrice | null> {
  const { data } = await admin.from('platform_settings').select('key, value').like('key', 'coach_pro_%')
  return priceFromSettings(data)
}

/** Can Coach Pro be bought on this deployment: a price is set and the key is a test key. */
export async function coachProAvailable(admin: Admin): Promise<boolean> {
  return isTestKey(process.env.STRIPE_SECRET_KEY) && (await coachProPrice(admin)) !== null
}

/**
 * Read a subscription back from Stripe and record what it is now. Used by
 * the confirm route, the cancel route and the webhook alike, so there is one
 * way a team's Coach Pro changes after money: Stripe's own answer.
 */
export async function syncSubscription(stripe: Stripe, admin: Admin, subscriptionId: string, sessionId?: string | null): Promise<{ action: string; teamId: string | null }> {
  const sub = await stripe.subscriptions.retrieve(subscriptionId)
  const rec = subscriptionRecord(sub as unknown as SubscriptionLike)
  if (!rec) return { action: 'ignored', teamId: null }
  const { data, error } = await admin.rpc('coach_pro_record', {
    p_team: rec.team_id,
    p_status: rec.status,
    p_profile: rec.profile_id as string,
    p_customer: rec.customer as string,
    p_subscription: rec.subscription,
    p_session: (sessionId ?? null) as string,
    p_period_end: rec.period_end as string,
    p_cancel_at_period_end: rec.cancel_at_period_end,
    p_price_cents: rec.price_cents ?? undefined,
    p_currency: rec.currency ?? undefined,
    p_interval: rec.interval ?? undefined,
  })
  if (error) throw new Error(error.message)
  return { action: String(data), teamId: rec.team_id }
}
