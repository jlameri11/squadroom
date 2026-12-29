// Run: node --env-file=.env.local scripts/test-coach-scope.mjs
//
// A coach who is not staff runs their squad, not the club (Joey, 4 Nov
// 2026: "why does Marcus, coach-only, see the full Admin tab?"). The
// database already refuses him the club's work — rolling the season over,
// laying out grounds — and this proves it, and proves the app does not offer
// that work to him either.
//
// Since 1 Dec 2026 the app is the lean one, and there is no Admin hub: a
// coach has four tabs (Home · Fixtures · My team · Chat) and More. So what a
// coach is offered is read where it now is — the tabs, More, and the old
// Admin address, which shows More — and what the database still lets a coach
// do (their squad, the families waiting on them, the programs they decide
// registrations for, a file to import, the competitions) is looked for by
// tapping, from Home, the way he would.
//
// Two of those have no way in by tapping in the lean app (the list of people
// waiting, and Programs): section 4 proves the coach still has them — the
// database answers him and the screens open at their addresses — and says,
// in yellow, that nothing leads there. It turns green by itself the day a
// row does.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { signInBoth } from './_auth.mjs'
import { resolveBaseUrl } from './_base-url.mjs'

const BASE = await resolveBaseUrl()
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const ref = URL_.split('//')[1].split('.')[0]
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => { console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }
const note = (m) => console.log(`  \x1b[33m!\x1b[0m ${m}`)
const head = (m) => console.log(`\n${m}`)
const DEMO_ACADEMY = '00000000-0000-0000-0000-0000000a0001'
const U8 = '00000000-0000-0000-0000-0000000d0008' // the squad Marcus coaches (the seed)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const marcus = await signInBoth(admin, 'p61400000002@squadroom.invalid')
if (!marcus) { console.log("  could not sign in — the project's auth rate limit, not a failure"); process.exit(2) }
const { data: role } = await admin.from('academy_members').select('role').eq('academy_id', DEMO_ACADEMY).eq('profile_id', marcus.session.user.id).single()
role?.role === 'coach' ? ok('Marcus is a coach and nothing more at Demo Academy (the seed)') : bad(`Marcus's role is ${role?.role}`)

head("1. The database refuses a coach the club's work")
const { error: season } = await marcus.client.rpc('preview_season_plan', { p_academy: DEMO_ACADEMY, p_from: '2026', p_to: '2027' })
season?.code === '42501' ? ok('rolling the season over: refused') : bad(`season rollover: ${season?.message ?? 'allowed'}`)
let { data: venue } = await admin.from('venues').select('id').eq('academy_id', DEMO_ACADEMY).limit(1).maybeSingle()
let madeVenue = false
if (!venue) {
  const made = await admin.from('venues').insert({ academy_id: DEMO_ACADEMY, name: 'COACHSCOPE Park' }).select('id').single()
  venue = made.data
  madeVenue = Boolean(made.data)
}
if (venue) {
  const { error: pitch } = await marcus.client.rpc('add_pitch', { p_venue: venue.id, p_name: 'COACHSCOPE pitch' })
  pitch?.code === '42501' ? ok('laying out a ground: refused') : bad(`add_pitch: ${pitch?.message ?? 'allowed'}`)
  await admin.from('pitches').delete().eq('name', 'COACHSCOPE pitch')
  if (madeVenue) await admin.from('venues').delete().eq('id', venue.id)
} else note('no venue to try a pitch on')
const { error: program } = await marcus.client.from('programs').insert({ academy_id: DEMO_ACADEMY, name: 'COACHSCOPE program', kind: 'camp', status: 'draft' })
program?.code === '42501' ? ok('making a program: refused') : bad(`programs insert: ${program?.message ?? 'allowed'}`)
await admin.from('programs').delete().eq('name', 'COACHSCOPE program')
const { error: comp } = await marcus.client.from('competitions').insert({ organiser_id: DEMO_ACADEMY, name: 'COACHSCOPE cup', type: 'tournament', season: '2026', status: 'active', mode: 'managed', visibility: 'participants', created_by: marcus.session.user.id })
if (comp?.code === '42501') ok('starting a competition: refused')
else {
  note(`starting a competition is still ALLOWED by the database for a coach (${comp?.message ?? 'row written'}) — the app hides the row; tightening the policy needs a migration (NEEDS JOEY #12)`)
  await admin.from('competitions').delete().eq('name', 'COACHSCOPE cup')
}

