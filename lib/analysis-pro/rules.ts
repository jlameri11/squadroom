/**
 * Analysis Pro's rules, as plain functions (Joey, 20 Dec 2026 and the master
 * brief of 22 Dec, AGENT 3 b; 0523).
 *
 * No imports, on purpose: the suites load this file directly and prove each
 * rule with made-up Stripe, Apple and Google objects — no key, no call, no
 * money, no network.
 *
 * Analysis Pro for one child is the only thing a parent can buy from
 * Squadroom. It is bought on Squadroom's own account (Stripe on the web,
 * Apple's and Google's shops in the apps), is never a line on a club's
 * invoice, and unlocks nothing that was free before.
 */

export const ANALYSIS_PRO_NOT_ON_SALE = 'Analysis Pro is not on sale yet.'

export type Plan = 'month' | 'season'
export type ChildKind = 'player' | 'own'
export type Source = 'stripe' | 'apple' | 'google' | 'comp'
export type Status = 'active' | 'past_due' | 'cancelled' | 'expired'

/** Apple Root CA - G3, the certificate every App Store signature chains to (DER, base64). Public; from apple.com/certificateauthority. */
export const APPLE_ROOT_CA_G3_DER_B64 = 'MIICQzCCAcmgAwIBAgIILcX8iNLFS5UwCgYIKoZIzj0EAwMwZzEbMBkGA1UEAwwSQXBwbGUgUm9vdCBDQSAtIEczMSYwJAYDVQQLDB1BcHBsZSBDZXJ0aWZpY2F0aW9uIEF1dGhvcml0eTETMBEGA1UECgwKQXBwbGUgSW5jLjELMAkGA1UEBhMCVVMwHhcNMTQwNDMwMTgxOTA2WhcNMzkwNDMwMTgxOTA2WjBnMRswGQYDVQQDDBJBcHBsZSBSb290IENBIC0gRzMxJjAkBgNVBAsMHUFwcGxlIENlcnRpZmljYXRpb24gQXV0aG9yaXR5MRMwEQYDVQQKDApBcHBsZSBJbmMuMQswCQYDVQQGEwJVUzB2MBAGByqGSM49AgEGBSuBBAAiA2IABJjpLz1AcqTtkyJygRMc3RCV8cWjTnHcFBbZDuWmBSp3ZHtfTjjTuxxEtX/1H7YyYl3J6YRbTzBPEVoA/VhYDKX1DyxNB0cTddqXl5dvMVztK517IDvYuVTZXpmkOlEKMaNCMEAwHQYDVR0OBBYEFLuw3qFYM4iapIqZ3r6966/ayySrMA8GA1UdEwEB/wQFMAMBAf8wDgYDVR0PAQH/BAQDAgEGMAoGCCqGSM49BAMDA2gAMGUCMQCD6cHEFl4aXTQY2e3v9GwOAEZLuN+yRhHFD/3meoyhpmvOwgPUnPWTxnS4at+qIxUCMG1mihDK1A3UT82NQz60imOlM27jbdoXt2QfyFMm+YhidDkLF1vLUagM6BgD56KyKA=='
/** Its SHA-256 fingerprint, as Apple publishes it. The suite checks the bytes above against this. */
export const APPLE_ROOT_CA_G3_SHA256 = '63343ABFB89A6A03EBB57E9B3F5FA7BE7C4F5C756F3017B3A8C488C3653E9179'

export type AnalysisProPrice = { monthCents: number | null; seasonCents: number | null; placeholder: boolean }

export function priceFrom(p: { month_cents?: number | null; season_cents?: number | null; placeholder?: boolean } | null | undefined): AnalysisProPrice {
  const ok = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 100 ? v : null)
  return { monthCents: ok(p?.month_cents), seasonCents: ok(p?.season_cents), placeholder: p?.placeholder !== false }
}

export function dollars(cents: number): string {
  const d = Math.floor(Math.abs(cents) / 100).toLocaleString('en-AU')
  const c = Math.abs(cents) % 100
  return `${cents < 0 ? '-' : ''}$${d}${c ? `.${String(c).padStart(2, '0')}` : ''}`
}

/** " a month" / " a season". A season is twelve months from the day it is bought. */
export function planLabel(plan: Plan, cents: number): string {
  return `${dollars(cents)} a ${plan === 'month' ? 'month' : 'season'}`
}

/** THE PAYWALL'S WORDS: one calm line. Never a pop-up, never a wall, nothing core behind it. */
export function paywallLine(name: string | null | undefined, what = 'Minutes, goals, the match timeline and your own game log'): string {
  return `${what} are part of Analysis Pro${name ? ` for ${name}` : ''}.`
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)

