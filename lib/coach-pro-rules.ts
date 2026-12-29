/**
 * Coach Pro's rules, as plain functions (Joey, 20 Dec 2026; 0450).
 *
 * No imports, on purpose: the suite loads this file directly
 * (scripts/test-hiro-00-coach-pro.mjs) and proves each rule with made-up
 * Stripe objects — no key, no call, no money.
 *
 * Coach Pro is bought by a club or a coach from Squadroom, on Squadroom's
 * OWN Stripe account. Nothing here knows a club's connected account, a
 * payment request or a family, and nothing here may learn of them: an extra
 * is never a line on a club's invoice to a family (CLAUDE.md, Pricing).
 */

/** What every Coach Pro route says while it cannot be bought here. */
export const NOT_ON_SALE = 'Coach Pro is not on sale yet.'

/**
 * THE TEST-MODE GUARD (Joey: "be sure this isn't using real money and is in
 * test mode or sandbox"). Coach Pro talks to Stripe only with a TEST secret
 * key. A live key, a restricted key, no key: refused, before any call.
 * Going live is a decision and a change to this line, not a setting.
 */
export function isTestKey(key: string | null | undefined): key is string {
  return typeof key === 'string' && key.startsWith('sk_test_') && key.length > 'sk_test_'.length
}

/** The key, or an error that says Coach Pro is not on sale. Never returns a live key. */
export function assertTestKey(key: string | null | undefined): string {
  if (!isTestKey(key)) throw new Error(NOT_ON_SALE)
  return key
}

export type CoachProPrice = { cents: number; currency: string; interval: 'month' | 'year'; placeholder: boolean }

/** The price from platform_settings' rows; null when it has not been set (then nothing is sold). */
export function priceFromSettings(rows: { key: string; value: unknown }[] | null | undefined): CoachProPrice | null {
  const get = (k: string) => rows?.find((r) => r.key === k)?.value
  const cents = get('coach_pro_price_cents')
  if (typeof cents !== 'number' || !Number.isInteger(cents) || cents < 100) return null
  const interval = get('coach_pro_interval') === 'year' ? 'year' : 'month'
  const currency = typeof get('coach_pro_currency') === 'string' ? (get('coach_pro_currency') as string) : 'aud'
  return { cents, currency, interval, placeholder: get('coach_pro_price_placeholder') === true }
}

