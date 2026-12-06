// Run: node --env-file=.env.local scripts/test-simple-home.mjs
//   (needs the app running — npm run dev, or npm run serve:test)
//
// The simplicity rebuild, Part 1.3 and 1.4 (Joey, 30 Nov 2026): the lean Home.
//
//   · at most three blocks, about one phone screen, at most one banner;
//   · owner: registrations waiting (approve in place), teams (+ Add team),
//     next fixtures;
//   · coach: ONE card — the next game or training, who is coming, take
//     attendance, post to team;
//   · parent: each child's next game or training with Going / Out, then
//     "To do" only when something is owed or needs signing;
//   · organiser: this weekend's games, results to enter, teams entered;
//   · no "Needs you" list, no checklist, no tiles; every button's label is
//     one to three words;
//   · with the switch off, Home is the one that is live today.
//
// A real browser at 375px, signed in as each of the four. Everything it
// touches is put back: the parent's answer is restored to what it was, and
// the one row it makes (a family asking to join, tagged) is removed.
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
// The lean defaults are what this suite looks at: the bare club, nothing added.
const putBack = await bare(admin)

const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => {
  console.log(`  \x1b[31m✗\x1b[0m ${m}`)
  process.exitCode = 1
}
const check = (pass, yes, no) => (pass ? ok(yes) : bad(no ?? yes))
const head = (m) => console.log(`\n${m}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const DEMO_ACADEMY = '00000000-0000-0000-0000-0000000a0001'
const U8 = '00000000-0000-0000-0000-0000000d0008' // the Demo Academy's U8 SPL, coached by Marcus (a demo account)
const TAG = 'ZZ-simple-home'
const SCREEN = 812

const PEOPLE = {
  owner: { email: 'head@squadroom-demo.test', kind: 'owner', titles: ['registrations', 'teams', 'next fixtures'], blocks: ['registrations', 'teams', 'fixtures'] },
  coach: { email: 'iw.coach@squadroom-demo.test', kind: 'coach', titles: ['next training', 'next game'], any: true, blocks: ['next'] },
  parent: { email: 'iw.parent@squadroom-demo.test', kind: 'parent', titles: ['coming up', 'to do'], blocks: ['next', 'todo'] },
  organiser: { email: 'organiser@squadroom-demo.test', kind: 'organiser', titles: ['this weekend', 'results to enter', 'teams entered'], blocks: ['weekend', 'results', 'teams'] },
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })

async function pageFor(email) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport({ width: 375, height: SCREEN, deviceScaleFactor: 1 })
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
  const signed = await signInBoth(admin, email)
  if (!signed) {
    console.log("  could not sign in — the project's auth rate limit, not a failure")
    process.exit(2)
  }
  await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(signed.session)).toString('base64'), domain: new URL(BASE).hostname, path: '/' })
  return { ctx, page, signed }
}
const go = async (page, path) => {
  await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 60000 }).catch(() => null)
  await sleep(600)
}
const lean = async (page) => {
  await go(page, '/?simple=on')
  await page.waitForSelector('[data-simple-home]', { timeout: 45000 }).catch(() => null)
  await page.waitForSelector('[data-home-block]', { timeout: 20000 }).catch(() => null)
  await sleep(500)
}
/** Centre it, then click: a click at the bottom edge lands on the tab bar. */
const tap = (page, selector) => page.$eval(selector, (el) => { el.scrollIntoView({ block: 'center' }); el.click() })
const waitFor = async (fn, ms = 8000) => {
  const until = Date.now() + ms
  while (Date.now() < until) {
    const v = await fn()
    if (v) return v
    await sleep(200)
  }
  return fn()
}

/** What the lean Home is made of, as a person sees it. */
const read = (page) => page.evaluate(() => {
  const home = document.querySelector('[data-simple-home]')
  const bar = document.querySelector('[data-app-bar]')
  const screen = bar?.nextElementSibling
  const tabs = document.querySelector('nav[data-tabs]')
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
  const words = (s) => s.trim().split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w))
  // Every button, and every link dressed as one. A squad's or a club's own
  // name on a chip is their word, not a label of ours.
  const buttons = [...(home?.querySelectorAll('button, a[class*="rounded-xl"], a[class*="rounded-full"]') ?? [])]
    .filter((el) => visible(el) && !el.matches('[data-home-squad], [data-switch], [data-home-team]'))
    .map((el) => el.innerText.replace(/\s+/g, ' ').trim())
  return {
    kind: home?.getAttribute('data-simple-home') ?? null,
    blocks: [...document.querySelectorAll('[data-home-block]')].map((b) => b.getAttribute('data-home-block')),
    titles: [...document.querySelectorAll('[data-home-block] h2')].map((h) => h.childNodes[0]?.textContent?.trim().toLowerCase() ?? ''),
    banners: document.querySelectorAll('[data-home-banner]').length,
    height: (bar?.offsetHeight ?? 0) + (screen?.scrollHeight ?? 0) + (tabs?.offsetHeight ?? 0),
    wide: document.documentElement.scrollWidth,
    needsYou: document.querySelector('[data-needs-you]') !== null || /needs you/i.test(document.body.innerText),
    oldParts: document.querySelectorAll('[data-job], [data-setup-card], [data-announcement], [data-edit-home], [data-hats]').length,
    buttons,
    long: buttons.filter((b) => words(b).length > 3 || words(b).length === 0),
    // X-10: every control can be read aloud and hit with a thumb.
    unnamed: [...(home?.querySelectorAll('a, button, input, select, textarea') ?? [])].filter((el) => visible(el) && !(el.getAttribute('aria-label') || el.innerText || '').trim()).length,
    tiny: [...(home?.querySelectorAll('a, button') ?? [])].filter(visible).map((el) => { const r = el.getBoundingClientRect(); const pad = parseFloat(getComputedStyle(el).paddingTop) + parseFloat(getComputedStyle(el).paddingBottom); return { t: el.innerText.trim().slice(0, 20), h: Math.round(r.height), w: Math.round(r.width), pad } }).filter((x) => x.h < 24 || x.w < 24).map((x) => `${x.t} ${x.w}×${x.h}`),
    text: document.body.innerText,
  }
})

const heights = {}

async function common(role, page) {
  const p = PEOPLE[role]
  const r = await read(page)
  check(r.kind === p.kind, `the lean Home is the ${p.kind}'s`, `the lean Home is "${r.kind}", expected ${p.kind}`)
  check(r.blocks.length >= 1 && r.blocks.length <= 3, `${r.blocks.length} block${r.blocks.length === 1 ? '' : 's'}: ${r.blocks.join(', ')}`, `${r.blocks.length} blocks: ${r.blocks.join(', ')}`)
  check(JSON.stringify(r.blocks) === JSON.stringify(p.blocks), 'the blocks are the brief\'s, in its order', `blocks ${r.blocks.join(', ')}, expected ${p.blocks.join(', ')}`)
  const titled = p.any ? p.titles.some((t) => r.titles.includes(t)) : p.titles.every((t) => r.titles.some((x) => x.startsWith(t)))
  check(titled, `titled: ${r.titles.join(' · ')}`, `titles ${r.titles.join(' · ')}, expected ${p.titles.join(' · ')}`)
  check(r.banners <= 1, `${r.banners} banner${r.banners === 1 ? '' : 's'} (one at most)`, `${r.banners} banners`)
  heights[role] = r.height
  check(r.height <= SCREEN * 1.5, `the page is ${r.height}px tall (a screen is ${SCREEN}; the limit a screen and a half)`, `the page is ${r.height}px tall — more than a screen and a half`)
  check(r.wide <= 375, 'nothing is wider than the phone', `the page is ${r.wide}px wide`)
  check(!r.needsYou, 'no "Needs you" list')
  check(r.oldParts === 0, 'no tiles, checklist, announcement, editor or strip of chips', `${r.oldParts} parts of the old Home are showing`)
  check(r.long.length === 0, `every button is one to three words (${r.buttons.length}: ${[...new Set(r.buttons)].join(' · ')})`, `longer than three words: ${r.long.join(' | ')}`)
  check(r.unnamed === 0 && r.tiny.length === 0, 'every control has a name and a thumb can hit it', `${r.unnamed} unnamed, tiny: ${r.tiny.join(' | ')}`)
  return r
}

