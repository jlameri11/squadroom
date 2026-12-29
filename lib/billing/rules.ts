/**
 * Club billing's rules, as plain functions (Joey's master brief, 22 Dec 2026,
 * AGENT 3 a; 0520–0521).
 *
 * No imports, on purpose: the suite loads this file directly
 * (scripts/test-billing-rules.mjs) and proves each rule with made-up Stripe
 * objects — no key, no call, no money.
 *
 * A club pays Squadroom on Squadroom's OWN Stripe account. Nothing here knows
 * a club's connected account, a payment request or a family, and nothing here
 * may learn of them (CLAUDE.md, Pricing): a parent never pays for anything
 * core, and a club's bill is never a line on a family's invoice.
 */

/** What every billing route says while it cannot take money here. */
export const BILLING_NOT_ON = 'Squadroom billing is not switched on yet.'

/** The same guard as Coach Pro's (lib/coach-pro-rules.ts): a TEST secret key or nothing. */
export function isTestKey(key: string | null | undefined): key is string {
  return typeof key === 'string' && key.startsWith('sk_test_') && key.length > 'sk_test_'.length
}

export type Interval = 'month' | 'year'

export type BillingSettings = {
  live: boolean
  monthCents: number | null
  yearCents: number | null
  pricePlaceholder: boolean
  trialDays: number
  gstBps: number
  legalName: string
  abn: string | null
  identityPlaceholder: boolean
  coachProCents: number | null
  coachProPlaceholder: boolean
}

type Row = { key: string; value: unknown }
const int = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null)

/** platform_settings' rows as the plan. Anything missing is "not set": nothing is sold at a missing price. */
export function billingSettings(rows: Row[] | null | undefined): BillingSettings {
  const get = (k: string) => rows?.find((r) => r.key === k)?.value
  const abn = get('billing_abn')
  return {
    live: get('billing_live') === true,
    monthCents: int(get('billing_team_price_cents')),
    yearCents: int(get('billing_team_price_year_cents')),
    pricePlaceholder: get('billing_price_placeholder') !== false,
    trialDays: int(get('billing_trial_days')) ?? 30,
    gstBps: int(get('billing_gst_bps')) ?? 1000,
    legalName: typeof get('billing_legal_name') === 'string' ? (get('billing_legal_name') as string) : 'Squadroom (legal name to come)',
    abn: typeof abn === 'string' && /^[0-9]{11}$/.test(abn) ? abn : null,
    identityPlaceholder: get('billing_identity_placeholder') !== false,
    coachProCents: int(get('coach_pro_price_cents')),
    coachProPlaceholder: get('coach_pro_price_placeholder') === true,
  }
}

/** "$5", "$12.50", "$1,250". Integer cents in, never a float out of arithmetic. */
export function money(cents: number): string {
  const neg = cents < 0
  const abs = Math.abs(Math.round(cents))
  const dollars = Math.floor(abs / 100).toLocaleString('en-AU')
  const rest = abs % 100
  return `${neg ? '-' : ''}$${dollars}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`
}

/** The GST inside a GST-inclusive amount: a tenth of the price before tax, an eleventh of the total. */
export function gstInside(totalCents: number, gstBps = 1000): number {
  return Math.round((totalCents * gstBps) / (10000 + gstBps))
}

/** What one period costs a club: teams × the price per team, plus Coach Pro per team on the bill. GST included. */
export function billTotal(a: { teams: number; unitCents: number; coachProTeams?: number; coachProCents?: number | null; interval?: Interval }): number {
  const months = a.interval === 'year' ? 12 : 1
  return Math.max(1, a.teams) * a.unitCents + (a.coachProTeams ?? 0) * (a.coachProCents ?? 0) * months
}

/** A deal's yearly price keeps the plan's year-to-month ratio (the same sum as app_private.billing_team_price). */
export function yearlyFor(customMonthCents: number | null, monthCents: number | null, yearCents: number | null): number | null {
  if (customMonthCents === null) return yearCents
  if (monthCents && yearCents !== null) return Math.round((customMonthCents * yearCents) / monthCents)
  return customMonthCents * 12
}