// ------------------------------------------------------------------ Stripe

/**
 * What is sent to Stripe Checkout for one child. A subscription, one child,
 * the price from the settings (never from a request), CARDS ONLY (a parent's
 * purchase: no bank debit, no Klarna, Zip or Link), and the intent the
 * confirm route and the webhook find the child by. A season is a yearly
 * subscription. No `stripeAccount`: the session is on Squadroom's own
 * account, and nothing in it names a club or a club's fee.
 */
export function analysisCheckoutParams(a: {
  intent: string; plan: Plan; cents: number; profileId: string; site: string; customer?: string | null; email?: string | null
}) {
  const metadata = { kind: 'analysis_pro', intent: a.intent, profile_id: a.profileId, plan: a.plan }
  return {
    mode: 'subscription' as const,
    payment_method_types: ['card' as const],
    line_items: [{
      quantity: 1,
      price_data: {
        currency: 'aud',
        unit_amount: a.cents,
        recurring: { interval: a.plan === 'month' ? ('month' as const) : ('year' as const) },
        // The child is not named to Stripe: a product description is printed on receipts.
        product_data: { name: 'Squadroom Analysis Pro', description: `For one child, per ${a.plan === 'month' ? 'month' : 'season (12 months)'}. GST included.` },
      },
    }],
    ...(a.customer ? { customer: a.customer } : a.email ? { customer_email: a.email } : {}),
    client_reference_id: a.intent,
    metadata,
    subscription_data: { metadata },
    success_url: `${a.site}/analysis?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${a.site}/analysis?cancelled=1`,
  }
}

type Meta = Record<string, string> | null | undefined
type IdOrObject = string | { id?: string } | null | undefined
const idOf = (v: IdOrObject): string | null => (typeof v === 'string' ? v : v && typeof v.id === 'string' ? v.id : null)
const iso = (seconds: number | null | undefined): string | null => (typeof seconds === 'number' ? new Date(seconds * 1000).toISOString() : null)

export type EntitlementRecord = {
  intent: string | null; source: Exclude<Source, 'comp'>; status: Status; plan: Plan | null
  period_start: string | null; period_end: string | null; cancel_at_period_end: boolean
  price_cents: number | null; currency: string | null
  customer: string | null; subscription: string | null; product_id: string | null; original_id: string | null
  ended_reason?: string | null
}

export type SubscriptionLike = {
  id: string; status: string; livemode?: boolean; cancel_at_period_end?: boolean | null; cancel_at?: number | null
  current_period_start?: number | null; current_period_end?: number | null; customer?: IdOrObject; metadata?: Meta
  items?: { data?: { current_period_start?: number | null; current_period_end?: number | null; price?: { unit_amount?: number | null; currency?: string | null; recurring?: { interval?: string | null } | null } | null }[] } | null
}

/** A Stripe subscription as analysis_pro_record's argument, or null when it is not a child's Analysis Pro, is live-mode, or was never paid. */
export function stripeEntitlement(sub: SubscriptionLike | null | undefined): EntitlementRecord | null {
  if (!sub || sub.livemode === true) return null
  const m = sub.metadata ?? {}
  if (m.kind !== 'analysis_pro' || !isUuid(m.intent)) return null
  const status: Status | null =
    sub.status === 'active' || sub.status === 'trialing' ? 'active'
    : sub.status === 'past_due' || sub.status === 'unpaid' || sub.status === 'paused' ? 'past_due'
    : sub.status === 'canceled' || sub.status === 'incomplete_expired' ? 'cancelled'
    : null
  if (!status) return null
  const item = sub.items?.data?.[0]
  const interval = item?.price?.recurring?.interval
  return {
    intent: m.intent, source: 'stripe', status,
    plan: interval === 'year' ? 'season' : interval === 'month' ? 'month' : null,
    period_start: iso(item?.current_period_start ?? sub.current_period_start),
    period_end: iso(item?.current_period_end ?? sub.current_period_end),
    cancel_at_period_end: status === 'active' && (sub.cancel_at_period_end === true || typeof sub.cancel_at === 'number'),
    price_cents: item?.price?.unit_amount ?? null, currency: item?.price?.currency ?? null,
    customer: idOf(sub.customer), subscription: sub.id, product_id: null, original_id: null,
  }
}

export type SessionLike = { id?: string; mode?: string | null; status?: string | null; payment_status?: string | null; livemode?: boolean; metadata?: Meta; subscription?: IdOrObject }

