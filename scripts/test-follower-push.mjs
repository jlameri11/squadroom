// Run: node --env-file=.env.local scripts/test-follower-push.mjs
//   (needs the app running — npm run dev, or serve:test; SHOTS=1 saves the
//   team view with the button, with notifications on, blocked and on an
//   iPhone that has not installed the page, at 375px, light and dark, into
//   .shots/simple/)
//
// Joey, 1 Dec 2026: "Followers: 'Get notifications' becomes phone push with no
// account: game time or field changes, called off, results. Account sign-in
// stays optional." (0327–0328)
//
// A throwaway published tournament run by the SPL with its team links on —
// Lions, Tigers, Hawks, Bears, all on tomorrow at a park nobody real uses —
// and four browsers that exist only as push addresses under `.invalid`
// (RFC 2606: a name that can never resolve, so nothing here can reach a real
// push service or a real phone):
//
//     A, B  follow Lions      C  follows Lions AND Tigers      D  follows Bears
//
// HOW IT IS PROVEN — read this before trusting a tick:
//   · Subscribing is driven two ways: the anon-callable function called by a
//     client with no session, and the page itself at 375px with the browser's
//     push API replaced by a stand-in (headless Chromium has no push service
//     to register with). The stand-in hands the page a subscription; the page
//     does everything else for real — the button, the request, the row.
//   · What a follower is sent is asserted on the QUEUE ROWS the database
//     writes (`follower_pushes`), made by the organiser's real actions
//     (reschedule_fixture, postpone_fixture, call_off_fixtures, tap_score).
//   · Sending is the real drain (`lib/push/followers.ts`, the function the
//     Netlify sender calls) run here with a RECORDING sender in place of
//     web-push: it shows what would go over the wire and lets one address
//     answer 410. No real push is delivered by this suite, to anything.
//
// Everything made here is removed with the tournament.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
import webpush from 'web-push'
import { signInBoth, passTwoStep } from './_auth.mjs'
import { resolveBaseUrl } from './_base-url.mjs'
import { placeDate, zonedToUtc } from '../lib/time.ts'
import { drainFollowerPushes } from '../lib/push/followers.ts'

const BASE = await resolveBaseUrl()
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const PUB = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const stranger = () => createClient(URL_, PUB, { auth: { persistSession: false, autoRefreshToken: false } })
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
const TAG = 'FOLLOWPUSH'
const SLUG = 'followpush-cup'
const TZ = 'Australia/Sydney'
const CHILD = `${TAG} Child Surname`
const KEY = 'k'.repeat(87)
const AUTH = 'a'.repeat(22)
const endpoint = (who) => `https://followpush-${who}.push.invalid/wpush/v2/${who.repeat(24)}`
const A = endpoint('a'), B = endpoint('b'), C = endpoint('c'), D = endpoint('d'), UI = endpoint('u')

async function cleanup() {
  const { data: comps } = await admin.from('competitions').select('id').like('name', `${TAG} %`)
  for (const c of comps ?? []) await admin.from('competitions').delete().eq('id', c.id)
}
await cleanup()

// ------------------------------------------------------------------ the tournament
const tomorrow = placeDate(new Date(Date.now() + 864e5), TZ)
const at = (time) => zonedToUtc(tomorrow, time, TZ).toISOString()
/** The database's own wording of a kick-off: "Sat 5 Dec, 9:40am". */
const when = (iso) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]))
  return `${p.weekday} ${p.day} ${p.month}, ${p.hour}:${p.minute}${p.dayPeriod.toLowerCase().replace(/[^apm]/g, '')}`
}
const day = (iso) => when(iso).split(',')[0]

