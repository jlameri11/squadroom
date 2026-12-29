// Run: node --env-file=.env.local scripts/test-tournament-link.mjs
//   (needs the app running — npm run dev, or serve:test; SHOTS=1 saves the
//   follow header, the followed team's view, the claim waiting, the coach's
//   landing and the score list at 375px, light and dark, into .shots/simple/)
//
// The simplicity rebuild, "from the link" (0317): what happens when somebody
// opens a tournament's shared link, and the scores on the day. A throwaway
// published tournament run by the SPL — one division, Group A of three and
// Group B of two, a Final between the group winners — then, at 375×812:
//
//   1. a browser with NO session opens the link with team=, taps Follow, sees
//      that team's games and its ladder row, comes back later and is still
//      following, downloads the calendar file (the right games, at the right
//      time in the venue's timezone) — and made no authenticated request and
//      was given no cookie;
//   2. a new person taps "This is my team", makes an account, and the claim
//      WAITS; a second person cannot claim it too and is told only "Claimed";
//      a stranger's direct writes are refused; the organiser approves in one
//      tap; the coach lands on the team with "Add players" and "Invite
//      parents", and each opens the existing screen;
//   3. on the day, with ?simple=on, the organiser taps "+" three times and
//      "Full time": the result is stored and the ladder moves; a tap with the
//      network cut is kept and sent when the signal returns; after the last
//      group game the Final shows the two real teams.
//
//   0. first, the order Joey set on 1 Dec 2026 — "No link goes out before
//      the draw exists": a tournament the wizard has saved and previewed has
//      no public address, its team link opens "Nothing here" for a stranger
//      and the database answers nothing; after Publish the same link opens on
//      the team.
//
// Everything made here is removed: the tournament, the coach's club and
// squad, the two accounts, the organiser's notifications.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
import { signInBoth, passTwoStep } from './_auth.mjs'
import { resolveBaseUrl } from './_base-url.mjs'
import { createAccount, deleteAccount, forgetCodes } from './_account.mjs'
import { placeDate, placeParts, zonedToUtc, kickOff } from '../lib/time.ts'

