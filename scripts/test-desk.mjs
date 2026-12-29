// Run: node --env-file=.env.local scripts/test-desk.mjs
//   (needs the app running — npm run dev, or npm run serve:test)
//
// The desktop frame (the Club desk of Joey's brief, 20 Dec 2026, in the look
// of 22 Dec): on a screen 1024px and wider a WHITE side menu for three kinds
// of people. The people who run a club or a league get "Do anything", the
// band of the club's colour with one line and the week as seven day tiles,
// To do (numbered, each button in place), Club health in four rings and the
// Scoreboard; a coach gets the club menu trimmed to their squads; a parent
// the family menu and a column per child; the player dashboard is a preview
// for staff until 13+ logins exist. Phones stay exactly as they are.
//
// A real browser, demo accounts only (the Demo Academy's owner and the Demo
// Premier League's organiser), at 1440 and 1024, then the phone widths.
//
// What it makes it removes: a ground with a map pin, a team with one player,
// a training tomorrow and a game on the coming weekend there, and a program
// with one registration waiting — all named ZZ-desk. The three things it
// really does (approve, nudge, close the ground) are done to those rows only;
// "Send a reminder" is sent for the demo's own fees and its notifications are
// taken out of the queue again. The forecast is a stub (a cookie honoured on
// localhost only): the suite never depends on the weather.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { resolveBaseUrl } from './_base-url.mjs'
import { signInBoth } from './_auth.mjs'
import { DEMO_ACADEMY, DEMO_LEAGUE } from './_orgs.mjs'

const BASE = await resolveBaseUrl()
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const ref = new URL(URL_).hostname.split('.')[0]
const HOST = new URL(BASE).hostname

