// Run: node --env-file=.env.local scripts/test-hiro-02-live-today.mjs
//   (needs the app running — npm run dev, or serve:test; SHOTS=0 skips the
//   screenshots, which otherwise go to .shots/hiro/02-*-{light,dark}.png)
//
// hiro item 2 (Joey, 20 Dec 2026; 0343): "League-wide live scores: a public
// page per league/tournament with every game today by ground, live, no
// account." Switch `live_today`, the organiser's, off by default.
//
// Throwaway competitions run by Demo Premier League, every one named with the
// TAG and removed at the end: a published cup with five games today on two
// grounds (plus one yesterday and one tomorrow), a draft that was never
// published, one run elsewhere (comms only), and one with nothing on today.
// Its teams are names on a draw — no club's squad, so nothing is mirrored into
// anybody's calendar and no family is told about a game that does not exist.
//
//   1. switch off: the database answers nothing (a stranger, and the organiser
//      too), the match centre has no Today entry and asks for nothing extra,
//      /c/<slug>/live says "Nothing here";
//   2. switch on, as a stranger with no cookie: today's games by ground, then
//      field, in kick-off order, both clubs named, each with its state —
//      yesterday's and tomorrow's absent;
//   3. live without a reload: a goal tapped (the tournament tally), a goal on
//      the league's match sheet and a full time each appear on the open page
//      inside the asking interval; the page stops asking while hidden and
//      slows down when nothing is on;
//   4. the Today entry on the match centre (one tap), the sponsors strip, and
//      a follower's header that agrees with the list;
//   5. never a player's name — the page, the answer, and what the answer is
//      allowed to hold; nothing from an unpublished competition or one run
//      elsewhere; with no games today, one line with the next day and a link.
//
// The demo is left as found: the competitions, the sponsor and the switch.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
import { signInBoth } from './_auth.mjs'
import { resolveBaseUrl } from './_base-url.mjs'
import { DEMO_ACADEMY, DEMO_LEAGUE, RAVENS, INNER_WEST } from './_orgs.mjs'
import { placeDate, zonedToUtc, kickOff, gameDay } from '../lib/time.ts'
import { pauseFor, liveScores } from '../lib/live-today.ts'

