// Run: NODE_NO_WARNINGS=1 node scripts/test-billing-rules.mjs
//
// Club billing's rules, as plain functions (Joey's master brief, 22 Dec 2026,
// AGENT 3 a; lib/billing/rules.ts). No database, no server, no Stripe: every
// Stripe object here is made up. The database's half of the same rules is
// scripts/test-billing-club.mjs; the real Stripe (test clocks) is
// scripts/test-billing-stripe.mjs, by hand.
import { readFileSync, readdirSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import {
  BILLING_NOT_ON, isTestKey, billingSettings, money, gstInside, billTotal, yearlyFor, abnLabel, clubCheckoutParams, paymentMethodParams,
  paymentMethodSummary, splitItems, clubSubscriptionRecord, invoiceSubscription, invoiceRecord, unpaidSince, reminderStep, isReadOnly,
  billingEventTarget, finishedClubSession, standingLine, FAMILIES_LINE, taxInvoice,
} from '../lib/billing/rules.ts'

const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => {
  console.log(`  \x1b[31m✗\x1b[0m ${m}`)
  process.exitCode = 1
}
const check = (pass, yes, no) => (pass ? ok(yes) : bad(no ?? yes))
const head = (m) => console.log(`\n${m}`)
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)

const CLUB = '00000000-0000-0000-0000-0000000a0001'
const WHO = '00000000-0000-0000-0000-0000000000b1'
const T0 = 1_800_000_000 // a fixed "now" in seconds
const DAY = 86400

head('1. Test mode only')
check(isTestKey('sk_test_abc') && !isTestKey('sk_live_abc') && !isTestKey('rk_test_abc') && !isTestKey('sk_test_') && !isTestKey(null) && !isTestKey(undefined),
  'only a TEST secret key is accepted: a live key, a restricted key, an empty one and none are refused')