const { data: comp, error: compErr } = await admin.from('competitions').insert({
  organiser_id: SPL, name: `${TAG} Cup`, type: 'tournament', season: tomorrow.slice(0, 4), status: 'active', mode: 'managed', visibility: 'participants',
  created_by: LEAGUE_OWNER, public_slug: SLUG, published_at: new Date().toISOString(), starts_on: tomorrow, ends_on: tomorrow, team_links: true,
}).select('id').single()
if (compErr) { console.log(`  could not make the tournament: ${compErr.message}`); await cleanup(); process.exit(1) }
const E = {}
for (const name of ['Lions', 'Tigers', 'Hawks', 'Bears']) {
  const { data, error } = await admin.from('competition_entries').insert({ competition_id: comp.id, display_name: `${TAG} ${name}`, division: 'U10', group_label: 'A' }).select('id').single()
  if (error) { console.log(`  could not enter ${name}: ${error.message}`); await cleanup(); process.exit(1) }
  E[name] = data.id
}
const F = {}
const game = async (key, home, away, time, field) => {
  // The notes carry a child's name on purpose: nothing a follower is sent may repeat it.
  const { data, error } = await admin.from('fixtures').insert({
    competition_id: comp.id, division: 'U10', group_label: 'A', round: 'Round', duration_mins: 20, venue_label: `${TAG} Park`,
    home_entry_id: E[home], away_entry_id: E[away], starts_at: at(time), field_label: field, notes: `${CHILD} is injured`,
  }).select('id').single()
  if (error) { console.log(`  could not draw ${key}: ${error.message}`); await cleanup(); process.exit(1) }
  F[key] = data.id
}
await game('LT', 'Lions', 'Tigers', '09:00', 'Field 1')
await game('HB', 'Hawks', 'Bears', '09:00', 'Field 2')
await game('LH', 'Lions', 'Hawks', '09:40', 'Field 1')
await game('LB', 'Lions', 'Bears', '10:20', 'Field 1')
await game('TH', 'Tigers', 'Hawks', '10:20', 'Field 2')

const LINK = `/c/${SLUG}?division=U10&team=${E.Lions}`
const TEAM_URL = (entry) => `/c/${SLUG}?team=${entry}`

const organiser = await signInBoth(admin, (await admin.auth.admin.getUserById(LEAGUE_OWNER)).data.user.email)
if (!organiser) { console.log("  could not sign in — the project's auth rate limit, not a failure"); await cleanup(); process.exit(2) }
await passTwoStep(admin, organiser.session).catch(() => {})

// ------------------------------------------------------------------ reading the queue
const followers = async (entry) => (await admin.from('team_followers').select('id, endpoint, entry_id, delivered_at').eq('competition_id', comp.id).match(entry ? { entry_id: entry } : {})).data ?? []
const idOf = async (ep, entry) => (await admin.from('team_followers').select('id').eq('endpoint', ep).eq('entry_id', entry).maybeSingle()).data?.id ?? null
let seenBefore = new Set()
/** The lines queued since the last look, each with the address it is for. */
async function fresh() {
  const { data: rows } = await admin.from('follower_pushes').select('id, follower_id, fixture_id, entry_id, kind, title, body, url, tag, sent_at').eq('competition_id', comp.id)
  const { data: subs } = await admin.from('team_followers').select('id, endpoint').eq('competition_id', comp.id)
  const where = new Map((subs ?? []).map((s) => [s.id, s.endpoint]))
  const out = (rows ?? []).filter((r) => !seenBefore.has(r.id)).map((r) => ({ ...r, to: where.get(r.follower_id) }))
  for (const r of rows ?? []) seenBefore.add(r.id)
  return out
}
const to = (rows, ep) => rows.filter((r) => r.to === ep)
const show = (rows) => JSON.stringify(rows.map((r) => `${r.to?.slice(19, 20)}: ${r.title} | ${r.body}`))

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= window.innerWidth + 1)
const text = (page, sel = 'body') => page.$eval(sel, (el) => el.innerText.replace(/\s+/g, ' ')).catch(() => '')
const tap = (page, sel) => page.$eval(sel, (el) => { el.scrollIntoView({ block: 'center' }); el.click() })
const shot = async (page, name, scheme) => { if (SHOTS) await page.screenshot({ path: `.shots/simple/follow-push-${name}-${scheme}.png`, fullPage: true }) }
const until = async (fn, ms = 20000, every = 400) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(every) } }

/**
 * The team view at 375×812 as somebody who follows Lions and has no account.
 * `push` says what the browser can do: 'ready' (asks, and says yes), 'granted'
 * (already said yes), 'denied', or 'iphone' (Safari, not installed: no push
 * API at all). The stand-in replaces only what headless Chromium lacks — a
 * push service to register with.
 */