const BASE = await resolveBaseUrl()
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const PUB = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const anon = createClient(URL_, PUB, { auth: { persistSession: false } })
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const SHOTS = process.env.SHOTS !== '0'
let passed = 0, failed = 0
let holding = null, offOnPurpose = false
const ok = (m) => { passed++; console.log(`  \x1b[32m✓\x1b[0m ${m}`) }
const bad = (m) => { failed++; console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }
const check = (cond, yes, no) => (cond ? ok(yes) : bad(no ? `${yes} — ${no}` : yes))
const head = (m) => console.log(`\n${m}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
if (SHOTS) mkdirSync('.shots/hiro', { recursive: true })

const ORGANISER = 'organiser@squadroom-demo.test'
const TAG = 'LIVETODAY'
const SLUG = 'livetoday-cup'
const DRAFT = 'livetoday-draft'
const ELSEWHERE = 'livetoday-elsewhere'
const QUIET = 'livetoday-quiet'
const TZ = 'Australia/Sydney'
const KEY = 'live_today'
/** The page asks every 12 seconds while a game is on; a goal must be on screen inside this. */
const WITHIN = 20_000

async function cleanup() {
  const { data: comps } = await admin.from('competitions').select('id').like('name', `${TAG} %`)
  for (const c of comps ?? []) await admin.from('competitions').delete().eq('id', c.id)
  await admin.from('academy_sponsors').delete().eq('academy_id', DEMO_LEAGUE).like('name', `${TAG} %`)
}
await cleanup()

// The switch as it was found, to be put back exactly.
const { data: hadRows } = await admin.from('academy_extras').select('feature').eq('academy_id', DEMO_LEAGUE).eq('feature', KEY)
const had = (hadRows ?? []).length > 0
const setSwitch = async (on) => {
  if (on) await admin.from('academy_extras').upsert({ academy_id: DEMO_LEAGUE, feature: KEY }, { onConflict: 'academy_id,feature', ignoreDuplicates: true })
  else await admin.from('academy_extras').delete().eq('academy_id', DEMO_LEAGUE).eq('feature', KEY)
}

const organiser = await signInBoth(admin, ORGANISER)
if (!organiser) { console.log("  could not sign in — the project's auth rate limit, not a failure"); process.exit(2) }
const LEAGUE_OWNER = organiser.session.user.id

// ------------------------------------------------------------------ the day
// Kick-offs are said in the competition's own timezone, never the laptop's.
const today = placeDate(new Date(), TZ)
const dayStart = zonedToUtc(today, '00:00', TZ).getTime()
const dayEnd = dayStart + 24 * 3600_000 // near enough on the two days a year that are not 24 hours
const now = Date.now()
const inToday = (ms) => new Date(Math.min(dayEnd - 60_000, Math.max(dayStart + 60_000, ms))).toISOString()
const T = {
  early: inToday(dayStart + 60_000),          // long over: a result
  on: inToday(now - 10 * 60_000),             // kicked off ten minutes ago
  onToo: inToday(now - 5 * 60_000),           // and another, five minutes ago
  later: inToday(now + 2 * 3600_000),         // still to come
  yesterday: new Date(dayStart - 12 * 3600_000).toISOString(),
  tomorrow: new Date(dayEnd + 12 * 3600_000).toISOString(),
}
if (now - dayStart < 90 * 60_000 || dayEnd - now < 150 * 60_000) console.log('  (run close to midnight in Sydney: the kick-offs were squeezed into today)')

const fail = async (m) => { console.log(`  ${m}`); await cleanup(); await setSwitch(had); process.exit(1) }
const makeComp = async (name, row) => {
  const { data, error } = await admin.from('competitions').insert({
    organiser_id: DEMO_LEAGUE, name: `${TAG} ${name}`, type: 'tournament', season: today.slice(0, 4), status: 'active', mode: 'managed',
    visibility: 'participants', created_by: LEAGUE_OWNER, starts_on: today, ends_on: today, ...row,
  }).select('id').single()
  if (error) await fail(`could not make ${name}: ${error.message}`)
  return data.id
}
const enter = async (comp, name) => {
  const { data, error } = await admin.from('competition_entries').insert({ competition_id: comp, display_name: `${TAG} ${name}`, division: 'U10' }).select('id').single()
  if (error) await fail(`could not enter ${name}: ${error.message}`)
  return data.id
}
const draw = async (comp, row) => {
  const { data, error } = await admin.from('fixtures').insert({ competition_id: comp, division: 'U10', duration_mins: 40, round: 'Round 1', ...row }).select('id').single()
  if (error) await fail(`could not draw a game: ${error.message}`)
  return data.id
}

const cup = await makeComp('Cup', { public_slug: SLUG, published_at: new Date().toISOString() })
const E = {}
for (const n of ['Lions', 'Tigers', 'Hawks', 'Bears', 'Wolves', 'Foxes', 'Eagles', 'Sharks', 'Owls', 'Rams']) E[n] = await enter(cup, n)
const NORTH = `${TAG} North Park`, SOUTH = `${TAG} South Oval`
const F = {
  // North Park, Field 1: a result from the morning, then the game that is on, then one to come.
  done: await draw(cup, { home_entry_id: E.Hawks, away_entry_id: E.Bears, starts_at: T.early, venue_label: NORTH, field_label: 'Field 1', status: 'final', home_score: 3, away_score: 1 }),
  on: await draw(cup, { home_entry_id: E.Lions, away_entry_id: E.Tigers, starts_at: T.on, venue_label: NORTH, field_label: 'Field 1' }),
  later: await draw(cup, { home_entry_id: E.Wolves, away_entry_id: E.Foxes, starts_at: T.later, venue_label: NORTH, field_label: 'Field 2' }),
  // South Oval: the league's match sheet keeps this one; and one called off.
  sheet: await draw(cup, { home_entry_id: E.Eagles, away_entry_id: E.Sharks, starts_at: T.onToo, venue_label: SOUTH, field_label: 'Field 1' }),
  off: await draw(cup, { home_entry_id: E.Owls, away_entry_id: E.Rams, starts_at: T.later, venue_label: SOUTH, field_label: 'Field 2', status: 'cancelled', cancel_reason: 'wet_weather' }),
  yesterday: await draw(cup, { home_entry_id: E.Lions, away_entry_id: E.Hawks, starts_at: T.yesterday, venue_label: NORTH, field_label: 'Field 1', round: 'Round 0' }),
  tomorrow: await draw(cup, { home_entry_id: E.Tigers, away_entry_id: E.Bears, starts_at: T.tomorrow, venue_label: NORTH, field_label: 'Field 1', round: 'Round 2' }),
}
const TODAY_IDS = [F.done, F.on, F.later, F.sheet, F.off]

// Never published; run elsewhere; and nothing on today. Each has a game today or tomorrow of its own.
const draft = await makeComp('Draft', {})
await draw(draft, { home_entry_id: await enter(draft, 'Reds'), away_entry_id: await enter(draft, 'Blues'), starts_at: T.later, venue_label: NORTH, field_label: 'Field 3' })
const elsewhere = await makeComp('Elsewhere', { public_slug: ELSEWHERE, published_at: new Date().toISOString(), mode: 'comms_only' })
await draw(elsewhere, { home_entry_id: await enter(elsewhere, 'Greens'), away_entry_id: await enter(elsewhere, 'Golds'), starts_at: T.later, venue_label: NORTH, field_label: 'Field 4' })
const quiet = await makeComp('Quiet', { public_slug: QUIET, published_at: new Date().toISOString() })
await draw(quiet, { home_entry_id: await enter(quiet, 'Kites'), away_entry_id: await enter(quiet, 'Swifts'), starts_at: T.tomorrow, venue_label: NORTH, field_label: 'Field 5' })

const { error: sponsorErr } = await admin.from('academy_sponsors').insert({ academy_id: DEMO_LEAGUE, name: `${TAG} Bakery`, url: 'https://example.com', slots: ['match_centre'] })
if (sponsorErr) await fail(`could not add the sponsor: ${sponsorErr.message}`)

// Every demo player's name, to prove none is ever on the page or in the answer.
const { data: playerRows } = await admin.from('players').select('full_name, preferred_name').in('academy_id', [DEMO_ACADEMY, RAVENS, INNER_WEST]).limit(5000)
const PLAYER_NAMES = [...new Set((playerRows ?? []).flatMap((p) => [p.full_name, p.preferred_name]).filter((n) => n && n.trim().length >= 4).map((n) => n.trim()))]
const namesIn = (textOf) => PLAYER_NAMES.filter((n) => textOf.includes(n))

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
/** A fresh browser (its own cookies and storage) at 375×812: a stranger unless told otherwise. */
async function open(path, { scheme = 'light', storage = {}, watch = null } = {}) {
  const context = await browser.createBrowserContext()
  const page = await context.newPage()
  await page.setViewport({ width: 375, height: 812 })
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }])
  if (Object.keys(storage).length) await page.evaluateOnNewDocument((s) => { try { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v) } catch {} }, storage)
  if (watch) page.on('request', (r) => watch.push({ url: r.url(), at: Date.now(), auth: r.headers().authorization ?? '', cookie: r.headers().cookie ?? '', nav: r.isNavigationRequest() }))
  await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 90000 })
  return { page, context }
}
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= window.innerWidth + 1)
const text = (page, sel = 'body') => page.$eval(sel, (el) => el.innerText.replace(/\s+/g, ' ')).catch(() => '')
const tap = (page, sel) => page.$eval(sel, (el) => { el.scrollIntoView({ block: 'center' }); el.click() })
const shot = async (page, name, scheme) => { if (SHOTS) await page.screenshot({ path: `.shots/hiro/02-${name}-${scheme}.png`, fullPage: true }) }
const until = async (fn, ms = WITHIN, every = 400) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(every) } }
const rowOf = (page, id) => page.$eval(`[data-live-game="${id}"]`, (el) => ({
  state: el.getAttribute('data-live-state'), score: el.querySelector('[data-live-score]')?.getAttribute('data-live-score') ?? null,
  mark: el.querySelector('[data-live-mark]')?.innerText ?? '', home: el.querySelector('[data-live-home]')?.innerText ?? '', away: el.querySelector('[data-live-away]')?.innerText ?? '',
  time: el.querySelector('[data-live-time]')?.innerText ?? '', all: el.innerText.replace(/\s+/g, ' '),
})).catch(() => null)
const asks = (seen) => seen.filter((r) => r.url.includes('/rpc/public_live_today'))

try {
  // ---------------------------------------------------------------- 1
  head('1. Switch off (how every organiser starts): nothing shown and the database answers nothing')
  await setSwitch(false)
  {
    const [{ data: a, error: ae }, { data: o, error: oe }, { data: sw }] = await Promise.all([
      anon.rpc('public_live_today', { p_slug: SLUG }), organiser.client.rpc('public_live_today', { p_slug: SLUG }), anon.rpc('public_switches', { p_slug: SLUG }),
    ])
    check(!ae && a === null, 'a stranger asking the database for today\'s games gets nothing', ae?.message ?? JSON.stringify(a)?.slice(0, 120))
    check(!oe && o === null, 'nor does the organiser, signed in: the gate is the switch, not who asks', oe?.message ?? JSON.stringify(o)?.slice(0, 120))
    check(sw?.live_today === false, 'the page\'s switches say the live page is off', JSON.stringify(sw))

    const seen = []
    const centre = await open(`/c/${SLUG}`, { watch: seen })
    const says = await text(centre.page)
    check(says.includes(`${TAG} Cup`) && !(await centre.page.$('[data-today-entry]')) && !/\bToday\b/.test(says), 'the match centre is what it was: no Today entry', says.slice(0, 200))
    await sleep(1500)
    check(asks(seen).length === 0, 'and it asked for nothing extra', `${asks(seen).length} asks for today's games`)
    await centre.context.close()

    const live = await open(`/c/${SLUG}/live`)
    const said = await text(live.page)
    check(/Nothing here/i.test(said) && !said.toLowerCase().includes(TAG.toLowerCase()) && !(await live.page.$('[data-live-game]')), `/c/${SLUG}/live says "Nothing here" and names nothing`, said.slice(0, 160))
    await live.context.close()
  }

  // ---------------------------------------------------------------- 2
  head('2. Switch on, as a stranger with no cookie: every game today, by ground')
  {
    const { error } = await organiser.client.rpc('set_extra', { p_academy: DEMO_LEAGUE, p_feature: KEY, p_on: true })
    check(!error, 'the organiser adds "Live scores page" (More → Add features)', error?.message)
  }
  // While it is on, hold it on: a suite run beside this one (several builders share the demo) may clear
  // the league's features for its own "bare" look, and this page would go quiet for a reason that is not its own.
  holding = setInterval(() => { void setSwitch(true) }, 1500)
  const { data: first, error: firstErr } = await anon.rpc('public_live_today', { p_slug: SLUG })
  {
    const games = first?.games ?? []
    const ids = games.map((g) => g.id)
    check(!firstErr && games.length === 5 && TODAY_IDS.every((id) => ids.includes(id)), 'the database answers a stranger with today\'s five games', firstErr?.message ?? `${games.length} games`)
    check(!ids.includes(F.yesterday) && !ids.includes(F.tomorrow), 'yesterday\'s and tomorrow\'s games are not among them')
    check(first?.today === today && first?.timezone === TZ, `"today" is the competition's own day (${today}, ${TZ})`, JSON.stringify({ today: first?.today, tz: first?.timezone }))
    const by = Object.fromEntries(games.map((g) => [g.id, g]))
    check(by[F.done]?.state === 'full_time' && by[F.done].home_score === 3 && by[F.done].away_score === 1, 'the morning\'s result: full time, 3–1', JSON.stringify(by[F.done]))
    check(by[F.later]?.state === 'not_started' && by[F.later].home_score === null, 'a game still to come: not started, no score', JSON.stringify(by[F.later]))
    check(by[F.off]?.state === 'called_off' && by[F.off].reason === 'wet_weather', 'a game called off, with the reason', JSON.stringify(by[F.off]))
    check(by[F.on]?.state === 'not_started' && by[F.sheet]?.state === 'not_started', 'the two due to have started, with nothing kept yet: not started (never a made-up "live")', JSON.stringify([by[F.on]?.state, by[F.sheet]?.state]))
    const order = games.map((g) => `${g.ground}|${g.field}`)
    check(JSON.stringify(order) === JSON.stringify([...order].sort()) && order[0].startsWith(NORTH) && order[4].startsWith(SOUTH), 'in order: ground, then field', order.join(' · '))
  }

  const seen = []
  const { page, context } = await open(`/c/${SLUG}/live`, { watch: seen })
  try {
    await page.waitForSelector('[data-live-game]', { timeout: 30000 })
    await page.evaluate(() => { window.__sameLoad = true })
    const cookies = await context.cookies()
    const signedIn = seen.filter((r) => /sb-.*-auth-token/.test(r.cookie) || (r.auth && r.auth !== `Bearer ${PUB}`))
    check(cookies.length === 0 && signedIn.length === 0, 'no cookie given, no signed-in request made: a stranger from start to finish', `${cookies.length} cookies, ${signedIn.length} signed-in requests`)

    const grounds = await page.$$eval('[data-live-ground]', (els) => els.map((g) => ({
      name: g.getAttribute('data-live-ground'),
      fields: [...g.querySelectorAll('[data-live-field]')].map((f) => ({ name: f.getAttribute('data-live-field'), games: [...f.querySelectorAll('[data-live-game]')].map((a) => a.getAttribute('data-live-game')) })),
    })))
    check(grounds.length === 2 && grounds[0].name === NORTH && grounds[1].name === SOUTH, 'two grounds, each under its own name', JSON.stringify(grounds.map((g) => g.name)))
    const north = grounds[0]?.fields ?? [], south = grounds[1]?.fields ?? []
    check(north.length === 2 && north[0].name === 'Field 1' && north[1].name === 'Field 2' && south.length === 2, 'each ground split by field', JSON.stringify([north.map((f) => f.name), south.map((f) => f.name)]))
    check(JSON.stringify(north[0]?.games) === JSON.stringify([F.done, F.on]) && JSON.stringify(north[1]?.games) === JSON.stringify([F.later]), 'a field\'s games in kick-off order', JSON.stringify(north))
    const done = await rowOf(page, F.done), later = await rowOf(page, F.later), off = await rowOf(page, F.off)
    check(done?.home === `${TAG} Hawks` && done?.away === `${TAG} Bears` && done.score === '3-1' && /Full time/i.test(done.mark), 'a finished game: both clubs, 3–1, "Full time"', JSON.stringify(done))
    check(later?.time === kickOff(T.later, TZ) && /Not started/i.test(later.mark) && later.score === null, `a game to come: its kick-off in the ground's time (${kickOff(T.later, TZ)}), "Not started"`, JSON.stringify(later))
    check(/Called off/i.test(off?.mark ?? '') && off.score === null && /Wet weather/.test(off.all), 'a game called off says so, and why (wet weather)', JSON.stringify(off))
    const all = await page.$$eval('[data-live-game]', (els) => els.map((e) => e.getAttribute('data-live-game')))
    check(all.length === 5 && !all.includes(F.yesterday) && !all.includes(F.tomorrow), 'five games on the page; yesterday\'s and tomorrow\'s are not')
    const summary = await text(page, '[data-live-summary]')
    check(summary.includes(gameDay(new Date(), TZ)) && /5 games/.test(summary), `the top line says the day and the count: "${summary}"`)
    check(Boolean(await page.$('[data-sponsor-strip]')) && (await text(page, '[data-sponsor-strip]')).includes(`${TAG} Bakery`), 'the organiser\'s sponsors strip is on it')
    check(await fits(page), 'fits 375px')

    // -------------------------------------------------------------- 3
    head('3. Live, without a reload')
    {
      const t0 = Date.now()
      const { error } = await organiser.client.rpc('tap_score', { p_fixture: F.on, p_home: 1, p_away: 0, p_final: false })
      if (error) bad(`the organiser's goal tap was refused: ${error.message}`)
      const got = await until(async () => { const r = await rowOf(page, F.on); return r?.score === '1-0' && r.state === 'live' ? r : null })
      check(Boolean(got) && /Live/i.test(got.mark), `a goal tapped at the ground (the tournament tally) is on the open page in ${((Date.now() - t0) / 1000).toFixed(1)}s: LIVE, 1–0`, JSON.stringify(await rowOf(page, F.on)))
    }
    {
      const t0 = Date.now()
      const { error } = await organiser.client.rpc('record_match_event', { p_fixture: F.sheet, p_entry: E.Sharks, p_kind: 'goal' })
      if (error) bad(`the match sheet's goal was refused: ${error.message}`)
      const got = await until(async () => { const r = await rowOf(page, F.sheet); return r?.score === '0-1' && r.state === 'live' ? r : null })
      check(Boolean(got), `a goal on the league's match sheet too, in ${((Date.now() - t0) / 1000).toFixed(1)}s: LIVE, 0–1 to the away side`, JSON.stringify(await rowOf(page, F.sheet)))
      const { error: og } = await organiser.client.rpc('record_match_event', { p_fixture: F.sheet, p_entry: E.Sharks, p_kind: 'own_goal' })
      if (og) bad(`the own goal was refused: ${og.message}`)
      const level = await until(async () => { const r = await rowOf(page, F.sheet); return r?.score === '1-1' ? r : null })
      check(Boolean(level), 'an own goal counts for the other side: 1–1', JSON.stringify(await rowOf(page, F.sheet)))
    }
    {
      const top = await text(page, '[data-live-summary]')
      check(/2 live/.test(top), `the top line counts them: "${top}"`)
      // The pace, from the same rule the page uses.
      const { data: nowData } = await anon.rpc('public_live_today', { p_slug: SLUG })
      const fast = pauseFor(nowData)
      const quietDay = { ...nowData, games: nowData.games.map((g) => ({ ...g, state: g.state === 'live' ? 'full_time' : g.state, starts_at: g.state === 'not_started' ? new Date(Date.now() + 3 * 3600_000).toISOString() : g.starts_at })) }
      const over = { ...nowData, games: nowData.games.map((g) => ({ ...g, state: g.state === 'called_off' ? g.state : 'full_time' })) }
      check(fast === 12_000 && pauseFor(quietDay) === 60_000 && pauseFor(over) === 300_000 && pauseFor(null) === 300_000,
        'it asks every 12 seconds while a game is on, once a minute while games are only to come, every 5 minutes when the day is done',
        JSON.stringify([fast, pauseFor(quietDay), pauseFor(over), pauseFor(null)]))
      const soon = { ...quietDay, games: quietDay.games.map((g) => (g.state === 'not_started' ? { ...g, starts_at: new Date(Date.now() + 5 * 60_000).toISOString() } : g)) }
      check(pauseFor(soon) === 12_000, 'and picks up again ten minutes before a kick-off')

      await shot(page, 'live', 'light')

      // Measured on the page: the asks in the next half minute.
      const from = Date.now()
      await sleep(30_000)
      const n = asks(seen).filter((r) => r.at >= from).length
      check(n >= 2 && n <= 4, `measured: ${n} asks in 30 seconds with two games on`, `${n} asks`)

      // Hidden: it stops. Back in front: it asks at once.
      await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
        document.dispatchEvent(new Event('visibilitychange'))
      })
      await sleep(1500) // one already on its way may land
      const hiddenFrom = Date.now()
      await sleep(16_000)
      const whileHidden = asks(seen).filter((r) => r.at >= hiddenFrom).length
      check(whileHidden === 0, 'with the tab hidden it asks for nothing (16 seconds, no request)', `${whileHidden} asks while hidden`)
      const { error } = await organiser.client.rpc('tap_score', { p_fixture: F.on, p_home: 2, p_away: 0, p_final: false })
      if (error) bad(`the second goal tap was refused: ${error.message}`)
      const back = Date.now()
      await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
        document.dispatchEvent(new Event('visibilitychange'))
      })
      const got = await until(async () => ((await rowOf(page, F.on))?.score === '2-0' ? true : null), 6000, 200)
      check(Boolean(got), `back in front it asks at once: the goal scored meanwhile shows in ${((Date.now() - back) / 1000).toFixed(1)}s (2–0)`, JSON.stringify(await rowOf(page, F.on)))
    }

    // -------------------------------------------------------------- 4
    head('4. The Today entry on the match centre, the sponsors, and a follower\'s header')
    {
      const mcSeen = []
      const mc = await open(`/c/${SLUG}`, { watch: mcSeen })
      try {
        await mc.page.waitForSelector('[data-today-entry]', { timeout: 30000 })
        const entry = await text(mc.page, '[data-today-entry]')
        check(/Today/.test(entry) && /2 live/i.test(entry), `the match centre has a Today entry: "${entry}"`)
        check(!(await mc.page.$('[data-live-game]')), 'the page still opens on Fixtures, as before')
        await tap(mc.page, '[data-today-entry]')
        await mc.page.waitForSelector('[data-today-tab] [data-live-game]', { timeout: 15000 })
        const here = await rowOf(mc.page, F.on), there = await rowOf(page, F.on)
        check(here?.score === '2-0' && here.score === there?.score && here.state === there.state, 'one tap: the same games by ground, the same score as the live page (2–0, LIVE)', JSON.stringify([here, there]))
        check((await mc.page.$$('[data-live-ground]')).length === 2, 'by ground there too')
        check((await mc.page.$eval('[data-today-open]', (a) => a.getAttribute('href'))) === `/c/${SLUG}/live`, 'with a link to the page of its own')
        check(Boolean(await mc.page.$('[data-sponsor-strip]')), 'the sponsors strip is still there')
        check(await fits(mc.page), 'fits 375px')
        await shot(mc.page, 'match-centre-today', 'light')
      } finally { await mc.context.close() }

      // A follower of the Sharks: their game is kept on the match sheet, which the header never read before.
      const fol = await open(`/c/${SLUG}`, { storage: { 'squadroom.follow': JSON.stringify({ [SLUG]: E.Sharks }) } })
      try {
        await fol.page.waitForSelector(`[data-team-view="${E.Sharks}"]`, { timeout: 30000 })
        const header = await until(async () => { const t = await text(fol.page, '[data-live-score]'); return t.includes('1–1') ? t : null })
        const list = await rowOf(page, F.sheet)
        check(Boolean(header) && list?.score === '1-1', `a follower's header shows the live score and agrees with the page: "${header}"`, `header: ${await text(fol.page, '[data-next-game]')} · list: ${JSON.stringify(list)}`)
        check(Boolean(await fol.page.$('[data-add-calendar]')) && Boolean(await fol.page.$(`[data-following="${E.Sharks}"]`)), 'following still works: Following ✓ and Add to calendar')
        const { error } = await organiser.client.rpc('record_match_event', { p_fixture: F.sheet, p_entry: E.Sharks, p_kind: 'goal' })
        if (error) bad(`the match sheet's goal was refused: ${error.message}`)
        const both = await until(async () => {
          const [h, l] = [await text(fol.page, '[data-live-score]'), await rowOf(page, F.sheet)]
          return h.includes('1–2') && l?.score === '1-2' ? h : null
        })
        check(Boolean(both), 'and the next goal moves both, with no reload of either (1–2)', `header: ${await text(fol.page, '[data-live-score]')}`)
        await shot(fol.page, 'follower-header', 'light')
      } finally { await fol.context.close() }
    }

    {
      const t0 = Date.now()
      const { error } = await organiser.client.rpc('tap_score', { p_fixture: F.on, p_home: 2, p_away: 0, p_final: true })
      if (error) bad(`full time was refused: ${error.message}`)
      const got = await until(async () => { const r = await rowOf(page, F.on); return r?.state === 'full_time' && r.score === '2-0' ? r : null })
      check(Boolean(got) && /Full time/i.test(got.mark), `full time, entered the usual way, shows in ${((Date.now() - t0) / 1000).toFixed(1)}s: "Full time", 2–0`, JSON.stringify(await rowOf(page, F.on)))
    }
    check(await page.evaluate(() => window.__sameLoad === true) && seen.filter((r) => r.nav).length === 1, 'all of that on one load of the page: it was never reloaded', `${seen.filter((r) => r.nav).length} navigations`)

    // -------------------------------------------------------------- 5
    head('5. Clubs and scores only; nothing before Publish; nothing from a league run elsewhere')
    {
      const html = await page.content()
      // Asked until it answers: a suite beside this one may have cleared the switch for a second (see the hold above).
      const payload = await until(async () => (await anon.rpc('public_live_today', { p_slug: SLUG })).data, 10000, 700)
      const raw = JSON.stringify(payload)
      check((payload?.games ?? []).length === 5, 'the answer, read once more with everything that happened in it: five games')
      check(PLAYER_NAMES.length > 20, `${PLAYER_NAMES.length} demo players' names to look for`)
      check(namesIn(html).length === 0, 'no player\'s name anywhere in the page', namesIn(html).slice(0, 5).join(', '))
      check(namesIn(raw).length === 0, 'none in what the database answered', namesIn(raw).slice(0, 5).join(', '))
      const allowed = ['id', 'starts_at', 'ground', 'field', 'division', 'round', 'home', 'away', 'state', 'scores_hidden', 'home_score', 'away_score', 'forfeit', 'half', 'minute', 'reason']
      const extra = [...new Set((payload?.games ?? []).flatMap((g) => Object.keys(g)))].filter((k) => !allowed.includes(k))
      const top = Object.keys(payload ?? {}).filter((k) => !['competition', 'timezone', 'today', 'next_day', 'at', 'games'].includes(k))
      check(extra.length === 0 && top.length === 0 && !/player|scorer|profile|created_by|updated_by|email|phone/i.test(raw), 'and the answer has no place for one: a game is its ground, field, time, two team names, score and state', JSON.stringify({ extra, top }))
      check(Object.keys(liveScores(payload)).join() === F.sheet, 'the scores a follower\'s header reads are the games on now, nothing else')

      const [{ data: d1 }, { data: d2 }, { data: e1 }, { data: sw }] = await Promise.all([
        anon.rpc('public_live_today', { p_slug: DRAFT }), anon.rpc('public_live_today', { p_slug: `${TAG.toLowerCase()}-nope` }),
        anon.rpc('public_live_today', { p_slug: ELSEWHERE }), anon.rpc('public_switches', { p_slug: ELSEWHERE }),
      ])
      check(d1 === null && d2 === null, 'an unpublished competition, switch on, answers nothing — the same as a wrong address')
      check(e1 === null && sw?.live_today === false, 'a competition run elsewhere (comms only) answers nothing and offers no Today entry', JSON.stringify({ e1, sw }))
      const { data: direct } = await anon.from('fixture_tallies').select('fixture_id').limit(1)
      const { data: direct2 } = await anon.from('match_events').select('id').limit(1)
      const { data: direct3 } = await anon.from('event_ticker').select('id').limit(1)
      check((direct ?? []).length === 0 && (direct2 ?? []).length === 0 && (direct3 ?? []).length === 0, 'no table was opened to a stranger: the tallies, the match sheets and the clubs\' tickers still answer nothing')

      const dp = await open(`/c/${DRAFT}/live`)
      const said = await text(dp.page)
      check(/Nothing here/i.test(said) && !said.toLowerCase().includes(TAG.toLowerCase()), 'the unpublished one\'s page: "Nothing here"', said.slice(0, 120))
      await dp.context.close()
    }
    {
      const q = await open(`/c/${QUIET}/live`)
      try {
        const line = await text(q.page, '[data-live-none]')
        const day = gameDay(T.tomorrow, TZ)
        check(/No games today/.test(line) && line.includes(day), `with no games today, one line with the next match day: "${line}"`)
        check((await q.page.$eval('[data-live-fixtures]', (a) => a.getAttribute('href'))) === `/c/${QUIET}`, 'and a link to the fixtures')
        check(!(await q.page.$('[data-live-game]')) && await fits(q.page), 'no list, and it fits 375px')
        await shot(q.page, 'none-today', 'light')
        if (SHOTS) {
          await q.page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }])
          await sleep(300)
          await shot(q.page, 'none-today', 'dark')
        }
      } finally { await q.context.close() }
      const qc = await open(`/c/${QUIET}`)
      check(!(await qc.page.$('[data-today-entry]')), 'its match centre has no Today entry: there is nothing on today')
      await qc.context.close()
    }

    // Dark, for the two screens that matter.
    if (SHOTS) {
      const d = await open(`/c/${SLUG}/live`, { scheme: 'dark' })
      await d.page.waitForSelector('[data-live-game]', { timeout: 30000 })
      await shot(d.page, 'live', 'dark')
      check(await fits(d.page), 'the live page fits 375px in dark')
      await d.context.close()
      const m = await open(`/c/${SLUG}`, { scheme: 'dark' })
      await m.page.waitForSelector('[data-today-entry]', { timeout: 30000 })
      await tap(m.page, '[data-today-entry]')
      await m.page.waitForSelector('[data-today-tab] [data-live-game]', { timeout: 15000 })
      await shot(m.page, 'match-centre-today', 'dark')
      await m.context.close()
      const f = await open(`/c/${SLUG}`, { scheme: 'dark', storage: { 'squadroom.follow': JSON.stringify({ [SLUG]: E.Sharks }) } })
      await f.page.waitForSelector('[data-live-score]', { timeout: 30000 }).catch(() => {})
      await shot(f.page, 'follower-header', 'dark')
      await f.context.close()
    }

    // -------------------------------------------------------------- 6
    head('6. Switched off again: gone')
    {
      clearInterval(holding)
      await sleep(400)
      offOnPurpose = true
      const { error } = await organiser.client.rpc('set_extra', { p_academy: DEMO_LEAGUE, p_feature: KEY, p_on: false })
      const { data: a } = await anon.rpc('public_live_today', { p_slug: SLUG })
      check(!error && a === null, 'the organiser removes it and the database answers nothing again', error?.message)
      const off = await open(`/c/${SLUG}/live`)
      check(/Nothing here/i.test(await text(off.page)), 'and the page says "Nothing here"')
      await off.context.close()
    }
  } finally {
    await context.close()
  }
} catch (error) {
  bad(`stopped: ${error?.stack ?? error}`)
} finally {
  clearInterval(holding)
  await browser.close().catch(() => {})
  if (failed && !offOnPurpose) {
    // Another suite running at the same moment may have cleared the league's features (bare / lendAll's take-back).
    const { data: mid } = await admin.from('academy_extras').select('feature').eq('academy_id', DEMO_LEAGUE).eq('feature', KEY)
    if ((mid ?? []).length === 0) console.log('  (the switch was gone from the league when this stopped: was another suite clearing its features at the same time?)')
  }
  await cleanup()
  await setSwitch(had)
  const { data: left } = await admin.from('competitions').select('id').like('name', `${TAG} %`)
  const { data: nowRows } = await admin.from('academy_extras').select('feature').eq('academy_id', DEMO_LEAGUE).eq('feature', KEY)
  check((left ?? []).length === 0 && ((nowRows ?? []).length > 0) === had, 'the demo is left as found: the competitions gone, the switch as it was')
}

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
