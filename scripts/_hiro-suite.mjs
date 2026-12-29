// Shared scaffolding for the club-admin hiro suites (items 10–13, 15, 16, 36).
//
// What every one of them needs: the two clients, the demo people, counted
// checks, a 375px phone in its own browser context pinned to the demo club,
// light and dark screenshots into .shots/hiro/, and a club switch that is
// put back exactly as found. A suite says which switches it touches; only
// those rows are written, so two builders' suites can lend at the same time.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
import { signInBoth } from './_auth.mjs'
import { resolveBaseUrl } from './_base-url.mjs'
import { DEMO_ACADEMY } from './_orgs.mjs'

export { DEMO_ACADEMY }
export const RAVENS = '00000000-0000-0000-0000-0000000a0002'
export const DEMO_LEAGUE = '00000000-0000-0000-0000-0000000a0003'
export const U8 = '00000000-0000-0000-0000-0000000d0008'
export const LEO = '00000000-0000-0000-0000-0000000e0001'
export const PEOPLE = {
  owner: 'head@squadroom-demo.test',
  coach: 'p61400000002@squadroom.invalid',
  parent: 'p61400000011@squadroom.invalid',
  ravens: 'p61400000091@squadroom.invalid',
  organiser: 'organiser@squadroom-demo.test',
}
const ORGS = [DEMO_ACADEMY, RAVENS, DEMO_LEAGUE]
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')