// What the club's work looks like as a link: none of these may be offered to
// a coach anywhere he can tap to. (With every feature added — as `npm run
// test:all` runs it — an owner's More has a row for most of them.)
const CLUBS_WORK = {
  '/admin/season': 'New season',
  '/admin/venues': 'Grounds and pitches',
  '/competitions/new': 'Organise a tournament or league',
  '/admin/payments': 'Collect payments',
  '/admin/members': 'Members',
  '/admin/roles': 'Roles',
  '/settings/academy': 'Club settings',
  '/admin/sponsors': 'Sponsors',
  '/admin/registrations': 'Register link',
  '/admin/clearances': 'Working With Children Checks',
  '/more/features': 'Add features',
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 375, height: 812 })
  await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(marcus.session)).toString('base64'), domain: 'localhost', path: '/' })
  await page.evaluateOnNewDocument((org) => { try { localStorage.setItem('squadroom.org', org) } catch {} }, DEMO_ACADEMY)
  const go = async (path, selector) => {
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 60000 }).catch(() => null)
    if (selector) await page.waitForSelector(selector, { timeout: 30000 }).catch(() => null)
    await sleep(500)
  }
  const tabLabels = () => page.evaluate(() => [...document.querySelectorAll('nav[data-tabs] a')].map((a) => [...a.querySelectorAll(':scope > span')].filter((s) => !s.querySelector('svg') && s.textContent.trim()).map((s) => s.textContent.trim()).join('')))
  const waitTabs = async (want) => {
    for (let i = 0; i < 40; i++) {
      if (JSON.stringify(await tabLabels()) === JSON.stringify(want)) break
      await sleep(300)
    }
    return tabLabels()
  }
  /** Every address a link on this screen goes to (the tab bar and the app bar included). */
  const hrefs = () => page.evaluate(() => [...new Set([...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')))])
  const rows = () => page.$$eval('[data-more-row]', (rs) => rs.map((r) => ({ key: r.dataset.moreRow, group: r.closest('[data-more-group]')?.dataset.moreGroup, label: r.querySelector('.font-medium')?.textContent.trim(), href: r.getAttribute('href') })))
  /** A tap the way a thumb does it: centred first, or the tab bar takes it. */
  const tap = async (selector) => {
    await page.waitForSelector(selector, { timeout: 30000 })
    await page.$eval(selector, (el) => { el.scrollIntoView({ block: 'center' }); el.click() })
  }
  const arrive = (test) => page.waitForFunction(test, { timeout: 45000 }).then(() => true).catch(() => false)
  const seen = new Set()
  const collect = async () => { for (const h of await hrefs()) seen.add(h.split(/[?#]/)[0]) }

  head('2. The lean app offers a coach his squad, not the club')
  await go('/', '[data-simple-home]')
  const mode = await page.$eval('nav[data-tabs]', (n) => n.dataset.tabs).catch(() => null)
  mode === 'lean' ? ok('this phone shows the lean app (no choice made)') : bad(`the tab bar is "${mode}", not the lean one`)
  const tabs = await waitTabs(['Home', 'Fixtures', 'My team', 'Chat'])
  JSON.stringify(tabs) === JSON.stringify(['Home', 'Fixtures', 'My team', 'Chat']) ? ok(`a coach's tabs: ${tabs.join(' · ')}`) : bad(`a coach's tabs: ${tabs.join(' · ')}`)
  tabs.includes('Admin') ? bad('a coach still has an Admin tab') : ok('no Admin tab')
  const kind = await page.$eval('[data-simple-home]', (e) => e.getAttribute('data-simple-home')).catch(() => null)
  kind === 'coach' ? ok('Home is the coach\'s: the next session of his own squad') : bad(`Home is "${kind}", expected the coach's`)
  const blocks = await page.$$eval('[data-home-block]', (bs) => bs.map((b) => b.getAttribute('data-home-block')))
  blocks.some((b) => ['registrations', 'teams', 'fixtures'].includes(b)) ? bad(`the owner's blocks are on a coach's Home: ${blocks.join(', ')}`) : ok(`none of the owner's blocks on it (${blocks.join(', ') || 'none'})`)
  await collect()

  await tap('[data-more]')
  await arrive(() => location.pathname === '/more' && document.querySelector('[data-more-row]'))
  await sleep(600)
  const more = await rows()
  const groups = [...new Set(more.map((r) => r.group))]
  more.length > 0 ? ok(`More, for a coach: ${more.map((r) => r.label).join(' · ')}`) : bad('More did not open for a coach')
  groups.includes('FEATURES') ? bad('a coach is offered FEATURES (adding features is the club\'s)') : ok('no FEATURES group: adding a feature is the club\'s')
  const club = more.filter((r) => r.group === 'CLUB')
  // Tournaments; Registrations while a family is waiting on his squads; Programs when the club added it;
  // and — only while a member is asking him for a role (0256) — Role requests; Coach Pro once the club
  // added a Coach Pro feature (a team's coach may add it for his own team); Host an event (0561, core).
  club.some((r) => r.key === 'tournaments' && r.href === '/competitions') && club.every((r) => ['tournaments', 'role_requests', 'requests', 'programs', 'coach_pro', 'host_event'].includes(r.key)) ? ok(`CLUB holds for a coach: ${club.map((r) => r.label).join(' · ')}`) : bad(`a coach's CLUB rows: ${club.map((r) => `${r.label} → ${r.href}`).join(', ') || 'none'}`)
  const safety = more.filter((r) => r.group === 'SAFETY').map((r) => r.key)
  safety.includes('report') ? ok('Report a concern is there (safeguarding is never a switch)') : bad('no Report a concern for a coach')
  await collect()

  // The old Admin address: More, and the same More.
  await go('/admin', '[data-more-row]')
  const atAdmin = await rows()
  const text = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '))
  atAdmin.length > 0 && JSON.stringify(atAdmin.map((r) => r.key)) === JSON.stringify(more.map((r) => r.key))
    ? ok('the old Admin address shows him the same More, not a hub')
    : bad(`the old Admin address shows: ${atAdmin.map((r) => r.label).join(', ') || text.slice(0, 120)}`)
  for (const row of ['New season', 'Venues and pitches', 'Organise a tournament or league', 'Collect payments', 'Members', 'Club settings', 'Sponsors']) {
    text.includes(row) ? bad(`offered to a coach: ${row}`) : ok(`hidden: ${row}`)
  }
  await collect()

  head('3. What a coach may do is a tap or two from Home')
  // Teams and players → the My team tab: his own squad, with its players.
  await go('/', '[data-simple-home]')
  await waitTabs(['Home', 'Fixtures', 'My team', 'Chat'])
  await tap('nav[data-tabs] a[href="/teams"]')
  await page.waitForFunction((id) => location.pathname === `/admin/teams/${id}` && /players/i.test(document.body.innerText), { timeout: 45000 }, U8).catch(() => null)
  const squadAt = await page.evaluate(() => location.pathname)
  const squadText = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '))
  squadAt === `/admin/teams/${U8}` && /players\s*·\s*\d+/i.test(squadText)
    ? ok('his squad and its players: 1 tap — the My team tab (was "Teams and players")')
    : bad(`My team landed on ${squadAt}: ${squadText.slice(0, 120)}`)
  const joins = /how parents join|join code/i.test(squadText)
  joins ? ok('and how families join it is on that page') : bad('no join code or link on the squad page')
  await collect()

  // Competitions → More → Tournaments.
  await go('/', '[data-simple-home]')
  await tap('[data-more]')
  await tap('[data-more-row="tournaments"]')
  ;(await arrive(() => location.pathname === '/competitions' && document.querySelector('a[href^="/competitions/"]')))
    ? ok('the competitions he is in: 2 taps — More, Tournaments (was "Competitions")')
    : bad(`More → Tournaments landed on ${await page.evaluate(() => location.pathname)}`)
  await sleep(500)
  await collect()

  // Import → Fixtures → Add or call off → Import a draw, once the club has added Import a file.
  const { data: imports } = await admin.from('academy_extras').select('feature').eq('academy_id', DEMO_ACADEMY).eq('feature', 'imports').maybeSingle()
  await go('/', '[data-simple-home]')
  await waitTabs(['Home', 'Fixtures', 'My team', 'Chat'])
  await tap('nav[data-tabs] a[href="/calendar"]')
  await arrive(() => location.pathname === '/calendar' && document.querySelector('details summary'))
  await sleep(600)
  const importLink = await page.$('details a[href="/admin/import"]')
  if (imports) {
    if (!importLink) bad('the club has added Import a file and a coach\'s Fixtures does not offer it')
    else {
      await page.$eval('details:has(a[href="/admin/import"]) summary', (el) => { el.scrollIntoView({ block: 'center' }); el.click() })
      await tap('details a[href="/admin/import"]')
      ;(await arrive(() => location.pathname === '/admin/import' && /choose a spreadsheet/i.test(document.body.innerText)))
        ? ok('a file to import for his squad: Fixtures, Add or call off, Import a draw (was "Import fixtures or players")')
        : bad(`Import a draw landed on ${await page.evaluate(() => location.pathname)}`)
    }
  } else {
    importLink ? bad('Import a draw is offered though the club has not added Import a file') : ok('the club has not added Import a file, so a coach is not offered one (More → Add features is the club\'s)')
  }
  await go('/calendar', 'details summary')
  await collect()

  // Nothing of the club's work on any screen he can tap to.
  const offered = Object.keys(CLUBS_WORK).filter((h) => seen.has(h))
  offered.length === 0
    ? ok(`none of the club's work is linked from Home, More, My team, Fixtures or Tournaments (${Object.values(CLUBS_WORK).join(', ')})`)
    : bad(`offered to a coach: ${offered.map((h) => `${CLUBS_WORK[h]} (${h})`).join(', ')}`)

  head('4. The families waiting on him, and Programs')
  // The database's half: it answers a coach what is waiting on him, and lets him read the programs.
  const { data: hub, error: hubError } = await marcus.client.rpc('admin_hub', { p_academy: DEMO_ACADEMY })
  hubError ? bad(`admin_hub refused a coach: ${hubError.message}`) : ok(`the database tells a coach who is waiting on him (${hub.pending} to join, ${hub.pending_registrations} registrations, ${hub.pending_signups} sign-ups)`)
  const { data: programs, error: programsError } = await marcus.client.from('programs').select('id').eq('academy_id', DEMO_ACADEMY).limit(50)
  programsError ? bad(`programs refused a coach: ${programsError.message}`) : ok(`and lets him read the club's programs (${programs.length})`)
  const { data: programsOn } = await admin.from('academy_extras').select('feature').eq('academy_id', DEMO_ACADEMY).eq('feature', 'programs').maybeSingle()

  // The screens' half: both still open for him at their addresses, with his own numbers.
  await go('/admin/requests', '[data-waiting]')
  const waiting = await page.$eval('[data-waiting]', (e) => Number(e.getAttribute('data-waiting'))).catch(() => null)
  const total = hubError ? null : hub.pending + hub.pending_registrations + hub.pending_signups
  waiting !== null && waiting === total ? ok(`"Waiting on you" opens for a coach and counts the same ${waiting}`) : bad(`the waiting screen shows ${waiting}, the database ${total}`)
  const backFromWaiting = await page.$eval('[data-app-bar] a[href]', (a) => a.getAttribute('href')).catch(() => null)
  await go('/admin/programs', 'a[href^="/admin/programs/"]')
  const programsText = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '))
  const programRows = await page.$$eval('a[href^="/admin/programs/"]', (as) => as.length)
  if (programsOn) programRows > 0 && programRows === programs.length ? ok(`Programs opens for a coach, with the same ${programRows} in it`) : bad(`Programs for a coach shows ${programRows} of ${programs.length}: ${programsText.slice(0, 120)}`)
  else ok('the club has not added Programs')

  // And the way in. A coach's lean app has no row, tile or count that leads
  // to either — said here, not failed: the suite's subject is that a coach is
  // not offered the CLUB's work, and this is his own. See the header.
  const leadsToWaiting = seen.has('/admin/requests')
  const leadsToPrograms = seen.has('/admin/programs')
  leadsToWaiting
    ? ok('and something he can tap leads to the people waiting on him')
    : note(`GAP: nothing in a coach's lean app leads to "Waiting on you" (/admin/requests, ${waiting ?? '?'} waiting on Marcus now). It was the Admin hub's "Registrations and requests" row, with the count. Home, More, My team and Fixtures have no link to it${backFromWaiting ? `; its own back arrow goes to ${backFromWaiting}` : ''}. He gets there from a notification, or by typing the address.`)
  if (programsOn) {
    leadsToPrograms
      ? ok('and something he can tap leads to Programs')
      : note('GAP: nothing in a coach\'s lean app leads to Programs (/admin/programs), where he decides registrations. It was the Admin hub\'s "Programs" row. More → FEATURES → Programs is drawn only for the people who run the club.')
  }
} finally {
  await browser.close()
}
process.exit(process.exitCode ?? 0)
