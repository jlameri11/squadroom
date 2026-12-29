// Run, BY HAND:
//   1. start the app under test with a made-up webhook secret in its environment (never in .env.local):
//        STRIPE_BILLING_WEBHOOK_SECRET=whsec_local_suite_only npx next dev -p 3103
//   2. STRIPE_E2E=1 BILLING_WEBHOOK_SECRET_UNDER_TEST=whsec_local_suite_only BASE_URL=http://localhost:3103 \
//        node --env-file=.env.local scripts/test-billing-stripe.mjs
//
// Club billing against Stripe TEST mode, with Stripe TEST CLOCKS (Joey's
// master brief, 22 Dec 2026: "Stripe webhooks tested with test clocks").
// A subscription for the demo club lives on a test clock; the clock is moved
// through a free start ending, a renewal, a card that fails, the club
// thirty-nine days overdue (read-only), paying, and cancelling — and at each
// step the REAL events Stripe raised are fetched, signed with the made-up
// secret the server was started with, and posted to the real webhook route.
// So the signature check, the event reading and the read-back from Stripe
// are all the real ones; only the delivery is ours (no `stripe listen`, no
// endpoint made at Stripe, .env.local untouched).
//
// Without STRIPE_E2E=1 it exits 2 (not a failure), so test:all stays green.
// Test keys only. Demo club only (the billing pilot); everything it makes at
// Stripe hangs off one test clock, which is deleted at the end.
import { createClient } from '@supabase/supabase-js'
import Stripe from 'stripe'
import { createHmac } from 'node:crypto'
import { signInBoth } from './_auth.mjs'
import { DEMO_ACADEMY } from './_orgs.mjs'
import { runSql } from './_sql.mjs'
import { pilotBilling, ageNotice } from './_billing.mjs'

if (process.env.STRIPE_E2E !== '1') {
  console.log('  STRIPE_E2E is not set — the billing test-clock suite only runs by hand')
  process.exit(2)
}
const KEY = process.env.STRIPE_SECRET_KEY ?? ''
const SECRET = process.env.BILLING_WEBHOOK_SECRET_UNDER_TEST ?? ''
if (!KEY.startsWith('sk_test_') || !SECRET) {
  console.log('  needs a TEST key (sk_test_…) in .env.local and BILLING_WEBHOOK_SECRET_UNDER_TEST (the made-up secret the server was started with)')
  process.exit(2)
}
const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const ref = new URL(URL_).hostname.split('.')[0]
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const stripe = new Stripe(KEY, { apiVersion: '2026-08-26.dahlia' })

const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => {
  console.log(`  \x1b[31m✗\x1b[0m ${m}`)
  process.exitCode = 1
}
const check = (pass, yes, no) => (pass ? ok(yes) : bad(no ?? yes))
const head = (m) => console.log(`\n${m}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const DAY = 86400
const TAG = 'BILLE2E'

{
  const probe = await fetch(`${BASE}/api/billing/webhook`, { method: 'POST', body: '{}' }).catch(() => null)
  if (!probe || probe.status === 503) {
    console.log(`  the server at ${BASE} has no STRIPE_BILLING_WEBHOOK_SECRET (or is not up): start it as the header of this file says`)
    process.exit(2)
  }
}

const owner = await signInBoth(admin, 'head@squadroom-demo.test')
const cookie = `sb-${ref}-auth-token=base64-${Buffer.from(JSON.stringify(owner.session)).toString('base64')}`
const api = async (path, body, headers = { cookie }) => {
  const r = await fetch(`${BASE}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body ?? {}) })
  return { status: r.status, data: await r.json().catch(() => null) }
}
const state = async () => (await owner.client.rpc('billing_state', { p_academy: DEMO_ACADEMY })).data
const row = async () => (await admin.from('org_billing').select('*').eq('academy_id', DEMO_ACADEMY).maybeSingle()).data

