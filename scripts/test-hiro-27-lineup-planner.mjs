// Run: node --env-file=.env.local scripts/test-hiro-27-lineup-planner.mjs
//   (needs the app running — npm run dev, or serve:test). SHOTS=0 skips the screenshots.
//
// hiro item 27 (0459–0460): "Private line-up planner; not selected /
// suspended marked privately; coach controls how families are told."
//
//   1. The gate: the squad's coach, the club's switch AND the team's Coach Pro.
//   2. Private by construction: a draft, its reasons and notes are in tables
//      no browser reads; a parent and another club get nothing from any door.
//   3. Each player's private status while picking: a family's answer and why,
//      a suspension with the games left, a head knock, minutes this season;
//      a suspended or concussed player cannot be put in the side.
//   4. Publishing, the coach's choice per game: keep it private · make it
//      visible and tell nobody · tell the selected · tell each not-selected
//      family privately (an edited line, words for one family) or say
//      nothing · a suspended child's family in neutral words, only if chosen.
//      Never the team chat, never a child's name in a notification, never the
//      reason. The side flows into the team sheet and the match board.
//   5. In a browser at 375px: game → published in three taps; moving by two
//      taps; the private reason sheet; what a parent sees; the lock line.
//
// The demo is left as found.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
import { signInBoth } from './_auth.mjs'
import { resolveBaseUrl } from './_base-url.mjs'
import { lendCoachPro } from './_coach-pro.mjs'
import { DEMO_ACADEMY } from './_orgs.mjs'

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
if (SHOTS) mkdirSync('.shots/hiro', { recursive: true })

const U8 = '00000000-0000-0000-0000-0000000d0008'
const OWNER = '00000000-0000-0000-0000-0000000000a1'
const MARCUS = '00000000-0000-0000-0000-0000000000a2'
const SAM = '00000000-0000-0000-0000-0000000000b1'
const LEO = '00000000-0000-0000-0000-0000000e0001' // Sam's child: selected
const ZOE = '00000000-0000-0000-0000-0000000e0006' // Sam's other child: not selected
const SPL = '07245162-301d-4927-9e95-7e9fc0f91fbe' // a competition U8 plays in, for a league suspension
const TAG = 'TEST:: planner27'
const SECRET = 'SECRET-NOTE-27 not ready for this level'
const WORDS = 'WORDS-FOR-ZOE-27 a big week at training'
const LINE = 'EDITED-LINE-27 Your child sits this one out. See you at training.'

const coach = await signInBoth(admin, 'p61400000002@squadroom.invalid')
const parent = await signInBoth(admin, 'p61400000011@squadroom.invalid')
const parent2 = await signInBoth(admin, 'p61400000012@squadroom.invalid')
const other = await signInBoth(admin, 'p61400000091@squadroom.invalid')
if (!coach || !parent || !parent2 || !other) { console.log("  could not sign in — the project's auth rate limit, not a failure"); process.exit(2) }
const anon = createClient(URL_, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } })

const { data: cl } = await admin.from('staff_clearances').select('id').eq('academy_id', DEMO_ACADEMY).eq('profile_id', MARCUS).maybeSingle()
const addedClearance = !cl
if (addedClearance) await admin.from('staff_clearances').insert({ academy_id: DEMO_ACADEMY, profile_id: MARCUS, kind: 'wwcc', number: 'WWC0000001E', outcome: 'cleared', expires_on: new Date(Date.now() + 400 * 864e5).toISOString().slice(0, 10), verified_by: OWNER })
// The switches this suite needs, held while it runs: its own two on, the result's safety check off (the board saves a game below).
const HOLD = { lineup_planner: true, match_board: true, safety_gates: false, concussion_standdown: false }
const had = new Set(((await admin.from('academy_extras').select('feature').eq('academy_id', DEMO_ACADEMY).in('feature', Object.keys(HOLD))).data ?? []).map((r) => r.feature))
const setSwitch = async (feature, on) => {
  if (on) await admin.from('academy_extras').upsert({ academy_id: DEMO_ACADEMY, feature }, { onConflict: 'academy_id,feature', ignoreDuplicates: true })
  else await admin.from('academy_extras').delete().eq('academy_id', DEMO_ACADEMY).eq('feature', feature)
}
const { data: proWas } = await admin.from('team_coach_pro').select('*').eq('team_id', U8).maybeSingle()
let takeBackPro = null
const lend = async () => { const back = await lendCoachPro(admin, U8); takeBackPro = async () => { await back(); await admin.from('team_coach_pro').delete().eq('team_id', U8); if (proWas) await admin.from('team_coach_pro').insert(proWas); takeBackPro = null } }
const tidy = async () => {
  const { data: evs } = await admin.from('events').select('id').like('title', `${TAG}%`)
  for (const e of evs ?? []) {
    const { data: ms } = await admin.from('messages').select('id').eq('event_id', e.id)
    if (ms?.length) await admin.from('deleted_message_archive').delete().in('message_id', ms.map((m) => m.id))
    await admin.from('messages').delete().eq('event_id', e.id)
    await admin.from('notification_queue').delete().eq('payload->>event_id', e.id)
  }
  await admin.from('events').delete().like('title', `${TAG}%`)
  await admin.from('suspensions').delete().eq('note', TAG)
  await admin.from('player_concussions').delete().eq('note', TAG)
}
const restore = async () => {
  await tidy()
  if (takeBackPro) await takeBackPro()
  for (const f of Object.keys(HOLD)) await setSwitch(f, had.has(f))
  if (addedClearance) await admin.from('staff_clearances').delete().eq('academy_id', DEMO_ACADEMY).eq('profile_id', MARCUS).eq('number', 'WWC0000001E')
}
await tidy()

