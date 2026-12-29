// Run: node --env-file=.env.local scripts/sweep-roles.mjs
//   (needs the app running: npm run dev; never alongside npm run test:all)
//   ONLY=owner,parent  STATE=lent|bare  W=375  PAGES=home,more  narrow a run;
//   SHOTS=0 looks without keeping pictures.
//
// The master brief's last step (Joey, 22 Dec 2026): "a full sweep: every role
// at 375 and 1440". Every demo person the role scripts use opens their main
// screens twice — with every switch lent (lendAll) and with the club bare —
// at 375x812 and 1440x900, light and dark, into .shots/sweep/{lent,bare}/.
// At 1440 Home is the desk for whoever has one.
//
// Each screen is also measured, so nobody has to find a broken one by eye:
//   wide     the page scrolls sideways
//   off      something showing reaches past the edge of the screen
//   clipped  words cut off by their own box (an ellipsis is counted apart:
//            "trunc" is a choice, "clipped" is not)
//   wrap     a button or heading squeezed under 120px and broken onto lines
//   console  an error in the console, or a page error
//   request  a request that failed or answered 4xx/5xx (EXPECTED aside)
//   broken   an error boundary, "Something went wrong", undefined or NaN
// and a table of the problems is printed (and kept: .shots/sweep/problems.json).
//
// Demo organisations only, by id; read-only apart from the borrowed-and-
// returned feature list, whose rows are also kept in .cache/sweep-extras.json
// before anything is touched, in case a run is killed half way.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { signInBoth } from './_auth.mjs'
import { lendAll, bare } from './_extras.mjs'
import { DEMO_ACADEMY, DEMO_LEAGUE, RAVENS, INNER_WEST, REAL_ORGS, JOEY } from './_orgs.mjs'

const ROOT = '.shots/sweep'
const BASE = (process.env.BASE_URL ?? 'http://localhost:3000').replace(/\/+$/, '')
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const list = (v) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : null)
const ONLY = list(process.env.ONLY)
const ONLY_PAGES = list(process.env.PAGES)
const STATES = list(process.env.STATE) ?? ['lent', 'bare']
const SIZES = [[375, 812], [1440, 900]].filter(([w]) => !process.env.W || list(process.env.W).includes(String(w)))
const SHOTS = process.env.SHOTS !== '0'
const ORGS = [DEMO_ACADEMY, DEMO_LEAGUE, RAVENS, INNER_WEST]

// The people of hiro-lean-shots, check-desk-roles and test-role-nav (whose
// Ravens owner is found by id, as it finds them), and the team manager.
const RAVENS_OWNER = '00000000-0000-0000-0000-0000000000c1'
const PEOPLE = [
  ['owner', 'head@squadroom-demo.test', DEMO_ACADEMY],
  ['ravens-owner', RAVENS_OWNER, RAVENS],
  ['organiser', 'organiser@squadroom-demo.test', DEMO_LEAGUE],
  ['coach', 'p61400000002@squadroom.invalid', DEMO_ACADEMY],
  ['parent', 'p61400000011@squadroom.invalid', DEMO_ACADEMY],
  ['manager', 'iw.manager@squadroom-demo.test', INNER_WEST],
  ['treasurer', 'iw.treasurer@squadroom-demo.test', INNER_WEST],
  ['president', 'iw.president@squadroom-demo.test', INNER_WEST],
  ['secretary', 'iw.secretary@squadroom-demo.test', INNER_WEST],
  ['registrar', 'iw.registrar@squadroom-demo.test', INNER_WEST],
  ['welfare', 'iw.welfare@squadroom-demo.test', INNER_WEST],
].filter(([key]) => !ONLY || ONLY.includes(key))
const PAGES = [
  ['home', '/'],
  ['calendar', '/calendar'],
  ['teams', '/teams'],
  ['directory', '/directory'],
  ['chat', '/chat'],
  ['more', '/more'],
  ['features', '/more/features'],
  ['settings', '/settings'],
].filter(([name]) => !ONLY_PAGES || ONLY_PAGES.includes(name))

// A failed request that is not a fault of the screen, each with its reason.
const EXPECTED = [
  [/\/_next\/|__nextjs|\.hot-update\./, 'the dev server\'s own'],
  [/\/auth\/v1\/user/, 'a session asked about while the page is leaving'],
]
const expected = (url) => EXPECTED.some(([re]) => re.test(url))

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const ref = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split('.')[0]
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** A demo person's sign-in address, and a refusal for anybody real. */
async function addressOf(who) {
  let email = who
  if (!who.includes('@')) {
    if (who === JOEY) throw new Error('never Joey')
    const { data } = await admin.auth.admin.getUserById(who)
    email = data?.user?.email ?? ''
  }
  if (!/@(squadroom-demo\.test|squadroom\.invalid)$/i.test(email)) throw new Error('not a demo address; the sweep signs in as demo people only')
  return email
}