let madeJoin = null
let rsvpBefore = null
let rsvpKey = null

try {
  // ------------------------------------------------------------------ owner
  head('owner — registrations waiting, teams, next fixtures')
  {
    // A family asking to join, made to be first in the queue, so the row
    // with Approve on it is there to tap.
    // Through a squad that has a demo coach: the "someone wants to join"
    // notice then goes to that coach alone (0283) — never to a real owner's
    // phone — and is taken back out of the queue at once.
    const { data: coached } = await admin.from('team_members').select('team_id').eq('academy_id', DEMO_ACADEMY).eq('team_id', U8).eq('role', 'coach').limit(1)
    if (!coached?.length) bad('the U8 squad has no coach on file: the join request would notify the owners')
    const { data: made, error } = coached?.length
      ? await admin.from('join_requests').insert({
          academy_id: DEMO_ACADEMY, team_id: U8, full_name: `${TAG} Family`, children_names: ['Test Child'], secret_hash: `${TAG}-${Date.now()}`, created_at: '2020-01-01T00:00:00Z',
        }).select('id').single()
      : { data: null, error: null }
    if (error) bad(`could not make the join request: ${error.message}`)
    if (made?.id) await admin.from('notification_queue').delete().like('dedupe_key', `join_request:${made.id}:%`)
    madeJoin = made?.id ?? null

    const { ctx, page } = await pageFor(PEOPLE.owner.email)
    await lean(page)
    const r = await common('owner', page)
    const waiting = await page.$eval('[data-home-waiting]', (el) => Number(el.getAttribute('data-home-waiting'))).catch(() => 0)
    const rows = await page.$$eval('[data-home-waiting-row]', (els) => els.length)
    check(waiting >= 1 && rows >= 1 && rows <= 3, `${waiting} waiting, the first ${rows} named`, `${waiting} waiting, ${rows} rows`)
    check(r.text.includes(`${TAG} Family`), 'the family asking to join is on Home, by name')
    check((await page.$(`[data-home-approve="${madeJoin}"]`)) !== null, 'with Approve on its row: one tap, in place')

    // Approve in place, optimistic — and the row comes back with a sentence
    // when the club's answer is no. The request is withdrawn first, so the
    // tap is refused and nobody is made a member of the demo.
    await admin.from('join_requests').delete().eq('id', madeJoin)
    await tap(page, `[data-home-approve="${madeJoin}"]`)
    const back = await waitFor(() => page.evaluate(() => document.querySelector('[data-home-block="registrations"] [role="alert"]')?.textContent ?? null))
    check(Boolean(back) && back.includes(`${TAG} Family`), `a refused approval puts the row back and says why: "${(back ?? '').slice(0, 80)}"`, 'a refused approval said nothing')
    check((await page.$(`[data-home-approve="${madeJoin}"]`)) !== null, 'the row is back')

    const otherRow = await page.$eval('a[data-home-waiting-row]', (a) => a.getAttribute('href')).catch(() => null)
    check(otherRow === null || /^\/admin\/(programs\/|registrations|requests)/.test(otherRow), `a registration's row opens where it is decided (${otherRow ?? 'none waiting'})`)

    check((await page.$$('[data-home-team]')).length >= 1, 'the teams are named')
    await tap(page, '[data-home-block="teams"] [data-add-team]')
    const form = await waitFor(() => page.evaluate(() => /add a team/i.test(document.body.innerText)))
    check(form, '"+ Add team" opens the form')
    await page.keyboard.press('Escape')

    const fixtures = await page.$$eval('[data-home-fixture]', (els) => els.map((e) => e.getAttribute('href')))
    check(fixtures.length >= 1 && fixtures.length <= 3 && fixtures.every((h) => /^\/calendar\//.test(h)), `the next ${fixtures.length} fixtures, each a tap from its page`, `fixtures: ${fixtures.join(', ')}`)

    // The switch off: the Home that is live today, untouched.
    await go(page, '/?simple=off')
    await page.waitForSelector('[data-job]', { timeout: 45000 }).catch(() => null)
    const old = await page.evaluate(() => ({ tiles: document.querySelectorAll('[data-job]').length, lean: document.querySelector('[data-simple-home]') !== null }))
    check(old.tiles === 3 && !old.lean, 'with the switch off, Home is today\'s: three job tiles, no lean Home', `switch off: ${old.tiles} tiles, lean ${old.lean}`)
    await ctx.close()
  }

  // ------------------------------------------------------------------ coach
  head('coach — one card: the next session, who is coming, attendance, post')
  {
    const { ctx, page } = await pageFor(PEOPLE.coach.email)
    await lean(page)
    await common('coach', page)
    check((await page.$$('[data-home-next]')).length === 1, 'ONE card')
    const counts = await page.$$eval('[data-home-count]', (els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()))
    check(counts.length === 3 && /going/.test(counts[0]) && /out/.test(counts[1]) && /not answered/.test(counts[2]), `who is coming: ${counts.join(' · ')}`, `counts: ${counts.join(' · ')}`)
    await tap(page, '[data-home-count="none"]')
    const names = await waitFor(() => page.evaluate(() => document.querySelector('[data-home-names]')?.innerText ?? null))
    check(Boolean(names) && /who.s coming/i.test(names) && names.split(',').length >= 2, 'a tap on a count shows the names', `names sheet: ${(names ?? 'none').slice(0, 80)}`)
    await page.keyboard.press('Escape')
    await sleep(300)
    const attendance = await page.$eval('[data-home-attendance]', (a) => a.getAttribute('href')).catch(() => null)
    const post = await page.$eval('[data-home-post]', (a) => a.getAttribute('href')).catch(() => null)
    check(/^\/calendar\//.test(attendance ?? ''), '"Take attendance" opens the session')
    check(/^\/chat\//.test(post ?? ''), '"Post to team" opens the team chat')
    await tap(page, '[data-home-post]')
    const composer = await page.waitForSelector('textarea', { timeout: 30000 }).catch(() => null)
    check(composer !== null, 'and the composer is there: two taps to post')
    await ctx.close()
  }

  // ----------------------------------------------------------------- parent
  head('parent — each child\'s next session with Going / Out, then To do')
  {
    const { ctx, page, signed } = await pageFor(PEOPLE.parent.email)
    await lean(page)
    const r = await common('parent', page)
    const kids = await page.$$eval('[data-home-kid]', (els) => els.map((e) => ({ id: e.getAttribute('data-home-kid'), event: e.closest('[data-home-event]').getAttribute('data-home-event'), buttons: [...e.querySelectorAll('button')].map((b) => b.innerText.trim()) })))
    check(kids.length >= 2, `${kids.length} children, each with their next session`, `${kids.length} children on Home`)
    check(kids.every((k) => JSON.stringify(k.buttons) === JSON.stringify(['Going', 'Out'])), 'Going / Out on each — two answers, not three')
    check(/pay \d+ fee/i.test(r.text), '"To do" says what is owed')

    // Going: at once on the screen, and in the database. Then put back.
    const kid = kids[0]
    const me = signed.session.user.id
    rsvpKey = { event_id: kid.event, profile_id: me, player_id: kid.id }
    const { data: before } = await admin.from('event_rsvps').select('*').match(rsvpKey).maybeSingle()
    rsvpBefore = before ?? null
    const target = before?.status === 'yes' ? null : 'yes'
    if (target) {
      const t0 = Date.now()
      await tap(page, `[data-home-kid="${kid.id}"] button[data-v="yes"]`)
      const pressed = await waitFor(() => page.$eval(`[data-home-kid="${kid.id}"] button[data-v="yes"]`, (b) => b.getAttribute('aria-pressed') === 'true'), 3000)
      check(pressed, `Going paints at once (${Date.now() - t0} ms with the poll)`, 'Going did not paint')
      const saved = await waitFor(async () => (await admin.from('event_rsvps').select('status').match(rsvpKey).maybeSingle()).data?.status === 'yes')
      check(saved, 'and is saved: the answer is in the database')
    } else {
      ok('already Going — the button shows it')
      check(await page.$eval(`[data-home-kid="${kid.id}"] button[data-v="yes"]`, (b) => b.getAttribute('aria-pressed') === 'true'), 'Going is pressed')
    }
    // Out asks why first (the database wants a reason); backing out writes nothing.
    await tap(page, `[data-home-kid="${kid.id}"] button[data-v="no"]`)
    const why = await waitFor(() => page.evaluate(() => /why can.t/i.test(document.body.innerText)))
    check(why, 'Out asks why, in place')
    await page.keyboard.press('Escape')
    await sleep(300)
    const still = (await admin.from('event_rsvps').select('status').match(rsvpKey).maybeSingle()).data?.status
    check(still !== 'no', 'and backing out of it saves nothing')
    await ctx.close()
  }

  // -------------------------------------------------------------- organiser
  head('organiser — this weekend, results to enter, teams entered')
  {
    const { ctx, page } = await pageFor(PEOPLE.organiser.email)
    await lean(page)
    await common('organiser', page)
    const games = await page.$$eval('[data-home-game]', (els) => els.map((e) => e.getAttribute('href')))
    check(games.length >= 1 && games.length <= 3 && games.every((h) => /^\/competitions\/[^/]+\/match\//.test(h)), `this weekend: the first ${games.length} games, each a tap from its page`, `games: ${games.join(', ')}`)
    const results = await page.$$('[data-home-enter]')
    check(results.length >= 1, `${results.length} results to enter on Home`)
    await tap(page, '[data-home-enter]')
    const form = await page.waitForSelector('[data-result-form]', { timeout: 8000 }).catch(() => null)
    check(form !== null, 'a tap opens the score entry: two numbers and Save')
    await page.keyboard.press('Escape')
    await sleep(300)
    const divisions = await page.$$eval('[data-home-division]', (els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()))
    check(divisions.length >= 1 && divisions.every((d) => /\d+ teams?/.test(d)), `teams entered, by division: ${divisions.join(' · ')}`, `divisions: ${divisions.join(' · ')}`)
    await tap(page, '[data-home-enter-team]')
    const enter = await waitFor(() => page.evaluate(() => /enter a team/i.test(document.querySelector('[class*="rounded-t-2xl"]')?.innerText ?? '')))
    check(enter, '"+ Enter a team" opens the league\'s form')
    await page.keyboard.press('Escape')
    await ctx.close()
  }

  // ----------------------------------------------------------- several hats
  head('several hats — one small control, and the tabs follow')
  {
    const { ctx, page } = await pageFor('iw.treasurer@squadroom-demo.test')
    await lean(page)
    const before = await read(page)
    check(before.kind === 'owner' && before.blocks.length <= 3 && !before.blocks.includes('registrations'), `a Treasurer's Home: ${before.blocks.join(', ')} — no registrations, which are not theirs`, `a Treasurer sees ${before.blocks.join(', ')}`)
    check(!/add team/i.test(before.text), '"+ Add team" is hidden, not greyed out')
    check((await page.$$('[data-home-switch]')).length === 1, 'one control for the hats')
    await tap(page, '[data-home-switch]')
    await page.waitForSelector('[data-hat="parent"]', { timeout: 8000 }).catch(() => null)
    await tap(page, '[data-hat="parent"]')
    const worn = await waitFor(() => page.evaluate(() => document.querySelector('[data-simple-home]')?.getAttribute('data-simple-home') === 'parent'))
    check(worn, "a tap wears the parent's hat: the parent's Home")
    const tabs = await waitFor(() => page.evaluate(() => {
      const t = [...document.querySelectorAll('nav[data-tabs] a')].map((a) => a.innerText.trim().split('\n')[0])
      return t.length === 3 ? t.join(' · ') : null
    }))
    check(Boolean(tabs), `and the tabs follow: ${tabs}`, 'the tabs did not follow the hat')
    await ctx.close()
  }

  head('one phone screen')
  console.log(`  ${Object.entries(heights).map(([k, v]) => `${k} ${v}px`).join(' · ')} (a screen is ${SCREEN}px)`)
} finally {
  // The demo, as it was found.
  await putBack()
  if (madeJoin) await admin.from('join_requests').delete().eq('id', madeJoin)
  await admin.from('join_requests').delete().like('full_name', `${TAG}%`)
  if (rsvpKey) {
    if (rsvpBefore) await admin.from('event_rsvps').upsert(rsvpBefore, { onConflict: 'event_id,profile_id,player_id' })
    else await admin.from('event_rsvps').delete().match(rsvpKey)
    const { data: after } = await admin.from('event_rsvps').select('status, note').match(rsvpKey).maybeSingle()
    const same = rsvpBefore ? after?.status === rsvpBefore.status && (after?.note ?? null) === (rsvpBefore.note ?? null) : !after
    check(same, 'the parent\'s answer is put back as it was found')
  }
  await browser.close()
}

console.log(process.exitCode ? '\n  \x1b[31mthe lean Home is not as briefed\x1b[0m\n' : '\n  \x1b[32mthe lean Home: three blocks, one screen, for each of the four\x1b[0m\n')