const BASE = await resolveBaseUrl()
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const PUB = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const ref = URL_.split('//')[1].split('.')[0]
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const anon = createClient(URL_, PUB, { auth: { persistSession: false } })
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const SHOTS = process.env.SHOTS === '1'
let passed = 0, failed = 0
const ok = (m) => { passed++; console.log(`  \x1b[32m✓\x1b[0m ${m}`) }
const bad = (m) => { failed++; console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }
const check = (cond, yes, no) => (cond ? ok(yes) : bad(no ?? yes))
const head = (m) => console.log(`\n${m}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
if (SHOTS) mkdirSync('.shots/simple', { recursive: true })

const SPL = '00000000-0000-0000-0000-0000000a0003'
const LEAGUE_OWNER = '3ec941d6-6d58-456e-99c6-b7898c0dfc10' // organiser@squadroom-demo.test (docs/DEMO.md) — never Joey's own account
const TAG = 'TOURNLINK'
// A heading, a time and a team's name in a heading are in capitals by CSS since the look: words are compared without case.
const inc = (t, s) => String(t ?? '').toLowerCase().includes(String(s).toLowerCase())
const SLUG = 'tournlink-cup'
const TZ = 'Australia/Sydney'
const COACH_EMAIL = 'tournlink.coach@squadroom-demo.test'
const OTHER_EMAIL = 'tournlink.other@squadroom-demo.test'

async function cleanup() {
  const { data: comps } = await admin.from('competitions').select('id').like('name', `${TAG} %`)
  for (const c of comps ?? []) {
    await admin.from('notification_queue').delete().like('dedupe_key', 'entry_claim%').eq('payload->>competition_id', c.id)
    await admin.from('competitions').delete().eq('id', c.id)
  }
  // The coach's one-team club, made by the claim: members first, then the club (its squad and games go with it).
  const { data: clubs } = await admin.from('academies').select('id').like('name', `${TAG} %`)
  for (const a of clubs ?? []) {
    await admin.from('notification_queue').delete().eq('academy_id', a.id)
    await admin.from('academy_members').delete().eq('academy_id', a.id)
    await admin.from('academies').delete().eq('id', a.id)
  }
  for (const email of [COACH_EMAIL, OTHER_EMAIL]) await deleteAccount(admin, email)
  await forgetCodes(admin, [COACH_EMAIL, OTHER_EMAIL])
}
await cleanup()

// ------------------------------------------------------------------ the tournament
const today = placeDate(new Date(), TZ)
const at = (time) => zonedToUtc(today, time, TZ).toISOString()
const { data: comp, error: compErr } = await admin.from('competitions').insert({
  organiser_id: SPL, name: `${TAG} Cup`, type: 'tournament', season: today.slice(0, 4), status: 'active', mode: 'managed', visibility: 'participants',
  created_by: LEAGUE_OWNER, public_slug: SLUG, published_at: new Date().toISOString(), starts_on: today, ends_on: today,
}).select('id').single()
if (compErr) { console.log(`  could not make the tournament: ${compErr.message}`); await cleanup(); process.exit(1) }
const E = {}
for (const [name, group] of [['Lions', 'A'], ['Tigers', 'A'], ['Hawks', 'A'], ['Bears', 'B'], ['Wolves', 'B']]) {
  const { data, error } = await admin.from('competition_entries').insert({ competition_id: comp.id, display_name: `${TAG} ${name}`, division: 'U10', group_label: group }).select('id').single()
  if (error) { console.log(`  could not enter ${name}: ${error.message}`); await cleanup(); process.exit(1) }
  E[name] = data.id
}
const F = {}
const game = async (key, row) => {
  const { data, error } = await admin.from('fixtures').insert({ competition_id: comp.id, division: 'U10', duration_mins: 20, venue_label: `${TAG} Park`, ...row }).select('id').single()
  if (error) { console.log(`  could not draw ${key}: ${error.message}`); await cleanup(); process.exit(1) }
  F[key] = data.id
}
await game('LT', { group_label: 'A', round: 'Round 1', home_entry_id: E.Lions, away_entry_id: E.Tigers, starts_at: at('09:00'), field_label: 'Field 1' })
await game('BW', { group_label: 'B', round: 'Round 1', home_entry_id: E.Bears, away_entry_id: E.Wolves, starts_at: at('09:00'), field_label: 'Field 2' })
await game('LH', { group_label: 'A', round: 'Round 2', home_entry_id: E.Lions, away_entry_id: E.Hawks, starts_at: at('09:40'), field_label: 'Field 1' })
await game('TH', { group_label: 'A', round: 'Round 3', home_entry_id: E.Tigers, away_entry_id: E.Hawks, starts_at: at('10:20'), field_label: 'Field 2' })
// The Final: the better group winner v the other one (0049's sources), nobody's name on it yet.
await game('FINAL', { round: 'Final', stage: 'final', home_source: 'P:1:1', away_source: 'P:1:2', starts_at: at('11:00'), field_label: 'Field 1' })

const LINK = `/c/${SLUG}?division=U10&team=${E.Lions}`
const MINE = `/c/${SLUG}/mine?team=${E.Lions}`

const organiser = await signInBoth(admin, (await admin.auth.admin.getUserById(LEAGUE_OWNER)).data.user.email)
if (!organiser) { console.log("  could not sign in — the project's auth rate limit, not a failure"); await cleanup(); process.exit(2) }
const sessionCookie = (session) => ({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(session)).toString('base64'), domain: 'localhost', path: '/' })

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
/** A fresh browser (its own cookies and storage) at 375×812. */
async function open(path, { scheme = 'light', cookies = [], storage = {}, watch = null } = {}) {
  const context = await browser.createBrowserContext()
  const page = await context.newPage()
  await page.setViewport({ width: 375, height: 812 })
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }])
  if (cookies.length) await page.setCookie(...cookies)
  if (Object.keys(storage).length) await page.evaluateOnNewDocument((s) => { try { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v) } catch {} }, storage)
  if (watch) page.on('request', (r) => watch.push({ url: r.url(), auth: r.headers().authorization ?? '', cookie: r.headers().cookie ?? '' }))
  await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 90000 })
  return { page, context }
}
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= window.innerWidth + 1)
const text = (page, sel = 'body') => page.$eval(sel, (el) => el.innerText.replace(/\s+/g, ' ')).catch(() => '')
const tap = (page, sel) => page.$eval(sel, (el) => { el.scrollIntoView({ block: 'center' }); el.click() })
const shot = async (page, name, scheme) => { if (SHOTS) await page.screenshot({ path: `.shots/simple/link-${name}-${scheme}.png`, fullPage: true }) }
const until = async (fn, ms = 30000, every = 500) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(every) } }
const followed = { 'squadroom.follow': JSON.stringify({ [SLUG]: E.Lions }) }

let coach = null, other = null, asCoach = null
try {
  // ---------------------------------------------------------------- 0
  head('0. No link before the draw exists (Joey, 1 Dec 2026): a wizard\'s tournament before and after Publish')
  {
    const DRAFT_SLUG = 'tournlink-draft'
    const draft = { organiser_id: SPL, name: `${TAG} Draft`, days: [{ date: today, start: '09:00', finish: '15:00' }],
      divisions: [{ name: 'U10', format: 'round_robin', game_mins: 20, groups: [[`${TAG} Reds`, `${TAG} Blues`, `${TAG} Greens`]] }], venue: { name: `${TAG} Park` }, fields: 1 }
    const { data: saved, error: saveErr } = await organiser.client.rpc('tournament_wizard', { p_draft: draft, p_action: 'preview' })
    if (saveErr) bad(`the wizard would not save: ${saveErr.message}`)
    else {
      const id = saved.competition_id
      const reds = saved.divisions[0].entries.find((e) => e.name === `${TAG} Reds`).id
      const teamLink = `/c/${DRAFT_SLUG}?division=U10&team=${reds}`
      const { data: row } = await admin.from('competitions').select('public_slug, published_at').eq('id', id).single()
      check(saved.slug === null && row.public_slug === null && row.published_at === null && saved.preview.games.length === 3, 'saved and previewed (three games drawn, none kept): no public address, not published', JSON.stringify({ slug: saved.slug, row }))
      const [{ data: c0 }, { data: l0 }, { data: h0 }] = await Promise.all([
        anon.rpc('public_match_centre', { p_slug: DRAFT_SLUG }), anon.rpc('public_team_link', { p_slug: DRAFT_SLUG }),
        anon.from('competition_entries').select('id').eq('id', reds),
      ])
      check(c0 === null && l0 === null && (h0 ?? []).length === 0, 'a stranger asking the database by the address it will have gets nothing — no match centre, no team link, no team')
      const before = await open(teamLink)
      const says = await text(before.page)
      check(/Nothing here/i.test(says) && !inc(says, TAG) && !(await before.page.$('[data-team-header], [data-follow], [data-claim], [data-public-fixture]')), 'and the team\'s link, typed in before Publish, opens "Nothing here" — no Follow, no "This is my team"', says.slice(0, 160))
      await before.context.close()
      const ics = await fetch(`${BASE}/c/${DRAFT_SLUG}/calendar/${reds}.ics`)
      check(ics.status === 404, 'nor is there a calendar file', `calendar answered ${ics.status}`)

      const { data: pub, error: pubErr } = await organiser.client.rpc('tournament_wizard', { p_draft: { ...draft, competition_id: id }, p_action: 'publish' })
      if (pubErr) bad(`the wizard would not publish: ${pubErr.message}`)
      else {
        check(pub.slug === DRAFT_SLUG && pub.published === true, `Publish makes the address: /c/${pub.slug}`, JSON.stringify({ slug: pub.slug }))
        const { data: c1 } = await anon.rpc('public_match_centre', { p_slug: DRAFT_SLUG })
        check(Boolean(c1) && JSON.stringify(c1).includes(`${TAG} Reds`), 'the public read now answers, with the draw on it')
        // The page is cached for a minute outside dev, and it was asked for before the address existed.
        const shown = await until(async () => {
          const after = await open(teamLink)
          const there = Boolean(await after.page.$(`[data-team-header="${reds}"]`)) && Boolean(await after.page.$(`[data-follow="${reds}"]`))
          await after.context.close()
          return there || null
        }, 80000, 5000)
        check(Boolean(shown), 'and the same link opens on the team, with Follow')
      }
      await admin.from('competitions').delete().eq('id', id)
      await admin.from('venues').delete().eq('academy_id', SPL).eq('name', `${TAG} Park`)
    }
  }

  // ---------------------------------------------------------------- 1
  head('1. A parent with no account: follow, games, ladder, calendar')
  {
    const seen = []
    const { page, context } = await open(LINK, { watch: seen })
    try {
      await page.waitForSelector(`[data-team-header="${E.Lions}"]`, { timeout: 30000 })
      const header = await text(page, '[data-team-header]')
      check(/U10 · GROUP A/i.test(header) && inc(header, `Follow ${TAG} Lions`), 'the link opens on the team: "U10 · Group A", a big "Follow TOURNLINK Lions"', `header: ${header}`)
      check(Boolean(await page.$(`[data-claim="${E.Lions}"]`)), 'and the quieter "This is my team"')
      check(await fits(page), 'the header fits 375px')
      await shot(page, 'follow-header', 'light')

      await tap(page, `[data-follow="${E.Lions}"]`)
      await page.waitForSelector(`[data-team-view="${E.Lions}"]`, { timeout: 15000 })
      const next = await text(page, '[data-next-game]')
      const want = kickOff(at('09:00'), TZ)
      check(inc(next, `v ${TAG} Tigers`) && inc(next, want) && /Field 1/.test(next), `one tap: the next game — v Tigers, ${want}, Field 1 (venue time)`, `next game: ${next}`)
      const later = await page.$$eval('[data-team-game]', (els) => els.map((e) => e.innerText.replace(/\s+/g, ' ')))
      check(later.length === 1 && inc(later[0], `v ${TAG} Hawks`) && inc(later[0], kickOff(at('09:40'), TZ)), 'its other game listed: v Hawks at 9:40 am', `games: ${JSON.stringify(later)}`)
      const rows = await page.$$eval('[data-team-ladder-row]', (els) => els.map((e) => ({ us: e.getAttribute('data-us') === '1', text: e.innerText.replace(/\s+/g, ' ') })))
      check(rows.length === 3 && rows.filter((r) => r.us).length === 1 && rows.find((r) => r.us).text.includes(`${TAG} Lions`), "its group's ladder — three teams, its own row picked out", `ladder: ${JSON.stringify(rows)}`)
      const order = await page.evaluate(() => ['[data-next-game]', '[data-add-calendar]', '[data-team-games]', '[data-team-ladder-row]', '[data-get-notifications]'].map((s) => document.querySelector(s)?.getBoundingClientRect().top ?? -1))
      check(order.every((y, i) => y >= 0 && (i === 0 || y > order[i - 1])), 'in order: next game, calendar, games, ladder — "Get notifications" small and last', `tops: ${order}`)
      check(!(await page.$('[data-public-fixture]')), 'the whole draw is one tap away, not in the way')
      check(await fits(page), 'the team view fits 375px')
      await shot(page, 'team-view', 'light')

      // A returning visitor: the plain address, later.
      await page.goto(`${BASE}/c/${SLUG}`, { waitUntil: 'networkidle2', timeout: 90000 })
      check(Boolean(await page.waitForSelector(`[data-team-view="${E.Lions}"]`, { timeout: 15000 }).catch(() => null)), 'coming back to the plain address lands straight on the followed team')
      await page.reload({ waitUntil: 'networkidle2' })
      check(Boolean(await page.waitForSelector(`[data-following="${E.Lions}"]`, { timeout: 15000 }).catch(() => null)), 'and a reload is still following')
      const notify = await page.$eval('[data-get-notifications]', (a) => a.getAttribute('href'))
      check(notify === `/signin?next=${encodeURIComponent(LINK)}`, '"Get notifications" is a sign-in that comes back to this address', `href: ${notify}`)

      // The calendar file.
      const href = await page.$eval('[data-add-calendar]', (a) => a.getAttribute('href'))
      const res = await fetch(`${BASE}${href}`)
      const ics = await res.text()
      const starts = [...ics.matchAll(/DTSTART:(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/g)].map((m) => new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])))
      const local = starts.map((d) => placeParts(d, TZ)).map((p) => `${p.date} ${p.time}`).sort()
      check(res.status === 200 && /text\/calendar/.test(res.headers.get('content-type') ?? '') && ics.startsWith('BEGIN:VCALENDAR') && ics.trimEnd().endsWith('END:VCALENDAR'), '"Add to calendar" is a calendar file', `status ${res.status}, ${res.headers.get('content-type')}`)
      check((ics.match(/BEGIN:VEVENT/g) ?? []).length === 2 && local.join() === [`${today} 09:00`, `${today} 09:40`].join(), `with the team's two games at 9:00 and 9:40 in ${TZ}`, `events: ${JSON.stringify(local)}`)
      check(/SUMMARY:TOURNLINK Lions v TOURNLINK Tigers/.test(ics) && /LOCATION:Field 1\\, TOURNLINK Park/.test(ics), 'clubs and the field on each')
      check(/public/.test(res.headers.get('cache-control') ?? '') && !res.headers.get('set-cookie') && !/@squadroom|organiser|Organiser/.test(ics.replace(/@squadroom\.app/g, '')), 'cacheable, no cookie, no person in it', `cache-control: ${res.headers.get('cache-control')}`)
      const none = await fetch(`${BASE}/c/${SLUG}/calendar/00000000-0000-0000-0000-000000000000.ics`)
      check(none.status === 404, 'a team that is not in the competition has no calendar')

      // Nothing about the reader went anywhere.
      const cookies = await page.cookies()
      const authed = seen.filter((r) => /\/auth\/v1\//.test(r.url) || (r.auth && r.auth !== `Bearer ${PUB}`) || /sb-[a-z0-9]+-auth-token/.test(r.cookie))
      check(cookies.length === 0, 'the page set no cookie', `cookies: ${cookies.map((c) => c.name).join(', ')}`)
      check(authed.length === 0, `and made no authenticated request (${seen.length} requests watched)`, `authenticated: ${authed.map((r) => r.url).slice(0, 3).join(' ')}`)
    } catch (e) {
      bad(`the follower's page: ${String(e.message).slice(0, 140)} — the page says: ${(await text(page)).slice(0, 200)}`)
    }
    await context.close()

    if (SHOTS) {
      const a = await open(LINK, { scheme: 'dark' })
      await a.page.waitForSelector('[data-team-header]', { timeout: 30000 }).catch(() => null)
      await shot(a.page, 'follow-header', 'dark')
      await a.context.close()
      const b = await open(LINK, { scheme: 'dark', storage: followed })
      await b.page.waitForSelector('[data-team-view]', { timeout: 30000 }).catch(() => null)
      await shot(b.page, 'team-view', 'dark')
      await b.context.close()
    }

    // The match centre is what it always was for a reader with no team in hand.
    const plain = await open(`/c/${SLUG}`)
    check(!(await plain.page.$('[data-team-header], [data-team-view], [data-team-pick]')) && Boolean(await plain.page.$('[data-public-fixture]')), 'without team= (and nothing followed) the public page is the match centre it always was')
    await plain.context.close()
  }

  // ---------------------------------------------------------------- 2
  head('2. A coach: "This is my team" waits for the organiser')
  let coachId = null, clubId = null, teamId = null
  {
    // No account: the tap leads to Create account and comes straight back.
    const stranger = await open(LINK)
    await stranger.page.waitForSelector(`[data-claim="${E.Lions}"]`, { timeout: 30000 })
    await Promise.all([stranger.page.waitForFunction(() => location.pathname === '/signup', { timeout: 30000 }).catch(() => null), tap(stranger.page, `[data-claim="${E.Lions}"]`)])
    const landed = new URL(stranger.page.url())
    check(landed.pathname === '/signup' && landed.searchParams.get('next') === MINE, '"This is my team" with no account goes to Create account, with the way back', `landed on ${landed.pathname}${landed.search}`)
    await stranger.context.close()

    coach = await createAccount(BASE, { first: 'Casey', last: 'Coachlink', email: COACH_EMAIL, mobile: '0400 008 931', next: MINE })
    check(coach.next === MINE, 'the new account is sent back to the team', `next: ${coach.next}`)
    const { page, context } = await open(MINE, { cookies: coach.browserCookies })
    try {
      await page.waitForSelector('[data-claim-pending]', { timeout: 30000 })
      const says = await text(page)
      check(/WAITING/i.test(says) && inc(says, `${TAG} Lions`), 'signed up: the claim is made without another tap, and it waits', says.slice(0, 160))
      check(await fits(page), 'the waiting page fits 375px')
      await shot(page, 'claim-pending', 'light')
      if (SHOTS) {
        const d = await open(MINE, { scheme: 'dark', cookies: coach.browserCookies })
        await d.page.waitForSelector('[data-claim-pending]', { timeout: 30000 }).catch(() => null)
        await shot(d.page, 'claim-pending', 'dark')
        await d.context.close()
      }
    } catch (e) {
      bad(`the claim: ${String(e.message).slice(0, 120)} — the page says: ${(await text(page)).slice(0, 200)}`)
    }
    const { data: claims } = await admin.from('entry_claims').select('id, status, profile_id').eq('entry_id', E.Lions)
    coachId = claims?.[0]?.profile_id ?? null
    check(claims?.length === 1 && claims[0].status === 'pending', 'one pending claim in the database', JSON.stringify(claims))
    const { data: entryNow } = await admin.from('competition_entries').select('academy_id, team_id').eq('id', E.Lions).single()
    check(entryNow.academy_id === null && entryNow.team_id === null, 'the team is nobody\'s yet')
    const { data: told } = await admin.from('notification_queue').select('profile_id, title, url').like('dedupe_key', `entry_claim:${claims?.[0]?.id}%`)
    check((told ?? []).some((n) => n.profile_id === LEAGUE_OWNER && n.url === `/competitions/${comp.id}?claims=1`), 'the organiser is notified, and the notification opens the competition', JSON.stringify(told))

    // A second person.
    other = await createAccount(BASE, { first: 'Otto', last: 'Otherlink', email: OTHER_EMAIL, mobile: '0400 008 932', next: MINE })
    const second = await open(MINE, { cookies: other.browserCookies })
    const taken = await second.page.waitForSelector('[data-claim-taken]', { timeout: 30000 }).catch(() => null)
    const secondSays = await text(second.page)
    check(Boolean(taken) && !/Casey|Coachlink|tournlink\.coach/i.test(secondSays), 'a second person cannot claim it too: "Claimed", and not a word about who', secondSays.slice(0, 160))
    await second.context.close()
    const pub = await open(LINK)
    await pub.page.waitForSelector('[data-team-header]', { timeout: 30000 }).catch(() => null)
    check(Boolean(await pub.page.$('[data-claimed]')) && !(await pub.page.$('[data-claim]')), 'the public page says "Claimed" and offers nothing')
    await pub.context.close()
    const { data: link } = await anon.rpc('public_team_link', { p_slug: SLUG })
    check(!/Casey|Coachlink|tournlink\.coach/i.test(JSON.stringify(link)), 'the public read names nobody')

    // A stranger's direct writes.
    const otherSession = JSON.parse(Buffer.from(other.cookies.map((c) => c.value).join('').replace(/^base64-/, ''), 'base64').toString('utf8'))
    const them = createClient(URL_, PUB, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${otherSession.access_token}` } } })
    const { error: w1 } = await them.from('entry_claims').insert({ competition_id: comp.id, entry_id: E.Tigers, profile_id: otherSession.user.id, status: 'approved' })
    const { data: ownClub } = await them.rpc('create_academy', { p_name: `${TAG} Sneaks`, p_type: 'club' })
    await them.from('competition_entries').update({ academy_id: ownClub }).eq('id', E.Lions)
    const { data: stillFree } = await admin.from('competition_entries').select('academy_id').eq('id', E.Lions).single()
    const { error: w3 } = await them.rpc('decide_entry_claim', { p_claim: claims?.[0]?.id, p_approve: true })
    const { error: w4 } = await them.rpc('finish_entry_claim', { p_entry: E.Lions })
    const { data: readClaims } = await them.from('entry_claims').select('id')
    const { error: w5 } = await them.rpc('tap_score', { p_fixture: F.LT, p_home: 9, p_away: 0, p_final: true })
    check(Boolean(w1) && stillFree.academy_id === null, "a stranger's direct write to claim a team is refused — the claims table and the entry itself", `claims insert: ${w1?.message ?? 'went in'}; entry: ${stillFree.academy_id}`)
    check(Boolean(w3) && Boolean(w4) && (readClaims ?? []).length === 0, 'nor can they approve a claim, finish one, or read who has claimed', `approve: ${w3?.message ?? 'ok'}; finish: ${w4?.message ?? 'ok'}; read ${readClaims?.length}`)
    check(Boolean(w5), 'nor enter a score', `tap_score: ${w5?.message ?? 'went in'}`)

    // The organiser: one tap.
    const org = await open(`/competitions/${comp.id}?claims=1`, { cookies: [sessionCookie(organiser.session)], storage: { 'squadroom.org': SPL } })
    try {
      await org.page.waitForSelector('[data-team-claims]', { timeout: 30000 })
      const card = await text(org.page, '[data-team-claim]')
      check(card.includes(`${TAG} Lions`) && card.includes('Casey Coachlink'), 'the organiser sees who is asking for which team', card)
      check(await fits(org.page), "the organiser's page fits 375px")
      if (SHOTS) await org.page.screenshot({ path: '.shots/simple/link-organiser-approve-light.png' })
      await tap(org.page, '[data-claim-approve]')
      await org.page.waitForFunction(() => !document.querySelector('[data-team-claims]'), { timeout: 20000 })
      const { data: after } = await admin.from('entry_claims').select('status, decided_by').eq('entry_id', E.Lions).single()
      check(after.status === 'approved' && after.decided_by === LEAGUE_OWNER, 'approved in one tap')
    } catch (e) {
      bad(`the organiser's approval: ${String(e.message).slice(0, 120)} — the page says: ${(await text(org.page)).slice(0, 240)}`)
    }
    await org.context.close()
    const { data: heard } = await admin.from('notification_queue').select('profile_id, url, title').like('dedupe_key', 'entry_claim_decided:%').eq('payload->>competition_id', comp.id)
    check((heard ?? []).some((n) => n.profile_id === coachId && n.url === MINE), 'the coach is told, and the notification opens their team', JSON.stringify(heard))

    // The coach comes back.
    try {
      await page.goto(`${BASE}${MINE}`, { waitUntil: 'networkidle2', timeout: 90000 })
      await page.waitForSelector('[data-claim-done]', { timeout: 40000 })
      teamId = await page.$eval('[data-claim-done]', (el) => el.getAttribute('data-claim-done'))
      const says = await text(page)
      check(Boolean(await page.$('[data-add-players]')) && Boolean(await page.$('[data-invite-parents]')) && /Add players/i.test(says) && /Invite parents/i.test(says), 'the coach lands on the team: "Add players" and "Invite parents"', says.slice(0, 200))
      check(await fits(page), "the coach's landing fits 375px")
      await shot(page, 'coach-landing', 'light')
      const { data: mine } = await admin.from('competition_entries').select('academy_id, team_id').eq('id', E.Lions).single()
      clubId = mine.academy_id
      const { data: club } = await admin.from('academies').select('name, type').eq('id', clubId ?? SPL).single()
      const { data: member } = await admin.from('academy_members').select('role').eq('academy_id', clubId ?? SPL).eq('profile_id', coachId).maybeSingle()
      const { data: squad } = await admin.from('teams').select('name, age_group').eq('id', mine.team_id ?? SPL).maybeSingle()
      check(mine.team_id === teamId && club?.name === `${TAG} Lions` && club?.type === 'club' && member?.role === 'owner' && squad?.age_group === 'U10', 'the entry is a real squad (U10) of a new one-team club the coach owns', JSON.stringify({ mine, club, member, squad }))
      const { data: cal } = await admin.from('events').select('id').eq('team_id', teamId).eq('competition_id', comp.id)
      check((cal ?? []).length === 2, "and its two games are in the squad's calendar", `events: ${cal?.length}`)
      // 0324 (Joey, 1 Dec 2026): a club founded by claiming one team is not asked for the second sign-in step
      // while it has one team and one person running it. Nothing is switched off here: the club still requires it.
      const coachSession = JSON.parse(Buffer.from(coach.cookies.map((c) => c.value).join('').replace(/^base64-/, ''), 'base64').toString('utf8'))
      asCoach = createClient(URL_, PUB, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${coachSession.access_token}` } } })
      const { data: origin } = await admin.from('academies').select('two_step_required, founded_by_claim').eq('id', clubId ?? SPL).single()
      const { data: exempt } = await asCoach.rpc('two_step_status')
      const { data: hub0, error: hub0Err } = await asCoach.from('academies').update({ suburb: null }).eq('id', clubId ?? SPL).select('id')
      check(origin?.two_step_required === true && origin?.founded_by_claim === true, 'the club requires two-step like every new club, and is marked as founded by a claim', JSON.stringify(origin))
      check(exempt?.required === false && exempt?.ok === false && (hub0 ?? []).length === 1, 'one team, one owner: the coach is not asked for a code, and has an owner\'s powers on a password alone', `status ${JSON.stringify(exempt)}; owner's write: ${hub0Err?.message ?? (hub0 ?? []).length}`)
      check(!(await page.$('[data-two-step-wall]')), 'no code screen on the way to the team')
      if (SHOTS) {
        const d = await open(MINE, { scheme: 'dark', cookies: coach.browserCookies })
        await d.page.waitForSelector('[data-claim-done]', { timeout: 30000 }).catch(() => null)
        await shot(d.page, 'coach-landing', 'dark')
        await d.context.close()
      }
      await Promise.all([page.waitForFunction((t) => location.pathname === `/admin/teams/${t}`, { timeout: 40000 }, teamId), tap(page, '[data-add-players]')])
      const sheet = await until(async () => { const t = await text(page); return /Add players/i.test(t) && (await page.$('input')) ? t : null }, 30000)
      check(Boolean(sheet), '"Add players" opens the squad with the existing add-players sheet already open', (await text(page)).slice(0, 200))
      await page.goto(`${BASE}${MINE}`, { waitUntil: 'networkidle2', timeout: 90000 })
      await page.waitForSelector('[data-invite-parents]', { timeout: 40000 })
      await Promise.all([page.waitForFunction((t) => location.pathname === `/admin/teams/${t}`, { timeout: 40000 }, teamId), tap(page, '[data-invite-parents]')])
      const inv = await page.waitForSelector('[data-invite-parents-open]', { timeout: 30000 }).catch(() => null)
      check(Boolean(inv), '"Invite parents" opens the existing invite screen (contacts are picked there, never synced)', (await text(page)).slice(0, 200))

      // An ordinary new club — the stranger's, made the ordinary way a moment ago — is asked, as ever.
      const { data: ordinary } = await them.rpc('two_step_status')
      const { data: sneaks } = await admin.from('academies').select('founded_by_claim').eq('id', ownClub).single()
      check(ordinary?.required === true && ordinary?.where === `${TAG} Sneaks` && sneaks?.founded_by_claim === false, 'an ordinary new club with one owner and no team is still asked', `status ${JSON.stringify(ordinary)}; ${JSON.stringify(sneaks)}`)
      // Nobody gives their own club the mark.
      await passTwoStep(admin, otherSession)
      await them.from('academies').update({ founded_by_claim: true }).eq('id', ownClub)
      const { data: forged } = await admin.from('academies').select('founded_by_claim').eq('id', ownClub).single()
      const { data: stillAsked } = await them.rpc('two_step_status')
      check(forged?.founded_by_claim === false && stillAsked?.required === true, "and its owner, second step done, cannot mark it as founded by a claim", `${JSON.stringify(forged)}; ${JSON.stringify(stillAsked)}`)

      // A second team: asked, as at any club — the screen and the database together.
      const { data: second, error: secondErr } = await admin.from('teams').insert({ academy_id: clubId, name: `${TAG} Lions U12`, age_group: 'U12', season: today.slice(0, 4), status: 'active', created_by: coachId }).select('id').single()
      const { data: grown } = await asCoach.rpc('two_step_status')
      const { data: hub1 } = await asCoach.from('academies').update({ suburb: null }).eq('id', clubId).select('id')
      check(!secondErr && grown?.required === true && grown?.where === `${TAG} Lions` && (hub1 ?? []).length === 0, 'with a second team the coach is asked, and has no owner\'s powers until the code', `${secondErr?.message ?? ''} status ${JSON.stringify(grown)}; owner's write touched ${(hub1 ?? []).length}`)
      await page.goto(`${BASE}/admin/teams/${teamId}`, { waitUntil: 'networkidle2', timeout: 90000 })
      const wall = await page.waitForSelector('[data-two-step-wall]', { timeout: 30000 }).catch(() => null)
      check(Boolean(wall), 'and the next page they open asks for the six-digit code', (await text(page)).slice(0, 160))
      // The normal flow from here: the code typed, the powers are back.
      try {
        await page.waitForSelector('[data-two-step-demo-code]', { timeout: 30000 })
        const code = await page.$eval('[data-two-step-demo-code]', (el) => el.innerText.replace(/\s+/g, ''))
        await page.type('[data-two-step-wall-code]', code)
        await tap(page, '[data-two-step-wall-verify]')
        await page.waitForFunction(() => !document.querySelector('[data-two-step-wall]'), { timeout: 30000 })
        const { data: hub2 } = await asCoach.from('academies').update({ suburb: null }).eq('id', clubId).select('id')
        check((hub2 ?? []).length === 1, 'asked once: the code typed, the wall goes and the powers are back')
      } catch (e) {
        bad(`typing the code: ${String(e.message).slice(0, 120)} — the page says: ${(await text(page)).slice(0, 200)}`)
      }
      await admin.from('two_step_passes').delete().eq('profile_id', coachId)
      await admin.from('trusted_devices').delete().eq('profile_id', coachId)
      await admin.from('teams').delete().eq('id', second?.id ?? SPL)
      const { data: shrunk } = await asCoach.rpc('two_step_status')
      check(shrunk?.required === true && shrunk?.where === `${TAG} Lions`, 'back to one team (and the pass gone): still asked — once asked, it stays asked (0333)', JSON.stringify(shrunk))

      // A second person running it.
      const expires = new Date(Date.now() + 300 * 864e5).toISOString().slice(0, 10)
      await admin.from('staff_clearances').insert({ academy_id: clubId, profile_id: otherSession.user.id, kind: 'wwcc', number: `${TAG}-2`, outcome: 'cleared', expires_on: expires, verified_by: coachId })
      const { error: adminErr } = await admin.from('academy_members').insert({ academy_id: clubId, profile_id: otherSession.user.id, role: 'admin', status: 'active' })
      const { data: two } = await asCoach.rpc('two_step_status')
      const { data: hub3 } = await asCoach.from('academies').update({ suburb: null }).eq('id', clubId).select('id')
      check(!adminErr && two?.required === true && two?.where === `${TAG} Lions` && (hub3 ?? []).length === 0, 'with a second admin the coach is asked, and has no owner\'s powers until the code', `${adminErr?.message ?? ''} status ${JSON.stringify(two)}; owner's write touched ${(hub3 ?? []).length}`)
    } catch (e) {
      bad(`the coach's return: ${String(e.message).slice(0, 140)} — the page says: ${(await text(page)).slice(0, 240)}`)
    }
    await context.close()
    // The stranger's own throwaway club, made only to try the direct write.
    if (ownClub) { await admin.from('academy_members').delete().eq('academy_id', ownClub); await admin.from('academies').delete().eq('id', ownClub) }
  }

  // ---------------------------------------------------------------- 3
  head('3. On the day: one tap per goal, full time, the ladder and the final')
  {
    const { page, context } = await open(`/competitions/${comp.id}?simple=on`, { cookies: [sessionCookie(organiser.session)], storage: { 'squadroom.org': SPL } })
    const fixture = async (id) => (await admin.from('fixtures').select('status, home_score, away_score, home_entry_id, away_entry_id').eq('id', id).single()).data
    const tally = async (id) => (await admin.from('fixture_tallies').select('home, away').eq('fixture_id', id).maybeSingle()).data
    const card = (key) => `[data-score-game="${F[key]}"]`
    const value = (key, side) => page.$eval(`${card(key)} [data-score-value="${side}"]`, (el) => el.innerText.trim())
    const fullTime = async (key) => {
      await tap(page, `${card(key)} [data-full-time]`)
      await page.waitForSelector(`${card(key)}[data-score-state="final"]`, { timeout: 20000 })
      return until(async () => { const f = await fixture(F[key]); return f.status === 'final' ? f : null }, 20000)
    }
    try {
      await page.waitForSelector('[data-score-list]', { timeout: 40000 })
      const n = await page.$$eval('[data-score-game]', (els) => els.length)
      const first = await text(page, card('LT'))
      check(n === 5 && first.includes(`${TAG} Lions`) && first.includes(`${TAG} Tigers`) && first.includes(kickOff(at('09:00'), TZ)), "the lean app's run sheet is today's five games, each two teams and a +", `${n} games; first: ${first}`)
      check(!(await page.$(`${card('FINAL')} [data-score-plus]`)) && /To be decided/.test(await text(page, card('FINAL'))), 'the Final waits for its teams: nothing to tap yet')
      check(await fits(page), 'the score list fits 375px')

      for (let i = 0; i < 3; i++) await tap(page, `${card('LT')} [data-score-plus="home"]`)
      check((await value('LT', 'home')) === '3' && (await value('LT', 'away')) === '0', 'three taps on "+" read 3–0 at once')
      const kept = await until(async () => { const t = await tally(F.LT); return t?.home === 3 ? t : null }, 15000)
      check(Boolean(kept), 'and the running score is kept in the database', JSON.stringify(await tally(F.LT)))
      await tap(page, `${card('LT')} [data-score-plus="away"]`)
      await tap(page, `${card('LT')} [data-score-minus="away"]`)
      check((await value('LT', 'away')) === '0', 'the small "−" takes a slip back')
      await shot(page, 'score-list', 'light')

      const lt = await fullTime('LT')
      check(lt?.home_score === 3 && lt?.away_score === 0, '"Full time" stores the result on the fixture: 3–0', JSON.stringify(lt))
      check((await tally(F.LT)) === null, 'and the running score is cleared')
      const { data: centre } = await anon.rpc('public_match_centre', { p_slug: SLUG })
      const groupA = (centre?.ladder?.U10 ?? []).filter((r) => r.group_label === 'A')
      check(groupA[0]?.entry_id === E.Lions && groupA[0]?.points === 3 && groupA[0]?.goal_difference === 3, 'the ladder moves: Lions top of Group A on 3 points', JSON.stringify(groupA.map((r) => [r.team_name, r.points])))
      if (SHOTS) {
        const d = await open(`/competitions/${comp.id}?simple=on`, { scheme: 'dark', cookies: [sessionCookie(organiser.session)], storage: { 'squadroom.org': SPL } })
        await d.page.waitForSelector('[data-score-list]', { timeout: 40000 }).catch(() => null)
        await shot(d.page, 'score-list', 'dark')
        await d.context.close()
      }

      // No signal: the tap is kept, and goes when the signal returns.
      await page.setOfflineMode(true)
      await tap(page, `${card('LH')} [data-score-plus="home"]`)
      const waiting = await page.waitForSelector('[data-score-waiting], [data-score-kept]', { timeout: 20000 }).catch(() => null)
      check(Boolean(waiting) && (await value('LH', 'home')) === '1', 'with the network cut a tap still counts, and says "Saved on phone"', (await text(page, card('LH'))))
      check((await tally(F.LH)) === null, 'nothing has reached the database')
      await page.setOfflineMode(false)
      await page.evaluate(() => window.dispatchEvent(new Event('online')))
      const arrived = await until(async () => { const t = await tally(F.LH); return t?.home === 1 ? t : null }, 45000)
      check(Boolean(arrived), 'the signal returns and the kept tap is sent', JSON.stringify(await tally(F.LH)))
      await page.waitForFunction(() => !document.querySelector('[data-score-waiting]'), { timeout: 30000 }).catch(() => null)
      const lh = await fullTime('LH')
      check(lh?.home_score === 1 && lh?.away_score === 0, 'full time on it: 1–0', JSON.stringify(lh))

      // The rest of the groups; the last one seeds the Final by itself.
      const th = await fullTime('TH')
      check(th?.home_score === 0 && th?.away_score === 0, 'a nil-all draw is one tap: "Full time"', JSON.stringify(th))
      const before = await fixture(F.FINAL)
      check(before.home_entry_id === null && before.away_entry_id === null, 'with one group game to play the Final still has no teams')
      for (let i = 0; i < 2; i++) await tap(page, `${card('BW')} [data-score-plus="away"]`)
      const bw = await fullTime('BW')
      check(bw?.home_score === 0 && bw?.away_score === 2, 'the last group game: 0–2', JSON.stringify(bw))
      const final = await until(async () => { const f = await fixture(F.FINAL); return f.home_entry_id ? f : null }, 15000)
      check(final?.home_entry_id === E.Lions && final?.away_entry_id === E.Wolves, 'the Final has its two real teams, with nobody asked: Lions v Wolves', JSON.stringify(final))
      const seeded = await until(async () => { const t = await text(page, card('FINAL')); return t.includes(`${TAG} Lions`) && t.includes(`${TAG} Wolves`) ? t : null }, 30000)
      check(Boolean(seeded) && Boolean(await page.$(`${card('FINAL')} [data-score-plus]`)), "and the organiser's list shows them, ready to score", await text(page, card('FINAL')))
    } catch (e) {
      bad(`the score list: ${String(e.message).slice(0, 140)} — the page says: ${(await text(page)).slice(0, 240)}`)
    }
    await context.close()

    // What a follower sees now.
    const fan = await open(`/c/${SLUG}`, { storage: followed })
    try {
      await fan.page.waitForSelector(`[data-team-view="${E.Lions}"]`, { timeout: 30000 })
      const results = await fan.page.$$eval('[data-team-result]', (els) => els.map((e) => e.innerText.replace(/\s+/g, ' ')))
      const us = await fan.page.$eval('[data-us="1"]', (el) => ({ points: el.getAttribute('data-points'), position: el.getAttribute('data-position') }))
      const next = await text(fan.page, '[data-next-game]')
      check(results.length === 2 && results.some((r) => /Tigers 3–0 W/.test(r)) && results.some((r) => /Hawks 1–0 W/.test(r)), "the follower's page shows the results: 3–0 W, 1–0 W", JSON.stringify(results))
      check(us.points === '6' && us.position === '1', 'the ladder: first, on 6 points', JSON.stringify(us))
      check(inc(next, `v ${TAG} Wolves`) && inc(next, kickOff(at('11:00'), TZ)), 'and the next game is the Final, v Wolves at 11:00 am', next)
      const res = await fetch(`${BASE}/c/${SLUG}/calendar/${E.Lions}.ics`)
      check(((await res.text()).match(/BEGIN:VEVENT/g) ?? []).length === 3, 'the calendar file now has the Final too')
    } catch (e) {
      bad(`the follower's page after the games: ${String(e.message).slice(0, 140)} — the page says: ${(await text(fan.page)).slice(0, 240)}`)
    }
    await fan.context.close()
  }

  // ---------------------------------------------------------------- 4
  head('4. The organiser\'s switch: a team to tap without the link naming one')
  {
    await admin.from('competitions').update({ team_links: true }).eq('id', comp.id)
    const { data: link } = await anon.rpc('public_team_link', { p_slug: SLUG })
    check(link?.team_links === true && link.entries.length === 5 && link.entries.find((e) => e.id === E.Lions)?.claimed === true && link.entries.find((e) => e.id === E.Tigers)?.claimed === false, 'team_links on: the public read says so, five teams, Lions taken, Tigers free')
    // The page is cached for a minute outside dev; ask until it has the switch.
    let page, context
    const shown = await until(async () => {
      if (context) await context.close()
      ;({ page, context } = await open(`/c/${SLUG}`))
      return (await page.$('[data-team-pick]')) ? true : null
    }, 75000, 5000)
    check(Boolean(shown), 'the plain address offers "Your team": the division\'s teams to tap')
    if (shown) {
      await tap(page, `[data-team-chip="${E.Tigers}"]`)
      const header = await page.waitForSelector(`[data-team-header="${E.Tigers}"]`, { timeout: 15000 }).catch(() => null)
      check(Boolean(header) && Boolean(await page.$(`[data-follow="${E.Tigers}"]`)) && Boolean(await page.$(`[data-claim="${E.Tigers}"]`)), 'a tap on a team: its header, "Follow" and "This is my team"')
      check(await fits(page), 'fits 375px')
    }
    await context?.close()
  }
} finally {
  await browser.close()
  await cleanup()
}

const { data: left } = await admin.from('competitions').select('id').like('name', `${TAG} %`)
const { data: leftClubs } = await admin.from('academies').select('id').like('name', `${TAG} %`)
check((left ?? []).length === 0 && (leftClubs ?? []).length === 0, 'everything made here is gone')
console.log(`\n  ${passed} passed, ${failed} failed`)
console.log(process.exitCode ? '\n\x1b[31mTHE TOURNAMENT LINK IS WRONG\x1b[0m\n' : '\n\x1b[32mall good\x1b[0m\n')
