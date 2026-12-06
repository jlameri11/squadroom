// Run: node --env-file=.env.local scripts/time-screens.mjs
//   TIME_BASE=http://localhost:3100   (default; a production build — npm run serve:test)
//   RUNS=3                            (cold + warm visits per screen; the median is reported)
//   JSON=path                         (also write the numbers there)
//   THROTTLE=fast4g                   (the "Feels instant" brief: Chrome's Fast 4G profile —
//                                      9 Mbps down, 1.5 up, 165 ms latency — and a 4× slower CPU,
//                                      which is roughly a mid-range phone on a good mobile signal)
//
// The first half of the scale test (Joey, 5 Nov: "time the key screens —
// parent Home, Chat, Fixtures, Admin, ladder, match centre — target under 1
// second each"). Not a pass/fail suite, which is why it is not test-*: on
// the dev data it finds the screens that do too much — too many requests,
// requests one after another that could be one — and on the big dataset
// (once the Supabase token and a branch exist, NEEDS JOEY #18) the same
// numbers say whether a screen holds up.
//
// For each screen, as the person who uses it, in a fresh browser (cold:
// nothing cached) and again in the same one (warm: what opening the app the
// second time is like):
//   ready     ms from navigation until the loading skeleton has gone AND no
//             request to the database has been in flight for 400 ms;
//   requests  calls to the database (REST, RPC, auth, storage) on the way;
//   slowest   the single slowest of them;
//   repeated  the same call made more than once for one screen — the
//             pattern that turns 50 messages into 50 requests.
import { createClient } from '@supabase/supabase-js'
import puppeteer, { PredefinedNetworkConditions } from 'puppeteer-core'
import { writeFileSync } from 'node:fs'
import { signInBoth } from './_auth.mjs'

const BASE = process.env.TIME_BASE ?? 'http://localhost:3100'
const RUNS = Math.max(1, Number(process.env.RUNS ?? 3))
const THROTTLE = process.env.THROTTLE === 'fast4g'
/** A phone on 4G: Chrome's Fast 4G network profile and a 4× slower CPU. */
async function throttle(page) {
  if (!THROTTLE) return
  await page.emulateNetworkConditions(PredefinedNetworkConditions['Fast 4G'])
  await page.emulateCPUThrottling(4)
}
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const SUPA = new URL(URL_).host
const ref = SUPA.split('.')[0]
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const DEMO_ACADEMY = '00000000-0000-0000-0000-0000000a0001'
const SPL_ORG = '00000000-0000-0000-0000-0000000a0003'
const U8 = '00000000-0000-0000-0000-0000000d0008'

const probe = await fetch(`${BASE}/signin`).catch(() => null)
if (!probe?.ok) {
  console.log(`  nothing answers at ${BASE} — start a production build first: npm run serve:test`)
  process.exit(2)
}

const { data: u8chat } = await admin.from('channels').select('id').eq('team_id', U8).eq('type', 'team').single()
const { data: game } = await admin.from('events').select('id').eq('team_id', U8).eq('type', 'match').is('cancelled_at', null)
  .gte('starts_at', new Date().toISOString()).order('starts_at').limit(1).maybeSingle()
const { data: spl } = await admin.from('competitions').select('id').eq('name', 'SPL Season 3').single()
const { data: pub } = await admin.from('competitions').select('public_slug').not('public_slug', 'is', null).not('published_at', 'is', null).limit(1).maybeSingle()

const who = {
  parent: await signInBoth(admin, 'p61400000011@squadroom.invalid'),
  coach: await signInBoth(admin, 'p61400000002@squadroom.invalid'),
  owner: await signInBoth(admin, 'joeylameri@outlook.com'),
  league: await signInBoth(admin, 'p61400000301@squadroom.invalid'),
}
if (Object.values(who).some((p) => !p)) {
  console.log("  could not sign everyone in — the project's auth rate limit")
  process.exit(2)
}

const SCREENS = [
  { name: 'Home', as: 'parent', path: '/', org: DEMO_ACADEMY },
  { name: 'Chat list', as: 'parent', path: '/chat', org: DEMO_ACADEMY },
  { name: 'U8 chat', as: 'parent', path: `/chat/${u8chat.id}`, org: DEMO_ACADEMY },
  { name: 'Fixtures', as: 'parent', path: '/calendar', org: DEMO_ACADEMY },
  ...(game ? [{ name: 'Next game', as: 'parent', path: `/calendar/${game.id}`, org: DEMO_ACADEMY }] : []),
  { name: 'Home', as: 'coach', path: '/', org: DEMO_ACADEMY },
  { name: 'Admin', as: 'coach', path: '/admin', org: DEMO_ACADEMY },
  { name: 'Admin', as: 'owner', path: '/admin', org: DEMO_ACADEMY },
  { name: 'Ladder', as: 'league', path: `/competitions/${spl.id}?tab=ladder`, org: SPL_ORG },
  ...(pub ? [{ name: 'Match centre', as: 'stranger', path: `/c/${pub.public_slug}`, org: null }] : []),
]

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })

function kindOf(u) {
  const p = new URL(u).pathname
  if (p.startsWith('/rest/v1/rpc/')) return `rpc ${p.slice('/rest/v1/rpc/'.length)}`
  if (p.startsWith('/rest/v1/')) return `rest ${p.slice('/rest/v1/'.length)}`
  if (p.startsWith('/auth/')) return `auth ${p.split('/').slice(3).join('/')}`
  if (p.startsWith('/storage/')) return 'storage'
  return p
}

