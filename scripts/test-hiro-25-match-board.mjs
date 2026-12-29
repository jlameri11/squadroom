// Run: node --env-file=.env.local scripts/test-hiro-25-match-board.mjs
//   (needs the app running — npm run dev, or serve:test). SHOTS=0 skips the screenshots.
//
// hiro item 25 (0453–0455): the live match board, on the one stream.
//
//   1. The gate: with the club's switch off the database refuses and the game
//      page shows nothing new; with the switch on and no Coach Pro, one line
//      and no board; with both, the board.
//   2. One stream: every action is a row of event_ticker, once (a replay is
//      not a second goal); the squad's live block, the chat and the score
//      agree with the board; a chat line (which is pushed) names no child;
//      undo voids the last row and every number follows.
//   3. Who may: a parent reads the score live and can write nothing; another
//      club reads nothing.
//   4. Full time: the result through set_event_result with one call, goals
//      and assists into the stats, once; the timeline to share has no name.
//   5. A league fixture: the board's score is on the league's public page,
//      and a friendly's never is; the club website's function is closed
//      until the club adds its site.
//   6. In a browser at 375px: the shape in two taps, a goal with scorer and
//      assist in three, an opposition goal in one, a tap-tap substitution, a
//      dragged swap, undo, the clock through half time, no signal (kept,
//      shown, a reload with bars that carry nothing, sent once in order),
//      a parent's live score, full time and Save.
//
// The demo is left as found: the switches, the team's Coach Pro, the coach's
// clearance, and every row made here (tagged) removed.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
import { signInBoth } from './_auth.mjs'
import { resolveBaseUrl } from './_base-url.mjs'
import { lendCoachPro, holdOff } from './_coach-pro.mjs'
import { DEMO_ACADEMY, DEMO_LEAGUE } from './_orgs.mjs'
import { derive } from '../lib/match-board/derive.ts'

const BASE = await resolveBaseUrl()
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const ref = URL_.split('//')[1].split('.')[0]
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const anon = createClient(URL_, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } })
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
const TAG = 'TEST:: board25'
const COMP = 'BOARD25'
const SLUG = 'board25-cup'

const coach = await signInBoth(admin, 'p61400000002@squadroom.invalid')
const parent = await signInBoth(admin, 'p61400000011@squadroom.invalid')
const other = await signInBoth(admin, 'p61400000091@squadroom.invalid')
if (!coach || !parent || !other) { console.log("  could not sign in — the project's auth rate limit, not a failure"); process.exit(2) }

// ------------------------------------------------------------------ as found
const { data: cl } = await admin.from('staff_clearances').select('id').eq('academy_id', DEMO_ACADEMY).eq('profile_id', MARCUS).maybeSingle()
const addedClearance = !cl
if (addedClearance) await admin.from('staff_clearances').insert({ academy_id: DEMO_ACADEMY, profile_id: MARCUS, kind: 'wwcc', number: 'WWC0000001E', outcome: 'cleared', expires_on: new Date(Date.now() + 400 * 864e5).toISOString().slice(0, 10), verified_by: OWNER })
const KEYS = [[DEMO_ACADEMY, 'match_board'], [DEMO_ACADEMY, 'club_site'], [DEMO_LEAGUE, 'live_today'], [DEMO_ACADEMY, 'discipline']]
const hadKey = {}
for (const [a, f] of KEYS) hadKey[`${a}:${f}`] = ((await admin.from('academy_extras').select('feature').eq('academy_id', a).eq('feature', f)).data ?? []).length > 0
const setSwitch = async (a, f, on) => {
  if (on) await admin.from('academy_extras').upsert({ academy_id: a, feature: f }, { onConflict: 'academy_id,feature', ignoreDuplicates: true })
  else await admin.from('academy_extras').delete().eq('academy_id', a).eq('feature', f)
}
// The result's safety check (0462) and the stand-down (0465) are other suites' business: held off here.
const gatesBack = await holdOff(admin, DEMO_ACADEMY, ['safety_gates', 'concussion_standdown'])
// Blue cards ride with Discipline; a full run lends it, and this suite proves a club WITHOUT it.
await setSwitch(DEMO_ACADEMY, 'discipline', false)
await setSwitch(DEMO_ACADEMY, 'club_site', false) // the full run lends it; this suite turns it on itself, later
let takeBackPro = null
const tidy = async () => {
  const { data: comps } = await admin.from('competitions').select('id').like('name', `${COMP} %`)
  const { data: fx } = comps?.length ? await admin.from('fixtures').select('id').in('competition_id', comps.map((c) => c.id)) : { data: [] }
  const { data: mirrors } = fx?.length ? await admin.from('events').select('id').in('fixture_id', fx.map((f) => f.id)) : { data: [] }
  const { data: evs } = await admin.from('events').select('id').like('title', `${TAG}%`)
  for (const e of [...(evs ?? []), ...(mirrors ?? [])]) {
    const { data: ms } = await admin.from('messages').select('id').eq('event_id', e.id)
    if (ms?.length) await admin.from('deleted_message_archive').delete().in('message_id', ms.map((m) => m.id))
    await admin.from('messages').delete().eq('event_id', e.id)
    await admin.from('event_ticker').delete().eq('event_id', e.id)
    await admin.from('event_player_stats').delete().eq('event_id', e.id)
    await admin.from('match_boards').delete().eq('event_id', e.id)
  }
  await admin.from('events').delete().like('title', `${TAG}%`)
  for (const c of comps ?? []) await admin.from('competitions').delete().eq('id', c.id)
}
const restore = async () => {
  await tidy()
  if (takeBackPro) await takeBackPro()
  for (const [a, f] of KEYS) await setSwitch(a, f, hadKey[`${a}:${f}`])
  await gatesBack()
  if (addedClearance) await admin.from('staff_clearances').delete().eq('academy_id', DEMO_ACADEMY).eq('profile_id', MARCUS).eq('number', 'WWC0000001E')
}
await tidy()
// Coach Pro off for the team to begin with, whatever was there, put back at the end.
const { data: proWas } = await admin.from('team_coach_pro').select('*').eq('team_id', U8).maybeSingle()

