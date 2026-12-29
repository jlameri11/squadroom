// Run, BY HAND (the server started with a made-up billing webhook secret, as scripts/test-billing-stripe.mjs says):
//   STRIPE_E2E=1 BILLING_WEBHOOK_SECRET_UNDER_TEST=whsec_local_suite_only BASE_URL=http://localhost:3103 \
//     node --env-file=.env.local scripts/test-analysis-pro-stripe.mjs
//
// NO DOUBLE PAYING, against Stripe TEST mode (the master brief, 22 Dec 2026:
// "If the club adds Coach Pro later, the parent's subscription ends (pro-rata
// refund on web …)"). A parent's Analysis Pro subscription for a demo child
// lives on a Stripe test clock that began ten days ago, so the parent is ten
// days into a month they paid for. The child's team is then given Coach Pro,
// the billing queue is drained, and Stripe itself is asked what happened:
// a refund of the unused twenty-odd days to the cent, the subscription
// cancelled with no further invoice, the parent told the amount — and the
// child still has Analysis Pro, through the team.
//
// Also the checkout route against Stripe (cards only, one child, nothing
// paid). Without STRIPE_E2E=1 it exits 2. Test keys only; demo child only;
// everything at Stripe hangs off one test clock, deleted at the end.
import { createClient } from '@supabase/supabase-js'
import Stripe from 'stripe'
import { createHmac } from 'node:crypto'
import { signInBoth } from './_auth.mjs'
import { DEMO_ACADEMY } from './_orgs.mjs'
import { runSql } from './_sql.mjs'
import { lendCoachPro } from './_coach-pro.mjs'
import { pilotAnalysisPro, wipeAnalysisPro } from './_analysis-pro.mjs'
import { proRataRefund } from '../lib/analysis-pro/rules.ts'

