// Run: node --env-file=.env.local scripts/test-tournament-wizard.mjs
//   (needs the app running — npm run dev, or npm run serve:test)
//   SHOTS=1 also writes .shots/simple/tournament-<n>-<step>[-dark].png
//
// The simplicity rebuild, Part 2 (Joey, 30 Nov 2026): "Set up a U8/U10/U12
// tournament (6, 8 and 10 teams, 4 fields) on a 375px phone in under 3
// minutes." Driven the way a person does it — the lean app (?simple=on) at
// 375×812, the real wizard, names pasted — as the league's organiser and
// again as a club's owner, counting every tap, paste and typed field.
//
// The order is Joey's of 1 Dec 2026: Dates → Teams → Venue → Preview →
// Publish → Share links. "No link goes out before the draw exists."
//
// What it proves: the four steps and the preview; the draft survives a
// reload; a team moves between groups by dragging and without; BEFORE Publish
// nothing is public — no address on the competition, nothing for a stranger
// to read, "Nothing here" at the address it will have, no link in the wizard
// and none on the links page; a preview keeps no game; a draw that does not
// fit says so; the youngest play first by default (in the preview and in the
// times that are kept), "Earliest finish" is one tap, game lengths are
// untouched and the finish is reported as it is; AFTER Publish the address
// exists, the links are shown for the first time, the share text is Joey's
// sentence to the letter and its link opens the public page; every team has
// games, no team and no field is in two games at once, groups are within one
// team of each other and each division has its finals. And the nightly
// tidy-up: of this suite's own drafts it removes the one untouched for 15
// days, with its teams, and leaves the 13-day-old one and the published one.
//
// It makes one tournament and one venue per person and two drafts, named
// with TAG, and removes exactly those.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import { resolveBaseUrl } from './_base-url.mjs'
import { signInBoth } from './_auth.mjs'
import { runSql } from './_sql.mjs'

const BASE = await resolveBaseUrl()
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const anon = createClient(URL_, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } })
const SHOTS = process.env.SHOTS === '1'

