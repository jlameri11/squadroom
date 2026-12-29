// Run: node --env-file=.env.local scripts/test-hiro-00-coach-pro.mjs
//   (needs the app running: npm run dev)
//   By hand, the real Checkout:  STRIPE_E2E=1 node --env-file=.env.local scripts/test-hiro-00-coach-pro.mjs
//
// Coach Pro itself (Joey, 20 Dec 2026; docs/HIRO_BUILD.md, "pro"; 0450):
//
//   "Coaching and development features form Coach Pro, a paid add-on per
//    team (Stripe subscription in test mode, price as a setting, placeholder
//    for now). Locked features show one line and an Add Coach Pro button,
//    never a wall."  And: "be sure this isn't using real money".
//
// Sentence by sentence:
//   1. test mode only — the guard refuses anything but a test key (a made-up
//      live-looking string; Stripe is never called with it);
//   2. a subscription, per team, on Squadroom's own account, the price from
//      the setting — and nothing shared with a club's fees;
//   3. what Stripe says becomes the team's Coach Pro (made-up events);
//   4. the database: on and off, expiry, who may add, who may read;
//   5. the routes refuse the right people, and politely;
//   6. the screen: nothing for a club that added no Coach Pro feature; one
//      line and one button for a team without it; no button for a parent.
//
// The standard run calls Stripe NOT AT ALL (the house policy: test-payments,
// test-pay-now). Section 7 — a real test-mode Checkout paid with Stripe's
// test card, the confirm route, cancel and keep — runs only with
// STRIPE_E2E=1. Demo organisations only; everything is put back.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { resolveBaseUrl } from './_base-url.mjs'
import { signInBoth } from './_auth.mjs'
import { bare } from './_extras.mjs'
import { DEMO_ACADEMY, RAVENS } from './_orgs.mjs'
import { runSql } from './_sql.mjs'
import { lendCoachPro, snapshotCoachPro, restoreCoachPro } from './_coach-pro.mjs'
import {
  NOT_ON_SALE, isTestKey, assertTestKey, priceFromSettings, priceLabel, checkoutParams,
  paidSessionSubscription, subscriptionRecord, eventSubscriptionId,
} from '../lib/coach-pro-rules.ts'

const BASE = await resolveBaseUrl()
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const ref = new URL(URL_).hostname.split('.')[0]
const E2E = process.env.STRIPE_E2E === '1'