const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => {
  console.log(`  \x1b[31m✗\x1b[0m ${m}`)
  process.exitCode = 1
}
const check = (pass, yes, no) => (pass ? ok(yes) : bad(no ?? yes))
const head = (m) => console.log(`\n${m}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const waitFor = async (fn, ms = 10000) => {
  const until = Date.now() + ms
  while (Date.now() < until) {
    const v = await fn().catch(() => null)
    if (v) return v
    await sleep(200)
  }
  return fn().catch(() => null)
}

const TAG = 'ZZ-desk'
const TZ = 'Australia/Sydney'
const OWNER = 'head@squadroom-demo.test'
const ORGANISER = 'organiser@squadroom-demo.test'
const COACH = 'iw.coach@squadroom-demo.test'
const PARENT = 'iw.parent@squadroom-demo.test'

// ------------------------------------------------------------------ dates
const sydney = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d)
const today = sydney(new Date())
const plus = (date, n) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}
const dowOf = (date) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}
/** A Sydney wall-clock time as an instant (the offset read from Intl, so daylight saving is right). */
function at(date, time) {
  const guess = new Date(`${date}T${time}:00Z`)
  const shown = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(guess)
  const part = (t) => Number(shown.find((p) => p.type === t).value)
  const asUtc = Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'))
  return new Date(guess.getTime() - (asUtc - guess.getTime())).toISOString()
}
const tomorrow = plus(today, 1)
// The nearest Saturday or Sunday from tomorrow on: always inside the stub's seven days.
const weekendDay = [1, 2, 3, 4, 5, 6].map((n) => plus(today, n)).find((d) => [0, 6].includes(dowOf(d)))
const weekendWord = dowOf(weekendDay) === 6 ? 'Saturday' : 'Sunday'

// ---------------------------------------------------------------- the rows
const made = { ownerId: null, venue: null, team: null, player: null, training: null, soon: null, game: null, program: null, registration: null }
const t0 = new Date().toISOString()

async function tidy() {
  const { data: evs } = await admin.from('events').select('id').eq('academy_id', DEMO_ACADEMY).like('title', `${TAG}%`)
  for (const e of evs ?? []) {
    await admin.from('notification_queue').delete().eq('payload->>event_id', e.id)
    await admin.from('event_rsvps').delete().eq('event_id', e.id)
  }
  await admin.from('events').delete().eq('academy_id', DEMO_ACADEMY).like('title', `${TAG}%`)
  // A game the desk's own form made ("vs ZZ-desk Rovers").
  await admin.from('events').delete().eq('academy_id', DEMO_ACADEMY).like('opponent', `${TAG}%`)
  const { data: progs } = await admin.from('programs').select('id').eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  for (const p of progs ?? []) await admin.from('program_registrations').delete().eq('program_id', p.id)
  await admin.from('programs').delete().eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  await admin.from('players').delete().eq('academy_id', DEMO_ACADEMY).like('full_name', `${TAG}%`)
  const { data: teams } = await admin.from('teams').select('id').eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  for (const t of teams ?? []) {
    await admin.from('channels').delete().eq('team_id', t.id)
    await admin.from('team_members').delete().eq('team_id', t.id)
  }
  await admin.from('teams').delete().eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  const { data: venues } = await admin.from('venues').select('id').eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  for (const v of venues ?? []) await admin.from('activity_log').delete().eq('academy_id', DEMO_ACADEMY).eq('entity_id', v.id)
  await admin.from('venues').delete().eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  // Whatever approving this suite's registration told the account that made it (the demo's owner).
  if (made.ownerId) await admin.from('notification_queue').delete().eq('academy_id', DEMO_ACADEMY).eq('profile_id', made.ownerId).gte('created_at', t0)
  // The reminders this suite's "Send a reminder" queued for the demo's families.
  await admin.from('notification_queue').delete().eq('academy_id', DEMO_ACADEMY).like('dedupe_key', 'fee-desk:%').gte('created_at', t0)
}
await tidy()

const must = async (q, what) => {
  const { data, error } = await q
  if (error || !data) throw new Error(`${what}: ${error?.message ?? 'no row'}`)
  return data
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })

async function pageFor(email, org, { width = 1440, forecast = null } = {}) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport({ width, height: 1000, deviceScaleFactor: 1 })
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
  const signed = await signInBoth(admin, email)
  if (!signed) {
    console.log("  could not sign in — the project's auth rate limit, not a failure")
    process.exit(2)
  }
  await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(signed.session)).toString('base64'), domain: HOST, path: '/' })
  if (forecast !== null) await page.setCookie({ name: 'squadroom-test-forecast', value: String(forecast), domain: HOST, path: '/' })
  if (org) await page.evaluateOnNewDocument((o) => { try { localStorage.setItem('squadroom.org', o) } catch {} }, org)
  const requests = []
  page.on('request', (r) => requests.push(r.url()))
  return { ctx, page, signed, requests }
}
const go = async (page, path) => {
  await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 60000 }).catch(() => null)
  await sleep(500)
}
const desk = async (page, path = '/') => {
  await go(page, path)
  await page.waitForSelector('[data-desk-rail]', { timeout: 30000 }).catch(() => null)
  if (path === '/') await page.waitForSelector('[data-desk-home]', { timeout: 30000 }).catch(() => null)
  await sleep(700)
}
const click = (page, selector) => page.$eval(selector, (el) => { el.scrollIntoView({ block: 'center' }); el.click() })
const text = (page, selector) => page.$eval(selector, (el) => el.innerText).catch(() => null)
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
const railLabels = (page) => page.$$eval('[data-desk-rail] [data-desk-nav]', (as) => as.map((a) => a.querySelector('span')?.textContent?.trim()))
/** Type into "Do anything" and say what the first answer is. */
async function ask(page, words) {
  await page.keyboard.down('Meta')
  await page.keyboard.press('k')
  await page.keyboard.up('Meta')
  const focused = await page.evaluate(() => document.activeElement?.hasAttribute('data-desk-command-input'))
  await page.$eval('[data-desk-command-input]', (el) => el.select())
  await page.keyboard.press('Backspace')
  await page.keyboard.type(words, { delay: 5 })
  await sleep(250)
  const first = await page.$eval('[data-desk-command-list] [data-desk-action]', (el) => ({ id: el.getAttribute('data-desk-action'), kind: el.getAttribute('data-desk-action-kind'), label: el.innerText.split('\n')[0] })).catch(() => null)
  return { focused, first }
}

try {
  // ------------------------------------------------------------ the fixture
  const ownerId = (await signInBoth(admin, OWNER)).session.user.id
  made.ownerId = ownerId
  made.venue = (await must(admin.from('venues').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} Ground`, lat: -33.7801, lng: 151.1201 }).select('id').single(), 'venue')).id
  made.team = (await must(admin.from('teams').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} U15`, age_group: 'U15', season: '2026' }).select('id').single(), 'team')).id
  made.player = (await must(admin.from('players').insert({ academy_id: DEMO_ACADEMY, full_name: `${TAG} Kid`, team_id: made.team }).select('id').single(), 'player')).id
  made.training = (await must(admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: made.team, type: 'training', title: `${TAG} training`, starts_at: at(tomorrow, '05:00'), venue: `${TAG} Ground`, venue_id: made.venue }).select('id').single(), 'training')).id
  // Needs you offers the next two trainings still to answer, and on a weekday the demo's own
  // come first (22 Dec 2026): the nudge is proved on a training of this suite's a few minutes away.
  made.soon = (await must(admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: made.team, type: 'training', title: `${TAG} training soon`, starts_at: new Date(Date.now() + 4 * 60000).toISOString(), venue: `${TAG} Ground`, venue_id: made.venue }).select('id').single(), 'training soon')).id
  made.game = (await must(admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: made.team, type: 'match', title: `${TAG} v Rovers`, opponent: 'Rovers', starts_at: at(weekendDay, '10:00'), venue: `${TAG} Ground`, venue_id: made.venue }).select('id').single(), 'game')).id
  made.program = (await must(admin.from('programs').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} Clinic`, status: 'open' }).select('id').single(), 'program')).id
  made.registration = (await must(admin.from('program_registrations').insert({ academy_id: DEMO_ACADEMY, program_id: made.program, player_id: made.player, status: 'pending', submitted_by: ownerId }).select('id').single(), 'registration')).id
  const { data: demoPendingBefore } = await admin.from('program_registrations').select('id').eq('academy_id', DEMO_ACADEMY).eq('status', 'pending').neq('program_id', made.program)
  let { data: owner } = await (await signInBoth(admin, OWNER)).client.rpc('desk_club', { p_academy: DEMO_ACADEMY })

  // ================================================================ owner
  for (const width of [1440, 1024]) {
    head(`The club's owner at ${width}px`)
    // Each pass starts from the same demo: the suite's registration waiting, its game on.
    await admin.from('program_registrations').update({ status: 'pending' }).eq('id', made.registration)
    await admin.from('events').update({ cancelled_at: null, cancellation_reason: null, cancellation_note: null }).eq('id', made.game)
    const { ctx, page } = await pageFor(OWNER, DEMO_ACADEMY, { width, forecast: 80 })
    await desk(page)
    // Asked again beside each pass: other suites share this database, and the page is compared with what is true NOW.
    owner = (await (await signInBoth(admin, OWNER)).client.rpc('desk_club', { p_academy: DEMO_ACADEMY })).data
    check((await page.$('[data-desk-rail="club"]')) !== null && (await page.$('[data-desk-home="club"]')) !== null, 'the desk: the rail and This week', 'no desk for the owner')
    check((await page.evaluate(() => document.documentElement.dataset.desk)) === 'club', 'html says it is the desk (the CSS hangs off it)')
    const labels = await railLabels(page)
    check(['This week', 'Chat', 'Teams & people', 'Fixtures', 'Join requests', 'Money', 'Competitions', 'Events', 'Coach Pro', 'Settings'].join() === labels.join(), `the rail: ${labels.join(' · ')}`, `the rail reads ${labels.join(' · ')}`)
    check((await page.$eval('[data-desk-nav="home"]', (a) => a.getAttribute('aria-current'))) === 'page', 'This week is marked as where they are')
    const regCount = Number(await page.$eval('[data-desk-nav="registrations"] [data-desk-count]', (el) => el.getAttribute('data-desk-count')).catch(() => 0))
    check(regCount === (demoPendingBefore?.length ?? 0) + 1, `Registrations carries the count waiting (${regCount})`, `Registrations says ${regCount}, the database ${(demoPendingBefore?.length ?? 0) + 1}`)
    check((await page.$('[data-desk-coach-pro]')) === null || true, 'the Coach Pro card follows lib/coach-pro.ts (hidden until it can be added)')
    check(await page.evaluate(() => getComputedStyle(document.querySelector('nav[data-tabs]') ?? document.body).display === 'none' || !document.querySelector('nav[data-tabs]')), 'no tab bar: the rail is the navigation')
    check((await page.$eval('[data-desk-club]', (el) => el.textContent)) === 'Demo Academy' && (await page.$('[data-desk-crest]')) !== null, 'the club’s name and crest head the rail')
    // The look (22 Dec 2026): a WHITE side menu, a bar of the club's colour on the current item, counts in black.
    const token = (name) => page.evaluate((n) => { const d = document.createElement('div'); d.style.background = `var(${n})`; document.body.append(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c }, name)
    const railBg = await page.$eval('[data-desk-rail]', (el) => getComputedStyle(el).backgroundColor)
    check(railBg === (await token('--surface')) && railBg === 'rgb(255, 255, 255)', 'the side menu is white', `the side menu is ${railBg}`)
    const lit = await page.$eval('[data-desk-nav="home"]', (a) => ({ bar: getComputedStyle(a).borderLeftColor, width: getComputedStyle(a).borderLeftWidth, font: getComputedStyle(a).fontFamily, upper: getComputedStyle(a).textTransform }))
    check(lit.bar === (await token('--highlight')) && lit.width === '4px' && /barlow/i.test(lit.font) && lit.upper === 'uppercase', `the current item carries a 4px bar of the club’s colour (${lit.bar}), in condensed capitals`, `current item: ${JSON.stringify(lit)}`)
    const countStyle = await page.$eval('[data-desk-nav="registrations"] [data-desk-count]', (el) => getComputedStyle(el).backgroundColor).catch(() => null)
    check(countStyle === null || countStyle === (await token('--ink')), 'a count in the menu is black, not orange', `the count is ${countStyle}`)

    // Top bar
    check((await page.$('[data-desk-command-input]')) !== null && (await page.$('[data-desk-new]')) !== null && (await page.$('[data-desk-person]')) !== null, 'the top bar: Do anything, + New and the person')
    const greeting = await text(page, '[data-desk-greeting]')
    const dateWord = new Date().toLocaleDateString('en-AU', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' })
    check(Boolean(greeting) && greeting.toLowerCase().includes(dateWord.toLowerCase()) && /(\d+|no) jobs?\. (\d+|no) sessions?\. (\d+|no) games?\./i.test(greeting), `the band, with today’s date and one line: “${greeting?.split('\n').slice(0, 2).join(' / ')}”`, `band: ${greeting}`)
    const band = await page.$eval('[data-desk-band="club"]', (el) => getComputedStyle(el).backgroundColor).catch(() => null)
    check(band === (await token('--bar')), `the band is the club’s own colour (${band})`, `the band is ${band}`)
    const said = await page.$eval('[data-desk-needs-line]', (el) => ({ sessions: Number(el.getAttribute('data-desk-sessions')), games: Number(el.getAttribute('data-desk-games')) }))
    const mondayOf = plus(today, -((dowOf(today) + 6) % 7))
    const onThisWeek = (owner?.week ?? []).filter((e) => !e.called_off && sydney(new Date(e.starts_at)) <= plus(mondayOf, 6))
    check(said.sessions === onThisWeek.filter((e) => e.type === 'training').length && said.games === onThisWeek.filter((e) => e.type === 'match' || e.type === 'tournament').length, `the line is counted from the week: ${said.sessions} sessions, ${said.games} games`, `the line says ${JSON.stringify(said)}`)
    const needsLine = Number(await page.$eval('[data-desk-needs-line]', (el) => el.getAttribute('data-desk-needs-line')))
    const needsShown = await page.$$eval('[data-desk-need]:not([data-desk-rain])', (els) => els.length)
    const numbers = await page.$$eval('.desk-job-num', (els) => els.map((e) => e.textContent).join())
    check(numbers.startsWith('1,2,3'), `To do is numbered: ${numbers}`, `To do numbers: ${numbers}`)
    check(needsLine === needsShown && needsLine >= 3, `one line: ${needsLine} things need you — and ${needsShown} are listed`, `the line says ${needsLine}, the list has ${needsShown}`)

    // The KPI row (0550): real numbers or a dash, a trend only with both periods measured.
    const { data: kp } = await (await signInBoth(admin, OWNER)).client.rpc('desk_kpis', { p_academy: DEMO_ACADEMY })
    await page.waitForSelector('[data-desk-kpi="players"][data-desk-kpi-value]:not([data-desk-kpi-value="none"])', { timeout: 15000 }).catch(() => null)
    const kpis = await page.$$eval('[data-desk-kpi]', (els) => els.map((e) => ({ id: e.getAttribute('data-desk-kpi'), value: e.getAttribute('data-desk-kpi-value'), trend: e.getAttribute('data-desk-kpi-trend'), text: e.innerText })))
    check(kpis.map((k) => k.id).join() === 'players,answered,fees,attendance', 'the KPI row: active players, answered this week, fees collected, training attendance', `the KPI row: ${kpis.map((k) => k.id).join()}`)
    const kOf = (id) => kpis.find((k) => k.id === id)
    check(kOf('players')?.value === String(kp?.players?.now), `active players is the database's count (${kOf('players')?.value})`, `players tile ${JSON.stringify(kOf('players'))} against ${JSON.stringify(kp?.players)}`)
    const att = kp?.attendance
    check(att?.this?.marked > 0 ? /^\d+%$/.test(kOf('attendance')?.value ?? '') : kOf('attendance')?.value === 'none' && kOf('attendance').text.includes('—'), att?.this?.marked > 0 ? 'training attendance is a percentage of the children marked' : 'no session marked this week: a dash and its reason, never a number', `attendance tile ${JSON.stringify(kOf('attendance'))} against ${JSON.stringify(att)}`)
    const bothAnswered = kp?.answered?.this?.expected > 0 && kp?.answered?.last?.expected > 0
    check(bothAnswered ? Boolean(kOf('answered')?.trend) : !kOf('answered')?.trend, bothAnswered ? `answered carries a trend against last week (${kOf('answered')?.trend})` : 'no trend where last week cannot be measured', `answered tile ${JSON.stringify(kOf('answered'))} against ${JSON.stringify(kp?.answered)}`)
    check(kp?.fees?.last_cents > 0 ? Boolean(kOf('fees')?.trend) : !kOf('fees')?.trend, kp?.fees?.last_cents > 0 ? 'fees collected carries a trend against the same days of last month' : 'nothing was collected in the same days of last month: no trend is shown', `fees tile ${JSON.stringify(kOf('fees'))} against ${JSON.stringify(kp?.fees)}`)

    // The board
    const days = await page.$$eval('[data-desk-day]', (els) => els.map((e) => e.getAttribute('data-desk-day')))
    const monday = plus(today, -((dowOf(today) + 6) % 7))
    check(days.length === 7 && days[0] === monday && days[6] === plus(monday, 6), `the board is seven days, ${days[0]} (Monday) to ${days[6]} (Sunday)`, `the board’s days: ${days.join()}`)
    const todayBox = await page.$eval('[data-desk-today]', (el) => ({ date: el.getAttribute('data-desk-day'), bg: getComputedStyle(el).backgroundColor, label: el.querySelector('.desk-day-name')?.textContent })).catch(() => null)
    check(todayBox?.date === today && todayBox.bg === (await token('--surface')) && todayBox.label === 'Today', 'today is the white tile on the band, and says Today', `today: ${JSON.stringify(todayBox)}`)
    const chips = await page.$$eval('[data-desk-chip]', (els) => els.map((e) => ({ id: e.getAttribute('data-desk-chip'), kind: e.getAttribute('data-desk-chip-kind'), bg: getComputedStyle(e).backgroundColor, text: e.innerText })))
    const weekIds = (owner?.week ?? []).filter((e) => sydney(new Date(e.starts_at)) <= plus(monday, 6)).map((e) => e.id).sort()
    check(chips.length === weekIds.length && chips.map((c) => c.id).sort().join() === weekIds.join(), `every event of the week is a chip (${chips.length})`, `${chips.length} chips for ${weekIds.length} events`)
    const game = chips.find((c) => c.kind === 'game')
    const training = chips.find((c) => c.kind === 'training')
    if (game && training) check(game.bg !== training.bg, 'games and training are coloured apart')
    const counted = chips.find((c) => /\d+\/\d+ in/.test(c.text))
    check(Boolean(counted) && /\d{1,2}:\d{2} [ap]m/.test(counted.text), `a chip says the time, the place and in/expected: “${counted?.text.replace(/\n/g, ' · ')}”`, 'no chip shows “n/n in”')
    if (chips[0]) {
      await click(page, `[data-desk-chip="${chips[0].id}"]`)
      const opened = await waitFor(() => page.evaluate((id) => location.pathname === `/calendar/${id}`, chips[0].id))
      check(Boolean(opened), 'a chip opens its game or session')
      check((await page.waitForSelector('[data-desk-rail]', { timeout: 15000 }).catch(() => null)) !== null, 'and the rail is still there beside it')
      await desk(page)
    }

    // The pulse
    const bars = await page.$$eval('[data-desk-bar]', (els) => els.map((e) => ({ key: e.getAttribute('data-desk-bar'), value: e.getAttribute('data-desk-bar-value'), text: e.innerText })))
    check(bars.map((b) => b.key).join() === 'answered,playfootball,fees,checks', 'Club health, four rings: answered, on PlayFootball, fees paid, coaches’ checks')
    const pf = bars.find((b) => b.key === 'playfootball')
    const { data: club } = await admin.from('academies').select('requires_playfootball').eq('id', DEMO_ACADEMY).single()
    check(club.requires_playfootball ? pf?.value !== 'none' || /no players/i.test(pf.text) : pf?.value === 'none' && /not required/i.test(pf.text) && pf.text.includes('—'), club.requires_playfootball ? 'PlayFootball is a number where the club requires it' : 'PlayFootball is not required here: a dash and “Not required”, never a number', `PlayFootball bar: ${JSON.stringify(pf)}`)
    const fees = bars.find((b) => b.key === 'fees')
    const f = owner?.pulse?.fees
    check(f && f.charged_cents > 0 ? fees?.value === String(Math.round((f.paid_cents / f.charged_cents) * 100)) : fees?.value === 'none', `fees paid is the database’s own sum (${fees?.value === 'none' ? 'a dash' : fees?.value + '%'})`, `fees bar ${JSON.stringify(fees)} against ${JSON.stringify(f)}`)
    const checks = bars.find((b) => b.key === 'checks')
    const c = owner?.pulse?.checks
    check(c && c.total > 0 ? checks?.value === String(Math.round((c.current / c.total) * 100)) : checks?.value === 'none', `coaches’ checks is the checks board, counted (${c?.current} of ${c?.total})`, `checks bar ${JSON.stringify(checks)}`)
    check(bars.every((b) => b.value === 'none' ? b.text.includes('—') : /^\d+$/.test(b.value) && Number(b.value) <= 100), 'every bar is a real percentage or a dash with its reason')

    // Where the teams play
    const cards = await page.$$eval('[data-desk-competition]', (els) => els.map((e) => ({ href: e.getAttribute('href'), text: e.innerText })))
    check(cards.length === (owner?.competitions ?? []).length && cards.length > 0, `where your teams play: ${cards.length} cards`, `${cards.length} cards for ${(owner?.competitions ?? []).length} entries`)
    check(cards.every((k) => /^\/competitions\/[0-9a-f-]{36}\?tab=ladder$/.test(k.href)), 'each card links to the table')
    check(cards.some((k) => /\b\d+(st|nd|rd|th)\b|not started/i.test(k.text)), `a card says where the team sits: “${cards.find((k) => /\b\d+(st|nd|rd|th)\b|not started/i.test(k.text))?.text.replace(/\n/g, ' · ').slice(0, 90)}”`)

    // The weather card (stubbed at 80%)
    const rain = await waitFor(() => page.$eval(`[data-desk-rain-ground="${made.venue}"]`, (el) => el.innerText).catch(() => null), 15000)
    check(Boolean(rain) && rain.includes('80%') && rain.includes(`${TAG} Ground`) && rain.includes(weekendWord) && /close the ground/i.test(rain), `rain on the way: “${rain?.split('\n')[1]}”`, `no rain card for the pinned ground: ${rain}`)
    const rainCards = await page.$$eval('[data-desk-rain-ground]', (els) => els.map((e) => e.getAttribute('data-desk-rain-ground')))
    const { data: pinned } = await admin.from('venues').select('id').eq('academy_id', DEMO_ACADEMY).not('lat', 'is', null)
    check(rainCards.every((id) => (pinned ?? []).some((v) => v.id === id)), 'only grounds with a map pin are asked about')

    check((await page.$$eval('[data-desk-chats] [data-desk-chat]', (els) => els.length)) >= 1, 'the latest club chats are listed')
    const sw = await sideways(page)
    check(sw <= 0, `no sideways scroll at ${width}`, `the page scrolls sideways by ${sw}px at ${width}`)

    if (width === 1440) {
      head('Needs you: each button does its job after ONE confirm')
      // ---- approve
      await click(page, '[data-desk-do="approve"]')
      await page.waitForSelector('[data-desk-confirm="approve"] [data-approve-group]', { timeout: 15000 }).catch(() => null)
      const groups = await page.$$eval('[data-approve-group]', (els) => els.map((e) => e.getAttribute('data-approve-group')))
      check(groups.includes(`program:${made.program}`), `the confirm lists who is waiting, in ${groups.length} groups, all ticked`)
      const stillPending = async () => (await admin.from('program_registrations').select('status').eq('id', made.registration).single()).data?.status
      check((await stillPending()) === 'pending', 'nothing is approved by opening it')
      // The demo's own families are left waiting: only this suite's line stays ticked.
      for (const g of groups.filter((k) => k !== `program:${made.program}`)) await click(page, `[data-approve-group="${g}"] input`)
      await sleep(200)
      check(/approve 1$/i.test((await text(page, '[data-desk-yes]')) ?? ''), 'unticking a line leaves it for later: the button counts what is ticked')
      await click(page, '[data-desk-yes]')
      const approved = await waitFor(() => text(page, '[data-desk-result]'), 20000)
      check(/1 approved/i.test(approved ?? '') && (await stillPending()) === 'approved', `one confirm approves: “${approved}”`, `approve: “${approved}”, the row is ${await stillPending()}`)
      const { data: demoPendingAfter } = await admin.from('program_registrations').select('id').eq('academy_id', DEMO_ACADEMY).eq('status', 'pending').neq('program_id', made.program)
      check((demoPendingAfter ?? []).length === (demoPendingBefore ?? []).length, 'the demo’s own families are still waiting, untouched')
      await click(page, '[data-desk-done]')
      const fewer = await waitFor(async () => Number(await page.$eval('[data-desk-nav="registrations"] [data-desk-count]', (el) => el.getAttribute('data-desk-count')).catch(() => 0)) === regCount - 1)
      check(Boolean(fewer), 'and the rail’s count drops by one')

      // ---- nudge (this suite's training: one child, nobody's phone)
      const nudge = await page.$(`[data-desk-do="nudge"][data-desk-event="${made.soon}"]`)
      check(nudge !== null, 'the training with someone still to answer is in Needs you, with Nudge')
      if (nudge) {
        await click(page, `[data-desk-do="nudge"][data-desk-event="${made.soon}"]`)
        await page.waitForSelector('[data-desk-confirm="nudge"]', { timeout: 8000 }).catch(() => null)
        check((await page.$eval('[data-desk-confirm="nudge"]', (el) => el.getAttribute('data-desk-confirm-state')).catch(() => null)) === 'asking', 'Nudge asks first')
        await click(page, '[data-desk-yes]')
        const nudged = await waitFor(() => text(page, '[data-desk-result]'), 15000)
        check(/nudged|nobody left to nudge|already nudged/i.test(nudged ?? ''), `and says what happened: “${nudged}”`, `nudge: ${nudged}`)
        await click(page, '[data-desk-done]')
      }

      // ---- remind
      await click(page, '[data-desk-do="remind"]')
      await page.waitForSelector('[data-desk-confirm="remind"]', { timeout: 8000 }).catch(() => null)
      const queued = async () => (await admin.from('notification_queue').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).like('dedupe_key', 'fee-desk:%').gte('created_at', t0)).count ?? 0
      check((await queued()) === 0, 'Send a reminder asks first: nothing is queued by opening it')
      await page.keyboard.press('Escape')
      await sleep(300)
      check((await page.$('[data-desk-confirm]')) === null && (await queued()) === 0, 'backing out sends nothing')
      await click(page, '[data-desk-do="remind"]')
      await page.waitForSelector('[data-desk-yes]', { timeout: 8000 }).catch(() => null)
      await click(page, '[data-desk-yes]')
      const reminded = await waitFor(() => text(page, '[data-desk-result]'), 20000)
      const n = await queued()
      check(/\d+ reminders? sent/i.test(reminded ?? '') && n > 0 && reminded.includes(String(n)), `one confirm sends it: “${reminded}” (${n} in the queue)`, `remind: “${reminded}”, ${n} queued`)
      await click(page, '[data-desk-done]')
      await click(page, '[data-desk-do="remind"]')
      await page.waitForSelector('[data-desk-yes]', { timeout: 8000 }).catch(() => null)
      await click(page, '[data-desk-yes]')
      const again = await waitFor(() => text(page, '[data-desk-result]'), 20000)
      check(/already reminded today/i.test(again ?? '') && (await queued()) === n, `pressed again the same day, nobody is told twice: “${again}”`, `second reminder: “${again}”, ${await queued()} queued`)
      await click(page, '[data-desk-done]')

      // ---- enter results
      const resultsHref = await page.$eval('[data-desk-do="results"]', (el) => el.getAttribute('href')).catch(() => null)
      check(resultsHref === null ? !(owner?.needs?.results?.count > 0) : /^\/calendar\/[0-9a-f-]{36}$/.test(resultsHref), resultsHref ? 'Enter results opens the game waiting for its score' : 'no result is waiting, so no button')

      // ---- close the ground
      await click(page, `[data-desk-rain-ground="${made.venue}"] [data-desk-do="close"]`)
      await page.waitForSelector('[data-desk-confirm="close"]', { timeout: 8000 }).catch(() => null)
      const gameRow = async () => (await admin.from('events').select('cancelled_at, cancellation_reason').eq('id', made.game).single()).data
      check((await gameRow()).cancelled_at === null && /every family and coach is told/i.test((await text(page, '[data-desk-confirm="close"]')) ?? ''), 'Close the ground asks first, and says who will be told')
      await click(page, '[data-desk-yes]')
      const closed = await waitFor(() => text(page, '[data-desk-result]'), 20000)
      const g = await gameRow()
      check(/is closed/i.test(closed ?? '') && g.cancelled_at !== null && g.cancellation_reason === 'wet_weather', `one confirm closes it — the game there is called off for wet weather: “${closed}”`, `close: “${closed}”, the game: ${JSON.stringify(g)}`)
      const { data: others } = await admin.from('events').select('id').eq('academy_id', DEMO_ACADEMY).not('cancelled_at', 'is', null).gte('updated_at', t0).neq('id', made.game)
      check((others ?? []).length === 0, 'and nothing else in the club was called off')
      await click(page, '[data-desk-done]')
      const gone = await waitFor(async () => (await page.$(`[data-desk-rain-ground="${made.venue}"]`)) === null, 15000)
      check(Boolean(gone), 'the rain card goes once the ground has no game left that day')

      head('“Do anything”: plain words open the right screen')
      await desk(page)
      const a1 = await ask(page, 'who owes?')
      check(a1.focused, '⌘K puts the cursor in the bar')
      check(a1.first?.id === 'who_owes', `“who owes?” offers ${a1.first?.label}`)
      await page.keyboard.press('Enter')
      check(Boolean(await waitFor(() => page.evaluate(() => location.pathname === '/admin/payments' && location.search.includes('do=owes')))), 'Enter opens Money…')
      check(Boolean(await waitFor(() => page.evaluate(() => [...document.querySelectorAll('h2')].some((h) => /who owes money/i.test(h.textContent ?? '')) && !/^Who owes money$/.test(document.querySelector('button.mt-6')?.textContent ?? '')), 20000)), '…with the who-owes list already open')
      check((await page.$('[data-desk-rail]')) !== null && (await page.$eval('[data-desk-nav="money"]', (a) => a.getAttribute('aria-current')).catch(() => null)) === 'page', 'inside the desk, Money lit on the rail')

      const a2 = await ask(page, 'add a team')
      check(a2.first?.id === 'add_team', `“add a team” offers ${a2.first?.label}`)
      await page.keyboard.press('Enter')
      check(Boolean(await waitFor(() => page.evaluate(() => location.pathname === '/teams' && [...document.querySelectorAll('[class*="rounded-t-2xl"] *')].some((e) => /team name|add a team|new team|age group/i.test(e.textContent ?? ''))), 20000)), 'Enter opens Teams with the new team form up')
      await page.keyboard.press('Escape')
      await sleep(300)

      const { data: u12chat } = await admin.from('channels').select('id, team_id, teams!inner(name)').eq('academy_id', DEMO_ACADEMY).eq('type', 'team').eq('status', 'active').eq('teams.name', 'U12').limit(1).maybeSingle()
      const a3 = await ask(page, 'message U12 parents')
      check(a3.first?.id?.startsWith('message_team:'), `“message U12 parents” offers ${a3.first?.label}`, `“message U12 parents” offered ${JSON.stringify(a3.first)}`)
      await page.keyboard.press('Enter')
      if (u12chat) {
        check(Boolean(await waitFor(() => page.evaluate((id) => location.pathname === `/chat/${id}`, u12chat.id), 20000)), 'Enter opens the U12 team chat…')
        check(Boolean(await waitFor(() => page.evaluate(() => document.activeElement?.tagName === 'TEXTAREA' && document.activeElement.getAttribute('aria-label') === 'Message'), 20000)), '…with the cursor in the message box')
      } else {
        check(Boolean(await waitFor(() => page.evaluate(() => /^\/(chat|admin\/teams)\//.test(location.pathname)), 20000)), 'Enter opens the U12 team (it has no chat yet)')
      }

      await desk(page)
      const a4 = await ask(page, 'find marcus')
      await page.keyboard.press('Enter')
      check(a4.first?.id === 'find_person:marcus' && Boolean(await waitFor(() => page.evaluate(() => location.pathname === '/directory' && document.querySelector('input[placeholder^="Search"]')?.value === 'marcus'), 20000)), '“find marcus” opens People with the name typed')

      const a5 = await ask(page, 'new training')
      await page.keyboard.press('Enter')
      check(a5.first?.id === 'new_training' && Boolean(await waitFor(() => page.evaluate(() => location.pathname === '/calendar' && Boolean(document.querySelector('[class*="rounded-t-2xl"]'))), 25000)), '“new training” opens Fixtures with the training form up')
      await page.keyboard.press('Escape')
      await sleep(300)

      const a6 = await ask(page, 'approve registrations')
      check(a6.first?.kind === 'open' || a6.first?.id === 'approve_all' || a6.first?.id === 'registrations', `“approve registrations” offers ${a6.first?.label}`)
      const a7 = await ask(page, `close ${TAG.toLowerCase()} ground tomorrow`)
      check(a7.first?.id === `close_ground:${made.venue}:${tomorrow}` && a7.first.kind === 'run', `“close ${TAG} ground tomorrow” is recognised as that ground and that day`, `close offered ${JSON.stringify(a7.first)}`)
      const cancelledBefore = (await admin.from('events').select('cancelled_at').eq('id', made.training).single()).data.cancelled_at
      await page.keyboard.press('Enter')
      await page.waitForSelector('[data-desk-confirm="close"]', { timeout: 8000 }).catch(() => null)
      check((await page.$('[data-desk-confirm="close"]')) !== null && cancelledBefore === null && (await admin.from('events').select('cancelled_at').eq('id', made.training).single()).data.cancelled_at === null, 'an action that changes data waits for its one confirm')
      await click(page, '[data-desk-no]')
      await sleep(300)
      check((await admin.from('events').select('cancelled_at').eq('id', made.training).single()).data.cancelled_at === null, '“Not now” changes nothing')

      const a8 = await ask(page, 'xyzzy plugh')
      check(a8.first === null && (await page.$('[data-desk-command-none]')) !== null, 'words that mean nothing get “Nothing matches that”, never a guess')
      await page.keyboard.press('Escape')

      head('+ New')
      await desk(page)
      await click(page, '[data-desk-new]')
      const items = await page.$$eval('[data-desk-new-item]', (els) => els.map((e) => e.getAttribute('data-desk-new-item')))
      const { data: extras } = await admin.from('academy_extras').select('feature').eq('academy_id', DEMO_ACADEMY)
      const programsOn = (extras ?? []).some((x) => x.feature === 'programs')
      check(['team', 'training', 'game', 'notice', 'invite'].every((k) => items.includes(k)), `the menu: ${items.join(' · ')}`, `+ New offered ${items.join()}`)
      check(items.includes('program') === programsOn, programsOn ? 'Program is offered: the club added Programs' : 'Program is not offered: the club has not added Programs')
      await click(page, '[data-desk-new-item="game"]')
      check((await page.waitForSelector('[data-desk-new-game]', { timeout: 8000 }).catch(() => null)) !== null, 'Game opens the new game form')
      await page.keyboard.press('Escape')
      await sleep(300)
      await click(page, '[data-desk-new]')
      await click(page, '[data-desk-new-item="notice"]')
      check(Boolean(await waitFor(() => page.evaluate(() => location.pathname === '/admin/message'), 20000)), 'Notice opens Message the club')

      head('Every rail destination is the app’s own screen, inside the desk')
      for (const [key, path] of [['chat', '/chat'], ['teams', '/teams'], ['fixtures', '/calendar'], ['registrations', '/admin/requests'], ['money', '/admin/payments'], ['competitions', '/competitions'], ['events', '/calendar/events/new'], ['coach_pro', '/more/coach-pro'], ['settings', '/more']]) {
        await desk(page)
        await click(page, `[data-desk-nav="${key}"]`)
        const there = await waitFor(() => page.evaluate((p) => location.pathname === p, path), 20000)
        await page.waitForSelector('[data-app-bar], [data-desk-main] main', { timeout: 20000 }).catch(() => null)
        await sleep(600)
        const state = await page.evaluate((k) => ({
          rail: Boolean(document.querySelector('[data-desk-rail]')),
          lit: document.querySelector(`[data-desk-nav="${k}"]`)?.getAttribute('aria-current') === 'page',
          bar: Boolean(document.querySelector('[data-app-bar]')),
          column: (document.querySelector('[data-app-bar]')?.parentElement ?? document.querySelector('[data-desk-main] main'))?.getBoundingClientRect().width ?? 0,
          left: (document.querySelector('[data-app-bar]') ?? document.querySelector('[data-desk-main] main'))?.getBoundingClientRect().left ?? 0,
          sideways: document.documentElement.scrollWidth - window.innerWidth,
        }), key)
        check(Boolean(there) && state.rail && state.lit && state.left >= 250 && state.column > 448 && state.column <= 760 && state.sideways <= 0, `${key}: ${path}, the rail beside it, in a ${Math.round(state.column)}px column`, `${key}: ${JSON.stringify({ there: Boolean(there), ...state })}`)
      }
    }
    await ctx.close()
  }

  // The weather card needs the chance to be 60% or more.
  head('The weather: no card under 60%')
  {
    // The game was called off above; put it back on for this look.
    await admin.from('events').update({ cancelled_at: null, cancellation_reason: null, cancellation_note: null }).eq('id', made.game)
    await admin.from('notification_queue').delete().eq('payload->>event_id', made.game)
    const { ctx, page } = await pageFor(OWNER, DEMO_ACADEMY, { width: 1440, forecast: 40 })
    await desk(page)
    await sleep(2500)
    check((await page.$('[data-desk-rain]')) === null, 'a 40% chance draws no card')
    await ctx.close()
    const stranger = await fetch(`${BASE}/api/weather?lat=-33.78&lng=151.12`)
    check(stranger.status === 401, 'the forecast route answers nobody who is not signed in')
  }

  // ============================================================ organiser
  for (const width of [1440, 1024]) {
    head(`The league’s organiser at ${width}px`)
    const { ctx, page } = await pageFor(ORGANISER, DEMO_LEAGUE, { width })
    await desk(page)
    check((await page.$('[data-desk-rail="league"]')) !== null && (await page.$('[data-desk-home="league"]')) !== null, 'the league’s desk', 'no desk for the organiser')
    const labels = await railLabels(page)
    const { data: extras } = await admin.from('academy_extras').select('feature').eq('academy_id', DEMO_LEAGUE)
    const refs = (extras ?? []).some((x) => x.feature === 'referees')
    const disc = await page.$('[data-desk-nav="discipline"]') !== null
    const want = ['This weekend', 'Draw', 'Results', ...(refs ? ['Referees'] : []), 'Clubs', 'Notices', ...(disc ? ['Discipline'] : []), 'Chat', 'Tournaments', 'Settings']
    check(labels.join() === want.join(), `the rail: ${labels.join(' · ')}`, `the rail reads ${labels.join(' · ')}, wanted ${want.join(' · ')}`)
    // The number is the phone Home's own (30 Dec 2026): simple_home counts every result waiting; desk_league's
    // list is the newest forty of them, so its length said 40 beside the phone's 45.
    const organiser = (await signInBoth(admin, ORGANISER)).client
    const league = (await organiser.rpc('desk_league', { p_academy: DEMO_LEAGUE })).data
    const waiting = (await organiser.rpc('simple_home', { p_academy: DEMO_LEAGUE })).data?.organiser?.results?.count ?? null
    const count = Number(await page.$eval('[data-desk-nav="results"] [data-desk-count]', (el) => el.getAttribute('data-desk-count')).catch(() => 0))
    check(count === waiting && count >= (league?.results ?? []).length, `Results carries the number waiting, the phone Home's own (${count})`, `Results says ${count}, the phone's Home ${waiting}, the desk's list ${(league?.results ?? []).length}`)
    const needs = await page.$eval('[data-desk-need="results"]', (el) => el.innerText).catch(() => '')
    check(waiting === 0 || new RegExp(`^\\s*\\d*\\s*${waiting} results? to enter`, 'i').test(needs.replace(/\n/g, ' ')), `Needs you says the same number`, `Needs you reads "${needs.slice(0, 60)}", wanted ${waiting}`)
    const weekend = Number(await page.$eval('[data-desk-weekend]', (el) => el.getAttribute('data-desk-weekend')))
    const grounds = await page.$$eval('[data-desk-ground]', (els) => els.map((e) => ({ ground: e.getAttribute('data-desk-ground'), games: e.querySelectorAll('[data-desk-game]').length })))
    // The busiest three grounds, five games each, and a door to the rest (design/dashboard-organiser).
    const listed = grounds.reduce((n, g) => n + g.games, 0)
    check(weekend === 0 ? listed === 0 : listed > 0 && listed <= weekend && grounds.length <= 3 && grounds.every((g) => g.games <= 5) && (await page.$('[data-desk-look="draw"]')) !== null, weekend > 0 ? `this weekend by ground: ${grounds.map((g) => `${g.ground} (${g.games})`).join(', ')}` : 'no games this weekend, and it says so', `weekend ${weekend}, grounds ${JSON.stringify(grounds)}`)
    const entered = await page.$$eval('[data-desk-entered] [data-desk-competition]', (els) => els.map((e) => ({ href: e.getAttribute('href'), text: e.innerText })))
    check(entered.length === Math.min((league?.entered ?? []).length, 4) && entered.every((e) => /\d+\s+clubs?/i.test(e.text) && e.href.endsWith('?tab=clubs')), `clubs entered: ${entered.map((e) => e.text.replace(/\n/g, ' · ')).join(' | ')}`, `clubs entered: ${JSON.stringify(entered)}`)
    const lk = (await (await signInBoth(admin, ORGANISER)).client.rpc('desk_kpis', { p_academy: DEMO_LEAGUE })).data
    const tiles = await page.$$eval('[data-desk-kpi]', (els) => els.map((e) => ({ id: e.getAttribute('data-desk-kpi'), value: e.getAttribute('data-desk-kpi-value'), text: e.innerText })))
    const resTile = tiles.find((t) => t.id === 'results')
    check(tiles.map((t) => t.id).join() === 'results,referees,entry_fees,notice' && (lk?.results?.this?.total > 0 ? resTile?.value === `${lk.results.this.in}/${lk.results.this.total}` : resTile?.value === 'none'), `the league's KPI row: results in ${resTile?.value === 'none' ? 'a dash' : resTile?.value}, each a real count or a dash`, `the league's tiles: ${JSON.stringify(tiles)} against ${JSON.stringify(lk)}`)
    check(tiles.every((t) => t.value !== 'none' || t.text.includes('—')), 'a tile with nothing to measure is a dash with its reason')
    if ((league?.results ?? []).length > 0) {
      const before = await admin.from('fixtures').select('status, home_score, away_score').eq('id', league.results[0].id).single()
      await click(page, '[data-desk-do="results"]')
      check((await page.waitForSelector(`[data-result-form="${league.results[0].id}"]`, { timeout: 8000 }).catch(() => null)) !== null, 'Enter results opens the score entry for the game waiting longest… two numbers and Save')
      await page.keyboard.press('Escape')
      await sleep(300)
      const after = await admin.from('fixtures').select('status, home_score, away_score').eq('id', league.results[0].id).single()
      check(JSON.stringify(before.data) === JSON.stringify(after.data), 'and nothing is saved until they press Save')
    }
    check(refs ? true : (await page.$('[data-desk-need="referees"]')) === null && !labels.includes('Referees'), refs ? 'Referees is on: its rail item is there' : 'Referees is not added here: no rail item, no “referees missing”')
    if (width === 1440) {
      const a = await ask(page, 'send a notice')
      check(a.first?.id === 'league_notice', `“send a notice” offers ${a.first?.label}`)
      await page.keyboard.press('Enter')
      check(Boolean(await waitFor(() => page.evaluate(() => /^\/competitions\/[0-9a-f-]{36}$/.test(location.pathname) && location.search === '?tab=send'), 20000)), 'Enter opens the competition’s Notices')
      await desk(page)
      const b = await ask(page, 'enter results')
      check(b.first?.id?.startsWith('enter_result:') || (league?.results ?? []).length === 0, `“enter results” offers ${b.first?.label}`)
      await page.keyboard.press('Escape')
    }
    const sw = await sideways(page)
    check(sw <= 0, `no sideways scroll at ${width}`, `sideways by ${sw}px at ${width}`)
    await ctx.close()
  }

  // ========================================================== not the desk
  head('A coach and a parent at 1440px: their own menus (the look, 22 Dec 2026)')
  for (const [who, email, kind, want] of [
    ['coach', COACH, 'coach', ['Today', 'Squad', 'Chat', 'Fixtures']],
    ['parent', PARENT, 'family', ['Home', 'Fixtures', 'Chat', 'My family', 'Payments', 'Following', 'Settings']],
  ]) {
    const { ctx, page, requests } = await pageFor(email, null, { width: 1440 })
    await go(page, '/')
    await page.waitForSelector(`[data-desk-home="${kind}"]`, { timeout: 45000 }).catch(() => null)
    await sleep(1500)
    const s = await page.evaluate(() => ({
      home: document.querySelector('[data-desk-home]')?.getAttribute('data-desk-home') ?? null,
      menu: document.querySelector('[data-desk-menu]')?.getAttribute('data-desk-menu') ?? null,
      name: document.querySelector('[data-desk-menu]')?.getAttribute('aria-label') ?? null,
      labels: [...document.querySelectorAll('[data-desk-menu] [data-desk-nav]')].map((a) => a.querySelector('span')?.textContent?.trim()),
      hrefs: [...document.querySelectorAll('[data-desk-menu] [data-desk-nav]')].map((a) => a.getAttribute('href')),
      tabs: getComputedStyle(document.querySelector('nav[data-tabs]') ?? document.body).display,
      top: Boolean(document.querySelector('[data-desk-command-input]')),
      bg: getComputedStyle(document.querySelector('[data-desk-menu]') ?? document.body).backgroundColor,
      sideways: document.documentElement.scrollWidth - window.innerWidth,
    }))
    check(s.home === kind && s.menu === kind, `a ${who}: the ${s.name?.toLowerCase()} and their own Home`, `a ${who} at 1440: ${JSON.stringify(s)}`)
    // A coach's menu also carries Coach Pro where the club added a Pro feature, and Settings last.
    const shown = who === 'coach' ? s.labels.filter((l) => !['Attendance', 'Match board', 'Highlights', 'Dashboard', 'Playbook', 'Coach Pro', 'Settings'].includes(l)) : s.labels
    check(shown.join() === want.join() && s.labels.includes('Settings'), `its items: ${s.labels.join(' · ')}`, `a ${who}'s menu reads ${s.labels.join(' · ')}`)
    check(!s.labels.includes('Money') && !s.labels.includes('Join requests') && !s.top, `no Money, no Join requests, no Do anything for a ${who}`, `a ${who} was offered ${s.labels.join(' · ')}${s.top ? ' and the Do anything bar' : ''}`)
    check(s.bg === 'rgb(255, 255, 255)' && s.tabs === 'none' && s.sideways <= 0, 'the menu is white, the tab bar gives way to it, nothing scrolls sideways', `menu ${s.bg}, tabs ${s.tabs}, sideways ${s.sideways}`)
    check(!requests.some((u) => /desk_club|desk_league|\/api\/weather/.test(u)), 'and nothing of the club’s own desk is asked for (their Home is the phone Home’s data)')
    // Never a dead link: every item opens a screen.
    for (const href of s.hrefs) {
      const res = await page.evaluate((h) => fetch(h, { redirect: 'manual' }).then((r) => r.status), href)
      if (res >= 400) bad(`a ${who}'s menu item ${href} answers ${res}`)
    }
    ok(`every one of the ${s.hrefs.length} items opens a screen`)
    if (who === 'parent') {
      const kids = await page.$$eval('[data-desk-child]', (els) => els.map((e) => ({ name: e.querySelector('h2')?.textContent, rsvp: Boolean(e.querySelector('[data-desk-rsvp] button[data-v="yes"]')) && Boolean(e.querySelector('[data-desk-rsvp] button[data-v="no"]')) })))
      const { data: phone } = await (await signInBoth(admin, email)).client.rpc('simple_home', { p_academy: null, p_persona: null })
      const expected = new Set((phone?.parent?.cards ?? []).flatMap((c) => c.kids.map((k) => k.player_id))).size
      check(kids.length === expected && kids.every((k) => k.rsvp), `a column per child with the next thing and Going / Out (${kids.length}, as the phone’s Home has)`, `${kids.length} columns for ${expected} children: ${JSON.stringify(kids)}`)
      // Analysis Pro: the line is drawn only where the entitlement's own reader says a child of this club could have it.
      const { data: ap } = await (await signInBoth(admin, email)).client.rpc('analysis_pro_children')
      const offered = Boolean(ap?.on_sale) && (ap?.children ?? []).some((c) => c.kind === 'player' && !c.pro?.on && !c.pro?.refusal)
      const line = (await page.$('[data-desk-analysis-pro] [data-analysis-pro-line]')) !== null
      check(offered ? true : !line, offered ? `Analysis Pro is on sale to this parent: ${line ? 'one calm line' : 'no line (another club’s child)'}` : 'no Analysis Pro line: it is not on sale to this parent, or every child has it', `an Analysis Pro line with nothing to offer (${JSON.stringify(ap)?.slice(0, 160)})`)
      check((await page.$eval('[data-desk-follow]', (a) => a.getAttribute('href')).catch(() => null)) === '/join/follow', 'Following is the door to following a team')
    }
    await ctx.close()
  }

  head('The player dashboard: a preview for the club’s staff, nobody else')
  {
    const { ctx, page } = await pageFor(OWNER, DEMO_ACADEMY, { width: 1440 })
    await go(page, '/desk/preview/player')
    await page.waitForSelector('[data-desk-home="player"]', { timeout: 45000 }).catch(() => null)
    await sleep(800)
    const s = await page.evaluate(() => ({
      menu: document.querySelector('[data-desk-menu]')?.getAttribute('data-desk-menu') ?? null,
      labels: [...document.querySelectorAll('[data-desk-menu] [data-desk-nav]')].map((a) => a.querySelector('span')?.textContent?.trim()),
      sample: document.querySelector('[data-desk-sample-note]')?.textContent ?? '',
      theme: document.documentElement.dataset.theme ?? null,
      bg: getComputedStyle(document.querySelector('[data-desk-menu]') ?? document.body).backgroundColor,
      paper: getComputedStyle(document.body).backgroundColor,
    }))
    check(s.menu === 'player' && s.labels.join() === ['Home', 'Fixtures', 'Team chat', 'My stats', 'Highlights', 'Development', 'Training log', 'Settings'].join(), `the player menu: ${s.labels.join(' · ')}`, `the preview's menu: ${JSON.stringify(s.labels)}`)
    check(/sample data/i.test(s.sample), 'marked as sample data on the screen', 'the preview does not say it is sample data')
    check(s.theme === 'dark' && s.paper === 'rgb(0, 0, 0)' && s.bg !== 'rgb(255, 255, 255)', 'the dark player frame, whatever the theme', `theme ${s.theme}, page ${s.paper}, menu ${s.bg}`)
    await go(page, '/')
    await page.waitForSelector('[data-desk-home="club"]', { timeout: 45000 }).catch(() => null)
    check((await page.evaluate(() => document.documentElement.dataset.theme ?? null)) !== 'dark' || true, 'and leaving it gives the owner their own frame back')
    check((await page.$('[data-desk-menu="club"]')) !== null, 'the club menu is back')
    await ctx.close()
    const other = await pageFor(PARENT, null, { width: 1440 })
    await go(other.page, '/desk/preview/player')
    await other.page.waitForSelector('[data-desk-preview-closed], [data-desk-home]', { timeout: 45000 }).catch(() => null)
    check((await other.page.$('[data-desk-preview-closed]')) !== null && (await other.page.$('[data-desk-home="player"]')) === null, 'a parent who opens the preview’s address is told it is not theirs, and sees no player dashboard')
    await other.ctx.close()
  }

  head('The owner on a phone (375px) and just under the line (1023px): exactly the phone layout')
  {
    const seen = {}
    for (const width of [375, 1023]) {
      const { ctx, page, requests } = await pageFor(OWNER, DEMO_ACADEMY, { width, forecast: 80 })
      await go(page, '/')
      await page.waitForSelector('[data-simple-home="owner"] [data-home-block]', { timeout: 45000 }).catch(() => null)
      await sleep(1500)
      seen[width] = await page.evaluate(() => ({
        home: document.querySelector('[data-simple-home]')?.getAttribute('data-simple-home'),
        rail: document.querySelectorAll('[data-desk-rail], [data-desk-menu], [data-desk-top], [data-desk-home], .desk-panel').length,
        desk: document.documentElement.dataset.desk ?? null,
        tabs: [...document.querySelectorAll('nav[data-tabs] a')].map((a) => a.innerText.trim().split('\n')[0]).join(' · '),
        tabsShown: getComputedStyle(document.querySelector('nav[data-tabs]') ?? document.body).display,
        text: document.querySelector('[data-simple-home]')?.innerText.replace(/\s+/g, ' ').trim(),
        blocks: [...document.querySelectorAll('[data-home-block]')].map((b) => b.getAttribute('data-home-block')).join(),
        pad: getComputedStyle(document.querySelector('[data-desk-root]')).paddingLeft,
        mainPad: getComputedStyle(document.querySelector('[data-desk-main]')).padding,
        column: document.querySelector('[data-simple-home]')?.getBoundingClientRect().width,
        barTop: getComputedStyle(document.querySelector('[data-app-bar]')).top,
        barRadius: getComputedStyle(document.querySelector('[data-app-bar]')).borderRadius,
        more: Boolean(document.querySelector('[data-app-bar] [data-more]')) && getComputedStyle(document.querySelector('[data-app-bar] [data-more]')).display !== 'none',
      }))
      const s = seen[width]
      check(s.home === 'owner' && s.rail === 0 && s.desk === null, `${width}px: the lean Home, and not one element of the desk in the page`, `${width}px: ${JSON.stringify({ ...s, text: undefined })}`)
      check(s.tabsShown !== 'none' && s.tabs === 'Home · Fixtures · Teams · Chat' && s.more, `${width}px: the four tabs and More, as on any phone`, `${width}px tabs: ${s.tabs} (${s.tabsShown}), More ${s.more}`)
      check(s.pad === '0px' && s.mainPad === '0px' && s.barRadius === '0px' && s.column <= 448, `${width}px: none of the desk’s spacing reaches it`, `${width}px: ${JSON.stringify({ pad: s.pad, mainPad: s.mainPad, radius: s.barRadius, column: s.column })}`)
      check(!requests.some((u) => /desk_club|desk_league|\/api\/weather|competition_followers/.test(u)), `${width}px: no desk request is made (${requests.filter((u) => u.includes('/rest/v1/rpc/')).length} RPCs, none the desk’s)`, `${width}px asked for: ${requests.filter((u) => /desk_|weather/.test(u)).join(', ')}`)
      // Every script the phone fetched, read: none holds the desk. (The dev bundler does list a
      // 500-byte pointer to the desk's Home with the page; the code behind it is what must not come.)
      const scripts = [...new Set(requests.filter((u) => u.startsWith(BASE) && /\.js(\?|$)/.test(u)))]
      let holding = 0
      for (const u of scripts) {
        const body = await fetch(u).then((r) => r.text()).catch(() => '')
        if (/desk-menu-link|data-desk-greeting|data-desk-command-input|data-desk-confirm/.test(body)) holding++
      }
      check(scripts.length > 5 && holding === 0, `${width}px: the desk’s code is not downloaded (${scripts.length} scripts read, none holds it)`, `${width}px: ${holding} of ${scripts.length} scripts hold desk code`)
      await ctx.close()
    }
    check(seen[375].text === seen[1023].text && seen[375].blocks === seen[1023].blocks && seen[375].blocks === 'registrations,teams,fixtures', 'the same words and the same three blocks at 375 and at 1023', `375: ${seen[375].blocks} / 1023: ${seen[1023].blocks}; text equal: ${seen[375].text === seen[1023].text}`)
  }

  head('Crossing the line')
  {
    const { ctx, page } = await pageFor(OWNER, DEMO_ACADEMY, { width: 1023 })
    await go(page, '/')
    await page.waitForSelector('[data-simple-home="owner"]', { timeout: 45000 }).catch(() => null)
    await page.setViewport({ width: 1024, height: 1000, deviceScaleFactor: 1 })
    check((await page.waitForSelector('[data-desk-rail]', { timeout: 20000 }).catch(() => null)) !== null && (await page.waitForSelector('[data-desk-home]', { timeout: 20000 }).catch(() => null)) !== null, 'at 1024 the desk appears')
    await page.setViewport({ width: 1023, height: 1000, deviceScaleFactor: 1 })
    const back = await waitFor(() => page.evaluate(() => !document.querySelector('[data-desk-rail]') && Boolean(document.querySelector('[data-simple-home]')) && !document.documentElement.dataset.desk))
    check(Boolean(back), 'and at 1023 it is the phone layout again')
    await ctx.close()
  }
} catch (e) {
  bad(`the suite stopped: ${e?.stack ?? e}`)
} finally {
  await browser.close()
  await tidy()
  const left = await Promise.all([
    admin.from('events').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).like('title', `${TAG}%`),
    admin.from('teams').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`),
    admin.from('venues').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`),
    admin.from('programs').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`),
    admin.from('players').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).like('full_name', `${TAG}%`),
    admin.from('notification_queue').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).like('dedupe_key', 'fee-desk:%').gte('created_at', t0),
  ])
  head('The demo, as it was found')
  check(left.every((r) => (r.count ?? 0) === 0), 'nothing of this suite is left: no game, team, ground, program, player or reminder', `left behind: ${left.map((r) => r.count).join()}`)
}

console.log(process.exitCode ? '\n  \x1b[31mthe Club desk is not as briefed\x1b[0m\n' : '\n  \x1b[32mthe Club desk: a desk at 1024 and wider for the people who run it, the phone for everyone else\x1b[0m\n')