async function visit(page, path) {
  const calls = []
  const inflight = new Map()
  const t0 = Date.now()
  let last = 0 // ms after t0 of the last database request starting or ending
  const onReq = (r) => {
    if (new URL(r.url()).host !== SUPA || r.method() === 'OPTIONS') return
    // A realtime socket is a request that never finishes: counting it kept
    // the game page "loading" for the whole thirty seconds (13 Nov 2026).
    if (r.resourceType() === 'websocket' || new URL(r.url()).pathname.startsWith('/realtime/')) return
    inflight.set(r, Date.now())
    last = Date.now() - t0
  }
  const onDone = (r) => {
    const t = inflight.get(r)
    if (t === undefined) return
    inflight.delete(r)
    last = Date.now() - t0
    calls.push({ kind: kindOf(r.url()), ms: Date.now() - t })
  }
  page.on('request', onReq)
  page.on('requestfinished', onDone)
  page.on('requestfailed', onDone)
  await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded', timeout: 90000 })
  // A page the server renders whole asks the database for nothing from the
  // browser: it is ready when the document is.
  const dcl = Date.now() - t0
  let ready = null
  let skeletonGone = null
  while (Date.now() - t0 < 30000) {
    const skeleton = await page.$('[data-skeleton]').catch(() => null)
    if (!skeleton && skeletonGone === null) skeletonGone = Date.now() - t0
    if (skeleton) skeletonGone = null
    // A request the previous page started and the navigation cut off can
    // stay "in flight" for puppeteer for good; one older than ten seconds
    // is not what this visit is waiting for (the warm chat list read 30 s
    // for that reason, 13 Nov 2026).
    const active = [...inflight.values()].filter((t) => t >= t0 && Date.now() - t < 10000).length
    // Not before the screen has asked for anything: a page whose shell is a
    // loading placeholder had no skeleton mark and no request yet at
    // DOMContentLoaded, and read as ready in 400 ms (Fixtures, 13 Nov 2026).
    // A page that truly asks for nothing (the match centre) is ready after
    // five quiet seconds.
    const asked = calls.length > 0 || inflight.size > 0 || Date.now() - t0 > 5000
    if (!skeleton && asked && active === 0 && Date.now() - t0 - last >= 400) {
      ready = Math.max(dcl, last, skeletonGone ?? 0)
      break
    }
    await new Promise((r) => setTimeout(r, 50))
  }
  page.off('request', onReq)
  page.off('requestfinished', onDone)
  page.off('requestfailed', onDone)
  const counts = {}
  for (const c of calls) counts[c.kind] = (counts[c.kind] ?? 0) + 1
  const repeated = Object.entries(counts).filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1])
  const slowest = calls.slice().sort((a, b) => b.ms - a.ms)[0] ?? null
  // `first` is when the skeleton went — the first content a person can read
  // (the brief's "first content under 1 s cold, 300 ms warm"); `ready` is
  // when the screen had settled, prefetching for the next tap included.
  return { ready: ready ?? 30000, first: skeletonGone ?? dcl, requests: calls.length, slowest, repeated }
}

const median = (xs) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)]
const results = []
// SCREEN=game,admin — only the screens whose name contains one of these.
const only = (process.env.SCREEN ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
for (const s of SCREENS.filter((s) => only.length === 0 || only.some((o) => s.name.toLowerCase().includes(o)))) {
  const colds = []
  const warms = []
  const firstColds = []
  const firstWarms = []
  let detail = null
  for (let run = 0; run < RUNS; run++) {
    const context = await browser.createBrowserContext()
    const page = await context.newPage()
    await page.setViewport({ width: 375, height: 812 })
    await throttle(page)
    const person = who[s.as]
    if (person) {
      await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(person.session)).toString('base64'), domain: 'localhost', path: '/' })
    }
    if (s.org) await page.evaluateOnNewDocument((o) => { try { localStorage.setItem('squadroom.org', o) } catch {} }, s.org)
    const cold = await visit(page, s.path)
    const warm = await visit(page, s.path)
    colds.push(cold.ready)
    warms.push(warm.ready)
    firstColds.push(cold.first)
    firstWarms.push(warm.first)
    if (run === 0) detail = cold
    await context.close()
  }
  results.push({ ...s, cold: median(colds), warm: median(warms), firstCold: median(firstColds), firstWarm: median(firstWarms), requests: detail.requests, slowest: detail.slowest, repeated: detail.repeated })
}
await browser.close()

const pad = (v, n) => String(v).padEnd(n)
console.log(`\n  ${BASE} · median of ${RUNS}${THROTTLE ? ' · Fast 4G, CPU 4× slower' : ''} · first content: under 1000 ms cold, 300 ms warm\n`)
console.log(`  ${pad('screen', 14)}${pad('as', 9)}${pad('first cold', 12)}${pad('first warm', 12)}${pad('settled cold', 14)}${pad('settled warm', 14)}${pad('requests', 10)}slowest`)
for (const r of results) {
  const flag = r.firstCold > 1000 || r.firstWarm > 300 ? ' ◀' : ''
  console.log(`  ${pad(r.name, 14)}${pad(r.as, 9)}${pad(r.firstCold, 12)}${pad(r.firstWarm, 12)}${pad(r.cold, 14)}${pad(r.warm, 14)}${pad(r.requests, 10)}${r.slowest ? `${r.slowest.kind} ${r.slowest.ms} ms` : '—'}${flag}`)
}
const repeats = results.filter((r) => r.repeated.length)
if (repeats.length) {
  console.log('\n  the same call more than once for one screen:')
  for (const r of repeats) console.log(`    ${r.name} (${r.as}): ${r.repeated.slice(0, 6).map(([k, n]) => `${k} ×${n}`).join(', ')}`)
}
if (process.env.JSON) writeFileSync(process.env.JSON, JSON.stringify({ base: BASE, runs: RUNS, at: new Date().toISOString(), results }, null, 2))
console.log('')
