// Run: node --env-file=.env.local scripts/test-hiro-01-competition-links.mjs
//   (needs the app running — npm run dev)
//
// hiro item 1 (Joey, 20 Dec 2026; docs/HIRO_BUILD.md): "Club ↔ competitions:
// a club's Teams and Fixtures show every league and tournament its teams play
// in, with one tap to the table. An organiser sees every club entered and can
// message their heads."  Switch: `competition_links`, off by default.
//
//   1. switch off — nothing drawn on Teams, Fixtures, a squad's page or the
//      organiser's Teams; neither function is asked; both answer with nothing;
//   2. the switch is offered in More → Add features, to a club and to a league;
//   3. switch on, the club — Teams (owner), the squad page (a coach's "My
//      team"), Fixtures (owner, coach, parent) show each team's leagues and
//      tournaments; ONE tap from a row lands on that division's table; one
//      request a screen; a league run elsewhere lands on the imported table;
//   4. a parent gets their child's team and nobody else's; another club and a
//      stranger get nothing of this club;
//   5. switch on, the league — every club entered is listed on the Teams tab,
//      "Message" opens the chat with that club's head in one tap, and the
//      database never lets it reach a coach or a family.
//
// Demo organisations only. What it touches is put back: the feature lists as
// found, U12's league name as found, its own imported games and the direct
// chat it opened (if there was none) removed. Screenshots at 375px, light and
// dark, in .shots/hiro/01-*.png.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
import { signInBoth } from './_auth.mjs'
import { resolveBaseUrl } from './_base-url.mjs'
import { bare } from './_extras.mjs'
import { DEMO_ACADEMY, DEMO_LEAGUE, RAVENS } from './_orgs.mjs'

const BASE = await resolveBaseUrl()
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const ref = new URL(URL_).hostname.split('.')[0]
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const anon = createClient(URL_, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } })
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const SHOTS = '.shots/hiro'
mkdirSync(SHOTS, { recursive: true })

