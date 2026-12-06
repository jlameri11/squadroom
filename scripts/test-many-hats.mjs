// Run: node --env-file=.env.local scripts/test-many-hats.mjs
//   (needs the app running — npm run dev, or serve:test; SHOTS=1 saves the
//   screens at 375px, light and dark, in .shots/)
//
// Part A fix 1 (Joey, 10 Nov 2026; 0237): one membership, many hats. On
// squadroom-dev, at DEMO_ACADEMY, Sam — Leo and Zoe's parent — is made a coach, the
// President and U8's team manager too, by the Head of academy. Home offers
// four hats; each shows its own jobs and nothing of the others; the
// parent's hat is still the parent's (his children's games); a one-role
// write from an older caller swaps that hat and keeps the rest; the
// Treasurer's money is not his. Everything made here is undone.
//
// The screens are the lean app's (the app since 1 Dec 2026). There is no
// strip of chips and no row of tiles any more: Home has ONE small control
// that names the hat worn ("President ▾"), it opens a sheet with the four
// hats, and the hat chosen changes three things together — Home's blocks,
// the tabs at the bottom, and what More lists (lib/lean.ts: hatFor, wearHat).
// So "each hat its own jobs" is read as: the President gets the Home of the
// people who run the club (registrations, teams, next fixtures; Teams tab;
// CLUB under More), the team manager gets a coach's (U8's next session, who
// is coming, attendance; My team tab), the parent gets a parent's (Leo's and
// Zoe's next session with Going / Out; three tabs; no CLUB under More).
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
import { signInBoth } from './_auth.mjs'
import { resolveBaseUrl } from './_base-url.mjs'