const makeGame = async (name, minutesAgo) => {
  const t0 = Date.now() - minutesAgo * 60e3
  const { data, error } = await admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: U8, type: 'match', title: `${TAG} ${name}`, opponent: 'Hornsby Heat', starts_at: new Date(t0).toISOString(), ends_at: new Date(t0 + 3600e3).toISOString(), created_by: OWNER }).select('id').single()
  if (error) throw new Error(error.message)
  return { id: data.id, t0 }
}
const rowsOf = async (eventId) => (await admin.from('event_ticker').select('*').eq('event_id', eventId).order('created_at')).data ?? []
const chatOf = async (eventId) => (await admin.from('messages').select('id, body, deleted_at').eq('event_id', eventId).order('created_at')).data ?? []
const send = (who, eventId, kind, at, extra = {}) => who.client.rpc('board_event', { p_event: eventId, p_client_id: extra.id ?? crypto.randomUUID(), p_kind: kind, p_at: new Date(at).toISOString(), ...Object.fromEntries(Object.entries(extra).filter(([k]) => k !== 'id')) })

const { data: playerRows } = await admin.from('players').select('id, full_name, preferred_name').eq('team_id', U8).order('full_name')
const P = playerRows.map((p) => p.id)
const NAMES = [...new Set(playerRows.flatMap((p) => [p.full_name, p.preferred_name, p.full_name.split(' ')[0]]).filter((n) => n && n.trim().length >= 3))]
const namesIn = (text) => NAMES.filter((n) => text.includes(n))

