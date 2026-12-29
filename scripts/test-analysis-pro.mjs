// Run: node --env-file=.env.local scripts/test-analysis-pro.mjs
//   (needs the app running: npm run dev; in a worktree BASE_URL=http://localhost:<port>)
//
// Analysis Pro, two ways to buy (Joey, 20 Dec 2026 and the master brief of
// 22 Dec, AGENT 3 b; 0523):
//
//   "a club buys it per team (that's Coach Pro, free to that team's
//    families), or a parent buys it per child when the team doesn't have it …
//    one entitlement per child shared across all three; restore purchases. If
//    the club adds Coach Pro later, the parent's subscription ends (pro-rata
//    refund on web; told how to cancel on Apple/Google). Paywall is one calm
//    line + Upgrade, never a pop-up."
//
// The four paths the brief names, and what is around them:
//   1. not on sale today: nothing new on any screen, nothing sold;
//   2. THE CLUB PATH: a team with Coach Pro — its families have Analysis Pro
//      free: a child's minutes, goals, assists and cards, and a game's
//      timeline with no other child in it; only that child's guardian;
//   3. THE PARENT WEB PATH: who may buy and for whom, a purchase recorded as
//      Stripe would report it, the grace on a failed card, ending, ended;
//   4. ENTITLEMENT SHARING: the same child from Stripe, Apple or Google is
//      one answer everywhere; a second child takes a second product slot;
//   5. NO DOUBLE PAYING: the team gets Coach Pro — the web subscription is
//      queued for refund and cancellation, the store buyer is told how to
//      cancel, the child loses nothing; the refund is recorded and said;
//   6. the family's own game log, typed and live, for a child whose club is
//      not on Squadroom — theirs alone;
//   7. the routes; 8. the screens at 375px, light and dark.
//
// The standard run calls no shop at all: a purchase is recorded through the
// database's own door, as the server does after it has verified one. (The
// refund's sum, Apple's signature check and Google's answer are proven in
// scripts/test-analysis-pro-rules.mjs; the real Stripe refund by hand in
// scripts/test-analysis-pro-stripe.mjs.) Demo club and demo accounts only;
// Analysis Pro is piloted on the demo club and never put on sale; everything
// is put back.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { resolveBaseUrl } from './_base-url.mjs'
import { signInBoth } from './_auth.mjs'
import { DEMO_ACADEMY, RAVENS, REAL_NRIFA } from './_orgs.mjs'
import { runSql } from './_sql.mjs'
import { lendCoachPro } from './_coach-pro.mjs'
import { analysisProIsOff, pilotAnalysisPro, lendAnalysisPro, recordPurchase, wipeAnalysisPro } from './_analysis-pro.mjs'
import { paywallLine } from '../lib/analysis-pro/rules.ts'

const BASE = await resolveBaseUrl()
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const ref = new URL(URL_).hostname.split('.')[0]