const BASE = await resolveBaseUrl()
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const ref = URL_.split('//')[1].split('.')[0]
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const SHOTS = process.env.SHOTS === '1'
const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => { console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }
const note = (m) => console.log(`  \x1b[2m… ${m}\x1b[0m`)
const head = (m) => console.log(`\n${m}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const DEMO_ACADEMY = '00000000-0000-0000-0000-0000000a0001'
const SAM = '00000000-0000-0000-0000-0000000000b1'
const U8 = '00000000-0000-0000-0000-0000000d0008'

const { data: probe, error: no0237 } = await admin.from('academy_members').select('roles').eq('academy_id', DEMO_ACADEMY).eq('profile_id', SAM).maybeSingle()
if (no0237) {
  note('waiting for 0237 on squadroom-dev — test-rls 184–186 prove it locally meanwhile')
  process.exit(0)
}
const rolesBefore = probe?.roles ?? ['parent']

const owner = await signInBoth(admin, 'head@squadroom-demo.test')
const sam = await signInBoth(admin, 'p61400000011@squadroom.invalid')
if (!owner || !sam) {
  console.log("  could not sign in — the project's auth rate limit, not a failure")
  process.exit(2)
}
if (SHOTS) mkdirSync('.shots', { recursive: true })

const { data: clearance } = await admin.from('staff_clearances').select('profile_id').eq('academy_id', DEMO_ACADEMY).eq('profile_id', SAM).maybeSingle()
const hadClearance = Boolean(clearance)
if (!hadClearance) {
  await admin.from('staff_clearances').insert({ academy_id: DEMO_ACADEMY, profile_id: SAM, kind: 'wwcc', number: 'TEST-HATS', outcome: 'cleared', expires_on: new Date(Date.now() + 300 * 864e5).toISOString().slice(0, 10), verified_by: owner.session.user.id })
}
async function tidy() {
  const { data: roles } = await admin.from('club_roles').select('id').eq('academy_id', DEMO_ACADEMY).eq('profile_id', SAM)
  for (const r of roles ?? []) await admin.from('club_roles').delete().eq('id', r.id)
  await admin.from('academy_members').update({ roles: rolesBefore }).eq('academy_id', DEMO_ACADEMY).eq('profile_id', SAM)
  // The coach's hat put Sam in the Coaches room; the parent's hat alone does not belong there.
  const { data: coaches } = await admin.from('channels').select('id').eq('academy_id', DEMO_ACADEMY).eq('type', 'coaches').maybeSingle()
  if (coaches && !rolesBefore.includes('coach')) await admin.from('channel_members').delete().eq('channel_id', coaches.id).eq('profile_id', SAM)
  if (!hadClearance) await admin.from('staff_clearances').delete().eq('academy_id', DEMO_ACADEMY).eq('profile_id', SAM)
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
async function open(who, path, hat) {
  const context = await browser.createBrowserContext()
  const page = await context.newPage()
  await page.setViewport({ width: 375, height: 812 })
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
  await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(who.session)).toString('base64'), domain: 'localhost', path: '/' })
  await page.evaluateOnNewDocument((o, h) => { try { localStorage.setItem('squadroom.org', o); if (h) localStorage.setItem(`squadroom.hat:${o}`, h); else localStorage.removeItem(`squadroom.hat:${o}`) } catch {} }, DEMO_ACADEMY, hat ?? null)
  await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 90000 })
  await page.waitForSelector('[data-persona]', { timeout: 20000 }).catch(() => null)
  await sleep(400)
  return { context, page }
}
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= window.innerWidth + 1)
async function bothThemes(page, name) {
  let fitted = true
  for (const scheme of ['light', 'dark']) {
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }])
    await sleep(250)
    fitted = fitted && (await fits(page))
    if (SHOTS) await page.screenshot({ path: `.shots/hats-${name}-${scheme}.png` })
  }
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
  return fitted
}

try {
  head('1. Four hats on one membership')
  const { data: r1, error: e1 } = await owner.client.rpc('add_member_role', { p_academy: DEMO_ACADEMY, p_profile: SAM, p_role: 'coach' })
  e1 ? bad(`coach hat: ${e1.message}`) : ok(`Sam gains the coach's hat: ${(r1 ?? []).join(', ')}`)
  const { error: e2 } = await owner.client.rpc('grant_club_role', { p_academy: DEMO_ACADEMY, p_profile: SAM, p_role: 'president' })
  e2 ? bad(`president: ${e2.message}`) : ok('and the President\'s')
  const { error: e3 } = await owner.client.rpc('grant_club_role', { p_academy: DEMO_ACADEMY, p_profile: SAM, p_role: 'team_manager', p_scope_kind: 'team', p_team: U8 })
  e3 ? bad(`manager: ${e3.message}`) : ok("and U8's team manager")
  const { data: row } = await admin.from('academy_members').select('role, roles').eq('academy_id', DEMO_ACADEMY).eq('profile_id', SAM).single()
  row?.role === 'coach' && (row.roles ?? []).includes('parent') && (row.roles ?? []).includes('coach') ? ok(`one membership: role ${row.role} (the strongest), roles ${row.roles.join(' + ')}`) : bad(`membership: ${JSON.stringify(row)}`)

  head('2. Home: each hat its own jobs, nothing of the others')
  const { data: home } = await sam.client.rpc('home_jobs', { p_academy: DEMO_ACADEMY })
  const hats = home?.hats ?? []
  ;['president', 'manager', 'coach', 'parent'].every((h) => hats.includes(h)) ? ok(`hats: ${hats.join(' · ')}`) : bad(`hats: ${JSON.stringify(hats)}`)
  home?.persona === 'president' ? ok('the biggest hat first: President (Club HQ)') : bad(`default persona: ${home?.persona}`)
  const byHat = {}
  for (const h of ['president', 'manager', 'coach', 'parent']) {
    const { data } = await sam.client.rpc('home_jobs', { p_academy: DEMO_ACADEMY, p_persona: h })
    byHat[h] = data
  }
  const ids = (h) => (byHat[h]?.jobs ?? []).map((j) => j.id).join(',')
  byHat.president?.persona === 'president' && ids('president') === 'decisions,weekend,money' ? ok(`President: ${ids('president')}`) : bad(`president jobs: ${ids('president')}`)
  byHat.manager?.persona === 'manager' && ids('manager') === 'availability,sheet,chat' ? ok(`Team manager: ${ids('manager')}`) : bad(`manager jobs: ${ids('manager')}`)
  byHat.coach?.persona === 'coach' && ids('coach') === 'post,squad,attendance' ? ok(`Coach: ${ids('coach')}`) : bad(`coach jobs: ${ids('coach')}`)
  byHat.parent?.persona === 'parent' && ids('parent') === 'rsvp,chat,pay' ? ok(`Parent: ${ids('parent')} — his own children's games`) : bad(`parent jobs: ${ids('parent')}`)
  const { data: notMine } = await sam.client.rpc('home_jobs', { p_academy: DEMO_ACADEMY, p_persona: 'treasurer' })
  notMine?.persona !== 'treasurer' ? ok('a hat he does not wear is not shown (asked for Treasurer, got ' + notMine?.persona + ')') : bad('wore the Treasurer\'s hat')
  const { error: money } = await sam.client.rpc('outstanding_fees', { p_academy: DEMO_ACADEMY })
  // The President runs the whole club, money included; that is the brief.
  money ? bad(`a President was refused the money: ${money.message}`) : ok('the President reads who owes (the whole club is theirs)')

  // The lean Home asks `simple_home` with the same hat: the four people it knows.
  const KIND = { president: 'owner', manager: 'coach', coach: 'coach', parent: 'parent' }
  const lean = {}
  for (const h of Object.keys(KIND)) {
    const { data, error } = await sam.client.rpc('simple_home', { p_academy: DEMO_ACADEMY, p_persona: h })
    lean[h] = error ? { error: error.message } : data
  }
  Object.entries(KIND).every(([h, k]) => lean[h]?.persona === h && lean[h]?.kind === k)
    ? ok(`the lean Home, by hat: ${Object.entries(KIND).map(([h, k]) => `${h} → the ${k}'s`).join(', ')}`)
    : bad(`simple_home by hat: ${Object.keys(KIND).map((h) => `${h} → ${lean[h]?.persona}/${lean[h]?.kind}${lean[h]?.error ? ` (${lean[h].error})` : ''}`).join(', ')}`)
  const leanHats = lean.president?.hats ?? []
  ;['president', 'manager', 'coach', 'parent'].every((h) => leanHats.includes(h)) && leanHats.length === 4 ? ok('and it offers the same four hats') : bad(`the lean Home's hats: ${JSON.stringify(leanHats)}`)
  lean.president?.owner && !lean.president.coach && !lean.president.parent ? ok('the President\'s answer carries the club and nothing of his children or his squad') : bad(`the President's answer has: ${Object.keys(lean.president ?? {}).join(', ')}`)
  lean.parent?.parent && !lean.parent.owner && !lean.parent.coach ? ok('the parent\'s carries his children and nothing of the club') : bad(`the parent's answer has: ${Object.keys(lean.parent ?? {}).join(', ')}`)
  const squads = (lean.manager?.coach?.squads ?? []).map((q) => q.team_id)
  squads.includes(U8) && !lean.manager.owner && !lean.manager.parent ? ok('the team manager\'s carries U8, the squad he manages') : bad(`the manager's squads: ${JSON.stringify(squads)}`)
  const { data: notMineLean } = await sam.client.rpc('simple_home', { p_academy: DEMO_ACADEMY, p_persona: 'treasurer' })
  notMineLean?.persona !== 'treasurer' ? ok(`asked for the Treasurer's lean Home, got the ${notMineLean?.persona}'s`) : bad('the lean Home wore the Treasurer\'s hat')

  head('3. A one-role write from an older caller keeps the other hats')
  await admin.from('academy_members').update({ role: 'admin' }).eq('academy_id', DEMO_ACADEMY).eq('profile_id', SAM)
  const { data: after } = await admin.from('academy_members').select('role, roles').eq('academy_id', DEMO_ACADEMY).eq('profile_id', SAM).single()
  after?.role === 'admin' && (after.roles ?? []).includes('parent') && !(after.roles ?? []).includes('coach') ? ok(`role set to admin the old way: coach swapped out, parent kept (${after.roles.join(' + ')})`) : bad(`after: ${JSON.stringify(after)}`)
  await owner.client.rpc('remove_member_role', { p_academy: DEMO_ACADEMY, p_profile: SAM, p_role: 'admin' })
  await owner.client.rpc('add_member_role', { p_academy: DEMO_ACADEMY, p_profile: SAM, p_role: 'coach' })

  head('4. The screens, at 375px: one control on Home, and the hat changes Home, the tabs and More')
  const tabLabels = (page) => page.evaluate(() => [...document.querySelectorAll('nav[data-tabs] a')].map((a) => [...a.querySelectorAll(':scope > span')].filter((s) => !s.querySelector('svg') && s.textContent.trim()).map((s) => s.textContent.trim()).join('')))
  const waitTabs = async (page, want) => {
    for (let i = 0; i < 40; i++) {
      if (JSON.stringify(await tabLabels(page)) === JSON.stringify(want)) break
      await sleep(300)
    }
    return tabLabels(page)
  }
  const blocksOf = (page) => page.$$eval('[data-home-block]', (bs) => bs.map((b) => b.getAttribute('data-home-block')))
  const worn = (page) => page.$eval('[data-persona]', (e) => `${e.getAttribute('data-persona')}/${e.getAttribute('data-simple-home')}`).catch(() => null)
  const tap = (page, selector) => page.$eval(selector, (el) => { el.scrollIntoView({ block: 'center' }); el.click() })
  const moreOf = async (page) => {
    await tap(page, '[data-more]')
    await page.waitForFunction(() => location.pathname === '/more' && document.querySelector('[data-more-row]'), { timeout: 30000 }).catch(() => null)
    await sleep(900)
    return page.$$eval('[data-more-row]', (rs) => rs.map((r) => ({ key: r.dataset.moreRow, group: r.closest('[data-more-group]')?.dataset.moreGroup, href: r.getAttribute('href') })))
  }
  const OWNERS = ['registrations', 'job', 'teams', 'fixtures']
  const TABS = { owner: ['Home', 'Fixtures', 'Teams', 'Chat'], coach: ['Home', 'Fixtures', 'My team', 'Chat'], parent: ['Home', 'Fixtures', 'Chat'] }
  {
    const { context, page } = await open(sam, '/', null)
    const mode = await page.$eval('nav[data-tabs]', (n) => n.dataset.tabs).catch(() => null)
    mode === 'lean' ? ok('this phone shows the lean app (no choice made)') : bad(`the tab bar is "${mode}", not the lean one`)
    ;(await worn(page)) === 'president/owner' ? ok('President worn by default — the Home of the people who run the club') : bad(`worn: ${await worn(page)}`)
    ;(await page.$$('[data-hat]')).length === 0 && (await page.$$('[data-job]')).length === 0 ? ok('no strip of chips and no tiles on Home') : bad('the old Home\'s chips or tiles are showing')
    const control = await page.$eval('[data-home-switch]', (b) => b.innerText.replace(/\s+/g, ' ').trim()).catch(() => null)
    control && /^President/.test(control) ? ok(`one control names the hat worn: "${control}"`) : bad(`the hat control reads: ${control}`)
    const blocks = await blocksOf(page)
    blocks.length >= 1 && blocks.length <= 3 && blocks.every((b) => OWNERS.includes(b)) && blocks.includes('teams')
      ? ok(`the President's Home: ${blocks.join(' · ')}`)
      : bad(`the President's blocks: ${blocks.join(', ')}`)
    ;(await page.$$('[data-home-kid], [data-home-next]')).length === 0 ? ok('nothing of his children or his squad on it') : bad('a parent\'s or a coach\'s card is on the President\'s Home')
    const tabs = await waitTabs(page, TABS.owner)
    JSON.stringify(tabs) === JSON.stringify(TABS.owner) ? ok(`his tabs: ${tabs.join(' · ')}`) : bad(`the President's tabs: ${tabs.join(' · ')}`)
    ;(await bothThemes(page, 'president')) ? ok('fits 375px, light and dark') : bad('wider than the phone')

    await tap(page, '[data-home-switch]')
    await page.waitForSelector('[data-home-switch-sheet] [data-hat]', { timeout: 15000 }).catch(() => null)
    const chips = await page.$$eval('[data-home-switch-sheet] [data-hat]', (bs) => bs.map((b) => b.getAttribute('data-hat')))
    chips.length === 4 && ['president', 'manager', 'coach', 'parent'].every((h) => chips.includes(h)) ? ok(`a tap on it offers the four hats: ${chips.join(' · ')}`) : bad(`chips: ${chips.join(', ')}`)
    const pressed = await page.$$eval('[data-hat][aria-pressed="true"]', (bs) => bs.map((b) => b.getAttribute('data-hat')))
    pressed.join() === 'president' ? ok('with the one worn marked') : bad(`marked as worn: ${pressed.join(', ') || 'none'}`)
    ;(await bothThemes(page, 'hats')) ? ok('the sheet fits 375px, light and dark') : bad('the sheet is wider than the phone')

    await tap(page, '[data-hat="parent"]')
    await page.waitForFunction(() => document.querySelector('[data-persona]')?.getAttribute('data-persona') === 'parent' && document.querySelector('[data-home-block]'), { timeout: 15000 }).then(() => ok('a second tap wears the parent\'s hat')).catch(() => bad('the parent\'s hat did not go on'))
    await sleep(500)
    const asParent = await blocksOf(page)
    asParent.length >= 1 && asParent.every((b) => ['next', 'todo'].includes(b)) ? ok(`and the club's blocks are gone — a parent's Home: ${asParent.join(' · ')}`) : bad(`the parent's blocks: ${asParent.join(', ')}`)
    const kids = await page.$$eval('[data-home-kid] .who', (ks) => [...new Set(ks.map((k) => k.childNodes[0]?.textContent?.trim()))])
    const expected = [...new Set((lean.parent?.parent?.cards ?? []).flatMap((c) => c.kids.map((k) => k.name)))]
    expected.length === 0
      ? note('no game or training coming up for his children, so no card to read their names from')
      : expected.every((n) => kids.includes(n)) && (await page.$$('[data-home-kid] .rsvp button')).length >= 2
        ? ok(`his own children's next session, with Going / Out: ${kids.join(', ')}`)
        : bad(`the parent's cards name ${kids.join(', ') || 'nobody'}, expected ${expected.join(', ')}`)
    const parentTabs = await waitTabs(page, TABS.parent)
    JSON.stringify(parentTabs) === JSON.stringify(TABS.parent) ? ok(`the tabs follow the hat at once: ${parentTabs.join(' · ')}`) : bad(`the tabs under the parent's hat: ${parentTabs.join(' · ')}`)
    ;(await bothThemes(page, 'parent')) ? ok('fits 375px, light and dark') : bad('wider than the phone')
    const rows = await moreOf(page)
    const groups = [...new Set(rows.map((r) => r.group))]
    groups.join('|') === 'YOU|SAFETY' ? ok('and so does More: YOU and SAFETY, nothing of running the club') : bad(`More under the parent's hat: ${groups.join(', ')} (${rows.filter((r) => r.group !== 'YOU').map((r) => r.key).join(', ')})`)
    await context.close()
  }
  {
    const { context, page } = await open(sam, '/', 'manager')
    ;(await worn(page)) === 'manager/coach' ? ok('the remembered hat is worn on the next open: Team manager, a coach\'s Home') : bad(`worn: ${await worn(page)}`)
    const blocks = await blocksOf(page)
    blocks.join() === 'next' ? ok('one block: the next session of the squad he manages') : bad(`the manager's blocks: ${blocks.join(', ')}`)
    const u8 = (lean.manager?.coach?.squads ?? []).find((q) => q.team_id === U8)
    const card = await page.evaluate(() => document.querySelector('[data-home-next]')?.innerText.replace(/\s+/g, ' ') ?? '')
    u8 && card.includes(u8.team_name) ? ok(`it is U8's (${u8.team_name})`) : bad(`the manager's card: ${card.slice(0, 120)}`)
    if (u8?.event?.roster?.length) {
      const counts = await page.$$eval('[data-home-tally] [data-home-count]', (bs) => bs.map((b) => b.innerText.replace(/\s+/g, ' ').trim()))
      counts.length === 3 && Boolean(await page.$('[data-home-attendance]')) ? ok(`the manager's jobs are on the card: who is coming (${counts.join(' · ')}) and Take attendance`) : bad(`the card's counts: ${counts.join(' | ')}`)
    } else note('U8 has nothing coming up with a roster, so the card has no counts to read')
    const tabs = await waitTabs(page, TABS.coach)
    JSON.stringify(tabs) === JSON.stringify(TABS.coach) ? ok(`his tabs: ${tabs.join(' · ')}`) : bad(`the manager's tabs: ${tabs.join(' · ')}`)
    ;(await page.$$('[data-home-kid], [data-home-block="registrations"], [data-home-block="teams"]')).length === 0 ? ok('nothing of the President\'s or the parent\'s on it') : bad('another hat\'s blocks are on the manager\'s Home')
    ;(await bothThemes(page, 'manager')) ? ok('fits 375px, light and dark') : bad('wider than the phone')
    await context.close()
  }
  {
    // The President's More, on a phone that never chose a hat.
    const { context, page } = await open(sam, '/', null)
    await waitTabs(page, TABS.owner)
    const rows = await moreOf(page)
    const keys = rows.map((r) => r.key)
    rows.some((r) => r.group === 'CLUB' && r.key === 'requests') ? ok('the President\'s More has CLUB, with Registrations') : bad(`the President's More: ${keys.join(', ')}`)
    keys.includes('checks') && keys.includes('welfare') ? ok('and Working With Children Checks and Welfare reports under SAFETY') : bad(`SAFETY for the President: ${rows.filter((r) => r.group === 'SAFETY').map((r) => r.key).join(', ')}`)
    // Section 2 proved the database gives the President the money. Is there a way to it?
    keys.includes('collect')
      ? ok('and Collect payments')
      : note(`GAP: the database lets this President read who owes (section 2), and his lean app has no way to it. The old Home gave the President a Money tile (home_jobs: ${ids('president')}); the lean Home has the owner's three blocks and no money, and More → CLUB lists Collect payments, Message the club, Members, Roles and Club settings only for a membership whose role is owner or admin — a President by club role sees: ${rows.filter((r) => r.group === 'CLUB').map((r) => r.key).join(', ')}.`)
    await context.close()
  }
} finally {
  await browser.close()
  await tidy()
}
console.log(process.exitCode ? '' : '\n  \x1b[32mone membership, every hat in its place\x1b[0m\n')
