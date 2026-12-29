// Run: node --env-file=.env.local scripts/test-hiro-26-time-on-field.mjs
//   (needs the app running — npm run dev, or serve:test). SHOTS=0 skips the screenshots.
//
// hiro item 26 (0456–0457): automatic time on the field per player.
//
//   1. A scripted game — a substitution, a player short and back, a sending
//      off, a stopped clock, added time, extra time, penalties and an undo —
//      summed twice: by the database (`board_minutes`, the truth) and by the
//      phone (`lib/match-board/derive.ts`, for no signal). They must agree to
//      the millisecond, and with the answers worked out by hand here.
//   2. Full time: the minutes go into event_player_stats.minutes, marked
//      'board'; an unused substitute gets 0; a coach's correction afterwards
//      wins and is marked 'edited'; typed minutes on a game with no board are
//      'typed' and untouched.
//   3. The season: minutes, share of available minutes, who has had least —
//      for the people who run the team; a parent and another club get
//      nothing, and the switch and Coach Pro gate it.
//   4. In a browser at 375px: the chips' minutes and the longest on, the
//      bench longest off first, the Minutes list, the season on the squad's
//      page; nothing with the switch off, one line without Coach Pro.
//
// The demo is left as found.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
import { signInBoth } from './_auth.mjs'
import { resolveBaseUrl } from './_base-url.mjs'
import { lendCoachPro, holdOff } from './_coach-pro.mjs'
import { DEMO_ACADEMY } from './_orgs.mjs'
import { derive, wholeMinutes } from '../lib/match-board/derive.ts'