const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => {
  console.log(`  \x1b[31m✗\x1b[0m ${m}`)
  process.exitCode = 1
}
const check = (pass, yes, no) => (pass ? ok(yes) : bad(no ?? yes))
const head = (m) => console.log(`\n${m}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const TAG = 'APTEST'
// A squad and three children of the suite's own, in the demo club, the demo parent the guardian of two of them.
// Not the demo's U8s: other suites on the shared database lend and take back that squad's Coach Pro, and this
// suite's whole subject is what a squad's Coach Pro does to a child's Analysis Pro.
let U8 = null
let LEO = null
let ZOE = null
const SHOTS = '.shots/money'
mkdirSync(SHOTS, { recursive: true })

{
  const { error } = await admin.from('child_analysis_pro').select('id').limit(1)
  if (error) {
    console.log(`  0523 is not applied to this database yet (${error.message}); nothing to test`)
    process.exit(2)
  }
}
const before = await analysisProIsOff(admin)
if (before.live) {
  console.log('  Analysis Pro is ON SALE on this platform: this suite pilots it on a demo club and does not run against that')
  process.exit(2)
}

const people = {}
for (const [who, email] of Object.entries({
  parent: 'p61400000011@squadroom.invalid', // Leo's and Zoe's parent (U8)
  coach: 'p61400000002@squadroom.invalid', // Marcus coaches U8; not their guardian
  owner: 'head@squadroom-demo.test',
  other: 'p61400000091@squadroom.invalid', // owns Ravens FC, another club
})) {
  const s = await signInBoth(admin, email)
  if (!s) throw new Error(`could not sign in ${who}`)
  people[who] = s
}
const idOf = (who) => people[who].session.user.id
const cookieOf = (who) => `sb-${ref}-auth-token=base64-${Buffer.from(JSON.stringify(people[who].session)).toString('base64')}`
const api = async (who, path, body) => {
  const r = await fetch(`${BASE}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(who ? { cookie: cookieOf(who) } : {}) }, body: JSON.stringify(body ?? {}) })
  return { status: r.status, data: await r.json().catch(() => null) }
}
const rpc = (who, fn, args) => people[who].client.rpc(fn, args)
const children = async (who) => (await rpc(who, 'analysis_pro_children')).data
const child = async (who, id) => (await children(who))?.children.find((c) => c.id === id)
const forChild = async (id) => (await runSql(`select app_private.analysis_pro_for('${id}') as on_`))[0].on_
const told = async (who) => ((await admin.from('notification_queue').select('title, body, url').eq('profile_id', idOf(who)).eq('kind', 'analysis_pro')).data ?? [])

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
await removeSquad()
let MATE = null
{
  const { data: team, error } = await admin.from('teams').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} squad`, age_group: 'U8' }).select('id').single()
  if (error) throw new Error(`could not make the squad: ${error.message}`)
  U8 = team.id
  const kid = async (name) => {
    const { data, error: e } = await admin.from('players').insert({ academy_id: DEMO_ACADEMY, team_id: U8, full_name: `${name} ${TAG}`, dob: '2018-05-05' }).select('id, full_name').single()
    if (e) throw new Error(`could not make ${name}: ${e.message}`)
    return data
  }
  LEO = (await kid('Leo')).id
  ZOE = (await kid('Zoe')).id
  MATE = await kid('Max')
  for (const id of [LEO, ZOE]) {
    const { error: e } = await admin.from('player_guardians').insert({ academy_id: DEMO_ACADEMY, player_id: id, profile_id: idOf('parent') })
    if (e) throw new Error(`could not make the parent their guardian: ${e.message}`)
  }
}
const { data: hadBoard } = await admin.from('academy_extras').select('feature').eq('academy_id', DEMO_ACADEMY).eq('feature', 'match_board').maybeSingle()
const PEOPLE = Object.keys(people).map(idOf)
let endPilot = null
let browser = null
let game = null

async function tidy() {
  if (browser) await browser.close().catch(() => null)
  await admin.from('events').delete().eq('academy_id', DEMO_ACADEMY).like('title', `${TAG}%`)
  if (!hadBoard) await admin.from('academy_extras').delete().eq('academy_id', DEMO_ACADEMY).eq('feature', 'match_board')
  if (endPilot) await endPilot()
  await wipeAnalysisPro(admin, { profiles: PEOPLE, academies: [DEMO_ACADEMY] })
  await admin.from('billing_jobs').delete().in('kind', ['end_analysis_pro', 'cancel_analysis_pro', 'cancel_coach_pro']).like('dedupe_key', '%suite%')
  await removeSquad()
}

try {
  await wipeAnalysisPro(admin, { profiles: PEOPLE, academies: [DEMO_ACADEMY] })

  // A played game with what a coach records in the free app, and a few moments (the suite's own row).
  {
    const at = new Date(Date.now() - 3 * 86400000)
    const { data: ev, error } = await admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: U8, type: 'match', title: `${TAG} v Probe FC`, opponent: 'Probe FC', starts_at: at.toISOString(), ends_at: new Date(at.getTime() + 3600000).toISOString(), our_score: 2, their_score: 1 }).select('id').single()
    if (error) throw new Error(`could not make the game: ${error.message}`)
    game = ev.id
    await admin.from('event_player_stats').upsert({ academy_id: DEMO_ACADEMY, event_id: game, player_id: LEO, goals: 1, assists: 0, minutes: 22 }, { onConflict: 'event_id,player_id' })
    await admin.from('event_player_stats').upsert({ academy_id: DEMO_ACADEMY, event_id: game, player_id: MATE.id, goals: 1, assists: 1, minutes: 40 }, { onConflict: 'event_id,player_id' })
    const t = (m) => new Date(at.getTime() + m * 60000).toISOString()
    const rows = [
      { kind: 'kick_off', minute: 0, created_at: t(0) },
      { kind: 'goal_for', minute: 6, player_id: LEO, assist_id: MATE.id, created_at: t(6) },
      { kind: 'yellow', minute: 9, player_id: MATE.id, created_at: t(9) },
      { kind: 'goal_against', minute: 12, created_at: t(12) },
      { kind: 'sub', minute: 15, created_at: t(15), detail: { off: LEO, on: MATE.id } },
      { kind: 'yellow', minute: 18, player_id: LEO, created_at: t(18) },
      { kind: 'goal_for', minute: 30, player_id: MATE.id, created_at: t(30) },
      { kind: 'full_time', minute: 40, created_at: t(40) },
    ]
    for (const r of rows) {
      const { error: e } = await admin.from('event_ticker').insert({ academy_id: DEMO_ACADEMY, event_id: game, created_by: idOf('coach'), detail: {}, ...r })
      if (e) throw new Error(`could not make the game's moments: ${e.message}`)
    }
  }

  // ------------------------------------------------------------------ 1
  head('1. Not on sale today: nothing new, nothing sold')
  {
    const { data: s } = await admin.from('platform_settings').select('key, value').in('key', ['analysis_pro_live', 'analysis_pro_price_placeholder', 'analysis_pro_month_cents', 'analysis_pro_season_cents'])
    const get = (k) => s.find((r) => r.key === k)?.value
    check(get('analysis_pro_live') === false && get('analysis_pro_price_placeholder') === true && get('analysis_pro_month_cents') > 0 && get('analysis_pro_season_cents') > 0, 'analysis_pro_live is false; the monthly and per-season prices are settings, marked placeholders')
    const c = await children('parent')
    check(c.on_sale === false && [LEO, ZOE].every((id) => c.children.some((k) => k.id === id)) && c.children.every((k) => k.pro.refusal === 'Analysis Pro is not on sale yet.'), 'the demo parent’s children are listed, and Analysis Pro is not on sale for any of them')
    const i = await rpc('parent', 'analysis_pro_intent', { p_kind: 'player', p_id: LEO, p_plan: 'month', p_platform: 'web' })
    check(i.error?.message === 'Analysis Pro is not on sale yet.', 'the database will not begin a purchase')
    const { count } = await admin.from('academy_extras').select('academy_id', { count: 'exact', head: true }).eq('feature', 'analysis_pro').in('academy_id', [DEMO_ACADEMY, RAVENS, REAL_NRIFA])
    check(count === 0 && !((await rpc('parent', 'extras_on', { p_academy: DEMO_ACADEMY })).data ?? []).includes('analysis_pro'), 'no marker rides in any club’s features: no screen draws an Analysis Pro row')
    const r = await api('parent', '/api/analysis-pro/checkout', { kind: 'player', id: LEO, plan: 'month' })
    check((r.status === 403 || r.status === 503) && r.data?.error === 'Analysis Pro is not on sale yet.', `the checkout route says "${r.data?.error}"`, `checkout while not on sale answered ${r.status} ${JSON.stringify(r.data)}`)
    const a = (await rpc('parent', 'child_analysis', { p_player: LEO })).data
    check(a && a.on === false && !a.games && !a.season, 'the child’s Analysis Pro screen has the paywall’s answer and none of the numbers')
    check(await forChild(LEO) === false, 'analysis_pro_for(Leo) is false: his team has no Coach Pro and nobody bought it')
  }

  // ------------------------------------------------------------------ 2
  head('2. The club path: the team has Coach Pro, so its families have Analysis Pro free')
  {
    const takeBack = await lendCoachPro(admin, U8)
    check(await forChild(LEO) === true && await forChild(ZOE) === true, 'the U8s get Coach Pro: analysis_pro_for is true for every child in the team')
    const leo = await child('parent', LEO)
    check(leo.pro.on && leo.pro.via === 'team' && leo.pro.refusal !== null && leo.pro.entitlement === null, 'the parent’s screen says it is included, through the team — and offers nothing to buy')
    const a = (await rpc('parent', 'child_analysis', { p_player: LEO })).data
    const g = a.games.find((x) => x.event === game)
    check(a.on === true && g && g.minutes === 22 && g.goals === 1 && g.assists === 0 && g.yellow === 1 && g.red === 0 && g.opponent === 'Probe FC', 'Leo’s game: 22 minutes, a goal, a yellow card — his own numbers from what the club recorded')
    check(a.season.games >= 1 && a.season.minutes >= 22 && a.season.goals >= 1 && a.season.yellow >= 1 && a.career.minutes >= 22 && a.career.goals >= 1, `added up for the season (${a.season.minutes}′, ${a.season.goals} goals) and all time`)
    const z = (await rpc('parent', 'child_analysis', { p_player: ZOE })).data
    check(z.on === true && !z.games.some((x) => x.event === game && (x.minutes || x.goals)), 'his sister, in the same team, has her own (nothing recorded for her in that game)')
    const tl = (await rpc('parent', 'child_game_timeline', { p_event: game, p_player: LEO })).data
    const mine = tl.moments.filter((m) => m.mine).map((m) => `${m.kind}:${m.mine}`)
    check(tl.moments[0].kind === 'kick_off' && tl.moments.at(-1).kind === 'full_time' && mine.includes('goal_for:scored') && mine.includes('yellow:card'), `the game’s timeline for Leo: kick-off to full time, his goal and his card marked (${mine.join(', ')})`)
    check(tl.moments.filter((m) => m.kind === 'yellow').length === 1 && !JSON.stringify(tl).includes(MATE.id) && !JSON.stringify(tl).includes(MATE.full_name.split(' ')[0]), 'a teammate’s card is not in it, and no other child’s name or id is anywhere in the answer')
    check(tl.moments.find((m) => m.kind === 'goal_against')?.theirs === 1 || tl.scores_shown === false, 'the score runs with the goals where the club shows scores')
    check(!JSON.stringify(a).includes(MATE.id), 'nor in the child’s numbers')

    check((await rpc('coach', 'child_analysis', { p_player: LEO })).data === null && (await rpc('other', 'child_analysis', { p_player: LEO })).data === null && (await rpc('owner', 'child_analysis', { p_player: LEO })).data === null,
      'only the child’s own guardian: the coach, the club’s owner and another club’s owner get nothing from the family’s function')
    check((await rpc('other', 'child_game_timeline', { p_event: game, p_player: LEO })).error?.code === '42501' && (await rpc('parent', 'child_game_timeline', { p_event: game, p_player: MATE.id })).error?.code === '42501', 'a stranger cannot read the timeline; nor can a parent read it for somebody else’s child')
    const i = await rpc('parent', 'analysis_pro_intent', { p_kind: 'player', p_id: LEO, p_plan: 'month', p_platform: 'web' })
    check(/already included|not on sale/.test(i.error?.message ?? ''), 'a parent cannot be sold what the club already bought')
    await takeBack()
    check(await forChild(LEO) === false && (await rpc('parent', 'child_analysis', { p_player: LEO })).data.on === false, 'Coach Pro taken away: the families’ Analysis Pro goes with it')
    check((await rpc('parent', 'child_game_timeline', { p_event: game, p_player: LEO })).error?.message === 'Analysis Pro is not on for this child', 'and the timeline says so in one sentence')
  }

  // ------------------------------------------------------------------ 3
  head('3. The parent web path')
  endPilot = await pilotAnalysisPro(admin, [DEMO_ACADEMY], { profiles: PEOPLE })
  let leoEnt = null
  {
    const { data: marked } = await admin.from('academy_extras').select('academy_id').eq('feature', 'analysis_pro')
    check(marked.length === 1 && marked[0].academy_id === DEMO_ACADEMY, 'the pilot: on sale to the demo club’s families and to nobody else (the marker is on that club alone)')
    const c = await children('parent')
    check(c.on_sale === true && c.price.month_cents === 600 && c.price.season_cents === 4800 && c.price.placeholder === true, 'the parent is offered it: monthly or per season, the prices from the settings, flagged placeholders')
    check((await children('other')).on_sale === false, 'another club’s owner is not')
    check([LEO, ZOE].every((id) => c.children.find((k) => k.id === id)?.pro.refusal === null), 'each child can be bought for')

    check((await rpc('coach', 'analysis_pro_intent', { p_kind: 'player', p_id: LEO, p_plan: 'month', p_platform: 'web' })).error?.message === 'Analysis Pro is bought by a child\'s own parent or guardian.'
      && (await rpc('other', 'analysis_pro_intent', { p_kind: 'player', p_id: LEO, p_plan: 'month', p_platform: 'web' })).error?.code === '42501'
      && (await rpc('owner', 'analysis_pro_intent', { p_kind: 'player', p_id: LEO, p_plan: 'month', p_platform: 'web' })).error?.code === '42501',
      'only the child’s own parent or guardian begins a purchase: the coach, the club’s owner and a stranger are refused')
    const i = await rpc('parent', 'analysis_pro_intent', { p_kind: 'player', p_id: LEO, p_plan: 'month', p_platform: 'web' })
    check(!i.error && i.data.intent && i.data.price_cents === 600 && i.data.product_id === null, 'the parent begins one for Leo: an intent, at the setting’s price')
    check((await rpc('parent', 'analysis_pro_record', { p: { intent: i.data.intent, source: 'stripe', status: 'active' } })).error && (await rpc('parent', 'comp_analysis_pro', { p_kind: 'player', p_id: LEO })).error?.code === '42501'
      && (await rpc('parent', 'analysis_pro_ended', { p_entitlement: randomUUID(), p_refund_cents: 1 })).error, 'no browser session gives a child Analysis Pro: recording, comping and ending are the server’s')
    const done = await recordPurchase(admin, i.data.intent, 'stripe')
    leoEnt = done.entitlement
    check(done.action === 'added' && done.double === false && await forChild(LEO) === true && await forChild(ZOE) === false, 'paid (as Stripe would report it): Leo has Analysis Pro; his sister, who was not bought for, does not')
    const leo = await child('parent', LEO)
    check(leo.pro.on && leo.pro.via === 'own' && leo.pro.entitlement.source === 'stripe' && leo.pro.entitlement.mine === true && leo.pro.entitlement.plan === 'month' && leo.pro.refusal === 'This child already has Analysis Pro.', 'the parent’s screen: on, their own, monthly — and not for sale twice')
    const a = (await rpc('parent', 'child_analysis', { p_player: LEO })).data
    check(a.on && a.games.find((x) => x.event === game)?.minutes === 22, 'and it unlocks the same numbers the club path does')
    check((await recordPurchase(admin, i.data.intent, 'stripe')).action === 'same', 'the same news twice changes nothing')

    const pd = await recordPurchase(admin, i.data.intent, 'stripe', { status: 'past_due' })
    check(pd.action === 'past_due' && await forChild(LEO) === true, 'the card fails: seven days’ grace, still on')
    await admin.from('child_analysis_pro').update({ past_due_since: new Date(Date.now() - 7.1 * 86400000).toISOString() }).eq('id', leoEnt)
    check(await forChild(LEO) === false, 'after seven days: off')
    check((await recordPurchase(admin, i.data.intent, 'stripe')).action === 'renewed' && await forChild(LEO) === true, 'paid again: on')
    check((await recordPurchase(admin, i.data.intent, 'stripe', { cancel_at_period_end: true })).action === 'ending' && await forChild(LEO) === true && (await child('parent', LEO)).pro.entitlement.cancel_at_period_end === true, 'cancelled by the parent: “ending”, on until the time paid for runs out')
    check((await recordPurchase(admin, i.data.intent, 'stripe', { status: 'cancelled' })).action === 'cancelled' && await forChild(LEO) === false, 'ended at Stripe: off')
    const again = await rpc('parent', 'analysis_pro_intent', { p_kind: 'player', p_id: LEO, p_plan: 'season', p_platform: 'web' })
    const re = await recordPurchase(admin, again.data.intent, 'stripe', { plan: 'season', subscription: 'sub_suite_ap_second', period_end: new Date(Date.now() + 365 * 86400000).toISOString(), price_cents: 4800 })
    check(re.action === 'added' && re.entitlement === leoEnt && await forChild(LEO) === true && (await child('parent', LEO)).pro.entitlement.plan === 'season', 'bought again, per season: the same child’s one row carries on')
    const { data: hist } = await admin.from('child_analysis_pro_history').select('action').eq('entitlement_id', leoEnt).order('id')
    check(['added', 'past_due', 'renewed', 'ending', 'cancelled'].every((x) => hist.some((h) => h.action === x)), `every change is kept (${hist.map((h) => h.action).join(', ')})`)
  }

  // ------------------------------------------------------------------ 4
  head('4. One entitlement per child, whichever shop')
  let mia = null
  {
    const iz = await rpc('parent', 'analysis_pro_intent', { p_kind: 'player', p_id: ZOE, p_plan: 'month', p_platform: 'apple' })
    check(!iz.error && iz.data.product_id === 'analysis_pro.child1.monthly' && iz.data.base_plan === null, 'on the iPhone, for Zoe: the first child slot’s monthly product')
    const z = await recordPurchase(admin, iz.data.intent, 'apple')
    check(z.action === 'added' && await forChild(ZOE) === true && (await child('parent', ZOE)).pro.entitlement.source === 'apple', 'an Apple purchase (as the server records a verified one): Zoe has Analysis Pro')
    check((await rpc('parent', 'child_analysis', { p_player: ZOE })).data.on === true, 'her screen on the WEB is on: bought on the phone, used everywhere')

    const { data: own } = await rpc('parent', 'add_family_child', { p_first_name: 'Mia', p_team_name: 'Elsewhere FC U10' })
    mia = own
    const im = await rpc('parent', 'analysis_pro_intent', { p_kind: 'own', p_id: mia, p_plan: 'season', p_platform: 'google' })
    check(!im.error && im.data.product_id === 'analysis_pro_child1' && im.data.base_plan === 'season', 'on Android, for a child whose club is not on Squadroom: the first slot’s product, the season base plan')
    const m = await recordPurchase(admin, im.data.intent, 'google', { plan: 'season' })
    const mc = await child('parent', mia)
    check(m.action === 'added' && mc.pro.on && mc.pro.via === 'own' && mc.pro.entitlement.source === 'google' && mc.kind === 'own' && mc.club === null, 'a Google Play purchase: Mia, who is at no club on Squadroom, has Analysis Pro')

    // A second child on the same Apple ID needs the second slot.
    const { data: own2 } = await rpc('parent', 'add_family_child', { p_first_name: 'Sam', p_team_name: null })
    const is2 = await rpc('parent', 'analysis_pro_intent', { p_kind: 'own', p_id: own2, p_plan: 'season', p_platform: 'apple' })
    check(is2.data?.product_id === 'analysis_pro.child2.season', 'a second child bought for on the same Apple ID takes the SECOND slot’s product (a shop holds one subscription a product)')
    const ig2 = await rpc('parent', 'analysis_pro_intent', { p_kind: 'own', p_id: own2, p_plan: 'month', p_platform: 'google' })
    check(ig2.data?.product_id === 'analysis_pro_child2' && ig2.data.base_plan === 'monthly', 'and on Google Play likewise')
    check((await rpc('other', 'analysis_pro_intent', { p_kind: 'own', p_id: mia, p_plan: 'month', p_platform: 'web' })).error?.code === '42501', 'nobody else can buy for a family’s own child')

    // The same child from two shops (two guardians on two phones): recorded, flagged, one answer.
    const il = await admin.from('analysis_pro_intents').insert({ buyer_id: idOf('parent'), player_id: LEO, academy_id: DEMO_ACADEMY, plan: 'month', platform: 'apple', product_id: 'analysis_pro.child3.monthly' }).select('id').single()
    const dbl = await recordPurchase(admin, il.data.id, 'apple', { product_id: 'analysis_pro.child3.monthly', original_id: 'suite_apple_double' })
    check(dbl.action === 'added' && dbl.double === true, 'Leo bought for again on an iPhone while his web subscription runs: recorded, and FLAGGED as paying twice (the route then tells the buyer how to cancel)')
    await admin.from('child_analysis_pro').update({ status: 'cancelled' }).eq('id', leoEnt)
    check(await forChild(LEO) === true, 'with the web one ended, Leo still has Analysis Pro through the Apple one: one helper, any shop')
    await admin.from('child_analysis_pro').delete().eq('player_id', LEO).eq('source', 'apple')
    await admin.from('child_analysis_pro').update({ status: 'active' }).eq('id', leoEnt)

    const takeBack = await lendAnalysisPro(admin, 'player', MATE.id)
    check(await forChild(MATE.id) === true, 'a comp (Joey’s, or a suite’s) is the fourth source and the same answer')
    await takeBack()
    check(await forChild(MATE.id) === false, 'taken back: off')

    // What the board kept is readable for ONE child where its club has the board on (0455's gate, widened).
    if (!hadBoard) await admin.from('academy_extras').insert({ academy_id: DEMO_ACADEMY, feature: 'match_board' })
    const [b] = await runSql(`select app_private.board_readable('${game}', '${LEO}') as leo, app_private.board_readable('${game}', null) as nobody, app_private.board_readable('${game}', '${MATE.id}') as mate, app_private.board_readable('${game}', '${mia}') as stranger`)
    check(b.leo === true && b.nobody === false && b.mate === false && b.stranger === false, 'board_readable: true for the child who has Analysis Pro, false with no child named (0455’s answer, unchanged), false for a teammate without it and for a child not in the team')
    const tl = (await rpc('parent', 'child_game_timeline', { p_event: game, p_player: LEO })).data
    check(tl.moments.some((m) => m.kind === 'sub' && m.mine === 'off') && !JSON.stringify(tl).includes(MATE.id), 'so Leo’s timeline now shows him coming off — and still nobody else')
    if (!hadBoard) await admin.from('academy_extras').delete().eq('academy_id', DEMO_ACADEMY).eq('feature', 'match_board')
    const [b2] = await runSql(`select app_private.board_readable('${game}', '${LEO}') as leo`)
    check(hadBoard || b2.leo === false, 'with the club’s match board switch off there is nothing of the board to read, Analysis Pro or not')
  }

  // ------------------------------------------------------------------ 5
  head('5. No double paying: the team gets Coach Pro')
  {
    // Leo: paid on the web. Zoe: paid on her parent's iPhone. Their team now gets Coach Pro.
    const takeBack = await lendCoachPro(admin, U8)
    const { data: job } = await admin.from('billing_jobs').select('kind, payload, done_at').eq('kind', 'end_analysis_pro').contains('payload', { entitlement: leoEnt })
    check(job.length === 1 && job[0].payload.reason === 'team_has_coach_pro' && job[0].payload.subscription === 'sub_suite_ap_second' && job[0].done_at === null, 'the web subscription is queued to be refunded pro rata and cancelled at Stripe (the server’s job: the database cannot call Stripe)')
    const { data: zoe } = await admin.from('child_analysis_pro').select('id, superseded_at, status').eq('player_id', ZOE).eq('source', 'apple').single()
    const msgs = await told('parent')
    const apple = msgs.find((m) => /cannot cancel a subscription bought in an app/.test(m.body))
    check(zoe.superseded_at && zoe.status === 'active' && apple && /Settings, tap your name, then Subscriptions/.test(apple.body) && apple.url === '/analysis', 'the Apple subscription cannot be cancelled by us: its buyer is told, with exactly where to tap')
    check(msgs.every((m) => !/Leo|Zoe|APTEST/.test(m.title + m.body)) && /your child/i.test(apple.body), 'the message says “your child” and names nobody (it is pushed)')
    check(await forChild(LEO) === true && await forChild(ZOE) === true && (await child('parent', LEO)).pro.via === 'team', 'neither child loses anything: Analysis Pro is theirs through the team from that moment')
    await admin.from('team_coach_pro').update({ updated_at: new Date().toISOString() }).eq('team_id', U8)
    const { count: jobs } = await admin.from('billing_jobs').select('id', { count: 'exact', head: true }).eq('kind', 'end_analysis_pro').contains('payload', { entitlement: leoEnt })
    check(jobs === 1 && (await told('parent')).filter((m) => /cannot cancel/.test(m.body)).length === 1, 'the team’s Coach Pro renewing does not queue it or say it a second time')
    check((await child('parent', ZOE)).pro.entitlement.superseded === true, 'Zoe’s screen carries the same words until the parent cancels in the App Store')

    // The server's last step after Stripe refunded and cancelled (the sum is test-analysis-pro-rules §4; the real call, by hand).
    const { data: ended } = await admin.rpc('analysis_pro_ended', { p_entitlement: leoEnt, p_refund_cents: 3484, p_reason: 'team_has_coach_pro' })
    const { data: row } = await admin.from('child_analysis_pro').select('status, refund_cents, ended_reason').eq('id', leoEnt).single()
    const refund = (await told('parent')).find((m) => /refunded/.test(m.body))
    check(ended === true && row.status === 'cancelled' && row.refund_cents === 3484 && row.ended_reason === 'team_has_coach_pro', 'ended: the entitlement is cancelled with the refund recorded')
    check(refund && /\$34\.84 for the unused time has been refunded to your card/.test(refund.body) && !/Leo/.test(refund.body), `and the parent is told what came back: "${refund?.body}"`)
    const l = await child('parent', LEO)
    check(l.pro.on && l.pro.via === 'team' && l.pro.entitlement.ended_reason === 'team_has_coach_pro' && l.pro.entitlement.refund_cents === 3484, 'the child’s screen: included through the team, and what was refunded')
    await takeBack()
    check(await forChild(LEO) === false && await forChild(ZOE) === true, 'if the club later drops Coach Pro: the refunded web child is off (nobody is paying), the Apple child who kept paying still has it')
  }

  // ------------------------------------------------------------------ 6
  head('6. The family’s own game log: a child whose club is not on Squadroom')
  {
    const p = people.parent.client
    const g1 = await p.rpc('log_family_game', { p_kind: 'own', p_id: mia, p: { opponent: `${TAG} Rovers`, played_on: new Date(Date.now() - 86400000).toISOString().slice(0, 10), minutes: 35, goals: 2, assists: 1, notes: 'Played up front.' } })
    check(!g1.error && g1.data, 'the parent types a game in: opponent, the day, minutes, goals, assists, a note', `log refused: ${g1.error?.message}`)
    const g2 = await p.rpc('log_family_game', { p_kind: 'own', p_id: mia, p: { opponent: `${TAG} United`, played_on: new Date().toISOString().slice(0, 10) } })
    const now = Date.now()
    const tap = (kind, minsAgo, o = {}) => p.rpc('family_game_event', { p_game: g2.data, p_client_id: o.id ?? randomUUID(), p_kind: kind, p_at: new Date(now - minsAgo * 60000).toISOString(), p_period: o.period ?? 1, p_minute: o.minute ?? null, p_mine: o.mine ?? false, p_assist_mine: false, p_detail: o.detail ?? {} })
    const goal = randomUUID()
    const taps = [await tap('kick_off', 50, { detail: { starts: true } }), await tap('goal_for', 40, { mine: true, id: goal }), await tap('goal_for', 40, { mine: true, id: goal }), await tap('sub', 30, { detail: { off: 'child' } }), await tap('goal_against', 20)]
    const live = (await p.rpc('family_game', { p_game: g2.data })).data
    check(taps.every((t) => !t.error) && live.events.length === 4 && live.game.state === 'live', 'and logs another live: kick-off, a goal, off, a goal against — a tap sent twice is one row')
    const wrong = await p.rpc('family_game_undo', { p_game: g2.data, p_client_id: goal })
    const last = live.events.at(-1).id
    const undo = await p.rpc('family_game_undo', { p_game: g2.data, p_client_id: last })
    check(wrong.data === false && undo.data === true && (await p.rpc('family_game', { p_game: g2.data })).data.events.filter((e) => e.undone).length === 1, 'Undo takes back the last tap only, and keeps it')
    await p.rpc('log_family_game', { p_kind: 'own', p_id: mia, p: { id: g2.data, opponent: `${TAG} United`, played_on: new Date().toISOString().slice(0, 10), minutes: 20, goals: 1, assists: 0, our_score: 1, their_score: 0, state: 'finished' } })
    const all = (await p.rpc('family_games_of', { p_kind: 'own', p_id: mia })).data
    check(all.games.length === 2 && all.totals.games === 2 && all.totals.minutes === 55 && all.totals.goals === 3 && all.totals.assists === 1 && all.may_log === true, `Mia’s record: 2 games, ${all.totals.minutes} minutes, ${all.totals.goals} goals, ${all.totals.assists} assist`)

    for (const who of ['coach', 'owner', 'other']) {
      const read = await rpc(who, 'family_games_of', { p_kind: 'own', p_id: mia })
      const one = await rpc(who, 'family_game', { p_game: g1.data })
      const write = await rpc(who, 'log_family_game', { p_kind: 'own', p_id: mia, p: { opponent: 'x', played_on: '2026-12-01' } })
      const del = await rpc(who, 'delete_family_game', { p_game: g1.data })
      const ev = await rpc(who, 'family_game_event', { p_game: g2.data, p_client_id: randomUUID(), p_kind: 'goal_for', p_at: new Date().toISOString() })
      if (read.data !== null || one.data !== null || !write.error || !del.error || !ev.error) bad(`${who} reached the family's own log`)
    }
    ok('visible to that family only: a coach, the club’s owner and another club’s owner read nothing of it and write nothing to it')
    for (const table of ['family_children', 'family_games', 'family_game_events', 'child_analysis_pro', 'child_analysis_pro_history', 'analysis_pro_intents']) {
      const { data, error } = await people.parent.client.from(table).select('*').limit(1)
      if (!error && data?.length) bad(`the parent read ${table} directly`)
    }
    ok('the six tables are closed to every browser, the family’s own included: its functions are the only doors')

    // A club's child too: the parent's own log sits beside the club's numbers.
    const z = await p.rpc('log_family_game', { p_kind: 'player', p_id: ZOE, p: { opponent: `${TAG} Futsal`, played_on: new Date().toISOString().slice(0, 10), minutes: 12, goals: 0, assists: 0 } })
    check(!z.error && (await p.rpc('family_games_of', { p_kind: 'player', p_id: ZOE })).data.games.length === 1, 'the same log for a child who IS at a club on Squadroom (a futsal game the club knows nothing about)')
    check((await p.rpc('log_family_game', { p_kind: 'player', p_id: MATE.id, p: { opponent: 'x', played_on: '2026-12-01' } })).error?.code === '42501', 'never for somebody else’s child')

    // Without Analysis Pro: no new logging, but what was logged is still theirs to read.
    await admin.from('child_analysis_pro').update({ status: 'expired' }).eq('family_child_id', mia)
    const after = (await p.rpc('family_games_of', { p_kind: 'own', p_id: mia })).data
    check(after.may_log === false && after.games.length === 2 && (await p.rpc('log_family_game', { p_kind: 'own', p_id: mia, p: { opponent: 'x', played_on: '2026-12-01' } })).error?.message === 'Analysis Pro is not on for this child', 'Analysis Pro lapsed: no new game is logged (one sentence), and the games already logged are still there to read')
    await admin.from('child_analysis_pro').update({ status: 'active' }).eq('family_child_id', mia)
    check((await p.rpc('remove_family_child', { p_child: mia })).error?.message === 'Cancel Analysis Pro for this child first, so you are not charged again.', 'a child with a running subscription is not removed until it is cancelled (so nobody pays for a child who is gone)')
  }

  // ------------------------------------------------------------------ 7
  head('7. The routes')
  {
    for (const [path, body] of [['checkout', { kind: 'player', id: LEO, plan: 'month' }], ['confirm', { sessionId: 'cs_test_x' }], ['cancel', { entitlementId: leoEnt }], ['restore', {}]]) {
      const r = await api(null, `/api/analysis-pro/${path}`, body)
      if (r.status !== 401 && r.status !== 503) bad(`/api/analysis-pro/${path} with no session answered ${r.status}`)
    }
    ok('checkout, confirm, cancel and restore refuse a stranger')
    const noKey = (await api(null, '/api/analysis-pro/checkout', { kind: 'player', id: LEO })).status === 503
    if (noKey) ok('this server has no Stripe TEST key: every route says “not on sale yet”')
    else {
      const c1 = await api('coach', '/api/analysis-pro/checkout', { kind: 'player', id: LEO, plan: 'month' })
      check(c1.status === 403 && c1.data?.error === 'Analysis Pro is bought by a child\'s own parent or guardian.', 'a coach is told a child’s own parent buys it, and is offered nothing')
      const c2 = await api('parent', '/api/analysis-pro/checkout', { kind: 'player', id: ZOE, plan: 'month' })
      check(c2.status === 403 && c2.data?.error === 'This child already has Analysis Pro.', 'a parent is not sold a second Analysis Pro for a child who has one')
      const c3 = await api('parent', '/api/analysis-pro/checkout', { kind: 'cat', id: LEO })
      const c4 = await api('parent', '/api/analysis-pro/confirm', { sessionId: 'cs_live_abc' })
      check(c3.status === 400 && c4.status === 400, 'a bad kind, and a session that is not a test session, are refused before Stripe is asked anything')
    }
    const { data: zoe } = await admin.from('child_analysis_pro').select('id').eq('player_id', ZOE).eq('source', 'apple').single()
    const x1 = await api('other', '/api/analysis-pro/cancel', { entitlementId: zoe.id })
    const x2 = await api('parent', '/api/analysis-pro/cancel', { entitlementId: zoe.id })
    check(x1.status === 404 && x2.status === 409 && /bought in the app/.test(x2.data?.error ?? '') && /Subscriptions/.test(x2.data?.how ?? ''), 'cancel: only the buyer; and a store subscription answers with where to cancel it (we cannot)')
    const rs = await api('parent', '/api/analysis-pro/restore', {})
    check(rs.status === 200 && rs.data?.ok === true && Array.isArray(rs.data.notes), 'Restore purchases answers the signed-in parent')
    const rs2 = await api('parent', '/api/analysis-pro/restore', { transactions: [{ transaction: 'a.b.c' }], tokens: ['x'.repeat(40)] })
    check(rs2.status === 200 && rs2.data.restored === 0 && rs2.data.notes.length === 2 && /Apple purchases are not set up yet/.test(rs2.data.notes.join(' ')) && /Google Play purchases are not set up yet/.test(rs2.data.notes.join(' ')), 'handed store receipts while the stores are not set up: nothing is restored and it says so')
    const a1 = await api('parent', '/api/analysis-pro/apple/verify', { signedTransaction: 'a.b.c' })
    const a2 = await api(null, '/api/analysis-pro/apple/notifications', { signedPayload: 'a.b.c' })
    const g1 = await api('parent', '/api/analysis-pro/google/verify', { purchaseToken: 'x'.repeat(40) })
    const g2 = await api(null, '/api/analysis-pro/google/rtdn?token=guess', { message: { data: 'e30=' } })
    check([a1, a2].every((r) => r.status === 503 && r.data?.error === 'Apple purchases are not set up yet.') && [g1, g2].every((r) => r.status === 503 && r.data?.error === 'Google Play purchases are not set up yet.'),
      'Apple’s and Google’s four routes refuse politely: their keys are not set, and nothing is recorded', `answers: ${[a1, a2, g1, g2].map((r) => `${r.status} ${r.data?.error}`).join(' | ')}`)
  }

  // ------------------------------------------------------------------ 8
  head('8. The screens (375px)')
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
      // Another suite may strip the demo club's features while it looks at the bare club; the marker rides there.
      await admin.rpc('analysis_pro_refresh_markers')
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 60000 }).catch(() => null)
      if (wait) await page.waitForSelector(wait, { timeout: 20000 }).catch(() => null)
      await sleep(700)
    }
    const text = (page, sel) => page.$eval(sel, (e) => e.textContent).catch(() => null)
    const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
    const tapOn = (page, sel) => page.$eval(sel, (e) => { e.scrollIntoView({ block: 'center' }); e.click() })
    const both = async (path, wait, name, prepare) => {
      for (const theme of ['light', 'dark']) {
        const { ctx, page } = await pageFor('parent', theme)
        await go(page, path, wait)
        if (prepare) await prepare(page)
        if (!(await fits(page))) bad(`${name} (${theme}) is wider than 375px`)
        await page.screenshot({ path: `${SHOTS}/${name}-${theme}.png`, fullPage: true })
        await ctx.close()
      }
    }

    // Leo: no Analysis Pro now (refunded, Coach Pro gone) -> the paywall. Zoe: on (Apple). Mia: on (Google), with her log.
    const { ctx, page } = await pageFor('parent')
    await go(page, '/more', '[data-more-row="analysis_pro"]')
    const rows = await page.$$eval('[data-more-row]', (as) => as.map((a) => a.dataset.moreRow))
    check(rows.includes('analysis_pro'), 'More: an “Analysis Pro” row for a family in the pilot (from the marker: no new request)')
    await go(page, '/analysis', '[data-analysis-hub]')
    const hub = await text(page, '[data-analysis-hub]')
    check(/Leo/.test(hub) && /Zoe/.test(hub) && /Mia/.test(hub) && /Elsewhere FC U10/.test(hub) && /Restore purchases/.test(hub) && /Placeholder price/i.test(hub) && /Everything else in Squadroom stays free for families/.test(hub),
      'the hub: the family’s children (the club’s and their own), Restore purchases, the price flagged a placeholder, and “everything else stays free”')
    await go(page, `/analysis/player/${LEO}`, '[data-child-analysis]')
    const locked = await text(page, '[data-child-analysis]')
    const lines = await page.$$eval('[data-analysis-pro-line]', (l) => l.map((e) => e.textContent))
    check(lines.length === 1 && lines[0].startsWith(paywallLine('Leo')), `the paywall is ONE calm line: "${lines[0]?.slice(0, 80)}…"`)
    const buttons = await page.$$eval('[data-upgrade-button]', (b) => b.map((e) => e.textContent.trim()))
    check(buttons.length === 1 && buttons[0] === 'Upgrade' && /\$6 a month/.test(locked) && /\$48 a season/.test(locked) && /Cancel any time/.test(locked), 'and one Upgrade button, with monthly or per season from the settings')
    const overlays = await page.evaluate(() => [...document.querySelectorAll('[role=dialog], dialog[open], [aria-modal=true]')].length)
    check(overlays === 0 && !(await page.$('[data-season-totals]')) && !(await page.$('[data-club-games]')), 'never a pop-up; the numbers are simply not there')
    check(/Your subscription ended when the team got Coach Pro, and \$34\.84 for the unused time was refunded/.test(locked), 'the refund that was made is still said on the child’s screen')
    await ctx.close()
    await both(`/analysis/player/${LEO}`, '[data-child-analysis]', 'analysis-paywall')
    await both('/analysis', '[data-analysis-hub]', 'analysis-hub')

    {
      const z = await pageFor('parent')
      await go(z.page, `/analysis/player/${ZOE}`, '[data-child-analysis]')
      const t = await text(z.page, '[data-child-analysis]')
      check(/Analysis Pro is on/.test(t) && /through the App Store/.test(t) && /To cancel: On your iPhone open Settings/.test(t) && !(await z.page.$('[data-pro-change]')), 'a child bought for on the iPhone, seen on the web: on, renewing through the App Store, with how to cancel there (no Cancel button we could not honour)')
      check(Boolean(await z.page.$('[data-season-totals]')) && !(await z.page.$('[data-analysis-pro-line]')), 'her numbers are shown and there is no paywall line')
      await z.ctx.close()
    }
    // The club path on the screen: Coach Pro on, Leo's numbers and his timeline.
    const takeBack = await lendCoachPro(admin, U8)
    await both(`/analysis/player/${LEO}`, '[data-season-totals]', 'analysis-child-club', async (p) => {
      await tapOn(p, `[data-club-game="${game}"]`).catch(() => null)
      await p.waitForSelector('[data-timeline] [data-moment]', { timeout: 15000 }).catch(() => null)
      await sleep(300)
    })
    {
      const c = await pageFor('parent')
      await go(c.page, `/analysis/player/${LEO}`, '[data-season-totals]')
      const t = await text(c.page, '[data-child-analysis]')
      check(/Included\./.test(t) && /has Coach Pro, so Analysis Pro is free for Leo/.test(t) && !(await c.page.$('[data-upgrade]')) && !(await c.page.$('[data-analysis-pro-line]')), 'the club path: “Included … free for Leo”, no price, no Upgrade')
      await tapOn(c.page, `[data-club-game="${game}"]`)
      await c.page.waitForSelector('[data-timeline] [data-moment]', { timeout: 15000 }).catch(() => null)
      const tl = await text(c.page, '[data-timeline]')
      check(/Leo scored/.test(tl ?? '') && /Yellow card for Leo/.test(tl ?? '') && !new RegExp(MATE.full_name.split(' ')[0]).test(tl ?? ''), 'his game’s timeline: “Leo scored”, his card — and no teammate named')
      const mins = await c.page.$eval('[data-total="minutes"]', (e) => Number(e.textContent)).catch(() => -1)
      check(mins >= 22, `this season’s minutes on the tile (${mins})`)
      await c.ctx.close()
    }
    await takeBack()

    // The family's own log, and the live logger, for a child whose club is not on Squadroom.
    await both(`/analysis/own/${mia}`, '[data-family-games]', 'analysis-own-child')
    {
      const m = await pageFor('parent')
      await go(m.page, `/analysis/own/${mia}`, '[data-log-a-game]')
      const t = await text(m.page, '[data-child-analysis]')
      check(/APTEST Rovers/.test(t) && /35′/.test(t) && /through Google Play/.test(t) && !(await m.page.$('[data-season-totals]')), 'Mia’s screen: her own logged games and totals; no club numbers (there is no club)')
      await tapOn(m.page, '[data-log-a-game]')
      await m.page.waitForSelector('[data-game-opponent]', { timeout: 10000 })
      await m.page.type('[data-game-opponent]', `${TAG} Live FC`)
      await tapOn(m.page, '[data-game-live]')
      await m.page.waitForSelector('[data-sideline]', { timeout: 30000 }).catch(() => null)
      await sleep(500)
      check(/\/analysis\/log\//.test(m.page.url()) && (await text(m.page, '[data-sideline-period]')) === 'Not started', 'Log a game → Log it live: the sideline screen, not started (three taps from her screen)')
      await tapOn(m.page, '[data-kick-off]')
      await m.page.waitForSelector('[data-kick-starts]', { timeout: 5000 })
      await tapOn(m.page, '[data-kick-starts]')
      await m.page.waitForSelector('[data-goal-us]', { timeout: 10000 })
      await tapOn(m.page, '[data-goal-us]')
      await m.page.waitForSelector('[data-goal-mine]', { timeout: 5000 })
      await tapOn(m.page, '[data-goal-mine]')
      await sleep(400)
      await tapOn(m.page, '[data-goal-them]')
      await sleep(1500)
      const score = await text(m.page, '[data-sideline-score]')
      const kid = await text(m.page, '[data-sideline-child]')
      check(score === '1–1' && /On the field/.test(kid) && /1G/.test(kid), `kick-off (starting), a goal of hers, a goal against: ${score}, on the field, 1G`)
      await m.page.screenshot({ path: `${SHOTS}/analysis-sideline-light.png`, fullPage: true })
      await tapOn(m.page, '[data-undo]')
      await sleep(800)
      check((await text(m.page, '[data-sideline-score]')) === '1–0', 'Undo takes the last tap back')
      await m.page.reload({ waitUntil: 'networkidle2' })
      await m.page.waitForSelector('[data-sideline-score]', { timeout: 20000 }).catch(() => null)
      await sleep(800)
      check((await text(m.page, '[data-sideline-score]')) === '1–0' && (await m.page.$eval('[data-sideline]', (e) => e.dataset.phase)) === 'running', 'a reload mid-game keeps the score and the clock running (worked out from the taps’ own times)')
      await tapOn(m.page, '[data-full-time]')
      await m.page.waitForSelector('[data-family-games]', { timeout: 30000 }).catch(() => null)
      await sleep(600)
      const back = await text(m.page, '[data-family-games]')
      check(new RegExp(`${TAG} Live FC · 1–0`).test(back ?? '') && /1G/.test(back ?? ''), 'Full time: back on her screen with the game saved — 1–0, her goal')
      await m.ctx.close()
      const d = await pageFor('parent', 'dark')
      const { data: liveGame } = await admin.from('family_games').select('id').eq('owner_id', idOf('parent')).like('opponent', `${TAG} United`).single()
      await go(d.page, `/analysis/log/${liveGame.id}`, '[data-sideline]')
      await d.page.screenshot({ path: `${SHOTS}/analysis-sideline-dark.png`, fullPage: true })
      await d.ctx.close()
    }
    {
      const c = await pageFor('coach')
      await go(c.page, `/analysis/player/${LEO}`, '[data-analysis-not-yours], [data-child-analysis]')
      check(/not a child of yours/.test((await text(c.page, '[data-analysis-not-yours]')) ?? ''), 'a coach who types a child’s Analysis Pro address is told it is not their child')
      await c.ctx.close()
    }
  }
} finally {
  await tidy()
}