async function openTeam({ scheme = 'light', push = 'ready', storage = {}, watch = null } = {}) {
  const context = await browser.createBrowserContext()
  const page = await context.newPage()
  await page.setViewport({ width: 375, height: 812 })
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }])
  if (push === 'iphone') await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')
  await page.evaluateOnNewDocument((s, mode, ep, key, auth) => {
    try { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v) } catch {}
    if (mode === 'iphone') {
      try { delete window.PushManager } catch {}
      try { Object.defineProperty(window, 'PushManager', { value: undefined, configurable: true }); delete window.PushManager } catch {}
      return
    }
    // A browser remembers its answer and its subscription across a reload; so does the stand-in.
    const kept = (k) => { try { return localStorage.getItem(k) } catch { return null } }
    const keep = (k, v) => { try { localStorage.setItem(k, v) } catch {} }
    let permission = kept('__push_permission') ?? (mode === 'ready' ? 'default' : mode)
    const subscription = { endpoint: ep, toJSON: () => ({ endpoint: ep, keys: { p256dh: key, auth } }), unsubscribe: async () => true }
    let subscribed = mode === 'granted' || kept('__push_subscribed') === '1'
    const registration = { pushManager: { getSubscription: async () => (subscribed ? subscription : null), subscribe: async () => { subscribed = true; keep('__push_subscribed', '1'); window.__subscribed = true; return subscription } } }
    class FakeNotification {
      static get permission() { return permission }
      static async requestPermission() { if (permission === 'default') { permission = 'granted'; keep('__push_permission', 'granted') } window.__asked = true; return permission }
    }
    Object.defineProperty(window, 'Notification', { value: FakeNotification, configurable: true, writable: true })
    if (!('PushManager' in window)) Object.defineProperty(window, 'PushManager', { value: function PushManager() {}, configurable: true })
    const sw = { register: async () => registration, ready: Promise.resolve(registration), getRegistration: async () => registration, addEventListener() {}, removeEventListener() {} }
    Object.defineProperty(Navigator.prototype, 'serviceWorker', { get: () => sw, configurable: true })
  }, { 'squadroom.follow': JSON.stringify({ [SLUG]: E.Lions }), ...storage }, push, UI, KEY, AUTH)
  if (watch) page.on('request', (r) => watch.push({ url: r.url(), method: r.method(), auth: r.headers().authorization ?? '', cookie: r.headers().cookie ?? '' }))
  await page.goto(`${BASE}${LINK}`, { waitUntil: 'networkidle2', timeout: 90000 })
  await page.waitForSelector(`[data-team-view="${E.Lions}"]`, { timeout: 30000 })
  await page.waitForSelector('[data-follow-push]:not([data-follow-push="checking"])', { timeout: 15000 })
  return { page, context }
}