/** ABN as it is printed: 12 345 678 901. */
export function abnLabel(abn: string | null | undefined): string | null {
  if (!abn || !/^[0-9]{11}$/.test(abn)) return null
  return `${abn.slice(0, 2)} ${abn.slice(2, 5)} ${abn.slice(5, 8)} ${abn.slice(8)}`
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * What is sent to Stripe Checkout for a club's subscription. A subscription,
 * one line (teams × the price per team), the price from the database (never
 * from a request), card or BECS direct debit, and the ids the confirm route
 * and the webhook find the club by. `trialEnd` (a Unix time at least two
 * days out) carries what is left of the free start. The caller passes this to
 * `checkout.sessions.create` with NO second argument: no `stripeAccount`, so
 * the session is on Squadroom's own account.
 */
export function clubCheckoutParams(a: {
  academyId: string; clubName: string; profileId: string; teams: number; unitCents: number; interval: Interval
  site: string; customer?: string | null; email?: string | null; trialEnd?: number | null; now?: number
}) {
  const metadata = { kind: 'club_billing', academy_id: a.academyId, profile_id: a.profileId }
  const now = a.now ?? Math.floor(Date.now() / 1000)
  // Stripe wants a trial's end at least 48 hours away; a free start with less left than that simply starts.
  const trial = a.trialEnd && a.trialEnd > now + 49 * 3600 ? a.trialEnd : null
  return {
    mode: 'subscription' as const,
    payment_method_types: ['card' as const, 'au_becs_debit' as const],
    line_items: [{
      quantity: Math.max(1, a.teams),
      price_data: {
        currency: 'aud',
        unit_amount: a.unitCents,
        recurring: { interval: a.interval },
        product_data: { name: `Squadroom for ${a.clubName}`, description: `Per team, per ${a.interval}. GST included.` },
      },
    }],
    ...(a.customer ? { customer: a.customer } : a.email ? { customer_email: a.email } : {}),
    client_reference_id: a.academyId,
    metadata,
    subscription_data: { metadata, ...(trial ? { trial_end: trial } : {}) },
    success_url: `${a.site}/more/billing?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${a.site}/more/billing?cancelled=1`,
  }
}

/** A Checkout session that only collects a new way to pay (a card or a bank account) for a club already subscribed. */
export function paymentMethodParams(a: { academyId: string; profileId: string; customer: string; site: string }) {
  const metadata = { kind: 'club_billing', academy_id: a.academyId, profile_id: a.profileId, purpose: 'payment_method' }
  return {
    mode: 'setup' as const,
    payment_method_types: ['card' as const, 'au_becs_debit' as const],
    customer: a.customer,
    metadata,
    setup_intent_data: { metadata },
    success_url: `${a.site}/more/billing?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${a.site}/more/billing?cancelled=1`,
  }
}

type Meta = Record<string, string> | null | undefined
type IdOrObject = string | { id?: string } | null | undefined
const idOf = (v: IdOrObject): string | null => (typeof v === 'string' ? v : v && typeof v.id === 'string' ? v.id : null)

export type PaymentMethodLike = {
  type?: string | null
  card?: { brand?: string | null; last4?: string | null } | null
  au_becs_debit?: { last4?: string | null } | null
} | string | null | undefined

/** What we keep of a way to pay: its kind, a brand and four digits. Never a number, a BSB or a name. */
export function paymentMethodSummary(pm: PaymentMethodLike): { type: string; brand: string | null; last4: string | null } | null {
  if (!pm || typeof pm === 'string') return null
  if (pm.type === 'card') return { type: 'card', brand: pm.card?.brand ?? null, last4: pm.card?.last4 ?? null }
  if (pm.type === 'au_becs_debit') return { type: 'au_becs_debit', brand: null, last4: pm.au_becs_debit?.last4 ?? null }
  return pm.type ? { type: pm.type, brand: null, last4: null } : null
}

export type SubItemLike = {
  id?: string; quantity?: number | null; current_period_end?: number | null; metadata?: Meta
  price?: { unit_amount?: number | null; currency?: string | null; recurring?: { interval?: string | null } | null } | null
}
export type SubscriptionLike = {
  id: string; status: string; livemode?: boolean
  cancel_at_period_end?: boolean | null; cancel_at?: number | null; current_period_end?: number | null
  customer?: IdOrObject; metadata?: Meta; default_payment_method?: PaymentMethodLike
  items?: { data?: SubItemLike[] } | null
}

/** Which of a subscription's lines is Coach Pro (tagged when we add it); every other line is the teams. */
export function splitItems(sub: SubscriptionLike): { teams: SubItemLike | null; coachPro: SubItemLike | null } {
  const items = sub.items?.data ?? []
  const coachPro = items.find((i) => i.metadata?.line === 'coach_pro') ?? null
  const teams = items.find((i) => i !== coachPro) ?? null
  return { teams, coachPro }
}

export type BillingRecord = {
  academy_id: string; profile_id: string | null
  status: 'active' | 'past_due' | 'cancelled'
  subscription: string; customer: string | null
  period_end: string | null; cancel_at_period_end: boolean
  interval: string | null; currency: string | null
  teams: number | null; price_cents: number | null
  coach_pro_teams: number; coach_pro_price_cents: number | null
  payment_method: { type: string; brand: string | null; last4: string | null } | null
  unpaid_since: string | null
}

/**
 * A Stripe subscription as the row we keep (billing_record's argument), or
 * null when it is not a club's bill, is live-mode, or was never paid for
 * the first time (`incomplete`: nothing to record). `trialing` — the rest of
 * a free start with a card already given — is active.
 */
export function clubSubscriptionRecord(sub: SubscriptionLike | null | undefined, unpaidSince: string | null = null): BillingRecord | null {
  if (!sub || sub.livemode === true) return null
  const m = sub.metadata ?? {}
  if (m.kind !== 'club_billing' || !UUID.test(m.academy_id ?? '')) return null
  const status =
    sub.status === 'active' || sub.status === 'trialing' ? 'active'
    : sub.status === 'past_due' || sub.status === 'unpaid' || sub.status === 'paused' ? 'past_due'
    : sub.status === 'canceled' || sub.status === 'incomplete_expired' ? 'cancelled'
    : null
  if (!status) return null
  const { teams, coachPro } = splitItems(sub)
  const end = teams?.current_period_end ?? sub.current_period_end ?? null
  return {
    academy_id: m.academy_id,
    profile_id: UUID.test(m.profile_id ?? '') ? m.profile_id : null,
    status,
    subscription: sub.id,
    customer: idOf(sub.customer),
    period_end: typeof end === 'number' ? new Date(end * 1000).toISOString() : null,
    cancel_at_period_end: status === 'active' && (sub.cancel_at_period_end === true || typeof sub.cancel_at === 'number'),
    interval: teams?.price?.recurring?.interval ?? null,
    currency: teams?.price?.currency ?? null,
    teams: teams?.quantity ?? null,
    price_cents: teams?.price?.unit_amount ?? null,
    coach_pro_teams: coachPro?.quantity ?? 0,
    coach_pro_price_cents: coachPro?.price?.unit_amount ?? null,
    payment_method: paymentMethodSummary(sub.default_payment_method),
    // Paid up means nothing is owed, whatever an old invoice says.
    unpaid_since: status === 'active' ? null : unpaidSince,
  }
}

export type InvoiceLike = {
  id: string; number?: string | null; status?: string | null; currency?: string | null; livemode?: boolean
  total?: number | null; amount_paid?: number | null; created?: number | null; due_date?: number | null; attempted?: boolean | null
  status_transitions?: { finalized_at?: number | null; paid_at?: number | null } | null
  lines?: { data?: { description?: string | null; quantity?: number | null; amount?: number | null; period?: { start?: number | null; end?: number | null } | null }[] } | null
  subscription?: IdOrObject
  parent?: { subscription_details?: { subscription?: IdOrObject } | null } | null
}

export type InvoiceRecord = {
  stripe_invoice_id: string; number: string | null; status: 'draft' | 'open' | 'paid' | 'void' | 'uncollectible'
  currency: string; total_cents: number; gst_cents: number; amount_paid_cents: number
  lines: { description: string; quantity: number | null; unit_cents: number | null; amount_cents: number; period_start: string | null; period_end: string | null }[]
  issued_at: string | null; due_at: string | null; paid_at: string | null; attempted: boolean
}

const iso = (t: number | null | undefined): string | null => (typeof t === 'number' ? new Date(t * 1000).toISOString() : null)

/** The subscription an invoice belongs to (the field moved under `parent` in Stripe's 2025 API versions; read either). */
export function invoiceSubscription(inv: InvoiceLike | null | undefined): string | null {
  if (!inv) return null
  return idOf(inv.subscription) ?? idOf(inv.parent?.subscription_details?.subscription)
}

/**
 * A Stripe invoice as the row we keep and print. Prices include GST, so the
 * GST shown is the part of the total that is tax (an eleventh at 10%).
 * An invoice with no automatic due date falls due the day it was issued.
 */
export function invoiceRecord(inv: InvoiceLike | null | undefined, gstBps = 1000): InvoiceRecord | null {
  if (!inv || inv.livemode === true || !inv.id) return null
  const status = inv.status
  if (status !== 'draft' && status !== 'open' && status !== 'paid' && status !== 'void' && status !== 'uncollectible') return null
  const total = Math.max(0, inv.total ?? 0)
  const issued = inv.status_transitions?.finalized_at ?? inv.created ?? null
  return {
    stripe_invoice_id: inv.id,
    number: inv.number ?? null,
    status,
    currency: inv.currency ?? 'aud',
    total_cents: total,
    gst_cents: gstInside(total, gstBps),
    amount_paid_cents: Math.max(0, inv.amount_paid ?? 0),
    lines: (inv.lines?.data ?? []).map((l) => {
      const amount = l.amount ?? 0
      const qty = l.quantity ?? null
      return {
        description: l.description ?? 'Squadroom',
        quantity: qty,
        unit_cents: qty && qty > 0 && amount % qty === 0 ? amount / qty : null,
        amount_cents: amount,
        period_start: iso(l.period?.start),
        period_end: iso(l.period?.end),
      }
    }),
    issued_at: iso(issued),
    due_at: iso(inv.due_date ?? issued),
    paid_at: iso(inv.status_transitions?.paid_at),
    attempted: inv.attempted === true,
  }
}

/**
 * Since when a club has owed Squadroom, from its invoices: the day the
 * OLDEST invoice still open fell due, once a payment has been tried and
 * failed or its day has passed. null: nothing is owed. A bank debit still
 * clearing has been attempted but its invoice is not yet due to be chased —
 * Stripe keeps the subscription active meanwhile, and an active
 * subscription is never unpaid (clubSubscriptionRecord).
 */
export function unpaidSince(invoices: Pick<InvoiceRecord, 'status' | 'due_at' | 'issued_at' | 'attempted' | 'total_cents'>[], now = Date.now()): string | null {
  let oldest: number | null = null
  for (const i of invoices) {
    if (i.status !== 'open' || i.total_cents <= 0) continue
    const due = Date.parse(i.due_at ?? i.issued_at ?? '')
    if (!Number.isFinite(due)) continue
    if (!i.attempted && due > now) continue
    if (oldest === null || due < oldest) oldest = due
  }
  return oldest === null ? null : new Date(oldest).toISOString()
}

/**
 * The overdue ladder, the same as queue_billing_reminders (0520): a reminder
 * on day 1, 7 and 14, the seven days' notice from day 23, and read-only from
 * day 30 once that notice is seven days old. null: nothing to send yet.
 */
export function reminderStep(daysUnpaid: number, noticeAgeDays: number | null): 'd1' | 'd7' | 'd14' | 'notice' | 'read_only' | null {
  if (daysUnpaid >= 30 && noticeAgeDays !== null && noticeAgeDays >= 7) return 'read_only'
  if (daysUnpaid >= 23) return 'notice'
  if (daysUnpaid >= 14) return 'd14'
  if (daysUnpaid >= 7) return 'd7'
  if (daysUnpaid >= 1) return 'd1'
  return null
}

/** Read-only needs BOTH: thirty days unpaid and a notice given at least seven days ago. */
export function isReadOnly(daysUnpaid: number, noticeAgeDays: number | null): boolean {
  return reminderStep(daysUnpaid, noticeAgeDays) === 'read_only'
}

export type EventLike = { type: string; livemode?: boolean; data: { object: Record<string, unknown> } }

/**
 * What a webhook event on Squadroom's own account is about, for the billing
 * endpoint: a subscription (by id; its kind is in its metadata when the
 * event carries the subscription itself), or an invoice whose subscription
 * the handler then reads. null for everything billing ignores. The handler
 * reads the thing back from Stripe and records what it IS, so events
 * arriving out of order cannot walk a club backwards.
 */
export function billingEventTarget(event: EventLike | null | undefined): { subscription: string; kind: string | null; invoice: string | null } | null {
  if (!event || event.livemode === true) return null
  const o = event.data?.object ?? {}
  switch (event.type) {
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const kind = (o.metadata as Meta)?.kind ?? null
      return typeof o.id === 'string' && (kind === 'club_billing' || kind === 'analysis_pro') ? { subscription: o.id, kind, invoice: null } : null
    }
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
    case 'checkout.session.async_payment_failed': {
      const kind = (o.metadata as Meta)?.kind ?? null
      const sub = idOf(o.subscription as IdOrObject)
      return o.mode === 'subscription' && sub && (kind === 'club_billing' || kind === 'analysis_pro') ? { subscription: sub, kind, invoice: null } : null
    }
    case 'invoice.finalized':
    case 'invoice.paid':
    case 'invoice.payment_failed':
    case 'invoice.payment_action_required':
    case 'invoice.marked_uncollectible':
    case 'invoice.voided':
    case 'invoice.overdue': {
      const sub = invoiceSubscription(o as unknown as InvoiceLike)
      return sub && typeof o.id === 'string' ? { subscription: sub, kind: null, invoice: o.id } : null
    }
    default:
      return null
  }
}