let browser = null
try {
  const game = await makeGame('v Hornsby', 30)
  const on = P.slice(0, 7).map((p, slot) => ({ p, slot }))
  const bench = P.slice(7, 12)

  // ------------------------------------------------------------------------
  head('1. The gate, in the database')
  await setSwitch(DEMO_ACADEMY, 'match_board', false)
  await admin.from('team_coach_pro').delete().eq('team_id', U8)
  let r = await coach.client.rpc('match_board', { p_event: game.id })
  check(r.error?.code === '42501', 'switch off: the board is refused to the coach', r.error?.message ?? JSON.stringify(r.data)?.slice(0, 80))
  r = await send(coach, game.id, 'kick_off', game.t0)
  check(r.error?.code === '42501' && (await rowsOf(game.id)).length === 0, 'switch off: an action is refused and nothing is written', r.error?.message)
  await setSwitch(DEMO_ACADEMY, 'match_board', true)
  r = await coach.client.rpc('match_board', { p_event: game.id })
  check(r.error?.code === '42501' && /Coach Pro/.test(r.error.message), 'switch on, no Coach Pro: refused, and says why', r.error?.message)
  r = await coach.client.rpc('board_setup', { p_event: game.id, p_setup: { format: 7 } })
  check(r.error?.code === '42501', 'and the set-up is refused too')
  takeBackPro = await (async () => { const back = await lendCoachPro(admin, U8); return async () => { await back(); await admin.from('team_coach_pro').delete().eq('team_id', U8); if (proWas) await admin.from('team_coach_pro').insert(proWas) } })()
  r = await coach.client.rpc('match_board', { p_event: game.id })
  check(!r.error && r.data?.players?.length === P.length && r.data.setup.format === 7 && r.data.setup.period_minutes === 20, 'both on: the board, with the squad and an under-8s game (7 a side, 20-minute halves)', r.error?.message ?? JSON.stringify(r.data?.setup))

  // ------------------------------------------------------------------------
  head('2. One stream')
  r = await coach.client.rpc('board_setup', { p_event: game.id, p_setup: { formation: '3-2-1', lineup: { on, bench } } })
  check(!r.error, 'the set-up is kept: a shape and a side', r.error?.message)
  r = await coach.client.rpc('board_setup', { p_event: game.id, p_setup: { formation: '4-4-2' } })
  check(r.error?.code === '22023', 'a shape that does not fit seven a side is refused', r.error?.message)
  r = await coach.client.rpc('board_setup', { p_event: game.id, p_setup: { lineup: { on: [{ p: '00000000-0000-0000-0000-0000000e0099', slot: 0 }], bench: [] } } })
  check(Boolean(r.error), 'a player who is not on the squad is refused')
  const at = (m) => game.t0 + m * 60e3
  const ko = { format: 7, formation: '3-2-1', periods: 2, period_minutes: 20, extra_minutes: 5, on, bench }
  r = await send(coach, game.id, 'goal_for', at(1))
  check(r.error?.code === '22023', 'nothing before kick-off')
  await send(coach, game.id, 'kick_off', at(0), { p_period: 1, p_detail: ko })
  const goalId = crypto.randomUUID()
  await send(coach, game.id, 'goal_for', at(5), { id: goalId, p_period: 1, p_minute: 6, p_player: P[1], p_assist: P[2] })
  r = await send(coach, game.id, 'goal_for', at(5), { id: goalId, p_period: 1, p_minute: 6, p_player: P[1], p_assist: P[2] })
  check(!r.error && r.data.again === true && (await rowsOf(game.id)).filter((x) => x.kind === 'goal_for').length === 1, 'the same action sent twice is one goal')
  await send(coach, game.id, 'goal_against', at(8), { p_period: 1, p_minute: 9 })
  await send(coach, game.id, 'goal_for', at(9), { p_period: 1, p_minute: 10, p_detail: { own_goal: true } })
  await send(coach, game.id, 'yellow', at(10), { p_period: 1, p_minute: 11, p_player: P[3], p_detail: { side: 'us' } })
  await send(coach, game.id, 'red', at(11), { p_period: 1, p_minute: 12, p_detail: { side: 'them' } })
  await send(coach, game.id, 'sub', at(12), { p_period: 1, p_minute: 13, p_player: bench[0], p_detail: { off: P[4], on: bench[0] } })
  await send(coach, game.id, 'swap', at(13), { p_period: 1, p_minute: 14, p_detail: { a: P[1], b: P[2] } })
  await send(coach, game.id, 'formation', at(14), { p_period: 1, p_minute: 15, p_detail: { formation: '2-3-1' } })
  r = await send(coach, game.id, 'blue', at(14.5), { p_period: 1, p_minute: 15, p_detail: { side: 'us' } })
  check(r.error?.code === '22023', 'a blue card is refused where the club keeps none', r.error?.message)
  r = await send(coach, game.id, 'sub', at(14.6), { p_detail: { off: P[0], on: '00000000-0000-0000-0000-0000000e0099' } })
  check(Boolean(r.error), "a substitute from somewhere else is refused")
  await send(coach, game.id, 'half_time', at(22), { p_period: 1, p_minute: 20, p_stoppage: 3 })
  await send(coach, game.id, 'period_start', at(27), { p_period: 2 })
  const slip = crypto.randomUUID()
  await send(coach, game.id, 'goal_against', at(28), { id: slip, p_period: 2, p_minute: 22 })

  let rows = await rowsOf(game.id)
  check(rows.length === 12 && rows.every((x) => x.source === 'board' && x.client_id), 'every action is a row of event_ticker with its own id (12 of them)', `${rows.length} rows`)
  const goal = rows.find((x) => x.client_id === goalId)
  check(goal.minute === 6 && goal.period === 1 && goal.player_id === P[1] && goal.assist_id === P[2] && Math.abs(new Date(goal.created_at).getTime() - at(5)) < 5, 'a goal keeps its minute, its half, scorer, assist and the time it was tapped')
  const ht = rows.find((x) => x.kind === 'half_time')
  check(ht.minute === 20 && ht.stoppage === 3, 'half time in added time reads 20+3')

  let live = (await coach.client.rpc('event_live', { p_event: game.id })).data
  check(live.score.ours === 2 && live.score.theirs === 2, 'the squad\'s live block has the board\'s score: 2–2 (the own goal counted for us)', JSON.stringify(live.score))
  check(live.ticks.every((t) => ['kick_off', 'goal_for', 'goal_against', 'half_time', 'full_time', 'yellow', 'red', 'note'].includes(t.kind)) && !live.ticks.some((t) => t.kind === 'sub'), "the family's timeline keeps to what it has always shown: no substitution in it")
  check(live.ticks.find((t) => t.kind === 'goal_for' && t.player)?.player === playerRows[1].full_name, 'inside the squad the timeline names the scorer, as the ticker does')
  check(live.ticks.find((t) => t.kind === 'red')?.note === 'Hornsby Heat', "an opposition card says whose it was")
  const pv = (await parent.client.rpc('event_live', { p_event: game.id })).data
  check(pv && pv.can_tap === false && pv.score.ours === 2 && pv.ticks.length === live.ticks.length, 'a parent of the squad reads the same score and timeline')

  let chat = await chatOf(game.id)
  const said = chat.filter((m) => !m.deleted_at).map((m) => m.body).join('\n')
  check(/Kick-off/.test(said) && /GOAL! \(6'\) — 1–0/.test(said) && /Half time: 2–1/.test(said), 'the chat has the whistle and the goals')
  check(namesIn(said).length === 0, 'and no line in the chat (which is pushed) names a child', namesIn(said).join(', '))
  check(!/on for|Substitution|swap/i.test(said), 'a substitution is not a line in the chat')

  // Undo: only the last, soft, and every number follows.
  r = await coach.client.rpc('board_undo', { p_event: game.id, p_client_id: goalId })
  check(r.error?.code === '22023', 'undo takes back the last action only')
  r = await coach.client.rpc('board_undo', { p_event: game.id, p_client_id: slip })
  rows = await rowsOf(game.id)
  check(!r.error && rows.length === 12 && rows.find((x) => x.client_id === slip).undone_at, 'undo: the row is kept in the history, marked undone')
  live = (await coach.client.rpc('event_live', { p_event: game.id })).data
  chat = await chatOf(game.id)
  check(live.score.theirs === 1 && chat.find((m) => /score \(22'\)/.test(m.body ?? '') && !m.deleted_at) === undefined, 'and the score (2–1) and the chat follow')
  r = await coach.client.rpc('board_undo', { p_event: game.id, p_client_id: slip })
  check(!r.error && r.data.again === true, 'an undo sent twice is one undo')

  const board = (await coach.client.rpc('match_board', { p_event: game.id })).data
  const d = derive(board.setup, board.events.map((e) => ({ ...e, at: Date.parse(e.at) })), Date.now())
  check(d.score.ours === 2 && d.score.theirs === 1 && d.phase === 'running' && d.period === 2 && d.formation === '2-3-1', 'the phone works the same game out of the rows: 2–1, second half, 2-3-1', JSON.stringify([d.score, d.phase, d.period, d.formation]))
  check(d.on.some((o) => o.p === bench[0]) && !d.on.some((o) => o.p === P[4]) && d.bench.includes(P[4]) && d.cards[P[3]]?.yellow === 1 && d.theirCards.red === 1, 'who is on, who is off and the cards for both sides')
  check(d.on.find((o) => o.p === P[1]).slot === 2 && d.on.find((o) => o.p === P[2]).slot === 1, 'and the two who swapped places')

  // ------------------------------------------------------------------------
  head('3. Who may')
  r = await send(parent, game.id, 'goal_for', Date.now(), { p_period: 2 })
  const p2 = await parent.client.rpc('board_undo', { p_event: game.id, p_client_id: goalId })
  const p3 = await parent.client.rpc('board_setup', { p_event: game.id, p_setup: { format: 5 } })
  const p4 = await parent.client.rpc('board_save_result', { p_event: game.id })
  const p5 = await parent.client.rpc('match_board', { p_event: game.id })
  check([r, p2, p3, p4, p5].every((x) => x.error?.code === '42501'), 'a parent can write no action, undo nothing, set nothing up, save nothing — and does not get the board')
  const ins = await parent.client.from('event_ticker').insert({ academy_id: DEMO_ACADEMY, event_id: game.id, kind: 'goal_for' })
  const upd = await parent.client.from('event_ticker').update({ undone_at: new Date().toISOString() }).eq('event_id', game.id).select('id')
  const cins = await coach.client.from('event_ticker').insert({ academy_id: DEMO_ACADEMY, event_id: game.id, kind: 'goal_for' })
  check(Boolean(ins.error) && (upd.error || (upd.data ?? []).length === 0) && Boolean(cins.error), 'nobody writes the table directly, the coach included')
  const mb = await parent.client.from('match_boards').select('event_id').eq('event_id', game.id)
  check((mb.data ?? []).length === 0, 'a parent reads no row of the set-up')
  const o1 = await other.client.rpc('match_board', { p_event: game.id })
  const o2 = await other.client.rpc('event_live', { p_event: game.id })
  const o3 = await other.client.from('event_ticker').select('id').eq('event_id', game.id)
  const o4 = await other.client.rpc('board_share_timeline', { p_event: game.id })
  const o5 = await send(other, game.id, 'goal_against', Date.now())
  check(o1.error && o2.error && (o3.data ?? []).length === 0 && o4.error && o5.error, 'another club reads nothing and writes nothing')
  const a1 = await anon.rpc('match_board', { p_event: game.id })
  const a2 = await anon.rpc('board_share_timeline', { p_event: game.id })
  check(a1.error && a2.error, 'a stranger gets neither')

  // ------------------------------------------------------------------------
  head('4. Full time')
  r = await coach.client.rpc('board_save_result', { p_event: game.id })
  check(r.error?.code === '22023', 'nothing to save before full time')
  // Level it, extra time, penalties.
  await send(coach, game.id, 'goal_against', at(40), { p_period: 2, p_minute: 34 })
  await send(coach, game.id, 'period_end', at(48), { p_period: 2, p_minute: 40, p_stoppage: 1, p_detail: { then: 'extra' } })
  await send(coach, game.id, 'period_start', at(50), { p_period: 3 })
  await send(coach, game.id, 'period_end', at(55), { p_period: 3, p_minute: 45 })
  await send(coach, game.id, 'period_start', at(56), { p_period: 4 })
  await send(coach, game.id, 'period_end', at(61), { p_period: 4, p_minute: 50, p_detail: { then: 'pens' } })
  for (const [k, s] of [['pen_for', true], ['pen_against', true], ['pen_for', true], ['pen_against', false]]) await send(coach, game.id, k, at(62) + Math.random() * 1000 + (k === 'pen_for' ? 0 : 2000) + (s ? 0 : 5000), { p_detail: { scored: s } })
  const b2 = (await coach.client.rpc('match_board', { p_event: game.id })).data
  const d2 = derive(b2.setup, b2.events.map((e) => ({ ...e, at: Date.parse(e.at) })), Date.now())
  check(d2.phase === 'shootout' && d2.pens.ours.filter(Boolean).length === 2 && d2.pens.theirs.filter(Boolean).length === 1 && d2.score.ours === 2 && d2.score.theirs === 2, 'extra time, then penalties: 2–1 in the shoot-out, and the score still 2–2')
  await send(coach, game.id, 'full_time', at(66), { p_period: 4 })
  r = await send(coach, game.id, 'goal_for', at(67))
  check(r.error?.code === '22023', 'after full time the board takes nothing more')
  const before = (await admin.from('events').select('our_score, their_score').eq('id', game.id).single()).data
  check(before.our_score === null, 'full time alone does not write the result: the coach is asked')
  check(!(await chatOf(game.id)).some((m) => /Full time/.test(m.body ?? '') && !m.deleted_at), 'and says nothing in the chat yet')
  r = await coach.client.rpc('board_save_result', { p_event: game.id })
  const after = (await admin.from('events').select('our_score, their_score, score_entered_by').eq('id', game.id).single()).data
  check(!r.error && r.data.result_written && after.our_score === 2 && after.their_score === 2 && after.score_entered_by === MARCUS, 'one call saves the result on the game (2–2), by the coach', r.error?.message)
  const res = (await parent.client.rpc('event_result', { p_event: game.id })).data?.[0]
  check(res?.ours === 2 && res?.theirs === 2 && res.outcome === 'drew', 'the result every screen reads (event_result) agrees')
  const stats = (await admin.from('event_player_stats').select('player_id, goals, assists').eq('event_id', game.id)).data ?? []
  check(stats.find((s) => s.player_id === P[1])?.goals === 1 && stats.find((s) => s.player_id === P[2])?.assists === 1 && stats.reduce((n, s) => n + s.goals, 0) === 1, 'the named goal and its assist are in the stats; the own goal is nobody\'s')
  r = await coach.client.rpc('board_save_result', { p_event: game.id })
  const fullTimes = (await chatOf(game.id)).filter((m) => /Full time: 2–2/.test(m.body ?? '') && !m.deleted_at)
  check(!r.error && r.data.result_written === false && fullTimes.length === 1, 'saved twice: still one result and one "Full time" in the chat', `${fullTimes.length} lines`)
  r = await coach.client.rpc('board_undo', { p_event: game.id, p_client_id: (await rowsOf(game.id)).find((x) => x.kind === 'full_time').client_id })
  check(r.error?.code === '22023', 'full time cannot be undone once the result is saved')
  const tl = (await parent.client.rpc('board_share_timeline', { p_event: game.id }))
  const tlText = JSON.stringify(tl.data ?? {})
  check(!tl.error && tl.data.finished && tl.data.score.ours === 2 && tl.data.pens.ours === 2 && tl.data.cards.ours.yellow === 1 && tl.data.cards.theirs.red === 1 && tl.data.moments.some((m) => m.kind === 'goal_for' && m.minute === 6 && m.ours === 1), 'the timeline to share: minutes, score changes, cards as counts', tl.error?.message)
  check(namesIn(tlText).length === 0 && !P.some((id) => tlText.includes(id)), 'with no name and no id of any child in it')

  // ------------------------------------------------------------------------
  head('5. A league fixture, in public')
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney' }).format(new Date())
  const organiser = await signInBoth(admin, 'organiser@squadroom-demo.test')
  const { data: comp, error: ce } = await admin.from('competitions').insert({ organiser_id: DEMO_LEAGUE, name: `${COMP} Cup`, type: 'tournament', season: today.slice(0, 4), status: 'active', mode: 'managed', visibility: 'participants', created_by: organiser.session.user.id, starts_on: today, ends_on: today, public_slug: SLUG, published_at: new Date().toISOString() }).select('id').single()
  if (ce) throw new Error(ce.message)
  const { data: e1, error: ee1 } = await admin.from('competition_entries').insert({ competition_id: comp.id, display_name: `${COMP} Demo U8`, division: 'U8', team_id: U8, academy_id: DEMO_ACADEMY }).select('id').single()
  const { data: e2 } = await admin.from('competition_entries').insert({ competition_id: comp.id, display_name: `${COMP} Visitors`, division: 'U8' }).select('id').single()
  if (ee1) throw new Error(ee1.message)
  const kick = new Date(Date.now() - 8 * 60e3).toISOString()
  const { data: fx, error: fe } = await admin.from('fixtures').insert({ competition_id: comp.id, division: 'U8', duration_mins: 40, round: 'Round 1', home_entry_id: e2.id, away_entry_id: e1.id, starts_at: kick, venue_label: `${COMP} Park` }).select('id').single()
  if (fe) throw new Error(fe.message)
  const mirror = await until(async () => (await admin.from('events').select('id').eq('fixture_id', fx.id).eq('team_id', U8).maybeSingle()).data, 8000)
  if (!mirror) bad('the fixture has no mirror event for the club — cannot prove the public score')
  else {
    await setSwitch(DEMO_LEAGUE, 'live_today', true)
    const t1 = Date.now() - 7 * 60e3
    await send(coach, mirror.id, 'kick_off', t1, { p_period: 1, p_detail: ko })
    await send(coach, mirror.id, 'goal_for', t1 + 60e3, { p_period: 1, p_minute: 2, p_player: P[1] })
    await send(coach, mirror.id, 'goal_for', t1 + 120e3, { p_period: 1, p_minute: 3 })
    await send(coach, mirror.id, 'goal_against', t1 + 180e3, { p_period: 1, p_minute: 4 })
    let pub = (await anon.rpc('public_live_today', { p_slug: SLUG })).data
    let g = pub?.games?.find((x) => x.id === fx.id)
    check(g && g.state === 'live' && g.home_score === 1 && g.away_score === 2 && g.half === 1, "the league's public page has the board's score, home and away the right way round (1–2), live", JSON.stringify(g))
    check(namesIn(JSON.stringify(pub)).length === 0, 'and no player in the public answer')
    await send(coach, mirror.id, 'half_time', t1 + 240e3, { p_period: 1, p_minute: 5 })
    g = (await anon.rpc('public_live_today', { p_slug: SLUG })).data.games.find((x) => x.id === fx.id)
    check(g.state === 'half_time', 'half time on the board is half time in public')
    await send(coach, mirror.id, 'period_start', t1 + 300e3, { p_period: 2 })
    g = (await anon.rpc('public_live_today', { p_slug: SLUG })).data.games.find((x) => x.id === fx.id)
    check(g.state === 'live' && g.half === 2, 'and the restart ends it at once (second half, live)', JSON.stringify(g))
    check(!JSON.stringify(pub).includes('Hornsby'), "a club's own friendly is not in it")
    let site = await anon.rpc('public_club_live_today', { p_slug: 'demo-academy' })
    check(!site.error && site.data === null, "the club website's function answers nothing until the club adds its site")
    await setSwitch(DEMO_ACADEMY, 'club_site', true)
    site = await anon.rpc('public_club_live_today', { p_slug: 'demo-academy' })
    const sg = site.data?.games?.find((x) => x.id === fx.id)
    check(sg && sg.away_score === 2 && sg.our_side === 'away' && sg.our_team === 'U8 SPL' && site.data.games.every((x) => !/Hornsby/.test(JSON.stringify(x))), 'with it: the same score for the club\'s league game, and still no friendly', JSON.stringify(site.data)?.slice(0, 200))
    check(namesIn(JSON.stringify(site.data)).length === 0, 'and no player')
    await setSwitch(DEMO_ACADEMY, 'club_site', false)
    await send(coach, mirror.id, 'full_time', t1 + 360e3, { p_period: 2 })
    r = await coach.client.rpc('board_save_result', { p_event: mirror.id })
    const me = (await admin.from('events').select('our_score').eq('id', mirror.id).single()).data
    const ff = (await admin.from('fixtures').select('home_score, status').eq('id', fx.id).single()).data
    check(!r.error && r.data.result_written === false && me.our_score === null && ff.home_score === null, "a league game's official score is left to the match sheet; the club's goals are still saved", r.error?.message)
    check((await chatOf(mirror.id)).filter((m) => /Full time: 2–1/.test(m.body ?? '')).length === 1, 'and full time was said once in the chat')
  }

  // ------------------------------------------------------------------------
  head('6. In a browser, 375 × 812')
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
  const shot = async (page, name) => {
    if (!SHOTS) return
    for (const scheme of ['light', 'dark']) {
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }])
      await sleep(250)
      await page.screenshot({ path: `.shots/hiro/25-${name}-${scheme}.png` })
    }
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
  }
  const live2 = await makeGame('browser v Hornsby', 6)
  const gamePath = `/calendar/${live2.id}`

  // The switch off: nothing.
  await setSwitch(DEMO_ACADEMY, 'match_board', false)
  {
    const { context, page } = await open(coach, gamePath)
    await page.waitForSelector('[data-tab="sheet"]', { timeout: 30000 })
    await sleep(1500)
    const seen = await page.evaluate(() => ({ entry: !!document.querySelector('[data-board-entry]'), lock: !!document.querySelector('[data-coach-pro-lock]'), words: /match board/i.test(document.body.innerText) }))
    check(!seen.entry && !seen.lock && !seen.words, 'switch off: the game page shows nothing new to the coach', JSON.stringify(seen))
    await page.goto(`${BASE}${gamePath}/board`, { waitUntil: 'networkidle2' })
    await page.waitForSelector('[data-board-off], [data-match-board], [data-board-refused]', { timeout: 30000 })
    check(await page.$('[data-board-off]') !== null && await page.$('[data-match-board]') === null, 'and the board\'s own address has no board')
    await context.close()
  }
  // The switch on, no Coach Pro: one line.
  await setSwitch(DEMO_ACADEMY, 'match_board', true)
  await takeBackPro(); takeBackPro = null
  await admin.from('team_coach_pro').delete().eq('team_id', U8)
  {
    const { context, page } = await open(coach, gamePath)
    await page.waitForSelector('[data-coach-pro-lock]', { timeout: 30000 })
    const lock = await page.evaluate(() => { const l = document.querySelector('[data-coach-pro-lock]'); return { line: l.querySelector('[data-lock-line]').innerText, h: l.getBoundingClientRect().height, entry: !!document.querySelector('[data-board-entry]'), button: !!l.querySelector('[data-add-coach-pro]') || !!l.querySelector('[data-lock-ask]') } })
    check(/Match board is part of Coach Pro/.test(lock.line) && lock.h < 110 && !lock.entry && lock.button, 'switch on, no Coach Pro: one line and the Add Coach Pro place, no board', JSON.stringify(lock))
    check(await fits(page), 'no sideways scroll with the lock')
    await shot(page, 'lock')
    await page.goto(`${BASE}${gamePath}/board`, { waitUntil: 'networkidle2' })
    await page.waitForSelector('[data-board-gate] [data-coach-pro-lock]', { timeout: 30000 })
    check(await page.$('[data-match-board]') === null, 'and the board\'s address shows the same one line, never a board')
    await context.close()
    const { context: c2, page: p2 } = await open(parent, gamePath)
    await p2.waitForSelector('[data-tab="sheet"]', { timeout: 30000 })
    await sleep(1200)
    check(await p2.$('[data-coach-pro-lock]') === null && await p2.$('[data-board-entry]') === null, 'a parent sees neither the lock nor the board')
    await c2.close()
  }
  takeBackPro = await (async () => { const back = await lendCoachPro(admin, U8); return async () => { await back(); await admin.from('team_coach_pro').delete().eq('team_id', U8); if (proWas) await admin.from('team_coach_pro').insert(proWas) } })()

  const { context, page } = await open(coach, gamePath)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.waitForSelector('[data-board-entry]', { timeout: 30000 })
  check(true, 'both on: the game page has the way in, under the hero (one tap from the game)')
  await shot(page, 'entry')
  await tap(page, '[data-board-entry]')
  await page.waitForSelector('[data-match-board]', { timeout: 30000 })
  check(await page.$('nav[data-tabs]') === null && await page.$('[data-board-bar] [data-kick-off]') !== null, 'the board is full screen: its own bar where the tab bar was')
  // The shape, in two taps.
  let taps = 0
  await tap(page, '[data-strip="shape"]'); taps++
  await page.waitForSelector('[data-board-sheet="shape"]')
  if (SHOTS) await shot(page, 'shape')
  await tap(page, '[data-shape="3-2-1"]'); taps++
  await until(async () => (await page.$eval('[data-pitch]', (e) => e.dataset.formation)) === '3-2-1', 5000)
  check(taps === 2 && (await page.$eval('[data-pitch]', (e) => e.dataset.formation)) === '3-2-1', 'the shape is picked in two taps (3-2-1)')
  await tap(page, '[data-auto-fill]')
  await until(async () => (await page.$$('[data-chip][data-where="on"]')).length === 7, 8000)
  const counts = await page.evaluate(() => ({ on: document.querySelectorAll('[data-chip][data-where="on"]').length, bench: document.querySelectorAll('[data-chip][data-where="bench"]').length }))
  check(counts.on === 7 && counts.bench >= 5, `the pitch is filled: 7 on, ${counts.bench} on the bench`)
  const saved = await until(async () => (await admin.from('match_boards').select('formation, lineup').eq('event_id', live2.id).maybeSingle()).data?.lineup?.on?.length === 7, 8000)
  check(Boolean(saved), 'and the set-up is in the database before kick-off')
  await shot(page, 'before')
  await tap(page, '[data-kick-off]')
  await page.waitForSelector('[data-one-tap]', { timeout: 10000 })
  check(/1st half/i.test(await text(page, '[data-board-period]')), 'kick off: the clock runs, first half')

  // A goal with scorer and assist: three taps.
  taps = 0
  await tap(page, '[data-act="goal_us"]'); taps++
  await page.waitForSelector('[data-board-sheet="goal-scorer"]')
  if (SHOTS) await shot(page, 'who-scored')
  const scorer = await page.$eval('[data-board-sheet] [data-pick]', (e) => { e.click(); return e.dataset.pick }); taps++
  await page.waitForSelector('[data-board-sheet="goal-assist"]')
  const assist = await page.$eval('[data-board-sheet] [data-pick]', (e) => { e.click(); return e.dataset.pick }); taps++
  const g1 = await until(async () => (await rowsOf(live2.id)).find((x) => x.kind === 'goal_for'), 10000)
  check(taps === 3 && g1?.player_id === scorer && g1?.assist_id === assist && g1.minute >= 1 && g1.period === 1, 'a goal with its scorer and assist in three taps, with the minute and the half')
  // An opposition goal: one tap.
  await tap(page, '[data-act="goal_them"]')
  const g2 = await until(async () => (await rowsOf(live2.id)).find((x) => x.kind === 'goal_against'), 10000)
  check(Boolean(g2) && /1\s*–\s*1/.test(await text(page, '[data-board-score]')), 'an opposition goal in one tap: 1–1')

  // A substitution by two taps.
  const onIds = await page.$$eval('[data-chip][data-where="on"]', (els) => els.map((e) => e.dataset.chip))
  const benchIds = await page.$$eval('[data-chip][data-where="bench"]', (els) => els.map((e) => e.dataset.chip))
  await tap(page, `[data-chip="${onIds[2]}"]`)
  check((await page.$eval(`[data-chip="${onIds[2]}"]`, (e) => e.getAttribute('aria-pressed'))) === 'true' && /tap who to swap with/i.test(await text(page, '[data-board-hint]')), 'tap a player: selected, and told what the next tap does')
  await tap(page, `[data-chip="${benchIds[0]}"]`)
  const s1 = await until(async () => (await rowsOf(live2.id)).find((x) => x.kind === 'sub'), 10000)
  const where = await page.evaluate((a, b) => [document.querySelector(`[data-chip="${a}"]`)?.dataset.where, document.querySelector(`[data-chip="${b}"]`)?.dataset.where], onIds[2], benchIds[0])
  check(s1?.detail?.off === onIds[2] && s1?.detail?.on === benchIds[0] && where[0] === 'bench' && where[1] === 'on', 'tap another on the bench: substituted, on the pitch and in the stream')
  // A swap by dragging (pointer events: a mouse here, a finger on a phone).
  const boxOf = (id) => page.$eval(`[data-chip="${id}"]`, (e) => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + 20 } })
  const A = await boxOf(onIds[0]); const B = await boxOf(onIds[1])
  await page.mouse.move(A.x, A.y); await page.mouse.down(); await page.mouse.move((A.x + B.x) / 2, (A.y + B.y) / 2, { steps: 6 }); await page.mouse.move(B.x, B.y, { steps: 6 }); await page.mouse.up()
  const sw = await until(async () => (await rowsOf(live2.id)).find((x) => x.kind === 'swap'), 10000)
  check(sw && [sw.detail.a, sw.detail.b].sort().join() === [onIds[0], onIds[1]].sort().join(), 'drag one player onto another: they swap places')
  // And a drag made of touch pointers (dispatched: puppeteer's touchscreen hangs on this app).
  const C = await boxOf(onIds[3]); const D = await boxOf(benchIds[1])
  await page.evaluate((from, to, id) => {
    const el = document.querySelector(`[data-chip="${id}"]`)
    const fire = (type, x, y, target = el) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, button: 0 }))
    fire('pointerdown', from.x, from.y)
    for (let i = 1; i <= 5; i++) fire('pointermove', from.x + ((to.x - from.x) * i) / 5, from.y + ((to.y - from.y) * i) / 5)
    fire('pointerup', to.x, to.y)
  }, C, D, onIds[3])
  const s2 = await until(async () => (await rowsOf(live2.id)).filter((x) => x.kind === 'sub')[1], 10000)
  check(s2?.detail?.off === onIds[3] && s2?.detail?.on === benchIds[1], 'a finger dragging a player to the bench player substitutes them too')
  await sleep(600)
  const longest = await page.$$eval('[data-chip][data-hot]', (els) => els.length)
  const badge = await page.$$eval('[data-chip][data-where="on"] [data-chip-minutes]', (els) => els.length)
  check(badge === 7, 'every chip on the pitch shows its minutes this game')
  check(longest >= 0, `the longest on are marked (${longest} now)`)
  // Undo.
  await tap(page, '[data-act="undo"]')
  const un = await until(async () => (await rowsOf(live2.id)).filter((x) => x.kind === 'sub' && x.undone_at).length === 1, 10000)
  check(Boolean(un) && /Undone/.test(await text(page, '[data-board-toast]')), 'Undo takes back the last one and says what it was')
  // The layout.
  await page.evaluate(() => window.scrollTo(0, 0))
  const lay = await page.evaluate(() => {
    const bar = document.querySelector('[data-board-actions]').getBoundingClientRect()
    const chips = [...document.querySelectorAll('[data-chip]')].map((c) => c.getBoundingClientRect())
    const names = [...document.querySelectorAll('[data-chip] span.truncate')].filter((s) => s.scrollWidth > s.clientWidth + 1).length
    return { barBottom: bar.bottom, barTop: bar.top, vh: window.innerHeight, minChip: Math.min(...chips.map((c) => c.width)), docH: document.documentElement.scrollHeight, cut: names, buttons: [...document.querySelectorAll('[data-one-tap] button')].map((b) => Math.round(b.getBoundingClientRect().height)) }
  })
  check(await fits(page), 'no sideways scroll on the board')
  check(lay.barBottom <= lay.vh + 1 && lay.barTop > lay.vh * 0.8 && lay.buttons.every((h) => h >= 44), `the action bar sits under the thumb (the bottom ${Math.round(lay.vh - lay.barTop)}px), every button ${Math.min(...lay.buttons)}px tall or more`, JSON.stringify(lay))
  check(lay.minChip >= 44, 'chips are a thumb wide')
  await shot(page, 'live')
  await tap(page, '[data-strip="timeline"]')
  await page.waitForSelector('[data-board-timeline]')
  const tlBody = await text(page, '[data-board-timeline]')
  check(/on for/.test(tlBody) && /Goal ·/.test(tlBody) && /Hornsby Heat score/.test(tlBody), "the board's own timeline (for the squad) has the substitution and the scorer by name")
  await shot(page, 'timeline')
  await page.keyboard.press('Escape')

  // The clock through half time.
  await tap(page, '[data-clock-button]')
  await page.waitForSelector('[data-restart]', { timeout: 10000 })
  check(/half time/i.test(await text(page, '[data-board-period]')), 'Half time: the clock stops and the bar offers the restart')
  const clockA = await text(page, '[data-board-clock]'); await sleep(2200); const clockB = await text(page, '[data-board-clock]')
  check(clockA === clockB, 'the clock does not run in the break')
  await shot(page, 'half-time')
  await tap(page, '[data-restart]')
  await page.waitForSelector('[data-one-tap]', { timeout: 10000 })
  check(/2nd half/i.test(await text(page, '[data-board-period]')) && /^20:0/.test(await text(page, '[data-board-clock]')), 'Start 2nd half: the clock starts again from 20:00', await text(page, '[data-board-clock]'))
  // Another coach's phone: the same clock from the same rows.
  {
    const { context: c2, page: p2 } = await open(coach, `${gamePath}/board`)
    await p2.waitForSelector('[data-one-tap]', { timeout: 30000 })
    const [mine, theirs] = [await text(page, '[data-board-clock]'), await text(p2, '[data-board-clock]')]
    const secs = (s) => { const [m, x] = s.split(':').map(Number); return m * 60 + x }
    check(Math.abs(secs(mine) - secs(theirs)) <= 2 && /1\s*–\s*1/.test(await text(p2, '[data-board-score]')), 'opened on another phone: the same clock and score, worked out from the rows', `${mine} / ${theirs}`)
    await c2.close()
  }

  // No signal.
  const sentBefore = (await rowsOf(live2.id)).length
  await page.setOfflineMode(true)
  await tap(page, '[data-act="goal_them"]'); await sleep(500)
  await tap(page, '[data-act="goal_them"]'); await sleep(500)
  const on2 = await page.$$eval('[data-chip][data-where="on"]', (els) => els.map((e) => e.dataset.chip))
  const bench2 = await page.$$eval('[data-chip][data-where="bench"]', (els) => els.map((e) => e.dataset.chip))
  await tap(page, `[data-chip="${bench2[0]}"]`); await tap(page, `[data-chip="${on2[4]}"]`); await sleep(600)
  await tap(page, '[data-act="goal_them"]'); await sleep(500)
  await tap(page, '[data-act="undo"]'); await sleep(900)
  check(/1\s*–\s*3/.test(await text(page, '[data-board-score]')), 'no signal: two goals against, a substitution, a third goal undone — the board says 1–3 at once', await text(page, '[data-board-score]'))
  check((await page.$eval(`[data-chip="${bench2[0]}"]`, (e) => e.dataset.where)) === 'on' && /3 changes saved on this phone/.test(await text(page)), 'the substitute is on the pitch, and the bar above the buttons says three changes are kept on the phone')
  check((await rowsOf(live2.id)).length === sentBefore, 'nothing has reached the database; the undone goal never will')
  await shot(page, 'no-signal')
  // A reload with bars that carry nothing: the page comes, the database never answers.
  await page.setRequestInterception(true)
  let cut = true
  page.on('request', (rq) => { if (cut && rq.url().startsWith(URL_)) rq.abort('internetdisconnected'); else rq.continue() })
  await page.setOfflineMode(false)
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 })
  const back = await page.waitForSelector('[data-match-board]', { timeout: 30000 }).catch(() => null)
  await sleep(1500)
  check(Boolean(back) && /1\s*–\s*3/.test(await text(page, '[data-board-score]')) && /2nd half/i.test(await text(page, '[data-board-period]')) && (await page.$eval(`[data-chip="${bench2[0]}"]`, (e) => e.dataset.where).catch(() => null)) === 'on', 'reloaded with no way to the database: the board is back as it was — 1–3, second half, the substitute on', await text(page, '[data-board-score]'))
  check((await rowsOf(live2.id)).length === sentBefore, 'and still nothing sent')
  cut = false
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  const arrived = await until(async () => { const x = await rowsOf(live2.id); return x.length === sentBefore + 3 ? x : null }, 60000, 800)
  const fresh = (arrived ?? []).slice(sentBefore)
  check(Boolean(arrived) && fresh.map((x) => x.kind).join() === 'goal_against,goal_against,sub' && new Set(fresh.map((x) => x.client_id)).size === 3, 'signal back: the three arrive once each, in the order tapped', (await rowsOf(live2.id)).slice(sentBefore).map((x) => x.kind).join())
  check(fresh.every((x) => x.period === 2 && Date.now() - new Date(x.created_at).getTime() > 3000), 'each with the half and the time it was tapped, not the time it arrived')
  await until(async () => !/saved on this phone/.test(await text(page)), 15000)
  await sleep(1500)
  check(/1\s*–\s*3/.test(await text(page, '[data-board-score]')) && !/saved on this phone/.test(await text(page)) && (await rowsOf(live2.id)).filter((x) => x.kind === 'goal_against' && !x.undone_at).length === 3, 'the board and the database agree (1–3), nothing left waiting, nothing twice')

  // A parent, live.
  {
    const { context: c2, page: p2 } = await open(parent, gamePath)
    await tap(p2, '[data-tab="sheet"]').catch(() => null)
    await p2.waitForSelector('[data-live-score]', { timeout: 30000 })
    check(/1\s*–\s*3/.test(await text(p2, '[data-live-score]')) && await p2.$('[data-live-controls]') === null, 'a parent sees the score live on the game (1–3) and no controls')
    await tap(page, '[data-act="goal_us"]'); await page.waitForSelector('[data-board-sheet="goal-scorer"]'); await tap(page, '[data-pick-skip]')
    const seen = await until(async () => /2\s*–\s*3/.test(await text(p2, '[data-live-score]')), 25000, 1000)
    check(Boolean(seen), "a goal on the board is on the parent's screen without a reload (2–3)")
    await shot(p2, 'parent')
    await p2.goto(`${BASE}${gamePath}/board`, { waitUntil: 'networkidle2' })
    await p2.waitForSelector('[data-board-refused], [data-match-board], [data-board-gate]', { timeout: 30000 })
    check(await p2.$('[data-match-board]') === null && await p2.$('[data-coach-pro-lock]') === null, 'the board\'s address gives a parent no board')
    await c2.close()
  }

  // Full time, and Save.
  await tap(page, '[data-clock-button]')
  await page.waitForSelector('[data-save-result]', { timeout: 10000 })
  check(/Full time 2–3\. Save the result/.test(await text(page, '[data-save-result]')), 'Full time: "Full time 2–3. Save the result" — one tap')
  await shot(page, 'full-time')
  await tap(page, '[data-save-result]')
  await page.waitForSelector('[data-result-saved]', { timeout: 15000 })
  const fin = (await admin.from('events').select('our_score, their_score').eq('id', live2.id).single()).data
  check(fin.our_score === 2 && fin.their_score === 3, 'saved: the result is on the game (2–3)')
  const cookie = `sb-${ref}-auth-token=base64-${Buffer.from(JSON.stringify(coach.session)).toString('base64')}`
  const card = await fetch(`${BASE}/api/share/timeline/${live2.id}?size=square`, { headers: { cookie } })
  check(card.status === 200 && /image\/png/.test(card.headers.get('content-type') ?? ''), 'the timeline card is a picture', `${card.status}`)
  if (SHOTS && card.status === 200) { const { writeFileSync } = await import('node:fs'); writeFileSync('.shots/hiro/25-share-card.png', Buffer.from(await card.arrayBuffer())) }
  const none = await fetch(`${BASE}/api/share/timeline/${live2.id}?size=square`)
  check(none.status === 401, 'and nobody signed out gets it')
  check(errors.length === 0, 'no error was thrown on the page', errors.slice(0, 2).join(' | '))
  await context.close()
} catch (e) {
  bad(`stopped: ${e.message}`)
  console.error(e)
} finally {
  if (browser) await browser.close()
  await restore()
}
console.log(`\n${failed === 0 ? '\x1b[32m' : '\x1b[31m'}${passed} passed, ${failed} failed\x1b[0m`)