if (process.env.STRIPE_E2E !== '1') {
  console.log('  STRIPE_E2E is not set — the Analysis Pro refund suite only runs by hand')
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
// A squad and a child of the suite's own (the demo's U8s are lent Coach Pro by other suites on the shared database).
const TAG = 'APE2E'
let U8 = null
let LEO = null
async function removeSquad() {
  const { data: teams } = await admin.from('teams').select('id').eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  for (const t of teams ?? []) {
    await admin.from('team_coach_pro').delete().eq('team_id', t.id)
    await admin.from('billing_jobs').delete().contains('payload', { team_id: t.id })
  }
  const { data: kids } = await admin.from('players').select('id').eq('academy_id', DEMO_ACADEMY).like('full_name', `% ${TAG}`)
  for (const k of kids ?? []) {
    await admin.from('player_guardians').delete().eq('player_id', k.id)
    await admin.from('players').delete().eq('id', k.id)
  }
  for (const t of teams ?? []) await admin.from('teams').delete().eq('id', t.id)
  await admin.from('activity_log').delete().eq('academy_id', DEMO_ACADEMY).or(`subject_name.like.${TAG}%,subject_name.like.% ${TAG}`)
}

{
  const probe = await fetch(`${BASE}/api/billing/webhook`, { method: 'POST', body: '{}' }).catch(() => null)
  if (!probe || probe.status === 503) {
    console.log(`  the server at ${BASE} has no STRIPE_BILLING_WEBHOOK_SECRET (or is not up)`)
    process.exit(2)
  }
}
const parent = await signInBoth(admin, 'p61400000011@squadroom.invalid')
const me = parent.session.user.id
const cookie = `sb-${ref}-auth-token=base64-${Buffer.from(JSON.stringify(parent.session)).toString('base64')}`
const api = async (path, body, headers = { cookie }) => {
  const r = await fetch(`${BASE}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body ?? {}) })
  return { status: r.status, data: await r.json().catch(() => null) }
}
const forLeo = async () => (await runSql(`select app_private.analysis_pro_for('${LEO}') as on_`))[0].on_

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
    const r = await fetch(`${BASE}/api/billing/webhook`, { method: 'POST', headers: { 'stripe-signature': `t=${t},v1=${createHmac('sha256', SECRET).update(`${t}.${body}`).digest('hex')}`, 'content-type': 'application/json' }, body })
    const j = await r.json().catch(() => ({}))
    answers.push(`${e.type}→${r.status}${j.action ? `:${j.action}` : j.ignored ? ':ignored' : ''}`)
    if (r.status !== 200) bad(`the webhook answered ${r.status} to ${e.type}`)
  }
  console.log(`    ${label}: ${mine.length} events  ${answers.join('  ')}`)
}

let endPilot = null
let clock = null
try {
  await wipeAnalysisPro(admin, { profiles: [me], academies: [DEMO_ACADEMY] })
  await removeSquad()
  U8 = (await admin.from('teams').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} squad`, age_group: 'U8' }).select('id').single()).data.id
  LEO = (await admin.from('players').insert({ academy_id: DEMO_ACADEMY, team_id: U8, full_name: `Leo ${TAG}`, dob: '2018-05-05' }).select('id').single()).data.id
  await admin.from('player_guardians').insert({ academy_id: DEMO_ACADEMY, player_id: LEO, profile_id: me })
  endPilot = await pilotAnalysisPro(admin, [DEMO_ACADEMY], { profiles: [me] })

  head('0. The checkout route, against Stripe (nothing is paid)')
  {
    const r = await api('/api/analysis-pro/checkout', { kind: 'player', id: LEO, plan: 'season' })
    const s = r.data?.session_id ? await stripe.checkout.sessions.retrieve(r.data.session_id, { expand: ['line_items'] }) : null
    check(r.status === 200 && s?.livemode === false && s.mode === 'subscription' && s.payment_method_types.length === 1 && s.payment_method_types[0] === 'card', 'the parent is sent to a real, TEST-mode Checkout for a subscription, cards only', `checkout answered ${r.status} ${JSON.stringify(r.data)}`)
    if (s) {
      check(s.line_items.data[0].quantity === 1 && s.line_items.data[0].price.unit_amount === 4800 && s.line_items.data[0].price.recurring.interval === 'year' && s.metadata.kind === 'analysis_pro' && /^[0-9a-f-]{36}$/.test(s.metadata.intent), 'one child, the season’s price for twelve months, carrying the purchase intent')
      check(!JSON.stringify(s).includes('Leo') && !JSON.stringify(s).includes(LEO), 'and Stripe is told no child’s name or id')
      await stripe.checkout.sessions.expire(s.id).catch(() => null)
    }
  }

  head('1. A parent pays for Leo, ten days ago')
  const real = Math.floor(Date.now() / 1000)
  let t0 = real - 10 * DAY
  try {
    clock = await stripe.testHelpers.testClocks.create({ frozen_time: t0, name: `APE2E ${new Date().toISOString()}` })
  } catch (err) {
    console.log(`  (Stripe refused a clock starting in the past: ${err.message}; starting it now — the refund is then the whole payment)`)
    t0 = real
    clock = await stripe.testHelpers.testClocks.create({ frozen_time: t0, name: `APE2E ${new Date().toISOString()}` })
  }
  const { data: intent, error: ie } = await parent.client.rpc('analysis_pro_intent', { p_kind: 'player', p_id: LEO, p_plan: 'month', p_platform: 'web' })
  if (ie) throw new Error(`no intent: ${ie.message}`)
  const customer = await stripe.customers.create({ test_clock: clock.id, name: 'APE2E parent', email: 'ape2e@squadroom-demo.test', payment_method: 'pm_card_visa', invoice_settings: { default_payment_method: 'pm_card_visa' } })
  customerId = customer.id
  const product = await stripe.products.create({ name: 'APE2E Squadroom Analysis Pro' })
  const pm = (await stripe.paymentMethods.list({ customer: customer.id, limit: 1 })).data[0]
  const sub = await stripe.subscriptions.create({
    customer: customer.id, default_payment_method: pm.id,
    metadata: { kind: 'analysis_pro', intent: intent.intent, profile_id: me, plan: 'month' },
    items: [{ price_data: { currency: 'aud', product: product.id, unit_amount: 600, recurring: { interval: 'month' } } }],
  })
  await deliver('paid')
  const { data: ent } = await admin.from('child_analysis_pro').select('*').eq('player_id', LEO).eq('source', 'stripe').maybeSingle()
  check(ent?.status === 'active' && ent.stripe_subscription_id === sub.id && ent.price_cents === 600 && ent.plan === 'month' && ent.buyer_id === me, 'the webhook recorded it from Stripe’s own events: Leo’s entitlement, active, monthly, the parent’s')
  check(await forLeo() === true, 'Leo has Analysis Pro')
  const item = (await stripe.subscriptions.retrieve(sub.id)).items.data[0]

  head('2. Leo’s team gets Coach Pro: refunded pro rata, cancelled, told')
  {
    const takeBack = await lendCoachPro(admin, U8)
    const { data: job } = await admin.from('billing_jobs').select('id, kind').eq('kind', 'end_analysis_pro').contains('payload', { entitlement: ent.id }).is('done_at', null)
    check(job.length === 1, 'the refund is queued the moment the team has Coach Pro')
    const at = Math.floor(Date.now() / 1000)
    const expected = proRataRefund({ paidCents: 600, periodStart: item.current_period_start, periodEnd: item.current_period_end, at })
    const d = await api('/api/billing/drain', {}, { authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` })
    check(d.status === 200 && d.data?.done >= 1 && d.data.failed === 0, 'the server does the queue', `drain answered ${d.status} ${JSON.stringify(d.data)}`)
    const refunds = (await stripe.refunds.list({ limit: 10 })).data.filter((r) => r.metadata?.entitlement === ent.id)
    check(refunds.length === 1 && Math.abs(refunds[0].amount - expected) <= 1 && refunds[0].status !== 'failed', `Stripe holds ONE refund of $${((refunds[0]?.amount ?? 0) / 100).toFixed(2)}: the unused ${Math.round((item.current_period_end - at) / DAY)} days of a $6.00 month (worked out as $${(expected / 100).toFixed(2)})`, `refunds: ${JSON.stringify(refunds.map((r) => r.amount))}, expected ${expected}`)
    const after = await stripe.subscriptions.retrieve(sub.id)
    check(after.status === 'canceled', 'the subscription is cancelled at Stripe: the parent is not charged again')
    const open = await stripe.invoices.list({ subscription: sub.id, status: 'open', limit: 3 })
    check(open.data.length === 0, 'and no final invoice was raised')
    const { data: row } = await admin.from('child_analysis_pro').select('status, refund_cents, ended_reason').eq('id', ent.id).single()
    check(row.status === 'cancelled' && row.refund_cents === refunds[0]?.amount && row.ended_reason === 'team_has_coach_pro', 'the entitlement is ended with the refund recorded')
    const { data: msgs } = await admin.from('notification_queue').select('title, body').eq('profile_id', me).eq('kind', 'analysis_pro')
    const said = msgs.find((m) => /refunded/.test(m.body))
    check(said && said.body.includes(`$${(refunds[0].amount / 100).toFixed(2)}`) && !/Leo/.test(said.body), `the parent is told, with the amount and no child’s name: "${said?.body}"`)
    check(await forLeo() === true, 'and Leo still has Analysis Pro — through the team')
    const again = await api('/api/billing/drain', {}, { authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` })
    const refunds2 = (await stripe.refunds.list({ limit: 10 })).data.filter((r) => r.metadata?.entitlement === ent.id)
    check(again.status === 200 && refunds2.length === 1, 'run again: nothing is refunded twice')
    await deliver('ended')
    check((await admin.from('child_analysis_pro').select('status').eq('id', ent.id).single()).data.status === 'cancelled', 'Stripe’s own “subscription deleted” event agrees and changes nothing')
    await takeBack()
  }
} finally {
  if (clock) await stripe.testHelpers.testClocks.del(clock.id).catch(() => null)
  await removeSquad()
  if (endPilot) await endPilot()
  await wipeAnalysisPro(admin, { profiles: [me], academies: [DEMO_ACADEMY] })
  await admin.from('billing_jobs').delete().in('kind', ['end_analysis_pro', 'cancel_analysis_pro']).not('done_at', 'is', null)
}

console.log(process.exitCode ? '\n\x1b[31mFAILED\x1b[0m' : '\n\x1b[32mNo double paying holds against Stripe.\x1b[0m')
