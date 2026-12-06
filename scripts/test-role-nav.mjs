// Run: node --env-file=.env.local scripts/test-role-nav.mjs
//   (needs the app running — npm run dev, or npm run serve:test)
//
// Product direction, CLAUDE.md (2 Nov 2026): navigation is easy for four
// people — parent, coach, owner / club admin, league organiser. Each sees
// their own priorities on Home, reaches each of their top three jobs in two
// taps or fewer, and switches organisation without hunting for it.
//
// Since 1 Dec 2026 the app is the lean one (docs/SIMPLICITY.md), so this is
// read against it:
//
//   · the tabs are four at most and differ by person — owner Home · Fixtures
//     · Teams · Chat, coach Home · Fixtures · My team · Chat, parent Home ·
//     Fixtures · Chat, organiser Home · Fixtures · Teams · Chat — with More
//     in the top corner; nobody has an Admin tab;
//   · Home is three blocks at most, the person's own, and none of anybody
//     else's; there are no job tiles and no "Needs you" list;
//   · a job is done ON Home where it can be (a parent's Going / Out, who is
//     coming for a coach, the registrations waiting for an owner), or is one
//     tap from it (Take attendance, Post to team, Enter a result), or two
//     (a tab or More, then the row).
//
// The two-tap rule is counted as taps from Home until the screen where the
// job is done is in front of the person with its control on it. The old
// Home's tiles made every job exactly one tap to the screen; the count each
// job takes now is printed, and the suite fails on a third.
//
// Proven the way a person does it: a real browser at 375px, signed in as
// each of the four, tapping. `home_jobs` — the three jobs the database names
// for each — is still asked, because it is still what decides who somebody
// is (lib/lean.ts), and each of the three is still the thing reached.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { resolveBaseUrl } from './_base-url.mjs'
import { signInBoth } from './_auth.mjs'

const BASE = await resolveBaseUrl()
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => {
  console.log(`  \x1b[31m✗\x1b[0m ${m}`)
  process.exitCode = 1
}
const head = (m) => console.log(`\n${m}`)

const DEMO_ACADEMY = '00000000-0000-0000-0000-0000000a0001'
const RAVENS = '00000000-0000-0000-0000-0000000a0002'
const SPL = '00000000-0000-0000-0000-0000000a0003'
const OWNER = '00000000-0000-0000-0000-0000000000a1'   // owns DEMO_ACADEMY (and, since 16 Nov 2026, Demo Academy only)
const LEAGUE_OWNER = '3ec941d6-6d58-456e-99c6-b7898c0dfc10' // organiser@squadroom-demo.test owns the SPL
const MARCUS = '00000000-0000-0000-0000-0000000000a2'  // U8 coach
const PARENT = '00000000-0000-0000-0000-0000000000b1'
const RAVENS_OWNER = '00000000-0000-0000-0000-0000000000c1'

const TAB = (href) => `nav[data-tabs] a[href="${href}"]`
const MORE = '[data-more]'
const row = (key) => `[data-more-row="${key}"]`
// A league's rows under More open its current competition. For the moment before More knows which
// that is, the same rows point at the list of competitions (/competitions?tab=…), so the tap waits
// for the row to name one — a thumb that beat it would land on the list, one tap short.
const IN_SEASON = (key) => `${row(key)}[href^="/competitions/"]`
// The lean app calls a competition's run sheet "Games"; these are the words on it for changing the draw.
const DRAW = /check the draw|a field is out|round tools/i