/** The subscription a finished, PAID Analysis Pro checkout made, or null. */
export function paidAnalysisSession(session: SessionLike | null | undefined): string | null {
  if (!session || session.livemode === true) return null
  if (session.mode !== 'subscription' || session.metadata?.kind !== 'analysis_pro' || session.status !== 'complete') return null
  if (session.payment_status !== 'paid' && session.payment_status !== 'no_payment_required') return null
  return idOf(session.subscription)
}

/**
 * NO DOUBLE PAYING, the sum. A team got Coach Pro part-way through a period
 * a parent has paid for: what is refunded is the share of that payment for
 * the time NOT used, from this moment to the period's end — to the cent,
 * rounded down (never a cent more than was paid for unused time), nothing
 * once the period is over, and never more than was paid less anything
 * already refunded.
 */
export function proRataRefund(a: { paidCents: number; periodStart: number; periodEnd: number; at: number; alreadyRefundedCents?: number }): number {
  const length = a.periodEnd - a.periodStart
  if (!(a.paidCents > 0) || !(length > 0)) return 0
  const left = Math.min(Math.max(a.periodEnd - a.at, 0), length)
  const refund = Math.floor((a.paidCents * left) / length)
  return Math.max(0, Math.min(refund, a.paidCents - (a.alreadyRefundedCents ?? 0)))
}

// ------------------------------------------------------------------- Apple

/** "analysis_pro.child2.season" → { slot: 2, plan: 'season' }. The products to create are listed in docs/APP_STORE.md. */
export function appleProduct(productId: string | null | undefined): { slot: number; plan: Plan } | null {
  const m = /^analysis_pro\.child([1-4])\.(monthly|season)$/.exec(productId ?? '')
  return m ? { slot: Number(m[1]), plan: m[2] === 'monthly' ? 'month' : 'season' } : null
}
export const appleProductId = (slot: number, plan: Plan) => `analysis_pro.child${slot}.${plan === 'month' ? 'monthly' : 'season'}`

/** "analysis_pro_child2" + base plan "season" (Google: one product a slot, a base plan a period). */
export function googleProduct(productId: string | null | undefined, basePlanId: string | null | undefined): { slot: number; plan: Plan } | null {
  const m = /^analysis_pro_child([1-4])$/.exec(productId ?? '')
  if (!m || (basePlanId !== 'monthly' && basePlanId !== 'season')) return null
  return { slot: Number(m[1]), plan: basePlanId === 'monthly' ? 'month' : 'season' }
}

/** The three parts of a compact JWS, decoded but NOT verified (lib/analysis-pro/apple.ts verifies). */
export function jwsParts(jws: string): { header: Record<string, unknown>; payload: Record<string, unknown>; signingInput: string; signature: string } | null {
  const parts = typeof jws === 'string' ? jws.split('.') : []
  if (parts.length !== 3 || parts.some((p) => !/^[A-Za-z0-9_-]+$/.test(p))) return null
  try {
    const dec = (s: string) => JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/')))))
    return { header: dec(parts[0]), payload: dec(parts[1]), signingInput: `${parts[0]}.${parts[1]}`, signature: parts[2] }
  } catch {
    return null
  }
}

export type AppleTransaction = {
  bundleId?: string; environment?: string; productId?: string; type?: string
  originalTransactionId?: string; transactionId?: string; appAccountToken?: string
  purchaseDate?: number; expiresDate?: number; revocationDate?: number; revocationReason?: number
  price?: number; currency?: string; inAppOwnershipType?: string
}
export type AppleRenewal = { autoRenewStatus?: number; isInBillingRetryPeriod?: boolean; gracePeriodExpiresDate?: number; expirationIntent?: number }

/**
 * A VERIFIED App Store transaction (and its renewal info, when there is one)
 * as analysis_pro_record's argument — or why it is not one of ours. Checked
 * here: it is our app's (the bundle id), in an environment this deployment
 * accepts, an auto-renewable subscription to one of OUR products, bought by
 * the account itself (Family Sharing is off for these products: a shared
 * copy is refused — Analysis Pro is per child, not per Apple family), and
 * it carries the purchase intent that says which child it is for.
 * Apple's times are milliseconds; its price is in thousandths of a unit.
 */
