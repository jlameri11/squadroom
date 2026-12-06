// Run: node --env-file=.env.local scripts/test-simple-shell.mjs
//   (needs the app running — npm run dev, or npm run serve:test)
//
// The simplicity rebuild, Part 1 (Joey, 30 Nov 2026): the lean app's shell.
//
//   · behind a per-phone switch (?simple=on) — with it off, the app that is
//     live is exactly as it was;
//   · bottom tabs, four at most: owner Home/Fixtures/Teams/Chat, coach
//     Home/Fixtures/My team/Chat, parent Home/Fixtures/Chat, organiser
//     Home/Fixtures/Teams/Chat — More in the top corner;
//   · every feature outside the core is off until added under More → Add
//     features (one tap), for Demo Academy and the SPL as for a new club;
//   · safeguarding stays on, under More.
//
// A real browser at 375px, signed in as each of the four.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { resolveBaseUrl } from './_base-url.mjs'
import { signInBoth } from './_auth.mjs'
import { bare } from './_extras.mjs'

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

const STARTED = new Date().toISOString()
const DEMO_ACADEMY = '00000000-0000-0000-0000-0000000a0001'
const SPL = '00000000-0000-0000-0000-0000000a0003'

const PEOPLE = {
  owner: { email: 'head@squadroom-demo.test', tabs: ['Home', 'Fixtures', 'Teams', 'Chat'] },
  coach: { email: 'iw.coach@squadroom-demo.test', tabs: ['Home', 'Fixtures', 'My team', 'Chat'] },
  parent: { email: 'iw.parent@squadroom-demo.test', tabs: ['Home', 'Fixtures', 'Chat'] },
  organiser: { email: 'organiser@squadroom-demo.test', tabs: ['Home', 'Fixtures', 'Teams', 'Chat'] },
}

// The lean defaults are what this suite looks at: the bare club, nothing added.
const putBack = await bare(admin)

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })

async function pageFor(email) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 })
  const signed = await signInBoth(admin, email)
  const { data: { session } } = await signed.client.auth.getSession()
  await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(session)).toString('base64'), domain: new URL(BASE).hostname, path: '/' })
  return { ctx, page }
}
const go = async (page, path) => {
  await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 60000 }).catch(() => null)
  await sleep(700)
}
const tabsOf = (page) => page.evaluate(() => [...document.querySelectorAll('nav[data-tabs] a')].map((a) => a.lastElementChild?.previousElementSibling?.textContent?.trim() ?? a.textContent.trim()))
const tabLabels = (page) => page.evaluate(() => [...document.querySelectorAll('nav[data-tabs] a')].map((a) => [...a.querySelectorAll(':scope > span')].filter((s) => !s.querySelector('svg') && s.textContent.trim()).map((s) => s.textContent.trim()).join('')))
const waitTabs = async (page, want) => {
  for (let i = 0; i < 30; i++) {
    const got = await tabLabels(page)
    if (JSON.stringify(got) === JSON.stringify(want)) return got
    await sleep(300)
  }
  return tabLabels(page)
}

