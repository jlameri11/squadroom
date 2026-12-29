// Run: node --env-file=.env.local scripts/test-coach-pro-grace.mjs
//   (needs the app running: npm run dev)
//   By hand, against Stripe test mode:  STRIPE_E2E=1 node --env-file=.env.local scripts/test-coach-pro-grace.mjs
//
// Joey, 30 Dec 2026: "Coach Pro: 7-day grace on a failed card, cancel a
// deleted team's subscription." (0521, 0608)
//
//   1. the words and the card-update session, as plain functions;
//   2. a card fails: Coach Pro stays on, and the people who manage it read
//      one line with the date it stops — a parent and another team's coach
//      read nothing of it;
//   3. day 8 with NO webhook: off, by the stored day alone;
//   4. paid on day 3: the notice is gone and it stays on;
//   5. a second failure later starts a new seven days;
//   6. the screen at 375px;
//   7. a team with a subscription ends or is deleted: the cancellation is
//      asked for exactly once, survives a failed try, and is safe to run
//      twice; a team without one asks for nothing;
//   8. (by hand) all of it against Stripe TEST mode on a test clock: a real
//      subscription whose renewal really fails, really recovers, and is
//      really cancelled when its team is deleted.
//
// WHAT IS STUBBED in the standard run: Stripe's word. Sections 2–7 record
// what Stripe would say through the server's own function
// (`coach_pro_record`, the service role) with made-up subscription ids, and
// move the ONE stored day the gate reads (scripts/_coach-pro.mjs
// `failedDaysAgo`) instead of waiting a week. Section 7 goes through the
// real route, which asks Stripe test mode to cancel an id that does not
// exist — Stripe answers "no such subscription", which the job counts as
// already cancelled. Nothing is created at Stripe and nothing is charged.
// The webhook's HTTP endpoint is not called here (its rules are section 3 of
// test-hiro-00-coach-pro; its secret belongs to the deployed site).
//
// A squad of the suite's own in the Demo Academy; everything is removed.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
import { resolveBaseUrl } from './_base-url.mjs'
import { signInBoth } from './_auth.mjs'
import { DEMO_ACADEMY } from './_orgs.mjs'
import { runSql } from './_sql.mjs'
import { recordCoachPro, failedDaysAgo, cancelRequests } from './_coach-pro.mjs'
import {
  GRACE_DAYS, failedCardLine, cardUpdateParams, finishedCardSession, paidSessionSubscription, subscriptionRecord, isTestKey, assertTestKey,
} from '../lib/coach-pro-rules.ts'

const BASE = await resolveBaseUrl()
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const ref = new URL(URL_).hostname.split('.')[0]
const E2E = process.env.STRIPE_E2E === '1'
const TAG = 'CPGRACE'
const SHOTS = '.shots/coach-pro'
mkdirSync(SHOTS, { recursive: true })

