// Run: node --env-file=.env.local scripts/test-billing-club.mjs
//   (needs the app running: npm run dev; in a worktree BASE_URL=http://localhost:<port>)
//
// Squadroom bills clubs and academies (Joey's master brief, 22 Dec 2026,
// AGENT 3 a; 0520–0521):
//
//   "Squadroom bills CLUBS and ACADEMIES only; parents never pay for anything
//    core; leagues and tournament organisers free by default (a setting per
//    organisation). Plans as settings … custom price per club for deals,
//    start free for a set number of days (default 30, no card) … club billing
//    page for owners and Treasurer (cancel any time, no lock-in), overdue:
//    reminders at 1/7/14 days then admin read-only after 30 days with 7 days'
//    notice, NEVER blocking families (chat, fixtures, safeguarding, paying
//    the club keep working)."
//
// Sentence by sentence:
//   1. DORMANT: with billing off (today) no club has a billing row, a nag or
//      a limit — even a club whose rows say it is 31 days overdue;
//   2. the pilot: billing on for one demo club and nobody else; clubs and
//      academies pay, a league is free by type; the free start; who may see
//      the billing page (owner, Treasurer) and who may not;
//   3. the plan: teams counted, the price from the settings, a deal's price;
//   4. overdue: a reminder at 1, 7 and 14 days, each once, to the owner and
//      the Treasurer only; the seven days' notice; never read-only without it;
//   5. 31+ DAYS OVERDUE: the seven set-up tables refuse the people who run
//      the club with one clear sentence — and a parent, a coach and the
//      welfare path are walked and NOTHING of theirs is refused;
//   6. a subscription as Stripe would report it (made-up ids, no Stripe):
//      active, an invoice and its tax invoice, Coach Pro on the bill, a
//      failed payment with seven days' grace for Coach Pro, a team ending;
//   7. the routes refuse the right people, politely; the webhook's door;
//   8. the screens at 375px, light and dark; Joey's page at 1440 (drawn from
//      made-up figures: a suite never signs in as Joey).
//
// The standard run calls Stripe NOT AT ALL. The real thing, with test
// clocks, is scripts/test-billing-stripe.mjs (by hand). Billing is piloted
// on the DEMO club only and never switched on for the platform; everything
// is put back.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { createHmac } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolveBaseUrl } from './_base-url.mjs'
import { signInBoth } from './_auth.mjs'
import { DEMO_ACADEMY, RAVENS, DEMO_LEAGUE, REAL_NRIFA } from './_orgs.mjs'
import { runSql } from './_sql.mjs'
import { snapshotCoachPro, restoreCoachPro } from './_coach-pro.mjs'
import { purgeTestMessages } from './_purge-test-messages.mjs'
import { billingIsDormant, pilotBilling, freeStartEnded, ageNotice, makeReadOnly } from './_billing.mjs'
import { BILLING_NOT_ON, FAMILIES_LINE } from '../lib/billing/rules.ts'

const BASE = await resolveBaseUrl()
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const ref = new URL(URL_).hostname.split('.')[0]
// The made-up secret the server under test was started with, when it was (never .env.local's; never a real endpoint's).
const WEBHOOK_SECRET = process.env.BILLING_WEBHOOK_SECRET_UNDER_TEST ?? null