const BASE = await resolveBaseUrl()
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const ref = URL_.split('//')[1].split('.')[0]
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const SHOTS = process.env.SHOTS !== '0'
let passed = 0, failed = 0
const ok = (m) => { passed++; console.log(`  \x1b[32m✓\x1b[0m ${m}`) }
const bad = (m) => { failed++; console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }
const check = (cond, yes, no) => (cond ? ok(yes) : bad(no ? `${yes} — ${no}` : yes))
const head = (m) => console.log(`\n${m}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const until = async (fn, ms = 20000, every = 400) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(every) } }
if (SHOTS) mkdirSync('.shots/hiro', { recursive: true })

const U8 = '00000000-0000-0000-0000-0000000d0008'
const OWNER = '00000000-0000-0000-0000-0000000000a1'
const MARCUS = '00000000-0000-0000-0000-0000000000a2'
const LEO = '00000000-0000-0000-0000-0000000e0001' // the demo parent's child
const TAG = 'TEST:: minutes26'

const coach = await signInBoth(admin, 'p61400000002@squadroom.invalid')
const parent = await signInBoth(admin, 'p61400000011@squadroom.invalid')
const other = await signInBoth(admin, 'p61400000091@squadroom.invalid')
if (!coach || !parent || !other) { console.log("  could not sign in — the project's auth rate limit, not a failure"); process.exit(2) }

const { data: cl } = await admin.from('staff_clearances').select('id').eq('academy_id', DEMO_ACADEMY).eq('profile_id', MARCUS).maybeSingle()
const addedClearance = !cl
if (addedClearance) await admin.from('staff_clearances').insert({ academy_id: DEMO_ACADEMY, profile_id: MARCUS, kind: 'wwcc', number: 'WWC0000001E', outcome: 'cleared', expires_on: new Date(Date.now() + 400 * 864e5).toISOString().slice(0, 10), verified_by: OWNER })
const hadSwitch = ((await admin.from('academy_extras').select('feature').eq('academy_id', DEMO_ACADEMY).eq('feature', 'match_board')).data ?? []).length > 0
const setSwitch = async (on) => {
  if (on) await admin.from('academy_extras').upsert({ academy_id: DEMO_ACADEMY, feature: 'match_board' }, { onConflict: 'academy_id,feature', ignoreDuplicates: true })
  else await admin.from('academy_extras').delete().eq('academy_id', DEMO_ACADEMY).eq('feature', 'match_board')
}
const { data: proWas } = await admin.from('team_coach_pro').select('*').eq('team_id', U8).maybeSingle()
// The result's safety check (0462) and the stand-down (0465) are other suites' business: held off here.
const gatesBack = await holdOff(admin, DEMO_ACADEMY, ['safety_gates', 'concussion_standdown'])
let takeBackPro = null
const lend = async () => { const back = await lendCoachPro(admin, U8); takeBackPro = async () => { await back(); await admin.from('team_coach_pro').delete().eq('team_id', U8); if (proWas) await admin.from('team_coach_pro').insert(proWas); takeBackPro = null } }
const tidy = async () => {
  const { data: evs } = await admin.from('events').select('id').like('title', `${TAG}%`)
  for (const e of evs ?? []) {
    const { data: ms } = await admin.from('messages').select('id').eq('event_id', e.id)
    if (ms?.length) await admin.from('deleted_message_archive').delete().in('message_id', ms.map((m) => m.id))
    await admin.from('messages').delete().eq('event_id', e.id)
  }
  await admin.from('events').delete().like('title', `${TAG}%`)
}
const restore = async () => {
  await tidy()
  if (takeBackPro) await takeBackPro()
  await setSwitch(hadSwitch)
  await gatesBack()
  if (addedClearance) await admin.from('staff_clearances').delete().eq('academy_id', DEMO_ACADEMY).eq('profile_id', MARCUS).eq('number', 'WWC0000001E')
}
await tidy()

const makeGame = async (name, minutesAgo) => {
  const t0 = Math.floor((Date.now() - minutesAgo * 60e3) / 1000) * 1000
  const { data, error } = await admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: U8, type: 'match', title: `${TAG} ${name}`, opponent: 'Hornsby Heat', starts_at: new Date(t0).toISOString(), ends_at: new Date(t0 + 3600e3).toISOString(), created_by: OWNER }).select('id').single()
  if (error) throw new Error(error.message)
  return { id: data.id, t0 }
}
const send = async (eventId, kind, at, extra = {}) => {
  const id = extra.id ?? crypto.randomUUID()
  const r = await coach.client.rpc('board_event', { p_event: eventId, p_client_id: id, p_kind: kind, p_at: new Date(at).toISOString(), ...Object.fromEntries(Object.entries(extra).filter(([k]) => k !== 'id')) })
  if (r.error) throw new Error(`${kind}: ${r.error.message}`)
  return id
}
const { data: playerRows } = await admin.from('players').select('id, full_name').eq('team_id', U8).order('full_name')
// Leo first, so the parent's own child is a starter in every game here.
const P = [LEO, ...playerRows.map((p) => p.id).filter((id) => id !== LEO)]
const nameOf = (id) => playerRows.find((p) => p.id === id)?.full_name

let browser = null
try {
  await setSwitch(true)
  await lend()

  // ------------------------------------------------------------------------
  head('1. A scripted game, summed twice')
  const g = await makeGame('scripted', 200)
  const at = (min, sec = 0) => g.t0 + min * 60e3 + sec * 1000
  const on = P.slice(0, 7).map((p, slot) => ({ p, slot }))
  const bench = [P[7], P[8], P[9]]
  const ko = { format: 7, formation: '2-3-1', periods: 2, period_minutes: 20, extra_minutes: 5, on, bench }
  await coach.client.rpc('board_setup', { p_event: g.id, p_setup: { format: 7, formation: '2-3-1', lineup: { on, bench } } })
  await send(g.id, 'kick_off', at(0), { p_period: 1, p_detail: ko })
  await send(g.id, 'sub', at(8), { p_period: 1, p_minute: 9, p_detail: { off: P[1], on: P[7] } })           // P1 off at 8', P7 on
  await send(g.id, 'red', at(12), { p_period: 1, p_minute: 13, p_player: P[2], p_detail: { side: 'us' } })  // P2 sent off at 12'
  await send(g.id, 'red', at(13), { p_period: 1, p_minute: 14, p_detail: { side: 'them' } })                // theirs: nobody of ours leaves
  await send(g.id, 'pause', at(15), { p_period: 1 })                                                        // the clock stopped for 2 minutes
  await send(g.id, 'resume', at(17), { p_period: 1 })
  const slip = await send(g.id, 'sub', at(18), { p_period: 1, p_detail: { off: P[3], on: P[8] } })          // a slip…
  await coach.client.rpc('board_undo', { p_event: g.id, p_client_id: slip })                                // …undone: P3 never left
  await send(g.id, 'half_time', at(24, 30), { p_period: 1, p_minute: 20, p_stoppage: 3 })                   // 20 + 2:30 added (22:30 of play)
  await send(g.id, 'sub', at(26), { p_detail: { off: P[4] } })                                              // in the break: P4 off, nobody on
  await send(g.id, 'period_start', at(30), { p_period: 2 })
  await send(g.id, 'sub', at(40), { p_period: 2, p_detail: { on: P[1] } })                                  // P1 back on at 10' of the second half
  await send(g.id, 'goal_for', at(41), { p_period: 2, p_minute: 32, p_player: P[0], p_assist: P[7] })
  await send(g.id, 'goal_against', at(45), { p_period: 2, p_minute: 36 })
  await send(g.id, 'period_end', at(51), { p_period: 2, p_minute: 40, p_stoppage: 1, p_detail: { then: 'extra' } }) // 21 minutes
  await send(g.id, 'period_start', at(54), { p_period: 3 })
  await send(g.id, 'sub', at(56), { p_period: 3, p_detail: { off: P[0], on: P[8] } })                       // P0 off 2' into extra time
  await send(g.id, 'period_end', at(59), { p_period: 3, p_minute: 45 })                                     // 5 minutes
  await send(g.id, 'period_start', at(60), { p_period: 4 })
  await send(g.id, 'period_end', at(66), { p_period: 4, p_minute: 50, p_stoppage: 1, p_detail: { then: 'pens' } }) // 6 minutes
  await send(g.id, 'pen_for', at(67), { p_detail: { scored: true } })
  await send(g.id, 'pen_against', at(68), { p_detail: { scored: false } })
  await send(g.id, 'full_time', at(70), { p_period: 4 })
  // By hand, in minutes of play: 22.5 + 21 + 5 + 6 = 54.5.
  const HAND = {
    game: 54.5,
    [P[0]]: 22.5 + 21 + 2,        // off 2' into extra time
    [P[1]]: 8 + 11 + 5 + 6,       // off at 8'; back for the last 11 of the second half and all of extra time
    [P[2]]: 12,                   // sent off at 12', before the clock was stopped
    [P[3]]: 54.5,                 // the undone substitution never happened
    [P[4]]: 22.5,                 // off at the break
    [P[5]]: 54.5, [P[6]]: 54.5,
    [P[7]]: 54.5 - 8,             // on at 8'
    [P[8]]: 3 + 6,                // on 2' into extra time: 3 of that period and the next
    [P[9]]: 0,                    // never used
  }
  const min = (ms) => ms / 60000

  const srv = await coach.client.rpc('board_minutes', { p_event: g.id })
  if (srv.error) throw new Error(srv.error.message)
  const byId = Object.fromEntries(srv.data.players.map((p) => [p.id, p]))
  const board = (await coach.client.rpc('match_board', { p_event: g.id })).data
  const d = derive(board.setup, board.events.map((e) => ({ ...e, at: Date.parse(e.at) })), Date.now())
  check(srv.data.game_ms === HAND.game * 60000, `the database: ${min(srv.data.game_ms)} minutes of play (two halves with added time, extra time, a stopped clock left out)`, `${min(srv.data.game_ms)}`)
  check(d.gameMs === srv.data.game_ms, 'the phone: the same, to the millisecond', `${d.gameMs} v ${srv.data.game_ms}`)
  const squad = P.slice(0, 10)
  const wrongHand = squad.filter((p) => (byId[p]?.on_ms ?? -1) !== HAND[p] * 60000)
  check(wrongHand.length === 0, 'every player\'s time is what the game says by hand: a substitution, a return, a sending-off, an unused substitute, an undone slip', wrongHand.map((p) => `${nameOf(p)} ${min(byId[p]?.on_ms ?? 0)} v ${HAND[p]}`).join('; '))
  const differ = squad.filter((p) => (d.minutes[p]?.onMs ?? -1) !== byId[p]?.on_ms)
  check(differ.length === 0 && Object.keys(d.minutes).length === srv.data.players.length, 'and the phone and the database agree on every player, to the millisecond', differ.map((p) => `${nameOf(p)} ${d.minutes[p]?.onMs} v ${byId[p]?.on_ms}`).join('; '))
  check(squad.every((p) => wholeMinutes(d.minutes[p].onMs) === byId[p].minutes), 'whole minutes round the same way on both (a half goes up)')
  check(d.minutes[P[2]].benchMs === (54.5 - 12) * 60000 && Math.abs(d.minutes[P[7]].share - 46.5 / 54.5) < 1e-9, 'time off the field and the share of the game follow')
  check(d.sentOff.includes(P[2]) && !d.on.some((o) => o.p === P[2]) && d.on.length === 6, 'the player sent off is off the pitch, and we finished with six')
  // Part-way through: the same sum at a moment in the game (a running clock).
  const partial = board.events.filter((e) => Date.parse(e.at) <= at(10)).map((e) => ({ ...e, at: Date.parse(e.at), undone: false }))
  const dp = derive(board.setup, partial, at(10))
  check(dp.gameMs === 10 * 60000 && dp.minutes[P[7]].onMs === 2 * 60000 && dp.bench[0] !== P[1] && dp.bench.at(-1) === P[1] && dp.longestOn.length === 0, 'ten minutes in: the newcomer has 2 minutes, and the player just taken off is last on a bench that is longest off first')
  const dq = derive(board.setup, board.events.filter((e) => Date.parse(e.at) <= at(57)).map((e) => ({ ...e, at: Date.parse(e.at) })), at(57))
  check(dq.longestOn.slice().sort().join() === [P[3], P[5], P[6]].sort().join(), 'in extra time: the three who have never come off are marked longest on; the ones who came on, or back, are not', JSON.stringify(dq.longestOn.map(nameOf)))

  // ------------------------------------------------------------------------
  head('2. Saved at full time')
  let r = await coach.client.rpc('board_save_result', { p_event: g.id })
  let stats = (await admin.from('event_player_stats').select('player_id, minutes, minutes_source, goals, assists').eq('event_id', g.id)).data ?? []
  const st = (p) => stats.find((s) => s.player_id === p)
  check(!r.error && r.data.minutes_written === 10 && stats.length === 10, 'ten rows: everybody in the squad on the day', r.error?.message ?? `${stats.length}`)
  check(squad.every((p) => st(p)?.minutes === wholeMinutes(HAND[p] * 60000) && st(p).minutes_source === 'board'), "each with the minutes the board worked out, marked 'board'", squad.map((p) => `${st(p)?.minutes}`).join(','))
  check(st(P[9]).minutes === 0 && st(P[0]).goals === 1 && st(P[7]).assists === 1, 'the unused substitute has 0 (they were available); the goal and the assist came too')
  const mb = (await admin.from('match_boards').select('game_ms, result_saved_at').eq('event_id', g.id).single()).data
  check(mb.game_ms === 54.5 * 60000 && mb.result_saved_at, "the game's playing time is kept with it")
  // A coach's correction afterwards wins.
  r = await coach.client.rpc('set_player_stats', { p_event: g.id, p_rows: [{ player_id: P[8], goals: 0, assists: 0, minutes: 12 }, { player_id: P[3], goals: 0, assists: 0, minutes: st(P[3]).minutes }] })
  r = await coach.client.rpc('board_save_result', { p_event: g.id })
  stats = (await admin.from('event_player_stats').select('player_id, minutes, minutes_source, goals, assists').eq('event_id', g.id)).data ?? []
  check(st(P[8]).minutes === 12 && st(P[8]).minutes_source === 'edited', "a coach's correction (9 → 12) is kept when the board saves again, and marked 'edited'", JSON.stringify(st(P[8])))
  check(st(P[3]).minutes === 55 && st(P[3]).minutes_source === 'board', "a number left alone stays the board's")
  const sv = (await coach.client.rpc('board_minutes', { p_event: g.id })).data.players.find((p) => p.id === P[8])
  check(sv.minutes === 9 && sv.saved_minutes === 12 && sv.source === 'edited', 'the board shows both: its own 9 and the saved 12, edited')
  const fake = await parent.client.from('event_player_stats').update({ minutes_source: 'board', minutes: 99 }).eq('event_id', g.id).eq('player_id', LEO).select('minutes')
  check(fake.error || (fake.data ?? []).length === 0, 'a parent cannot write minutes')
  // A game with no board: typed minutes are typed, and nothing writes over them.
  const plain = await makeGame('typed', 300)
  await coach.client.rpc('set_player_stats', { p_event: plain.id, p_rows: [{ player_id: P[0], goals: 1, assists: 0, minutes: 40 }] })
  const typed = (await admin.from('event_player_stats').select('minutes, minutes_source').eq('event_id', plain.id).eq('player_id', P[0]).single()).data
  check(typed.minutes === 40 && typed.minutes_source === 'typed', "typed minutes on a game without the board are 'typed'")
  // The free ticker's game, saved from the board with nobody ever placed: no minutes invented.
  await coach.client.rpc('live_tick', { p_event: plain.id, p_kind: 'kick_off' })
  await coach.client.rpc('live_tick', { p_event: plain.id, p_kind: 'full_time' })
  r = await coach.client.rpc('board_save_result', { p_event: plain.id })
  const still = (await admin.from('event_player_stats').select('player_id, minutes, minutes_source').eq('event_id', plain.id)).data ?? []
  check(!r.error && r.data.minutes_written === 0 && still.length === 1 && still[0].minutes === 40 && still[0].minutes_source === 'typed', 'where the board held no side, saving writes no minutes and the typed number stands', JSON.stringify(still))

  // ------------------------------------------------------------------------
  head('3. The season')
  // A second, shorter game: Leo and five others play all 20 minutes; P[1] sits it out on the bench.
  const g2 = await makeGame('second', 120)
  const on2 = [P[0], P[3], P[5], P[6], P[7], P[8], P[9]].map((p, slot) => ({ p, slot }))
  await send(g2.id, 'kick_off', g2.t0, { p_period: 1, p_detail: { ...ko, on: on2, bench: [P[1]] } })
  await send(g2.id, 'full_time', g2.t0 + 20 * 60e3, { p_period: 1 })
  await coach.client.rpc('board_save_result', { p_event: g2.id })
  const tm = await coach.client.rpc('team_minutes', { p_team: U8 })
  const row = (p) => tm.data?.players?.find((x) => x.id === p)
  check(!tm.error && tm.data.games >= 2, 'the coach reads the season: the games the board was used on', tm.error?.message)
  const base = { [P[0]]: [46 + 20, 55 + 20], [P[1]]: [30 + 0, 55 + 20], [P[9]]: [0 + 20, 55 + 20], [P[2]]: [12, 55], [P[8]]: [12 + 20, 55 + 20] }
  check(Object.entries(base).every(([p, [m, a]]) => row(p)?.minutes === m && row(p)?.available === a), 'minutes and available minutes per player: a game missed is not counted against them; a game sat out on the bench is', JSON.stringify(Object.keys(base).map((p) => [nameOf(p), row(p)?.minutes, row(p)?.available])))
  check(row(P[8]).edited === 1 && Math.abs(row(P[0]).share - 66 / 75) < 0.001, "the share is minutes over available (Leo 88%), and a coach's edit is noted")
  const leastIds = tm.data.least
  check(leastIds.length >= 1 && leastIds.every((id) => row(id).share === tm.data.least_share) && tm.data.players.filter((x) => x.share != null).every((x) => x.share >= tm.data.least_share), 'fair play: who has had the least of the minutes they were there for', JSON.stringify(leastIds.map(nameOf)))
  const p1 = await parent.client.rpc('team_minutes', { p_team: U8 })
  const p2 = await parent.client.rpc('board_minutes', { p_event: g.id })
  const o1 = await other.client.rpc('team_minutes', { p_team: U8 })
  check(p1.error?.code === '42501' && p2.error?.code === '42501' && o1.error?.code === '42501', "a parent and another club get neither the season's list nor a game's")
  const card = await parent.client.rpc('player_season_stats', { p_player: LEO })
  const cg = card.data?.games?.find((x) => x.event_id === g.id)
  check(!card.error && cg?.minutes === 46, "a family's own child's card has that game's minutes, as the card always has (46)", card.error?.message ?? JSON.stringify(cg))
  await takeBackPro()
  const noPro = await coach.client.rpc('team_minutes', { p_team: U8 })
  await lend()
  await setSwitch(false)
  const noSwitch = await coach.client.rpc('team_minutes', { p_team: U8 })
  const noSwitch2 = await coach.client.rpc('board_minutes', { p_event: g.id })
  await setSwitch(true)
  check(noPro.error?.code === '42501' && noSwitch.error?.code === '42501' && noSwitch2.error?.code === '42501', 'without Coach Pro, or with the switch off, the database refuses the coach too')

  // ------------------------------------------------------------------------
  head('4. In a browser, 375 × 812')
  browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
  async function open(person, path) {
    const context = await browser.createBrowserContext()
    const page = await context.newPage()
    await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 2 })
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
    await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(person.session)).toString('base64'), domain: 'localhost', path: '/' })
    await page.evaluateOnNewDocument((org) => { try { localStorage.setItem('squadroom.org', org) } catch {} }, DEMO_ACADEMY)
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 90000 })
    return { context, page }
  }
  const tap = (page, sel) => page.$eval(sel, (el) => { el.scrollIntoView({ block: 'center' }); el.click() })
  const text = (page, sel = 'body') => page.$eval(sel, (el) => el.innerText.replace(/\s+/g, ' ')).catch(() => '')
  const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= window.innerWidth + 1)
  const shot = async (page, name, full = false) => {
    if (!SHOTS) return
    for (const scheme of ['light', 'dark']) {
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }])
      await sleep(250)
      await page.screenshot({ path: `.shots/hiro/26-${name}-${scheme}.png`, fullPage: full })
    }
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
  }
  // A game in play: kicked off 14 minutes ago, 9 a side with a full bench, one substitution 6 minutes ago.
  const lg = await makeGame('live', 15)
  const k0 = Date.now() - 14 * 60e3
  const nine = P.slice(0, 9).map((p, slot) => ({ p, slot }))
  const bench9 = P.slice(9)
  await send(lg.id, 'kick_off', k0, { p_period: 1, p_detail: { format: 9, formation: '3-2-3', periods: 2, period_minutes: 25, extra_minutes: 5, on: nine, bench: bench9 } })
  await send(lg.id, 'sub', k0 + 8 * 60e3, { p_period: 1, p_minute: 9, p_detail: { off: P[4], on: bench9[0] } })
  await send(lg.id, 'sub', k0 + 9 * 60e3, { p_period: 1, p_minute: 10, p_detail: { off: P[5], on: bench9[1] } })
  await send(lg.id, 'sub', k0 + 10 * 60e3, { p_period: 1, p_minute: 11, p_detail: { off: P[6], on: bench9[2] } })
  await send(lg.id, 'sub', k0 + 11 * 60e3, { p_period: 1, p_minute: 12, p_detail: { off: P[7], on: bench9[3] } })
  await send(lg.id, 'sub', k0 + 12 * 60e3, { p_period: 1, p_minute: 13, p_detail: { off: P[8], on: bench9[4] } })
  {
    const { context, page } = await open(coach, `/calendar/${lg.id}/board`)
    await page.waitForSelector('[data-one-tap]', { timeout: 30000 })
    await sleep(800)
    const seen = await page.evaluate(() => ({
      on: [...document.querySelectorAll('[data-chip][data-where="on"]')].map((c) => ({ id: c.dataset.chip, hot: c.dataset.hot !== undefined, m: c.querySelector('[data-chip-minutes]')?.innerText })),
      bench: [...document.querySelectorAll('[data-chip][data-where="bench"]')].map((c) => ({ id: c.dataset.chip, t: c.innerText.replace(/\s+/g, ' ') })),
      clock: document.querySelector('[data-board-clock]').innerText,
    }))
    const chip = (id) => seen.on.find((c) => c.id === id)
    check(seen.on.length === 9 && /^1[45]'$/.test(chip(P[0]).m) && /^[67]'$/.test(chip(bench9[0]).m) && /^[23]'$/.test(chip(bench9[4]).m), `nine on the pitch, each with their minutes: a starter 14', the substitutes 6' to 2' (the clock ${seen.clock})`, JSON.stringify(seen.on.map((c) => c.m)))
    const hot = seen.on.filter((c) => c.hot).map((c) => c.id).sort()
    check(hot.join() === [P[0], P[1], P[2], P[3]].sort().join(), 'the four who have not come off are marked longest on')
    check(seen.bench.slice(0, 5).map((c) => c.id).join() !== [P[4], P[5], P[6], P[7], P[8]].join() && seen.bench.at(-1).id === P[8] && seen.bench.at(-5).id === P[4] && /off 1[45]'/.test(seen.bench[0].t), 'the bench is longest off first: those yet to play, then the five taken off in the order they left', JSON.stringify(seen.bench.map((c) => c.t)))
    const lay = await page.evaluate(() => { window.scrollTo(0, 0); const bar = document.querySelector('[data-board-actions]').getBoundingClientRect(); return { bar: bar.bottom <= window.innerHeight + 1, cut: [...document.querySelectorAll('[data-chip][data-where="on"]')].some((c) => { const r = c.getBoundingClientRect(); return r.left < 0 || r.right > window.innerWidth }), overlap: (() => { const rs = [...document.querySelectorAll('[data-chip][data-where="on"]')].map((c) => c.getBoundingClientRect()); for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) { const a = rs[i], b = rs[j]; if (a.left < b.right - 2 && b.left < a.right - 2 && a.top < b.bottom - 2 && b.top < a.bottom - 2) return true } return false })() } })
    check(await fits(page) && lay.bar && !lay.cut && !lay.overlap, 'nine a side with a full bench fits 375px: no chip cut off or on top of another, the action bar in reach', JSON.stringify(lay))
    await shot(page, 'board-nine')
    await tap(page, '[data-strip="minutes"]')
    await page.waitForSelector('[data-minutes-list]')
    const list = await page.evaluate(() => [...document.querySelectorAll('[data-minutes-row]')].map((r) => ({ id: r.dataset.minutesRow, on: r.querySelector('[data-minutes-on]').innerText, off: r.querySelector('[data-minutes-off]').innerText, share: r.querySelector('[data-minutes-share]').innerText })))
    const li = (id) => list.find((x) => x.id === id)
    check(list.length === P.length && /1[45]'/.test(li(P[0]).on) && li(P[0]).share === '100%' && /8'/.test(li(P[4]).on) && /[67]'/.test(li(P[4]).off) && /^5[37]%$/.test(li(P[4]).share) && /0'/.test(li(bench9.at(-1)).on), 'the Minutes list: time on, time off and share of the game for the whole squad', JSON.stringify(list.slice(0, 3)))
    check(/1[45]'/.test(list[0].on), 'most minutes first')
    await shot(page, 'minutes')
    const live = (await coach.client.rpc('board_minutes', { p_event: lg.id })).data
    const shown = Number(li(P[4]).on.match(/(\d+)'/)[1])
    check(Math.floor(live.players.find((p) => p.id === P[4]).on_ms / 60000) === shown, 'and it is the number the database has')
    await context.close()
  }
  // The finished, saved game: the saved and edited numbers.
  {
    const { context, page } = await open(coach, `/calendar/${g.id}/board`)
    await page.waitForSelector('[data-full-time]', { timeout: 30000 })
    await tap(page, '[data-strip="minutes"]')
    await page.waitForSelector('[data-minutes-edited]', { timeout: 15000 })
    check(/Saved as 12' — edited by a coach/.test(await text(page, `[data-minutes-row="${P[8]}"]`)) && (await page.$$('[data-minutes-edited]')).length === 1, 'after full time the list marks the one number a coach corrected')
    await shot(page, 'minutes-saved')
    await context.close()
  }
  // The season, on the squad's page.
  {
    const { context, page } = await open(coach, `/admin/teams/${U8}`)
    await page.waitForSelector('[data-team-minutes]', { timeout: 30000 })
    await page.$eval('[data-team-minutes]', (el) => el.scrollIntoView({ block: 'start' }))
    await page.evaluate(() => window.scrollBy(0, -72))
    const body = await text(page, '[data-team-minutes]')
    check(/Fair play:/.test(body) && /had least/.test(body) && new RegExp(`${nameOf(P[0])} 66' of 75' 88%`).test(body), "the squad's page: minutes this season per player, share, and the fair-play line", body.slice(0, 200))
    check(await fits(page), 'no sideways scroll')
    await shot(page, 'season')
    await context.close()
    await takeBackPro()
    const { context: c2, page: p2 } = await open(coach, `/admin/teams/${U8}`)
    await p2.waitForSelector('[data-coach-pro-lock="Match board"]', { timeout: 30000 })
    check(/Minutes per player are part of Coach Pro/.test(await text(p2, '[data-coach-pro-lock="Match board"]')) && await p2.$('[data-team-minutes]') === null, 'without Coach Pro: one line in its place')
    await c2.close()
    await setSwitch(false)
    const { context: c3, page: p3 } = await open(coach, `/admin/teams/${U8}`)
    await sleep(2500)
    // Its own lock and list: the squad's page has other Coach Pro features' cards when a full run lends their switches.
    check(await p3.$('[data-coach-pro-lock="Match board"]') === null && await p3.$('[data-team-minutes]') === null && !/Minutes this season|Minutes per player/i.test(await text(p3)), 'with the switch off: nothing at all')
    await c3.close()
  }
} catch (e) {
  bad(`stopped: ${e.message}`)
  console.error(e)
} finally {
  if (browser) await browser.close()
  await restore()
}
console.log(`\n${failed === 0 ? '\x1b[32m' : '\x1b[31m'}${passed} passed, ${failed} failed\x1b[0m`)