let passed = 0
const ok = (m) => { passed++; console.log(`  \x1b[32m✓\x1b[0m ${m}`) }
const bad = (m) => { console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }
const check = (pass, yes, no) => (pass ? ok(yes) : bad(no ? `${yes} — ${no}` : yes))
const head = (m) => console.log(`\n${m}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const DAY = 864e5

const people = {}
for (const [who, email] of Object.entries({
  owner: 'head@squadroom-demo.test',
  coach: 'p61400000002@squadroom.invalid', // coaches the demo's U8, not the suite's squad
  parent: 'p61400000011@squadroom.invalid',
})) {
  const s = await signInBoth(admin, email)
  if (!s) throw new Error(`could not sign in ${who}`)
  people[who] = s
}
const cookieOf = (who) => `sb-${ref}-auth-token=base64-${Buffer.from(JSON.stringify(people[who].session)).toString('base64')}`
const api = async (who, path, body) => {
  const r = await fetch(`${BASE}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(who ? { cookie: cookieOf(who) } : {}) }, body: JSON.stringify(body ?? {}) })
  return { status: r.status, data: await r.json().catch(() => null) }
}
const state = async (who) => (await people[who].client.rpc('coach_pro_state', { p_academy: DEMO_ACADEMY })).data
const mine = async (who, team) => (await state(who)).teams.find((t) => t.team_id === team) ?? null
const gate = async (team) => (await runSql(`select app_private.coach_pro_on('${team}') as pro, app_private.coach_pro_stops_at('${team}') as stops`))[0]
const rowOf = async (team) => (await admin.from('team_coach_pro').select('*').eq('team_id', team).maybeSingle()).data
const squad = async (name) => (await admin.from('teams').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} ${name}`, age_group: 'U9' }).select('id, name').single()).data

async function tidy() {
  const { data: teams } = await admin.from('teams').select('id').eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  for (const t of teams ?? []) {
    // The row first, as cancelled, so removing the suite's own squad asks Stripe for nothing.
    await admin.from('team_coach_pro').update({ status: 'cancelled' }).eq('team_id', t.id)
    await admin.from('team_coach_pro').delete().eq('team_id', t.id)
    await admin.from('team_coach_pro_history').delete().eq('team_id', t.id)
    await admin.from('teams').delete().eq('id', t.id)
  }
  await admin.from('billing_jobs').delete().like('payload->>subscription', 'sub_cpgrace_%')
  await admin.from('activity_log').delete().eq('academy_id', DEMO_ACADEMY).like('subject_name', `${TAG}%`)
}

await tidy()
let browser = null
let stripe = null
let clock = null
const made = []

try {
  head('1. The words, and the card-update session (no database, no Stripe)')
  {
    const day = (iso) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Australia/Sydney' })
    const now = Date.parse('2027-01-10T02:00:00Z')
    const during = failedCardLine({ teamName: 'U9 Blue', stopsAt: '2027-01-14T02:00:00Z', now }, day)
    const after = failedCardLine({ teamName: 'U9 Blue', stopsAt: '2027-01-09T02:00:00Z', now }, day)
    check(GRACE_DAYS === 7, 'the grace is seven days')
    check(during === 'U9 Blue: the card failed. Coach Pro stops on 14 Jan 2027 unless it is paid.', 'during the grace: one plain line, the card failed and the date Coach Pro stops', during)
    check(after === 'U9 Blue: the card failed and Coach Pro stopped on 9 Jan 2027.', 'after it: the same line says it stopped, and when', after)
    check(!/[—–!]/.test(during + after) && failedCardLine({ teamName: 'U9', stopsAt: null }, day) === 'U9: the card failed.', 'no date is made up when none is stored')
    const p = cardUpdateParams({ teamId: '00000000-0000-0000-0000-0000000d0008', academyId: DEMO_ACADEMY, profileId: '00000000-0000-0000-0000-0000000000b1', customer: 'cus_x', site: 'https://example.test' })
    check(p.mode === 'setup' && JSON.stringify(p.payment_method_types) === '["card"]' && p.customer === 'cus_x' && !('line_items' in p) && !('subscription_data' in p), '"Update card" is a session that only collects a card: nothing is sold and nothing is charged by it')
    check(p.metadata.kind === 'coach_pro' && p.metadata.purpose === 'card' && p.success_url.includes('/more/coach-pro?session_id='), 'for that team, back to the Coach Pro screen')
    const done = { id: 'cs_test_1', mode: 'setup', status: 'complete', livemode: false, metadata: p.metadata, setup_intent: 'seti_1' }
    check(finishedCardSession(done)?.setupIntent === 'seti_1' && finishedCardSession(done).teamId === p.metadata.team_id, 'a finished one is read as a new card for that team')
    check(finishedCardSession({ ...done, status: 'open' }) === null && finishedCardSession({ ...done, livemode: true }) === null && finishedCardSession({ ...done, metadata: { ...p.metadata, kind: 'club_billing' } }) === null
      && paidSessionSubscription(done) === null, 'an unfinished, live-mode or somebody else’s session is nothing; and a card session is never read as a paid subscription')
  }

  const team = await squad('squad')
  const T = team.id
  const ownerId = people.owner.session.user.id
  const SUB = 'sub_cpgrace_one'

  head('2. A card fails: still on, with the notice for the people who manage it')
  {
    check((await recordCoachPro(admin, T, 'active', { sub: SUB, profile: ownerId })) === 'added' && (await gate(T)).pro === true, 'a paid subscription: the team has Coach Pro')
    const before = await mine('owner', T)
    check(before?.is_on === true && before.status === 'active' && before.failed_at === null && before.stops_at === null && before.source === 'stripe', 'paying: nothing about a card to say')
    const t0 = Date.now()
    check((await recordCoachPro(admin, T, 'past_due', { sub: SUB, profile: ownerId })) === 'past_due', 'Stripe says the renewal failed (past due)')
    const g = await gate(T)
    const r = await rowOf(T)
    check(g.pro === true, 'Coach Pro is STILL ON')
    check(Math.abs(new Date(r.past_due_since).getTime() - t0) < 60e3, 'the day the card first failed is stored on the team’s row')
    check(new Date(g.stops).getTime() - new Date(r.past_due_since).getTime() === GRACE_DAYS * DAY, 'and it stops seven days after that, to the second')
    const o = await mine('owner', T)
    check(o?.is_on === true && o.status === 'past_due' && o.failed_at && new Date(o.stops_at).getTime() === new Date(g.stops).getTime() && o.can_manage === true, 'the owner (who pays) reads it: failed, and the date it stops')
    const os = await state('owner')
    check(os.on.includes(T), 'and the team still counts as having Coach Pro')
    const cs = await state('coach')
    check(!cs.teams.some((t) => t.team_id === T) && !JSON.stringify(cs.teams).includes(SUB), 'another team’s coach is shown nothing about this team’s card', JSON.stringify(cs.teams.map((t) => t.team_name)))
    const ps = await state('parent')
    check(ps.teams.length === 0 && ps.on.includes(T) && !/stops_at|failed_at|past_due/.test(JSON.stringify(ps)), 'a parent reads that the team has it (a yes) and nothing of a failed card')
    const { data: queued } = await admin.from('notification_queue').select('id').gte('created_at', new Date(t0 - 1000).toISOString()).contains('payload', { team_id: T })
    check((queued ?? []).length === 0, 'no email, push or notification is sent about it (none existed before, none was added)')
  }

  head('3. Day 8, and no webhook ever arrived')
  {
    await failedDaysAgo(admin, T, 6.9)
    check((await gate(T)).pro === true, 'six days and some hours after the card failed: still on')
    const before = await rowOf(T)
    await failedDaysAgo(admin, T, 7.01)
    const g = await gate(T)
    const after = await rowOf(T)
    check(g.pro === false, 'seven days after: OFF')
    check(after.status === 'past_due' && after.updated_at === before.updated_at && after.stripe_subscription_id === SUB, 'and nothing wrote to the row to make it so: no webhook, no cron, the gate read the stored day')
    const [f] = await runSql(`select app_private.pro_feature_on('${T}', 'match_board') as both`)
    check(f.both === false, 'so every Coach Pro feature’s own gate (pro_feature_on) says no for that team')
    await failedDaysAgo(admin, T, 8)
    const o = await mine('owner', T)
    const os = await state('owner')
    check(o.is_on === false && o.status === 'past_due' && new Date(o.stops_at).getTime() < Date.now() && !os.on.includes(T), 'day 8: the owner reads it as off, with the day it stopped')
    check(!(await state('parent')).on.includes(T), 'and a parent’s yes is now a no')
  }

  head('4. The same failure, paid on day 3')
  {
    await failedDaysAgo(admin, T, 3)
    const first = (await rowOf(T)).past_due_since
    check((await gate(T)).pro === true, 'day 3 of the failure: on')
    check((await recordCoachPro(admin, T, 'past_due', { sub: SUB })) === 'same' && (await rowOf(T)).past_due_since === first, 'Stripe retries and fails again: the seven days are NOT started again')
    check((await recordCoachPro(admin, T, 'active', { sub: SUB, days: 31 })) !== 'stale', 'the payment succeeds')
    const g = await gate(T)
    const r = await rowOf(T)
    check(g.pro === true && g.stops === null && r.status === 'active' && r.past_due_since === null, 'it stays on, and the stored day is cleared')
    const o = await mine('owner', T)
    check(o.is_on === true && o.status === 'active' && o.failed_at === null && o.stops_at === null, 'the notice is gone: nothing about a card for the owner to read')
    await sleep(50)
    // Eight days later it is still on: the old failure left nothing behind to trip over.
    const [later] = await runSql(`select exists (select 1 from public.team_coach_pro c where c.team_id = '${T}' and c.status = 'active' and c.past_due_since is null) as clean`)
    check(later.clean === true, 'and nothing of the old failure is left to switch it off later')
  }

  head('5. A second failure, later: a new seven days')
  {
    const t1 = Date.now()
    check((await recordCoachPro(admin, T, 'past_due', { sub: SUB })) === 'past_due', 'the card fails again')
    const r = await rowOf(T)
    const g = await gate(T)
    check(Math.abs(new Date(r.past_due_since).getTime() - t1) < 60e3, 'the stored day is NOW, not the first failure’s')
    check(g.pro === true && new Date(g.stops).getTime() - Date.now() > 6.99 * DAY, 'a full seven days from this failure')
    await failedDaysAgo(admin, T, 7.01)
    check((await gate(T)).pro === false, 'and it too ends by itself after seven')
    await failedDaysAgo(admin, T, 2)
    const { data: hist } = await admin.from('team_coach_pro_history').select('action').eq('team_id', T).order('id')
    check((hist ?? []).filter((h) => h.action === 'past_due').length === 2, 'the team’s history kept both failures')
  }

  head('6. The screen (375px)')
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
    const open = async (page) => {
      await page.goto(`${BASE}/more/coach-pro`, { waitUntil: 'networkidle2', timeout: 60000 }).catch(() => null)
      await page.waitForSelector('[data-coach-pro-screen]', { timeout: 30000 }).catch(() => null)
      await sleep(700)
    }
    const o = await pageFor('owner')
    await open(o.page)
    const sel = `[data-pro-team="${T}"]`
    const seen = await o.page.$eval(sel, (el) => ({
      on: el.dataset.on, line: el.querySelector('[data-pro-failed-line]')?.textContent?.trim() ?? null,
      button: el.querySelector('[data-pro-update-card]')?.textContent?.trim() ?? null, until: el.querySelector('[data-pro-until]')?.textContent?.trim() ?? null,
      wide: el.scrollWidth > el.clientWidth + 1,
    })).catch(() => null)
    const stops = new Date((await gate(T)).stops)
    const date = await o.page.evaluate((iso) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }), stops.toISOString())
    check(seen?.on === '1' && seen.line === `${team.name}: the card failed. Coach Pro stops on ${date} unless it is paid.`, 'during the grace the owner reads one line: the card failed, and the date Coach Pro stops', JSON.stringify(seen))
    check(seen?.button === 'Update card' && seen.until === `On until ${date}`, 'with "Update card" beside it, and the row no longer says it renews')
    check(seen?.wide === false && (await o.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)), 'nothing runs off a 375px screen')
    await o.page.screenshot({ path: `${SHOTS}/grace-owner-light.png`, fullPage: true })
    const od = await pageFor('owner', 'dark')
    await open(od.page)
    await od.page.screenshot({ path: `${SHOTS}/grace-owner-dark.png`, fullPage: true })
    await od.ctx.close()

    const c = await pageFor('coach')
    await open(c.page)
    check((await c.page.$(sel)) === null && !(await c.page.evaluate(() => document.body.innerText)).includes('card failed'), 'another team’s coach sees neither the team nor the line')
    await c.ctx.close()
    const p = await pageFor('parent')
    await open(p.page)
    check((await p.page.$('[data-coach-pro-ask]')) !== null && !(await p.page.evaluate(() => document.body.innerText)).includes('card failed'), 'a parent sees "Ask your club" and nothing about a card')
    await p.ctx.close()

    // The button's route, for the right people only.
    const none = await api(null, '/api/coach-pro/card', { teamId: T })
    const par = await api('parent', '/api/coach-pro/card', { teamId: T })
    const coa = await api('coach', '/api/coach-pro/card', { teamId: T })
    const keyed = isTestKey(process.env.STRIPE_SECRET_KEY)
    check(keyed ? none.status === 401 && par.status === 403 && coa.status === 403 : [none, par, coa].every((r) => r.status === 503), keyed ? '"Update card" refuses a stranger, a parent and another team’s coach' : 'with no test key the route says Coach Pro is not on sale', `${none.status} ${par.status} ${coa.status}`)

    // Past the seven days the same row is the lock, saying when it stopped.
    await failedDaysAgo(admin, T, 9)
    await open(o.page)
    const off = await o.page.$eval(sel, (el) => ({ on: el.dataset.on, text: el.textContent })).catch(() => null)
    check(off?.on === '0' && /the card failed and Coach Pro stopped on/.test(off.text) && /Add Coach Pro/.test(off.text), 'after the seven days: off, the line says when it stopped, and "Add Coach Pro" is how to carry on')
    await o.page.screenshot({ path: `${SHOTS}/grace-over-owner-light.png`, fullPage: true })
    await o.ctx.close()
  }

  head('7. A team that goes: the cancellation is asked for once, and is not lost')
  {
    const keyed = isTestKey(process.env.STRIPE_SECRET_KEY)
    // (a) ended — which is how a team goes away in the app (Team → End of season, and the season rollover).
    const a = await squad('ended')
    await recordCoachPro(admin, a.id, 'active', { sub: 'sub_cpgrace_ended', profile: ownerId })
    await admin.from('teams').update({ status: 'ended', ended_at: new Date().toISOString() }).eq('id', a.id)
    let reqs = await cancelRequests(admin, { subscription: 'sub_cpgrace_ended' })
    check(reqs.length === 1 && reqs[0].done_at === null && reqs[0].payload.reason === 'team_ended' && reqs[0].payload.team_id === a.id, 'a team with a subscription ENDS: one cancellation is waiting, written with the ending itself')
    check((await gate(a.id)).pro === false && (await rowOf(a.id)).status === 'cancelled', 'and the team’s Coach Pro is off at once')
    await admin.from('teams').update({ status: 'active', ended_at: null }).eq('id', a.id)
    await admin.from('teams').update({ status: 'ended', ended_at: new Date().toISOString() }).eq('id', a.id)
    await admin.from('teams').delete().eq('id', a.id)
    reqs = await cancelRequests(admin, { subscription: 'sub_cpgrace_ended' })
    check(reqs.length === 1, 'reopened, ended again and then deleted: still ONE request for that subscription')

    // (b) deleted outright, while its card is failing.
    const b = await squad('deleted')
    await recordCoachPro(admin, b.id, 'active', { sub: 'sub_cpgrace_deleted', profile: ownerId })
    await recordCoachPro(admin, b.id, 'past_due', { sub: 'sub_cpgrace_deleted' })
    await admin.from('teams').delete().eq('id', b.id)
    const dreqs = await cancelRequests(admin, { subscription: 'sub_cpgrace_deleted' })
    check(dreqs.length === 1 && dreqs[0].payload.reason === 'team_deleted' && dreqs[0].done_at === null, 'a team with a subscription is DELETED: one cancellation is waiting, and it outlives the team')
    check((await admin.from('teams').select('id').eq('id', b.id)).data.length === 0 && (await rowOf(b.id)) === null, '(the team and its row are gone)')

    // (c) no subscription: comped, never had it, and already cancelled.
    const c1 = await squad('comped')
    const c2 = await squad('never')
    const c3 = await squad('cancelled')
    await admin.rpc('comp_coach_pro', { p_team: c1.id, p_until: null, p_reason: TAG, p_on: true })
    await recordCoachPro(admin, c3.id, 'active', { sub: 'sub_cpgrace_over', profile: ownerId })
    await recordCoachPro(admin, c3.id, 'cancelled', { sub: 'sub_cpgrace_over' })
    for (const t of [c1, c2, c3]) {
      await admin.from('teams').update({ status: 'ended', ended_at: new Date().toISOString() }).eq('id', t.id)
      await admin.from('teams').delete().eq('id', t.id)
    }
    const nothing = [...(await cancelRequests(admin, { teamId: c1.id })), ...(await cancelRequests(admin, { teamId: c2.id })), ...(await cancelRequests(admin, { teamId: c3.id })), ...(await cancelRequests(admin, { subscription: 'sub_cpgrace_over' }))]
    check(nothing.length === 0, 'a team with no subscription (comped, never had it, already cancelled) ends and is deleted: nothing is asked of Stripe')

    // The doing. A try that failed (Stripe down) leaves the request waiting with its error.
    await admin.from('billing_jobs').update({ attempts: 1, last_error: 'suite: Stripe did not answer' }).eq('id', dreqs[0].id)
    const stranger = await api(null, '/api/coach-pro/team-gone', { teamId: b.id })
    const parent = await api('parent', '/api/coach-pro/team-gone', { teamId: b.id })
    const still = (await cancelRequests(admin, { subscription: 'sub_cpgrace_deleted' }))[0]
    check((keyed ? stranger.status === 401 && parent.status === 200 && parent.data.done === 0 : stranger.status === 503) && still.done_at === null && still.attempts === 1, 'after a failed try it is still waiting; a stranger and a parent cannot set it off')
    if (!keyed) {
      console.log('  (no Stripe test key here: the route says "not on sale" and the requests wait for the sweep; the doing is not checked)')
    } else {
      const first = await api('owner', '/api/coach-pro/team-gone', { teamId: b.id })
      const done = (await cancelRequests(admin, { subscription: 'sub_cpgrace_deleted' }))[0]
      check(first.status === 200 && first.data.done === 1 && first.data.failed === 0 && done.done_at !== null && done.attempts === 2 && done.last_error === null, 'the retry does it: the request is done, on its second try', `${first.status} ${JSON.stringify(first.data)} ${JSON.stringify(done)}`)
      check(done.result?.already === true || done.result?.cancelled === 'sub_cpgrace_deleted', 'Stripe (test mode) was asked to cancel that subscription and nothing else (a made-up id: "no such subscription" counts as already cancelled)', JSON.stringify(done.result))
      const again = await api('owner', '/api/coach-pro/team-gone', { teamId: b.id })
      const after = await cancelRequests(admin, { subscription: 'sub_cpgrace_deleted' })
      check(again.status === 200 && again.data.done === 0 && after.length === 1 && after[0].attempts === 2, 'run again: nothing happens — one request, done once')
      const other = (await cancelRequests(admin, { subscription: 'sub_cpgrace_ended' }))[0]
      check(other.done_at === null && other.attempts === 0, 'and it did only THAT team’s: the other team’s request was not touched')
      const e = await api('owner', '/api/coach-pro/team-gone', { teamId: a.id })
      check(e.data?.done === 1 && (await cancelRequests(admin, { subscription: 'sub_cpgrace_ended' }))[0].done_at !== null, 'the ended team’s is done the same way (this is what "End of season" calls)')
    }
    const { count } = await admin.from('billing_jobs').select('id', { count: 'exact', head: true }).eq('kind', 'cancel_coach_pro').like('payload->>subscription', 'sub_cpgrace_%')
    check(count === 2, 'two subscriptions, two requests in all — never a second for the same subscription (the queue’s key is the subscription)')
  }

  head('8. Against Stripe TEST mode, on a test clock (by hand)')
  if (!E2E) {
    console.log('  STRIPE_E2E=1 not set: the real subscription on a test clock only runs by hand; skipped')
  } else if (!isTestKey(process.env.STRIPE_SECRET_KEY)) {
    bad('STRIPE_E2E needs a TEST key (sk_test_…) in .env.local; refusing to go on')
  } else {
    const Stripe = (await import('stripe')).default
    stripe = new Stripe(assertTestKey(process.env.STRIPE_SECRET_KEY))
    const advance = async (to) => {
      await stripe.testHelpers.testClocks.advance(clock.id, { frozen_time: to })
      for (let i = 0; i < 90; i++) {
        await sleep(2000)
        const c = await stripe.testHelpers.testClocks.retrieve(clock.id)
        if (c.status === 'ready') return
        if (c.status === 'internal_failure') throw new Error('the test clock failed to advance')
      }
      throw new Error('the test clock did not become ready in three minutes')
    }
    // What the webhook does with any event about this subscription: read it back from Stripe, record what it IS.
    const hear = async (subId) => {
      const sub = await stripe.subscriptions.retrieve(subId)
      const rec = subscriptionRecord(sub)
      if (!rec) return { sub, action: 'ignored' }
      const { data, error } = await admin.rpc('coach_pro_record', {
        p_team: rec.team_id, p_status: rec.status, p_profile: rec.profile_id, p_customer: rec.customer, p_subscription: rec.subscription, p_session: null,
        p_period_end: rec.period_end, p_cancel_at_period_end: rec.cancel_at_period_end, p_price_cents: rec.price_cents, p_currency: rec.currency, p_interval: rec.interval,
      })
      if (error) throw new Error(error.message)
      return { sub, action: data }
    }
    const real = await squad('real')
    made.push(real.id)
    const t0 = Math.floor(Date.now() / 1000)
    clock = await stripe.testHelpers.testClocks.create({ frozen_time: t0, name: `${TAG} ${new Date().toISOString()}` })
    const customer = await stripe.customers.create({ test_clock: clock.id, name: `${TAG} demo coach`, payment_method: 'pm_card_visa', invoice_settings: { default_payment_method: 'pm_card_visa' } })
    const metadata = { kind: 'coach_pro', academy_id: DEMO_ACADEMY, team_id: real.id, profile_id: ownerId }
    const product = await stripe.products.create({ name: `Coach Pro: ${real.name}` })
    const sub = await stripe.subscriptions.create({
      customer: customer.id, metadata,
      items: [{ price_data: { currency: 'aud', unit_amount: 1000, recurring: { interval: 'month' }, product: product.id } }],
    })
    check(sub.livemode === false && sub.status === 'active', 'a real TEST-mode subscription for the suite’s squad, paid with Stripe’s test Visa')
    check((await hear(sub.id)).action === 'added' && (await gate(real.id)).pro === true, 'recorded from Stripe’s own answer: the team has Coach Pro')

    // The card on file is swapped for one Stripe declines, and the clock is taken past the renewal.
    const failing = await stripe.paymentMethods.attach('pm_card_chargeCustomerFail', { customer: customer.id })
    await stripe.customers.update(customer.id, { invoice_settings: { default_payment_method: failing.id } })
    const renewAt = sub.items.data[0].current_period_end
    await advance(renewAt + 3600)
    let heard = await hear(sub.id)
    const failedEvents = await stripe.events.list({ type: 'invoice.payment_failed', limit: 20 })
    check(heard.sub.status === 'past_due' && failedEvents.data.some((e) => e.data.object.customer === customer.id), 'the renewal REALLY fails at Stripe: the subscription is past_due and Stripe raised invoice.payment_failed')
    const g1 = await gate(real.id)
    check(heard.action === 'past_due' && g1.pro === true && g1.stops !== null, 'recorded: still on, with the day it stops stored')
    const line = await mine('owner', real.id)
    check(line?.status === 'past_due' && line.stops_at && line.source === 'stripe', 'and the owner has the notice')

    // "Update card" really opens a card-only Stripe session for that customer.
    const cardSession = await api('owner', '/api/coach-pro/card', { teamId: real.id })
    const cs = cardSession.data?.session_id ? await stripe.checkout.sessions.retrieve(cardSession.data.session_id) : null
    check(cardSession.status === 200 && cs?.mode === 'setup' && cs.customer === customer.id && cs.livemode === false && JSON.stringify(cs.payment_method_types) === '["card"]', '"Update card" opens a real TEST-mode Stripe page that only collects a card, for the subscription’s own customer', `${cardSession.status} ${JSON.stringify(cardSession.data)}`)
    if (cs) await stripe.checkout.sessions.expire(cs.id).catch(() => null)
    // Stripe's hosted page sits behind its own frame; what the confirm route then does is done here with the SDK: the card, then the open invoice.
    const good = await stripe.paymentMethods.attach('pm_card_mastercard', { customer: customer.id })
    await stripe.subscriptions.update(sub.id, { default_payment_method: good.id })
    const open = await stripe.invoices.list({ subscription: sub.id, status: 'open', limit: 5 })
    for (const inv of open.data) await stripe.invoices.pay(inv.id, { payment_method: good.id })
    heard = await hear(sub.id)
    const g2 = await gate(real.id)
    check(open.data.length === 1 && heard.sub.status === 'active' && g2.pro === true && g2.stops === null && (await rowOf(real.id)).past_due_since === null, 'a working card pays the open invoice: Stripe says active, the stored day is cleared, the notice is gone')

    // A second failure a month later.
    await stripe.subscriptions.update(sub.id, { default_payment_method: failing.id })
    const next = (await stripe.subscriptions.retrieve(sub.id)).items.data[0].current_period_end
    const firstFail = new Date(line.failed_at).getTime()
    await advance(next + 3600)
    heard = await hear(sub.id)
    const r2 = await rowOf(real.id)
    check(heard.sub.status === 'past_due' && heard.action === 'past_due' && new Date(r2.past_due_since).getTime() > firstFail, 'the next renewal fails too: a NEW stored day, later than the first failure’s')
    await failedDaysAgo(admin, real.id, 7.01)
    check((await gate(real.id)).pro === false && (await stripe.subscriptions.retrieve(sub.id)).status === 'past_due', 'seven days on (the stored day moved back; Stripe has said nothing more): OFF, while Stripe still calls it past_due')

    // The team is deleted: one request, done by the route, and Stripe says cancelled.
    await admin.from('teams').delete().eq('id', real.id)
    const reqs = await cancelRequests(admin, { subscription: sub.id })
    check(reqs.length === 1 && reqs[0].done_at === null, 'the team is deleted: one cancellation waiting for its real subscription')
    const first = await api('owner', '/api/coach-pro/team-gone', { teamId: real.id })
    const s1 = await stripe.subscriptions.retrieve(sub.id)
    check(first.data?.done === 1 && s1.status === 'canceled', 'done: the subscription is CANCELLED at Stripe (at once, not at the period’s end)', `${JSON.stringify(first.data)} ${s1.status}`)
    const again = await api('owner', '/api/coach-pro/team-gone', { teamId: real.id })
    // And the worst case: the request is put back as if it had never been done.
    await admin.from('billing_jobs').update({ done_at: null, result: null }).eq('id', reqs[0].id)
    const redo = await api('owner', '/api/coach-pro/team-gone', { teamId: real.id })
    const after = (await cancelRequests(admin, { subscription: sub.id }))
    const s2 = await stripe.subscriptions.retrieve(sub.id)
    check(again.data?.done === 0 && redo.data?.done === 1 && redo.data.failed === 0 && after.length === 1 && after[0].result?.already === true && s2.status === 'canceled' && s2.canceled_at === s1.canceled_at,
      'run twice, and forced a third time: Stripe is unchanged, the job reads "already cancelled", nothing errors', `${JSON.stringify(again.data)} ${JSON.stringify(redo.data)} ${JSON.stringify(after[0]?.result)}`)
    const invoices = await stripe.invoices.list({ subscription: sub.id, limit: 10 })
    const refunds = await stripe.refunds.list({ limit: 5 })
    check(invoices.data.filter((i) => i.status === 'paid').length === 2 && !refunds.data.some((r) => invoices.data.some((i) => i.id && r.metadata?.invoice === i.id)), 'two months were paid and nothing was refunded: cancelling stops the charging, it does not return money')
    await admin.from('billing_jobs').delete().eq('id', reqs[0].id)
    await stripe.products.update(product.id, { active: false }).catch(() => null)
  }
} catch (err) {
  bad(`the suite stopped: ${err.stack ?? err}`)
} finally {
  if (browser) await browser.close().catch(() => null)
  if (clock && stripe) await stripe.testHelpers.testClocks.del(clock.id).catch(() => null)
  for (const id of made) await admin.from('billing_jobs').delete().eq('payload->>team_id', id)
  await tidy()
  const { data: left } = await admin.from('teams').select('id').eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  const { count: jobs } = await admin.from('billing_jobs').select('id', { count: 'exact', head: true }).like('payload->>subscription', 'sub_cpgrace_%')
  check((left ?? []).length === 0 && (jobs ?? 0) === 0, 'tidied: the suite’s squads and its queue rows are gone, the demo is as it was found')
}

console.log(process.exitCode ? `\n\x1b[31mFAILED\x1b[0m (${passed} passed)` : `\n\x1b[32m${passed} checks: a failed card gives seven days and says so; a team that goes stops being charged.\x1b[0m`)