// Stripe's real events for this run, delivered to the real route in the order they happened.
const seen = new Set()
const startedAt = Math.floor(Date.now() / 1000) - 5
let customerId = null
async function deliver(label) {
  await sleep(2500)
  const all = []
  for await (const e of stripe.events.list({ created: { gte: startedAt }, limit: 100 })) all.push(e)
  const mine = all.filter((e) => !seen.has(e.id) && JSON.stringify(e.data.object).includes(customerId)).sort((a, b) => a.created - b.created || a.id.localeCompare(b.id))
  const answers = []
  for (const e of mine) {
    seen.add(e.id)
    const body = JSON.stringify(e)
    const t = Math.floor(Date.now() / 1000)
    const sig = `t=${t},v1=${createHmac('sha256', SECRET).update(`${t}.${body}`).digest('hex')}`
    const r = await fetch(`${BASE}/api/billing/webhook`, { method: 'POST', headers: { 'stripe-signature': sig, 'content-type': 'application/json' }, body })
    const j = await r.json().catch(() => ({}))
    answers.push(`${e.type}→${r.status}${j.action ? `:${j.action}` : j.ignored ? ':ignored' : ''}`)
    if (r.status !== 200) bad(`the webhook answered ${r.status} to ${e.type}`)
  }
  console.log(`    ${label}: ${mine.length} events  ${answers.join('  ')}`)
  return mine.map((e) => e.type)
}
async function advance(clock, to) {
  await stripe.testHelpers.testClocks.advance(clock, { frozen_time: to })
  for (let i = 0; i < 90; i++) {
    await sleep(2000)
    const c = await stripe.testHelpers.testClocks.retrieve(clock)
    if (c.status === 'ready') return
    if (c.status === 'internal_failure') throw new Error('the test clock failed to advance')
  }
  throw new Error('the test clock did not become ready in three minutes')
}

const { count: TEAMS } = await admin.from('teams').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).eq('status', 'active')
let endPilot = null
let clock = null
const extraSubs = []