export type SessionLike = {
  id?: string; mode?: string | null; status?: string | null; payment_status?: string | null; livemode?: boolean
  metadata?: Meta; subscription?: IdOrObject; setup_intent?: IdOrObject; customer?: IdOrObject
}

/**
 * What a finished club-billing Checkout made: a subscription to record, or a
 * new way to pay to attach. A session that completed is enough here — a bank
 * debit completes days before it clears, and what the subscription IS is
 * read back from Stripe, never assumed paid. A live-mode session is never
 * ours while the guard stands.
 */
export function finishedClubSession(session: SessionLike | null | undefined):
  { academyId: string; subscription: string; setupIntent?: undefined } | { academyId: string; setupIntent: string; subscription?: undefined } | null {
  if (!session || session.livemode === true || session.metadata?.kind !== 'club_billing' || session.status !== 'complete') return null
  const academyId = session.metadata.academy_id
  if (!UUID.test(academyId ?? '')) return null
  if (session.mode === 'subscription') {
    const sub = idOf(session.subscription)
    return sub ? { academyId, subscription: sub } : null
  }
  if (session.mode === 'setup') {
    const si = idOf(session.setup_intent)
    return si ? { academyId, setupIntent: si } : null
  }
  return null
}

// ---------------------------------------------------------------- the page