head('9. Left as found')
{
  const after = await analysisProIsOff(admin)
  check(after.live === false && JSON.stringify(after.pilot.sort()) === JSON.stringify(before.pilot.sort()), 'Analysis Pro is not on sale and the pilot is as it was')
  const { count: ents } = await admin.from('child_analysis_pro').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY)
  const { count: kids } = await admin.from('family_children').select('id', { count: 'exact', head: true }).in('owner_id', PEOPLE)
  const { count: games } = await admin.from('family_games').select('id', { count: 'exact', head: true }).in('owner_id', PEOPLE)
  const { count: evs } = await admin.from('events').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).like('title', `${TAG}%`)
  const { count: markers } = await admin.from('academy_extras').select('academy_id', { count: 'exact', head: true }).eq('feature', 'analysis_pro').eq('academy_id', DEMO_ACADEMY)
  const { count: notes } = await admin.from('notification_queue').select('id', { count: 'exact', head: true }).in('profile_id', PEOPLE).eq('kind', 'analysis_pro')
  check(ents === 0 && kids === 0 && games === 0 && evs === 0 && markers === 0 && notes === 0, 'no entitlement, own child, logged game, test game, marker or message is left', `entitlements ${ents} own children ${kids} games ${games} events ${evs} markers ${markers} messages ${notes}`)
  const { count: squads } = await admin.from('teams').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  const { count: kids2 } = await admin.from('players').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).like('full_name', `% ${TAG}`)
  const { count: rooms } = await admin.from('channels').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  check(squads === 0 && kids2 === 0 && rooms === 0, 'the suite’s squad, its three children and its chat are gone', `squads ${squads} children ${kids2} chats ${rooms}`)
}

console.log(process.exitCode ? '\n\x1b[31mFAILED\x1b[0m' : '\n\x1b[32mAnalysis Pro: the club’s way and the parent’s way, one entitlement a child.\x1b[0m')