/** What is wrong with the screen in front of us; runs in the page. */
function inspect() {
  const W = window.innerWidth
  const words = (el) => (el.innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)
  const name = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''} "${words(el)}"`
  const held = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflowX !== 'visible') return true
    return false
  }
  const off = [], clipped = [], trunc = [], wrap = []
  const offEls = new Set()
  for (const el of document.body.querySelectorAll('*')) {
    if (el.closest('nextjs-portal, script, style, noscript, [aria-hidden="true"], [data-skeleton]')) continue
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) continue
    const cs = getComputedStyle(el)
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) < 0.02) continue
    if (r.right > W + 1 || r.left < -1) {
      offEls.add(el)
      if (!offEls.has(el.parentElement) && !held(el)) off.push(`${name(el)} [${Math.round(r.left)}..${Math.round(r.right)} of ${W}]`)
    }
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim()
    if (!own) continue
    const cutX = el.scrollWidth > el.clientWidth + 1 && (cs.overflowX === 'hidden' || cs.overflowX === 'clip')
    // One unwrapped line cannot lose a line: its extra height is a link's hit area, not words.
    const cutY = el.scrollHeight > el.clientHeight + 2 && (cs.overflowY === 'hidden' || cs.overflowY === 'clip') && cs.whiteSpace !== 'nowrap' && (cs.webkitLineClamp === 'none' || !cs.webkitLineClamp)
    if (cutX && cs.textOverflow === 'ellipsis') trunc.push(name(el))
    else if (cutX || cutY) clipped.push(name(el))
    const range = document.createRange()
    range.selectNodeContents(el)
    const lines = new Set([...range.getClientRects()].filter((q) => q.width > 1).map((q) => Math.round(q.top / 4))).size
    if (lines >= 2 && r.width < 120 && own.includes(' ') && (el.closest('button, a.btn, .btn, h1, h2, h3') || el.matches('.eyebrow, .pill'))) wrap.push(`${name(el)} [${Math.round(r.width)}px, ${lines} lines]`)
  }
  const text = document.body.innerText
  const said = /something went wrong|application error|couldn.t load|could not be found|this page isn.t|unexpected error/i.exec(text) ?? /\bundefined\b|\bNaN\b|\[object Object\]/.exec(text)
  return {
    wide: document.documentElement.scrollWidth > W + 1 ? `${document.documentElement.scrollWidth}px of ${W}` : null,
    off: off.slice(0, 6), clipped: clipped.slice(0, 6), trunc: trunc.length, wrap: wrap.slice(0, 6),
    broken: said ? said[0] : null,
    desk: document.documentElement.hasAttribute('data-desk'),
    path: location.pathname + location.search,
    empty: text.trim().length < 20,
  }
}

const problems = []
const seen = []
let shots = 0

async function sweepPerson(browser, state, key, email, org, session, [width, height]) {
  const context = await browser.createBrowserContext()
  const page = await context.newPage()
  let log = { console: [], request: [] }
  page.on('console', (m) => { if (m.type() === 'error') log.console.push(m.text().replace(/\s+/g, ' ').slice(0, 160)) })
  page.on('pageerror', (e) => log.console.push(`page error: ${String(e.message).slice(0, 160)}`))
  page.on('response', (res) => { if (res.status() >= 400 && !expected(res.url())) log.request.push(`${res.status()} ${res.request().method()} ${res.url().replace(/^https?:\/\/[^/]+/, '').replace(/\?.*$/, '').slice(0, 90)}`) })
  page.on('requestfailed', (req) => {
    const why = req.failure()?.errorText ?? ''
    if (!/ERR_ABORTED/.test(why) && !expected(req.url())) log.request.push(`failed ${why} ${req.url().replace(/^https?:\/\/[^/]+/, '').replace(/\?.*$/, '').slice(0, 90)}`)
  })
  await page.setViewport({ width, height, deviceScaleFactor: 1 })
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
  await page.evaluateOnNewDocument((o) => { try { localStorage.setItem('squadroom.org', o) } catch {} }, org)
  await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(session)).toString('base64'), domain: 'localhost', path: '/' })
  for (const [name, path] of PAGES) {
    log = { console: [], request: [] }
    const went = await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 90000 }).then(() => true).catch(() => false)
    await page.waitForFunction(() => !document.querySelector('[data-skeleton]'), { timeout: 15000 }).catch(() => null)
    await sleep(900)
    // The dev server's own badge sits on the tab bar; it is not the app's.
    await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' }).catch(() => null)
    const found = await page.evaluate(inspect).catch((e) => ({ broken: `could not be read: ${String(e.message).slice(0, 80)}` }))
    const file = `${state}/${key}-${name}-${width}`
    if (SHOTS) {
      for (const theme of ['light', 'dark']) {
        await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }])
        await sleep(250)
        await page.screenshot({ path: `${ROOT}/${file}-${theme}.png`, fullPage: true }).then(() => { shots++ }).catch(() => null)
      }
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
    }
    const row = { state, who: key, width, page: name, path: found.path ?? path, desk: !!found.desk, trunc: found.trunc ?? 0, file }
    seen.push(row)
    const say = (kind, what) => problems.push({ ...row, kind, what })
    if (!went) say('broken', 'the page did not finish loading in 90 s')
    if (found.broken) say('broken', `the page says "${found.broken}"`)
    if (found.empty) say('broken', 'an empty page')
    if (found.wide) say('wide', found.wide)
    for (const w of found.off ?? []) say('off', w)
    for (const w of found.clipped ?? []) say('clipped', w)
    for (const w of found.wrap ?? []) say('wrap', w)
    for (const w of [...new Set(log.console)].slice(0, 4)) say('console', w)
    for (const w of [...new Set(log.request)].slice(0, 4)) say('request', w)
  }
  await context.close()
}

async function sweep(browser, state) {
  mkdirSync(`${ROOT}/${state}`, { recursive: true })
  for (const [key, who, org] of PEOPLE) {
    if (REAL_ORGS.includes(org)) throw new Error('never a real club')
    const signed = await signInBoth(admin, await addressOf(who))
    if (!signed) { console.log(`  ✗ ${state}: could not sign in as ${key}`); process.exitCode = 1; continue }
    const before = problems.length
    await Promise.all(SIZES.map((size) => sweepPerson(browser, state, key, who, org, signed.session, size)))
    console.log(`  ${problems.length === before ? '✓' : '·'} ${state} ${key}: ${PAGES.length} screens at ${SIZES.map(([w]) => w).join(' and ')}${problems.length === before ? '' : `, ${problems.length - before} to look at`}`)
  }
}

mkdirSync(ROOT, { recursive: true })
mkdirSync('.cache', { recursive: true })
const { data: kept } = await admin.from('academy_extras').select('*').in('academy_id', ORGS)
writeFileSync('.cache/sweep-extras.json', JSON.stringify(kept ?? []))
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
try {
  for (const state of STATES) {
    const putBack = state === 'lent' ? await lendAll(admin, ORGS) : await bare(admin, ORGS)
    try { await sweep(browser, state) } finally { await putBack() }
  }
} finally {
  await browser.close()
}
const { data: now } = await admin.from('academy_extras').select('academy_id, feature').in('academy_id', ORGS)
const tag = (rows) => (rows ?? []).map((r) => `${r.academy_id}:${r.feature}`).sort().join('|')
if (tag(now) === tag(kept)) console.log(`\nThe feature list is as it was found (${(kept ?? []).length} rows).`)
else { console.log('\n  ✗ the feature list is NOT as it was found; the rows are in .cache/sweep-extras.json'); process.exitCode = 1 }

writeFileSync(`${ROOT}/problems.json`, JSON.stringify({ at: new Date().toISOString(), seen, problems }, null, 1))
console.log(`\n${seen.length} screens${SHOTS ? `, ${shots} pictures in ${ROOT}/` : ''}; ${problems.length} problems on ${new Set(problems.map((p) => p.file)).size} screens.\n`)
if (problems.length) {
  // The same fault on the same page for several people is one line, with who.
  const groups = new Map()
  for (const p of problems) {
    const k = `${p.kind}|${p.page}|${p.width}|${p.what.replace(/\d+/g, '#')}`
    const g = groups.get(k) ?? { ...p, who: new Set(), states: new Set() }
    g.who.add(p.who)
    g.states.add(p.state)
    groups.set(k, g)
  }
  const rows = [...groups.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.page.localeCompare(b.page) || a.width - b.width)
  const pad = (s, n) => String(s).padEnd(n)
  console.log(`${pad('KIND', 8)} ${pad('PAGE', 10)} ${pad('WIDTH', 5)} ${pad('STATE', 9)} ${pad('WHO', 34)} WHAT`)
  for (const g of rows) console.log(`${pad(g.kind, 8)} ${pad(g.page, 10)} ${pad(g.width, 5)} ${pad([...g.states].join('+'), 9)} ${pad([...g.who].join(',').slice(0, 34), 34)} ${g.what}`)
  // "wrap" alone is something to look at, not a fault.
  if (problems.some((p) => p.kind !== 'wrap')) process.exitCode = 1
}