try {
  // The clock starts a hundred days ago, so that "39 days overdue" is true by the database's own clock too.
  const real = Math.floor(Date.now() / 1000)
  let t0 = real - 100 * DAY
  try {
    clock = await stripe.testHelpers.testClocks.create({ frozen_time: t0, name: `${TAG} ${new Date().toISOString()}` })
  } catch (err) {
    console.log(`  (Stripe refused a clock starting in the past: ${err.message}; starting it now — the day counts below are then not checked)`)
    t0 = real
    clock = await stripe.testHelpers.testClocks.create({ frozen_time: t0, name: `${TAG} ${new Date().toISOString()}` })
  }
  const past = t0 < real - DAY
  endPilot = await pilotBilling(admin, [DEMO_ACADEMY], { began: new Date(t0 * 1000).toISOString() })

  head('0. The checkout route, against Stripe (nothing is paid)')
  {
    const r = await api('/api/billing/checkout', { academyId: DEMO_ACADEMY, interval: 'year' })
    const s = r.data?.session_id ? await stripe.checkout.sessions.retrieve(r.data.session_id, { expand: ['line_items'] }) : null
    check(r.status === 200 && /^https:\/\/checkout\.stripe\.com\//.test(r.data?.url ?? '') && s?.livemode === false && s.mode === 'subscription', 'the owner is sent to a real, TEST-mode Stripe Checkout for a subscription', `checkout answered ${r.status} ${JSON.stringify(r.data)}`)
    if (s) {
      check(s.payment_method_types.includes('card') && s.payment_method_types.includes('au_becs_debit') && s.payment_method_types.length === 2, 'card or BECS direct debit, as Stripe has it')
      check(s.line_items.data[0].quantity === TEAMS && s.line_items.data[0].price.unit_amount === 5000 && s.line_items.data[0].price.recurring.interval === 'year' && s.currency === 'aud', `yearly: ${TEAMS} teams × the yearly price per team, in AUD`)
      check(s.metadata.kind === 'club_billing' && s.metadata.academy_id === DEMO_ACADEMY, 'carrying the club')
      await stripe.checkout.sessions.expire(s.id).catch(() => null)
    }
  }

  head('1. A subscription on a test clock, in its free start')
  const customer = await stripe.customers.create({ test_clock: clock.id, name: `${TAG} Demo Academy`, email: 'billtest@squadroom-demo.test', payment_method: 'pm_card_visa', invoice_settings: { default_payment_method: 'pm_card_visa' } })
  customerId = customer.id
  const product = await stripe.products.create({ name: `${TAG} Squadroom for Demo Academy` })
  const meta = { kind: 'club_billing', academy_id: DEMO_ACADEMY, profile_id: owner.session.user.id }
  const pms = await stripe.paymentMethods.list({ customer: customer.id, limit: 1 })
  const sub = await stripe.subscriptions.create({
    customer: customer.id, metadata: meta, default_payment_method: pms.data[0].id,
    items: [{ quantity: TEAMS, price_data: { currency: 'aud', product: product.id, unit_amount: 500, recurring: { interval: 'month' } } }],
    trial_end: t0 + 30 * DAY,
  })
  await deliver('created')
  {
    const b = await row()
    const s = await state()
    check(b?.status === 'active' && b.stripe_subscription_id === sub.id && b.teams_billed === TEAMS && b.price_cents === 500 && b.billing_interval === 'month', 'the webhook recorded it: active (in its free start), the teams and the price as Stripe has them')
    check(b.payment_method?.type === 'card' && b.payment_method.brand === 'visa' && b.payment_method.last4 === '4242', 'paid by Visa ending 4242 (read back from Stripe, kept as a brand and four digits)')
    check(s.standing.phase === 'active' && Math.abs(Date.parse(b.current_period_end) / 1000 - (t0 + 30 * DAY)) < 5, 'nothing is charged until the free start ends: the first period ends on its last day')
    const { count } = await admin.from('org_billing_invoices').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).gt('total_cents', 0)
    check(count === 0, 'and no invoice for money exists yet')
  }

  head('2. The free start ends: the first invoice, paid')
  await advance(clock.id, t0 + 30 * DAY + 3600)
  await deliver('free start over')
  {
    const b = await row()
    const { data: invs } = await admin.from('org_billing_invoices').select('*').eq('academy_id', DEMO_ACADEMY).gt('total_cents', 0)
    check(invs.length === 1 && invs[0].status === 'paid' && invs[0].total_cents === TEAMS * 500 && invs[0].gst_cents === Math.round((TEAMS * 500) / 11) && invs[0].amount_paid_cents === TEAMS * 500, `one invoice: ${TEAMS} teams × $5 = $${(TEAMS * 5).toFixed(2)}, the GST inside it, paid`)
    check(invs[0].number && invs[0].lines?.[0]?.quantity === TEAMS && invs[0].seller?.placeholder === true, 'with Stripe’s number, its line, and Squadroom’s identity as it stands today (a placeholder)')
    check(b.status === 'active' && b.unpaid_since === null && Date.parse(b.current_period_end) / 1000 > t0 + 55 * DAY, 'the club is active and paid to a month on')
  }

  head('3. A renewal whose card fails: overdue, then the ladder, then read-only')
  {
    const failing = await stripe.paymentMethods.attach('pm_card_chargeCustomerFail', { customer: customer.id })
    await stripe.subscriptions.update(sub.id, { default_payment_method: failing.id })
    await stripe.customers.update(customer.id, { invoice_settings: { default_payment_method: failing.id } })
    const s0 = await stripe.subscriptions.retrieve(sub.id)
    const renewAt = s0.items.data[0].current_period_end
    await advance(clock.id, renewAt + 3600)
    const types = await deliver('renewal failed')
    const b = await row()
    check(types.includes('invoice.payment_failed'), 'Stripe raised invoice.payment_failed')
    check(b.status === 'past_due' && b.unpaid_since && Math.abs(Date.parse(b.unpaid_since) / 1000 - renewAt) < 7200, 'the club is past due, owing since the day that invoice fell due — not since today')
    const { data: open } = await admin.from('org_billing_invoices').select('status, attempted, total_cents').eq('academy_id', DEMO_ACADEMY).eq('status', 'open')
    check(open.length === 1 && open[0].attempted === true, 'its invoice is open, tried and unpaid')
    if (past) {
      const s = await state()
      const days = Math.floor((real - renewAt) / DAY)
      check(s.standing.phase === 'unpaid' && s.standing.why === 'payment_failed' && Math.abs(s.standing.days - days) <= 1, `by the database's own clock it is ${s.standing.days} days overdue (the test clock began 100 days ago)`)
      await admin.rpc('queue_billing_reminders')
      const { data: rs } = await admin.from('org_billing_reminders').select('step').eq('academy_id', DEMO_ACADEMY)
      check(rs.length === 1 && rs[0].step === 'notice', 'past day 23: what is sent is the seven days’ notice (never read-only first)')
      check((await state()).standing.read_only === false, 'and it is not read-only yet')
      await ageNotice(admin, DEMO_ACADEMY, 8)
      const ro = await state()
      const t = await owner.client.from('venues').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} ground` })
      check(ro.standing.read_only === true && t.error?.code === 'SQ402', 'eight days after the notice: read-only, and the owner’s set-up write is refused with the sentence')
    }

    head('4. Paying: a working card, the open invoice paid, set-up opens')
    const good = await stripe.paymentMethods.attach('pm_card_mastercard', { customer: customer.id })
    await stripe.subscriptions.update(sub.id, { default_payment_method: good.id })
    const openInv = (await stripe.invoices.list({ subscription: sub.id, status: 'open', limit: 1 })).data[0]
    await stripe.invoices.pay(openInv.id, { payment_method: good.id })
    const paid = await deliver('paid')
    const b2 = await row()
    check(paid.includes('invoice.paid') && b2.status === 'active' && b2.unpaid_since === null && b2.payment_method?.brand === 'mastercard', 'invoice.paid: the club is active, owes nothing, and is now on the Mastercard')
    const t2 = await owner.client.from('venues').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} ground` })
    check(!t2.error && (await state()).standing.read_only === false, 'set-up is open again the moment Stripe says paid')
    await admin.from('venues').delete().eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
    const { data: hist } = await admin.from('org_billing_history').select('action').eq('academy_id', DEMO_ACADEMY).order('id')
    check(['started', 'past_due', 'recovered'].every((a) => hist.some((h) => h.action === a)), `the history kept it all: ${hist.map((h) => h.action).join(', ')}`)
  }

  head('5. A team more, and Coach Pro for it on the bill')
  {
    const key = { authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` }
    // A squad of the suite's own (the demo's squads are lent Coach Pro by other suites on the shared database).
    const { data: t } = await admin.from('teams').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} new squad`, age_group: 'U9' }).select('id').single()
    const d = await api('/api/billing/drain', {}, key)
    const s1 = await stripe.subscriptions.retrieve(sub.id)
    check(d.status === 200 && s1.items.data.find((i) => i.metadata?.line !== 'coach_pro').quantity === TEAMS + 1 && (await row()).teams_billed === TEAMS + 1, 'a team added: the queue brings the bill to one team more at Stripe (pro rata on the next invoice)', `drain ${d.status} ${JSON.stringify(d.data)}`)
    const r = await api('/api/billing/coach-pro', { teamId: t.id, on: true })
    const s2 = await stripe.subscriptions.retrieve(sub.id)
    const cp = s2.items.data.find((i) => i.metadata?.line === 'coach_pro')
    const { data: tc } = await admin.from('team_coach_pro').select('status, source, current_period_end').eq('team_id', t.id).maybeSingle()
    const billEnd = (await row()).current_period_end
    check(r.status === 200 && cp?.quantity === 1 && cp.price.unit_amount === 1000, 'the owner adds Coach Pro for that squad: a second line on the SAME subscription at Coach Pro’s price', `coach-pro route: ${r.status} ${JSON.stringify(r.data)}; line ${cp?.quantity} × ${cp?.price?.unit_amount}`)
    check(tc?.status === 'active' && tc.source === 'bill' && new Date(tc.current_period_end).getTime() === new Date(billEnd).getTime(), 'the team has it on the bill, paid to the day the bill is paid to', JSON.stringify(tc))
    // The test clock lives a hundred days in the past, so the bill's period has "ended" by the database's own
    // clock. With the same row paid to a day ahead (as a real bill is), the one helper every screen asks says yes.
    await admin.from('team_coach_pro').update({ current_period_end: new Date(Date.now() + 7 * 86400e3).toISOString() }).eq('team_id', t.id)
    const [g] = await runSql(`select app_private.coach_pro_on('${t.id}') as on_`)
    check(g.on_ === true, 'and coach_pro_on says yes for a team whose Coach Pro is on the bill')
    check((await row()).coach_pro_teams === 1 && (await state()).coach_pro.on_bill === 1, 'recorded on the club’s row and shown on its page')
    const off = await api('/api/billing/coach-pro', { teamId: t.id, on: false })
    await admin.from('teams').delete().eq('id', t.id)
    await api('/api/billing/drain', {}, key)
    const s3 = await stripe.subscriptions.retrieve(sub.id)
    check(off.status === 200 && !s3.items.data.some((i) => i.metadata?.line === 'coach_pro') && s3.items.data[0].quantity === TEAMS, 'Coach Pro taken off and the squad gone: the bill is back to the club’s teams and one line')
    await deliver('quantities')
  }

  head('6. A team with its own Coach Pro subscription is deleted: cancelled at Stripe')
  {
    const { data: t } = await admin.from('teams').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} own pro`, age_group: 'U8' }).select('id').single()
    const cpSub = await stripe.subscriptions.create({
      customer: customer.id, default_payment_method: (await stripe.paymentMethods.list({ customer: customer.id, limit: 1 })).data[0].id,
      metadata: { kind: 'coach_pro', team_id: t.id, academy_id: DEMO_ACADEMY },
      items: [{ price_data: { currency: 'aud', product: product.id, unit_amount: 1000, recurring: { interval: 'month' } } }],
    })
    extraSubs.push(cpSub.id)
    await admin.rpc('coach_pro_record', { p_team: t.id, p_status: 'active', p_profile: owner.session.user.id, p_customer: customer.id, p_subscription: cpSub.id, p_session: null, p_period_end: new Date((cpSub.items.data[0].current_period_end) * 1000).toISOString(), p_cancel_at_period_end: false, p_price_cents: 1000, p_currency: 'aud', p_interval: 'month' })
    await admin.from('teams').delete().eq('id', t.id)
    const d = await api('/api/billing/drain', {}, { authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` })
    const after = await stripe.subscriptions.retrieve(cpSub.id)
    check(d.status === 200 && after.status === 'canceled', 'the team is gone and its subscription is CANCELLED at Stripe: nobody is charged for a team that no longer exists', `drain ${d.status} ${JSON.stringify(d.data)}; subscription ${after.status}`)
  }

  head('7. Cancel any time')
  {
    const c = await api('/api/billing/cancel', { academyId: DEMO_ACADEMY })
    const s1 = await stripe.subscriptions.retrieve(sub.id)
    check(c.status === 200 && (s1.cancel_at_period_end === true || s1.cancel_at) && (await state()).standing.phase === 'ending', 'the owner cancels from the billing page’s route: Stripe is told to stop at the end of the paid period, the page says “ending”')
    const k = await api('/api/billing/cancel', { academyId: DEMO_ACADEMY, resume: true })
    check(k.status === 200 && (await state()).standing.phase === 'active', '“Keep my subscription” undoes it')
    await api('/api/billing/cancel', { academyId: DEMO_ACADEMY })
    const end = (await stripe.subscriptions.retrieve(sub.id)).items.data[0].current_period_end
    await advance(clock.id, end + 3600)
    const types = await deliver('period over')
    const b = await row()
    check(types.includes('customer.subscription.deleted') && b.status === 'cancelled', 'at the period’s end Stripe ends it and the club’s row says cancelled; nothing more was charged')
    const { data: invs } = await admin.from('org_billing_invoices').select('status, total_cents').eq('academy_id', DEMO_ACADEMY).eq('status', 'open')
    check(invs.length === 0, 'no invoice is left open')
  }
} finally {
  for (const id of extraSubs) await stripe.subscriptions.cancel(id).catch(() => null)
  if (clock) await stripe.testHelpers.testClocks.del(clock.id).catch(() => null)
  await admin.from('venues').delete().eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  await admin.from('teams').delete().eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  await admin.from('activity_log').delete().eq('academy_id', DEMO_ACADEMY).like('subject_name', `${TAG}%`)
  if (endPilot) await endPilot()
  await admin.from('billing_jobs').delete().contains('payload', { academy_id: DEMO_ACADEMY })
}

console.log(process.exitCode ? '\n\x1b[31mFAILED\x1b[0m' : '\n\x1b[32mClub billing holds against Stripe’s test clocks.\x1b[0m')