export type Standing = {
  applies?: boolean; phase?: string; why?: string; days?: number
  trial_ends_at?: string | null; unpaid_since?: string | null; notice_at?: string | null
  read_only?: boolean; read_only_from?: string | null
}

const day = (isoDate: string | null | undefined) =>
  isoDate ? new Date(isoDate).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Australia/Sydney' }) : ''

/** Where a club stands, in one plain sentence for the top of its billing page. */
export function standingLine(s: Standing | null | undefined): string {
  if (!s || !s.applies) return s?.phase === 'free' ? 'Squadroom is free for this organisation.' : 'There is nothing to pay.'
  const days = s.days ?? 0
  const owing = s.why === 'free_start_ended' ? `Your free start ended ${days} ${days === 1 ? 'day' : 'days'} ago.`
    : s.why === 'ended' ? `Your subscription ended ${days} ${days === 1 ? 'day' : 'days'} ago.`
    : `Your last payment did not go through. It is ${days} ${days === 1 ? 'day' : 'days'} overdue.`
  switch (s.phase) {
    case 'trial': return `Free until ${day(s.trial_ends_at)}. No card needed until then.`
    case 'active': return 'Paid up. Thank you.'
    case 'ending': return 'Cancelled. Nothing more will be charged.'
    case 'unpaid': return owing
    case 'notice': return `${owing} Club set-up becomes read-only on ${day(s.read_only_from)} unless it is paid.`
    case 'read_only': return `${owing} Club set-up is read-only until it is paid.`
    default: return 'There is nothing to pay.'
  }
}