/** "$10 per team per month". Whole dollars lose their cents. */
export function priceLabel(price: Pick<CoachProPrice, 'cents' | 'interval'>): string {
  const dollars = price.cents % 100 === 0 ? String(price.cents / 100) : (price.cents / 100).toFixed(2)
  return `$${dollars} per team per ${price.interval}`
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * What is sent to Stripe Checkout for one team. A subscription, one team,
 * the price from the setting (never from a request), cards only, and the
 * three ids the confirm route and the webhook find the team by. The caller
 * passes this to `checkout.sessions.create` with NO second argument: no
 * `stripeAccount`, so the session is on Squadroom's own account.
 */
export function checkoutParams(a: {
  price: CoachProPrice; teamId: string; teamName: string; academyId: string; profileId: string
  site: string; customer?: string | null; email?: string | null
}) {
  const metadata = { kind: 'coach_pro', academy_id: a.academyId, team_id: a.teamId, profile_id: a.profileId }
  return {
    mode: 'subscription' as const,
    payment_method_types: ['card' as const],
    line_items: [{
      quantity: 1,
      price_data: {
        currency: a.price.currency,
        unit_amount: a.price.cents,
        recurring: { interval: a.price.interval },
        product_data: { name: `Coach Pro: ${a.teamName}`, description: 'Squadroom Coach Pro for one team.' },
      },
    }],
    ...(a.customer ? { customer: a.customer } : a.email ? { customer_email: a.email } : {}),
    client_reference_id: a.teamId,
    metadata,
    subscription_data: { metadata },
    success_url: `${a.site}/more/coach-pro?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${a.site}/more/coach-pro?cancelled=1`,
  }
}

type Meta = Record<string, string> | null | undefined
type IdOrObject = string | { id?: string } | null | undefined
const idOf = (v: IdOrObject): string | null => (typeof v === 'string' ? v : v && typeof v.id === 'string' ? v.id : null)

export type SessionLike = {
  id?: string; mode?: string | null; status?: string | null; payment_status?: string | null; livemode?: boolean
  metadata?: Meta; subscription?: IdOrObject
}

/**
 * The subscription a finished Coach Pro checkout made, or null. Finished and
 * PAID: a session completing is not a payment (payment_status is), and a
 * live-mode session is never ours while the guard stands.
 */
export function paidSessionSubscription(session: SessionLike | null | undefined): string | null {
  if (!session || session.livemode === true) return null
  if (session.mode !== 'subscription' || session.metadata?.kind !== 'coach_pro') return null
  if (session.status !== 'complete') return null
  if (session.payment_status !== 'paid' && session.payment_status !== 'no_payment_required') return null
  return idOf(session.subscription)
}

export type SubscriptionLike = {
  id: string; status: string; livemode?: boolean
  cancel_at_period_end?: boolean | null; cancel_at?: number | null
  current_period_end?: number | null
  customer?: IdOrObject; metadata?: Meta
  items?: { data?: { current_period_end?: number | null; price?: { unit_amount?: number | null; currency?: string | null; recurring?: { interval?: string | null } | null } | null }[] } | null
}

export type CoachProRecord = {
  team_id: string; academy_id: string | null; profile_id: string | null
  status: 'active' | 'past_due' | 'cancelled'
  subscription: string; customer: string | null
  period_end: string | null; cancel_at_period_end: boolean
  price_cents: number | null; currency: string | null; interval: string | null
}

/**
 * A Stripe subscription as the row we keep (coach_pro_record's arguments),
 * or null when it is not a Coach Pro subscription, is live-mode, or has not
 * been paid for the first time yet (`incomplete`: nothing to switch on).
 */
export function subscriptionRecord(sub: SubscriptionLike | null | undefined): CoachProRecord | null {
  if (!sub || sub.livemode === true) return null
  const m = sub.metadata ?? {}
  if (m.kind !== 'coach_pro' || !UUID.test(m.team_id ?? '')) return null
  const status =
    sub.status === 'active' || sub.status === 'trialing' ? 'active'
    : sub.status === 'past_due' || sub.status === 'unpaid' || sub.status === 'paused' ? 'past_due'
    : sub.status === 'canceled' || sub.status === 'incomplete_expired' ? 'cancelled'
    : null
  if (!status) return null
  const item = sub.items?.data?.[0]
  // The period end moved from the subscription to its items in Stripe's 2025 API versions; read either.
  const end = item?.current_period_end ?? sub.current_period_end ?? null
  return {
    team_id: m.team_id,
    academy_id: UUID.test(m.academy_id ?? '') ? m.academy_id : null,
    profile_id: UUID.test(m.profile_id ?? '') ? m.profile_id : null,
    status,
    subscription: sub.id,
    customer: idOf(sub.customer),
    period_end: typeof end === 'number' ? new Date(end * 1000).toISOString() : null,
    cancel_at_period_end: status === 'active' && (sub.cancel_at_period_end === true || typeof sub.cancel_at === 'number'),
    price_cents: item?.price?.unit_amount ?? null,
    currency: item?.price?.currency ?? null,
    interval: item?.price?.recurring?.interval ?? null,
  }
}

export type EventLike = { type: string; livemode?: boolean; data: { object: Record<string, unknown> } }

/**
 * Which subscription a webhook event is about, or null for anything Coach
 * Pro ignores. The handler then reads that subscription back from Stripe
 * and records what it IS, so events arriving out of order cannot walk a
 * team backwards.
 */
export function eventSubscriptionId(event: EventLike | null | undefined): string | null {
  if (!event || event.livemode === true) return null
  const o = event.data?.object ?? {}
  switch (event.type) {
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      return (o.metadata as Meta)?.kind === 'coach_pro' && typeof o.id === 'string' ? o.id : null
    case 'checkout.session.completed':
      return o.mode === 'subscription' && (o.metadata as Meta)?.kind === 'coach_pro' ? idOf(o.subscription as IdOrObject) : null
    case 'invoice.payment_failed':
    case 'invoice.paid': {
      const parent = o.parent as { subscription_details?: { subscription?: IdOrObject } } | null | undefined
      return idOf(o.subscription as IdOrObject) ?? idOf(parent?.subscription_details?.subscription)
    }
    default:
      return null
  }
}

// ------------------------------------------------ a failed card (0521, 0608)

/** Joey, 30 Dec 2026: a failed card keeps Coach Pro for seven days, then it stops. The database's copy is app_private.coach_pro_grace(). */
export const GRACE_DAYS = 7

/**
 * The one plain line the people who manage a team's Coach Pro read while
 * its card has failed: that it failed, and the day Coach Pro stops. The
 * dates are the database's (coach_pro_state: failed_at, stops_at), printed
 * in the club's timezone by the caller's `day`.
 */
export function failedCardLine(a: { teamName: string; stopsAt: string | null; now?: number }, day: (iso: string) => string): string {
  if (!a.stopsAt) return `${a.teamName}: the card failed.`
  const over = new Date(a.stopsAt).getTime() <= (a.now ?? Date.now())
  return over
    ? `${a.teamName}: the card failed and Coach Pro stopped on ${day(a.stopsAt)}.`
    : `${a.teamName}: the card failed. Coach Pro stops on ${day(a.stopsAt)} unless it is paid.`
}

/**
 * A Checkout session that only collects a new card for a team's Coach Pro
 * subscription (no charge is made by the session; the confirm route makes
 * the card the subscription's and tries the unpaid invoice on it). Cards
 * only, on Squadroom's own account, like the subscription itself.
 */
export function cardUpdateParams(a: { teamId: string; academyId: string; profileId: string; customer: string; site: string }) {
  const metadata = { kind: 'coach_pro', purpose: 'card', academy_id: a.academyId, team_id: a.teamId, profile_id: a.profileId }
  return {
    mode: 'setup' as const,
    payment_method_types: ['card' as const],
    customer: a.customer,
    client_reference_id: a.teamId,
    metadata,
    setup_intent_data: { metadata },
    success_url: `${a.site}/more/coach-pro?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${a.site}/more/coach-pro?cancelled=1`,
  }
}

/** The setup intent a finished "update card" session made, and the team it is for; null for anything else. */
export function finishedCardSession(session: (SessionLike & { setup_intent?: IdOrObject }) | null | undefined): { teamId: string; setupIntent: string } | null {
  if (!session || session.livemode === true) return null
  if (session.mode !== 'setup' || session.metadata?.kind !== 'coach_pro' || session.metadata.purpose !== 'card') return null
  if (session.status !== 'complete') return null
  const teamId = session.metadata.team_id ?? ''
  const si = idOf(session.setup_intent)
  return UUID.test(teamId) && si ? { teamId, setupIntent: si } : null
}