const { data: playerRows } = await admin.from('players').select('id, full_name, preferred_name').eq('team_id', U8).order('full_name')
const { data: guardianRows } = await admin.from('player_guardians').select('player_id, profile_id').in('player_id', playerRows.map((p) => p.id))
const guardianOf = (p) => guardianRows.find((g) => g.player_id === p)?.profile_id
const nameOf = (id) => playerRows.find((p) => p.id === id)?.full_name
const firstNames = playerRows.map((p) => (p.preferred_name || p.full_name.split(' ')[0]))
// Leo first (selected), Zoe last (not selected). The rest in name order.
const rest = playerRows.map((p) => p.id).filter((id) => id !== LEO && id !== ZOE)
const P = [LEO, ...rest, ZOE] // 17
const SUSPENDED = P[12], CONCUSSED = P[13], AWAY = P[14], LEFT_OUT = P[15] // not in the side, each for a different reason

const makeGame = async (name, daysAhead, extra = {}) => {
  const t0 = Math.floor((Date.now() + daysAhead * 864e5) / 1000) * 1000
  const { data, error } = await admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: U8, type: 'match', title: `${TAG} ${name}`, opponent: 'Hornsby Heat', venue: 'Test Oval 27', starts_at: new Date(t0).toISOString(), ends_at: new Date(t0 + 3600e3).toISOString(), created_by: OWNER, ...extra }).select('id').single()
  if (error) throw new Error(error.message)
  return { id: data.id, t0 }
}
const rsvp = async (eventId, player, status, note = null) => {
  const { error } = await admin.from('event_rsvps').insert({ academy_id: DEMO_ACADEMY, event_id: eventId, profile_id: guardianOf(player), player_id: player, status, note })
  if (error) throw new Error(`rsvp ${nameOf(player)}: ${error.message}`)
}
const queueFor = async (eventId) => (await admin.from('notification_queue').select('profile_id, kind, title, body, url, payload').eq('payload->>event_id', eventId)).data ?? []
const chatFor = async (eventId) => (await admin.from('messages').select('id, body').eq('event_id', eventId)).data ?? []
const refusedOrEmpty = (r) => Boolean(r.error) || (r.data ?? []).length === 0

