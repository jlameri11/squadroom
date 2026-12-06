// Run: node --env-file=.env.local scripts/test-support-pages.mjs
//   (needs the app running — npm run dev, or serve:test)
//
// /support, /privacy and /terms (Joey, 7 Dec 2026): public pages the App
// Store listing points at, and a contact form (0336) for somebody with no
// account. Checked: each opens signed out with no tab bar and no sign-in
// wall, fits a 375px phone in light and dark, and links to the other two;
// the form refuses junk, ignores a robot, stores a real message, stops at
// three an hour, and no browser reads what was stored.
//
// No real email is sent unless SUPPORT_EMAIL and a mail key are both set in
// the app under test; then the copies go to that inbox, marked TESTSUPPORT.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { signInBoth } from './_auth.mjs'
import { resolveBaseUrl } from './_base-url.mjs'

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const ref = new URL(URL_).host.split('.')[0]
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const BASE = await resolveBaseUrl()
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => { console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }
const head = (m) => console.log(`\n${m}`)
const TAG = 'TESTSUPPORT'
const MAIL = (n) => `testsupport${n}@example.org`

const parent = await signInBoth(admin, 'p61400000011@squadroom.invalid')
if (!parent) {
  console.log("  could not sign in — the project's auth rate limit, not a failure")
  process.exit(2)
}
const cookie = (s) => `sb-${ref}-auth-token=base64-${Buffer.from(JSON.stringify(s)).toString('base64')}`
const send = async (body, session) => {
  const res = await fetch(`${BASE}/api/support`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(session ? { cookie: cookie(session) } : {}) },
    body: JSON.stringify(body),
  })
  return { status: res.status, json: await res.json().catch(() => null) }
}
const stored = async () => (await admin.from('contact_messages').select('id, name, email, message, profile_id, ip_hash').like('email', 'testsupport%@example.org')).data ?? []
const tidy = () => admin.from('contact_messages').delete().like('email', 'testsupport%@example.org')
await tidy()

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
try {
  head('1. Three public pages, signed out')
  for (const path of ['/support', '/privacy', '/terms']) {
    const res = await fetch(`${BASE}${path}`, { redirect: 'manual' })
    res.status === 200 ? ok(`${path} opens with no account (200, no redirect to sign-in)`) : bad(`${path}: ${res.status} ${res.headers.get('location') ?? ''}`)
    for (const scheme of ['light', 'dark']) {
      const page = await browser.newPage()
      await page.setViewport({ width: 375, height: 812 })
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }])
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 90000 })
      const seen = await page.evaluate(() => ({
        h1: document.querySelector('h1')?.innerText ?? null,
        fits: document.scrollingElement.scrollWidth <= window.innerWidth + 1,
        links: [...document.querySelectorAll('[data-legal-links] a')].map((a) => a.getAttribute('href')),
        tabs: !!document.querySelector('[data-tabs]'),
        path: location.pathname,
      }))
      const others = ['/support', '/privacy', '/terms'].filter((p) => p !== path)
      seen.path === path && seen.h1 && seen.fits && !seen.tabs && others.every((o) => seen.links.includes(o))
        ? ok(`${path} (${scheme}): "${seen.h1}", fits 375px, no tab bar, links to ${others.join(' and ')}`)
        : bad(`${path} (${scheme}): ${JSON.stringify(seen)}`)
      if (process.env.SHOTS === '1') await page.screenshot({ path: `.shots/legal${path.replace('/', '-')}-${scheme}.png`, fullPage: true })
      await page.close()
    }
  }
  {
    const html = await (await fetch(`${BASE}/signin`)).text()
    ;['/support', '/privacy', '/terms'].every((p) => html.includes(`href="${p}"`)) ? ok('the sign-in screen links to all three') : bad('the sign-in screen does not link to all three')
  }

  head('2. What the form refuses')
  {
    const good = { name: `${TAG} Person`, email: MAIL(1), message: `${TAG} I cannot sign in to my account.` }
    const noName = await send({ ...good, name: ' ' })
    const noMail = await send({ ...good, email: 'not an address' })
    const short = await send({ ...good, message: 'help' })
    const long = await send({ ...good, message: 'x'.repeat(4001) })
    ;[noName, noMail, short, long].every((r) => r.status === 400 && r.json?.error)
      ? ok('no name, a bad address, four letters, and 4,001 characters: each refused with a sentence')
      : bad(`refusals: ${[noName, noMail, short, long].map((r) => r.status).join(', ')}`)
    const robot = await send({ ...good, website: 'https://spam.example' })
    robot.status === 200 && robot.json?.sent === true ? ok('a robot that fills the hidden field is told "sent"') : bad(`the honeypot: ${robot.status}`)
    ;(await stored()).length === 0 ? ok('and none of those stored anything') : bad(`stored: ${JSON.stringify(await stored())}`)
  }

  head('3. A real message, typed on a phone with no account')
  {
    const page = await browser.newPage()
    await page.setViewport({ width: 375, height: 812 })
    await page.goto(`${BASE}/support`, { waitUntil: 'networkidle2', timeout: 90000 })
    await page.waitForSelector('[data-support-form]', { timeout: 30000 })
    const empty = await page.$eval('[data-support-name]', (i) => i.value) === '' && await page.$eval('[data-support-email]', (i) => i.value) === ''
    const hidden = await page.$eval('[data-support-website]', (i) => { const r = i.getBoundingClientRect(); return r.right < 0 && i.tabIndex === -1 })
    empty && hidden ? ok('nothing is prefilled for a stranger, and the robot field is off screen and out of the tab order') : bad(`prefill empty ${empty}, hidden ${hidden}`)
    await page.type('[data-support-name]', `${TAG} Visitor`)
    await page.type('[data-support-email]', MAIL(1))
    await page.type('[data-support-message]', `${TAG} typed on the page: where is my code?`)
    await page.click('[data-support-send]')
    const said = await page.waitForSelector('[data-support-sent]', { timeout: 20000 }).then((e) => e.evaluate((n) => n.innerText)).catch(() => null)
    said?.includes(MAIL(1)) ? ok(`the page says: "${said}"`) : bad(`after Send: ${said ?? await page.$eval('[data-support-error]', (e) => e.innerText).catch(() => 'nothing')}`)
    await page.close()
    const rows = await stored()
    rows.length === 1 && rows[0].name === `${TAG} Visitor` && rows[0].profile_id === null && /^[0-9a-f]{64}$/.test(rows[0].ip_hash ?? '')
      ? ok('one row stored: the name, the address, no account, and a hash where an IP address would be') : bad(`stored: ${JSON.stringify(rows)}`)
  }

  head('4. Signed in')
  {
    const page = await browser.newPage()
    await page.setViewport({ width: 375, height: 812 })
    await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(parent.session)).toString('base64'), domain: new URL(BASE).hostname, path: '/' })
    await page.goto(`${BASE}/support`, { waitUntil: 'networkidle2', timeout: 90000 })
    const seen = await page.evaluate(() => ({
      name: document.querySelector('[data-support-name]')?.value,
      email: document.querySelector('[data-support-email]')?.value,
      pointed: document.querySelector('[data-support-signed-in] a')?.getAttribute('href'),
    }))
    seen.name && seen.email === '' && seen.pointed === '/settings/help'
      ? ok(`a parent's name is filled in ("${seen.name}"), a placeholder address is not, and Settings → Help is offered`) : bad(`signed in: ${JSON.stringify(seen)}`)
    await page.close()
    const r = await send({ name: `${TAG} Parent`, email: MAIL(2), message: `${TAG} sent while signed in.` }, parent.session)
    const row = (await stored()).find((x) => x.email === MAIL(2))
    r.status === 200 && row?.profile_id === parent.session.user.id ? ok('their message is stored with who was signed in') : bad(`signed-in send: ${r.status} ${JSON.stringify(row ?? null)}`)
  }

  head('5. The limit, and who reads')
  {
    const third = await send({ name: `${TAG} Third`, email: MAIL(3), message: `${TAG} the third this hour.` })
    const fourth = await send({ name: `${TAG} Fourth`, email: MAIL(4), message: `${TAG} the fourth this hour.` })
    third.status === 200 && fourth.status === 429 && fourth.json?.error
      ? ok(`three an hour from one connection, then: "${fourth.json.error}"`) : bad(`third ${third.status}, fourth ${fourth.status}`)
    ;(await stored()).length === 3 ? ok('the fourth stored nothing') : bad(`rows: ${(await stored()).length}`)
    const anon = createClient(URL_, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } })
    const a = await anon.from('contact_messages').select('id')
    const p = await parent.client.from('contact_messages').select('id')
    const ins = await parent.client.from('contact_messages').insert({ name: 'x', email: MAIL(9), message: 'straight from a browser' })
    !(a.data?.length) && !(p.data?.length) && ins.error
      ? ok('a visitor and a signed-in parent read none of them, and cannot insert one without the form') : bad(`anon ${a.data?.length}, parent ${p.data?.length}, insert ${ins.error?.message ?? 'allowed'}`)
  }
} finally {
  await browser.close()
  await tidy()
}
console.log(process.exitCode ? '' : '\n  \x1b[32msupport, privacy and terms are public pages, and the form reaches a person without letting a robot in\x1b[0m\n')
process.exit(process.exitCode ?? 0)