export function appleEntitlement(tx: AppleTransaction | null | undefined, renewal: AppleRenewal | null | undefined,
  cfg: { bundleId: string; allowSandbox: boolean }, now = Date.now()): { record: EntitlementRecord } | { refused: string } {
  if (!tx) return { refused: 'no transaction' }
  if (tx.bundleId !== cfg.bundleId) return { refused: 'another app’s purchase' }
  if (tx.environment !== 'Production' && !(cfg.allowSandbox && (tx.environment === 'Sandbox' || tx.environment === 'Xcode'))) return { refused: 'a sandbox purchase' }
  const product = appleProduct(tx.productId)
  if (!product || tx.type !== 'Auto-Renewable Subscription') return { refused: 'not an Analysis Pro subscription' }
  if (tx.inAppOwnershipType && tx.inAppOwnershipType !== 'PURCHASED') return { refused: 'a Family Sharing copy: Analysis Pro is bought per child' }
  if (!tx.originalTransactionId) return { refused: 'no original transaction id' }
  const grace = renewal?.gracePeriodExpiresDate && renewal.gracePeriodExpiresDate > now ? renewal.gracePeriodExpiresDate : null
  const end = grace ?? tx.expiresDate ?? null
  const status: Status =
    tx.revocationDate ? 'cancelled'
    : end !== null && end > now ? 'active'
    : renewal?.isInBillingRetryPeriod ? 'past_due'
    : 'expired'
  return {
    record: {
      intent: isUuid(tx.appAccountToken) ? tx.appAccountToken : null,
      source: 'apple', status, plan: product.plan,
      period_start: tx.purchaseDate ? new Date(tx.purchaseDate).toISOString() : null,
      period_end: end ? new Date(end).toISOString() : null,
      cancel_at_period_end: status === 'active' && renewal?.autoRenewStatus === 0,
      price_cents: typeof tx.price === 'number' ? Math.round(tx.price / 10) : null,
      currency: tx.currency ? tx.currency.toLowerCase() : null,
      customer: null, subscription: null, product_id: tx.productId ?? null, original_id: tx.originalTransactionId,
      ended_reason: tx.revocationDate ? 'refunded_by_apple' : status === 'expired' ? 'expired' : null,
    },
  }
}

// ------------------------------------------------------------------ Google

export type GoogleSubscription = {
  subscriptionState?: string; startTime?: string; acknowledgementState?: string; testPurchase?: unknown
  externalAccountIdentifiers?: { obfuscatedExternalAccountId?: string } | null
  lineItems?: { productId?: string; expiryTime?: string; autoRenewingPlan?: { autoRenewEnabled?: boolean } | null; offerDetails?: { basePlanId?: string } | null }[]
  canceledStateContext?: unknown
}

/**
 * Google Play's answer about a purchase token (purchases.subscriptionsv2.get)
 * as analysis_pro_record's argument — or why it is not one of ours.
 * `tokenHash` is the SHA-256 of the purchase token: what we keep to follow
 * the subscription; the token itself is a bearer secret and is not stored.
 */
export function googleEntitlement(sub: GoogleSubscription | null | undefined, tokenHash: string,
  cfg: { allowTest: boolean }, now = Date.now()): { record: EntitlementRecord; acknowledge: boolean } | { refused: string } {
  if (!sub) return { refused: 'no purchase' }
  if (sub.testPurchase && !cfg.allowTest) return { refused: 'a test purchase' }
  const line = sub.lineItems?.[0]
  const product = googleProduct(line?.productId, line?.offerDetails?.basePlanId)
  if (!product) return { refused: 'not an Analysis Pro subscription' }
  const end = line?.expiryTime ? Date.parse(line.expiryTime) : NaN
  const state = sub.subscriptionState
  const status: Status | null =
    state === 'SUBSCRIPTION_STATE_ACTIVE' || state === 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD' ? 'active'
    : state === 'SUBSCRIPTION_STATE_CANCELED' ? (Number.isFinite(end) && end > now ? 'active' : 'expired')
    : state === 'SUBSCRIPTION_STATE_ON_HOLD' || state === 'SUBSCRIPTION_STATE_PAUSED' ? 'past_due'
    : state === 'SUBSCRIPTION_STATE_EXPIRED' ? 'expired'
    : null
  if (!status) return { refused: 'not paid for yet' }
  const intent = sub.externalAccountIdentifiers?.obfuscatedExternalAccountId
  return {
    record: {
      intent: isUuid(intent) ? intent : null, source: 'google', status, plan: product.plan,
      period_start: sub.startTime ?? null,
      period_end: Number.isFinite(end) ? new Date(end).toISOString() : null,
      cancel_at_period_end: status === 'active' && (state === 'SUBSCRIPTION_STATE_CANCELED' || line?.autoRenewingPlan?.autoRenewEnabled === false),
      price_cents: null, currency: null,
      customer: null, subscription: null, product_id: line?.productId ?? null, original_id: tokenHash,
      ended_reason: status === 'expired' ? 'expired' : null,
    },
    acknowledge: sub.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING' && status === 'active',
  }
}