const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => {
  console.log(`  \x1b[31m✗\x1b[0m ${m}`)
  process.exitCode = 1
}
const check = (pass, yes, no) => (pass ? ok(yes) : bad(no ?? yes))
const head = (m) => console.log(`\n${m}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const TAG = 'BILLTEST'
const U8 = '00000000-0000-0000-0000-0000000d0008'
const SHOTS = '.shots/money'
mkdirSync(SHOTS, { recursive: true })
const SENTENCE = 'Club set-up is read-only: the club\'s Squadroom bill is over 30 days overdue. Pay it in More → Billing. Families are not affected.'

{
  const { error } = await admin.from('org_billing').select('academy_id').limit(1)
  if (error) {
    console.log(`  0520 is not applied to this database yet (${error.message}); nothing to test`)
    process.exit(2)
  }
}
const before = await billingIsDormant(admin)
if (before.live) {
  console.log('  billing is LIVE on this platform: this suite pilots billing on a demo club and does not run against a live platform')
  process.exit(2)
}

const people = {}
for (const [who, email] of Object.entries({
  owner: 'head@squadroom-demo.test',
  coach: 'p61400000002@squadroom.invalid',
  parent: 'p61400000011@squadroom.invalid',
  other: 'p61400000091@squadroom.invalid', // owns Ravens FC, another club
  organiser: 'organiser@squadroom-demo.test', // runs Demo Premier League
})) {
  const s = await signInBoth(admin, email)
  if (!s) throw new Error(`could not sign in ${who}`)
  people[who] = s
}
const idOf = (who) => people[who].session.user.id
const cookieOf = (who) => `sb-${ref}-auth-token=base64-${Buffer.from(JSON.stringify(people[who].session)).toString('base64')}`
const api = async (who, path, body, headers = {}) => {
  const r = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(who ? { cookie: cookieOf(who) } : {}), ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body ?? {}),
  })
  return { status: r.status, data: await r.json().catch(() => null) }
}
const rpc = async (who, fn, args) => people[who].client.rpc(fn, args)
const state = async (who, academy = DEMO_ACADEMY) => (await rpc(who, 'billing_state', { p_academy: academy })).data
const notice = async (who, academy = DEMO_ACADEMY) => (await rpc(who, 'billing_notice', { p_academy: academy })).data
const extras = async (who, academy = DEMO_ACADEMY) => (await rpc(who, 'extras_on', { p_academy: academy })).data ?? []
const reminders = async () => ((await admin.from('org_billing_reminders').select('step, episode, told, sent_at').eq('academy_id', DEMO_ACADEMY).order('id')).data ?? [])
const told = async (step) => ((await admin.from('notification_queue').select('profile_id, title, body, url').eq('academy_id', DEMO_ACADEMY).eq('kind', 'billing').eq('payload->>step', step)).data ?? [])

const START = new Date().toISOString()
const cpWas = await snapshotCoachPro(admin, U8)
const { data: teamRows } = await admin.from('teams').select('id').eq('academy_id', DEMO_ACADEMY).eq('status', 'active')
const TEAMS = teamRows.length
const { data: owners } = await admin.from('academy_members').select('profile_id').eq('academy_id', DEMO_ACADEMY).eq('status', 'active').contains('roles', ['owner'])
const { data: hadTreasurers } = await admin.from('club_roles').select('profile_id').eq('academy_id', DEMO_ACADEMY).eq('role', 'treasurer')
const payers = new Set([...(owners ?? []), ...(hadTreasurers ?? [])].map((r) => r.profile_id))
const { data: u8Channel } = await admin.from('channels').select('id').eq('team_id', U8).eq('type', 'team').eq('status', 'active').limit(1).maybeSingle()
const { data: settingsWas } = await admin.from('platform_settings').select('key, value').like('key', 'billing_%')

let endPilot = null
let browser = null
let treasurerRole = null
let lentOfficer = false
const made = { teams: [], events: [], reports: [], venues: [] }

async function tidy() {
  if (browser) await browser.close().catch(() => null)
  if (treasurerRole) await admin.from('club_roles').delete().eq('id', treasurerRole)
  if (lentOfficer) await admin.from('safeguarding_officers').delete().eq('academy_id', DEMO_ACADEMY).eq('profile_id', idOf('owner'))
  await restoreCoachPro(admin, U8, cpWas)
  for (const id of made.events) await admin.from('events').delete().eq('id', id)
  await admin.from('events').delete().eq('academy_id', DEMO_ACADEMY).like('title', `${TAG}%`)
  await admin.from('teams').delete().eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  await admin.from('venues').delete().eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  await admin.from('programs').delete().eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  await admin.from('competitions').delete().eq('organiser_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  await admin.from('conduct_reports').delete().like('description', `${TAG}%`)
  await admin.from('event_rsvps').delete().eq('note', TAG)
  await purgeTestMessages(admin, [TAG])
  // The club's activity log: the suite's own teams and its Treasurer, and nothing older than this run.
  await admin.from('activity_log').delete().eq('academy_id', DEMO_ACADEMY).gte('at', START).like('subject_name', `${TAG}%`)
  await admin.from('activity_log').delete().eq('academy_id', DEMO_ACADEMY).gte('at', START).eq('subject_id', idOf('coach')).or('action.like.role.%,action.like.club_role.%')
  if (endPilot) await endPilot()
  // The settings exactly as found (the pilot's key is the helper's).
  for (const row of settingsWas ?? []) {
    if (row.key !== 'billing_pilot') await admin.from('platform_settings').update({ value: row.value }).eq('key', row.key)
  }
  await admin.from('billing_jobs').delete().contains('payload', { academy_id: DEMO_ACADEMY })
  await admin.from('billing_jobs').delete().like('dedupe_key', '%sub_suite_%')
}

try {
  // ------------------------------------------------------------------ 1
  head('1. Dormant: with billing off, today’s app is unchanged')
  {
    const { data: rows } = await admin.from('platform_settings').select('key, value').in('key', ['billing_live', 'billing_price_placeholder', 'billing_trial_days', 'billing_identity_placeholder'])
    const get = (k) => rows.find((r) => r.key === k)?.value
    check(get('billing_live') === false, 'billing_live is false: billing is off for the platform')
    check(get('billing_price_placeholder') === true && get('billing_identity_placeholder') === true && get('billing_trial_days') === 30, 'the price, the legal name and the ABN are marked placeholders; the free start is 30 days')
    const s = await state('owner')
    check(s && s.standing.phase === 'off' && s.standing.applies === false && !s.price && !s.invoices, `the owner's billing page has nothing: ${JSON.stringify(s)}`)
    check((await notice('owner')) === null && (await notice('coach')) === null, 'nobody is told anything about a bill')
    check(!(await extras('owner')).includes('billing'), 'no marker rides in the club’s features: no screen draws a Billing row or asks about one')
    const { count: markers } = await admin.from('academy_extras').select('academy_id', { count: 'exact', head: true }).eq('feature', 'billing')
    check(markers === 0, 'no organisation on the platform carries the marker')
    const { count: jobs } = await admin.from('org_billing_reminders').select('id', { count: 'exact', head: true })
    await admin.rpc('queue_billing_reminders')
    const { count: jobsAfter } = await admin.from('org_billing_reminders').select('id', { count: 'exact', head: true })
    check(jobs === jobsAfter, 'the daily reminder sweep queues nothing')
    // The strongest proof: rows that SAY 31 days overdue with an old notice change nothing while billing is off.
    await admin.from('org_billing').upsert({ academy_id: DEMO_ACADEMY, trial_ends_at: new Date(Date.now() - 40 * 86400000).toISOString(), status: 'past_due', unpaid_since: new Date(Date.now() - 31 * 86400000).toISOString() }, { onConflict: 'academy_id' })
    await admin.from('org_billing_reminders').insert({ academy_id: DEMO_ACADEMY, episode: new Date(Date.now() - 31 * 86400000).toISOString().slice(0, 10), step: 'notice', sent_at: new Date(Date.now() - 9 * 86400000).toISOString() })
    const [ro] = await runSql(`select app_private.billing_read_only('${DEMO_ACADEMY}') as ro, app_private.billing_applies('${DEMO_ACADEMY}') as applies`)
    check(ro.ro === false && ro.applies === false, 'a club whose rows say “31 days unpaid, notice given” is NOT read-only and not billed while billing is off')
    const { data: t, error } = await people.owner.client.from('teams').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} dormant`, age_group: 'U8' }).select('id').single()
    check(!error && t?.id, 'and its owner adds a team as on any other day', `the owner could not add a team with billing off: ${error?.message}`)
    if (t?.id) await admin.from('teams').delete().eq('id', t.id)
    await admin.from('org_billing_reminders').delete().eq('academy_id', DEMO_ACADEMY)
    await admin.from('org_billing').delete().eq('academy_id', DEMO_ACADEMY)
    const r = await api('owner', '/api/billing/checkout', { academyId: DEMO_ACADEMY, interval: 'month' })
    check((r.status === 409 || r.status === 503) && r.data?.error === BILLING_NOT_ON, `the checkout route says "${r.data?.error}" and makes nothing at Stripe`, `checkout with billing off answered ${r.status} ${JSON.stringify(r.data)}`)
  }

  // ------------------------------------------------------------------ 2
  head('2. The pilot: billing on for one demo club, and who is billed')
  endPilot = await pilotBilling(admin, [DEMO_ACADEMY, DEMO_LEAGUE])
  {
    const { data: marked } = await admin.from('academy_extras').select('academy_id').eq('feature', 'billing')
    check(marked.length === 1 && marked[0].academy_id === DEMO_ACADEMY, 'the marker is on the piloted CLUB and on nobody else — not the league in the same pilot, not the real club', `markers: ${JSON.stringify(marked)}`)
    const [r] = await runSql(`select app_private.billing_applies('${DEMO_ACADEMY}') as club, app_private.billing_applies('${DEMO_LEAGUE}') as league, app_private.billing_applies('${RAVENS}') as ravens, app_private.billing_applies('${REAL_NRIFA}') as nrifa, app_private.billing_free('${DEMO_LEAGUE}') as league_free`)
    check(r.club === true && r.league === false && r.league_free === true, 'a club is billed; a league or tournament organiser is free by default')
    check(r.ravens === false && r.nrifa === false, 'a club outside the pilot — the real NRIFA among them — is not billed')
    const lg = await state('organiser', DEMO_LEAGUE)
    check(lg === null || lg?.standing?.phase === 'free', `the league's billing page says free (${lg?.standing?.phase ?? 'not its owner'})`)

    const s = await state('owner')
    const days = (Date.parse(s.standing.trial_ends_at) - Date.now()) / 86400000
    check(s.standing.phase === 'trial' && s.standing.applies && Math.abs(days - 30) < 0.01, `the club starts FREE for 30 days from the day billing began for it (${days.toFixed(2)} days left), no card asked`)
    check(s.subscription === null && s.invoices.length === 0, 'there is no subscription and no invoice: nothing was asked of Stripe')
    check(s.teams === TEAMS && s.team_names.length === TEAMS, `the teams counted are the club's active teams (${TEAMS})`)
    check(s.price.month_cents === 500 && s.price.year_cents === 5000 && s.price.placeholder === true && s.price.gst_bps === 1000, 'the price per team is the setting’s, flagged as a placeholder, GST 10% inside it')
    check((await extras('owner')).includes('billing') && (await extras('parent')).includes('billing'), 'the marker now rides in the features every screen already reads (no new request)')

    check((await state('parent')) === null && (await state('coach')) === null && (await state('other')) === null, 'a parent, a coach and another club’s owner get nothing from the billing page’s function')
    check((await notice('parent')) === null && (await notice('coach')) === null, 'and nothing from the banner’s: a family is never told about the club’s bill')
    const { data: role } = await admin.from('club_roles').insert({ academy_id: DEMO_ACADEMY, profile_id: idOf('coach'), role: 'treasurer', scope_kind: 'club' }).select('id').single()
    treasurerRole = role?.id ?? null
    const ts = await state('coach')
    check(ts?.standing?.phase === 'trial', 'the Treasurer sees the billing page (a club role, not a staff membership)')
    check((await rpc('coach', 'i_may_run_billing', { p_academy: DEMO_ACADEMY })).data === true && (await rpc('parent', 'i_may_run_billing', { p_academy: DEMO_ACADEMY })).data === false, 'the owner and the Treasurer run billing; a parent does not')

    const d = await rpc('owner', 'set_billing_details', { p_academy: DEMO_ACADEMY, p_name: 'Demo Academy Incorporated', p_abn: '98 765 432 109', p_email: 'Treasurer@Demo.test' })
    const after = await state('owner')
    check(!d.error && after.details.name === 'Demo Academy Incorporated' && after.details.abn === '98765432109' && after.details.email === 'treasurer@demo.test', 'the owner sets who the tax invoice is made out to (name, ABN, email)')
    check((await rpc('owner', 'set_billing_details', { p_academy: DEMO_ACADEMY, p_name: 'x', p_abn: '123', p_email: '' })).error?.message === 'An ABN is 11 digits.', 'an ABN that is not 11 digits is refused in plain words')
    check((await rpc('parent', 'set_billing_details', { p_academy: DEMO_ACADEMY, p_name: 'x', p_abn: '', p_email: '' })).error?.code === '42501', 'a parent cannot change them')

    // Joey's doors: closed to every demo account (the open side is proven in the local replay — a suite never signs in as Joey).
    for (const who of ['owner', 'parent', 'other', 'organiser']) {
      const a = await rpc(who, 'set_billing_setting', { p_key: 'billing_live', p_value: true })
      const b = await rpc(who, 'set_org_billing', { p_academy: DEMO_ACADEMY, p_deal: { free: true } })
      const c = await rpc(who, 'platform_billing')
      if (a.error?.code !== '42501' || b.error?.code !== '42501' || c.data !== null) bad(`${who} reached the platform's billing: ${a.error?.code} ${b.error?.code} ${JSON.stringify(c.data)?.slice(0, 80)}`)
    }
    ok('nobody but Joey turns billing on, gives a deal or reads the platform’s revenue: an owner, a parent, another club’s owner and a league’s owner are all refused')
    check((await rpc('owner', 'i_am_billing_admin')).data === false, 'i_am_billing_admin is false for a club’s owner')
    check((await rpc('owner', 'set_extra', { p_academy: DEMO_ACADEMY, p_feature: 'billing', p_on: false })).error?.message === 'no such feature' && (await extras('owner')).includes('billing'), 'a club cannot remove the marker to hide its bill')
    for (const table of ['org_billing', 'org_billing_invoices', 'org_billing_reminders', 'org_billing_history', 'billing_jobs']) {
      const { data, error } = await people.owner.client.from(table).select('*').limit(1)
      if (!error && data?.length) bad(`the owner read ${table} directly`)
      const w = await people.owner.client.from(table).insert(table === 'billing_jobs' ? { kind: 'x' } : { academy_id: DEMO_ACADEMY })
      if (!w.error) bad(`the owner wrote ${table} directly`)
    }
    ok('the five billing tables are closed to every browser, the owner’s included: read and written only through their functions')
  }

  // ------------------------------------------------------------------ 3
  head('3. The plan: a deal, and a free organisation')
  {
    await admin.from('org_billing').upsert({ academy_id: DEMO_ACADEMY, custom_team_price_cents: 300 }, { onConflict: 'academy_id' })
    let s = await state('owner')
    check(s.price.month_cents === 300 && s.price.year_cents === 3000 && s.price.custom === true && s.price.placeholder === false, 'a deal: this club’s own price per team, its yearly price in the plan’s ratio, and no placeholder flag on a price Joey gave')
    await admin.from('org_billing').update({ custom_team_price_cents: null, free: true, free_reason: 'founding club' }).eq('academy_id', DEMO_ACADEMY)
    await admin.rpc('billing_refresh_markers')
    s = await state('owner')
    check(s.standing.phase === 'free' && !s.standing.applies && !(await extras('owner')).includes('billing'), 'a club marked free pays nothing: its page says free and its marker is gone')
    await admin.from('org_billing').update({ free: null, free_reason: null }).eq('academy_id', DEMO_ACADEMY)
    await admin.rpc('billing_refresh_markers')
    check((await state('owner')).standing.phase === 'trial', 'and back to its type’s default it is billed again')
    const { data: t, error } = await people.owner.client.from('teams').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} free start`, age_group: 'U9' }).select('id').single()
    check(!error && t?.id, 'in its free start the owner adds a team freely', `could not add a team in the free start: ${error?.message}`)
    check((await state('owner')).teams === TEAMS + 1, 'and the teams counted go up by one at once')
    if (t?.id) await admin.from('teams').delete().eq('id', t.id)
  }

  // ------------------------------------------------------------------ 4
  head('4. Overdue: reminders at 1, 7 and 14 days, then seven days’ notice')
  {
    const expectTold = payers.size + 1 // the owners, any Treasurer the demo has, and the Treasurer this suite made
    for (const [days, step] of [[1, 'd1'], [7, 'd7'], [14, 'd14']]) {
      await freeStartEnded(admin, DEMO_ACADEMY, days)
      await admin.rpc('queue_billing_reminders')
      const rs = await reminders()
      const mine = rs.filter((r) => r.step === step)
      const people_ = await told(step)
      check(mine.length === 1 && people_.length === expectTold && people_.every((p) => p.url === '/more/billing'), `day ${days}: one reminder (${step}), to the owner and the Treasurer (${people_.length}), opening the billing page`, `day ${days}: reminders ${JSON.stringify(rs)} told ${people_.length} of ${expectTold}`)
      if (people_.some((p) => p.profile_id === idOf('parent'))) bad('a parent was sent a billing reminder')
      await admin.rpc('queue_billing_reminders')
      check((await reminders()).filter((r) => r.step === step).length === 1 && (await told(step)).length === expectTold, `day ${days}: asked again the same day, nothing more is sent`)
      const s = await state('owner')
      check(s.standing.phase === 'unpaid' && s.standing.days === days && s.standing.why === 'free_start_ended' && s.standing.read_only === false, `day ${days}: the page says unpaid for ${days} ${days === 1 ? 'day' : 'days'}; nothing is limited`)
    }
    const d1 = (await told('d1'))[0]
    check(/free start has ended/i.test(d1.title) && /More → Billing/.test(d1.body) && !/read-only/.test(d1.body), `the reminder is plain: "${d1.title}" — "${d1.body}"`)

    await freeStartEnded(admin, DEMO_ACADEMY, 23)
    await admin.rpc('queue_billing_reminders')
    const n = (await told('notice'))[0]
    let s = await state('owner')
    check((await reminders()).some((r) => r.step === 'notice') && /read-only in 7 days/i.test(n.title) && /Families are not affected/.test(n.body), `day 23: the seven days' notice — "${n.title}"`)
    const until = (Date.parse(s.standing.read_only_from) - Date.now()) / 86400000
    check(s.standing.phase === 'notice' && s.standing.read_only === false && Math.abs(until - 7) < 0.2, `the page names the day set-up becomes read-only: ${until.toFixed(1)} days away`)

    // Thirty-one days unpaid, but the notice only just given: NOT read-only.
    await admin.from('org_billing_reminders').delete().eq('academy_id', DEMO_ACADEMY)
    await freeStartEnded(admin, DEMO_ACADEMY, 31)
    s = await state('owner')
    check(s.standing.days === 31 && s.standing.read_only === false && s.standing.phase === 'unpaid', '31 days unpaid with NO notice given: not read-only (a notice that was never sent starts nothing)')
    await admin.rpc('queue_billing_reminders')
    s = await state('owner')
    const wait = (Date.parse(s.standing.read_only_from) - Date.now()) / 86400000
    check(s.standing.phase === 'notice' && s.standing.read_only === false && Math.abs(wait - 7) < 0.2 && !(await reminders()).some((r) => r.step === 'read_only'), `the notice goes now and the club still has its full seven days (${wait.toFixed(1)})`)
    const { error: stillFine } = await people.owner.client.from('venues').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} ground` })
    check(!stillFine, 'during the notice the owner still changes set-up', `set-up refused during the notice: ${stillFine?.message}`)
    await admin.from('venues').delete().eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
    await ageNotice(admin, DEMO_ACADEMY, 6)
    check((await state('owner')).standing.read_only === false, 'six days after the notice: still not read-only')
  }

  // ------------------------------------------------------------------ 5
  head('5. 31+ days overdue: set-up is read-only for the people who run the club — and for nobody else')
  {
    await makeReadOnly(admin, DEMO_ACADEMY)
    const s = await state('owner')
    check(s.standing.phase === 'read_only' && s.standing.read_only === true && s.standing.days >= 31, `the club is ${s.standing.days} days overdue, its notice eight days old: read-only`)
    const ro = (await told('read_only'))[0]
    check(ro && /now read-only/i.test(ro.title) && /chat, fixtures and payments to the club all still work/.test(ro.body), `the owner and Treasurer are told once: "${ro?.title}"`)
    const n = await notice('owner')
    check(n.read_only === true && n.sentence === SENTENCE && n.may_pay === true, 'the banner’s function hands the admin the sentence and says they may pay')

    head('   5a. the admin write paths refused (the list)')
    const o = people.owner.client
    const refused = async (label, q) => {
      const { error } = await q
      check(error?.code === 'SQ402' && error.message === SENTENCE, `${label}: refused with the sentence`, `${label}: ${error ? `${error.code} ${error.message}` : 'WENT THROUGH'}`)
    }
    await refused('teams — add a team', o.from('teams').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} refused`, age_group: 'U8' }))
    await refused('teams — rename a team', o.from('teams').update({ name: `${TAG} renamed` }).eq('id', U8).select('id').single())
    await refused('programs — make a registration program', o.from('programs').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} program` }))
    await refused('academy_extras — add a feature', o.rpc('set_extra', { p_academy: DEMO_ACADEMY, p_feature: 'kit', p_on: true }))
    await refused('club_roles — give a committee role', o.from('club_roles').insert({ academy_id: DEMO_ACADEMY, profile_id: idOf('parent'), role: 'secretary', scope_kind: 'club' }))
    await refused('venues — add a ground', o.from('venues').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} ground` }))
    await refused('competitions — start a tournament', o.from('competitions').insert({ organiser_id: DEMO_ACADEMY, name: `${TAG} cup` }))
    await refused('academies — change the club’s settings', o.from('academies').update({ contact_email: 'billtest@squadroom-demo.test' }).eq('id', DEMO_ACADEMY).select('id').single())
    const [u8] = await runSql(`select name from public.teams where id = '${U8}'`)
    check(!u8.name.startsWith(TAG), 'and nothing was changed: the team has its name')
    const tr = await people.coach.client.from('venues').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} treasurer ground` })
    check(tr.error && (tr.error.code === 'SQ402' || tr.error.code === '42501'), `the Treasurer's set-up write is refused too (${tr.error?.code})`)

    head('   5b. a parent: chat, fixtures, availability, a safeguarding report, paying the club')
    const p = people.parent.client
    const pid = idOf('parent')
    {
      const { data: kids } = await admin.from('player_guardians').select('player_id, players!inner(team_id, academy_id)').eq('profile_id', pid)
      const kid = kids.find((k) => k.players.team_id === U8) ?? kids[0]
      const { data: upcoming, error: e1 } = await p.rpc('my_upcoming_events', { p_academy: DEMO_ACADEMY, p_days: 21 })
      check(!e1 && Array.isArray(upcoming), `fixtures: the parent's coming games and sessions load (${upcoming?.length ?? 0})`, `my_upcoming_events failed: ${e1?.message}`)
      const { data: ev } = await admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: U8, type: 'training', title: `${TAG} session`, starts_at: new Date(Date.now() + 70 * 86400000).toISOString() }).select('id').single()
      made.events.push(ev.id)
      const { error: e2 } = await p.from('event_rsvps').upsert({ academy_id: DEMO_ACADEMY, event_id: ev.id, profile_id: pid, player_id: kid.player_id, status: 'yes', note: TAG }, { onConflict: 'event_id,profile_id,player_id' })
      check(!e2, 'availability: the parent answers Going for their child', `the RSVP was refused: ${e2?.message}`)
      const { error: e3 } = await p.from('messages').insert({ academy_id: DEMO_ACADEMY, channel_id: u8Channel.id, sender_id: pid, body: `${TAG} parent says hello`, status: 'published' })
      check(!e3, 'chat: the parent posts in the team chat', `the message was refused: ${e3?.message}`)
      const { data: rid, error: e4 } = await p.rpc('file_conduct_report', { p_academy: DEMO_ACADEMY, p_category: 'concern', p_description: `${TAG} A concern filed while the club's bill is overdue: it must still reach the Welfare officer.` })
      check(!e4 && rid, 'safeguarding: the parent files a concern', `the report was refused: ${e4?.message}`)
      if (rid) made.reports.push(rid)
      const { error: e5 } = await p.rpc('my_payment_requests', { p_academy: DEMO_ACADEMY })
      const { data: fees } = await admin.from('payment_requests').select('id').eq('academy_id', DEMO_ACADEMY).limit(1)
      const q = fees?.[0] ? await p.rpc('quote_payment', { p_request: fees[0].id, p_player: kid.player_id }) : { error: null }
      check(!e5 && (!q.error || !/read-only|SQ402|bill/i.test(q.error.message)), 'paying the club: the parent’s fees and the quote for one load as ever', `fees: ${e5?.message ?? ''} quote: ${q.error?.message ?? ''}`)
      const pay = ['app/api/payments/checkout/route.ts', 'app/api/payments/webhook/route.ts'].map((f) => readFileSync(f, 'utf8')).join('\n')
      check(!/billing_|org_billing|lib\/billing/.test(pay), 'and the routes a family pays the club through know nothing of Squadroom’s billing: they cannot be stopped by it')
      check((await notice('parent')) === null && (await state('parent')) === null, 'the parent is told nothing about the club’s bill')
    }

    head('   5c. a coach: a session, the chat, the register')
    {
      await admin.from('club_roles').delete().eq('id', treasurerRole)
      treasurerRole = null
      const c = people.coach.client
      const { data: ev, error: e1 } = await c.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: U8, type: 'training', title: `${TAG} coach session`, starts_at: new Date(Date.now() + 71 * 86400000).toISOString() }).select('id').single()
      check(!e1 && ev?.id, 'fixtures: the coach adds a training session', `the coach's session was refused: ${e1?.message}`)
      if (ev?.id) made.events.push(ev.id)
      const { error: e2 } = await c.from('messages').insert({ academy_id: DEMO_ACADEMY, channel_id: u8Channel.id, sender_id: idOf('coach'), body: `${TAG} coach says see you there`, status: 'published' })
      check(!e2, 'chat: the coach posts to the team', `the coach's message was refused: ${e2?.message}`)
      const { data: squad } = await admin.from('players').select('id').eq('team_id', U8).limit(1)
      const { error: e3 } = ev?.id ? await c.rpc('take_register', { p_event: ev.id, p_marks: [{ player_id: squad[0].id, status: 'present' }] }) : { error: { message: 'no event' } }
      check(!e3 || !/read-only|SQ402/.test(e3.message), `attendance: the coach takes the register${e3 ? ` (the register's own rule spoke: ${e3.message})` : ''}`)
      check((await notice('coach')) === null, 'the coach is told nothing about the club’s bill')
    }

    head('   5d. the welfare path: the report is read and acted on')
    {
      // Whoever the club's welfare officer is; where the demo names officers and the owner is not one, the owner is made one for this.
      const { data: officers } = await admin.from('safeguarding_officers').select('profile_id').eq('academy_id', DEMO_ACADEMY)
      if (officers?.length && !officers.some((x) => x.profile_id === idOf('owner'))) {
        await admin.from('safeguarding_officers').insert({ academy_id: DEMO_ACADEMY, profile_id: idOf('owner') })
        lentOfficer = true
      }
      const { data: reg, error: e1 } = await o.rpc('conduct_register', { p_academy: DEMO_ACADEMY })
      const mine = (reg ?? []).find((r) => r.id === made.reports[0])
      check(!e1 && mine, 'the club’s welfare register shows the parent’s concern', `the register failed or misses it: ${e1?.message}`)
      const { error: e2 } = await o.rpc('review_conduct_report', { p_report: made.reports[0], p_status: 'referred', p_outcome: `${TAG} referred`, p_referred_to: 'the association' })
      check(!e2, 'and it is reviewed and referred while the club is read-only: safeguarding is never set-up', `the review was refused: ${e2?.message}`)
    }
  }

  // ------------------------------------------------------------------ 6
  head('6. A subscription, as Stripe would report it (made-up ids; Stripe is not called)')
  {
    const end = new Date(Date.now() + 30 * 86400000).toISOString()
    const rec = (over = {}) => ({ status: 'active', subscription: 'sub_suite_1', customer: 'cus_suite_1', period_end: end, cancel_at_period_end: false, interval: 'month', currency: 'aud',
      teams: TEAMS, price_cents: 500, coach_pro_teams: 0, coach_pro_price_cents: null, payment_method: { type: 'au_becs_debit', brand: null, last4: '3456' }, unpaid_since: null, profile_id: idOf('owner'), ...over })
    check((await rpc('owner', 'billing_record', { p_academy: DEMO_ACADEMY, p: rec() })).error && (await rpc('parent', 'billing_invoice_record', { p_academy: DEMO_ACADEMY, p: {} })).error, 'no browser session records a subscription or an invoice: the owner and a parent are refused')
    const a = await admin.rpc('billing_record', { p_academy: DEMO_ACADEMY, p: rec() })
    let s = await state('owner')
    check(a.data === 'started' && s.standing.phase === 'active' && s.standing.read_only === false, 'paid: the club that was read-only a moment ago is active', `record said ${a.data ?? a.error?.message}; phase ${s.standing.phase}`)
    const { error: nowFine } = await people.owner.client.from('venues').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} paid ground` })
    check(!nowFine, 'and set-up opens again at once', `set-up still refused after paying: ${nowFine?.message}`)
    await admin.from('venues').delete().eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
    check(s.subscription.interval === 'month' && s.subscription.teams_billed === TEAMS && s.subscription.payment_method.type === 'au_becs_debit' && s.subscription.payment_method.last4 === '3456', 'the page shows the plan, the teams billed and the bank account it is debited from (last digits only)')
    check((await admin.rpc('billing_record', { p_academy: DEMO_ACADEMY, p: rec() })).data === 'same', 'the same news twice changes nothing')
    check((await admin.rpc('billing_record', { p_academy: DEMO_ACADEMY, p: rec({ subscription: 'sub_suite_old', status: 'cancelled' }) })).data === 'stale' && (await state('owner')).standing.phase === 'active', 'news of an older subscription ending does not end the one the club runs on')

    const inv = { stripe_invoice_id: 'in_suite_1', number: 'SUITE-0001', status: 'paid', currency: 'aud', total_cents: TEAMS * 500, gst_cents: Math.round((TEAMS * 500) / 11), amount_paid_cents: TEAMS * 500,
      lines: [{ description: `${TEAMS} × Squadroom for Demo Academy (at $5.00 / month)`, quantity: TEAMS, unit_cents: 500, amount_cents: TEAMS * 500, period_start: new Date().toISOString(), period_end: end }],
      issued_at: new Date().toISOString(), due_at: new Date().toISOString(), paid_at: new Date().toISOString(), attempted: true }
    const { data: invId } = await admin.rpc('billing_invoice_record', { p_academy: DEMO_ACADEMY, p: inv })
    s = await state('owner')
    check(invId && s.invoices.length === 1 && s.invoices[0].number === 'SUITE-0001' && s.invoices[0].status === 'paid', 'its invoice is listed on the billing page')
    const one = (await rpc('owner', 'billing_invoice', { p_invoice: invId })).data
    check(one && one.buyer.name === 'Demo Academy Incorporated' && one.buyer.abn === '98765432109' && one.seller.placeholder === true && one.gst_cents === inv.gst_cents && !('stripe_invoice_id' in one),
      'the tax invoice is made out to the club’s details, with the GST, and the seller’s identity marked a placeholder (Joey has not set it)')
    check((await rpc('parent', 'billing_invoice', { p_invoice: invId })).data === null && (await rpc('other', 'billing_invoice', { p_invoice: invId })).data === null, 'a parent and another club’s owner cannot open it')

    // Coach Pro on the bill, and the two billing decisions — on a squad of the suite's own: the demo's squads are
    // lent Coach Pro by other suites on the shared database, and this must not be moved under its feet.
    const { data: proTeam } = await admin.from('teams').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} pro squad`, age_group: 'U8' }).select('id').single()
    const PRO = proTeam.id
    const cp = await admin.rpc('coach_pro_bill', { p_team: PRO, p_on: true, p_profile: idOf('owner') })
    let [g] = await runSql(`select app_private.coach_pro_on('${PRO}') as on_`)
    check(cp.data === 'added' && g.on_ === true, 'Coach Pro for a team joins the club’s bill: it is on, with no subscription of its own')
    check((await rpc('owner', 'coach_pro_bill', { p_team: PRO, p_on: true })).error, 'only the server puts a team on the bill (the route asks who is asking first)')
    s = await state('owner')
    check(s.coach_pro.on_bill === 1 && s.coach_pro.teams.find((t) => t.id === PRO)?.source === 'bill', 'the billing page counts it as a line of the bill')
    const { data: jobs } = await admin.from('billing_jobs').select('kind').contains('payload', { academy_id: DEMO_ACADEMY }).is('done_at', null)
    check(jobs.some((j) => j.kind === 'sync_club_bill'), 'and the bill is queued to be counted again at Stripe')

    const failedAt = new Date(Date.now() - 2 * 86400000).toISOString()
    const pd = await admin.rpc('billing_record', { p_academy: DEMO_ACADEMY, p: rec({ status: 'past_due', unpaid_since: failedAt }) })
    ;[g] = await runSql(`select app_private.coach_pro_on('${PRO}') as on_, (select status from public.team_coach_pro where team_id = '${PRO}') as status`)
    s = await state('owner')
    check(pd.data === 'past_due' && s.standing.phase === 'unpaid' && s.standing.why === 'payment_failed' && s.standing.days === 2, 'a failed payment: the club is two days overdue (counted from the invoice’s day, not from today)')
    check(g.status === 'past_due' && g.on_ === true, 'DECISION 1 — Coach Pro keeps working for seven days after a failed payment')
    await admin.from('team_coach_pro').update({ past_due_since: new Date(Date.now() - 8 * 86400000).toISOString() }).eq('team_id', PRO)
    ;[g] = await runSql(`select app_private.coach_pro_on('${PRO}') as on_`)
    check(g.on_ === false, 'and is off from the eighth day until it is paid')
    const back = await admin.rpc('billing_record', { p_academy: DEMO_ACADEMY, p: rec() })
    ;[g] = await runSql(`select app_private.coach_pro_on('${PRO}') as on_, (select past_due_since from public.team_coach_pro where team_id = '${PRO}') as since`)
    check(back.data === 'recovered' && g.on_ === true && g.since === null && (await state('owner')).standing.phase === 'active', 'paid again: the club is active and Coach Pro is back on, its grace clock cleared')

    // The same grace for a team that buys Coach Pro by itself (0450's writer).
    await admin.from('team_coach_pro').delete().eq('team_id', PRO)
    const own = (status, end_) => admin.rpc('coach_pro_record', { p_team: PRO, p_status: status, p_profile: idOf('coach'), p_customer: 'cus_suite_2', p_subscription: 'sub_suite_cp', p_session: null, p_period_end: end_, p_cancel_at_period_end: false, p_price_cents: 1000, p_currency: 'aud', p_interval: 'month' })
    await own('active', end)
    await own('past_due', end)
    ;[g] = await runSql(`select app_private.coach_pro_on('${PRO}') as on_, (select past_due_since is not null from public.team_coach_pro where team_id = '${PRO}') as since`)
    check(g.on_ === true && g.since === true, 'a team’s own subscription whose card fails: still on (it used to switch off at once)')
    const { data: first } = await admin.from('team_coach_pro').select('past_due_since').eq('team_id', PRO).single()
    await sleep(1100)
    await own('past_due', end)
    const { data: again } = await admin.from('team_coach_pro').select('past_due_since').eq('team_id', PRO).single()
    check(first.past_due_since === again.past_due_since, 'Stripe retrying the card does not restart the seven days')
    await admin.from('team_coach_pro').update({ past_due_since: new Date(Date.now() - 7.1 * 86400000).toISOString() }).eq('team_id', PRO)
    ;[g] = await runSql(`select app_private.coach_pro_on('${PRO}') as on_`)
    check(g.on_ === false, 'seven days on, it is off')

    // DECISION 2: a deleted or ended team's subscription is cancelled at Stripe.
    await own('active', end)
    const { data: t } = await admin.from('teams').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} ends`, age_group: 'U8' }).select('id').single()
    await admin.rpc('coach_pro_record', { p_team: t.id, p_status: 'active', p_profile: idOf('coach'), p_customer: 'cus_suite_3', p_subscription: 'sub_suite_ends', p_session: null, p_period_end: end, p_cancel_at_period_end: false, p_price_cents: 1000, p_currency: 'aud', p_interval: 'month' })
    await admin.from('teams').update({ status: 'ended', ended_at: new Date().toISOString() }).eq('id', t.id)
    const { data: j1 } = await admin.from('billing_jobs').select('kind, payload').eq('dedupe_key', 'cancel_coach_pro:sub_suite_ends').maybeSingle()
    const { data: row } = await admin.from('team_coach_pro').select('status').eq('team_id', t.id).single()
    check(j1?.kind === 'cancel_coach_pro' && j1.payload.reason === 'team_ended' && row.status === 'cancelled', 'DECISION 2 — a team that ENDS: its Coach Pro is off and its subscription is queued to be cancelled at Stripe')
    const { data: t2 } = await admin.from('teams').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} deleted`, age_group: 'U8' }).select('id').single()
    await admin.rpc('coach_pro_record', { p_team: t2.id, p_status: 'active', p_profile: idOf('coach'), p_customer: 'cus_suite_4', p_subscription: 'sub_suite_deleted', p_session: null, p_period_end: end, p_cancel_at_period_end: false, p_price_cents: 1000, p_currency: 'aud', p_interval: 'month' })
    await admin.from('teams').delete().eq('id', t2.id)
    const { data: j2 } = await admin.from('billing_jobs').select('kind, payload').eq('dedupe_key', 'cancel_coach_pro:sub_suite_deleted').maybeSingle()
    check(j2?.kind === 'cancel_coach_pro' && j2.payload.reason === 'team_deleted' && j2.payload.subscription === 'sub_suite_deleted', 'a team that is DELETED: the queue row outlives it and still names the subscription to cancel')
    await admin.from('teams').delete().eq('id', t.id)
    await admin.from('team_coach_pro').delete().eq('team_id', PRO)
    await admin.from('teams').delete().eq('id', PRO)

    const cancel = await admin.rpc('billing_record', { p_academy: DEMO_ACADEMY, p: rec({ cancel_at_period_end: true }) })
    s = await state('owner')
    check(cancel.data === 'ending' && s.standing.phase === 'ending' && s.subscription.cancel_at_period_end === true && s.standing.read_only === false, 'cancel any time: “ending” — paid to the period’s end, nothing limited, nothing more charged')
    const { data: hist } = await admin.from('org_billing_history').select('action').eq('academy_id', DEMO_ACADEMY).order('id')
    check(['started', 'past_due', 'recovered', 'ending'].every((x) => hist.some((h) => h.action === x)), `every change is kept in the club's billing history (${[...new Set(hist.map((h) => h.action))].join(', ')})`)
  }

  // ------------------------------------------------------------------ 7
  head('7. The routes')
  {
    for (const path of ['checkout', 'confirm', 'cancel', 'payment-method', 'coach-pro']) {
      const r = await api(null, `/api/billing/${path}`, { academyId: DEMO_ACADEMY, teamId: U8, sessionId: 'cs_test_x' })
      if (r.status !== 401 && r.status !== 503) bad(`/api/billing/${path} with no session answered ${r.status}`)
    }
    ok('checkout, confirm, cancel, payment-method and coach-pro refuse a stranger')
    const noKey = (await api(null, '/api/billing/checkout', { academyId: DEMO_ACADEMY })).status === 503
    if (noKey) ok('this server has no Stripe TEST key: every billing route says “not switched on” (the rest of this section needs one)')
    else {
      const p1 = await api('parent', '/api/billing/checkout', { academyId: DEMO_ACADEMY, interval: 'month' })
      const p2 = await api('parent', '/api/billing/cancel', { academyId: DEMO_ACADEMY })
      const p3 = await api('parent', '/api/billing/payment-method', { academyId: DEMO_ACADEMY })
      const p4 = await api('parent', '/api/billing/coach-pro', { teamId: U8, on: true })
      const p5 = await api('other', '/api/billing/checkout', { academyId: DEMO_ACADEMY, interval: 'month' })
      check([p1, p2, p3, p4, p5].every((r) => r.status === 403 && /owner or Treasurer/.test(r.data?.error ?? '')), 'a parent, and another club’s owner, are told to ask the club’s owner or Treasurer — and are offered nothing to pay', `answers: ${[p1, p2, p3, p4, p5].map((r) => `${r.status} ${r.data?.error}`).join(' | ')}`)
      const bad1 = await api('owner', '/api/billing/checkout', { academyId: 'nope' })
      const bad2 = await api('owner', '/api/billing/confirm', { sessionId: 'cs_live_abc' })
      check(bad1.status === 400 && bad2.status === 400, 'a bad club id, and a session id that is not a test session, are refused before Stripe is asked anything')
      const dup = await api('owner', '/api/billing/checkout', { academyId: DEMO_ACADEMY, interval: 'month' })
      check(dup.status === 409 && /already has a subscription/.test(dup.data?.error ?? ''), 'a club that is subscribed is not sold a second subscription')
    }
    const d1 = await api(null, '/api/billing/drain', {})
    const d2 = await api(null, '/api/billing/drain', {}, { authorization: 'Bearer not-the-key' })
    const d3 = await api('owner', '/api/billing/drain', {})
    check(d1.status === 404 && d2.status === 404 && d3.status === 404, 'the queue’s door opens to the service-role key only: a stranger, a wrong key and an owner’s session all get 404')

    const post = (body, headers) => fetch(`${BASE}/api/billing/webhook`, { method: 'POST', headers, body }).then(async (r) => ({ status: r.status, text: await r.text() }))
    const probe = await post('{}', {})
    if (probe.status === 503) {
      check(/not set up on this deployment/.test(probe.text), 'the webhook: with no STRIPE_BILLING_WEBHOOK_SECRET it refuses politely (503) and records nothing')
    } else {
      check(probe.status === 400, 'the webhook: an event with no signature is refused')
      const body = JSON.stringify({ id: 'evt_suite', object: 'event', type: 'charge.succeeded', livemode: false, data: { object: { id: 'ch_suite' } } })
      const sign = (secret, b, t = Math.floor(Date.now() / 1000)) => `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${b}`).digest('hex')}`
      const wrong = await post(body, { 'stripe-signature': sign('whsec_not_the_one', body) })
      check(wrong.status === 400, 'signed with another endpoint’s secret: refused')
      if (WEBHOOK_SECRET) {
        const good = await post(body, { 'stripe-signature': sign(WEBHOOK_SECRET, body) })
        check(good.status === 200 && /"ignored":true/.test(good.text), 'properly signed, about something that is not billing: heard, ignored, 200')
        const tampered = await post(body.replace('ch_suite', 'ch_other'), { 'stripe-signature': sign(WEBHOOK_SECRET, body) })
        check(tampered.status === 400, 'a body changed after signing: refused')
        const old = await post(body, { 'stripe-signature': sign(WEBHOOK_SECRET, body, Math.floor(Date.now() / 1000) - 3600) })
        check(old.status === 400, 'a signature an hour old (a replay): refused')
      } else {
        console.log('  (BILLING_WEBHOOK_SECRET_UNDER_TEST not given: the signed-event checks are skipped; the server has a secret this suite does not know)')
      }
    }
  }

  // ------------------------------------------------------------------ 8
  head('8. The screens')
  {
    browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
    const pageFor = async (who, theme = 'light', width = 375) => {
      const ctx = await browser.createBrowserContext()
      const page = await ctx.newPage()
      await page.setViewport({ width, height: width > 1000 ? 900 : 812, deviceScaleFactor: 2 })
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }])
      await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(people[who].session)).toString('base64'), domain: new URL(BASE).hostname, path: '/' })
      await page.evaluateOnNewDocument((o) => { try { localStorage.setItem('squadroom.org', o) } catch {} }, DEMO_ACADEMY)
      return { ctx, page }
    }
    const go = async (page, path, wait) => {
      // Another suite on the shared database may strip a demo club's features while it looks at the bare club
      // (scripts/_extras.mjs `bare`), and the marker rides there: put right before every page that reads it.
      await admin.rpc('billing_refresh_markers')
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 60000 }).catch(() => null)
      if (wait) await page.waitForSelector(wait, { timeout: 20000 }).catch(() => null)
      await sleep(700)
    }
    const text = (page, sel) => page.$eval(sel, (e) => e.textContent).catch(() => null)
    const moreRows = (page) => page.$$eval('[data-more-row]', (as) => as.map((a) => a.dataset.moreRow))
    const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
    const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true })
    const both = async (who, path, wait, name, after) => {
      for (const theme of ['light', 'dark']) {
        const { ctx, page } = await pageFor(who, theme)
        await go(page, path, wait)
        if (after) await after(page)
        if (!(await fits(page))) bad(`${name} (${theme}) is wider than 375px`)
        await shot(page, `${name}-${theme}`)
        await ctx.close()
      }
    }

    // (the club is "ending" here: paid, cancelled) — the paid page, the tax invoice
    await both('owner', '/more/billing', '[data-billing-screen]', 'billing-subscribed')
    {
      const { ctx, page } = await pageFor('owner')
      await go(page, '/more/billing', '[data-billing-screen]')
      const t = await text(page, '[data-billing-screen]')
      check(/Cancelled\. Nothing more will be charged/.test(t) && /Bank account ending 3456/.test(t) && /Keep my subscription/.test(t) && /No lock-in/.test(t), 'a subscribed club’s page: where it stands, the bank account, Keep my subscription, “No lock-in”')
      check(/Tax invoice SUITE-0001/.test(t) && new RegExp(`${TEAMS} teams`).test(t) && /Parents never pay Squadroom/.test(t), 'its invoices, the teams counted, and “Parents never pay Squadroom”')
      await page.$eval('[data-invoice-row]', (e) => e.click())
      await page.waitForSelector('[data-tax-invoice]', { timeout: 20000 }).catch(() => null)
      const inv = await text(page, '[data-tax-invoice]')
      check(inv && /Tax invoice/.test(inv) && /ABN to come/.test(inv) && /ABN 98 765 432 109/.test(inv) && /Total includes GST of \$/.test(inv) && /PLACEHOLDER/.test(inv), 'the tax invoice page: “Tax invoice”, both parties and ABNs, the GST line — and the placeholder warning while Squadroom’s ABN is not set')
      const id = page.url().split('/').pop()
      await ctx.close()
      await both('owner', `/more/billing/invoice/${id}`, '[data-tax-invoice]', 'tax-invoice')
    }

    // back to the free start
    await admin.from('org_billing_invoices').delete().eq('academy_id', DEMO_ACADEMY)
    await admin.from('org_billing').delete().eq('academy_id', DEMO_ACADEMY)
    await admin.from('org_billing_reminders').delete().eq('academy_id', DEMO_ACADEMY)
    await both('owner', '/more/billing', '[data-billing-screen]', 'billing-free-start')
    {
      const { ctx, page } = await pageFor('owner')
      await go(page, '/more', '[data-more-row="billing"]')
      const rows = await moreRows(page)
      check(rows.includes('billing') && !(await page.$('[data-billing-banner]')), 'More, in the free start: a Billing row for the owner, and no banner (nothing is owed)')
      await go(page, '/more/billing', '[data-billing-screen]')
      const t = await text(page, '[data-billing-screen]')
      check(/Free until/.test(t) && /No card needed/.test(t) && /Set up payment/.test(t) && /Monthly/.test(t) && /Yearly/.test(t) && /BECS Direct Debit/.test(t) && /Placeholder price/i.test(t), 'the free start page: free until a day, no card needed, monthly or yearly, card or BECS — and the price flagged a placeholder')
      await ctx.close()
    }

    // read-only
    await makeReadOnly(admin, DEMO_ACADEMY)
    await both('owner', '/more/billing', '[data-billing-screen]', 'billing-read-only')
    await both('owner', '/more', '[data-billing-banner]', 'more-read-only-banner')
    {
      const { ctx, page } = await pageFor('owner')
      await go(page, '/more', '[data-billing-banner]')
      const b = await text(page, '[data-billing-banner]')
      check(b && /read-only until the Squadroom bill is paid/.test(b) && b.includes(FAMILIES_LINE), `the owner's More carries the line: "${b?.slice(0, 70)}…"`)
      await go(page, '/more/billing', '[data-billing-screen]')
      const t = await text(page, '[data-billing-screen]')
      check(/Club set-up is read-only until it is paid/.test(t) && t.includes(FAMILIES_LINE) && /Pay now/.test(t), 'the billing page says read-only, promises families are not affected, and offers Pay now')
      // The sentence, where an admin meets it: adding a team.
      await go(page, '/admin/teams', '[data-add-team]')
      const opened = await page.$eval('[data-add-team]', (e) => { e.scrollIntoView({ block: 'center' }); e.click(); return true }).catch(() => false)
      await sleep(500)
      const field = await page.$('input[placeholder="U8 SPL"]')
      if (opened && field) {
        await field.type(`${TAG} from the screen`)
        await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^(add|create|save)/i.test(x.textContent.trim()) && !x.disabled && !x.hasAttribute('data-add-team')); b?.click() })
        await sleep(2500)
        const said = await page.evaluate(() => document.body.innerText)
        check(said.includes('Club set-up is read-only') && said.includes('Families are not affected'), 'adding a team on the screen shows the admin the sentence, in full')
        await shot(page, 'add-team-refused-light')
      } else {
        bad('could not open the Add a team form to show the sentence on a screen')
      }
      await ctx.close()
    }
    {
      // A parent, in a browser, at a club 31+ days overdue: nothing of billing, and Home, Fixtures and Chat open.
      const { ctx, page } = await pageFor('parent')
      const refusals = []
      page.on('response', async (r) => { if (r.status() >= 400 && /rest\/v1|\/api\//.test(r.url())) { const b = await r.text().catch(() => ''); if (/read-only|SQ402/.test(b)) refusals.push(r.url()) } })
      await go(page, '/', 'main, [data-home]')
      const home = await page.evaluate(() => document.body.innerText)
      await go(page, '/calendar', 'main')
      const fixtures = await page.evaluate(() => document.body.innerText)
      await go(page, '/chat', 'main')
      const chat = await page.evaluate(() => document.body.innerText)
      await go(page, '/more', '[data-more-row]')
      const rows = await moreRows(page)
      const more = await page.evaluate(() => document.body.innerText)
      // An ended season's chat says "Read-only · season ended" (0279): that is the season's, not a bill's.
      const said = [['Home', home], ['Fixtures', fixtures], ['Chat', chat], ['More', more]]
        .map(([name, t]) => [name, /club set-up is read-only|read-only|overdue|Squadroom bill/i.exec(t.replace(/Read-only · season ended/gi, ''))])
        .filter(([, m]) => m)
        .map(([name, m]) => `${name}: “${m.input.slice(Math.max(0, m.index - 40), m.index + 60).replace(/\s+/g, ' ')}”`)
      check(said.length === 0 && !rows.includes('billing') && !(await page.$('[data-billing-banner]')) && refusals.length === 0,
        'a parent’s Home, Fixtures, Chat and More say nothing of a bill, show no Billing row or banner, and no request of theirs is refused', `${said.join('; ') || 'no word of a bill'}; rows ${rows.join(',')}; banner ${Boolean(await page.$('[data-billing-banner]'))}; refusals ${refusals.join(' ')}`)
      check(home.length > 40 && fixtures.length > 40 && chat.length > 40, 'and each of them drew')
      await shot(page, 'parent-more-club-overdue-light')
      await go(page, '/more/billing', '[data-billing-ask]')
      check(/nothing for you to pay/.test((await text(page, '[data-billing-ask]')) ?? ''), 'a parent who types the billing address is told there is nothing for them to pay')
      await ctx.close()
      const c = await pageFor('coach')
      await go(c.page, '/more', '[data-more-row]')
      check(!(await moreRows(c.page)).includes('billing') && !(await c.page.$('[data-billing-banner]')), 'a coach’s More has no Billing row and no banner')
      await c.ctx.close()
    }

    // Joey's page. A suite never signs in as Joey, so: (1) a demo owner finds nothing there; (2) the page is
    // drawn at 1440 and 375 from made-up figures handed to it in place of the database's answer.
    {
      const { ctx, page } = await pageFor('owner', 'light', 1440)
      await go(page, '/platform/billing', '[data-platform-billing-none], [data-platform-billing]')
      check(/Nothing here for you/.test((await text(page, '[data-platform-billing-none]')) ?? ''), 'a club’s owner who opens /platform/billing finds “Nothing here for you”')
      await ctx.close()
      const fixture = JSON.parse(readFileSync('scripts/fixtures/platform-billing.json', 'utf8'))
      for (const [width, theme] of [[1440, 'light'], [1440, 'dark'], [375, 'light'], [375, 'dark']]) {
        const p = await pageFor('owner', theme, width)
        await p.page.setRequestInterception(true)
        p.page.on('request', (r) => {
          const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
          if (r.url().includes('/rest/v1/rpc/platform_billing')) r.respond(r.method() === 'OPTIONS' ? { status: 204, headers: cors } : { status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(fixture) })
          else r.continue()
        })
        await go(p.page, '/platform/billing', '[data-platform-billing]')
        if (width === 1440 && theme === 'light') {
          const t = (await text(p.page, '[data-platform-billing]')) ?? ''
          check(/Billing is OFF/.test(t) && /MRR/.test(t) && /Free starts ending in 14 days/.test(t) && /Overdue/.test(t) && /Clubs \(Coach Pro, per team\)/.test(t) && /Parents \(per child\)/.test(t) && /Store fees/.test(t) && (t.match(/Placeholder/g) ?? []).length >= 3,
            'Joey’s page (made-up figures): billing on/off, MRR and revenue, free starts ending, overdue, Analysis Pro split three ways, placeholders flagged')
          const n = await p.page.$$eval('[data-platform-orgs] > li', (l) => l.length)
          check(n === fixture.organisations.length, `every organisation is a row with its plan, status, teams and MRR (${n})`)
          await p.page.$eval('[data-org-edit]', (e) => e.click())
          await sleep(300)
          check(Boolean(await p.page.$('[data-deal-editor] [data-pilot]')) && Boolean(await p.page.$('[data-deal-editor] [data-free="true"]')), 'a deal for one organisation: free or billed, its own price, its free start, the pilot')
          await p.page.$eval('[data-org-edit]', (e) => e.click())
        }
        if (!(await fits(p.page))) bad(`the platform billing page overflows at ${width}px (${theme})`)
        await shot(p.page, `platform-billing-${width}-${theme}`)
        await p.ctx.close()
      }
    }
  }
} finally {
  await tidy()
}

head('9. Left as found')
{
  const after = await billingIsDormant(admin)
  check(after.live === false && JSON.stringify(after.pilot.sort()) === JSON.stringify(before.pilot.sort()), 'billing is off and the pilot is as it was')
  const { count: markers } = await admin.from('academy_extras').select('academy_id', { count: 'exact', head: true }).eq('feature', 'billing').in('academy_id', [DEMO_ACADEMY, DEMO_LEAGUE])
  const { count: rows } = await admin.from('org_billing').select('academy_id', { count: 'exact', head: true }).in('academy_id', [DEMO_ACADEMY, DEMO_LEAGUE])
  const { count: left } = await admin.from('teams').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  const { count: teamsNow } = await admin.from('teams').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).eq('status', 'active')
  const { count: notes } = await admin.from('notification_queue').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).eq('kind', 'billing')
  check(markers === 0 && rows === 0 && left === 0 && teamsNow === TEAMS && notes === 0, 'the demo club has no marker, no billing row, no test team, its teams as before and no billing notification', `markers ${markers} rows ${rows} test teams ${left} teams ${teamsNow}/${TEAMS} notifications ${notes}`)
  const now = await snapshotCoachPro(admin, U8)
  check(JSON.stringify(now.row) === JSON.stringify(cpWas.row), 'the U8s’ Coach Pro is as it was')
  const { data: settingsNow } = await admin.from('platform_settings').select('key, value').like('key', 'billing_%')
  check(JSON.stringify((settingsNow ?? []).sort((a, b) => a.key.localeCompare(b.key))) === JSON.stringify((settingsWas ?? []).sort((a, b) => a.key.localeCompare(b.key))), 'every billing setting is as it was')
}

console.log(process.exitCode ? '\n\x1b[31mFAILED\x1b[0m' : '\n\x1b[32mSquadroom bills clubs and academies, and never a family.\x1b[0m')
