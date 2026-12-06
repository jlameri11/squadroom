// Run: node --env-file=.env.local scripts/test-features.mjs
//   (needs the app running — npm run dev, or serve:test)
//
// What a club has (Joey, 10 Nov and 1 Dec 2026; docs/SIMPLICITY.md; 0242,
// 0307, 0321). A feature outside the core is on only once the club ADDED it,
// on the screen and in the database's own gates alike. On squadroom-dev, at
// Demo Academy with nothing added: Sponsors is off in the database and on no
// screen; a parent cannot add it; the Head of academy adds it — the list,
// More, the old layout's Admin hub and the activity log all say so — and one
// tap takes it away again. The old address (Settings → Features) opens the
// one list. The demo's list is put back as it was found.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { signInBoth } from './_auth.mjs'
import { bare } from './_extras.mjs'
import { resolveBaseUrl } from './_base-url.mjs'

const BASE = await resolveBaseUrl()
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const ref = URL_.split('//')[1].split('.')[0]
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => { console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }
const note = (m) => console.log(`  \x1b[2m… ${m}\x1b[0m`)
const head = (m) => console.log(`\n${m}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const DEMO_ACADEMY = '00000000-0000-0000-0000-0000000a0001'

const owner = await signInBoth(admin, 'head@squadroom-demo.test')
const sam = await signInBoth(admin, 'p61400000011@squadroom.invalid')
if (!owner || !sam) {
  console.log("  could not sign in — the project's auth rate limit, not a failure")
  process.exit(2)
}
const putBack = await bare(admin, [DEMO_ACADEMY])
const STARTED = new Date().toISOString()
async function tidy() {
  await admin.from('activity_log').delete().eq('academy_id', DEMO_ACADEMY).in('action', ['feature.added', 'feature.removed']).eq('subject_name', 'sponsors').gte('at', STARTED)
  await putBack()
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
async function open(who, path, waitFor, layout) {
  const context = await browser.createBrowserContext()
  const page = await context.newPage()
  await page.setViewport({ width: 375, height: 812 })
  await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(who.session)).toString('base64'), domain: 'localhost', path: '/' })
  await page.evaluateOnNewDocument((o, l) => { try { localStorage.setItem('squadroom.org', o); if (l) localStorage.setItem('squadroom.simple', l) } catch {} }, DEMO_ACADEMY, layout ?? null)
  await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 90000 })
  if (waitFor) await page.waitForSelector(waitFor, { timeout: 20000 }).catch(() => null)
  await sleep(400)
  return { context, page }
}

try {
  head('1. Nothing added: off in the database; a parent cannot add; the owner adds Sponsors')
  const { data: before } = await owner.client.rpc('features_off', { p_academy: DEMO_ACADEMY })
  ;(before ?? []).includes('sponsors') && (before ?? []).includes('polls') ? ok('a club that added nothing has Sponsors and Polls off in the database') : bad(`off list of a bare club: ${JSON.stringify(before)}`)
  !(before ?? []).includes('registrations_csv') ? ok('the registrations spreadsheet is core: never off') : bad('the core is listed off')
  const { error: parentAdd } = await sam.client.rpc('set_extra', { p_academy: DEMO_ACADEMY, p_feature: 'sponsors', p_on: true })
  parentAdd?.code === '42501' ? ok('a parent cannot add a feature') : bad(`parent added: ${parentAdd?.message ?? 'allowed'}`)
  const { error: parentOld } = await sam.client.rpc('set_feature', { p_academy: DEMO_ACADEMY, p_feature: 'sponsors', p_enabled: true })
  parentOld?.code === '42501' ? ok('nor by the old switch') : bad(`parent flipped the old switch: ${parentOld?.message ?? 'allowed'}`)
  {
    const { context, page } = await open(owner, '/admin', '[data-org]', 'off')
    const rows = await page.$$eval('a[href="/admin/sponsors"]', (as) => as.length)
    rows === 0 ? ok('the old layout\'s Admin hub has no Sponsors row') : bad('a feature nobody added is on the old hub')
    await context.close()
  }
  const { error: add } = await owner.client.rpc('set_extra', { p_academy: DEMO_ACADEMY, p_feature: 'sponsors', p_on: true })
  add ? bad(`add: ${add.message}`) : ok('the owner adds Sponsors')
  const { data: now } = await sam.client.rpc('features_off', { p_academy: DEMO_ACADEMY })
  const { data: have } = await sam.client.rpc('extras_on', { p_academy: DEMO_ACADEMY })
  !(now ?? []).includes('sponsors') && (have ?? []).includes('sponsors') ? ok('the database has it on, for everyone in the club') : bad(`off ${JSON.stringify(now)} · added ${JSON.stringify(have)}`)
  const { data: logged } = await owner.client.from('activity_log').select('action').eq('academy_id', DEMO_ACADEMY).eq('action', 'feature.added').eq('subject_name', 'sponsors').gte('at', STARTED).limit(1)
  ;(logged ?? []).length === 1 ? ok('and the activity log says who did it') : bad('no log row for the add')

  head('2. Added means it is there; everything else still is not')
  {
    const { context, page } = await open(owner, '/admin', '[data-org]', 'off')
    const rows = await page.$$eval('a[href="/admin/sponsors"]', (as) => as.length)
    const kit = await page.$$eval('a[href="/admin/kit"]', (as) => as.length)
    rows === 1 ? ok('the old layout\'s Admin hub has the Sponsors row') : bad(`sponsors rows on the hub: ${rows}`)
    kit === 0 ? ok('and no Kit list row (nobody added it)') : bad(`kit rows: ${kit}`)
    await context.close()
  }
  {
    const { context, page } = await open(owner, '/settings/features', '[data-add-features]')
    page.url().endsWith('/more/features') ? ok('Settings → Features opens More → Add features, the one list') : bad(`the old address went to ${page.url()}`)
    const state = await page.$eval('[data-extra="sponsors"]', (e) => e.dataset.on).catch(() => null)
    state === '1' ? ok('which shows Sponsors added') : bad(`the list shows sponsors: ${state}`)
    const count = await page.$$eval('[data-extra]', (ls) => ls.length)
    count >= 20 ? ok(`${count} features offered, each with its line`) : bad(`features offered: ${count}`)
    await page.click('[data-extra="sponsors"] button')
    await page.waitForFunction(() => document.querySelector('[data-extra="sponsors"]')?.dataset.on === '0', { timeout: 15000 }).then(() => ok('one tap takes it away again')).catch(() => bad('the tap did not remove it'))
    await sleep(1500)
    const refused = await page.$eval('[role="alert"]', (e) => e.textContent).catch(() => null)
    refused ? bad(`the screen says: ${refused}`) : ok('and the screen reports no refusal')
    const fits = await page.evaluate(() => document.scrollingElement.scrollWidth <= window.innerWidth + 1)
    fits ? ok('fits 375px') : bad('wider than the phone')
    await context.close()
  }
  let after = null
  for (let i = 0; i < 20; i++) {
    ;({ data: after } = await owner.client.rpc('features_off', { p_academy: DEMO_ACADEMY }))
    if ((after ?? []).includes('sponsors')) break
    await sleep(300)
  }
  ;(after ?? []).includes('sponsors') ? ok('Sponsors is off again in the database') : bad(`still on: ${JSON.stringify(after)}`)
  {
    const { context, page } = await open(sam, '/more/features', null)
    await sleep(1500)
    const buttons = await page.$$eval('[data-extra] button:not([disabled])', (b) => b.length)
    buttons === 0 ? ok('a parent has no button to add a feature with') : bad(`a parent is offered ${buttons} Add buttons`)
    await context.close()
  }
} finally {
  await browser.close()
  await tidy()
}
console.log(process.exitCode ? '' : '\n  \x1b[32ma feature outside the core is there once added, and only then\x1b[0m\n')