/** A Real-time Developer Notification (the body Pub/Sub pushes): the purchase token it is about, or null. */
export function rtdnToken(body: unknown, packageName: string): { token: string; productId: string | null } | null {
  try {
    const data = (body as { message?: { data?: string } })?.message?.data
    if (typeof data !== 'string') return null
    const j = JSON.parse(decodeURIComponent(escape(atob(data)))) as { packageName?: string; subscriptionNotification?: { purchaseToken?: string; subscriptionId?: string } }
    if (j.packageName !== packageName || !j.subscriptionNotification?.purchaseToken) return null
    return { token: j.subscriptionNotification.purchaseToken, productId: j.subscriptionNotification.subscriptionId ?? null }
  } catch {
    return null
  }
}

/** How a buyer cancels a subscription we cannot cancel for them. */
export function howToCancel(source: Source): string | null {
  if (source === 'apple') return 'On your iPhone open Settings, tap your name, then Subscriptions, choose Squadroom and Cancel Subscription.'
  if (source === 'google') return 'In the Google Play app tap your picture, then Payments & subscriptions, Subscriptions, choose Squadroom and Cancel subscription.'
  return null
}

// --------------------------------------------------------- the sideline log

/** The one player in a family's log. */
export const CHILD = 'child'

export type SidelineRow = {
  id: string; kind: string; at: string | number; period: number | null; minute: number | null
  mine: boolean; assist_mine: boolean; detail: Record<string, unknown> | null; undone: boolean
}
export type SidelineGame = { periods: number; period_minutes: number }

/**
 * A family's live rows as the match board's stream, so the board's own
 * derive() (lib/match-board/derive.ts) works the clock and the child's
 * minutes out — one set of rules for time on the field, whoever is logging.
 * The only player is the child.
 */
export function asBoardEvents(rows: SidelineRow[]) {
  return rows.map((r) => ({
    id: r.id, kind: r.kind, at: typeof r.at === 'number' ? r.at : Date.parse(r.at),
    period: r.period, minute: r.minute, stoppage: null,
    player: r.mine ? CHILD : null, assist: r.assist_mine ? CHILD : null, note: null,
    detail: r.detail ?? {}, undone: r.undone,
  }))
}

export function sidelineSetup(game: SidelineGame, starts: boolean) {
  return {
    format: 11, formation: 'free', periods: game.periods, period_minutes: game.period_minutes, extra_minutes: 5,
    lineup: starts ? { on: [{ p: CHILD, slot: 0 }], bench: [] as string[] } : { on: [], bench: [CHILD] },
  }
}

type Derived = {
  phase: string; clock: string; periodLabel: string; period: number; minute: number
  score: { ours: number; theirs: number }
  on: { p: string }[]; minutes: Record<string, { minutes: number; onMs: number; on: boolean } | undefined>
  cards: Record<string, { yellow: number; red: number } | undefined>
}

/**
 * What the logger shows and what is saved at full time: the clock, the
 * score, whether the child is on, and the child's minutes, goals and
 * assists. `derive` is handed in (this file imports nothing): the screen
 * passes the board's.
 */
export function sidelineSummary(derive: (setup: ReturnType<typeof sidelineSetup>, events: ReturnType<typeof asBoardEvents>, now: number) => Derived,
  game: SidelineGame, rows: SidelineRow[], now: number) {
  const standing = rows.filter((r) => !r.undone)
  const kick = standing.find((r) => r.kind === 'kick_off')
  const starts = kick ? kick.detail?.starts !== false : true
  // The kick-off row carries who starts, as the board's does.
  const events = asBoardEvents(rows).map((e) => (e.kind === 'kick_off'
    ? { ...e, detail: { ...e.detail, ...(starts ? { on: [{ p: CHILD, slot: 0 }], bench: [] } : { on: [], bench: [CHILD] }), periods: game.periods, period_minutes: game.period_minutes } }
    : e))
  const b = derive(sidelineSetup(game, starts), events, now)
  return {
    phase: b.phase, clock: b.clock, periodLabel: b.periodLabel, period: b.period, minute: b.minute,
    ours: b.score.ours, theirs: b.score.theirs,
    childOn: b.on.some((o) => o.p === CHILD),
    minutes: b.minutes[CHILD]?.minutes ?? 0,
    goals: standing.filter((r) => r.kind === 'goal_for' && r.mine).length,
    assists: standing.filter((r) => r.kind === 'goal_for' && r.assist_mine).length,
    yellow: b.cards[CHILD]?.yellow ?? 0, red: b.cards[CHILD]?.red ?? 0,
    last: standing.length ? standing[standing.length - 1] : null,
  }
}