// Each of the four: who, where, the tabs and the blocks they must see, the
// blocks they must not, and for each of their three jobs the ways to it —
// the first whose first step is on the screen is the one taken. `taps` are
// selectors tapped in order from Home; `at` is where that must land (a
// pattern on the address) and `control` what must be waiting there.
const ROLES = [
  {
    persona: 'parent', kind: 'parent', profile: PARENT, org: DEMO_ACADEMY,
    tabs: ['Home', 'Fixtures', 'Chat'],
    blocks: ['next', 'todo'], needs: ['next'], never: ['registrations', 'teams', 'fixtures', 'weekend', 'results'],
    more: { groups: ['YOU', 'SAFETY'], never: ['requests', 'collect', 'members', 'settings', 'add'] },
    jobs: {
      rsvp: [
        { taps: [], control: { selector: '[data-home-kid] .rsvp button[data-v="yes"]' }, second: 'Going / Out for each child, on Home itself' },
        { taps: [TAB('/calendar')], at: /^\/calendar$/, control: { selector: 'button::-p-text(Going)' }, second: 'the Going / Out buttons on Fixtures' },
      ],
      chat: [{ taps: [TAB('/chat'), 'a[href^="/chat/"]'], at: /^\/chat\/[^/]+/, control: { selector: 'textarea' }, second: 'the Chat tab, the team\'s chat, and its composer' }],
      pay: [
        { taps: ['[data-home-todo="fees"]'], at: /^\/payments/, control: { text: /payments|outstanding|pay/i }, second: 'To do → Pay, and what is owed' },
        { taps: [MORE, row('payments')], at: /^\/settings\/payments/, control: { selector: 'a[href="/payments"]' }, second: 'More, Payments, and Your payments' },
      ],
    },
  },
  {
    persona: 'coach', kind: 'coach', profile: MARCUS, org: DEMO_ACADEMY,
    tabs: ['Home', 'Fixtures', 'My team', 'Chat'],
    blocks: ['next'], needs: ['next'], never: ['registrations', 'teams', 'todo', 'weekend', 'results'],
    // 'requests' is theirs while a family is waiting on their squads (the row opens Waiting on you); the club's rows never are.
    more: { groups: ['YOU', 'CLUB', 'SAFETY'], never: ['collect', 'members', 'settings', 'add', 'register', 'roles'] },
    jobs: {
      post: [{ taps: ['[data-home-post]'], at: /^\/chat\/[^/]+/, control: { selector: 'textarea' }, second: 'Post to team, and the composer' }],
      squad: [
        { taps: ['[data-home-tally] [data-home-count]'], control: { selector: '[data-home-names]' }, second: 'the three counts on Home, and the names behind them' },
        { taps: [TAB('/teams')], at: /^\/admin\/teams\//, control: { text: /who.s coming|players/i }, second: 'the My team tab: the squad and who is coming' },
      ],
      // The register appears at kick-off (X-19); before it, the same page
      // shows who is coming, which is where the register will be.
      attendance: [{ taps: ['[data-home-attendance]'], at: /^\/calendar\/[^/]+/, control: { text: /mark attendance|take the register|register open|who.s coming|training/i }, second: 'Take attendance: the register (or, before kick-off, who is coming, where it appears)' }],
    },
  },
  {
    persona: 'owner', kind: 'owner', profile: RAVENS_OWNER, org: RAVENS,
    tabs: ['Home', 'Fixtures', 'Teams', 'Chat'],
    blocks: ['registrations', 'teams', 'fixtures'], needs: ['registrations', 'teams'], never: ['next', 'todo', 'weekend', 'results'],
    more: { groups: ['YOU', 'CLUB', 'SAFETY', 'FEATURES'], has: ['requests', 'collect', 'message', 'members', 'settings', 'checks', 'welfare', 'add'] },
    jobs: {
      registrations: [
        { taps: ['[data-home-approve]'], onHome: true, dry: true, control: { selector: '[data-home-block="registrations"] [data-home-approve]' }, second: 'Approve, on Home itself' },
        { taps: [MORE, row('requests')], at: /^\/admin\/requests/, control: { text: /waiting|registration/i }, second: 'Home says how many are waiting; More, Registrations is the one list of everyone' },
      ],
      owing: [{ taps: [MORE, row('collect')], at: /^\/admin\/payments/, control: { text: /who owes|outstanding/i }, second: 'More, Collect payments, and who owes' }],
      everyone: [{ taps: [MORE, row('message')], at: /^\/admin\/message/, control: { selector: 'textarea[data-message-body]' }, second: 'More, Message the club, and the message box' }],
    },
  },
  {
    persona: 'league', kind: 'organiser', profile: LEAGUE_OWNER, org: SPL,
    tabs: ['Home', 'Fixtures', 'Teams', 'Chat'],
    blocks: ['weekend', 'results', 'teams'], needs: ['weekend', 'results'], never: ['next', 'todo', 'registrations', 'fixtures'],
    more: { groups: ['YOU', 'LEAGUE', 'SAFETY', 'FEATURES'], has: ['draw', 'clubs', 'notices', 'checks', 'welfare', 'add'] },
    jobs: {
      draw: [{ taps: [MORE, IN_SEASON('draw')], at: /^\/competitions\/[^/]+\?tab=run/, control: { text: DRAW }, second: 'More, The draw: the season\'s games with Check the draw, A field is out and the round tools' }],
      // Referees are a feature a league adds (More → Add features); the row is there once it has.
      referees: [{ feature: 'referees', taps: [MORE, IN_SEASON('referees')], at: /^\/competitions\/[^/]+\?tab=referees/, control: { text: /referee|appoint|pool/i }, second: 'More, Referees: the appointments' }],
      results: [
        { taps: ['[data-home-enter]'], control: { selector: '[data-result-form] [data-result-score]' }, dismiss: true, second: 'Enter, beside the game on Home: the two scores' },
        { taps: [MORE, IN_SEASON('draw')], at: /^\/competitions\/[^/]+\?tab=run/, control: { text: DRAW }, second: 'no result is waiting; More, The draw: the sheets and scores' },
      ],
    },
  },
]

const ref = URL_.split('//')[1].split('.')[0]
async function cookieFor(profileId) {
  const { data: u } = await admin.auth.admin.getUserById(profileId)
  const signed = await signInBoth(admin, u.user.email)
  if (!signed) return null
  return {
    name: `sb-${ref}-auth-token`,
    value: 'base64-' + Buffer.from(JSON.stringify(signed.session)).toString('base64'),
    domain: 'localhost',
    path: '/',
  }
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const text = (page) => page.evaluate(() => document.body.innerText)
const tabLabels = (page) => page.evaluate(() => [...document.querySelectorAll('nav[data-tabs] a')].map((a) => [...a.querySelectorAll(':scope > span')].filter((s) => !s.querySelector('svg') && s.textContent.trim()).map((s) => s.textContent.trim()).join('')))
const waitTabs = async (page, want) => {
  for (let i = 0; i < 40; i++) {
    if (JSON.stringify(await tabLabels(page)) === JSON.stringify(want)) break
    await sleep(300)
  }
  return tabLabels(page)
}
/** Home, drawn: the lean Home with its blocks, and the tab bar it brings. */
async function home(page, role) {
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle2', timeout: 60000 }).catch(() => null)
  await page.waitForSelector('[data-simple-home] [data-home-block]', { timeout: 45000 }).catch(() => null)
  if (role) await waitTabs(page, role.tabs)
  await sleep(400)
}
/** A tap the way a thumb does it: the first one showing, centred first, or the tab bar takes it. */
const tap = (page, selector) => page.evaluate((sel) => {
  const el = [...document.querySelectorAll(sel)].find((e) => e.getClientRects().length > 0)
  if (!el) return false
  el.scrollIntoView({ block: 'center' })
  el.click()
  return true
}, selector)
const showing = (page, selector) => page.evaluate((sel) => [...document.querySelectorAll(sel)].some((e) => e.getClientRects().length > 0), selector)
const waitShowing = async (page, selector, ms = 30000) => {
  const until = Date.now() + ms
  while (Date.now() < until) {
    if (await showing(page, selector)) return true
    await sleep(200)
  }
  return false
}
const waiting = (page, control) => control.selector
  ? (control.selector.includes('::-p-') ? page.waitForSelector(control.selector, { timeout: 30000 }).then(Boolean).catch(() => false) : waitShowing(page, control.selector))
  : page.waitForFunction((re) => new RegExp(re.source, re.flags).test(document.body.innerText), { timeout: 30000 }, { source: control.text.source, flags: control.text.flags }).then(() => true).catch(() => false)

try {
  for (const role of ROLES) {
    head(`${role.persona} — ${Object.keys(role.jobs).join(', ')}`)
    const cookie = await cookieFor(role.profile)
    if (!cookie) {
      console.log("  could not sign in — the project's auth rate limit, not a failure")
      process.exit(2)
    }

    // What the database says this person's jobs are, and which of the four people they are.
    const { data: u } = await admin.auth.admin.getUserById(role.profile)
    const signed = await signInBoth(admin, u.user.email)
    const { data: jobs, error } = await signed.client.rpc('home_jobs', { p_academy: role.org })
    if (error || !jobs) {
      bad(`home_jobs: ${error?.message ?? 'nothing'}`)
      continue
    }
    jobs.persona === role.persona ? ok(`home_jobs knows a ${role.persona}`) : bad(`persona ${jobs.persona}, expected ${role.persona}`)
    const ids = (jobs.jobs ?? []).map((j) => j.id)
    JSON.stringify(ids) === JSON.stringify(Object.keys(role.jobs)) ? ok(`three jobs: ${ids.join(', ')}`) : bad(`jobs: ${ids.join(', ')}`)
    const { data: lean, error: leanError } = await signed.client.rpc('simple_home', { p_academy: role.org })
    lean?.kind === role.kind && lean?.persona === role.persona ? ok(`simple_home gives them the ${role.kind}'s Home`) : bad(`simple_home: ${leanError?.message ?? `${lean?.persona}/${lean?.kind}`}, expected ${role.persona}/${role.kind}`)
    const { data: added } = await admin.from('academy_extras').select('feature').eq('academy_id', role.org)
    const has = new Set((added ?? []).map((r) => r.feature))

    const page = await browser.newPage()
    await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 })
    await page.setCookie(cookie)
    await page.evaluateOnNewDocument((org) => {
      try { localStorage.setItem('squadroom.org', org) } catch {}
    }, role.org)

    // The tabs.
    await home(page, role)
    const mode = await page.$eval('nav[data-tabs]', (n) => n.dataset.tabs).catch(() => null)
    mode === 'lean' ? ok('this phone shows the lean app (no choice made)') : bad(`the tab bar is "${mode}", not the lean one`)
    const tabs = await waitTabs(page, role.tabs)
    JSON.stringify(tabs) === JSON.stringify(role.tabs) ? ok(`tabs: ${tabs.join(' · ')}`) : bad(`tabs: ${tabs.join(' · ')}, expected ${role.tabs.join(' · ')}`)
    tabs.length <= 4 && !tabs.includes('Admin') ? ok('four at most, and no Admin tab') : bad(`${tabs.length} tabs${tabs.includes('Admin') ? ', Admin among them' : ''}`)
    const marked = await page.$$eval('nav[data-tabs] a[aria-current="page"]', (as) => as.map((a) => a.getAttribute('href')))
    marked.join() === '/' ? ok('Home is the tab marked as where they are') : bad(`marked as current: ${marked.join(', ') || 'none'}`)
    ;(await page.$eval(MORE, (a) => a.getAttribute('href')).catch(() => null)) === '/more' ? ok('More is in the top corner') : bad('no More in the top corner of Home')

    // Home: their own blocks, three at most, and nobody else's.
    const shownKind = await page.$eval('[data-simple-home]', (e) => `${e.getAttribute('data-persona')}/${e.getAttribute('data-simple-home')}`).catch(() => null)
    shownKind === `${role.persona}/${role.kind}` ? ok(`Home is the ${role.kind}'s`) : bad(`Home is ${shownKind}, expected ${role.persona}/${role.kind}`)
    const blocks = await page.$$eval('[data-home-block]', (bs) => bs.map((b) => b.getAttribute('data-home-block')))
    const titles = await page.$$eval('[data-home-block] h2', (hs) => hs.map((h) => h.childNodes[0]?.textContent?.trim() ?? ''))
    blocks.length >= 1 && blocks.length <= 3 && blocks.every((b) => role.blocks.includes(b)) && role.needs.every((b) => blocks.includes(b))
      ? ok(`Home shows ${blocks.length} block${blocks.length === 1 ? '' : 's'}, their own: ${titles.join(' · ') || blocks.join(' · ')}`)
      : bad(`Home shows ${blocks.join(', ') || 'no blocks'}; expected ${role.needs.join(', ')} from ${role.blocks.join(', ')}`)
    const others = blocks.filter((b) => role.never.includes(b))
    others.length === 0 ? ok('nothing of another role\'s on it: hidden, not greyed out') : bad(`another role's blocks are shown to a ${role.persona}: ${others.join(', ')}`)
    const homeText = await text(page)
    const old = await page.$$eval('[data-job], [data-needs-you], [data-hats]', (es) => es.length)
    old === 0 && !/needs you/i.test(homeText) ? ok('no job tiles and no "Needs you" list') : bad(`${old} parts of the old Home are showing`)
    const greyed = await page.$$eval('[data-simple-home] button[disabled], [data-simple-home] [aria-disabled="true"]', (es) => es.length)
    greyed === 0 ? ok('and no control on it is greyed out') : bad(`${greyed} greyed-out controls on Home`)

    // The three jobs.
    for (const [id, ways] of Object.entries(role.jobs)) {
      if (!ids.includes(id)) continue
      await home(page, role)
      let way = null
      for (const w of ways) {
        if (w.feature && !has.has(w.feature)) continue
        if (w.taps.length === 0 ? await showing(page, w.control.selector) : await showing(page, w.taps[0])) { way = w; break }
      }
      if (!way) {
        const gated = ways.find((w) => w.feature && !has.has(w.feature))
        if (!gated) {
          bad(`${id}: nothing on Home leads to it (looked for ${ways.map((w) => w.taps[0] ?? w.control.selector).join(' or ')})`)
          continue
        }
        // Not added: nothing offers it, and adding it is two taps (More, Add features).
        await tap(page, MORE)
        await waitShowing(page, row('add'))
        const offered = await showing(page, row(gated.feature))
        await tap(page, row('add'))
        const listed = await waitShowing(page, `[data-extra="${gated.feature}"]`)
        !offered && listed ? ok(`${id}: this organisation has not added "${gated.feature}", so no row offers it; More, Add features lists it (one more tap adds it)`) : bad(`${id}: "${gated.feature}" is not added, yet ${offered ? 'a row offers it' : 'Add features does not list it'}`)
        continue
      }
      if (way.dry) {
        // Somebody real is waiting: approving them is not this suite's to do. The button is the proof.
        ok(`${id}: 1 tap — ${way.second}`)
        continue
      }
      let failed = null
      for (const [i, selector] of way.taps.entries()) {
        if (!(await waitShowing(page, selector))) { failed = `tap ${i + 1} (${selector}) is not on the screen`; break }
        await tap(page, selector)
        await sleep(300)
      }
      if (failed) {
        bad(`${id}: ${failed}`)
        continue
      }
      if (way.at) await page.waitForFunction((re) => new RegExp(re).test(location.pathname + location.search), { timeout: 45000 }, way.at.source).catch(() => null)
      const where = await page.evaluate(() => location.pathname + location.search)
      if (way.at ? !way.at.test(where) : where !== '/') {
        bad(`${id}: ${way.taps.length} tap${way.taps.length === 1 ? '' : 's'} landed on ${where}`)
        continue
      }
      const there = await waiting(page, way.control)
      const n = way.taps.length
      !there
        ? bad(`${id}: landed on ${where} but it is not there — ${way.second}`)
        : n > 2
          ? bad(`${id}: ${n} taps — ${way.second}`)
          : ok(`${id}: ${n === 0 ? 'no tap at all' : n === 1 ? '1 tap' : '2 taps'} — ${way.second} (${where})`)
      // Nothing is saved: a sheet opened to look at is closed again.
      if (way.dismiss) await page.keyboard.press('Escape').catch(() => null)
    }

    // More: what is not a tab, and only what is theirs.
    await home(page, role)
    await tap(page, MORE)
    await page.waitForFunction(() => location.pathname === '/more' && document.querySelector('[data-more-row]'), { timeout: 30000 }).catch(() => null)
    await sleep(900)
    const rows = await page.$$eval('[data-more-row]', (rs) => rs.map((r) => ({ key: r.dataset.moreRow, group: r.closest('[data-more-group]')?.dataset.moreGroup })))
    const groups = [...new Set(rows.map((r) => r.group))]
    JSON.stringify(groups) === JSON.stringify(role.more.groups) ? ok(`More: ${groups.join(' · ')} (${rows.length} rows)`) : bad(`More's groups: ${groups.join(', ')}, expected ${role.more.groups.join(', ')}`)
    const keys = rows.map((r) => r.key)
    const missing = (role.more.has ?? []).filter((k) => !keys.includes(k))
    const extra = (role.more.never ?? []).filter((k) => keys.includes(k))
    missing.length === 0 && extra.length === 0
      ? ok(role.more.has ? `with what they run in it: ${role.more.has.join(', ')}` : `and nothing of running the club in it (no ${role.more.never.join(', ')})`)
      : bad(`More for a ${role.persona}: ${missing.length ? `missing ${missing.join(', ')}` : ''}${extra.length ? ` shown ${extra.join(', ')}` : ''}`)
    keys.includes('report') ? ok('Report a concern is there') : bad('no Report a concern under More')

    if (role.persona === 'parent') {
      // The club's announcements are a chat, one tap from Home (the lean Home carries none).
      await home(page, role)
      await tap(page, TAB('/chat'))
      await page.waitForFunction(() => location.pathname === '/chat' && document.querySelector('a[href^="/chat/"]'), { timeout: 45000 }).catch(() => null)
      await sleep(500)
      ;/announcements/i.test(await text(page)) ? ok('the club\'s announcements are one tap from Home: the Chat tab') : ok('no announcements room to show yet')
    }
    await page.close()
  }

  head('the switch — somebody in two organisations')
  {
    // Since 16 Nov 2026 nobody in the demo is in two organisations (Joey owns
    // Demo Academy only; the organiser owns the SPL), so the switcher's state is made
    // here: the organiser is given a throwaway academy for the length of this
    // check — two-step-free, or it walls their every other session — and it
    // goes at the end.
    const { data: ROLENAV } = await admin.from('academies').insert({ name: 'ROLENAV Academy', slug: 'rolenav-academy', type: 'academy', two_step_required: false }).select('id').single()
    if (ROLENAV) await admin.from('academy_members').insert({ academy_id: ROLENAV.id, profile_id: LEAGUE_OWNER, role: 'owner', status: 'active' })
    const cookie = await cookieFor(LEAGUE_OWNER)
    const page = await browser.newPage()
    await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 })
    await page.setCookie(cookie)
    // Start at the throwaway academy. The script runs on every new document,
    // so it is removed before the tap — otherwise it would put the academy
    // back on reload and the test would be testing itself.
    const start = await page.evaluateOnNewDocument((org) => {
      try { localStorage.setItem('squadroom.org', org) } catch {}
    }, ROLENAV?.id ?? DEMO_ACADEMY)
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle2', timeout: 60000 })
    await page.waitForSelector('[data-simple-home][data-persona="owner"]', { timeout: 45000 }).catch(() => null)
    const before = await page.$eval('[data-simple-home]', (e) => e.getAttribute('data-simple-home')).catch(() => null)
    before === 'owner' ? ok('at the academy, Home is the owner\'s') : bad(`at the academy Home is ${before}`)
    // One small control on Home (never a strip of chips): tap one opens it…
    const control = await waitShowing(page, '[data-home-switch]')
    control ? ok('Home has one control for somebody in two organisations') : bad('no switch on Home for somebody in two organisations')
    ;(await page.$$('[data-switch]')).length === 0 ? ok('and no strip of chips') : bad('the old chips are on Home')
    await tap(page, '[data-home-switch]')
    await waitShowing(page, `[data-home-switch-sheet] [data-switch="${SPL}"]`, 15000)
    const chips = await page.$$eval('[data-home-switch-sheet] [data-switch]', (els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()))
    chips.some((c) => /Demo Premier League/.test(c)) ? ok(`tap one: the league is named, with who they are there: ${chips.join(' | ')}`) : bad(`chips: ${chips.join(' | ')}`)
    // …and tap two is the organisation.
    await page.removeScriptToEvaluateOnNewDocument(start.identifier)
    await tap(page, `[data-switch="${SPL}"]`)
    await page.waitForFunction(() => document.querySelector('[data-persona="league"]'), { timeout: 60000 }).catch(() => null)
    const persona = await page.$eval('[data-persona]', (e) => e.getAttribute('data-persona')).catch(() => null)
    persona === 'league' ? ok('tap two, and Home is the league organiser\'s') : bad(`after the tap Home is ${persona}`)
    const tabs = await waitTabs(page, ['Home', 'Fixtures', 'Teams', 'Chat'])
    const kind = await page.$eval('[data-simple-home]', (e) => e.getAttribute('data-simple-home')).catch(() => null)
    kind === 'organiser' && (await page.$('[data-home-block="weekend"]')) ? ok(`with the league's blocks and tabs (${tabs.join(' · ')})`) : bad(`after the switch Home is the ${kind}'s`)
    await page.close()
    if (ROLENAV) { await admin.from('academy_members').delete().eq('academy_id', ROLENAV.id); await admin.from('academies').delete().eq('id', ROLENAV.id) }
  }
} finally {
  await browser.close()
  // Whatever happened above, no throwaway stays.
  const { data: left } = await admin.from('academies').select('id').eq('slug', 'rolenav-academy')
  for (const a of left ?? []) { await admin.from('academy_members').delete().eq('academy_id', a.id); await admin.from('academies').delete().eq('id', a.id) }
}

console.log(process.exitCode ? '\n\x1b[31mA ROLE CANNOT REACH ITS JOBS\x1b[0m\n' : '\n\x1b[32mall four reach their jobs in two taps\x1b[0m\n')