export async function hiroSuite({ item, switches = [], people = ['owner', 'coach', 'parent', 'ravens'] }) {
  const BASE = await resolveBaseUrl()
  const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
  const ref = new URL(URL_).hostname.split('.')[0]
  const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  const stranger = createClient(URL_, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } })
  const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  const SHOTS = '.shots/hiro'
  mkdirSync(SHOTS, { recursive: true })

  const state = { passed: 0 }
  const ok = (m) => { state.passed++; console.log(`  \x1b[32m✓\x1b[0m ${m}`) }
  const bad = (m) => { console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }
  const check = (pass, yes, no) => (pass ? ok(yes) : bad(no ? `${yes} — ${no}` : yes))
  const head = (m) => console.log(`\n${m}`)

  const who = {}
  for (const p of people) {
    who[p] = await signInBoth(admin, PEOPLE[p])
    if (!who[p]) {
      console.log("  could not sign in — the project's auth rate limit, not a failure")
      process.exit(2)
    }
  }
  const cookieOf = (w) => `sb-${ref}-auth-token=base64-${Buffer.from(JSON.stringify(w.session)).toString('base64')}`
  const sessionCookie = (w) => [{ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(w.session)).toString('base64'), domain: new URL(BASE).hostname, path: '/' }]
  const post = (path, body, cookie) =>
    fetch(`${BASE}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) })
  const get = (path, cookie) => fetch(`${BASE}${path}`, { headers: cookie ? { Cookie: cookie } : {}, redirect: 'manual' })
  /** The session a route gave an account (scripts/_account.mjs), as a supabase-js client of its own. */
  const clientOf = (cookies) => {
    const raw = cookies.filter((c) => c.name.startsWith(`sb-${ref}-auth-token`)).sort((a, b) => a.name.localeCompare(b.name)).map((c) => c.value).join('')
    const session = JSON.parse(Buffer.from(decodeURIComponent(raw).replace(/^base64-/, ''), 'base64').toString('utf8'))
    return { client: createClient(URL_, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${session.access_token}` } } }), session }
  }

  // The switches as found; only the ones named are ever written.
  const { data: before } = await admin.from('academy_extras').select('academy_id, feature').in('academy_id', ORGS)
  const had = new Set((before ?? []).map((r) => `${r.academy_id}:${r.feature}`))
  // The database is shared with other agents' suites, which lend and return whole feature lists
  // around this one: what this suite last asked of ITS OWN switches is held, re-asserted every
  // couple of seconds, until it hands them back.
  const want = new Map()
  const write = async (feature, on, academy) => {
    if (on) await admin.from('academy_extras').upsert({ academy_id: academy, feature }, { onConflict: 'academy_id,feature', ignoreDuplicates: true })
    else await admin.from('academy_extras').delete().eq('academy_id', academy).eq('feature', feature)
  }
  const setSwitch = async (feature, on, academy = DEMO_ACADEMY) => { want.set(`${academy}:${feature}`, on); await write(feature, on, academy) }
  let holding = false
  const hold = setInterval(async () => {
    if (holding || !want.size) return
    holding = true
    try {
      const { data } = await admin.from('academy_extras').select('academy_id, feature').in('academy_id', ORGS).in('feature', switches)
      const now = new Set((data ?? []).map((r) => `${r.academy_id}:${r.feature}`))
      for (const [k, on] of want) if (now.has(k) !== on) { const [a, f] = k.split(':'); await write(f, on, a) }
    } catch {} finally { holding = false }
  }, 2000)
  hold.unref?.()
  const restoreSwitches = async () => {
    clearInterval(hold); want.clear()
    for (const f of switches) for (const a of ORGS) await setSwitch(f, had.has(`${a}:${f}`), a)
    const { data: after } = await admin.from('academy_extras').select('academy_id, feature').in('academy_id', ORGS)
    const now = new Set((after ?? []).map((r) => `${r.academy_id}:${r.feature}`))
    check(switches.every((f) => ORGS.every((a) => now.has(`${a}:${f}`) === had.has(`${a}:${f}`))), 'the switches this suite touched are as they were found')
  }

  let browser = null
  const launch = async () => (browser ??= await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] }))
  /** A 375px phone in its own context. `cookies` null: a stranger. `org` null: no club pinned. */
  async function phone(cookies, { org = DEMO_ACADEMY, width = 375, height = 812 } = {}) {
    await launch()
    const context = await browser.createBrowserContext()
    const page = await context.newPage()
    await page.setViewport({ width, height, deviceScaleFactor: 1 })
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
    if (cookies) await page.setCookie(...cookies)
    if (org) await page.evaluateOnNewDocument((o) => { try { localStorage.setItem('squadroom.org', o) } catch {} }, org)
    const go = async (path, wait) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 90000 }).catch(() => null)
      if (wait) await page.waitForSelector(wait, { timeout: 30000 }).catch(() => null)
      await sleep(900)
    }
    return { page, go, context }
  }
  const has = (page, sel) => page.$(sel).then(Boolean)
  const words = (page, sel = 'body') => page.$eval(sel, (el) => el.innerText).catch(() => '')
  const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= window.innerWidth + 1)
  /** Centre, then click: puppeteer's own click lands under the tab bar at 375px. */
  const tap = (page, sel) => page.$eval(sel, (el) => { el.scrollIntoView({ block: 'center' }); el.click() }).then(() => true, () => false)
  const tapText = (page, text, sel = 'button, a') =>
    page.$$eval(sel, (els, t) => { const el = els.find((e) => e.textContent.trim() === t || e.textContent.trim().startsWith(t)); if (!el) return false; el.scrollIntoView({ block: 'center' }); el.click(); return true }, text)
  const setValue = (page, sel, value) => page.$eval(sel, (i, v) => {
    const proto = i.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : i.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(i, v)
    i.dispatchEvent(new Event(i.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
  }, value)
  async function shots(page, name, sel) {
    for (const scheme of ['light', 'dark']) {
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }])
      await sleep(250)
      if (sel) await page.$eval(sel, (el) => el.scrollIntoView({ block: 'center' })).catch(() => {})
      await page.screenshot({ path: `${SHOTS}/${item}-${name}-${scheme}.png`, fullPage: !sel })
    }
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
  }
  const finish = async () => {
    if (browser) await browser.close().catch(() => {})
    browser = null
  }
  const verdict = () => console.log(`\n${process.exitCode ? '\x1b[31mFAILED\x1b[0m' : '\x1b[32mAll passed\x1b[0m'} — ${state.passed} checks`)

  return { BASE, URL_, ref, admin, stranger, ok, bad, check, head, who, cookieOf, sessionCookie, post, get, clientOf, setSwitch, restoreSwitches, phone, has, words, fits, tap, tapText, setValue, shots, finish, verdict }
}