const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => {
  console.log(`  \x1b[31m✗\x1b[0m ${m}`)
  process.exitCode = 1
}
const check = (pass, yes, no) => (pass ? ok(yes) : bad(no ?? yes))
const head = (m) => console.log(`\n${m}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const U8 = '00000000-0000-0000-0000-0000000d0008' // Marcus coaches it; the demo parent's child plays in it
const U12 = '00000000-0000-0000-0000-0000000d0012'
const RAVENS_U8 = '00000000-0000-0000-0000-0000000d0099'
const SHOTS = '.shots/hiro'
mkdirSync(SHOTS, { recursive: true })

const people = {}
for (const [who, email] of Object.entries({
  owner: 'head@squadroom-demo.test',
  coach: 'p61400000002@squadroom.invalid',
  parent: 'p61400000011@squadroom.invalid',
  other: 'p61400000091@squadroom.invalid', // owns Ravens FC, another club
})) {
  const s = await signInBoth(admin, email)
  if (!s) throw new Error(`could not sign in ${who}`)
  people[who] = s
}
const cookieOf = (who) => `sb-${ref}-auth-token=base64-${Buffer.from(JSON.stringify(people[who].session)).toString('base64')}`
const api = async (who, path, body, method = 'POST') => {
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(who ? { cookie: cookieOf(who) } : {}) },
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  })
  return { status: r.status, data: await r.json().catch(() => null) }
}
const state = async (who, academy = DEMO_ACADEMY) => (await people[who].client.rpc('coach_pro_state', { p_academy: academy })).data
const rows = async (who, academy = DEMO_ACADEMY) => (await people[who].client.rpc('coach_pro', { p_academy: academy })).data ?? []
const gate = async (team, feature) => {
  const [r] = await runSql(`select app_private.coach_pro_on('${team}') as pro, app_private.pro_feature_on('${team}', '${feature ?? 'match_board'}') as both`)
  return r
}

// What is put back at the end, whatever happens.
const was = { [U8]: await snapshotCoachPro(admin, U8), [U12]: await snapshotCoachPro(admin, U12), [RAVENS_U8]: await snapshotCoachPro(admin, RAVENS_U8) }
const putExtrasBack = await bare(admin, [DEMO_ACADEMY, RAVENS])
const { data: settingRows } = await admin.from('platform_settings').select('key, value').like('key', 'coach_pro_%')
const price = priceFromSettings(settingRows)
let browser = null

try {
  head('1. Test mode only: the guard')
  {
    const live = 'sk_live_x' // made up, and never sent anywhere
    check(isTestKey('sk_test_abc123') && !isTestKey(live) && !isTestKey('rk_live_x') && !isTestKey('rk_test_x') && !isTestKey('') && !isTestKey(undefined) && !isTestKey(null) && !isTestKey('sk_test_'),
      'a test secret key passes; a live key, a restricted key, an empty one and none at all do not')
    let said = null
    try { assertTestKey(live) } catch (e) { said = e.message }
    check(said === NOT_ON_SALE && said === 'Coach Pro is not on sale yet.', `a live-looking key is refused with "${said}"`, `a live-looking key was not refused: ${said}`)
    check(assertTestKey('sk_test_abc123') === 'sk_test_abc123', 'and a test key is handed back as it is')

    // The guard cannot be walked around: one helper makes Stripe for Coach Pro, and every route asks it.
    const routes = readdirSync('app/api/coach-pro')
    const src = Object.fromEntries(routes.map((r) => [r, readFileSync(`app/api/coach-pro/${r}/route.ts`, 'utf8')]))
    const server = readFileSync('lib/coach-pro-server.ts', 'utf8')
    const callers = routes.filter((r) => /stripe\./.test(src[r].replace(/coachProStripe/g, '')))
    check(callers.length >= 4 && callers.every((r) => /const s = coachProStripe\(\)\s*\n\s*(const secret[^\n]*\n\s*)?if \(!s\.stripe/.test(src[r])),
      `every route that talks to Stripe (${callers.join(', ')}) gets its client from coachProStripe() and stops without one`, `a route reaches Stripe some other way: ${callers.join(', ')}`)
    check(routes.every((r) => !/new Stripe\(|STRIPE_SECRET_KEY|stripeOrNull/.test(src[r])) && (server.match(/new Stripe\(/g) ?? []).length === 1 && /if \(!isTestKey\(key\)\) return \{ error: NOT_ON_SALE \}/.test(server),
      'no route makes a Stripe client or reads the key itself; the one place that does checks it is a test key first')
    check(/^cs_test_/.test('cs_test_a1') && /\^cs_test_/.test(src.confirm), 'the confirm route takes a test-mode session id and no other')
  }

  head('2. A subscription per team, on Squadroom’s own account, the price from the setting')
  {
    check(price && Number.isInteger(price.cents) && price.cents >= 100 && price.interval === 'month' && price.currency === 'aud', `the price is a setting: ${price ? priceLabel(price) : 'missing'}`, `the price setting is missing or wrong: ${JSON.stringify(settingRows)}`)
    ok(price?.placeholder ? 'and it is flagged as a PLACEHOLDER until Joey prices it' : 'the price has been set by a platform admin (no longer the placeholder)')
    check(priceFromSettings([]) === null && priceFromSettings([{ key: 'coach_pro_price_cents', value: '1000' }]) === null, 'no setting, or one that is not whole cents: no price, and nothing is sold')
    check(priceLabel({ cents: 1000, interval: 'month' }) === '$10 per team per month' && priceLabel({ cents: 1250, interval: 'month' }) === '$12.50 per team per month', 'a price reads "$10 per team per month"')

    const p = checkoutParams({ price: { cents: 4321, currency: 'aud', interval: 'month', placeholder: true }, teamId: U12, teamName: 'U12', academyId: DEMO_ACADEMY, profileId: people.owner.session.user.id, site: 'http://localhost:3000', email: 'a@b.test' })
    const item = p.line_items[0]
    check(p.mode === 'subscription' && p.line_items.length === 1 && item.quantity === 1 && item.price_data.recurring.interval === 'month', 'Checkout is asked for a subscription: one line, one team, monthly')
    check(item.price_data.unit_amount === 4321 && item.price_data.currency === 'aud', 'for the amount in the setting it was given, to the cent')
    check(p.metadata.kind === 'coach_pro' && p.metadata.team_id === U12 && p.metadata.academy_id === DEMO_ACADEMY && p.metadata.profile_id === people.owner.session.user.id && JSON.stringify(p.subscription_data.metadata) === JSON.stringify(p.metadata),
      'the session and its subscription both carry the club, the team and the buyer')
    check(JSON.stringify(p.payment_method_types) === '["card"]' && p.success_url.includes('/more/coach-pro?session_id={CHECKOUT_SESSION_ID}'), 'cards only, and back to More → Coach Pro with the session’s id')

    // The separate code path: nothing of the clubs' fees in Coach Pro, nothing of Coach Pro in the clubs' fees.
    const mine = ['lib/coach-pro-rules.ts', 'lib/coach-pro-server.ts', 'lib/coach-pro.ts', 'components/coach-pro-lock.tsx', 'app/more/coach-pro/coach-pro-screen.tsx', ...readdirSync('app/api/coach-pro').map((r) => `app/api/coach-pro/${r}/route.ts`)]
    const code = (f) => readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    const crossing = mine.filter((f) => /stripeAccount|lib\/stripe|payment_requests|academy_billing|from\('payments'\)|application_fee/.test(code(f)))
    check(crossing.length === 0, 'Coach Pro’s code names no connected account, no lib/stripe, no payment request, no club billing and no application fee', `Coach Pro's code touches the clubs' fees: ${crossing.join(', ')}`)
    const theirs = ['app/api/payments/checkout/route.ts', 'app/api/payments/webhook/route.ts', 'app/api/payments/entry-fee/route.ts', 'app/api/payments/refund/route.ts', 'lib/stripe/client.ts', 'lib/stripe/billing.ts']
    const leaking = theirs.filter((f) => /coach.pro|coach_pro|platform_settings/i.test(readFileSync(f, 'utf8')))
    check(leaking.length === 0, 'and a family’s checkout, its webhook and the refund route know nothing of Coach Pro: it can never be a line on a club’s invoice', `the clubs' payment code mentions Coach Pro: ${leaking.join(', ')}`)
    const hard = ['components/coach-pro-lock.tsx', 'app/more/coach-pro/coach-pro-screen.tsx', 'lib/coach-pro.ts', 'app/more/more.tsx'].filter((f) => /\$\s?\d/.test(code(f)))
    check(hard.length === 0, 'no price is written into a component: the screens read the setting', `a price is hard-coded in ${hard.join(', ')}`)
  }

  head('3. What Stripe says becomes the team’s Coach Pro (made-up events, no call)')
  {
    const meta = { kind: 'coach_pro', team_id: U12, academy_id: DEMO_ACADEMY, profile_id: people.owner.session.user.id }
    const end = 1798761600 // 1 Jan 2027 UTC
    const sub = (over = {}) => ({ id: 'sub_test_1', status: 'active', livemode: false, cancel_at_period_end: false, customer: 'cus_test_1', metadata: meta, items: { data: [{ current_period_end: end, price: { unit_amount: 1000, currency: 'aud', recurring: { interval: 'month' } } }] }, ...over })
    const a = subscriptionRecord(sub())
    check(a?.status === 'active' && a.team_id === U12 && a.period_end === new Date(end * 1000).toISOString() && a.customer === 'cus_test_1' && a.price_cents === 1000 && a.cancel_at_period_end === false, 'an active subscription: the team, paid to the period’s end, at its price')
    check(subscriptionRecord(sub({ status: 'past_due' }))?.status === 'past_due' && subscriptionRecord(sub({ status: 'unpaid' }))?.status === 'past_due', 'a failed card: past due')
    check(subscriptionRecord(sub({ status: 'canceled' }))?.status === 'cancelled', 'ended at Stripe: cancelled')
    check(subscriptionRecord(sub({ cancel_at_period_end: true }))?.cancel_at_period_end === true && subscriptionRecord(sub({ cancel_at: end }))?.cancel_at_period_end === true, 'told to stop at the end of the month: still active, marked as ending')
    check(subscriptionRecord(sub({ status: 'incomplete' })) === null, 'not yet paid for the first time: nothing is switched on')
    check(subscriptionRecord(sub({ livemode: true })) === null && subscriptionRecord(sub({ metadata: { kind: 'request' } })) === null && subscriptionRecord(sub({ metadata: { kind: 'coach_pro', team_id: 'x' } })) === null,
      'a live-mode subscription, one that is not Coach Pro’s and one with no team are all ignored')
    check(subscriptionRecord({ ...sub(), items: undefined, current_period_end: end })?.period_end === new Date(end * 1000).toISOString(), 'the period’s end is read from the subscription or its item, whichever Stripe’s version sends')

    const ev = (type, object, livemode = false) => ({ type, livemode, data: { object } })
    check(eventSubscriptionId(ev('customer.subscription.updated', sub())) === 'sub_test_1' && eventSubscriptionId(ev('customer.subscription.deleted', sub({ status: 'canceled' }))) === 'sub_test_1', 'customer.subscription.updated and .deleted name their subscription')
    check(eventSubscriptionId(ev('checkout.session.completed', { id: 'cs_test_1', mode: 'subscription', metadata: meta, subscription: 'sub_test_1' })) === 'sub_test_1', 'checkout.session.completed in subscription mode names it')
    check(eventSubscriptionId(ev('checkout.session.completed', { id: 'cs_test_2', mode: 'payment', metadata: { kind: 'request' }, subscription: null })) === null, 'a family’s fee checkout is not Coach Pro’s business: ignored')
    check(eventSubscriptionId(ev('invoice.payment_failed', { id: 'in_1', subscription: 'sub_test_1' })) === 'sub_test_1' && eventSubscriptionId(ev('invoice.payment_failed', { id: 'in_2', parent: { subscription_details: { subscription: 'sub_test_9' } } })) === 'sub_test_9',
      'invoice.payment_failed names it, in the old shape and the new')
    check(eventSubscriptionId(ev('customer.subscription.updated', sub(), true)) === null && eventSubscriptionId(ev('charge.refunded', { id: 'ch_1' })) === null, 'a live-mode event and any other event: ignored')

    const paid = { id: 'cs_test_1', mode: 'subscription', status: 'complete', payment_status: 'paid', livemode: false, metadata: meta, subscription: { id: 'sub_test_1' } }
    check(paidSessionSubscription(paid) === 'sub_test_1', 'a finished, paid Coach Pro session gives its subscription')
    check(paidSessionSubscription({ ...paid, payment_status: 'unpaid' }) === null && paidSessionSubscription({ ...paid, status: 'open' }) === null && paidSessionSubscription({ ...paid, livemode: true }) === null && paidSessionSubscription({ ...paid, mode: 'payment' }) === null,
      'unpaid, unfinished, live-mode or not a subscription: nothing is switched on')
  }

  head('4. The database: on and off, expiry, who may add, who reads')
  {
    const before = await gate(U12)
    check(before.pro === false && before.both === false, 'a team nobody added it for has no Coach Pro')

    // Only a platform admin, or the server, gives it away.
    for (const who of ['owner', 'coach', 'parent']) {
      const { error } = await people[who].client.rpc('comp_coach_pro', { p_team: U12, p_until: null, p_reason: 'suite', p_on: true })
      check(error?.code === '42501', `the club’s ${who} cannot give a team Coach Pro for nothing (refused)`, `the ${who} comped a team: ${error?.message ?? 'no error'}`)
    }
    const { error: recErr } = await people.owner.client.rpc('coach_pro_record', { p_team: U12, p_status: 'active', p_profile: null, p_customer: 'cus_x', p_subscription: 'sub_x', p_session: null, p_period_end: null, p_cancel_at_period_end: false })
    check(Boolean(recErr), 'nor can the owner write a "paid" subscription: only the server does, after Stripe', 'the owner recorded a subscription from a browser')
    const { error: setErr } = await people.owner.client.rpc('set_platform_setting', { p_key: 'coach_pro_price_cents', p_value: 1 })
    check(setErr?.code === '42501', 'and nobody but a platform admin sets the price')
    const direct = await people.owner.client.from('team_coach_pro').select('team_id').limit(1)
    const directH = await people.owner.client.from('team_coach_pro_history').select('id').limit(1)
    check(Boolean(direct.error) && Boolean(directH.error), 'the tables themselves are closed to a browser, the owner’s included')
    const ins = await people.owner.client.from('platform_settings').update({ value: 1 }).eq('key', 'coach_pro_price_cents').select()
    check(Boolean(ins.error) || (ins.data ?? []).length === 0, 'the settings table takes no write from a browser')

    // Comp on (how a suite switches it on).
    const takeBack = await lendCoachPro(admin, U12)
    const on = await gate(U12)
    check(on.pro === true, 'comped through comp_coach_pro: the team has Coach Pro')
    check(on.both === false, 'but a Coach Pro FEATURE is still off there: the club has not added its switch')
    await admin.from('academy_extras').insert({ academy_id: DEMO_ACADEMY, feature: 'match_board' })
    const both = await gate(U12)
    const otherTeam = await gate(U8)
    check(both.both === true, 'the club adds the feature: now pro_feature_on says yes for that team')
    check(otherTeam.pro === false && otherTeam.both === false, 'and still no for the club’s other team: Coach Pro is per team')

    const s = await state('owner')
    const r = (await rows('owner')).find((x) => x.team_id === U12)
    check(s.on.includes(U12) && r?.is_on === true && r.status === 'comped' && r.can_manage === true, 'the owner reads it: on, for that team')
    check(s.price?.cents === price.cents && s.price.interval === price.interval, 'with the price from the setting')
    const ownerTeams = await rows('owner')
    const { data: active } = await admin.from('teams').select('id').eq('academy_id', DEMO_ACADEMY).eq('status', 'active')
    check(ownerTeams.length === active.length, `the owner sees every active team (${ownerTeams.length})`, `the owner sees ${ownerTeams.length} of ${active.length} teams`)

    // The coach: their own team, and only theirs.
    const coachTeams = await rows('coach')
    check(coachTeams.length === 1 && coachTeams[0].team_id === U8, 'a coach sees their own team and no other', `a coach sees: ${coachTeams.map((t) => t.team_name).join(', ')}`)
    const mayCoach = [(await people.coach.client.rpc('may_add_coach_pro', { p_team: U8 })).data, (await people.coach.client.rpc('may_add_coach_pro', { p_team: U12 })).data]
    check(mayCoach[0] === true && mayCoach[1] === false, 'and may add it for that team, not for another coach’s')
    check((await people.owner.client.rpc('may_add_coach_pro', { p_team: U12 })).data === true, 'the owner may add it for any team')

    // The parent: a yes or no, and nothing to manage.
    const ps = await state('parent')
    check((await rows('parent')).length === 0 && ps.teams.length === 0, 'a parent has no team to manage Coach Pro for')
    check(ps.on.includes(U12) && !ps.on.includes(U8), 'a parent can be told whether a team has it (a yes or no), and nothing more')
    check((await people.parent.client.rpc('may_add_coach_pro', { p_team: U8 })).data === false, 'a parent may not add it, their own child’s team included')

    // Another club.
    const os = await state('other')
    check((await rows('other')).length === 0 && os.on.length === 0 && os.teams.length === 0 && os.price === null, 'another club’s owner reads nothing of this club’s Coach Pro')
    check((await people.other.client.rpc('may_add_coach_pro', { p_team: U12 })).data === false, 'and may not add it here')
    const anon = createClient(URL_, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } })
    const strangers = await Promise.all([
      anon.rpc('coach_pro_state', { p_academy: DEMO_ACADEMY }), anon.rpc('coach_pro', { p_academy: DEMO_ACADEMY }), anon.rpc('may_add_coach_pro', { p_team: U12 }),
      anon.rpc('comp_coach_pro', { p_team: U12 }), anon.from('platform_settings').select('key'), anon.from('team_coach_pro').select('team_id'),
    ])
    check(strangers.every((x) => x.error || (Array.isArray(x.data) && x.data.length === 0)), 'a stranger with no account can call none of it')

    // The club's activity log says so, like a feature added.
    const { data: log } = await admin.from('activity_log').select('action, subject_name, detail').eq('subject_id', U12).like('action', 'coach_pro.%').order('at', { ascending: false }).limit(1)
    check(log?.[0]?.action === 'coach_pro.added' && log[0].subject_name === 'U12', 'the club’s activity log has "Coach Pro added for U12"')

    // Expiry.
    await admin.rpc('comp_coach_pro', { p_team: U12, p_until: new Date(Date.now() + 3600e3).toISOString(), p_reason: 'suite: an hour', p_on: true })
    check((await gate(U12)).pro === true, 'comped until an hour from now: on')
    await admin.rpc('comp_coach_pro', { p_team: U12, p_until: new Date(Date.now() - 60e3).toISOString(), p_reason: 'suite: ran out', p_on: true })
    const gone = await gate(U12)
    const gr = (await rows('owner')).find((x) => x.team_id === U12)
    check(gone.pro === false && gone.both === false && gr.is_on === false && !(await state('owner')).on.includes(U12), 'comped until a minute ago: off, by itself, the day it runs out')

    // Comp off.
    await admin.rpc('comp_coach_pro', { p_team: U12, p_until: null, p_reason: 'suite', p_on: true })
    const { data: off } = await admin.rpc('comp_coach_pro', { p_team: U12, p_reason: 'suite: taken back', p_on: false })
    const offRow = (await rows('owner')).find((x) => x.team_id === U12)
    check(off === false && (await gate(U12)).pro === false && offRow.status === 'cancelled', 'a comp taken away: off, and the row says cancelled')
    const { data: hist } = await admin.from('team_coach_pro_history').select('action').eq('team_id', U12).order('id')
    const actions = (hist ?? []).map((h) => h.action)
    check(actions.filter((x) => x === 'comped').length >= 4 && actions.at(-1) === 'comp_ended', `and every step is kept in its history (${actions.length} rows, the last "${actions.at(-1)}")`)

    // What the server records after Stripe (the service role; made-up ids, no Stripe).
    const rec = async (status, o = {}) => (await admin.rpc('coach_pro_record', {
      p_team: U12, p_status: status, p_profile: people.owner.session.user.id, p_customer: 'cus_suite', p_subscription: o.sub ?? 'sub_suite_1', p_session: 'cs_test_suite',
      p_period_end: new Date(Date.now() + (o.days ?? 30) * 864e5).toISOString(), p_cancel_at_period_end: o.ending ?? false, p_price_cents: price.cents, p_currency: 'aud', p_interval: 'month',
    })).data
    const steps = [await rec('active'), await rec('active', { ending: true }), await rec('active'), await rec('active', { days: 60 })]
    check(steps.join(',') === 'added,ending,resumed,renewed' && (await gate(U12)).pro === true, 'a paid subscription recorded: added, set to end, kept, renewed; the team has Coach Pro throughout', `the steps read: ${steps.join(',')}`)
    const refuse = await admin.rpc('comp_coach_pro', { p_team: U12, p_reason: 'suite', p_on: true })
    check(Boolean(refuse.error), 'a team that is paying is not comped over: its subscription is Stripe’s')
    check((await rec('cancelled', { sub: 'sub_suite_OLD' })) === 'stale' && (await gate(U12)).pro === true, 'news that an OLD subscription ended does not switch off the one the team runs on now')
    // Joey's decision (master brief, 22 Dec; 0521): seven days' grace on a failed card, then off.
    check((await rec('past_due')) === 'past_due' && (await gate(U12)).pro === true, 'the card fails: past due, and Coach Pro keeps working for seven days')
    await admin.from('team_coach_pro').update({ past_due_since: new Date(Date.now() - 7.1 * 864e5).toISOString() }).eq('team_id', U12)
    check((await gate(U12)).pro === false, 'seven days after the card failed: Coach Pro is off')
    check((await rec('active', { sub: 'sub_suite_2' })) === 'added' && (await gate(U12)).pro === true, 'a new subscription after that: on again')
    check((await rec('cancelled', { sub: 'sub_suite_2' })) === 'cancelled' && (await gate(U12)).pro === false, 'ended at Stripe: cancelled and off')
    // A paid month that ran out with no word from Stripe: three days' grace, then off.
    await rec('active', { sub: 'sub_suite_3', days: -1 })
    const grace = (await gate(U12)).pro
    await rec('active', { sub: 'sub_suite_3', days: -4 })
    check(grace === true && (await gate(U12)).pro === false, 'a paid month that ended yesterday with no renewal heard yet is still on; four days on, it is off')
    const { data: log2 } = await admin.from('activity_log').select('action').eq('subject_id', U12).like('action', 'coach_pro.%')
    const said = new Set((log2 ?? []).map((l) => l.action))
    check(['coach_pro.added', 'coach_pro.ending', 'coach_pro.resumed', 'coach_pro.past_due', 'coach_pro.cancelled'].every((a) => said.has(a)), 'and the activity log followed each change')

    await takeBack()
    await admin.from('academy_extras').delete().eq('academy_id', DEMO_ACADEMY).eq('feature', 'match_board')
    check((await gate(U12)).pro === false && (await admin.from('team_coach_pro').select('team_id').eq('team_id', U12)).data.length === 0, 'taken back: the demo team is as it was found')
  }

  head('5. The routes refuse the right people, and politely')
  {
    const status = await api(null, '/api/coach-pro/status', null, 'GET')
    const testKey = (process.env.STRIPE_SECRET_KEY ?? '').startsWith('sk_test_')
    check(status.status === 200 && status.data?.available === testKey, `can it be bought here? ${status.data?.available} (a price is set and the key is ${testKey ? 'a test key' : 'not a test key'})`, `status said ${JSON.stringify(status.data)} with a ${testKey ? 'test' : 'non-test'} key`)
    const nobody = await api(null, '/api/coach-pro/checkout', { teamId: U8 })
    check(nobody.status === 401, 'checkout with nobody signed in: 401')
    const parent = await api('parent', '/api/coach-pro/checkout', { teamId: U8 })
    check(parent.status === 403 && /ask your club/i.test(parent.data?.error ?? ''), `a parent is refused by the database’s check: "${parent.data?.error}"`, `a parent got ${parent.status} ${JSON.stringify(parent.data)}`)
    const foreign = await api('other', '/api/coach-pro/checkout', { teamId: U8 })
    const wrongTeam = await api('coach', '/api/coach-pro/checkout', { teamId: U12 })
    check(foreign.status === 403 && wrongTeam.status === 403, 'so are another club’s owner, and a coach asking for a team that is not theirs')
    check((await api('owner', '/api/coach-pro/checkout', { teamId: 'nope' })).status === 400, 'a request without a team: 400')

    // A team that already has it is told so before Stripe is asked anything.
    const takeBack = await lendCoachPro(admin, U8)
    const twice = await api('coach', '/api/coach-pro/checkout', { teamId: U8 })
    check(twice.status === 409 && /already has Coach Pro/.test(twice.data?.error ?? ''), `a team that has it is not sold it twice: "${twice.data?.error}"`, `got ${twice.status} ${JSON.stringify(twice.data)}`)
    const noSub = await api('coach', '/api/coach-pro/cancel', { teamId: U8 })
    check(noSub.status === 409, 'and a comped team has no subscription to cancel: 409')
    await takeBack()
    check((await api('parent', '/api/coach-pro/cancel', { teamId: U8 })).status === 403, 'a parent cannot cancel a team’s Coach Pro either')

    const badConfirm = [await api('owner', '/api/coach-pro/confirm', { sessionId: 'cs_live_abc' }), await api('owner', '/api/coach-pro/confirm', {}), await api(null, '/api/coach-pro/confirm', { sessionId: 'cs_test_abc' })]
    check(badConfirm[0].status === 400 && badConfirm[1].status === 400 && badConfirm[2].status === 401, 'confirm takes a test-mode session id from a signed-in person, and nothing else')

    const hook = await fetch(`${BASE}/api/coach-pro/webhook`, { method: 'POST', body: '{}' })
    const hookSaid = await hook.json().catch(() => null)
    if (hook.status === 503) ok(`the webhook, with no STRIPE_COACH_PRO_WEBHOOK_SECRET on this server, refuses politely: "${hookSaid?.error}"`)
    else check(hook.status === 400, 'the webhook refuses a body with no signature (400)', `the webhook answered ${hook.status} to an unsigned body`)
    check(!/STRIPE_WEBHOOK_SECRET\b/.test(readFileSync('app/api/coach-pro/webhook/route.ts', 'utf8').replace(/STRIPE_COACH_PRO_WEBHOOK_SECRET/g, '')), 'and it never reads the clubs’ webhook secret: its own, or none')
  }

  head('6. The screens (375px)')
  {
    browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
    const pageFor = async (who, theme = 'light') => {
      const ctx = await browser.createBrowserContext()
      const page = await ctx.newPage()
      await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 2 })
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }])
      await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(people[who].session)).toString('base64'), domain: new URL(BASE).hostname, path: '/' })
      await page.evaluateOnNewDocument((o) => { try { localStorage.setItem('squadroom.org', o) } catch {} }, DEMO_ACADEMY)
      return { ctx, page }
    }
    const go = async (page, path, wait) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 60000 }).catch(() => null)
      if (wait) await page.waitForSelector(wait, { timeout: 20000 }).catch(() => null)
      await sleep(600)
    }
    const moreRows = (page) => page.$$eval('[data-more-row]', (as) => as.map((a) => a.dataset.moreRow))
    const requests = (page) => {
      const seen = []
      page.on('request', (r) => { if (/coach_pro|coach-pro/.test(r.url())) seen.push(r.url().replace(/^.*\/(rest\/v1\/rpc|api)\//, '')) })
      return seen
    }

    // The bare club: nothing of Coach Pro anywhere a lean screen already is.
    const o = await pageFor('owner')
    const asked = requests(o.page)
    await go(o.page, '/more', '[data-more-row]')
    const bareRows = await moreRows(o.page)
    check(bareRows.length > 5 && !bareRows.includes('coach_pro'), 'a club that added no Coach Pro feature has no Coach Pro row under More', `More shows: ${bareRows.join(', ')}`)
    await go(o.page, '/', null)
    check(asked.length === 0, 'and Home and More ask the server nothing about Coach Pro', `the bare app asked: ${asked.join(', ')}`)
    const c = await pageFor('coach')
    await go(c.page, '/more', '[data-more-row]')
    check(!(await moreRows(c.page)).includes('coach_pro'), 'nor does a coach there')

    // Add features: the ten, each with its small pill.
    await go(o.page, '/more/features', '[data-extra]')
    const pills = await o.page.$$eval('[data-extra]', (ls) => ls.filter((l) => l.querySelector('[data-pro-pill]')).map((l) => l.dataset.extra))
    const want = ['match_board', 'lineup_planner', 'safety_gates', 'concussion_standdown', 'playbook', 'idp', 'fitness_testing', 'training_load', 'career_record', 'coach_dashboard']
    check(JSON.stringify(pills) === JSON.stringify(want), 'Add features lists the ten Coach Pro features, each marked with a small "Coach Pro" pill', `pills on: ${pills.join(', ')}`)
    const wide = await o.page.evaluate(() => document.documentElement.scrollWidth)
    check(wide <= 375, 'and the list still fits 375px', `Add features is ${wide}px wide`)
    await o.page.$eval('[data-extra="match_board"]', (e) => e.scrollIntoView({ block: 'center' }))
    await o.page.screenshot({ path: `${SHOTS}/00-add-features-light.png` })

    // The owner adds one, by the button. More now has Coach Pro.
    await o.page.$eval('[data-extra="match_board"] button', (b) => b.click())
    await o.page.waitForSelector('[data-extra="match_board"][data-on="1"]', { timeout: 10000 }).catch(() => null)
    await sleep(900)
    const { data: added } = await admin.from('academy_extras').select('feature').eq('academy_id', DEMO_ACADEMY).eq('feature', 'match_board')
    check(added?.length === 1, 'the owner adds Match board with one tap')
    let taps = 0
    await go(o.page, '/more', '[data-more-row="coach_pro"]')
    check((await moreRows(o.page)).includes('coach_pro'), 'and More now has a Coach Pro row for the owner')
    await go(c.page, '/more', '[data-more-row="coach_pro"]')
    check((await moreRows(c.page)).includes('coach_pro'), 'and for the team’s coach')
    const p = await pageFor('parent')
    await go(p.page, '/more', '[data-more-row]')
    check(!(await moreRows(p.page)).includes('coach_pro'), 'but never for a parent')

    // The Coach Pro screen: the lock, in place, for a team without it.
    const lent = await lendCoachPro(admin, U12, { until: new Date(Date.now() + 40 * 864e5).toISOString() })
    await o.page.$eval('[data-more-row="coach_pro"]', (a) => { a.scrollIntoView({ block: 'center' }); a.click() })
    taps++
    await o.page.waitForSelector('[data-coach-pro-lock]', { timeout: 20000 }).catch(() => null)
    await sleep(700)
    const lock = await o.page.$eval(`[data-pro-team="${U8}"] [data-coach-pro-lock]`, (el) => ({
      lines: el.querySelectorAll('p').length, buttons: el.querySelectorAll('button').length, text: el.innerText.replace(/\s+/g, ' ').trim(), height: el.getBoundingClientRect().height,
    })).catch(() => null)
    check(lock && lock.lines === 1 && lock.buttons === 1 && /U8 SPL does not have Coach Pro\./.test(lock.text) && /Add Coach Pro$/.test(lock.text), `a team without it: ONE line and one button ("${lock?.text}")`, `the lock is: ${JSON.stringify(lock)}`)
    const wall = await o.page.evaluate(() => {
      const covering = [...document.querySelectorAll('body *')].filter((e) => { const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return s.position === 'fixed' && r.width >= 370 && r.height >= 600 })
      return { covering: covering.length, tabs: Boolean(document.querySelector('nav[data-tabs]')), others: document.querySelectorAll('[data-pro-team]').length }
    })
    check(lock && lock.height < 120 && wall.covering === 0 && wall.others >= 3, `never a wall: the lock is ${Math.round(lock?.height ?? 0)}px tall, in the team’s own place, with the rest of the screen behind it in reach`, `something covers the screen: ${JSON.stringify(wall)}`)
    const onRow = await o.page.$eval(`[data-pro-team="${U12}"]`, (el) => ({ on: el.dataset.on, text: el.innerText.replace(/\s+/g, ' ').trim() })).catch(() => null)
    check(onRow?.on === '1' && /^U12 On until \d/.test(onRow.text), `a team with it says so and until when ("${onRow?.text}")`, `the on team reads: ${JSON.stringify(onRow)}`)
    const unlocks = await o.page.$$eval('[data-pro-feature]', (ls) => ls.map((l) => l.dataset.proFeature))
    check(JSON.stringify(unlocks) === JSON.stringify(want), 'and the screen lists what Coach Pro unlocks, from the one registry')
    const priceShown = await o.page.$eval('[data-coach-pro-price]', (e) => e.textContent).catch(() => null)
    check(priceShown === priceLabel(price), `the price on the screen is the setting’s: ${priceShown}`, `the screen shows "${priceShown}", the setting is "${priceLabel(price)}"`)
    check((await o.page.evaluate(() => document.documentElement.scrollWidth)) <= 375, 'nothing runs off 375px')
    await o.page.screenshot({ path: `${SHOTS}/00-coach-pro-lock-light.png`, fullPage: true })

    // The sheet: what it is, the price, which team.
    await o.page.$eval(`[data-pro-team="${U8}"] [data-add-coach-pro]`, (b) => { b.scrollIntoView({ block: 'center' }); b.click() })
    taps++
    await o.page.waitForSelector('[data-coach-pro-sheet]', { timeout: 10000 }).catch(() => null)
    await sleep(400)
    const sheet = await o.page.$eval('[data-coach-pro-sheet]', (el) => ({
      lines: el.querySelectorAll('li').length, team: el.querySelector('[data-sheet-team]')?.textContent, price: el.querySelector('[data-sheet-price]')?.textContent, button: el.querySelector('[data-checkout]')?.textContent,
    })).catch(() => null)
    check(sheet && sheet.lines === 3 && sheet.team === 'For U8 SPL' && sheet.price === priceLabel(price) && sheet.button === 'Add Coach Pro', `"Add Coach Pro" opens a sheet: three short lines, ${sheet?.team}, ${sheet?.price}`, `the sheet is: ${JSON.stringify(sheet)}`)
    taps++ // the sheet's own button goes to Stripe Checkout (section 7 presses it)
    check(taps <= 3, `from More to Stripe’s page in ${taps} taps: Coach Pro, Add Coach Pro, Add Coach Pro`)
    await o.page.screenshot({ path: `${SHOTS}/00-coach-pro-sheet-light.png` })
    await o.page.keyboard.press('Escape')

    // Dark.
    const d = await pageFor('owner', 'dark')
    await go(d.page, '/more/coach-pro', '[data-coach-pro-lock]')
    await d.page.screenshot({ path: `${SHOTS}/00-coach-pro-lock-dark.png`, fullPage: true })
    await d.page.$eval(`[data-pro-team="${U8}"] [data-add-coach-pro]`, (b) => { b.scrollIntoView({ block: 'center' }); b.click() })
    await d.page.waitForSelector('[data-coach-pro-sheet]', { timeout: 10000 }).catch(() => null)
    await sleep(400)
    await d.page.screenshot({ path: `${SHOTS}/00-coach-pro-sheet-dark.png` })
    await d.page.keyboard.press('Escape')
    await go(d.page, '/more/features', '[data-extra]')
    await d.page.$eval('[data-extra="match_board"]', (e) => e.scrollIntoView({ block: 'center' }))
    await d.page.screenshot({ path: `${SHOTS}/00-add-features-dark.png` })
    ok(`screenshots: ${SHOTS}/00-coach-pro-lock-{light,dark}.png, 00-coach-pro-sheet-{light,dark}.png, 00-add-features-{light,dark}.png`)

    // The coach: their team only, and may add.
    await go(c.page, '/more/coach-pro', '[data-pro-team]')
    const coachSees = await c.page.$$eval('[data-pro-team]', (ls) => ls.map((l) => l.dataset.proTeam))
    check(coachSees.length === 1 && coachSees[0] === U8 && Boolean(await c.page.$('[data-add-coach-pro]')), 'the coach’s Coach Pro screen has their own team, with the button')

    // The parent: no management, nothing to pay.
    await go(p.page, '/more/coach-pro', '[data-coach-pro-screen]')
    const parentSees = await p.page.evaluate(() => ({
      ask: document.querySelector('[data-coach-pro-ask]')?.textContent ?? null, teams: document.querySelectorAll('[data-pro-team]').length,
      buttons: document.querySelectorAll('[data-add-coach-pro], [data-checkout], [data-pro-change]').length,
    }))
    check(parentSees.teams === 0 && parentSees.buttons === 0 && /Ask your club/.test(parentSees.ask ?? ''), `a parent who finds the address sees no team and no button to pay: "${parentSees.ask}"`, `a parent sees: ${JSON.stringify(parentSees)}`)
    await p.page.screenshot({ path: `${SHOTS}/00-coach-pro-parent-light.png` })

    await lent()
    await admin.from('academy_extras').delete().eq('academy_id', DEMO_ACADEMY).eq('feature', 'match_board')
    await admin.from('activity_log').delete().eq('academy_id', DEMO_ACADEMY).in('action', ['feature.added', 'feature.removed']).eq('subject_name', 'match_board')
    for (const x of [o, c, p, d]) await x.ctx.close()
  }

  head('7. A real test-mode Checkout, paid with Stripe’s test card (by hand)')
  if (!E2E) {
    console.log('  STRIPE_E2E=1 not set: the real Checkout only runs by hand (Stripe test mode, no listener needed); skipped')
  } else if (!isTestKey(process.env.STRIPE_SECRET_KEY)) {
    bad('STRIPE_E2E needs a TEST key (sk_test_…) in .env.local; refusing to go on')
  } else {
    const Stripe = (await import('stripe')).default
    const stripe = new Stripe(assertTestKey(process.env.STRIPE_SECRET_KEY))
    let subscriptionId = null
    try {
      const co = await api('coach', '/api/coach-pro/checkout', { teamId: U8 })
      check(co.status === 200 && String(co.data?.url ?? '').startsWith('https://checkout.stripe.com/') && co.data.amount_cents === price.cents, `the coach’s "Add Coach Pro" opens Stripe Checkout for ${priceLabel(price)}`, `checkout said ${co.status} ${JSON.stringify(co.data).slice(0, 200)}`)
      // Read back with the platform's own key and NO account header: found only if it is on Squadroom's own account.
      const session = await stripe.checkout.sessions.retrieve(co.data.session_id, { expand: ['line_items.data.price'] })
      const li = session.line_items?.data?.[0]
      check(session.livemode === false && session.mode === 'subscription', 'Stripe has it as a TEST-mode session in subscription mode, on Squadroom’s own account')
      check(li?.quantity === 1 && li.price?.unit_amount === price.cents && li.price?.recurring?.interval === price.interval && li.price?.currency === price.currency, 'one team, at the price in the setting, monthly')
      check(session.metadata?.kind === 'coach_pro' && session.metadata.team_id === U8 && session.metadata.academy_id === DEMO_ACADEMY && session.metadata.profile_id === people.coach.session.user.id, 'carrying the club, the team and the buyer')
      check(JSON.stringify(session.payment_method_types) === '["card"]', 'cards only')
      check((await gate(U8)).pro === false, 'opening Checkout switches nothing on')
      const early = await api('coach', '/api/coach-pro/confirm', { sessionId: co.data.session_id })
      check(early.status === 409 && (await gate(U8)).pro === false, `coming back without paying switches nothing on: "${early.data?.error}"`, `an unpaid session confirmed: ${early.status} ${JSON.stringify(early.data)}`)

      // Pay on Stripe's page, as the coach's browser would.
      const ctx = await browser.createBrowserContext()
      const page = await ctx.newPage()
      await page.setViewport({ width: 420, height: 900 })
      await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(people.coach.session)).toString('base64'), domain: new URL(BASE).hostname, path: '/' })
      await page.evaluateOnNewDocument((o) => { try { localStorage.setItem('squadroom.org', o) } catch {} }, DEMO_ACADEMY)
      const paid = await payOnCheckout(page, co.data.url)
      check(paid.ok, 'Stripe’s test card (4242…) pays on Stripe’s page and the browser comes back to More → Coach Pro', `paying did not finish: ${paid.error}`)
      if (paid.ok) {
        await page.waitForSelector('[data-coach-pro-note]', { timeout: 30000 }).catch(() => null)
        const note = await page.$eval('[data-coach-pro-note]', (e) => e.textContent).catch(() => null)
        await page.waitForSelector(`[data-pro-team="${U8}"][data-on="1"]`, { timeout: 20000 }).catch(() => null)
        const row = await page.$eval(`[data-pro-team="${U8}"]`, (el) => ({ on: el.dataset.on, text: el.innerText.replace(/\s+/g, ' ').trim() })).catch(() => null)
        check(note === 'Coach Pro is on.' && row?.on === '1' && /renews/.test(row.text), `with no webhook at all, the return alone switches it on: "${note}" · ${row?.text}`, `after paying the screen says: ${note} · ${JSON.stringify(row)}`)
        await page.screenshot({ path: `${SHOTS}/00-coach-pro-paid-light.png`, fullPage: true })
        const g = await gate(U8)
        const { data: dbRow } = await admin.from('team_coach_pro').select('*').eq('team_id', U8).maybeSingle()
        subscriptionId = dbRow?.stripe_subscription_id ?? null
        check(g.pro === true && dbRow?.status === 'active' && dbRow.source === 'stripe' && dbRow.price_cents === price.cents && dbRow.added_by === people.coach.session.user.id && new Date(dbRow.current_period_end) > new Date(Date.now() + 25 * 864e5),
          'the database has it: active, bought by the coach, paid to a month from now, at the setting’s price', `the row is ${JSON.stringify(dbRow)}`)
        check((await rows('owner')).find((x) => x.team_id === U8)?.is_on === true && (await state('parent')).on.includes(U8), 'the owner sees it on, and a parent’s screen can be told yes')
        const again = await api('coach', '/api/coach-pro/checkout', { teamId: U8 })
        check(again.status === 409, 'a team that is paying is not sold a second subscription')

        const cancel = await api('coach', '/api/coach-pro/cancel', { teamId: U8 })
        const sub1 = await stripe.subscriptions.retrieve(subscriptionId)
        const r1 = (await rows('coach')).find((x) => x.team_id === U8)
        check(cancel.status === 200 && (sub1.cancel_at_period_end === true || sub1.cancel_at) && r1.cancel_at_period_end === true && r1.is_on === true, '"Cancel at the end of the month": Stripe is told to stop at the period’s end, and the team keeps Coach Pro until then')
        const keep = await api('coach', '/api/coach-pro/cancel', { teamId: U8, resume: true })
        const r2 = (await rows('coach')).find((x) => x.team_id === U8)
        check(keep.status === 200 && r2.cancel_at_period_end === false && r2.is_on === true, '"Keep Coach Pro" undoes it')

        // Ended at Stripe, heard the way the webhook hears it: the subscription read back and recorded.
        await stripe.subscriptions.cancel(subscriptionId)
        const ended = subscriptionRecord(await stripe.subscriptions.retrieve(subscriptionId))
        const { data: act } = await admin.rpc('coach_pro_record', { p_team: ended.team_id, p_status: ended.status, p_profile: ended.profile_id, p_customer: ended.customer, p_subscription: ended.subscription, p_session: null, p_period_end: ended.period_end, p_cancel_at_period_end: ended.cancel_at_period_end })
        subscriptionId = null
        check(ended.status === 'cancelled' && act === 'cancelled' && (await gate(U8)).pro === false, 'the subscription ended at Stripe, read back and recorded as the webhook does: cancelled, and Coach Pro is off')
      }
      await ctx.close()
      await stripe.checkout.sessions.expire(co.data.session_id).catch(() => null)
    } finally {
      if (subscriptionId) await stripe.subscriptions.cancel(subscriptionId).catch(() => null)
    }
  }
} catch (e) {
  bad(`the suite stopped: ${e.stack ?? e.message}`)
} finally {
  if (browser) await browser.close().catch(() => null)
  for (const [team, snap] of Object.entries(was)) await restoreCoachPro(admin, team, snap)
  await admin.from('academy_extras').delete().eq('academy_id', DEMO_ACADEMY).eq('feature', 'match_board')
  await putExtrasBack()
}

