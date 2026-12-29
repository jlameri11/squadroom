// Run: node --env-file=.env.local scripts/check-desk-roles.mjs
//
// The desk checks Joey asked for before the first deploy (22 Dec 2026):
// the real Open-Meteo call once, and the desk at 1440px as a Treasurer-only
// and a committee-only person. Demo accounts only; nothing is written.
// Screenshots: .shots/desk/role-*.png.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
import { signInBoth } from './_auth.mjs'
import { INNER_WEST, DEMO_ACADEMY } from './_orgs.mjs'

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const ref = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split('.')[0]
const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
mkdirSync('.shots/desk', { recursive: true })
const ok = (m) => console.log(`  ✓ ${m}`)
const bad = (m) => { console.log(`  ✗ ${m}`); process.exitCode = 1 }
const cookieOf = (session) => `sb-${ref}-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString('base64')}`

// 1. The real forecast, once: only a rounded map pin leaves the server.
{
  const signed = await signInBoth(admin, 'head@squadroom-demo.test')
  const { data: { session } } = await signed.client.auth.getSession()
  const res = await fetch(`${BASE}/api/weather?lat=-33.7812&lng=151.1213`, { headers: { cookie: cookieOf(session) } })
  const body = await res.json().catch(() => ({}))
  const days = body.days ?? []
  const real = res.status === 200 && body.source !== 'test' && days.length >= 2 && days.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date) && (d.chance === null || (d.chance >= 0 && d.chance <= 100)))
  real ? ok(`Open-Meteo answered: ${days.length} days, e.g. ${days.slice(0, 3).map((d) => `${d.date} ${d.chance}%`).join(', ')}`) : bad(`the real forecast: HTTP ${res.status} ${JSON.stringify(body).slice(0, 200)}`)
}

// 2. The desk by hat.
const PEOPLE = [
  ['treasurer', 'iw.treasurer@squadroom-demo.test', INNER_WEST],
  ['secretary', 'iw.secretary@squadroom-demo.test', INNER_WEST],
  ['registrar', 'iw.registrar@squadroom-demo.test', INNER_WEST],
  ['welfare', 'iw.welfare@squadroom-demo.test', INNER_WEST],
  ['president', 'iw.president@squadroom-demo.test', INNER_WEST],
  ['owner', 'head@squadroom-demo.test', DEMO_ACADEMY],
]
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
try {
  for (const [key, email, org] of PEOPLE) {
    const signed = await signInBoth(admin, email)
    if (!signed) { bad(`could not sign in as ${key}`); continue }
    const { data: { session } } = await signed.client.auth.getSession()
    const context = await browser.createBrowserContext()
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 120)))
    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 })
    await page.evaluateOnNewDocument((o) => { try { localStorage.setItem('squadroom.org', o) } catch {} }, org)
    await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(session)).toString('base64'), domain: 'localhost', path: '/' })
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle2', timeout: 60000 }).catch(() => null)
    await new Promise((r) => setTimeout(r, 1500))
    const seen = await page.evaluate(() => ({
      desk: document.documentElement.hasAttribute('data-desk'),
      rail: [...document.querySelectorAll('.desk-menu-link')].map((a) => a.textContent.trim().replace(/\s+/g, ' ')),
      text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 900),
      wide: document.documentElement.scrollWidth > window.innerWidth + 1,
      path: location.pathname,
    }))
    await page.screenshot({ path: `.shots/desk/role-${key}-1440.png`, fullPage: true })
    const wrong = (/couldn.t load|something went wrong|application error|\bundefined\b/i.exec(seen.text) ?? /\bNaN\b/.exec(seen.text))
    console.log(`\n  ${key} (${email}) → ${seen.path}\n    desk: ${seen.desk} · rail: ${seen.rail.join(' | ') || 'none'}\n    ${seen.text.slice(0, 420)}`)
    if (errors.length) bad(`${key}: page error ${errors[0]}`)
    else if (wrong) bad(`${key}: the page says "${wrong[0]}"`)
    else if (seen.wide) bad(`${key}: scrolls sideways at 1440`)
    else ok(`${key}: ${seen.desk ? 'the desk' : 'the phone layout'}, no error, fits`)
    await context.close()
  }
} finally { await browser.close() }
