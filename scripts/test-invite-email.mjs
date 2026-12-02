// Run: node --env-file=.env.local scripts/test-invite-email.mjs
//   (needs the app running — npm run dev, or serve:test)
//
// A league's invite to a club, emailed from the invite list (0334; Joey,
// 2 Dec 2026: with a mail key, invites "just work"). No real email is ever
// sent by this suite: where the app has a mail key the send itself is not
// pressed, and where it has none the route says so and the screen offers
// only "Link", as before. What is checked either way: who may ask, what is
// refused, and that nothing is counted when nothing is sent.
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
const SPL = '00000000-0000-0000-0000-0000000a0003'
const TAG = 'TESTINVMAIL'

const organiser = await signInBoth(admin, 'organiser@squadroom-demo.test')
const parent = await signInBoth(admin, 'p61400000011@squadroom.invalid')
if (!organiser || !parent) {
  console.log("  could not sign in — the project's auth rate limit, not a failure")
  process.exit(2)
}
const cookie = (s) => `sb-${ref}-auth-token=base64-${Buffer.from(JSON.stringify(s)).toString('base64')}`
const ask = async (session, body) => {
  const res = await fetch(`${BASE}/api/competitions/invite-email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(session ? { cookie: cookie(session) } : {}) },
    body: JSON.stringify(body),
  })
  return { status: res.status, json: await res.json().catch(() => null) }
}

const tidy = () => admin.from('competition_invites').delete().like('club_name', `${TAG}%`)
await tidy()
const { data: comp } = await admin.from('competitions').select('id, name').eq('organiser_id', SPL).order('created_at').limit(1).single()
const { data: invite, error: made } = await admin.from('competition_invites')
  .insert({ competition_id: comp.id, club_name: `${TAG} Rovers`, invited_by: organiser.session.user.id }).select('id, token').single()
const { data: joined } = await admin.from('competition_invites')
  .insert({ competition_id: comp.id, club_name: `${TAG} Joined`, invited_by: organiser.session.user.id, status: 'claimed' }).select('id').single()
if (made) { console.log(`  could not make the invite: ${made.message}`); process.exit(1) }

try {
  head('1. Who may ask, and what is refused')
  {
    const anon = await ask(null, { invite: invite.id, email: 'sec@example.org' })
    anon.status === 401 ? ok('nobody signed in: refused') : bad(`not signed in: ${anon.status}`)
    const other = await ask(parent.session, { invite: invite.id, email: 'sec@example.org' })
    other.status === 404 ? ok('a parent, who cannot read the invite: "not found", nothing about it') : bad(`a parent: ${other.status} ${JSON.stringify(other.json)}`)
    const junk = await ask(organiser.session, { invite: invite.id, email: 'not an address' })
    junk.status === 400 ? ok('the organiser with something that is not an address: refused') : bad(`a bad address: ${junk.status}`)
    const done = await ask(organiser.session, { invite: joined?.id, email: 'sec@example.org' })
    done.status === 409 ? ok('a club that has already joined is not emailed') : bad(`a joined club: ${done.status} ${JSON.stringify(done.json)}`)
  }

  head('2. With no mail key, nothing is sent and nothing is counted; the screen offers the link')
  {
    const page0 = await fetch(`${BASE}/competitions/${comp.id}/invite`, { headers: { cookie: cookie(organiser.session) } })
    const html = await page0.text()
    const offered = html.includes('data-invite-email')
    const r = offered ? null : await ask(organiser.session, { invite: invite.id, email: 'sec@example.org' })
    if (offered) {
      ok('this app has a mail key: the screen offers "Email" beside each link (the send is not pressed by a test)')
    } else {
      r.status === 200 && r.json?.sent === false && r.json?.email === 'off' ? ok('the route says email is off, and sends nothing') : bad(`the route: ${r.status} ${JSON.stringify(r.json)}`)
    }
    const { data: after } = await admin.from('competition_invites').select('emailed_count, emailed_at, contact_email').eq('id', invite.id).single()
    after?.emailed_count === 0 && !after.emailed_at && !after.contact_email ? ok('nothing was counted and no address was kept') : bad(`the invite: ${JSON.stringify(after)}`)

    const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
    try {
      for (const scheme of ['light', 'dark']) {
        const page = await browser.newPage()
        await page.setViewport({ width: 375, height: 812 })
        await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }])
        await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(organiser.session)).toString('base64'), domain: 'localhost', path: '/' })
        await page.goto(`${BASE}/competitions/${comp.id}/invite`, { waitUntil: 'networkidle2', timeout: 90000 })
        await page.waitForSelector(`[data-invite="${invite.id}"]`, { timeout: 30000 }).catch(() => null)
        const row = await page.$eval(`[data-invite="${invite.id}"]`, (e) => e.innerText.replace(/\s+/g, ' ').trim()).catch(() => null)
        const fits = await page.evaluate(() => document.scrollingElement.scrollWidth <= window.innerWidth + 1)
        if (offered) {
          await page.$eval(`[data-invite-email="${invite.id}"]`, (b) => { b.scrollIntoView({ block: 'center' }); b.click() })
          await page.waitForSelector(`[data-invite="${invite.id}"] input[type="email"]`, { timeout: 10000 }).catch(() => null)
        }
        const fitsOpen = await page.evaluate(() => document.scrollingElement.scrollWidth <= window.innerWidth + 1)
        row?.includes(`${TAG} Rovers`) && row.includes('Link') && (offered ? row.includes('Email') : !row.includes('Email')) && fits && fitsOpen
          ? ok(`the invite's row (${scheme}): "${row}", fits 375px`) : bad(`the row (${scheme}): ${row}${fits && fitsOpen ? '' : ', wider than the phone'}`)
        if (process.env.SHOTS === '1') await page.screenshot({ path: `.shots/invite-email-${scheme}.png` })
        await page.close()
      }
    } finally {
      await browser.close()
    }
  }
} finally {
  await tidy()
}
console.log(process.exitCode ? '' : '\n  \x1b[32ma club\'s invite is emailed only by its organiser, and only when Squadroom can send\x1b[0m\n')
process.exit(process.exitCode ?? 0)