/** Stripe's hosted page, driven as scripts/simulation/scenarios-stripe.mjs does (the form lives in Stripe's own frame). */
async function payOnCheckout(page, url) {
  await page.goto(url, { waitUntil: 'networkidle2', timeout: 90000 })
  let f = null
  for (let i = 0; i < 120 && !f; i++) {
    for (const fr of page.frames()) {
      if (!/js\.stripe\.com\/v3\/elements-inner/.test(fr.url())) continue
      if (await fr.$('#payment-numberInput').catch(() => null)) { f = fr; break }
    }
    if (!f) await sleep(500)
  }
  if (!f) return { ok: false, error: `no card field in ${page.frames().length} frames after 60 s` }
  const visible = async (sel) => {
    for (const el of await f.$$(sel)) if (await el.evaluate((e) => e.offsetParent !== null || e.getClientRects().length > 0)) return el
    return null
  }
  const type = async (sel, value) => {
    const el = await visible(sel)
    if (!el) return false
    await el.click({ clickCount: 3 }).catch(() => null)
    await el.type(value, { delay: 15 })
    return true
  }
  const EMAIL = 'coach-pro-suite@squadroom.invalid'
  const emailSel = '#linkAuthentication-emailInput, input[type="email"], input[name="email"], input[autocomplete="email"], #email'
  const email = async () => {
    for (let i = 0; i < 3; i++) {
      if (!(await type(emailSel, EMAIL))) return false
      await sleep(400)
      const el = await visible(emailSel)
      if ((el ? await el.evaluate((e) => e.value) : '') === EMAIL) return true
    }
    return false
  }
  await sleep(600)
  await email()
  if (!(await type('#payment-numberInput, input[name="number"], input[autocomplete="cc-number"]', '4242424242424242'))) return { ok: false, error: 'no card number field' }
  await type('#payment-expiryInput, input[name="expiry"], input[autocomplete="cc-exp"]', '1234')
  await type('#payment-cvcInput, input[name="cvc"], input[autocomplete="cc-csc"]', '123')
  await type('#payment-nameInput, input[name="name"], input[autocomplete="cc-name"]', 'Coach Pro Suite')
  const country = await visible('#payment-countryInput, select[name="country"]')
  if (country) await country.select('AU').catch(() => null)
  await type('#payment-postalCodeInput, input[name="postalCode"], input[autocomplete="postal-code"]', '2113')
  const link = await visible('#payment-linkOptInInput, input[name="linkOptIn"], input[name="enableStripePass"]')
  if (link && (await link.evaluate((e) => e.checked))) await link.click()
  const submit = 'button[data-testid="payment-form-submit-button"], button[type="submit"]'
  await f.click(submit)
  for (let i = 0; i < 45; i++) {
    await sleep(2000)
    if (page.url().startsWith(BASE)) return { ok: true }
    const txt = await f.evaluate(() => document.body.innerText).catch(() => '')
    if (/enter your email/i.test(txt)) {
      await email()
      await f.click(submit).catch(() => null)
      continue
    }
    const m = /[^\n]*(declined|try a different card|was not accepted|could not be processed|incorrect|invalid|is incomplete)[^\n]*/i.exec(txt)
    if (m) return { ok: false, error: m[0].trim().slice(0, 200) }
    if (i === 10) await f.click(submit).catch(() => null)
  }
  return { ok: false, error: `still on ${page.url().slice(0, 60)} after 90 s` }
}