try {
  // ---------------------------------------------------------------- 1
  head('1. "Get notifications" with no account — the function, called by a client with no session')
  {
    const s = stranger()
    const first = await s.rpc('follow_team_push', { p_slug: SLUG, p_entry: E.Lions, p_endpoint: A, p_p256dh: KEY, p_auth: AUTH })
    check(!first.error && first.data?.state === 'on', 'a stranger asks for pushes about Lions and is answered "on" — no sign-in, no account', `${first.error?.message ?? JSON.stringify(first.data)}`)
    await s.rpc('follow_team_push', { p_slug: SLUG, p_entry: E.Lions, p_endpoint: A, p_p256dh: KEY, p_auth: AUTH })
    check((await followers(E.Lions)).filter((f) => f.endpoint === A).length === 1, 'asked twice from the same browser, it is one row')
    for (const [ep, team] of [[B, 'Lions'], [C, 'Lions'], [C, 'Tigers'], [D, 'Bears']]) {
      const { error } = await s.rpc('follow_team_push', { p_slug: SLUG, p_entry: E[team], p_endpoint: ep, p_p256dh: KEY, p_auth: AUTH })
      if (error) bad(`browser ${ep.slice(19, 20)} could not follow ${team}: ${error.message}`)
    }
    check((await followers()).length === 5, 'A and B follow Lions, C follows Lions and Tigers, D follows Bears: five rows', `rows: ${(await followers()).length}`)

    const read = await s.from('team_followers').select('id').limit(1)
    const write = await s.from('team_followers').insert({ competition_id: comp.id, entry_id: E.Hawks, endpoint: A, p256dh: KEY, auth: AUTH })
    const queue = await s.from('follower_pushes').select('id').limit(1)
    check(Boolean(read.error) && Boolean(write.error) && Boolean(queue.error), 'the stranger reads and writes neither table directly', `read ${read.error?.message ?? 'ALLOWED'}, write ${write.error?.message ?? 'ALLOWED'}, queue ${queue.error?.message ?? 'ALLOWED'}`)
    const orgRead = await organiser.client.from('team_followers').select('id').limit(1)
    check(Boolean(orgRead.error), 'nor does the organiser: who follows a team is nobody\'s to list', `organiser read: ${orgRead.error?.message ?? 'ALLOWED'}`)

    const refused = []
    for (const [why, ep] of [['http', 'http://followpush-x.push.invalid/wpush/v2/xxxxxxxxxxxx'], ['not a push service', 'https://example.com/push/xxxxxxxxxxxxxxxx'], ['localhost', 'https://localhost/push/xxxxxxxxxxxxxxxxxxxx'], ['a push service as a login', 'https://fcm.googleapis.com@example.com/fcm/send/xxxxxxxx']]) {
      const { error } = await s.rpc('follow_team_push', { p_slug: SLUG, p_entry: E.Lions, p_endpoint: ep, p_p256dh: KEY, p_auth: AUTH })
      if (!error) refused.push(why)
    }
    check(refused.length === 0, 'an address that is not https on a real push service is refused (http, another site, localhost, a push service\'s name used as a login)', `accepted: ${refused.join(', ')}`)
    const real = []
    for (const ep of ['https://fcm.googleapis.com/fcm/send/dQw4:APA91bExample_-0123456789', 'https://updates.push.services.mozilla.com/wpush/v2/gAAAAABexample0123456789', 'https://web.push.apple.com/QExample0123456789abcdef', 'https://wns2-by3p.notify.windows.com/w/?token=BQYAAAExample%2f0123456789']) {
      const { error } = await s.rpc('follow_team_push', { p_slug: SLUG, p_entry: E.Hawks, p_endpoint: ep, p_p256dh: KEY, p_auth: AUTH })
      if (error) real.push(`${new URL(ep).host}: ${error.message}`)
      // Taken straight back out: these hosts are real, and nothing here may ever be sent to them.
      await s.rpc('unfollow_team_push', { p_entry: E.Hawks, p_endpoint: ep })
    }
    check(real.length === 0 && (await followers(E.Hawks)).length === 0, 'the four services browsers use are accepted — Chrome/Android, Firefox, Safari, Edge (and removed again at once)', real.join('; '))

    await admin.from('competitions').update({ team_links: false }).eq('id', comp.id)
    const off = await s.rpc('follow_team_push', { p_slug: SLUG, p_entry: E.Hawks, p_endpoint: A, p_p256dh: KEY, p_auth: AUTH })
    await admin.from('competitions').update({ team_links: true, published_at: null }).eq('id', comp.id)
    const unpublished = await s.rpc('follow_team_push', { p_slug: SLUG, p_entry: E.Hawks, p_endpoint: A, p_p256dh: KEY, p_auth: AUTH })
    await admin.from('competitions').update({ published_at: new Date().toISOString() }).eq('id', comp.id)
    check(off.error?.message === 'no such team' && unpublished.error?.message === 'no such team', 'team links off, or not published: refused, in the words a wrong address gets', `off: ${off.error?.message ?? 'ALLOWED'}; unpublished: ${unpublished.error?.message ?? 'ALLOWED'}`)
  }

  // ---------------------------------------------------------------- 2
  head('2. The page at 375px: the button, on, stop — and where the browser cannot')
  {
    const seen = []
    const { page, context } = await openTeam({ watch: seen })
    try {
      const block = await text(page, '[data-follow-push]')
      check(Boolean(await page.$('[data-push-on]')) && /Get notifications/.test(block) && /No account needed/.test(block), 'a follower sees "Get notifications" and what it is for, no account needed', `block: ${block}`)
      const account = await page.$eval('[data-get-notifications]', (a) => [a.innerText, a.getAttribute('href'), getComputedStyle(a).fontSize])
      check(/sign in/i.test(account[0]) && account[1] === `/signin?next=${encodeURIComponent(LINK)}` && parseFloat(account[2]) <= 14, 'the account sign-in is still there, small and second, and comes back to this address', `link: ${JSON.stringify(account)}`)
      check(await fits(page), 'the team view with the button fits 375px')
      await shot(page, 'off', 'light')

      seen.length = 0
      await tap(page, '[data-push-on]')
      await page.waitForSelector('[data-follow-push="on"]', { timeout: 15000 }).catch(() => null)
      const on = await text(page, '[data-follow-push]')
      const asked = await page.evaluate(() => [window.__asked === true, window.__subscribed === true])
      check(asked[0] && asked[1] && /Notifications on for FOLLOWPUSH Lions/.test(on) && /Stop notifications/.test(on), 'one tap: the browser is asked for permission, subscribes, and the page says "Notifications on for FOLLOWPUSH Lions"', `asked ${asked}; block: ${on}`)
      const row = await until(async () => (await idOf(UI, E.Lions)))
      check(Boolean(row), 'and that browser\'s subscription is stored against the team')
      const calls = seen.filter((r) => r.method === 'POST' && /\/rest\/v1\/rpc\/follow_team_push/.test(r.url))
      const cookies = await page.cookies()
      check(calls.length === 1 && calls[0].auth === `Bearer ${PUB}` && !cookies.some((c) => /^sb-/.test(c.name)), 'the request carried the public key only — no session, and no sign-in cookie was set', `calls ${calls.length}, auth ${calls[0]?.auth?.slice(0, 24)}…, cookies ${cookies.map((c) => c.name)}`)
      check(await fits(page), 'on, it still fits 375px')
      await shot(page, 'on', 'light')

      await page.reload({ waitUntil: 'networkidle2' })
      check(Boolean(await page.waitForSelector('[data-follow-push="on"]', { timeout: 15000 }).catch(() => null)), 'a reload still says on')

      await tap(page, '[data-push-off]')
      await page.waitForSelector('[data-follow-push="off"]', { timeout: 15000 }).catch(() => null)
      const gone = await until(async () => !(await idOf(UI, E.Lions)))
      check(Boolean(gone) && Boolean(await page.$('[data-push-on]')), '"Stop notifications" on the same phone removes the row, and the button is back')

      // Stop following the team: the pushes stop with it.
      await tap(page, '[data-push-on]')
      await until(async () => (await idOf(UI, E.Lions)))
      await tap(page, `[data-following="${E.Lions}"]`)
      const unfollowed = await until(async () => !(await idOf(UI, E.Lions)))
      check(Boolean(unfollowed), 'tapping "Following ✓" to stop following the team stops its pushes too')
    } finally { await context.close() }

    for (const scheme of ['dark']) {
      const d = await openTeam({ scheme })
      try {
        await tap(d.page, '[data-push-on]')
        await d.page.waitForSelector('[data-follow-push="on"]', { timeout: 15000 }).catch(() => null)
        check(await fits(d.page), 'dark, on: fits 375px')
        await shot(d.page, 'on', 'dark')
        await tap(d.page, '[data-push-off]')
        await until(async () => !(await idOf(UI, E.Lions)))
      } finally { await d.context.close() }
    }

    const denied = await openTeam({ push: 'denied' })
    try {
      const line = await text(denied.page, '[data-push-cannot]')
      check(/blocked/i.test(line) && /settings/i.test(line) && !(await denied.page.$('[data-push-on]')) && Boolean(await denied.page.$('[data-get-notifications]')), 'permission denied: one plain line — blocked, allow it in the browser\'s settings — and the sign-in link', `line: ${line}`)
      check(await fits(denied.page), 'fits 375px')
      await shot(denied.page, 'denied', 'light')
    } finally { await denied.context.close() }

    for (const scheme of ['light', 'dark']) {
      const iphone = await openTeam({ push: 'iphone', scheme })
      try {
        const line = await text(iphone.page, '[data-push-cannot]')
        const manifest = await iphone.page.$eval('link[rel="manifest"]', (l) => l.getAttribute('href')).catch(() => null)
        if (scheme === 'light') {
          check(/Add to Home Screen/.test(line) && /first/.test(line) && !(await iphone.page.$('[data-push-on]')) && Boolean(await iphone.page.$('[data-get-notifications]')), 'an iPhone in Safari, not installed: "add this page to your Home Screen first", and the sign-in link', `line: ${line}`)
          check(manifest === `/c/${SLUG}/follow.webmanifest?team=${E.Lions}`, 'and Add to Home Screen is pointed at this team, not the app\'s front door', `manifest: ${manifest}`)
          const res = await fetch(`${BASE}${manifest}`)
          const json = await res.json().catch(() => null)
          check(res.status === 200 && json?.start_url === TEAM_URL(E.Lions) && json?.display === 'standalone', 'the installed page starts on the team', `status ${res.status}, ${JSON.stringify(json)?.slice(0, 120)}`)
        }
        check(await fits(iphone.page), `${scheme}: fits 375px`)
        await shot(iphone.page, 'iphone', scheme)
      } finally { await iphone.context.close() }
    }
  }

  // ---------------------------------------------------------------- 3
  head('3. What a follower is sent (the queue rows the organiser\'s own actions make)')
  await fresh()
  {
    // --- the time changes
    const moved = at('09:20')
    const r1 = await organiser.client.rpc('reschedule_fixture', { p_fixture: F.LT, p_starts_at: moved })
    if (r1.error) bad(`the organiser could not move the game: ${r1.error.message}`)
    let rows = await fresh()
    check(rows.length === 3 && [A, B, C].every((ep) => to(rows, ep).length === 1) && to(rows, D).length === 0,
      'Lions v Tigers moves: exactly one line each for A, B and C (C follows both sides and still gets one), none for D', show(rows))
    const want = `New time: ${when(moved)} · Field 1 · ${TAG} Park`
    check(rows.every((r) => r.kind === 'time' && r.title === `${TAG} Lions v ${TAG} Tigers` && r.body === want), `the words: "${TAG} Lions v ${TAG} Tigers" — "${want}"`, show(rows))
    check(to(rows, A)[0]?.url === TEAM_URL(E.Lions) && rows.every((r) => r.url.startsWith(`/c/${SLUG}?team=`)), 'a tap opens the team link the phone follows')

    // --- the field changes
    const r2 = await organiser.client.rpc('reschedule_fixture', { p_fixture: F.LT, p_starts_at: moved, p_field: 'Field 3' })
    if (r2.error) bad(`the organiser could not change the field: ${r2.error.message}`)
    rows = await fresh()
    check(rows.length === 3 && rows.every((r) => r.kind === 'field' && r.body === `New field: Field 3 · ${TAG} Park · ${when(moved)}`), `the field changes: one line each — "New field: Field 3 · ${TAG} Park · ${when(moved)}"`, show(rows))

    // --- saved again with nothing changed: nothing
    await organiser.client.rpc('reschedule_fixture', { p_fixture: F.LT, p_starts_at: moved, p_field: 'Field 3' })
    await admin.from('fixtures').update({ notes: `${CHILD} is fine now` }).eq('id', F.LT)
    rows = await fresh()
    check(rows.length === 0, 'the same time and field saved again, and a note edited: nothing is sent', show(rows))

    // --- a game nobody of A, B, C follows
    const r3 = await organiser.client.rpc('reschedule_fixture', { p_fixture: F.HB, p_starts_at: at('09:10') })
    if (r3.error) bad(`the organiser could not move Hawks v Bears: ${r3.error.message}`)
    rows = await fresh()
    check(rows.length === 1 && to(rows, D).length === 1 && rows[0].title === `${TAG} Hawks v ${TAG} Bears`, "Hawks v Bears moves: D (Bears) hears it; the Lions' and Tigers' followers are sent nothing", show(rows))

    // --- the result
    const r4 = await organiser.client.rpc('tap_score', { p_fixture: F.LT, p_home: 2, p_away: 1, p_final: true })
    if (r4.error) bad(`the organiser could not enter full time: ${r4.error.message}`)
    rows = await fresh()
    check(rows.length === 3 && [A, B, C].every((ep) => to(rows, ep).length === 1) && rows.every((r) => r.kind === 'result' && r.body === 'Full time: 2–1' && r.title === `${TAG} Lions v ${TAG} Tigers`),
      'full time entered: one line each — "Full time: 2–1"', show(rows))
    await organiser.client.rpc('tap_score', { p_fixture: F.LT, p_home: 2, p_away: 1, p_final: true })
    await admin.from('fixtures').update({ referee_verified_at: new Date().toISOString() }).eq('id', F.LT)
    rows = await fresh()
    check(rows.length === 0, 'full time sent twice, and the result confirmed afterwards: not sent again', show(rows))

    // --- a division that hides its scores says it was played, and no more
    await admin.from('competition_divisions').upsert({ competition_id: comp.id, division: 'U10', scores_public: false }, { onConflict: 'competition_id,division' })
    await admin.from('fixtures').update({ status: 'final', home_score: 4, away_score: 0 }).eq('id', F.TH)
    rows = await fresh()
    check(rows.length === 1 && to(rows, C).length === 1 && rows[0].body === 'Full time' && !/4|0/.test(rows[0].body), 'a division that hides scores: "Full time", and no score', show(rows))
    await admin.from('competition_divisions').delete().eq('competition_id', comp.id)

    // --- one game called off, then back on
    const r5 = await organiser.client.rpc('postpone_fixture', { p_fixture: F.LH, p_reason: 'ground_closed', p_cancel: true })
    if (r5.error) bad(`the organiser could not call the game off: ${r5.error.message}`)
    rows = await fresh()
    check(rows.length === 3 && rows.every((r) => r.kind === 'off' && r.title === `${TAG} Lions v ${TAG} Hawks` && r.body === `Called off: ground closed · was ${when(at('09:40'))}`),
      `Lions v Hawks called off: one line each — "Called off: ground closed · was ${when(at('09:40'))}"`, show(rows))
    const r6 = await organiser.client.rpc('reschedule_fixture', { p_fixture: F.LH, p_starts_at: at('09:40') })
    if (r6.error) bad(`the organiser could not put the game back on: ${r6.error.message}`)
    rows = await fresh()
    check(rows.length === 3 && rows.every((r) => r.kind === 'back' && r.body === `Back on: ${when(at('09:40'))} · Field 1 · ${TAG} Park`), 'and put back on: one line each — "Back on: …"', show(rows))

    // --- the whole day called off: one line a phone, not one a game
    const r7 = await organiser.client.rpc('call_off_fixtures', { p_competition: comp.id, p_date: tomorrow, p_reason: 'wet_weather', p_cancel: true })
    if (r7.error) bad(`the organiser could not call the day off: ${r7.error.message}`)
    rows = await fresh()
    const lions = `2 games called off: wet weather · ${day(at('09:40'))}`
    check(rows.length === 4 && [A, B, C, D].every((ep) => to(rows, ep).length === 1), `the day called off (${r7.data?.affected} games): one line a phone, not one a game`, show(rows))
    check(to(rows, A)[0]?.title === `${TAG} Lions` && to(rows, A)[0]?.body === lions && to(rows, D)[0]?.title === `${TAG} Bears` && to(rows, D)[0]?.body === lions,
      `the words: "${TAG} Lions" — "${lions}"`, show(rows))

    // --- nothing in any of it names a child
    const { data: all } = await admin.from('follower_pushes').select('title, body, url, tag').eq('competition_id', comp.id)
    const said = JSON.stringify(all ?? [])
    check((all ?? []).length >= 17 && !said.includes('Child') && !said.includes('injured') && !/@|profile/i.test(said), `${(all ?? []).length} lines in all, and none repeats the game's notes (a child's name was in them)`)
    check((all ?? []).every((l) => !/\n/.test(l.body) && l.body.length <= 80), 'every one is a single short line')
  }

  // ---------------------------------------------------------------- 4
  head('4. The sender: the real drain, with a recording sender in place of web-push')
  {
    // Anything due that is not ours belongs to a real phone: it goes through
    // the real web-push, exactly as the deployed sender would send it.
    if (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
      webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? 'mailto:hello@squadroom.app', process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY)
    }
    const wire = []
    const send = async (subscription, payload) => {
      if (!/^https:\/\/followpush-[a-z]\.push\.invalid\//.test(subscription.endpoint)) return webpush.sendNotification(subscription, payload)
      // B's browser has thrown its subscription away: the push service says 410.
      if (subscription.endpoint === B) throw Object.assign(new Error('gone'), { statusCode: 410 })
      wire.push({ to: subscription.endpoint, keys: subscription.keys, ...JSON.parse(payload) })
    }
    const bId = await idOf(B, E.Lions)
    const { count: due } = await admin.from('follower_pushes').select('*', { count: 'exact', head: true }).eq('competition_id', comp.id).is('sent_at', null)
    const result = await drainFollowerPushes(admin, send)
    const mine = (ep) => wire.filter((w) => w.to === ep)
    check(result.claimed >= due && mine(A).length === 6 && mine(C).length === 7 && mine(D).length === 2,
      `drained ${due} waiting lines: A is sent its 6 (time, field, result, off, back on, day off), C its 7, D its 2`, `result ${JSON.stringify(result)}; A ${mine(A).length}, C ${mine(C).length}, D ${mine(D).length}`)
    const first = mine(A).find((w) => /^New time/.test(w.body))
    check(first && first.title === `${TAG} Lions v ${TAG} Tigers` && first.url === TEAM_URL(E.Lions) && first.tag === `game-${F.LT}` && first.keys.p256dh === KEY && first.keys.auth === AUTH,
      'what goes over the wire: title, one line, the team link to open, a tag per game, to that browser\'s keys', JSON.stringify(first))
    check(new Set(mine(A).map((w) => w.tag)).size === 3, 'lines about one game replace each other in the tray; another game, and the day, are their own')

    const { data: after } = await admin.from('follower_pushes').select('id, sent_at, follower_id').eq('competition_id', comp.id)
    check((after ?? []).length > 0 && (after ?? []).every((r) => r.sent_at), 'every delivered line is marked sent')
    check(!(await idOf(B, E.Lions)) && !(after ?? []).some((r) => r.follower_id === bId), 'the address that answered 410 is removed, and its waiting lines with it')
    check(Boolean((await followers(E.Lions)).find((f) => f.endpoint === A)?.delivered_at), 'a browser that took one is marked as reached')

    wire.length = 0
    await drainFollowerPushes(admin, send)
    check(wire.length === 0, 'draining again sends nothing twice')

    // An address that never answers is counted, and after twenty in a row it goes.
    const aId = await idOf(A, E.Lions)
    await admin.rpc('follower_pushes_done', { p_sent: [], p_gone: [], p_failed: [aId] })
    const { data: once } = await admin.from('team_followers').select('failures').eq('id', aId).maybeSingle()
    check(once?.failures === 1, 'a send that fails some other way is counted, and the row kept')
  }

  // ---------------------------------------------------------------- 5
  head('5. Stop')
  {
    const s = stranger()
    const wrong = await s.rpc('unfollow_team_push', { p_entry: E.Lions, p_endpoint: endpoint('z') })
    check(!wrong.error && Boolean(await idOf(A, E.Lions)) && Boolean(await idOf(C, E.Lions)), 'somebody who does not hold the address stops nobody\'s pushes (and is told the same "off")', wrong.error?.message)
    const stop = await s.rpc('unfollow_team_push', { p_entry: E.Lions, p_endpoint: A })
    check(!stop.error && stop.data?.state === 'off' && !(await idOf(A, E.Lions)), 'A stops: its row is gone')

    // Back on the calendar, then moved: A hears nothing more; C (still following) does.
    await organiser.client.rpc('reschedule_fixture', { p_fixture: F.LB, p_starts_at: at('10:20') })
    await fresh()
    const r = await organiser.client.rpc('reschedule_fixture', { p_fixture: F.LB, p_starts_at: at('10:40') })
    if (r.error) bad(`the organiser could not move Lions v Bears: ${r.error.message}`)
    const rows = await fresh()
    check(to(rows, A).length === 0 && to(rows, C).length === 1 && to(rows, D).length === 1 && rows.length === 2, 'the next change reaches C and D, and not A', show(rows))

    // Team links turned off after people followed: nothing more is sent.
    await admin.from('competitions').update({ team_links: false }).eq('id', comp.id)
    await organiser.client.rpc('reschedule_fixture', { p_fixture: F.LB, p_starts_at: at('11:00') })
    const quiet = await fresh()
    await admin.from('competitions').update({ team_links: true }).eq('id', comp.id)
    check(quiet.length === 0, 'the organiser turns team links off: nothing more is queued for anybody', show(quiet))
  }

  // ---------------------------------------------------------------- 6
  head('6. The competition is deleted')
  {
    const before = (await followers()).length
    await admin.from('competitions').delete().eq('id', comp.id)
    const { count: left } = await admin.from('team_followers').select('*', { count: 'exact', head: true }).eq('competition_id', comp.id)
    const { count: lines } = await admin.from('follower_pushes').select('*', { count: 'exact', head: true }).eq('competition_id', comp.id)
    check(before > 0 && left === 0 && lines === 0, `its ${before} subscriptions and every queued line go with it`, `before ${before}, left ${left}, lines ${lines}`)
  }
} catch (err) {
  bad(`stopped: ${err?.stack ?? err}`)
} finally {
  await browser.close().catch(() => {})
  await cleanup()
}

console.log(`\n${failed === 0 ? '\x1b[32m' : '\x1b[31m'}${passed} passed, ${failed} failed\x1b[0m\n`)