check(/not switched on/.test(BILLING_NOT_ON), 'a route without one says billing is not switched on, and promises no date')
{
  const routes = readdirSync('app/api/billing').map((d) => [d, readFileSync(`app/api/billing/${d}/route.ts`, 'utf8')])
  check(routes.length >= 7 && routes.every(([, src]) => src.includes('billingStripe()')), `all ${routes.length} billing routes get Stripe through billingStripe(), the guarded door`)
  const server = readFileSync('lib/billing/server.ts', 'utf8') + readFileSync('lib/billing/jobs.ts', 'utf8')
  // The code, not what its comments say it never does.
  const all = (routes.map(([, src]) => src).join('\n') + server).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  check(!/stripeAccount/.test(all), 'no billing call names a connected account: every one is on Squadroom’s own account')
  check(!/from '@\/lib\/stripe|payment_requests|from\('payments'\)|academy_billing/.test(all), 'billing shares no code or table with a family’s fees (lib/stripe, payment_requests, payments, academy_billing)')
  check(!/new Stripe\(/.test(routes.map(([, src]) => src).join('\n')), 'no route makes its own Stripe client')
  const webhook = routes.find(([d]) => d === 'webhook')[1]
  check(webhook.includes('STRIPE_BILLING_WEBHOOK_SECRET') && !/process\.env\.STRIPE_WEBHOOK_SECRET|STRIPE_COACH_PRO_WEBHOOK_SECRET/.test(webhook),
    'the webhook has its own secret (STRIPE_BILLING_WEBHOOK_SECRET) and never reads the clubs’ or Coach Pro’s')
  check(webhook.indexOf('constructEvent') > 0 && webhook.indexOf('constructEvent') < webhook.indexOf('billingEventTarget('), 'the signature is checked on the raw body before the event is read')
}

head('2. The plan is settings, and placeholders say so')
{
  const s = billingSettings([
    { key: 'billing_live', value: false }, { key: 'billing_team_price_cents', value: 500 }, { key: 'billing_team_price_year_cents', value: 5000 },
    { key: 'billing_price_placeholder', value: true }, { key: 'billing_trial_days', value: 30 }, { key: 'billing_gst_bps', value: 1000 },
    { key: 'billing_legal_name', value: 'Squadroom (legal name to come)' }, { key: 'billing_abn', value: '' }, { key: 'billing_identity_placeholder', value: true },
    { key: 'coach_pro_price_cents', value: 1000 }, { key: 'coach_pro_price_placeholder', value: true },
  ])
  check(s.live === false && s.monthCents === 500 && s.yearCents === 5000 && s.trialDays === 30 && s.gstBps === 1000, 'the settings read as the plan: off, a price per team per month and per year, a 30-day free start, 10% GST')
  check(s.pricePlaceholder && s.identityPlaceholder && s.abn === null && s.coachProPlaceholder, 'the price, the legal name and the ABN are flagged as placeholders until Joey sets them')
  const none = billingSettings([])
  check(none.live === false && none.monthCents === null && none.trialDays === 30 && none.pricePlaceholder, 'with nothing set: billing is off, there is no price to sell at, and the free start is 30 days')
  check(billingSettings([{ key: 'billing_abn', value: '12345' }]).abn === null && billingSettings([{ key: 'billing_abn', value: '12345678901' }]).abn === '12345678901', 'an ABN is 11 digits or it is not one')
  const src = readFileSync('app/more/billing/billing-screen.tsx', 'utf8') + readFileSync('components/billing-banner.tsx', 'utf8')
  check(!/\$\s?[0-9]/.test(src.replace(/\$\{/g, '')), 'no price is written into the club’s billing page: every figure comes from the settings')
  const pub = ['app/for-clubs', 'app/terms', 'app/privacy'].flatMap((d) => readdirSync(d).filter((f) => f.endsWith('.tsx')).map((f) => readFileSync(`${d}/${f}`, 'utf8'))).join('\n')
  check(!/billing_team_price|\$5 (a|per) team/.test(pub), 'no public page shows the placeholder price')
}

head('3. Money: integer cents, GST inside the price')
check(money(500) === '$5' && money(1250) === '$12.50' && money(125000) === '$1,250' && money(5) === '$0.05' && money(-330) === '-$3.30', 'money prints whole dollars without cents, and cents with two digits')
check(gstInside(1100) === 100 && gstInside(500) === 45 && gstInside(5500) === 500 && gstInside(0) === 0, 'GST is the eleventh of a GST-inclusive total ($11.00 holds $1.00; $5.00 holds 45c)')
check(billTotal({ teams: 6, unitCents: 500 }) === 3000 && billTotal({ teams: 0, unitCents: 500 }) === 500, 'a bill is teams × the price per team, and never fewer than one team')
check(billTotal({ teams: 6, unitCents: 500, coachProTeams: 2, coachProCents: 1000 }) === 5000 && billTotal({ teams: 6, unitCents: 5000, coachProTeams: 2, coachProCents: 1000, interval: 'year' }) === 54000,
  'Coach Pro on the bill adds its price per team (twelve months of it on a yearly bill)')
check(yearlyFor(null, 500, 5000) === 5000 && yearlyFor(300, 500, 5000) === 3000 && yearlyFor(300, null, null) === 3600, 'a deal’s yearly price keeps the plan’s year-to-month ratio')
check(abnLabel('12345678901') === '12 345 678 901' && abnLabel('') === null && abnLabel(null) === null, 'an ABN prints as 12 345 678 901')

head('4. What goes to Stripe Checkout')
{
  const p = clubCheckoutParams({ academyId: CLUB, clubName: 'Demo Academy', profileId: WHO, teams: 6, unitCents: 500, interval: 'month', site: 'https://x.test', email: 'o@x.test', trialEnd: T0 + 20 * DAY, now: T0 })
  check(p.mode === 'subscription' && p.line_items.length === 1 && p.line_items[0].quantity === 6 && p.line_items[0].price_data.unit_amount === 500 && p.line_items[0].price_data.currency === 'aud' && p.line_items[0].price_data.recurring.interval === 'month',
    'a subscription: one line, the teams counted × the price per team, in Australian dollars, monthly')
  check(eq(p.payment_method_types, ['card', 'au_becs_debit']), 'paid by card or BECS direct debit, and nothing else (no Klarna, Zip or Link)')
  check(p.metadata.kind === 'club_billing' && p.metadata.academy_id === CLUB && p.subscription_data.metadata.kind === 'club_billing' && p.client_reference_id === CLUB, 'the session and its subscription both carry the club, so the confirm route and the webhook find it')
  check(p.subscription_data.trial_end === T0 + 20 * DAY, 'what is left of the free start is carried as the subscription’s trial: nothing is charged until it ends')
  check(clubCheckoutParams({ academyId: CLUB, clubName: 'D', profileId: WHO, teams: 2, unitCents: 500, interval: 'year', site: 'x', trialEnd: T0 + DAY, now: T0 }).subscription_data.trial_end === undefined
    && clubCheckoutParams({ academyId: CLUB, clubName: 'D', profileId: WHO, teams: 2, unitCents: 500, interval: 'year', site: 'x', trialEnd: null, now: T0 }).subscription_data.trial_end === undefined,
    'a free start with under two days left, or none, is not sent as a trial (Stripe wants 48 hours)')
  check(p.success_url.includes('/more/billing?session_id={CHECKOUT_SESSION_ID}') && p.cancel_url.endsWith('/more/billing?cancelled=1'), 'it comes back to the club’s billing page either way')
  check(p.customer_email === 'o@x.test' && clubCheckoutParams({ academyId: CLUB, clubName: 'D', profileId: WHO, teams: 1, unitCents: 500, interval: 'month', site: 'x', customer: 'cus_1', email: 'o@x.test' }).customer === 'cus_1', 'a club that has paid before is the same customer at Stripe')
  check(!JSON.stringify(p).includes('stripeAccount') && !JSON.stringify(p).includes('application_fee'), 'nothing in it names a connected account or a fee on anyone else’s money')
  const m = paymentMethodParams({ academyId: CLUB, profileId: WHO, customer: 'cus_1', site: 'https://x.test' })
  check(m.mode === 'setup' && eq(m.payment_method_types, ['card', 'au_becs_debit']) && m.customer === 'cus_1' && m.metadata.purpose === 'payment_method', 'changing how a club pays collects a card or a bank account and charges nothing')
}

head('5. What Stripe says becomes the club’s row')
const sub = (over = {}) => ({
  id: 'sub_1', status: 'active', livemode: false, customer: 'cus_1', cancel_at_period_end: false,
  metadata: { kind: 'club_billing', academy_id: CLUB, profile_id: WHO },
  default_payment_method: { type: 'card', card: { brand: 'visa', last4: '4242' } },
  items: { data: [{ id: 'si_1', quantity: 6, current_period_end: T0 + 30 * DAY, price: { unit_amount: 500, currency: 'aud', recurring: { interval: 'month' } } }] },
  ...over,
})
{
  const r = clubSubscriptionRecord(sub())
  check(r.status === 'active' && r.academy_id === CLUB && r.teams === 6 && r.price_cents === 500 && r.interval === 'month' && r.coach_pro_teams === 0 && r.period_end === new Date((T0 + 30 * DAY) * 1000).toISOString(),
    'an active subscription: the club, six teams at the price, monthly, paid to the period’s end')
  check(eq(r.payment_method, { type: 'card', brand: 'visa', last4: '4242' }), 'the way it is paid is kept as a brand and four digits, never a number')
  check(eq(paymentMethodSummary({ type: 'au_becs_debit', au_becs_debit: { last4: '3456', bsb_number: '000000' } }), { type: 'au_becs_debit', brand: null, last4: '3456' }) && paymentMethodSummary('pm_1') === null,
    'a bank account is kept as its last digits only (no BSB)')
  check(clubSubscriptionRecord(sub({ status: 'trialing' })).status === 'active', 'the rest of a free start with a card given (trialing) is active')
  check(clubSubscriptionRecord(sub({ status: 'past_due' }), '2026-01-01T00:00:00.000Z').status === 'past_due' && clubSubscriptionRecord(sub({ status: 'unpaid' })).status === 'past_due', 'a failed payment (past_due, unpaid) is past due')
  check(clubSubscriptionRecord(sub({ status: 'past_due' }), '2026-01-01T00:00:00.000Z').unpaid_since === '2026-01-01T00:00:00.000Z' && clubSubscriptionRecord(sub(), '2026-01-01T00:00:00.000Z').unpaid_since === null,
    'owing is carried only while the subscription is not paid up: an active one owes nothing')
  check(clubSubscriptionRecord(sub({ status: 'canceled' })).status === 'cancelled' && clubSubscriptionRecord(sub({ status: 'incomplete' })) === null, 'cancelled is cancelled; a checkout never paid for (incomplete) is nothing')
  check(clubSubscriptionRecord(sub({ cancel_at_period_end: true })).cancel_at_period_end === true && clubSubscriptionRecord(sub({ cancel_at: T0 + DAY })).cancel_at_period_end === true, '“cancel at the end of the period” is read either way Stripe says it')
  check(clubSubscriptionRecord(sub({ livemode: true })) === null, 'a live-mode subscription is never recorded while the guard stands')
  check(clubSubscriptionRecord(sub({ metadata: { kind: 'coach_pro', team_id: CLUB } })) === null && clubSubscriptionRecord(sub({ metadata: { kind: 'club_billing', academy_id: 'x' } })) === null && clubSubscriptionRecord(null) === null,
    'another product’s subscription (Coach Pro, a parent’s Analysis Pro), or one with no club, is not a club’s bill')
  const two = sub({ items: { data: [
    { id: 'si_1', quantity: 6, current_period_end: T0 + 30 * DAY, price: { unit_amount: 500, currency: 'aud', recurring: { interval: 'month' } } },
    { id: 'si_2', quantity: 2, metadata: { line: 'coach_pro' }, price: { unit_amount: 1000, currency: 'aud', recurring: { interval: 'month' } } }] } })
  const r2 = clubSubscriptionRecord(two)
  check(r2.teams === 6 && r2.coach_pro_teams === 2 && r2.coach_pro_price_cents === 1000 && splitItems(two).coachPro.id === 'si_2', 'Coach Pro on the bill is its own line: two teams at Coach Pro’s price beside six teams at the plan’s')
}

head('6. Invoices, and since when a club owes')
const inv = (over = {}) => ({
  id: 'in_1', number: 'SQ-0001', status: 'paid', currency: 'aud', livemode: false, total: 3000, amount_paid: 3000, created: T0, attempted: true,
  status_transitions: { finalized_at: T0 + 60, paid_at: T0 + 120 },
  lines: { data: [{ description: '6 × Squadroom for Demo Academy', quantity: 6, amount: 3000, period: { start: T0, end: T0 + 30 * DAY } }] },
  parent: { subscription_details: { subscription: 'sub_1' } },
  ...over,
})
{
  const r = invoiceRecord(inv())
  check(r.total_cents === 3000 && r.gst_cents === 273 && r.amount_paid_cents === 3000 && r.status === 'paid' && r.number === 'SQ-0001', 'an invoice is kept in cents with the GST inside it ($30.00 holds $2.73)')
  check(r.lines.length === 1 && r.lines[0].quantity === 6 && r.lines[0].unit_cents === 500 && r.lines[0].amount_cents === 3000 && r.lines[0].period_start && r.lines[0].period_end, 'each line keeps what it was for, how many, the price each and the period')
  check(r.issued_at === new Date((T0 + 60) * 1000).toISOString() && r.due_at === r.issued_at && r.paid_at === new Date((T0 + 120) * 1000).toISOString(), 'issued when finalised, due that day unless Stripe set a later one, paid when paid')
  check(invoiceSubscription(inv()) === 'sub_1' && invoiceSubscription(inv({ parent: null, subscription: 'sub_9' })) === 'sub_9' && invoiceSubscription(inv({ parent: null })) === null, 'an invoice’s subscription is read from either place Stripe has kept it')
  check(invoiceRecord(inv({ livemode: true })) === null && invoiceRecord(inv({ status: 'deleted' })) === null, 'a live-mode invoice, or one in a state we do not know, is not recorded')
  const at = (days) => new Date((T0 + days * DAY) * 1000).toISOString()
  const now = (T0 + 40 * DAY) * 1000
  check(unpaidSince([], now) === null && unpaidSince([{ status: 'paid', due_at: at(0), issued_at: at(0), attempted: true, total_cents: 3000 }], now) === null, 'nothing open: nothing owed')
  check(unpaidSince([{ status: 'open', due_at: at(30), issued_at: at(30), attempted: true, total_cents: 3000 }], now) === at(30), 'an open invoice whose payment was tried: owed since the day it fell due')
  check(unpaidSince([
    { status: 'open', due_at: at(30), issued_at: at(30), attempted: true, total_cents: 3000 },
    { status: 'open', due_at: at(0), issued_at: at(0), attempted: true, total_cents: 3000 },
    { status: 'paid', due_at: at(-30), issued_at: at(-30), attempted: true, total_cents: 3000 }], now) === at(0), 'with two unpaid: since the OLDER one — paying the newer does not reset the count')
  check(unpaidSince([{ status: 'open', due_at: at(50), issued_at: at(40), attempted: false, total_cents: 3000 }], now) === null, 'an invoice not yet due and not yet tried is not owed yet')
  check(unpaidSince([{ status: 'open', due_at: at(10), issued_at: at(10), attempted: true, total_cents: 0 }, { status: 'void', due_at: at(1), issued_at: at(1), attempted: true, total_cents: 900 }], now) === null, 'a $0 invoice and a voided one are never owed')
}

head('7. Overdue: reminders at 1, 7 and 14 days, seven days’ notice, read-only after 30')
{
  const ladder = [0, 1, 6, 7, 13, 14, 22, 23, 29, 30, 45].map((d) => reminderStep(d, null))
  check(eq(ladder, [null, 'd1', 'd1', 'd7', 'd7', 'd14', 'd14', 'notice', 'notice', 'notice', 'notice']), 'day 0 nothing; day 1, 7, 14 a reminder; from day 23 the seven days’ notice')
  check(reminderStep(30, 7) === 'read_only' && reminderStep(31, 8) === 'read_only' && isReadOnly(31, 8), 'thirty days unpaid and the notice seven days old: read-only')
  check(reminderStep(31, 6) === 'notice' && !isReadOnly(31, 6) && !isReadOnly(45, null), 'NEVER read-only without the notice having been given seven full days before, however long it has been')
  check(reminderStep(29, 20) === 'notice' && !isReadOnly(29, 20), 'never read-only before thirty days, whatever the notice’s age')
  const sql = readFileSync('supabase/migrations/0520_squadroom_bills_clubs_and_academies.sql', 'utf8')
  check(/v_days >= 23 then 'notice'/.test(sql) && /v_days >= 14 then 'd14'/.test(sql) && /v_days >= 7 then 'd7'/.test(sql) && /v_days >= 1 then 'd1'/.test(sql) && /interval '30 days'/.test(sql) && /r\.sent_at <= now\(\) - interval '7 days'/.test(sql),
    'the database’s ladder (queue_billing_reminders, billing_read_only) is the same numbers')
  const attached = [...sql.matchAll(/create trigger (\w+)_billing_read_only before ([a-z ]+) on public\.(\w+)/g)].map((m) => m[3]).sort()
  check(eq(attached, ['academies', 'academy_extras', 'club_roles', 'competitions', 'programs', 'teams', 'venues']), `read-only is attached to the set-up tables only: ${attached.join(', ')}`)
  const never = ['messages', 'events', 'rsvps', 'event_rsvps', 'event_attendance', 'payments', 'payment_requests', 'message_reports', 'incident_reports', 'registration_requests', 'join_requests', 'channels', 'event_ticker', 'players', 'player_guardians', 'academy_members']
  check(never.every((t) => !attached.includes(t)), 'and to nothing a family or a coach on the sideline writes: no chat, fixture, availability, attendance, report, registration, payment, player or member table')
  check(/Families are not affected/.test(sql.match(/billing_read_only_sentence\(\)[\s\S]*?\$fn\$;/)[0]) && sql.match(/select '(Club set-up is read-only[^']*(?:''[^']*)*)'::text/)[1].replace(/''/g, "'").length <= 160,
    'the sentence an admin is shown says families are not affected and fits every screen’s error line (160 characters)')
}

head('8. Webhook events: which subscription, never what to do')
{
  const ev = (type, object, livemode = false) => ({ type, livemode, data: { object } })
  check(eq(billingEventTarget(ev('customer.subscription.updated', sub())), { subscription: 'sub_1', kind: 'club_billing', invoice: null }), 'a subscription event of a club’s bill names that subscription')
  check(billingEventTarget(ev('customer.subscription.updated', sub({ metadata: { kind: 'coach_pro' } }))) === null, 'Coach Pro’s own subscription is not this endpoint’s business')
  check(billingEventTarget(ev('customer.subscription.deleted', sub({ metadata: { kind: 'analysis_pro', player_id: CLUB } }))).kind === 'analysis_pro', 'a parent’s Analysis Pro is (the same endpoint hears both)')
  check(eq(billingEventTarget(ev('invoice.payment_failed', inv({ status: 'open' }))), { subscription: 'sub_1', kind: null, invoice: 'in_1' }) && billingEventTarget(ev('invoice.paid', inv())).subscription === 'sub_1',
    'an invoice event names its subscription; what that subscription is for is read back from Stripe')
  check(billingEventTarget(ev('invoice.paid', inv({ parent: null }))) === null, 'an invoice with no subscription (a one-off) is ignored')
  check(billingEventTarget(ev('checkout.session.completed', { mode: 'subscription', subscription: 'sub_1', metadata: { kind: 'club_billing' } })).subscription === 'sub_1'
    && billingEventTarget(ev('checkout.session.async_payment_failed', { mode: 'subscription', subscription: 'sub_1', metadata: { kind: 'club_billing' } })).subscription === 'sub_1',
    'a finished checkout — and a bank debit that later fails — names its subscription')
  check(billingEventTarget(ev('checkout.session.completed', { mode: 'payment', metadata: { kind: 'club_billing' } })) === null && billingEventTarget(ev('charge.succeeded', {})) === null && billingEventTarget(ev('account.updated', {})) === null,
    'anything else (a one-off payment, a charge, a connected account’s news) is ignored')
  check(billingEventTarget(ev('customer.subscription.updated', sub(), true)) === null && billingEventTarget(null) === null, 'a live-mode event is ignored while the guard stands')
  // The signature Stripe makes is an HMAC of "<time>.<raw body>": the same bytes, or it does not verify.
  const body = JSON.stringify(ev('invoice.paid', inv()))
  const sign = (b, secret) => createHmac('sha256', secret).update(`${T0}.${b}`).digest('hex')
  check(sign(body, 'whsec_a') !== sign(JSON.stringify(JSON.parse(body), null, 1), 'whsec_a') && sign(body, 'whsec_a') !== sign(body, 'whsec_b'), 'a body re-serialised, or signed with another endpoint’s secret, has a different signature')
}

head('9. Back from Checkout')
{
  const done = { id: 'cs_test_1', mode: 'subscription', status: 'complete', payment_status: 'paid', livemode: false, subscription: 'sub_1', metadata: { kind: 'club_billing', academy_id: CLUB } }
  check(eq(finishedClubSession(done), { academyId: CLUB, subscription: 'sub_1' }), 'a completed subscription checkout gives the club and its subscription')
  check(finishedClubSession({ ...done, payment_status: 'unpaid' })?.subscription === 'sub_1', 'a bank debit completes before it clears: the subscription is still read back (it says what it is)')
  check(finishedClubSession({ ...done, status: 'open' }) === null && finishedClubSession({ ...done, livemode: true }) === null && finishedClubSession({ ...done, metadata: { kind: 'coach_pro', team_id: CLUB } }) === null && finishedClubSession(null) === null,
    'an unfinished session, a live one and another product’s are nothing')
  check(eq(finishedClubSession({ id: 'cs_test_2', mode: 'setup', status: 'complete', livemode: false, setup_intent: 'seti_1', metadata: { kind: 'club_billing', academy_id: CLUB } }), { academyId: CLUB, setupIntent: 'seti_1' }), 'a completed “change how you pay” gives the new way to pay')
}

head('10. The words on the page')
{
  check(/^Free until \d{1,2} \w+ \d{4}\. No card needed/.test(standingLine({ applies: true, phase: 'trial', trial_ends_at: '2027-01-21T00:00:00Z' })), 'a free start says the day it ends and that no card is needed')
  check(standingLine({ applies: true, phase: 'active' }) === 'Paid up. Thank you.' && /Cancelled/.test(standingLine({ applies: true, phase: 'ending' })), 'paid up and cancelled are one short line each')
  check(/free start ended 1 day ago/.test(standingLine({ applies: true, phase: 'unpaid', why: 'free_start_ended', days: 1 })) && /did not go through. It is 9 days overdue/.test(standingLine({ applies: true, phase: 'unpaid', why: 'payment_failed', days: 9 })), 'owing says why and for how many days, in plain words')
  check(/becomes read-only on \d{1,2} \w+ \d{4}/.test(standingLine({ applies: true, phase: 'notice', why: 'payment_failed', days: 24, read_only_from: '2027-01-30T00:00:00Z' })), 'the notice names the day set-up becomes read-only')
  check(/read-only until it is paid/.test(standingLine({ applies: true, phase: 'read_only', why: 'payment_failed', days: 31 })), 'read-only says so and how it ends')
  check(standingLine({ applies: false, phase: 'free' }) === 'Squadroom is free for this organisation.' && standingLine({ applies: false, phase: 'off' }) === 'There is nothing to pay.' && standingLine(null) === 'There is nothing to pay.', 'a free organisation, and everyone while billing is off, is told there is nothing to pay')
  check(/chat, fixtures, availability, safeguarding reports and payments to your club keep working/.test(FAMILIES_LINE), 'the promise to families is printed wherever billing speaks of being overdue')
}

head('11. An Australian tax invoice')
{
  const row = { ...invoiceRecord(inv()), seller: { legal_name: 'Squadroom Pty Ltd', abn: '12345678901', placeholder: false }, buyer: { name: 'Demo Academy Inc', abn: '98765432109', email: 't@x.test' }, club: 'Demo Academy' }
  const t = taxInvoice(row)
  check(t.heading === 'Tax invoice', 'it says “Tax invoice”')
  check(t.seller.name === 'Squadroom Pty Ltd' && t.seller.abn === '12 345 678 901' && !t.seller.placeholder, 'the seller’s legal name and ABN')
  check(t.buyer.name === 'Demo Academy Inc' && t.buyer.abn === '98 765 432 109', 'the buyer’s name and ABN (needed at $1,000 and over, shown always)')
  check(/\d{4}$/.test(t.issued) && t.number === 'SQ-0001', 'the date it was issued and its number')
  check(t.lines[0].description.includes('Squadroom') && t.lines[0].quantity === '6' && t.lines[0].unit === '$5' && t.lines[0].amount === '$30', 'what was sold: a description, the quantity and the price')
  check(t.total === '$30' && t.gst === '$2.73' && t.subtotalExGst === '$27.27' && t.gstLine === 'Total includes GST of $2.73.', 'the GST: its amount, the price before it, and “Total includes GST of …”')
  check(t.status === 'Paid' && t.amountDue === '$0' && t.warnings.length === 0, 'paid, nothing still to pay, and no warning when the identity is real')
  const ph = taxInvoice({ ...row, seller: { legal_name: 'Squadroom (legal name to come)', abn: null, placeholder: true }, status: 'open', amount_paid_cents: 0 })
  check(ph.warnings.length === 1 && /PLACEHOLDER/.test(ph.warnings[0]) && /not yet a valid tax invoice/.test(ph.warnings[0]) && ph.seller.placeholder && ph.seller.abn === null && ph.status === 'Due' && ph.amountDue === '$30',
    'while the legal name and ABN are placeholders the invoice SAYS it is not yet a valid tax invoice')
  check(taxInvoice({ ...row, buyer: null, seller: null, lines: null }).buyer.name === 'Demo Academy', 'with no details given the invoice is made out to the club by its name')
}

console.log(process.exitCode ? '\n\x1b[31mFAILED\x1b[0m' : '\n\x1b[32mClub billing’s rules hold.\x1b[0m')