let passed = 0
const ok = (m) => { passed++; console.log(`  \x1b[32m✓\x1b[0m ${m}`) }
const bad = (m) => { console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }
const check = (pass, yes, no) => (pass ? ok(yes) : bad(no ?? yes))
const head = (m) => console.log(`\n${m}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const KEY = 'competition_links'
const TAG = 'ZZ-hiro01'
const U8 = '00000000-0000-0000-0000-0000000d0008'
const U10 = '00000000-0000-0000-0000-0000000d0010'
const U12 = '00000000-0000-0000-0000-0000000d0012'
const MARCUS = '00000000-0000-0000-0000-0000000000a2' // coaches the U8s
const SAM = '00000000-0000-0000-0000-0000000000b1' // a U8 parent

const owner = await signInBoth(admin, 'head@squadroom-demo.test')
const organiser = await signInBoth(admin, 'organiser@squadroom-demo.test')
const coach = await signInBoth(admin, 'p61400000002@squadroom.invalid')
const parent = await signInBoth(admin, 'p61400000011@squadroom.invalid')
const ravens = await signInBoth(admin, 'p61400000091@squadroom.invalid') // Ravens FC's owner: another club, entered in the same league
if (!owner || !organiser || !coach || !parent || !ravens) {
  console.log("  could not sign in — the project's auth rate limit, not a failure")
  process.exit(2)
}

// ------------------------------------------------------------------ the demo
const { data: spl } = await admin.from('competitions').select('id, name, status').eq('organiser_id', DEMO_LEAGUE).eq('name', 'SPL Season 4').single()
const { data: ended } = await admin.from('competitions').select('id, name').eq('organiser_id', DEMO_LEAGUE).eq('status', 'ended')
const { data: u12Before } = await admin.from('teams').select('id, name, season, external_ref').eq('id', U12).single()
const { data: activeTeams } = await admin.from('teams').select('id, name').eq('academy_id', DEMO_ACADEMY).eq('status', 'active')
const { data: liveEntries } = await admin.from('competition_entries').select('team_id, division, competition_id, competitions!inner(status, name)')
  .in('team_id', activeTeams.map((t) => t.id)).is('withdrawn_at', null).eq('competitions.status', 'active')
const startedAt = new Date().toISOString()
let dmMade = null

// The bare clubs first: nothing added, the way a new club looks.
const putBack = await bare(admin, [DEMO_ACADEMY, DEMO_LEAGUE, RAVENS])

async function tidy() {
  await admin.from('imported_games').delete().eq('academy_id', DEMO_ACADEMY).eq('division', `${TAG} Division 2`)
  await admin.from('teams').update({ external_ref: u12Before.external_ref }).eq('id', U12)
  await admin.from('activity_log').delete().eq('academy_id', DEMO_ACADEMY).eq('subject_id', U12).gte('at', startedAt)
  if (dmMade) await admin.from('channels').delete().eq('id', dmMade)
  await putBack()
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
/** A phone for one person, with every database function it asks for written down. */
async function phone(who, org) {
  const context = await browser.createBrowserContext()
  const page = await context.newPage()
  await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 })
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
  await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(who.session)).toString('base64'), domain: new URL(BASE).hostname, path: '/' })
  await page.evaluateOnNewDocument((o) => { try { localStorage.setItem('squadroom.org', o) } catch {} }, org)
  const asked = []
  page.on('request', (r) => {
    const m = r.url().match(/\/rest\/v1\/rpc\/([a-z_]+)/)
    if (m && r.method() !== 'OPTIONS') asked.push(m[1]) // not the browser's preflight
  })
  const go = async (path, wait) => {
    asked.length = 0
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 90000 }).catch(() => null)
    if (wait) await page.waitForSelector(wait, { timeout: 30000 }).catch(() => null)
    await sleep(900)
  }
  const times = (fn) => asked.filter((a) => a === fn).length
  return { context, page, go, times, asked }
}
const has = (page, sel) => page.$(sel).then(Boolean)
const count = (page, sel) => page.$$eval(sel, (els) => els.length)
const words = (page, sel = 'body') => page.$eval(sel, (el) => el.innerText).catch(() => '')
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= window.innerWidth + 1)
/** One tap, in the middle of the screen (a click at the bottom edge lands on the tab bar). */
const tap = async (page, sel) => {
  const found = await page.$eval(sel, (el) => { el.scrollIntoView({ block: 'center' }); return true }).catch(() => false)
  if (!found) return false
  await sleep(150)
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 60000 }).catch(() => null),
    page.$eval(sel, (el) => el.click()),
  ])
  await sleep(900)
  return true
}
async function shots(page, name) {
  for (const scheme of ['light', 'dark']) {
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }])
    await sleep(250)
    await page.screenshot({ path: `${SHOTS}/01-${name}-${scheme}.png`, fullPage: true })
  }
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
}

try {
  // ============================================================ 1. switch off
  head('1. Switch off (the bare club and the bare league): nothing drawn, nothing asked, nothing answered')
  {
    const { data: rows, error } = await owner.client.rpc('team_competitions', { p_academy: DEMO_ACADEMY })
    check(!error && Array.isArray(rows) && rows.length === 0, 'team_competitions answers the owner with nothing while the club has not added it', `team_competitions with the switch off: ${error?.message ?? JSON.stringify(rows)?.slice(0, 120)}`)
    const { data: clubs, error: e2 } = await organiser.client.rpc('competition_clubs_entered', { p_competition: spl.id })
    check(!e2 && clubs?.clubs?.length === 0 && clubs.clubs_channel_id === null, 'competition_clubs_entered answers the organiser with no clubs while the league has not added it', `competition_clubs_entered with the switch off: ${e2?.message ?? JSON.stringify(clubs)?.slice(0, 120)}`)
    const { data: lg } = await organiser.client.rpc('league_games', { p_academy: DEMO_LEAGUE, p_days: 60 })
    check(lg && lg.links === false, "the league's games say the clubs list is off", `league_games.links is ${lg?.links}`)

    const o = await phone(owner, DEMO_ACADEMY)
    await o.go('/teams', '[data-team-row], a.row')
    check(!(await has(o.page, '[data-plays-in]')) && !(await has(o.page, '[data-table-link]')) && !(await has(o.page, '[data-team-row]')),
      "the owner's Teams: no competition under any team, the list's markup as it was", "the owner's Teams drew a competition row with the switch off")
    check(o.times('team_competitions') === 0, "the owner's Teams asked nothing new", `the owner's Teams asked team_competitions ${o.times('team_competitions')} times with the switch off`)
    await o.go('/calendar', '[data-fixtures-scope], summary')
    check(!(await has(o.page, '[data-plays-in-strip]')) && o.times('team_competitions') === 0, "the owner's Fixtures: no \"Plays in\" strip and no request for one", `Fixtures with the switch off: strip ${await has(o.page, '[data-plays-in-strip]')}, asked ${o.times('team_competitions')}`)
    await o.go(`/admin/teams/${U10}`, 'h1, [data-skeleton]')
    check(!(await has(o.page, '[data-squad-plays-in]')) && o.times('team_competitions') === 0, "a squad's page: no \"Plays in\" and no request for one")
    await o.context.close()

    const p = await phone(parent, DEMO_ACADEMY)
    await p.go('/calendar', 'summary, [data-show-more], a')
    check(!(await has(p.page, '[data-plays-in-strip]')) && p.times('team_competitions') === 0, "a parent's Fixtures: no strip and no request for one")
    await p.context.close()

    const g = await phone(organiser, DEMO_LEAGUE)
    await g.go('/teams', '[data-entered-teams] [data-division]')
    const offAsked = [...g.asked]
    check(await has(g.page, '[data-entered-teams] [data-division]'), "the organiser's Teams still lists the teams entered, by division")
    check(!(await has(g.page, '[data-clubs-entered]')) && g.times('competition_clubs_entered') === 0 && g.times('extras_on') === 0,
      "the organiser's Teams: no clubs list, and neither it nor the feature list is asked for", `the organiser's bare Teams asked: ${offAsked.join(', ')}`)
    await g.context.close()
  }

  // ====================================================== 2. offered in More
  head('2. More → Add features offers it, in each side\'s own words')
  {
    const o = await phone(owner, DEMO_ACADEMY)
    await o.go('/more/features', `[data-extra="${KEY}"]`)
    const row = await words(o.page, `[data-extra="${KEY}"]`)
    check(/Leagues on your teams/.test(row) && /league and its table, one tap/i.test(row), 'a club is offered "Leagues on your teams — Each team\'s league and its table, one tap."', `the club's row reads: ${row.replace(/\n/g, ' | ')}`)
    check((await o.page.$eval(`[data-extra="${KEY}"]`, (el) => el.dataset.on)) === '0', 'and it is off until the club adds it')
    // Added the way a person adds it: one tap on Add (More, Add features, Add = 3 taps from any tab).
    await o.page.$eval(`[data-extra="${KEY}"] button`, (el) => { el.scrollIntoView({ block: 'center' }); el.click() })
    await sleep(1500)
    const { data: have } = await admin.from('academy_extras').select('feature').eq('academy_id', DEMO_ACADEMY)
    check((have ?? []).length === 1 && have[0].feature === KEY, 'tapping Add turns it on for the club, and nothing else', `the club now has: ${(have ?? []).map((h) => h.feature).join(', ') || 'nothing'}`)
    await shots(o.page, 'add-features')
    await o.context.close()

    const g = await phone(organiser, DEMO_LEAGUE)
    await g.go('/more/features', `[data-extra="${KEY}"]`)
    const lrow = await words(g.page, `[data-extra="${KEY}"]`)
    check(/Clubs and their heads/.test(lrow) && /every club entered, one tap to message/i.test(lrow), 'a league is offered "Clubs and their heads — Every club entered, one tap to message."', `the league's row reads: ${lrow.replace(/\n/g, ' | ')}`)
    check((await count(g.page, `[data-extra="${KEY}"]`)) === 1, 'one row each, never both')
    await g.context.close()
  }

  // ====================================================== 3. on, for the club
  head('3. Switch on, the club: every league and tournament each team plays in')
  // A league run elsewhere: the U12s get a league name and two games of their
  // division from "the league's file" (0228), tagged, removed at the end.
  await admin.from('teams').update({ external_ref: `${TAG} Demo U12` }).eq('id', U12)
  for (const g of [
    { home: `${TAG} Demo U12`, away: `${TAG} Rovers`, home_score: 3, away_score: 1, local_date: '2026-11-07' },
    { home: `${TAG} Harbour`, away: `${TAG} Rovers`, home_score: 0, away_score: 0, local_date: '2026-11-14' },
  ]) {
    const { error } = await admin.from('imported_games').insert({ academy_id: DEMO_ACADEMY, season: u12Before.season, division: `${TAG} Division 2`, round: 'Round 1', external_ref: null, ...g })
    if (error) bad(`could not seed an imported game: ${error.message}`)
  }
  let rows
  {
    const { data, error } = await owner.client.rpc('team_competitions', { p_academy: DEMO_ACADEMY })
    rows = data ?? []
    if (error) bad(`team_competitions: ${error.message}`)
    const comps = rows.filter((r) => r.kind !== 'imported')
    const want = new Set(liveEntries.map((e) => `${e.team_id}:${e.competition_id}:${e.division}`))
    const got = new Set(comps.map((r) => `${r.team_id}:${r.competition_id}:${r.division}`))
    check(want.size > 0 && want.size === got.size && [...want].every((k) => got.has(k)),
      `the owner gets every entry of every active team in a running competition (${got.size}: ${[...new Set(comps.map((r) => r.competition))].join(', ')})`,
      `entries wanted ${want.size}, got ${got.size}`)
    const kinds = new Set(comps.map((r) => r.kind))
    check(comps.some((r) => r.competition === 'SPL Season 4' && r.kind === 'league' && r.team_id === U10 && r.division === 'U10s Championship' && r.organiser === 'Demo Premier League'),
      'the U10s are in SPL Season 4, a league, U10s Championship, run by Demo Premier League', `the U10s' league row is missing: ${JSON.stringify(comps.filter((r) => r.team_id === U10))}`)
    check(kinds.has('league') && [...kinds].every((k) => k === 'league' || k === 'tournament'), `leagues and tournaments both, told apart (${[...kinds].join(', ')})`)
    check(!comps.some((r) => (ended ?? []).some((c) => c.id === r.competition_id)), 'a season that has ended is not listed (SPL Season 3)')
    const imported = rows.filter((r) => r.kind === 'imported')
    check(imported.length === 1 && imported[0].team_id === U12 && imported[0].division === `${TAG} Division 2` && imported[0].table === true,
      "a league run elsewhere: the U12s' imported division is listed, with a table", `imported rows: ${JSON.stringify(imported)}`)
    const keys = new Set(rows.flatMap((r) => Object.keys(r)))
    const allowed = ['team_id', 'team', 'mine', 'kind', 'competition_id', 'competition', 'season', 'organiser', 'division', 'table']
    check([...keys].every((k) => allowed.includes(k)), 'team, competition and division names only: no person in the answer', `unexpected keys: ${[...keys].filter((k) => !allowed.includes(k)).join(', ')}`)
  }

  {
    const o = await phone(owner, DEMO_ACADEMY)
    await o.go('/teams', '[data-plays-in]')
    const teamsWith = new Set(rows.map((r) => r.team_id))
    const drawn = await o.page.$$eval('[data-team-row]', (els) => els.filter((e) => e.querySelector('[data-plays-in]')).map((e) => e.dataset.teamRow))
    check(drawn.length === teamsWith.size && drawn.every((id) => teamsWith.has(id)), `the owner's Teams: ${drawn.length} teams each show what they play in`, `teams with rows on screen ${drawn.length}, in the answer ${teamsWith.size}`)
    check((await count(o.page, '[data-table-link]')) === rows.length, `a row per competition (${rows.length}), each a link`, `links on screen ${await count(o.page, '[data-table-link]')}, rows ${rows.length}`)
    const u10 = await words(o.page, `[data-team-row="${U10}"]`)
    check(/SPL Season 4/.test(u10) && /U10s Championship/.test(u10) && /Table ›/.test(u10), 'the U10s\' row reads "SPL Season 4 · U10s Championship · Table ›"', `the U10s' row reads: ${u10.replace(/\n/g, ' | ')}`)
    check(o.times('team_competitions') === 1, 'one request for the whole screen', `team_competitions was asked ${o.times('team_competitions')} times`)
    check(await fits(o.page), 'fits 375px')
    const thumb = await o.page.$$eval('[data-table-link]', (els) => Math.min(...els.map((e) => e.getBoundingClientRect().height)))
    check(thumb >= 44, `every row is a thumb high (${Math.round(thumb)}px)`, `a row is only ${Math.round(thumb)}px high`)
    await shots(o.page, 'teams-owner')

    // ONE tap from the row to the table.
    const sel = `[data-team-row="${U10}"] a[href*="${spl.id}"]`
    await tap(o.page, sel)
    const at = new URL(o.page.url())
    check(at.pathname === `/competitions/${spl.id}` && at.searchParams.get('tab') === 'ladder' && at.searchParams.get('division') === 'U10s Championship',
      'one tap from the row lands on the competition\'s Ladder, on that division', `one tap landed on ${at.pathname}${at.search}`)
    await o.page.waitForSelector('[data-ladder-row]', { timeout: 30000 }).catch(() => null)
    const ladder = await o.page.$$eval('[data-ladder-row]', (els) => els.map((e) => e.innerText))
    const chosen = await o.page.$$eval('button', (els) => els.filter((b) => b.style.background === 'var(--brand)' && /championship/i.test(b.innerText)).map((b) => b.innerText))
    check(ladder.length > 1 && ladder.some((l) => /Demo U10/.test(l)) && !ladder.some((l) => /Demo U8|Demo U12/.test(l)),
      `the table on screen is the U10s' division (${ladder.length} teams, Demo U10 among them, no U8s or U12s)`, `the ladder shows: ${ladder.map((l) => l.split('\n')[0]).join(', ') || 'nothing'}`)
    check(chosen.length === 1 && chosen[0] === 'U10s Championship', 'and the division chip chosen is U10s Championship, not the first one', `chips chosen: ${chosen.join(', ') || 'none'}`)
    await shots(o.page, 'table')

    // Fixtures: the strip.
    await o.go('/calendar', '[data-plays-in-strip]')
    const strip = await words(o.page, '[data-plays-in-strip]')
    check(/plays in/i.test(strip) && /SPL Season 4/.test(strip), "the owner's Fixtures has a \"Plays in\" strip with the league in it", `the strip reads: ${strip.replace(/\n/g, ' | ').slice(0, 160)}`)
    const chips = await count(o.page, '[data-plays-in-strip] [data-table-link]')
    const distinct = new Set(rows.map((r) => (r.kind === 'imported' ? `i:${r.team_id}` : `${r.competition_id}:${r.division}`))).size
    check(chips === distinct, `a chip per competition and division (${chips})`, `chips ${chips}, competitions and divisions ${distinct}`)
    check(o.times('team_competitions') <= 1, 'one request at most for the screen (none when Teams already asked)', `Fixtures asked team_competitions ${o.times('team_competitions')} times`)
    const stripBox = await o.page.$eval('[data-plays-in-strip]', (el) => el.getBoundingClientRect().height)
    check(stripBox <= 110 && (await fits(o.page)), `the strip is compact (${Math.round(stripBox)}px) and the page does not scroll sideways`, `the strip is ${Math.round(stripBox)}px high`)
    await shots(o.page, 'fixtures-owner')
    await tap(o.page, `[data-plays-in-strip] a[href*="${spl.id}"][href*="U10s"]`)
    const at2 = new URL(o.page.url())
    check(at2.pathname === `/competitions/${spl.id}` && at2.searchParams.get('tab') === 'ladder' && at2.searchParams.get('division') === 'U10s Championship', 'one tap on a chip lands on that division\'s table', `the chip landed on ${at2.pathname}${at2.search}`)

    // The imported table: one tap.
    await o.go('/teams', '[data-plays-in]')
    await tap(o.page, `[data-team-row="${U12}"] [data-table-link="imported"]`)
    await o.page.waitForSelector('[data-table-row]', { timeout: 30000 }).catch(() => null)
    const table = await words(o.page, '[data-team-table]')
    check(new URL(o.page.url()).pathname === `/teams/table/${U12}` && /Demo U12/.test(table) && /Rovers/.test(table) && /Harbour/.test(table),
      "one tap on the U12s' \"League table\" row opens the table from the league's file (three teams)", `the imported table reads: ${table.replace(/\n/g, ' | ').slice(0, 200)}`)
    check((await count(o.page, '[data-table-row="ours"]')) === 1, 'with our own team marked')
    await shots(o.page, 'table-imported')
    await o.context.close()
  }

  head('   a coach: "My team" and Fixtures')
  {
    const c = await phone(coach, DEMO_ACADEMY)
    await c.go('/teams', '[data-squad-plays-in], [data-my-teams]')
    await c.page.waitForSelector('[data-squad-plays-in]', { timeout: 30000 }).catch(() => null)
    const onSquad = new URL(c.page.url()).pathname === `/admin/teams/${U8}`
    const u8Rows = rows.filter((r) => r.team_id === U8 && r.kind !== 'imported')
    const links = await count(c.page, '[data-squad-plays-in] [data-table-link]')
    check(onSquad && links === u8Rows.length && links > 0, `the coach's My team (the U8s' page) shows "Plays in" with ${links} competitions`, `on the squad page: ${onSquad}; links ${links}, wanted ${u8Rows.length}`)
    check(c.times('team_competitions') === 1, 'one request', `asked ${c.times('team_competitions')} times`)
    await shots(c.page, 'my-team-coach')
    const first = u8Rows[0]
    await tap(c.page, `[data-squad-plays-in] a[href*="${first.competition_id}"]`)
    const at = new URL(c.page.url())
    check(at.pathname === `/competitions/${first.competition_id}` && at.searchParams.get('division') === first.division, `one tap from it lands on ${first.competition}, ${first.division}`, `landed on ${at.pathname}${at.search}`)
    await c.go('/calendar', '[data-plays-in-strip]')
    const strip = await words(c.page, '[data-plays-in-strip]')
    check(/U8/.test(strip) && !/U10|U12/.test(strip), "the coach's Fixtures strip is their own squad's (the U8s' divisions only)", `the coach's strip reads: ${strip.replace(/\n/g, ' | ').slice(0, 200)}`)
    await c.context.close()
  }

  // ========================================= 4. a parent, another club, nobody
  head('4. A parent sees their child\'s team; another club and a stranger see nothing of this club')
  {
    const { data: mine } = await parent.client.rpc('team_competitions', { p_academy: DEMO_ACADEMY })
    const teams = new Set((mine ?? []).map((r) => r.team_id))
    check((mine ?? []).length > 0 && teams.size === 1 && teams.has(U8), `Sam, a U8 parent, gets the U8s' competitions (${(mine ?? []).length}) and no other team's`, `Sam got teams: ${[...teams].join(', ') || 'none'}`)
    check(!(mine ?? []).some((r) => r.kind === 'imported'), "and not the U12s' imported table, which is that squad's own")

    const p = await phone(parent, DEMO_ACADEMY)
    await p.go('/calendar', '[data-plays-in-strip]')
    const chips = await count(p.page, '[data-plays-in-strip] [data-table-link]')
    check(chips === (mine ?? []).length && chips > 0, `Sam's Fixtures shows a "Plays in" strip with ${chips} chips`, `chips ${chips}, wanted ${(mine ?? []).length}`)
    check(p.times('team_competitions') === 1, 'one request')
    await shots(p.page, 'fixtures-parent')
    const league = (mine ?? []).find((r) => r.competition_id === spl.id) ?? mine[0]
    await tap(p.page, `[data-plays-in-strip] a[href*="${league.competition_id}"]`)
    await p.page.waitForSelector('[data-ladder-row], table', { timeout: 30000 }).catch(() => null)
    const at = new URL(p.page.url())
    const body = await words(p.page)
    check(at.pathname === `/competitions/${league.competition_id}` && at.searchParams.get('division') === league.division && !/not found|404/i.test(body.slice(0, 300)),
      `one tap takes Sam to ${league.competition}, ${league.division}`, `Sam landed on ${at.pathname}${at.search}`)
    // The table a parent lands on names teams, never people.
    const { data: theirPeople } = await admin.from('academy_members').select('profile_id').eq('academy_id', RAVENS).limit(200)
    const { data: ourPeople } = await admin.from('academy_members').select('profile_id').eq('academy_id', DEMO_ACADEMY).limit(1000)
    const ours = new Set((ourPeople ?? []).map((m) => m.profile_id))
    const { data: people } = await admin.from('profiles').select('full_name').in('id', (theirPeople ?? []).map((m) => m.profile_id).filter((id) => !ours.has(id)))
    const names = (people ?? []).map((m) => m.full_name).filter((n) => n && n.length > 5)
    check(names.length > 0 && !names.some((n) => body.includes(n)), `and nobody from the other club is named on it (${names.length} Ravens people checked)`, `a Ravens person is named on the page Sam landed on: ${names.filter((n) => body.includes(n)).join(', ')}`)
    await p.context.close()

    // Another club: Ravens' owner asks for the Demo Academy's.
    const { data: theirs, error: e1 } = await ravens.client.rpc('team_competitions', { p_academy: DEMO_ACADEMY })
    const demoTeams = new Set(activeTeams.map((t) => t.id))
    check(!e1 && !(theirs ?? []).some((r) => demoTeams.has(r.team_id)), "Ravens' owner, asking for the Demo Academy's, gets none of its teams (Ravens has not added it: nothing at all)", `Ravens' owner got: ${JSON.stringify(theirs)?.slice(0, 160)}`)
    await admin.from('academy_extras').insert({ academy_id: RAVENS, feature: KEY })
    const { data: own } = await ravens.client.rpc('team_competitions', { p_academy: DEMO_ACADEMY })
    check(!(own ?? []).some((r) => demoTeams.has(r.team_id)), 'and with Ravens\' own switch on, still only Ravens\' teams', `Ravens' owner got a Demo team: ${JSON.stringify((own ?? []).filter((r) => demoTeams.has(r.team_id)))}`)
    await admin.from('academy_extras').delete().eq('academy_id', RAVENS).eq('feature', KEY)
    const { data: t1, error: s1 } = await anon.rpc('team_competitions', { p_academy: DEMO_ACADEMY })
    const { data: t2, error: s2 } = await anon.rpc('competition_clubs_entered', { p_competition: spl.id })
    check(Boolean(s1) && Boolean(s2) && !t1 && !t2, 'a stranger with no account is refused both functions', `a stranger got: ${JSON.stringify(t1)} / ${JSON.stringify(t2)}`)
  }

  // ==================================================== 5. on, for the league
  head('5. The organiser: every club entered, and a message to its head')
  {
    // The club's switch is not the league's: still nothing for the organiser.
    const { data: notYet } = await organiser.client.rpc('competition_clubs_entered', { p_competition: spl.id })
    check(notYet?.clubs?.length === 0, "a club's switch is not the league's: the organiser still gets no list")
    const { error: addErr } = await organiser.client.rpc('set_extra', { p_academy: DEMO_LEAGUE, p_feature: KEY, p_on: true })
    if (addErr) bad(`the organiser could not add the feature: ${addErr.message}`)

    const { data: entered } = await admin.from('competition_clubs').select('academy_id, academies(name)').eq('competition_id', spl.id).eq('status', 'active').neq('academy_id', DEMO_LEAGUE)
    const { data: list, error } = await organiser.client.rpc('competition_clubs_entered', { p_competition: spl.id })
    if (error) bad(`competition_clubs_entered: ${error.message}`)
    const clubs = list?.clubs ?? []
    check(entered.length > 1 && clubs.length === entered.length && entered.every((e) => clubs.some((c) => c.academy_id === e.academy_id)),
      `the organiser gets every club entered (${clubs.map((c) => `${c.club}, ${c.teams} teams`).join('; ')})`, `clubs entered ${entered.length}, listed ${clubs.length}`)
    const heads = clubs.flatMap((c) => c.heads.map((h) => ({ ...h, academy_id: c.academy_id })))
    const { data: roles } = await admin.from('academy_members').select('academy_id, profile_id, role, status').in('profile_id', heads.map((h) => h.profile_id))
    const isHead = (h) => (roles ?? []).some((r) => r.academy_id === h.academy_id && r.profile_id === h.profile_id && r.status === 'active' && ['owner', 'admin'].includes(r.role))
    check(heads.length >= clubs.length && heads.every(isHead), `every person named is an owner or admin of their club (${heads.length} heads)`, `not a head: ${heads.filter((h) => !isHead(h)).map((h) => h.name).join(', ')}`)
    check(!heads.some((h) => h.profile_id === MARCUS || h.profile_id === SAM), 'no coach and no parent among them (Marcus and Sam are not)')
    const keys = new Set(heads.flatMap((h) => Object.keys(h)))
    check(!['phone', 'email'].some((k) => keys.has(k)), 'names and roles only: no phone number, no email')

    // Who else may ask.
    const { data: asHead } = await ravens.client.rpc('competition_clubs_entered', { p_competition: spl.id })
    const { data: asOwner } = await owner.client.rpc('competition_clubs_entered', { p_competition: spl.id })
    const { data: asParent } = await parent.client.rpc('competition_clubs_entered', { p_competition: spl.id })
    const { data: asCoach } = await coach.client.rpc('competition_clubs_entered', { p_competition: spl.id })
    check([asHead, asOwner, asParent, asCoach].every((a) => a && a.clubs.length === 0 && a.clubs_channel_id === null),
      "another club's head, this club's owner, a coach and a parent all get no clubs and no heads: one club never sees another's people")

    const g = await phone(organiser, DEMO_LEAGUE)
    await g.go('/teams', '[data-clubs-entered]')
    // The current competition on the tab may not be SPL Season 4: choose it if there are several (not counted against the job when it is the default).
    const onScreen = await g.page.$$eval('[data-clubs-entered] [data-club]', (els) => els.map((e) => e.innerText.split('\n')[0]))
    check(onScreen.length === clubs.length && clubs.every((c) => onScreen.includes(c.club)), `the Teams tab lists every club entered: ${onScreen.join(', ')} (0 taps from the tab)`, `on screen: ${onScreen.join(', ') || 'none'}; wanted ${clubs.map((c) => c.club).join(', ')}`)
    check(g.times('competition_clubs_entered') === 1 && g.times('extras_on') === 0, 'one request for it')
    check(await has(g.page, '[data-entered-teams] [data-division]'), 'the teams by division are still under it')
    const messageAll = await g.page.$eval('[data-message-all]', (a) => a.getAttribute('href')).catch(() => null)
    check(messageAll === `/chat/${list.clubs_channel_id}` && Boolean(list.clubs_channel_id), '"Message all" is one tap to the competition\'s Clubs room')
    check(await fits(g.page), 'fits 375px')
    await shots(g.page, 'organiser-clubs')

    // One tap on Message: the chat with that club's head.
    const ravensClub = clubs.find((c) => c.academy_id === RAVENS)
    const headId = ravensClub.heads[0].profile_id
    const key = [organiser.session.user.id, headId].sort().join(':')
    const { data: before } = await admin.from('channels').select('id').eq('academy_id', DEMO_LEAGUE).eq('type', 'direct').eq('dm_key', key).maybeSingle()
    await g.page.$eval(`[data-club="${RAVENS}"] [data-message-head]`, (el) => { el.scrollIntoView({ block: 'center' }); el.click() })
    await g.page.waitForFunction(() => /^\/chat\/[0-9a-f-]{36}/.test(location.pathname), { timeout: 45000 }).catch(() => null)
    await sleep(1500)
    const chatId = new URL(g.page.url()).pathname.split('/')[2] ?? null
    const { data: chat } = chatId ? await admin.from('channels').select('id, type, academy_id, competition_id, dm_key').eq('id', chatId).maybeSingle() : { data: null }
    if (chat && !before) dmMade = chat.id
    check(chat?.type === 'direct' && chat.academy_id === DEMO_LEAGUE && chat.dm_key === key, `one tap on Message opens the private chat with ${ravensClub.club}'s head (2 taps from any tab: Teams, Message)`, `Message landed on ${g.page.url()}`)
    const { data: members } = chat ? await admin.from('channel_members').select('profile_id').eq('channel_id', chat.id) : { data: [] }
    const ids = new Set((members ?? []).map((m) => m.profile_id))
    check(ids.size === 2 && ids.has(organiser.session.user.id) && ids.has(headId), 'the chat holds the organiser and that head, nobody else', `members: ${[...ids].join(', ')}`)
    check(await has(g.page, 'textarea, [contenteditable="true"]'), 'and it is ready to type in')
    await shots(g.page, 'organiser-message')
    await g.context.close()

    // Never a family or a coach, whatever is sent.
    const { error: toCoach } = await organiser.client.rpc('open_competition_direct', { p_competition: spl.id, p_other: MARCUS })
    const { error: toParent } = await organiser.client.rpc('open_competition_direct', { p_competition: spl.id, p_other: SAM })
    check(toCoach?.code === '42501' && toParent?.code === '42501', 'the database refuses the organiser a chat with a coach (Marcus) or a parent (Sam) of an entered club', `to a coach: ${toCoach?.message ?? 'allowed'}; to a parent: ${toParent?.message ?? 'allowed'}`)
    const { error: headToHead } = await ravens.client.rpc('open_competition_direct', { p_competition: spl.id, p_other: clubs.find((c) => c.academy_id === DEMO_ACADEMY).heads[0].profile_id })
    check(headToHead?.code === '42501', "and one club's head a chat with another club's head")
  }

  // ============================================================ 6. off again
  head('6. Taken off again: gone at once')
  {
    await owner.client.rpc('set_extra', { p_academy: DEMO_ACADEMY, p_feature: KEY, p_on: false })
    await organiser.client.rpc('set_extra', { p_academy: DEMO_LEAGUE, p_feature: KEY, p_on: false })
    const { data: a } = await owner.client.rpc('team_competitions', { p_academy: DEMO_ACADEMY })
    const { data: b } = await organiser.client.rpc('competition_clubs_entered', { p_competition: spl.id })
    check(Array.isArray(a) && a.length === 0 && b?.clubs?.length === 0, 'both functions answer with nothing again')
    const o = await phone(owner, DEMO_ACADEMY)
    await o.go('/teams', 'a.row')
    check(!(await has(o.page, '[data-plays-in]')) && o.times('team_competitions') === 0, "the owner's Teams is the bare list again, and asks nothing")
    await o.context.close()
  }
} catch (error) {
  bad(`stopped: ${error.stack ?? error.message}`)
} finally {
  await browser.close().catch(() => null)
  await tidy()
}

// Left as found.
{
  const { data: u12After } = await admin.from('teams').select('external_ref').eq('id', U12).single()
  const { count: left } = await admin.from('imported_games').select('*', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).like('division', `${TAG}%`)
  check(u12After.external_ref === u12Before.external_ref && (left ?? 0) === 0, "the demo is as it was: the U12s' league name and no imported game of this suite's")
}

console.log(`\n${process.exitCode ? '\x1b[31mFAILED\x1b[0m' : '\x1b[32mall passed\x1b[0m'} — ${passed} assertions passed`)