/** The promise printed wherever billing speaks of being overdue. */
export const FAMILIES_LINE = 'Families are never affected: chat, fixtures, availability, safeguarding reports and payments to your club keep working.'

export type TaxInvoice = {
  heading: 'Tax invoice'
  number: string
  issued: string; due: string; paid: string | null
  seller: { name: string; abn: string | null; placeholder: boolean }
  buyer: { name: string; abn: string | null; email: string | null }
  lines: { description: string; quantity: string; unit: string; amount: string; period: string }[]
  subtotalExGst: string; gst: string; total: string; amountPaid: string; amountDue: string
  gstLine: string
  status: string
  warnings: string[]
}

/**
 * An invoice row as an Australian tax invoice: the words "Tax invoice", the
 * seller's name and ABN, the date, what was sold, and the GST in the total
 * (the ATO's list for a sale of $82.50 or more; the buyer's name or ABN is
 * shown too, which a sale of $1,000 or more needs). The seller's legal name
 * and ABN are settings; while they are placeholders the page says so and
 * the document is NOT yet a valid tax invoice.
 */
export function taxInvoice(row: {
  number: string | null; status: string; total_cents: number; gst_cents: number; amount_paid_cents: number
  issued_at: string | null; due_at: string | null; paid_at: string | null
  lines: InvoiceRecord['lines'] | null
  seller: { legal_name?: string | null; abn?: string | null; placeholder?: boolean } | null
  buyer: { name?: string | null; abn?: string | null; email?: string | null } | null
  club?: string | null
}): TaxInvoice {
  const seller = row.seller ?? {}
  const buyer = row.buyer ?? {}
  const warnings: string[] = []
  if (seller.placeholder || !seller.abn) warnings.push('PLACEHOLDER: Squadroom’s legal name and ABN have not been set, so this is not yet a valid tax invoice.')
  const span = (a: string | null, b: string | null) => (a && b ? `${day(a)} to ${day(b)}` : '')
  return {
    heading: 'Tax invoice',
    number: row.number ?? 'Draft',
    issued: day(row.issued_at), due: day(row.due_at), paid: row.paid_at ? day(row.paid_at) : null,
    seller: { name: seller.legal_name || 'Squadroom (legal name to come)', abn: abnLabel(seller.abn), placeholder: Boolean(seller.placeholder || !seller.abn) },
    buyer: { name: buyer.name || row.club || 'Club', abn: abnLabel(buyer.abn), email: buyer.email ?? null },
    lines: (row.lines ?? []).map((l) => ({
      description: l.description,
      quantity: l.quantity === null ? '' : String(l.quantity),
      unit: l.unit_cents === null ? '' : money(l.unit_cents),
      amount: money(l.amount_cents),
      period: span(l.period_start, l.period_end),
    })),
    subtotalExGst: money(row.total_cents - row.gst_cents),
    gst: money(row.gst_cents),
    total: money(row.total_cents),
    amountPaid: money(row.amount_paid_cents),
    amountDue: money(Math.max(0, row.total_cents - row.amount_paid_cents)),
    gstLine: `Total includes GST of ${money(row.gst_cents)}.`,
    status: row.status === 'paid' ? 'Paid' : row.status === 'open' ? 'Due' : row.status === 'void' ? 'Void' : row.status === 'uncollectible' ? 'Written off' : 'Draft',
    warnings,
  }
}