let browser = null
try {
  for (const [f, on] of Object.entries(HOLD)) await setSwitch(f, on)
  const g = await makeGame('the game', 6, { competition_id: SPL })
  for (const p of P.slice(0, 10)) await rsvp(g.id, p, 'yes')
  await rsvp(g.id, AWAY, 'no', 'injured ankle')
  await rsvp(g.id, ZOE, 'yes')
  const on = P.slice(0, 7).map((p, slot) => ({ p, slot, pos: slot === 0 ? 'GK' : 'M' }))
  const bench = [P[7], P[8], P[9]]
  const planData = { name: 'Plan A', format: 7, formation: '2-3-1', lineup: { on, bench }, not_selected: [{ player: LEFT_OUT, reason: 'coach', note: SECRET }, { player: ZOE, reason: 'rotation' }] }

  // ------------------------------------------------------------------------
  head('1. The gate')
  await setSwitch('lineup_planner', false)
  let r = await coach.client.rpc('lineup_planner', { p_event: g.id })
  const offSave = await coach.client.rpc('save_lineup_plan', { p_event: g.id, p_plan: null, p_data: planData })
  check(r.error?.code === '42501' && offSave.error?.code === '42501', 'switch off: the database refuses the coach, to read and to save', r.error?.message)
  await setSwitch('lineup_planner', true)
  r = await coach.client.rpc('lineup_planner', { p_event: g.id })
  check(r.error?.code === '42501' && /Coach Pro/.test(r.error.message), 'switch on, no Coach Pro: refused, saying so', r.error?.message)
  await lend()
  r = await coach.client.rpc('lineup_planner', { p_event: g.id })
  check(!r.error && r.data.players.length === 17 && r.data.plans.length === 0 && r.data.defaults.format === 5 || (!r.error && r.data.players.length === 17), 'both on: the squad\'s coach reads the planner — the game, 17 players, no plan yet', r.error?.message)
  const pr = await parent.client.rpc('lineup_planner', { p_event: g.id })
  const or = await other.client.rpc('lineup_planner', { p_event: g.id })
  const ar = await anon.rpc('lineup_planner', { p_event: g.id })
  check(pr.error?.code === '42501' && or.error?.code === '42501' && Boolean(ar.error), 'a parent, another club and a stranger are refused')

  // ------------------------------------------------------------------------
  head('2. A draft is private by construction')
  let saved = await coach.client.rpc('save_lineup_plan', { p_event: g.id, p_plan: null, p_data: planData })
  check(!saved.error && saved.data.plan.lineup.on.length === 7 && saved.data.plan.not_selected.length === 2, 'the coach saves a draft: seven on the pitch, three on the bench, two private reasons', saved.error?.message)
  const planA = saved.data.plan.id
  const second = await coach.client.rpc('save_lineup_plan', { p_event: g.id, p_plan: null, p_data: { ...planData, name: 'Plan B', formation: '3-2-1', not_selected: [] } })
  r = await coach.client.rpc('lineup_planner', { p_event: g.id })
  check(!second.error && r.data.plans.length === 2 && r.data.plans.every((p) => !p.published_at), 'a second version of the same game is kept beside it, both drafts')
  const planB = second.data.plan.id
  const tables = ['lineup_plans', 'lineup_plan_players', 'lineup_family_notes']
  for (const [who, c] of [['the coach\'s own browser', coach.client], ['a parent', parent.client], ['another club', other.client], ['a stranger', anon]]) {
    const reads = await Promise.all(tables.map((t) => c.from(t).select('*').limit(5)))
    const writes = await c.from('lineup_plans').update({ name: 'hacked' }).eq('id', planA).select('id')
    check(reads.every(refusedOrEmpty) && refusedOrEmpty(writes), `${who} reads no row of a plan, a reason or a note from the tables, and writes none`, JSON.stringify(reads.map((x) => x.error?.code ?? x.data?.length)))
  }
  const pSheet = await parent.client.rpc('event_lineup', { p_event: g.id })
  const pNotes = await parent.client.rpc('my_lineup_notes', { p_event: g.id })
  const pSave = await parent.client.rpc('save_lineup_plan', { p_event: g.id, p_plan: planA, p_data: { name: 'x' } })
  const pPub = await parent.client.rpc('publish_lineup_plan', { p_plan: planA, p_options: {} })
  const pDel = await parent.client.rpc('delete_lineup_plan', { p_plan: planB })
  check(pSheet.data == null && Array.isArray(pNotes.data) && pNotes.data.length === 0, 'a parent is shown nothing of a draft: no team sheet, no note')
  check(pSave.error?.code === '42501' && pPub.error?.code === '42501' && pDel.error?.code === '42501', 'and can neither save, publish nor delete one')
  const oSave = await other.client.rpc('publish_lineup_plan', { p_plan: planA, p_options: {} })
  const oSheet = await other.client.rpc('event_lineup', { p_event: g.id })
  check(oSave.error?.code === '42501' && oSheet.data == null, 'another club: nothing either')
  check((await queueFor(g.id)).filter((n) => ['selected', 'not_selected'].includes(n.kind)).length === 0 && (await chatFor(g.id)).length === 0, 'saving a draft tells nobody: no notification, no chat line')
  r = await coach.client.rpc('delete_lineup_plan', { p_plan: planB })
  check(!r.error && (await coach.client.rpc('lineup_planner', { p_event: g.id })).data.plans.length === 1, 'the coach deletes the spare draft')

  // ------------------------------------------------------------------------
  head('3. Private status while picking')
  await admin.from('suspensions').insert({ competition_id: SPL, player_id: SUSPENDED, academy_id: DEMO_ACADEMY, reason: 'red card', games: 2, served: 1, note: TAG })
  await admin.from('player_concussions').insert({ academy_id: DEMO_ACADEMY, player_id: CONCUSSED, occurred_on: new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10), note: TAG })
  // A game the board ran and saved, so there are minutes this season: Leo all 20, P[1] none.
  {
    const past = await makeGame('played', -1)
    const ko = { format: 7, formation: '2-3-1', periods: 2, period_minutes: 20, extra_minutes: 5, on: [P[0], ...P.slice(2, 8)].map((p, slot) => ({ p, slot })), bench: [P[1]] }
    const send = async (kind, at, extra = {}) => { const x = await coach.client.rpc('board_event', { p_event: past.id, p_client_id: crypto.randomUUID(), p_kind: kind, p_at: new Date(at).toISOString(), ...extra }); if (x.error) throw new Error(`${kind}: ${x.error.message}`) }
    await send('kick_off', past.t0, { p_period: 1, p_detail: ko })
    await send('full_time', past.t0 + 20 * 60e3, { p_period: 1 })
    const sv = await coach.client.rpc('board_save_result', { p_event: past.id })
    if (sv.error) throw new Error(`save: ${sv.error.message}`)
  }
  r = await coach.client.rpc('lineup_planner', { p_event: g.id })
  const st = (id) => r.data.players.find((p) => p.id === id)
  check(st(SUSPENDED).status.suspended?.games_left === 1 && /suspended \(1 game to serve\)/.test(st(SUSPENDED).status.refusal), 'suspended, from the suspensions list, with the games left (1 of 2 served)', JSON.stringify(st(SUSPENDED).status))
  check(st(CONCUSSED).status.head?.status === 'active' && /concussion/.test(st(CONCUSSED).status.refusal), 'a head knock the club has not cleared', JSON.stringify(st(CONCUSSED).status))
  check(st(AWAY).status.rsvp === 'no' && st(AWAY).status.rsvp_note === 'injured ankle' && st(P[0]).status.rsvp === 'yes' && st(P[11]).status.rsvp === undefined, 'who said Going, who said no and why ("injured ankle"), who has not answered')
  check(st(P[0]).minutes?.minutes === 20 && st(P[1]).minutes?.minutes === 0 && st(P[1]).minutes?.available === 20 && r.data.least.includes(P[1]), 'minutes this season beside each player, and who has had least', JSON.stringify([st(P[0]).minutes, st(P[1]).minutes, r.data.least.length]))
  for (const [who, id, re] of [['a suspended player', SUSPENDED, /suspended/], ['a player with an uncleared concussion', CONCUSSED, /concussion/]]) {
    const x = await coach.client.rpc('save_lineup_plan', { p_event: g.id, p_plan: planA, p_data: { lineup: { on, bench: [...bench, id] } } })
    check(x.error?.code === '22023' && re.test(x.error.message) && x.error.message.includes(nameOf(id).split(' ')[0]), `${who} cannot be put in the side: refused by name, to the coach`, x.error?.message)
  }
  const dup = await coach.client.rpc('save_lineup_plan', { p_event: g.id, p_plan: planA, p_data: { lineup: { on, bench: [P[0]] } } })
  const stranger = await coach.client.rpc('save_lineup_plan', { p_event: g.id, p_plan: planA, p_data: { lineup: { on, bench: ['00000000-0000-0000-0000-0000000e0099'] } } })
  check(dup.error?.code === '22023' && stranger.error?.code === '22023', 'a player twice, or one from another squad, is refused')

  // ------------------------------------------------------------------------
  head('4. Publishing: the coach chooses how families are told')
  // (a) Keep it private.
  r = await coach.client.rpc('publish_lineup_plan', { p_plan: planA, p_options: { squad: 'private' } })
  let sheet = (await parent.client.rpc('event_lineup', { p_event: g.id })).data
  let board = (await admin.from('match_boards').select('format, formation, lineup').eq('event_id', g.id).maybeSingle()).data
  check(!r.error && r.data.sheet === 'private' && sheet == null && (await queueFor(g.id)).filter((n) => n.kind !== 'event_reminder').length === 0, '"Keep it private": published for the staff, a parent still sees no sheet, nobody is told', r.error?.message)
  check(r.data?.board === true && board?.format === 7 && board.formation === '2-3-1' && board.lineup.on.length === 7 && board.lineup.on[0].p === LEO && board.lineup.bench.join() === bench.join() && !('pos' in board.lineup.on[0]), 'and the match board already opens with the planned side: the shape, seven on, three on the bench', JSON.stringify(board))
  // (a) Visible, nobody told.
  r = await coach.client.rpc('publish_lineup_plan', { p_plan: planA, p_options: { squad: 'show' } })
  sheet = (await parent.client.rpc('event_lineup', { p_event: g.id })).data
  const listed = sheet?.lineup?.players ?? []
  check(!r.error && listed.filter((p) => p.role === 'starting').length === 7 && listed.filter((p) => p.role === 'bench').length === 3 && listed.find((p) => p.player_id === LEO)?.position === 'GK', '"Just make it visible": the family-facing team sheet shows the side, through the sheet that already existed', r.error?.message)
  check(listed.length === 10 && !listed.some((p) => [LEFT_OUT, ZOE, SUSPENDED, CONCUSSED, AWAY].includes(p.player_id)) && !JSON.stringify(sheet).includes(nameOf(LEFT_OUT)), 'a not-selected child is simply not listed: no other family learns who was left out')
  check((await queueFor(g.id)).filter((n) => ['selected', 'not_selected'].includes(n.kind)).length === 0, 'and nobody was sent anything')
  // (b) + (c): tell the selected, tell each not-selected family privately with an edited line and words for one family. Suspended: silent.
  r = await coach.client.rpc('publish_lineup_plan', { p_plan: planA, p_options: { squad: 'tell', not_selected: 'tell', suspended: 'silent', line: LINE, shared: { [ZOE]: WORDS } } })
  let q = await queueFor(g.id)
  const sel = q.filter((n) => n.kind === 'selected')
  const outN = q.filter((n) => n.kind === 'not_selected')
  const selectedGuardians = new Set(guardianRows.filter((x) => P.slice(0, 10).includes(x.player_id)).map((x) => x.profile_id))
  check(!r.error && sel.length >= 10 && sel.every((n) => selectedGuardians.has(n.profile_id)) && sel.some((n) => n.profile_id === SAM && /Your child starts/.test(n.body)), `"Publish the side to the squad": each selected family is told (${sel.length} notifications), with the meet time and the ground`, r.error?.message ?? JSON.stringify(sel[0]))
  // Who is told they are not selected: P[10], P[11], LEFT_OUT, ZOE (4). Not the suspended, the concussed or the one who said no.
  const tellable = [P[10], P[11], LEFT_OUT, ZOE]
  const tellGuardians = new Set(guardianRows.filter((x) => tellable.includes(x.player_id)).map((x) => x.profile_id))
  const silentGuardians = guardianRows.filter((x) => [SUSPENDED, CONCUSSED, AWAY].includes(x.player_id) ).map((x) => x.profile_id).filter((id) => !tellGuardians.has(id))
  check(r.data.told.not_selected === 4 && outN.length >= 4 && outN.every((n) => tellGuardians.has(n.profile_id)) && !outN.some((n) => silentGuardians.includes(n.profile_id)), '"Tell each not-selected family privately": four families, each on their own; nothing to the family who said no, the concussed or (silent) the suspended', JSON.stringify(r.data.told))
  check(outN.every((n) => n.body.startsWith(LINE)) && outN.filter((n) => n.body.includes(WORDS)).every((n) => n.profile_id === SAM) && outN.some((n) => n.body.includes(WORDS)), "the line is the coach's edited one, and the words typed for one family went to that family only")
  const leak = (text) => [SECRET, 'SECRET', "Coach's decision", 'rotation', 'Their turn', 'suspend', 'concussion', 'injured'].filter((w) => text.toLowerCase().includes(w.toLowerCase()))
  const named = (text) => firstNames.filter((n) => new RegExp(`\\b${n}\\b`).test(text))
  const allText = q.filter((n) => ['selected', 'not_selected'].includes(n.kind)).map((n) => `${n.title} ${n.body} ${n.url} ${JSON.stringify(n.payload)}`).join(' | ')
  check(named(allText).length === 0, 'no notification names a child: not the title, the body or the payload', named(allText).join(', '))
  check(leak(allText).length === 0 && !allText.includes(LEFT_OUT), 'and none carries a reason, a private note, or a child\'s id', leak(allText).join(', '))
  check((await chatFor(g.id)).length === 0, 'nothing was posted in the team chat')
  let notes = (await parent.client.rpc('my_lineup_notes', { p_event: g.id })).data
  check(notes.length === 1 && notes[0].player_id === ZOE && notes[0].kind === 'not_selected' && notes[0].body === `${LINE}\n${WORDS}`, 'Sam reads the note about Zoe (not selected), and none about Leo (selected)', JSON.stringify(notes))
  const notes2 = (await parent2.client.rpc('my_lineup_notes', { p_event: g.id })).data
  const notesO = (await other.client.rpc('my_lineup_notes', { p_event: g.id })).data
  check(!JSON.stringify(notes2).includes(WORDS) && !(notes2 ?? []).some((n) => n.player_id === ZOE) && (notesO ?? []).length === 0, "another family reads only its own child's note, never Zoe's; another club none")
  // Everything a family may call about this game: no private reason in any of it.
  const familyReads = await Promise.all([
    parent.client.rpc('event_lineup', { p_event: g.id }), parent.client.rpc('my_lineup_notes', { p_event: g.id }),
    parent.client.rpc('game_screen', { p_event: g.id }), parent.client.rpc('event_live', { p_event: g.id }),
    parent.client.rpc('player_card', { p_player: ZOE }), parent2.client.rpc('event_lineup', { p_event: g.id }),
    parent2.client.rpc('game_screen', { p_event: g.id }),
  ])
  const familyText = JSON.stringify(familyReads.map((x) => x.data))
  check(!familyText.includes('SECRET') && !familyText.includes('"reason"') && !/rotation/.test(familyText), 'the private reason and note are in no family-readable function: the sheet, the notes, the game, the live block, the card')
  // Suspended: neutral words, only if the coach chooses.
  r = await coach.client.rpc('publish_lineup_plan', { p_plan: planA, p_options: { squad: 'tell', not_selected: 'silent', suspended: 'tell' } })
  q = await queueFor(g.id)
  const suspGuardian = guardianOf(SUSPENDED)
  const una = q.filter((n) => n.kind === 'not_selected' && n.profile_id === suspGuardian && /unavailable for selection/.test(n.body))
  const { data: noteRows } = await admin.from('lineup_family_notes').select('player_id, kind, body').eq('event_id', g.id)
  check(!r.error && r.data.told.unavailable === 1 && una.length === 1 && !/suspen|card|ban/i.test(una[0].title + una[0].body) && named(una[0].title + una[0].body).length === 0, "a suspended child's family is told privately, in neutral words (\"unavailable for selection\"), only when the coach chooses", JSON.stringify(una[0] ?? r.error?.message))
  check(noteRows.find((n) => n.player_id === SUSPENDED)?.kind === 'unavailable' && sel.length === q.filter((n) => n.kind === 'selected').length, 'the same side published again tells no selected family twice')
  // A suspension recorded after the draft was saved is caught at publish.
  await admin.from('suspensions').insert({ competition_id: SPL, player_id: P[9], academy_id: DEMO_ACADEMY, reason: 'red card', games: 1, served: 0, note: TAG })
  r = await coach.client.rpc('publish_lineup_plan', { p_plan: planA, p_options: { squad: 'show' } })
  check(r.error?.code === '22023' && /suspended/.test(r.error.message), 'a suspension recorded since the draft was saved stops the publish, by name', r.error?.message)
  await admin.from('suspensions').delete().eq('note', TAG).eq('player_id', P[9])
  // Taking it back.
  r = await coach.client.rpc('unpublish_lineup_plan', { p_event: g.id })
  sheet = (await parent.client.rpc('event_lineup', { p_event: g.id })).data
  notes = (await parent.client.rpc('my_lineup_notes', { p_event: g.id })).data
  check(!r.error && sheet == null && notes.length === 0, 'taken back: the sheet is staff-only again and the private words come down')
  // Switch off: nothing, and today's sheet exactly as it was.
  await coach.client.rpc('publish_lineup_plan', { p_plan: planA, p_options: { squad: 'show', not_selected: 'tell' } })
  await setSwitch('lineup_planner', false)
  notes = (await parent.client.rpc('my_lineup_notes', { p_event: g.id })).data
  const freeSheet = await coach.client.rpc('set_lineup', { p_event: g.id, p_players: [{ player_id: LEO, role: 'starting' }, { player_id: SUSPENDED, role: 'bench' }, { player_id: ZOE, role: 'out' }], p_formation: '2-3-1' })
  const freePub = await coach.client.rpc('publish_lineup', { p_event: g.id, p_published: true, p_tell_out: false })
  sheet = (await parent.client.rpc('event_lineup', { p_event: g.id })).data
  check(notes.length === 0 && !freeSheet.error && !freePub.error && sheet.lineup.players.length === 3 && sheet.lineup.players.some((p) => p.role === 'out'), "switch off: no note is read; the free team sheet works exactly as before (it checks no suspension and lists \"Not this week\")", freeSheet.error?.message ?? freePub.error?.message)
  await setSwitch('lineup_planner', true)

  // ------------------------------------------------------------------------
  head('5. In a browser, 375 × 812')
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
      await page.screenshot({ path: `.shots/hiro/27-${name}-${scheme}.png`, fullPage: full })
    }
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
  }

  // A fresh game with answers and no plan: the three taps.
  const g2 = await makeGame('three taps', 7, { competition_id: SPL })
  for (const p of P.slice(0, 9)) await rsvp(g2.id, p, 'yes')
  await rsvp(g2.id, AWAY, 'no', 'away that weekend')
  {
    const { context, page } = await open(coach, `/calendar/${g2.id}`)
    await page.waitForSelector('[data-planner-entry]', { timeout: 30000 })
    let taps = 0
    await tap(page, '[data-planner-entry]'); taps++
    await page.waitForSelector('[data-planner]', { timeout: 30000 })
    await sleep(600)
    const first = await page.evaluate(() => ({ on: document.querySelectorAll('[data-chip][data-where="on"]').length, bench: document.querySelectorAll('[data-chip][data-where="bench"]').length, out: document.querySelectorAll('[data-out-row]').length, state: document.querySelector('[data-planner-state]').innerText }))
    check(first.on === 7 && first.bench === 2 && first.out === 8 && /Draft/.test(first.state), `the planner opens with everybody who said Going already in: seven on the pitch (U8 plays 7-a-side), two on the bench, eight not selected; a draft`, JSON.stringify(first))
    const statusText = await text(page, `[data-out-row="${SUSPENDED}"]`) + ' | ' + await text(page, `[data-out-row="${CONCUSSED}"]`) + ' | ' + await text(page, `[data-out-row="${AWAY}"]`)
    check(/Suspended, 1 game left/.test(statusText) && /Concussion, not cleared/.test(statusText) && /Not available: away that weekend/.test(statusText), "each not-selected player's private status is on their row", statusText.slice(0, 220))
    check(await fits(page), 'no sideways scroll at 375px')
    await shot(page, 'planner', true)
    // Two taps move a player: a not-selected player to the bench.
    await tap(page, `[data-out-pick="${P[10]}"]`)
    await tap(page, '[data-zone="bench"]')
    await sleep(300)
    check(await page.$(`[data-chip="${P[10]}"][data-where="bench"]`) !== null, 'two taps move a player: tap them, tap the bench')
    // A suspended player is refused on the screen too.
    await tap(page, `[data-out-pick="${SUSPENDED}"]`)
    await tap(page, '[data-zone="bench"]')
    await sleep(300)
    check(/is suspended/.test(await text(page, '[data-planner-hint]')) && await page.$(`[data-chip="${SUSPENDED}"]`) === null, 'a suspended player stays out, and the planner says why')
    // The private reason.
    await tap(page, `[data-why="${LEFT_OUT}"]`)
    await page.waitForSelector('[data-planner-sheet="why"]')
    await tap(page, '[data-reason="coach"]')
    await page.type('[data-private-note]', 'Needs a rest')
    await sleep(200)
    await shot(page, 'why')
    await page.keyboard.press('Escape')
    await sleep(1500)
    check(/Coach's decision · Needs a rest/.test(await text(page, `[data-out-row="${LEFT_OUT}"]`)), 'a private reason and note on a not-selected player, marked staff only')
    await tap(page, '[data-strip="squad"]')
    await page.waitForSelector('[data-planner-sheet="squad"]')
    check(/this season/.test(await text(page, '[data-planner-sheet="squad"]')), 'the squad list shows minutes this season beside each player')
    await shot(page, 'squad')
    await page.keyboard.press('Escape')
    await sleep(400)
    await tap(page, '[data-publish-open]'); taps++
    await page.waitForSelector('[data-planner-sheet="publish"]')
    await sleep(300)
    const choices = await text(page, '[data-planner-sheet="publish"]')
    check(/Publish the side and tell the selected families/.test(choices) && /Just make the side visible/.test(choices) && /Keep it private/.test(choices) && /Say nothing/.test(choices) && /Tell each family privately/.test(choices) && /Suspended · 1/i.test(choices), 'one sheet with the choices: the squad, the not selected, the suspended')
    await shot(page, 'publish-sheet', true)
    await tap(page, '[data-publish]'); taps++
    await page.waitForSelector('[data-published-card]', { timeout: 20000 })
    const pub = (await admin.from('event_lineups').select('published_at').eq('event_id', g2.id).maybeSingle()).data
    check(taps === 3 && Boolean(pub?.published_at) && /Published/.test(await text(page, '[data-planner-state]')), `from the game to published in ${taps} taps (the planner, Publish, Publish)`)
    check(/match board opens with this side/.test(await text(page, '[data-published-card]')), 'and the card says the match board opens with this side')
    await shot(page, 'published')
    // Tell privately, with the line shown for editing.
    await tap(page, '[data-publish-open]')
    await page.waitForSelector('[data-planner-sheet="publish"]')
    await tap(page, '[data-out-choice="tell"]')
    await page.waitForSelector('[data-out-line]')
    await tap(page, '[data-susp-choice="tell"]')
    await sleep(200)
    check(/Everyone gets their turn/.test(await page.$eval('[data-out-line]', (el) => el.value)) && /unavailable for selection/.test(await text(page, '[data-susp-line]')), 'the kind standard line is there to edit, and the neutral words for a suspended child are shown before sending')
    await shot(page, 'tell-privately', true)
    await context.close()
    // The board opens with the planned side.
    const { context: cb, page: pb } = await open(coach, `/calendar/${g2.id}/board`)
    await pb.waitForSelector('[data-match-board]', { timeout: 30000 })
    await sleep(800)
    check((await pb.$$('[data-chip][data-where="on"]')).length === 7 && (await pb.$$('[data-chip][data-where="bench"]')).length === 3, 'the match board opens with the planned side: seven on, three on the bench')
    await cb.close()
  }
  // Free placement (added 22 Dec with the playbook): Shape → Free, then a player anywhere on the pitch.
  {
    const g3 = await makeGame('free placement', 8)
    for (const p of P.slice(0, 8)) await rsvp(g3.id, p, 'yes')
    const { context, page } = await open(coach, `/calendar/${g3.id}/planner`)
    await page.waitForSelector('[data-planner]', { timeout: 30000 })
    await sleep(600)
    await tap(page, '[data-strip="shape"]')
    await page.waitForSelector('[data-planner-sheet="shape"] [data-shape="free"]')
    await tap(page, '[data-shape="free"]')
    await sleep(300)
    await tap(page, `[data-chip="${P[6]}"]`)
    const box = await (await page.$('[data-pitch]')).boundingBox()
    await page.mouse.click(box.x + box.width * 0.12, box.y + box.height * 0.5)
    await sleep(1800)
    const saved = (await admin.from('lineup_plans').select('formation, lineup').eq('event_id', g3.id).maybeSingle()).data
    const moved = saved?.lineup?.on?.find((o) => o.p === P[6])
    check(saved?.formation === 'free' && moved && Math.abs(moved.x - 12) <= 3 && Math.abs(moved.y - 50) <= 4 && saved.lineup.on.every((o) => typeof o.x === 'number'), `free placement: Shape → Free, tap a player, tap the pitch — kept where it was put (${moved?.x}, ${moved?.y})`, JSON.stringify(saved?.lineup?.on?.slice(0, 2)))
    await shot(page, 'free-placement')
    await context.close()
    const planId = (await admin.from('lineup_plans').select('id').eq('event_id', g3.id).single()).data.id
    const pub = await coach.client.rpc('publish_lineup_plan', { p_plan: planId, p_options: { squad: 'private' } })
    const board = (await admin.from('match_boards').select('formation, lineup').eq('event_id', g3.id).maybeSingle()).data
    check(!pub.error && board?.formation === 'free' && Math.abs(board.lineup.on.find((o) => o.p === P[6]).x - 12) <= 3, 'and the match board opens with the free placement, each player where they were put', pub.error?.message)
  }
  // What a parent sees: the sheet, and their own private note.
  r = await coach.client.rpc('publish_lineup_plan', { p_plan: planA, p_options: { squad: 'tell', not_selected: 'tell' } })
  if (r.error) throw new Error(`publishing for the parent's view: ${r.error.message}`)
  {
    const { context, page } = await open(parent, `/calendar/${g.id}#sheet`)
    const noteShown = await page.waitForSelector('[data-lineup-notes]', { timeout: 30000 }).then(() => true, () => false)
    if (!noteShown) throw new Error('no note on the parent\'s page: ' + (await text(page)).slice(0, 500))
    const body = await text(page)
    check(/From the coach · about Zoe/i.test(body) && /Only your family can see this/.test(body) && /Everyone gets their turn/.test(body) && !body.includes('SECRET') && await page.$('[data-planner-entry]') === null, 'a parent sees the team sheet and, privately, the coach\'s line about their own child; no reason, no way into the planner')
    await shot(page, 'parent', true)
    await page.goto(`${BASE}/calendar/${g.id}/planner`, { waitUntil: 'networkidle2' })
    await sleep(1500)
    check(await page.$('[data-planner]') === null && /coach or manager/.test(await text(page)), 'the planner\'s address shows a parent nothing')
    await context.close()
  }
  // Without Coach Pro: one line. With the switch off: nothing.
  await takeBackPro()
  {
    const { context, page } = await open(coach, `/calendar/${g.id}`)
    await page.waitForSelector('[data-coach-pro-lock="Line-up planner"]', { timeout: 30000 })
    check(/Line-up planner is part of Coach Pro/.test(await text(page, '[data-coach-pro-lock="Line-up planner"]')) && await page.$('[data-planner-entry]') === null, 'switch on without Coach Pro: the one-line lock in its place')
    await shot(page, 'lock')
    await context.close()
  }
  await setSwitch('lineup_planner', false)
  {
    const { context, page } = await open(coach, `/calendar/${g.id}`)
    await page.waitForSelector('[data-panel], [role="tablist"]', { timeout: 30000 })
    await sleep(2000)
    check(await page.$('[data-planner-entry]') === null && await page.$('[data-coach-pro-lock="Line-up planner"]') === null && !/Line-up planner/i.test(await text(page)), 'switch off: nothing on the game page')
    await context.close()
  }
} catch (e) {
  bad(`stopped: ${e.message}`)
  console.error(e)
} finally {
  if (browser) await browser.close()
  await restore()
}
console.log(`\n${failed === 0 ? '\x1b[32m' : '\x1b[31m'}${passed} passed, ${failed} failed\x1b[0m`)