let passed = 0
const ok = (m) => {
  passed += 1
  console.log(`  \x1b[32m✓\x1b[0m ${m}`)
}
const bad = (m) => {
  console.log(`  \x1b[31m✗\x1b[0m ${m}`)
  process.exitCode = 1
}
const check = (cond, yes, no) => (cond ? ok(yes) : bad(no ?? yes))
const head = (m) => console.log(`\n${m}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const TAG = `TW${Date.now().toString(36).toUpperCase()}`
const PEOPLE = [
  { who: 'the league organiser', email: 'organiser@squadroom-demo.test', org: '00000000-0000-0000-0000-0000000a0003', shots: true },
  { who: 'a club owner', email: 'head@squadroom-demo.test', org: '00000000-0000-0000-0000-0000000a0001', shots: false },
]

const TEAMS = {
  U8: ['Lions', 'Tigers', 'Bears', 'Wolves', 'Eagles', 'Hawks'],
  U10: ['Rovers', 'United', 'City', 'Wanderers', 'Athletic', 'Rangers', 'Olympic', 'Dynamo'],
  U12: ['Comets', 'Rockets', 'Meteors', 'Stars', 'Suns', 'Moons', 'Planets', 'Galaxy', 'Orbit', 'Nova'],
}

// The day: the first Saturday at least four weeks out, as calendar fields (never through UTC).
const day = (() => {
  const d = new Date()
  d.setDate(d.getDate() + 28)
  while (d.getDay() !== 6) d.setDate(d.getDate() + 1)
  const now = new Date()
  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const label = `${d.getDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]}`
  return { key, label, monthsAhead: (d.getFullYear() - now.getFullYear()) * 12 + d.getMonth() - now.getMonth() }
})()

const ref = URL_.split('//')[1].split('.')[0]
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
if (SHOTS) {
  mkdirSync('.shots/simple', { recursive: true })
  // The pictures are renumbered with the steps: yesterday's are not left beside today's.
  for (const f of readdirSync('.shots/simple')) if (/^tournament-\d+-/.test(f)) rmSync(`.shots/simple/${f}`)
}

async function cleanup() {
  const { data: comps } = await admin.from('competitions').select('id').like('name', `%${TAG}%`)
  for (const c of comps ?? []) await admin.from('competitions').delete().eq('id', c.id)
  const { data: venues } = await admin.from('venues').select('id').like('name', `${TAG}%`)
  for (const v of venues ?? []) await admin.from('venues').delete().eq('id', v.id)
  return { comps: (comps ?? []).length, venues: (venues ?? []).length }
}

async function run(person, index) {
  head(`${person.who} — U8 (6), U10 (8) and U12 (10) on four fields`)
  const signed = await signInBoth(admin, person.email)
  if (!signed) {
    console.log("  could not sign in — the project's auth rate limit, not a failure")
    process.exit(2)
  }
  const name = `${TAG} ${index + 1} Gala Day`
  const venueName = `${TAG} ${index + 1} Park`
  const page = await browser.newPage()
  await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 })
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
  await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(signed.session)).toString('base64'), domain: 'localhost', path: '/' })
  await page.evaluateOnNewDocument((org) => {
    try {
      localStorage.setItem('squadroom.org', org)
      localStorage.setItem('squadroom.simple', 'on')
    } catch {}
  }, person.org)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))

  // Every tap, paste and typed field a person makes; `extra` marks what only the suite does.
  let person_actions = 0
  let all_actions = 0
  const did = (extra = false) => {
    all_actions += 1
    if (!extra) person_actions += 1
  }
  const tap = async (selector, extra = false) => {
    await page.waitForSelector(selector, { timeout: 30000 })
    await page.$eval(selector, (el) => el.scrollIntoView({ block: 'center' }))
    await page.click(selector)
    did(extra)
  }
  const enabled = (selector) => page.waitForFunction((s) => { const el = document.querySelector(s); return el && !el.disabled }, { timeout: 45000 }, selector)
  const next = async () => {
    await enabled('[data-next]')
    await tap('[data-next]')
  }
  const stepIs = (n) => page.waitForSelector(`[data-progress="${n}"]`, { timeout: 30000 })
  let shot = 0
  const snap = async (label) => {
    if (!SHOTS || !person.shots) return
    shot += 1
    await sleep(350)
    // The whole screen in one picture, with the bars where a phone shows them: the viewport is
    // made as tall as the page for the shot (a full-page capture leaves the fixed bars mid-page).
    const tall = await page.evaluate(() => Math.max(812, document.documentElement.scrollHeight))
    await page.setViewport({ width: 375, height: tall, deviceScaleFactor: 1 })
    for (const theme of ['light', 'dark']) {
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }])
      await sleep(250)
      const wide = await page.evaluate(() => document.documentElement.scrollWidth)
      if (wide > 375) bad(`${label}: the page is ${wide}px wide at 375`)
      await page.screenshot({ path: `.shots/simple/tournament-${shot}-${label}${theme === 'dark' ? '-dark' : ''}.png` })
    }
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
    await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 })
  }

  let competitionId = null
  let youngestSays = ''
  let earliestSays = ''
  try {
    await page.goto(`${BASE}/competitions/new`, { waitUntil: 'networkidle2', timeout: 60000 })
    await page.waitForSelector('[data-tournament-wizard] [data-calendar]', { timeout: 45000 })
    const started = Date.now()
    const firstStep = await page.$eval('[data-step-name]', (el) => el.textContent)
    check(/^1 of 4 · Dates$/i.test(firstStep), `the lean app opens the wizard on Dates: "${firstStep}"`, `the first step reads "${firstStep}"`)

    // ---------------------------------------------------------- 1. dates
    for (let i = 0; i < day.monthsAhead; i++) await tap('[aria-label="Later month"]')
    await tap(`[data-day="${day.key}"]`)
    const suggested = await page.$eval('[data-name]', (el) => el.value)
    check(suggested.endsWith(`Gala Day, ${day.label}`), `the name is filled in from the organisation and the day: "${suggested}"`, `the suggested name is "${suggested}"`)
    const times = await page.evaluate(() => [document.querySelector('[data-start]').value, document.querySelector('[data-finish]').value])
    check(times.join('–') === '09:00–15:00', 'start and finish default to 9:00 and 3:00', `times ${times.join('–')}`)
    // The suite's own name, so what it makes can be found and removed. A person keeps the suggestion.
    await page.focus('[data-name]')
    await page.$eval('[data-name]', (el) => el.select())
    await page.keyboard.type(name)
    did(true)
    await snap('dates')
    await next()

    // ------------------------------------------------ 2. divisions & teams
    await stepIs(2)
    for (const [division, teams] of Object.entries(TEAMS)) {
      await tap(`[data-division-chip="${division}"]`)
      await page.waitForSelector(`[data-division="${division}"] [data-teams]`, { timeout: 15000 })
      // Pasted: the textarea is focused as the division opens, and the names arrive in one go.
      const focused = await page.evaluate((d) => document.activeElement === document.querySelector(`[data-division="${d}"] [data-teams]`), division)
      if (!focused) await page.focus(`[data-division="${division}"] [data-teams]`)
      await page.keyboard.sendCharacter(teams.join('\n'))
      did()
      await page.waitForFunction((d, n) => document.querySelector(`[data-division="${d}"] [data-team-count]`)?.textContent.startsWith(`${n} teams`), { timeout: 10000 }, division, teams.length).catch(() => null)
    }
    const shape = await page.evaluate(() => [...document.querySelectorAll('[data-division]')].map((d) => `${d.dataset.division}: ${d.querySelector('[data-team-count]').textContent.replace(/[▾▸]/g, '').trim()}`))
    check(shape.join(' | ') === 'U8: 6 teams · 2 groups · 20 min | U10: 8 teams · 2 groups · 25 min | U12: 10 teams · 3 groups · 25 min',
      `teams counted, grouped and timed by age — ${shape.join(' | ')}`, `divisions read ${shape.join(' | ')}`)
    const sizes = () => page.$$eval('[data-division="U12"] [data-group]', (gs) => gs.map((g) => g.querySelectorAll('[data-team]').length))
    const dealt = await sizes()
    check(dealt.join('/') === '4/3/3', 'ten teams are dealt 4/3/3 — groups within one team of each other', `U12 groups ${dealt.join('/')}`)
    await snap('teams')

    // Messy pasting: commas, a numbered list, a blank line and a repeat.
    await tap('[data-division-chip="Open"]', true)
    await page.waitForSelector('[data-division="Open"] [data-teams]')
    await page.focus('[data-division="Open"] [data-teams]')
    await page.keyboard.sendCharacter('1. Alpha, Beta\n\n- Gamma\nalpha\tDelta')
    did(true)
    const messy = await page.$eval('[data-division="Open"] [data-team-count]', (el) => el.textContent)
    check(messy.startsWith('4 teams'), 'commas, tabs, numbering, blanks and a repeat come out as four teams', `messy paste read "${messy}"`)
    await tap('[data-division="Open"] [data-format="knockout"]', true)
    await tap('[data-division="Open"] [data-shorter]', true)
    const openNow = await page.$eval('[data-division="Open"] [data-team-count]', (el) => el.textContent)
    check(openNow.includes('25 min') && !(await page.$('[data-division="Open"] [data-groups]')), 'format and game length change in one tap each (a knockout has no groups)', `Open reads "${openNow}"`)
    await tap('[data-division="Open"] [data-remove-division]', true)

    // A team moves by dragging its grip…
    await tap('[data-division="U12"] [data-division-toggle]', true)
    await page.waitForSelector('[data-division="U12"] [data-groups]')
    const grip = await page.$('[data-division="U12"] [data-group="A"] [data-team="Comets"] [data-grip]')
    await grip.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    const from = await grip.boundingBox()
    const to = await (await page.$('[data-division="U12"] [data-group="B"]')).boundingBox()
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(to.x + to.width / 2, to.y + 30, { steps: 8 })
    await page.mouse.up()
    did(true)
    const dragged = await page.evaluate(() => Boolean(document.querySelector('[data-division="U12"] [data-group="B"] [data-team="Comets"]')))
    check(dragged, 'dragging a team by its grip moves it to another group', 'the drag did not move Comets to Group B')
    // …and without dragging: tap the team, then "Move here".
    await page.evaluate(() => document.querySelector('[data-division="U12"] [data-team="Comets"] button').click())
    await page.waitForSelector('[data-division="U12"] [data-group="A"] [data-move-here]')
    await page.evaluate(() => document.querySelector('[data-division="U12"] [data-group="A"] [data-move-here]').click())
    did(true)
    const back = await sizes()
    check(back.join('/') === '4/3/3' && (await page.evaluate(() => Boolean(document.querySelector('[data-division="U12"] [data-group="A"] [data-team="Comets"]')))),
      'tap a team, then "Move here": the same move with no dragging', `after moving back the groups are ${back.join('/')}`)

    // The draft survives a reload.
    await page.reload({ waitUntil: 'networkidle2' })
    await page.waitForSelector('[data-resume]', { timeout: 45000 })
    const offered = await page.$eval('[data-resume]', (el) => el.innerText)
    check(offered.includes(name) && /3 divisions/.test(offered), 'after a reload the draft is offered back: Carry on / Start again', `the resume card reads "${offered.replace(/\n/g, ' · ')}"`)
    await snap('carry-on')
    await tap('[data-carry-on]', true)
    await stepIs(2)
    const kept = await page.evaluate(() => [...document.querySelectorAll('[data-division]')].map((d) => d.querySelector('[data-team-count]').textContent.split(' ')[0]).join('/'))
    check(kept === '6/8/10', 'it carries on at step 2 with every team where it was', `after the reload the divisions hold ${kept}`)
    await next()

    // After two steps nothing has reached the database: the draft is the phone's.
    const { count: tooEarly } = await admin.from('competitions').select('id', { count: 'exact', head: true }).eq('name', name)
    check(tooEarly === 0, 'after Dates and Teams nothing is in the database yet')

    // ----------------------------------------------------------- 3. venue
    await stepIs(3)
    await page.waitForSelector('[data-address]')
    const third = await page.$eval('[data-step-name]', (el) => el.textContent)
    check(/^3 of 4 · Venue$/i.test(third) && !(await page.$('[data-share-cards]')), `step 3 is the venue ("${third}") — no links before the draw`, `step 3 reads "${third}"`)
    await page.focus('[data-address]')
    await page.keyboard.type(`${venueName}, 1 Test Street`)
    did()
    await tap('[data-fields-more]')
    const fieldsNow = await page.$eval('[data-fields]', (el) => el.textContent)
    check(fieldsNow === '3', 'fields start at 2; one tap makes 3', `fields read ${fieldsNow}`)
    await snap('venue')
    await next()

    // ---------------------------------------------------------- 4. preview
    await stepIs(4)
    await page.waitForSelector('[data-preview]', { timeout: 60000 })
    const short = await page.$('[data-does-not-fit]')
    const said = short ? await page.$eval('[data-does-not-fit] p', (el) => el.textContent) : ''
    check(/^The games run \d+ minutes past 3:00 pm\.$/.test(said), `on three fields the day is too short, said in one sentence: "${said}"`, `the fit sentence reads "${said}"`)
    await snap('does-not-fit')

    // Nothing is public yet (Joey, 1 Dec 2026: "No link goes out before the draw exists").
    const { data: comp } = await admin.from('competitions').select('id, public_slug, published_at, type, team_links, wizard_touched_at').eq('name', name).maybeSingle()
    competitionId = comp?.id ?? null
    check(Boolean(comp) && comp.public_slug === null && comp.published_at === null && comp.type === 'tournament' && comp.team_links === true,
      'the competition exists from the preview — a tournament with no public address, not published', `the competition at the preview: ${JSON.stringify(comp)}`)
    check(Boolean(comp?.wizard_touched_at) && Date.now() - new Date(comp.wizard_touched_at).getTime() < 120000, 'and the wizard stamped when it last touched it')
    // The address 0313 gave it at the first save, and Publish will give it now.
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    const { data: rovers } = await admin.from('competition_entries').select('id, group_label').eq('competition_id', competitionId).eq('division', 'U10').eq('display_name', 'Rovers').single()
    const link = `${BASE}/c/${slug}?division=U10&team=${rovers.id}`
    const [{ data: centreBefore }, { data: linkBefore }, { data: rowsBefore }, { data: entriesBefore }] = await Promise.all([
      anon.rpc('public_match_centre', { p_slug: slug }),
      anon.rpc('public_team_link', { p_slug: slug }),
      anon.from('competitions').select('id').eq('id', competitionId),
      anon.from('competition_entries').select('id').eq('competition_id', competitionId),
    ])
    const pageBefore = await fetch(link, { cache: 'no-store' }).then((r) => r.text())
    check(centreBefore === null && linkBefore === null && (rowsBefore ?? []).length === 0 && (entriesBefore ?? []).length === 0 && pageBefore.includes('Nothing here') && !pageBefore.includes(name),
      'before Publish a stranger reaches nothing: no match centre, no team link, no row, and the address says "Nothing here"',
      `before Publish — match centre ${JSON.stringify(centreBefore)?.slice(0, 60)}, team link ${JSON.stringify(linkBefore)?.slice(0, 60)}, rows ${rowsBefore?.length}, entries ${entriesBefore?.length}, page names it ${pageBefore.includes(name)}`)
    const wizardText = await page.evaluate(() => document.body.innerText + [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')).join(' '))
    check(!(await page.$('[data-share-cards], [data-share-team], [data-qr]')) && !/\/c\/[a-z0-9-]+/.test(wizardText), 'and the wizard shows no link, no share text and no QR code before Publish')
    {
      // The links' own page, opened early by its address: nothing to share.
      const early = await browser.newPage()
      await early.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 })
      await early.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(signed.session)).toString('base64'), domain: 'localhost', path: '/' })
      await early.goto(`${BASE}/competitions/${competitionId}/share`, { waitUntil: 'networkidle2', timeout: 60000 })
      const none = await early.waitForSelector('[data-not-published]', { timeout: 30000 }).catch(() => null)
      check(Boolean(none) && !(await early.$('[data-share-cards]')), 'the organiser opening the links page early is told they come once the draw is published')
      await early.close()
    }

    // The fourth field, added from the sentence's own fix (a person who chose 4 at the venue taps the same once).
    await tap('[data-fix="field"]')
    await page.waitForFunction(() => document.querySelector('[data-preview-summary]')?.textContent.includes('4 fields'), { timeout: 60000 })
    const summary = await page.$eval('[data-preview-summary]', (el) => el.textContent)
    check(summary === '39 games · 4 fields', `one tap adds a field: ${summary}`, `after the fix: "${summary}"`)
    const { count: previewed } = await admin.from('fixtures').select('id', { count: 'exact', head: true }).eq('competition_id', competitionId)
    check(previewed === 0, 'a preview keeps no game', `${previewed} fixtures exist after a preview`)

    // Youngest first is the default. What that costs on four fields is said, not hidden.
    const orderNow = await page.$eval('[data-order]', (el) => el.dataset.order)
    const firstRows = await page.evaluate(() => [...(document.querySelector('[data-slot]')?.querySelectorAll('[data-game]') ?? [])].map((e) => e.dataset.gameDivision))
    const over = (await page.$('[data-does-not-fit]')) ? await page.$eval('[data-does-not-fit] p', (el) => el.textContent) : ''
    const span4 = await page.$eval('[data-preview] section p.text-sm', (el) => el.textContent)
    check(orderNow === 'youngest' && firstRows.includes('U8'), `the draw is youngest first by default — the U8s are in the 9:00 games (${firstRows.join(', ')})`, `order ${orderNow}, first games ${firstRows.join(', ')}`)
    youngestSays = over || 'fits'
    console.log(`  \x1b[2myoungest first on four fields: ${span4.trim()} — ${over || 'inside the finish'}\x1b[0m`)
    const byField = await page.$$eval('[data-game]', (els) => els.length)
    await snap('preview-by-field')

    // The organiser's other choice: the order that ends the day soonest. One tap, and one back.
    await tap('[data-order-chip="earliest"]', true)
    await page.waitForFunction(() => document.querySelector('[data-order]')?.dataset.order === 'earliest', { timeout: 60000 })
    const earliestSpan = await page.$eval('[data-preview] section p.text-sm', (el) => el.textContent)
    check(!(await page.$('[data-does-not-fit]')) && (await page.$$eval('[data-game]', (els) => els.length)) === 39, `"Earliest finish" is one tap and the same 39 games fit: ${earliestSpan.trim()}`, `earliest finish: ${earliestSpan.trim()}, still too long ${Boolean(await page.$('[data-does-not-fit]'))}`)
    earliestSays = earliestSpan.trim()
    await snap('preview-earliest')
    await tap('[data-order-chip="youngest"]', true)
    await page.waitForFunction(() => document.querySelector('[data-order]')?.dataset.order === 'youngest', { timeout: 60000 })

    await tap('[data-view="team"]', true)
    await page.select('[data-team-pick]', rovers.id)
    did(true)
    await page.waitForFunction(() => document.querySelectorAll('[data-game]').length > 0 && document.querySelectorAll('[data-game]').length < 10)
    const mine = await page.$$eval('[data-game]', (els) => els.map((e) => e.innerText.replace(/\n/g, ' ')))
    check(byField === 39 && mine.length === 3 && mine.every((g) => g.includes('Rovers')), `the preview reads by field (39 games) and by team (Rovers: ${mine.length} group games)`, `by field ${byField}, Rovers ${JSON.stringify(mine)}`)
    await snap('preview-by-team')
    const publishButtons = await page.$$eval('button', (bs) => bs.filter((b) => /publish/i.test(b.textContent)).length)
    check(publishButtons === 1, 'one Publish button')

    // ------------------------------------------------------------ publish
    await tap('[data-publish]')
    await page.waitForSelector('[data-published]', { timeout: 60000 })
    const elapsed = Date.now() - started
    const landed = await page.evaluate(() => location.pathname + location.search)
    await page.waitForSelector('[data-share-cards]', { timeout: 30000 })
    check(landed === `/competitions/${competitionId}/share?published=1` && Boolean(await page.$('[data-open-tournament]')),
      'Publish lands on "Published" with the links — the first time they are shown — and the way on', `landed on ${landed}`)
    check((await page.evaluate((k) => localStorage.getItem(k), `squadroom.tournament-draft.${person.org}`)) === null, 'the draft is cleared once published')
    console.log(`  \x1b[2m${person_actions} interactions a person makes (taps, pastes, one typed address); ${all_actions} with the suite's extra checks; the script took ${(elapsed / 1000).toFixed(1)} s\x1b[0m`)
    check(person_actions <= 40, `${person_actions} interactions — comfortably under three minutes for a person`, `${person_actions} interactions is more than the 40 the brief allows`)
    results.push({ who: person.who, person_actions, all_actions, seconds: elapsed / 1000 })

    // ------------------------------------------------- the links, after Publish
    const { data: live } = await admin.from('competitions').select('public_slug, published_at').eq('id', competitionId).single()
    check(live.public_slug === slug && Boolean(live.published_at), `Publish made the public address /c/${live.public_slug}`, `after Publish: ${JSON.stringify(live)}`)
    const divisionOrder = await page.$$eval('[data-share-division]', (els) => els.map((e) => e.dataset.shareDivision))
    check(divisionOrder.join(', ') === 'U8, U10, U12', 'a card per division, youngest first', `share cards: ${divisionOrder.join(', ')}`)
    await snap('published')
    await page.evaluate(() => { const b = document.querySelector('[data-share-division="U10"] button[aria-expanded="false"]'); if (b) b.click() })
    await page.waitForSelector('[data-share-division="U10"] [data-share-team]')
    // Joey's sentence, written out here rather than built by the app's own helper.
    const expected = `Rovers is in the U10s, Group ${rovers.group_label} at ${name}, ${day.label}. Tap to see your games and add your team: ${link}`
    const shown = await page.$eval('[data-share-division="U10"] [data-share-team="Rovers"]', (el) => el.dataset.shareText)
    check(shown === expected, `the text for a team is Joey's sentence exactly: "${shown}"`, `share text\n      got      ${shown}\n      expected ${expected}`)
    await snap('share')
    // Share, where the phone has no share sheet of its own: WhatsApp, a text, an email. (Chrome on a Mac
    // has one, which a headless run can neither see nor close — so it is taken away for this tap.)
    await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }))
    await page.evaluate(() => document.querySelector('[data-share-division="U10"] [data-share-team="Rovers"] button[aria-label^="Share"]').click())
    await page.waitForSelector('[data-sharing-text]', { timeout: 10000 })
    const ways = await page.$$eval('a[href^="https://wa.me/"], a[href^="sms:"], a[href^="mailto:"]', (as) => as.map((a) => a.getAttribute('href')))
    const sent = await page.$eval('[data-sharing-text]', (el) => el.textContent)
    check(ways.length === 3 && sent === expected && ways[0] === `https://wa.me/?text=${encodeURIComponent(expected)}`, 'Share offers WhatsApp, a text and an email, each carrying the sentence', `share sheet: ${ways.length} links, text "${sent}"`)
    await snap('share-send')
    await page.keyboard.press('Escape')
    await page.waitForSelector('[data-sharing-text]', { hidden: true })
    await page.evaluate(() => document.querySelector('[data-share-division="U10"] [data-qr]').click())
    await page.waitForSelector('[data-qr-code] svg', { timeout: 10000 })
    ok('a QR code of the division link is drawn on the phone')
    await snap('share-qr')
    await page.keyboard.press('Escape')
    await page.waitForSelector('[data-qr-code]', { hidden: true })
    check(errors.length === 0, 'no script error on any step', `page errors: ${errors.join(' | ')}`)

    // ------------------------------------------------- what was published
    const { data: entries } = await admin.from('competition_entries').select('id, display_name, division, group_label').eq('competition_id', competitionId)
    const { data: games } = await admin.from('fixtures').select('id, division, stage, round, group_label, home_entry_id, away_entry_id, home_source, away_source, starts_at, duration_mins, field_label, venue_label').eq('competition_id', competitionId)
    check(entries.length === 24 && games.length === 39, '24 teams and 39 games are in the database', `${entries.length} teams, ${games.length} games`)
    const without = entries.filter((e) => !games.some((g) => g.home_entry_id === e.id || g.away_entry_id === e.id))
    check(without.length === 0, 'every team has games', `no games for ${without.map((e) => e.display_name).join(', ')}`)
    const span = (g) => [new Date(g.starts_at).getTime(), new Date(g.starts_at).getTime() + g.duration_mins * 60000]
    const overlap = (a, b) => span(a)[0] < span(b)[1] && span(b)[0] < span(a)[1]
    let teamClash = 0
    let fieldClash = 0
    for (let i = 0; i < games.length; i++) {
      for (let j = i + 1; j < games.length; j++) {
        if (!overlap(games[i], games[j])) continue
        if (games[i].field_label === games[j].field_label) fieldClash += 1
        const a = [games[i].home_entry_id, games[i].away_entry_id].filter(Boolean)
        if (a.some((t) => t === games[j].home_entry_id || t === games[j].away_entry_id)) teamClash += 1
      }
    }
    check(teamClash === 0, 'no team plays two games at once', `${teamClash} team clashes`)
    check(fieldClash === 0, 'no field holds two games at once', `${fieldClash} field clashes`)
    const fieldsUsed = [...new Set(games.map((g) => g.field_label))].sort()
    check(fieldsUsed.join(', ') === 'Field 1, Field 2, Field 3, Field 4' && games.every((g) => g.venue_label === venueName), `on four fields at ${venueName}`, `fields ${fieldsUsed.join(', ')}`)
    for (const division of Object.keys(TEAMS)) {
      const groups = {}
      for (const e of entries.filter((x) => x.division === division)) groups[e.group_label ?? ''] = (groups[e.group_label ?? ''] ?? 0) + 1
      const n = Object.values(groups)
      const finals = games.filter((g) => g.division === division && g.stage === 'final')
      const rounds = finals.map((g) => g.round).sort().join(', ')
      check(Math.max(...n) - Math.min(...n) <= 1 && rounds === 'Final, Semi-final 1, Semi-final 2' && finals.every((g) => g.home_source && g.away_source),
        `${division}: groups of ${n.join('/')}, then two semi-finals and a final`, `${division}: groups ${n.join('/')}, finals "${rounds}"`)
    }
    const local = (iso) => new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', hour: '2-digit', minute: '2-digit', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(iso)).reduce((o, p) => ({ ...o, [p.type]: p.value }), {})
    const hm = (ms) => { const p = local(new Date(ms).toISOString()); return `${p.hour}:${p.minute}` }
    const firstAt = local(games.map((g) => g.starts_at).sort()[0])
    const lastEnd = hm(Math.max(...games.map((g) => span(g)[1])))
    check(`${firstAt.year}-${firstAt.month}-${firstAt.day} ${firstAt.hour}:${firstAt.minute}` === `${day.key} 09:00`, 'the first kick-off is 9:00 on the day', `first ${JSON.stringify(firstAt)}`)

    // Youngest first, in the times that were kept: each age group kicks off, finishes its
    // groups and plays its final no later than the next one up — and the U8s have the 9:00.
    const when = (division, pick) => pick(games.filter((g) => g.division === division))
    const firstKick = (d) => when(d, (gs) => Math.min(...gs.map((g) => span(g)[0])))
    const lastGroup = (d) => when(d, (gs) => Math.max(...gs.filter((g) => g.stage === 'group').map((g) => span(g)[0])))
    const finalAt = (d) => when(d, (gs) => span(gs.find((g) => g.round === 'Final'))[0])
    const ages = Object.keys(TEAMS)
    const rising = (f, strict) => ages.every((d, i) => i === 0 || (strict ? f(ages[i - 1]) < f(d) : f(ages[i - 1]) <= f(d)))
    const told = ages.map((d) => `${d} ${hm(firstKick(d))}–${hm(lastGroup(d))}, final ${hm(finalAt(d))}`).join(' · ')
    check(hm(firstKick('U8')) === '09:00' && rising(firstKick, false) && rising(lastGroup, true) && rising(finalAt, true),
      `youngest first in the drawn times — ${told}`, `not youngest first: ${told}`)
    // Game lengths are as they were, and what the day costs with the youngest first is said as it is.
    const lengths = ages.map((d) => `${d} ${[...new Set(games.filter((g) => g.division === d).map((g) => g.duration_mins))].join('/')}`).join(', ')
    check(lengths === 'U8 20, U10 25, U12 25', `game lengths are unchanged: ${lengths} minutes`, `game lengths: ${lengths}`)
    const overBy = Math.max(0, (Math.max(...games.map((g) => span(g)[1])) - new Date(games.map((g) => g.starts_at).sort()[0]).getTime()) / 60000 - 360)
    check(youngestSays === (overBy > 0 ? `The games run ${overBy} minutes past 3:00 pm.` : 'fits'),
      `the last whistle is ${lastEnd}${overBy > 0 ? ` — ${overBy} minutes past the 3:00 finish, exactly as the preview said before Publish` : ', inside the finish'}`,
      `the last whistle is ${lastEnd} but the preview said "${youngestSays}"`)
    finish.push({ who: person.who, lastEnd, overBy, earliest: earliestSays })
    const { data: venue } = await admin.from('venues').select('id, address').eq('academy_id', person.org).eq('name', venueName).maybeSingle()
    const { count: pitches } = await admin.from('pitches').select('id', { count: 'exact', head: true }).eq('venue_id', venue?.id ?? '00000000-0000-0000-0000-000000000000')
    check(Boolean(venue) && pitches === 4, 'the venue is saved for next time with its four fields', `venue ${JSON.stringify(venue)}, ${pitches} pitches`)
    const { data: centre } = await anon.rpc('public_match_centre', { p_slug: slug })
    const { data: teamLink } = await anon.rpc('public_team_link', { p_slug: slug })
    check(JSON.stringify(centre ?? '').includes('Semi-final 1') && teamLink?.team_links === true, 'after Publish the public read carries the draw, finals included, and the team links')
    // The page is cached for a minute outside dev, and this suite asked for the address before it existed.
    let after = 0
    let html = ''
    for (const end = Date.now() + 80000; Date.now() < end; await sleep(4000)) {
      const res = await fetch(link, { cache: 'no-store' })
      after = res.status
      html = await res.text()
      if (html.includes(name)) break
    }
    check(after === 200 && html.includes('U10') && html.includes(name), 'and the shared link opens the public page with the tournament and its U10s', `the link answered ${after}, names it ${html.includes(name)}`)
    const { error: again } = await signed.client.rpc('tournament_wizard', { p_draft: { competition_id: competitionId, organiser_id: person.org, name, days: [{ date: day.key, start: '09:00', finish: '15:00' }], divisions: [] }, p_action: 'save' })
    check(Boolean(again) && /published/i.test(again.message), 'a published tournament is not rewritten by the wizard', `a save after publishing: ${again?.message ?? 'allowed'}`)
  } catch (e) {
    bad(`stopped: ${e.message}`)
    if (SHOTS) await page.screenshot({ path: `.shots/simple/tournament-stopped-${index + 1}.png`, fullPage: true }).catch(() => null)
  } finally {
    await page.close()
  }
}