try {
  head('1. The hatch (?simple=off): the old layout for this phone, and only the layout')
  {
    const { ctx, page } = await pageFor(PEOPLE.owner.email)
    await go(page, '/')
    const first = await page.$eval('nav[data-tabs]', (n) => n.dataset.tabs).catch(() => null)
    check(first === 'lean', 'with no choice made, a phone shows the lean app', `a fresh phone shows: ${first}`)
    await go(page, '/signin?simple=off')
    await go(page, '/')
    const mode = await page.$eval('nav[data-tabs]', (n) => n.dataset.tabs).catch(() => null)
    const tabs = await tabLabels(page)
    check(mode === 'full' && tabs.join('|') === 'Home|Chat|Fixtures|Team|Admin', `?simple=off: five tabs for an owner: ${tabs.join(' · ')}`, `the hatch's tabs: ${mode} ${tabs.join(' · ')}`)
    check(!(await page.$('[data-more]')), 'no More button in the top corner')
    await go(page, '/admin')
    check(!(await page.$('[data-more-group]')), 'Admin is the Admin hub there')
    await page.waitForSelector('[data-org]', { timeout: 20000 }).catch(() => null)
    await sleep(800)
    const kit = await page.$$eval('a[href="/admin/kit"]', (as) => as.length)
    check(kit === 0, 'and the hub has no Kit list either: what a club has is one list, whichever layout', `the old hub shows a feature nobody added (kit rows: ${kit})`)
    await ctx.close()
  }

  head('2. The lean app: four tabs at most, by role, and More in the top corner')
  const pages = {}
  for (const [role, who] of Object.entries(PEOPLE)) {
    const { ctx, page } = await pageFor(who.email)
    pages[role] = { ctx, page }
    await go(page, '/signin?simple=on')
    const stored = await page.evaluate(() => localStorage.getItem('squadroom.simple'))
    if (role === 'owner') check(stored === 'on' && !page.url().includes('simple='), '?simple=on is remembered by this phone and the word leaves the address', `stored ${stored}, address ${page.url()}`)
    await go(page, '/')
    const tabs = await waitTabs(page, who.tabs)
    check(JSON.stringify(tabs) === JSON.stringify(who.tabs), `${role}: ${tabs.join(' · ')}`, `${role}: wanted ${who.tabs.join(' · ')}, got ${tabs.join(' · ')}`)
    check(tabs.length <= 4 && tabs.every((t) => t.split(/\s+/).length <= 3), `${role}: at most four tabs, each one to three words`)
    // Home paints its skeleton first; the bar comes with the screen.
    await page.waitForSelector('[data-more]', { timeout: 20000 }).catch(() => null)
    const more = await page.$eval('[data-more]', (a) => a.getAttribute('href')).catch(() => null)
    check(more === '/more', `${role}: More is in the top corner of Home`, `${role}: no More button on Home`)
  }

  head('3. More: one short list of names, and safeguarding always in it')
  {
    const { page } = pages.parent
    await go(page, '/more')
    const groups = await page.$$eval('[data-more-group]', (g) => g.map((x) => x.dataset.moreGroup))
    const rows = await page.$$eval('[data-more-row]', (r) => r.map((x) => x.dataset.moreRow))
    check(groups.join('|') === 'YOU|SAFETY', `a parent sees YOU and SAFETY only (${rows.length} rows)`, `a parent's groups: ${groups.join(', ')}`)
    check(rows.includes('report'), 'Report a concern is there for a parent')
    {
      // The organisation this phone is showing — the parent's own, whichever it is.
      const shown = await page.$eval('[data-more][data-org]', (e) => e.dataset.org).catch(() => null)
      const { data: a } = await admin.from('academies').select('name').eq('id', shown ?? DEMO_ACADEMY).single()
      const named = await page.$eval('[data-more-org]', (e) => ({ text: e.textContent.trim(), first: e.parentElement.firstElementChild === e })).catch(() => null)
      check(named?.text === a?.name && named.first, `More says whose it is first: "${named?.text}"`, `the organisation on More: ${JSON.stringify(named)} (wanted ${a?.name})`)
    }
    check(!rows.includes('add') && !rows.includes('requests'), 'nothing of running the club for a parent')
    const twoLine = await page.$$eval('[data-more-row]', (r) => r.filter((x) => x.querySelectorAll('span.block').length > 1).length)
    check(twoLine === 0, 'no line under a name')
    const long = await page.$$eval('[data-more-row] .font-medium', (r) => r.map((x) => x.textContent.trim()).filter((t) => t.split(/\s+/).length > 4))
    check(long.length === 0, 'every row is a few words', `long rows: ${long.join(', ')}`)
  }
  {
    const { page } = pages.owner
    await go(page, '/more')
    await page.waitForSelector('[data-more-row="add"]', { timeout: 15000 }).catch(() => null)
    const rows = await page.$$eval('[data-more-row]', (r) => r.map((x) => x.dataset.moreRow))
    check(['requests', 'report', 'checks', 'welfare', 'add'].every((k) => rows.includes(k)), 'an owner: Registrations, Report a concern, Working With Children Checks, Welfare reports, Add features', `an owner's rows: ${rows.join(', ')}`)
    check(!rows.some((k) => ['kit', 'sponsors', 'rosters', 'club_health', 'activity', 'programs'].includes(k)), 'no kit list, sponsors, rosters, club health, activity or programs until added')
    await go(page, '/admin')
    check(Boolean(await page.$('[data-more-group]')) , 'the old Admin address shows More')
    await go(page, '/settings')
    check(Boolean(await page.$('[data-more-group]')), 'the old Settings address shows More')
  }

  head('4. Add features: everything outside the core is off for Demo Academy and the SPL, one tap to add')
  for (const [name, org] of [['Demo Academy', DEMO_ACADEMY], ['the SPL', SPL]]) {
    const { count } = await admin.from('academy_extras').select('feature', { count: 'exact', head: true }).eq('academy_id', org)
    check((count ?? 0) === 0, `${name} has added nothing: it sees what a new club sees`, `${name} has ${count} added features`)
  }
  {
    const { page } = pages.owner
    await go(page, '/more/features')
    await page.waitForSelector('[data-extra]', { timeout: 15000 }).catch(() => null)
    const extras = await page.$$eval('[data-extra]', (r) => r.map((x) => ({ key: x.dataset.extra, on: x.dataset.on })))
    check(extras.length >= 15 && extras.every((e) => e.on === '0'), `${extras.length} features offered, all off`, `offered ${extras.length}, on: ${extras.filter((e) => e.on === '1').map((e) => e.key).join(', ')}`)
    check(['kit', 'sponsors', 'rosters', 'club_health', 'activity', 'discipline', 'past_seasons', 'head_to_head', 'programs'].every((k) => extras.some((e) => e.key === k)), 'kit list, sponsors, rosters, club health, activity, discipline, past seasons, head to head and programs are all on the list')
    check(!extras.some((e) => e.key === 'referee_pay'), 'a club is not offered a league\'s features')
    try {
      await page.click('[data-extra="kit"] button')
      await page.waitForSelector('[data-extra="kit"][data-on="1"]', { timeout: 5000 })
      let row = null
      for (let i = 0; i < 20 && !row; i++) {
        await sleep(300)
        ;({ data: row } = await admin.from('academy_extras').select('feature').eq('academy_id', DEMO_ACADEMY).eq('feature', 'kit').maybeSingle())
      }
      check(Boolean(row), 'one tap adds the kit list')
      await go(page, '/more')
      await page.waitForSelector('[data-more-row="kit"]', { timeout: 15000 }).catch(() => null)
      check(Boolean(await page.$('[data-more-row="kit"]')), 'and it appears under More → FEATURES')
      await go(page, '/more/features')
      await page.waitForSelector('[data-extra="kit"][data-on="1"]', { timeout: 15000 }).catch(() => null)
      await page.click('[data-extra="kit"] button')
      await page.waitForSelector('[data-extra="kit"][data-on="0"]', { timeout: 5000 })
      let gone = false
      for (let i = 0; i < 20 && !gone; i++) {
        await sleep(300)
        const { data } = await admin.from('academy_extras').select('feature').eq('academy_id', DEMO_ACADEMY).eq('feature', 'kit').maybeSingle()
        gone = !data
      }
      check(gone, 'one tap takes it away again')
    } finally {
      // Leave Demo Academy as it was found: nothing added.
      await admin.from('academy_extras').delete().eq('academy_id', DEMO_ACADEMY).eq('feature', 'kit')
      await admin.from('activity_log').delete().eq('academy_id', DEMO_ACADEMY).in('action', ['feature.added', 'feature.removed']).eq('subject_name', 'kit').gte('at', STARTED)
    }
  }
  {
    const { page } = pages.parent
    await go(page, '/more/features')
    const buttons = await page.$$('[data-extra] button')
    check(buttons.length === 0, 'a parent who finds the address is offered nothing to add')
  }
  {
    const { page } = pages.organiser
    await go(page, '/more/features')
    await page.waitForSelector('[data-extra]', { timeout: 15000 }).catch(() => null)
    const extras = await page.$$eval('[data-extra]', (r) => r.map((x) => x.dataset.extra))
    check(extras.includes('referees') && extras.includes('referee_pay') && !extras.includes('kit'), 'the league is offered referees and referee payments, not a kit list', `the league's list: ${extras.join(', ')}`)
  }

  head('5. Fixtures and Teams, lean')
  {
    const { page } = pages.owner
    await go(page, '/calendar')
    check(!(await page.$('[data-fixtures-tabs]')), 'Fixtures has no second tab')
    const text = await page.evaluate(() => document.body.innerText)
    check(!/Results across the club/i.test(text) && !/next 60 days/i.test(text), 'no club-wide results strip, no subtitle')
    await go(page, '/teams')
    await page.waitForSelector('button', { timeout: 15000 }).catch(() => null)
    const teams = await page.evaluate(() => document.body.innerText)
    check(/\+ Add team/.test(teams), 'the owner\'s Teams starts with + Add team')
    check(!/past seasons/i.test(teams), 'past seasons are not listed until added')
  }
  {
    const { page } = pages.organiser
    await go(page, '/teams')
    await page.waitForSelector('[data-entered-teams]', { timeout: 15000 }).catch(() => null)
    const text = await page.evaluate(() => document.body.innerText)
    check(/\+ Enter a team/.test(text) && /entered/.test(text), 'the organiser\'s Teams is the teams entered, with + Enter a team', text.slice(0, 200))
    await go(page, '/calendar')
    const fx = await page.evaluate(() => document.body.innerText)
    check(!/No referee yet/.test(fx) && !/Referees ›/.test(fx), 'no referee prompts on the league\'s Fixtures until referees are added')
  }
  {
    const { page } = pages.coach
    await go(page, '/teams')
    await sleep(1500)
    const where = new URL(page.url()).pathname
    const text = await page.evaluate(() => document.body.innerText)
    check(/^\/admin\/teams\//.test(where) || /My teams/.test(text), `a coach's My team is their own squad (${where})`)
    const h = await page.evaluate(() => document.documentElement.scrollHeight)
    check(h < 3200, `the squad page is ${h}px, down from over 6,000`, `the squad page is still ${h}px`)
  }
  {
    const { page } = pages.parent
    await go(page, '/calendar')
    const rows = await page.$$eval('a[href^="/calendar/"]', (a) => a.length)
    const more = Boolean(await page.$('[data-show-more]'))
    check(rows <= 14, `a parent's Fixtures opens on the next ${rows} and ${more ? 'offers Show more' : 'that is all there is'}`, `a parent's Fixtures lists ${rows} rows at once`)
  }
} finally {
  await browser.close()
  await putBack()
}

console.log(process.exitCode ? '\n\x1b[31msome checks failed\x1b[0m' : '\n\x1b[32mall checks pass\x1b[0m')