const results = []
const finish = []
try {
  // The classic form is what everyone else still gets.
  head('with the switch off')
  {
    const signed = await signInBoth(admin, PEOPLE[0].email)
    const page = await browser.newPage()
    await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 })
    await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(signed.session)).toString('base64'), domain: 'localhost', path: '/' })
    await page.goto(`${BASE}/competitions/new`, { waitUntil: 'networkidle2', timeout: 60000 })
    await page.evaluate(() => localStorage.setItem('squadroom.simple', 'off'))
    await page.reload({ waitUntil: 'networkidle2' })
    const body = await page.evaluate(() => document.body.innerText)
    check(body.includes('Create and invite clubs') && !(await page.$('[data-tournament-wizard]')), '/competitions/new is the form it always was')
    await page.evaluate(() => localStorage.setItem('squadroom.simple', 'on'))
    await page.reload({ waitUntil: 'networkidle2' })
    await page.waitForSelector('[data-league-instead]', { timeout: 45000 })
    await page.$eval('[data-league-instead]', (el) => el.scrollIntoView({ block: 'center' }))
    await page.click('[data-league-instead]')
    await page.waitForFunction(() => document.body.innerText.includes('Create and invite clubs'), { timeout: 15000 }).catch(() => null)
    check((await page.evaluate(() => document.body.innerText)).includes('Create and invite clubs'), 'in the lean app "League season instead" opens that same form')
    await page.close()
  }

  for (const [i, person] of PEOPLE.entries()) await run(person, i)

  // ------------------------------------------------------- the nightly tidy-up
  head('the nightly tidy-up (0331): unpublished drafts untouched for 14 days')
  {
    const organiser = await signInBoth(admin, PEOPLE[0].email)
    const draft = (label) => ({ organiser_id: PEOPLE[0].org, name: `${TAG} ${label}`, days: [{ date: day.key, start: '09:00', finish: '15:00' }],
      divisions: [{ name: 'U9', format: 'round_robin', game_mins: 20, groups: [['Reds', 'Blues', 'Greens']] }], venue: { name: `${TAG} Sweep Park` }, fields: 1 })
    const make = async (label, action) => {
      const { data, error } = await organiser.client.rpc('tournament_wizard', { p_draft: draft(label), p_action: action })
      if (error) bad(`could not make "${label}": ${error.message}`)
      return data?.competition_id ?? null
    }
    const old = await make('Draft 15 Days', 'save')
    const young = await make('Draft 13 Days', 'preview')
    const { data: published } = await admin.from('competitions').select('id').like('name', `${TAG} % Gala Day`).not('published_at', 'is', null)
    const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString()
    if (old && young) {
      await admin.from('competitions').update({ wizard_touched_at: daysAgo(15) }).eq('id', old)
      await admin.from('competitions').update({ wizard_touched_at: daysAgo(13) }).eq('id', young)
      // A published tournament is never a draft, however long ago the wizard touched it.
      for (const p of published ?? []) await admin.from('competitions').update({ wizard_touched_at: daysAgo(60) }).eq('id', p.id)
      if (!process.env.SUPABASE_ACCESS_TOKEN) {
        console.log('  no SUPABASE_ACCESS_TOKEN: the tidy-up cannot be asked from here (test-rls 343 proves it in the database)')
      } else {
        // The dry run first: exactly what tonight's run would remove. Anything in it that this suite did
        // not make is somebody's real draft — say so and remove nothing.
        const would = await runSql('select id, name from app_private.wizard_drafts_to_sweep()')
        const strangers = would.filter((r) => !r.name.includes(TAG))
        check(would.some((r) => r.id === old) && !would.some((r) => r.id === young) && !(published ?? []).some((p) => would.some((r) => r.id === p.id)),
          'the dry run lists the 15-day-old draft, and neither the 13-day-old one nor a published tournament', `the dry run: ${JSON.stringify(would)}`)
        if (strangers.length > 0) {
          bad(`the tidy-up would also remove ${strangers.length} draft(s) this suite did not make (${strangers.map((r) => r.name).join(', ')}) — not run`)
        } else {
          const [{ removed }] = await runSql('select app_private.sweep_wizard_drafts() as removed')
          const { data: left } = await admin.from('competitions').select('id').in('id', [old, young, ...(published ?? []).map((p) => p.id)])
          const { count: orphans } = await admin.from('competition_entries').select('id', { count: 'exact', head: true }).eq('competition_id', old)
          const { count: kept } = await admin.from('competition_entries').select('id', { count: 'exact', head: true }).eq('competition_id', young)
          const here = new Set((left ?? []).map((r) => r.id))
          check(removed === 1 && !here.has(old) && orphans === 0, 'the tidy-up removes the 15-day-old unpublished draft, its teams with it', `removed ${removed}; the old draft is ${here.has(old) ? 'still there' : 'gone'}, ${orphans} of its teams left`)
          check(here.has(young) && kept === 3, 'it leaves the 13-day-old draft and its three teams', `the 13-day-old draft is ${here.has(young) ? 'there' : 'GONE'} with ${kept} teams`)
          check((published ?? []).length === PEOPLE.length && (published ?? []).every((p) => here.has(p.id)), `and both published tournaments, though the wizard last touched them 60 days ago`, `published left: ${(published ?? []).filter((p) => here.has(p.id)).length} of ${(published ?? []).length}`)
        }
      }
    }
  }
} finally {
  await browser.close()
  head('leaving the demo as it was')
  const removed = await cleanup()
  const left = await cleanup()
  const { count: channels } = await admin.from('channels').select('id', { count: 'exact', head: true }).like('name', `${TAG}%`)
  check(left.comps === 0 && left.venues === 0 && (channels ?? 0) === 0, `removed ${removed.comps} tournaments (their teams, games and rooms with them) and ${removed.venues} venues; nothing tagged ${TAG} is left`, `left behind: ${JSON.stringify(left)}, ${channels} channels`)
}

console.log('')
for (const r of results) console.log(`  ${r.who}: ${r.person_actions} interactions for a person (${r.all_actions} driven), ${r.seconds.toFixed(1)} s by script`)
for (const f of finish) console.log(`  ${f.who}: youngest first on four fields the last whistle is ${f.lastEnd}${f.overBy > 0 ? ` (${f.overBy} minutes past 3:00)` : ''}; with "Earliest finish" the day reads ${f.earliest}`)
console.log(process.exitCode ? `\n\x1b[31m  failed\x1b[0m (${passed} passed)` : `\n\x1b[32m  all ${passed} checks pass\x1b[0m`)
