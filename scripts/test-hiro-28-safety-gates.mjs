// Run: BASE_URL=http://localhost:3102 node --env-file=.env.local scripts/test-hiro-28-safety-gates.mjs
//   (needs the app running). SHOTS=0 skips the screenshots.
//
// hiro item 28 (0462): "Publishing a result runs safety gates: concussion
// check, suspension counts reduced."
//
//   1. The gate: the club's switch AND the team's Coach Pro. Without them a
//      result saves exactly as before and the check does not exist.
//   2. The database enforces it on every road a result takes: the form is
//      refused until the check is answered; the whistle (the free ticker's
//      full time) and a results file are never refused, their score is HELD
//      and written when the check is answered; the board's save is refused.
//   3. The check: head knocks (none reported, or who → a concussion record
//      and the family told, no child named); the cards confirmed; a
//      sending-off needs the coach's answer and makes the club's OWN
//      suspension; a suspension is counted down once a game for a player who
//      took no part, never in its own game, never by the league.
//   4. One line in the activity log, in counts.
//   5. Private: a parent, another club and a stranger read and answer nothing.
//   6. In a browser at 375px: the result form opens the check, three taps to
//      a saved result; the waiting card after the whistle; the lock line.
//
// The demo is left as found.
import { hiro, U8, OWNER, LEO, ZOE, sleep } from './_hiro.mjs'

const TAG = 'TEST:: gates28'
const h = await hiro({ item: '28', hold: { safety_gates: true, concussion_standdown: false, match_board: true, lineup_planner: true } })
const { admin, anon, coach, parent, parent2, other, check, head, DEMO_ACADEMY } = h

const tidy = async () => {
  const { data: evs } = await admin.from('events').select('id').like('title', `${TAG}%`)
  const ids = (evs ?? []).map((e) => e.id)
  for (const id of ids) {
    const { data: ms } = await admin.from('messages').select('id').eq('event_id', id)
    if (ms?.length) await admin.from('deleted_message_archive').delete().in('message_id', ms.map((m) => m.id))
    await admin.from('messages').delete().eq('event_id', id)
    await admin.from('notification_queue').delete().eq('payload->>event_id', id)
    await admin.from('activity_log').delete().eq('subject_id', id)
    await admin.from('suspensions').delete().eq('from_club_event_id', id)
  }
  await admin.from('player_concussions').delete().eq('academy_id', DEMO_ACADEMY).like('note', 'Reported at the result check%Gates28 FC%')
  await admin.from('suspensions').delete().eq('academy_id', DEMO_ACADEMY).like('note', '%Gates28 FC%')
  await admin.from('events').delete().like('title', `${TAG}%`)
}
h.tidies.push(tidy)
await tidy()

const makeGame = async (name, minutesAgo, extra = {}) => {
  const t0 = Math.floor((Date.now() - minutesAgo * 60e3) / 1000) * 1000
  const { data, error } = await admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: U8, type: 'match', title: `${TAG} ${name}`, opponent: 'Gates28 FC', venue: 'Test Oval 28', starts_at: new Date(t0).toISOString(), ends_at: new Date(t0 + 3600e3).toISOString(), created_by: OWNER, ...extra }).select('id').single()
  if (error) throw new Error(error.message)
  return data.id
}
const scoreOf = async (id) => (await admin.from('events').select('our_score, their_score').eq('id', id).single()).data
const checkRow = async (id) => (await admin.from('result_safety_checks').select('*').eq('event_id', id).maybeSingle()).data
const { data: playerRows } = await admin.from('players').select('id, full_name, preferred_name').eq('team_id', U8).order('full_name')
const others = playerRows.map((p) => p.id).filter((id) => id !== LEO && id !== ZOE)
const firstNames = playerRows.map((p) => p.preferred_name || p.full_name.split(' ')[0])

try {
  await h.holdAll()
  // Six games, oldest first, all in the last three hours.
  const gFree = await makeGame('no gate', 170)
  const g1 = await makeGame('the form', 160)
  const g2 = await makeGame('the whistle', 150)
  const g3 = await makeGame('the file', 110, { external_ref: `${TAG}-ref` })
  const g4 = await makeGame('the board', 130)
  const g5 = await makeGame('the browser', 120)

  // ------------------------------------------------------------------------
  head('1. The gate: the switch AND Coach Pro')
  await h.setSwitch('safety_gates', false)
  let r = await coach.client.rpc('safety_check', { p_event: gFree })
  const off1 = h.refused(r)
  r = await coach.client.rpc('answer_safety_check', { p_event: gFree, p_answers: { head_knocks: [] } })
  const off2 = h.refused(r)
  r = await coach.client.rpc('set_event_result', { p_event: gFree, p_ours: 2, p_theirs: 1 })
  check(off1 && off2 && !r.error && (await scoreOf(gFree)).our_score === 2 && !(await checkRow(gFree)), 'switch off: the check does not exist (the database refuses it) and a result saves exactly as before', r.error?.message)
  await h.setSwitch('safety_gates', true)
  r = await coach.client.rpc('safety_check', { p_event: g1 })
  const noPro = h.refused(r) && /Coach Pro is not on/.test(r.error.message)
  r = await coach.client.rpc('set_event_result', { p_event: g1, p_ours: 9, p_theirs: 9 })
  check(noPro && !r.error && (await scoreOf(g1)).our_score === 9, 'switch on without Coach Pro: still no gate, and the database says "Coach Pro is not on for this team"', r.error?.message)
  await coach.client.rpc('set_event_result', { p_event: g1 })
  await h.lend()

  // ------------------------------------------------------------------------
  head('2. Every road a result takes')
  r = await coach.client.rpc('set_event_result', { p_event: g1, p_ours: 3, p_theirs: 1 })
  check(Boolean(r.error) && /Do the safety check first/.test(r.error.message) && (await scoreOf(g1)).our_score === null, 'the form: a result is refused until the check is answered ("Do the safety check first…")', r.error?.message)
  // The whistle.
  for (const kind of ['kick_off', 'goal_for', 'goal_for', 'goal_against', 'full_time']) {
    r = await coach.client.rpc('live_tick', { p_event: g2, p_kind: kind })
    if (r.error) throw new Error(`live_tick ${kind}: ${r.error.message}`)
  }
  let row = await checkRow(g2)
  check(!r.error && (await scoreOf(g2)).our_score === null && row?.state === 'waiting' && row.held_ours === 2 && row.held_theirs === 1, 'the whistle: full time on the free ticker is never refused; the score is held (2–1), the game has no result yet', JSON.stringify(row))
  // The file.
  r = await coach.client.rpc('apply_imported_results', { p_academy: DEMO_ACADEMY, p_team: U8, p_events: [{ external_ref: `${TAG}-ref`, our_score: 4, their_score: 0 }] })
  row = await checkRow(g3)
  check(!r.error && (await scoreOf(g3)).our_score === null && row?.state === 'waiting' && row.held_ours === 4, 'a results file is not stopped by one waiting check: its score is held (4–0), not written', r.error?.message ?? JSON.stringify(row))
  // The board.
  const t4 = (await admin.from('events').select('starts_at').eq('id', g4).single()).data.starts_at
  const at = (m) => new Date(new Date(t4).getTime() + m * 60e3).toISOString()
  const cid = () => crypto.randomUUID()
  const on7 = [LEO, ...others.slice(0, 6)]
  r = await admin.from('match_boards').upsert({ event_id: g4, academy_id: DEMO_ACADEMY, format: 7, formation: '2-3-1', periods: 2, period_minutes: 20, extra_minutes: 5, lineup: { on: on7.map((p, slot) => ({ p, slot })), bench: [others[6]] } })
  if (r.error) throw new Error(`board set-up: ${r.error.message}`)
  for (const [kind, m, extra] of [['kick_off', 0, {}], ['goal_for', 5, { p_player: LEO }], ['red', 12, { p_player: others[0] }], ['yellow', 14, { p_player: others[1] }], ['half_time', 20, {}], ['period_start', 25, { p_period: 2 }], ['full_time', 45, {}]]) {
    r = await coach.client.rpc('board_event', { p_event: g4, p_client_id: cid(), p_kind: kind, p_at: at(m), ...extra })
    if (r.error) throw new Error(`board_event ${kind}: ${r.error.message}`)
  }
  r = await coach.client.rpc('board_save_result', { p_event: g4 })
  const boardRefused = Boolean(r.error) && /Do the safety check first/.test(r.error.message)
  const sc = (await coach.client.rpc('safety_check', { p_event: g4 })).data
  check(boardRefused && (await scoreOf(g4)).our_score === null && sc?.cards?.length === 2 && sc.cards.some((c) => c.kind === 'red' && c.player === others[0]), "the board: \"Save the result\" is refused too, and the check already holds the board's cards (a red, a yellow)", r.error?.message ?? JSON.stringify(sc?.cards))

  // ------------------------------------------------------------------------
  head('3. The check')
  r = await coach.client.rpc('answer_safety_check', { p_event: g1, p_answers: {} })
  check(Boolean(r.error) && /head-knock question/.test(r.error.message), 'the head-knock question must be answered: an empty answer is refused', r.error?.message)
  r = await coach.client.rpc('answer_safety_check', { p_event: g1, p_answers: { head_knocks: [] } })
  row = await checkRow(g1)
  check(!r.error && row?.state === 'done' && row.head_knocks.length === 0 && Boolean(row.answered_at) && row.answered_by === coach.session.user.id, '"No": kept as none reported, with who answered and when', r.error?.message)
  r = await coach.client.rpc('set_event_result', { p_event: g1, p_ours: 3, p_theirs: 1 })
  check(!r.error && (await scoreOf(g1)).our_score === 3, 'and now the same result saves', r.error?.message)
  r = await coach.client.rpc('set_event_result', { p_event: g1, p_ours: 3, p_theirs: 2 })
  check(!r.error && (await scoreOf(g1)).their_score === 2, 'a correction to a saved result is not asked again')

  // The whistle's game: a head knock for Zoe.
  r = await coach.client.rpc('answer_safety_check', { p_event: g2, p_answers: { head_knocks: [ZOE] } })
  const zoeHead = (await admin.from('player_concussions').select('id, status, occurred_on, note').eq('player_id', ZOE).neq('status', 'cleared')).data ?? []
  check(!r.error && r.data.result_written && (await scoreOf(g2)).our_score === 2 && (await scoreOf(g2)).their_score === 1, 'answering the check writes the score the whistle left waiting (2–1)', r.error?.message)
  check(zoeHead.length === 1 && zoeHead[0].status === 'active' && (await checkRow(g2)).head_knocks[0]?.player === ZOE, '"Yes", Zoe: a concussion record through the table every reader knows, and the answer keeps who')
  const told = (await admin.from('notification_queue').select('profile_id, kind, title, body, url').eq('payload->>event_id', g2).eq('kind', 'head_knock')).data ?? []
  const toldText = told.map((n) => `${n.title} ${n.body}`).join(' | ')
  check(told.length >= 1 && told.every((n) => n.url === `/card/${ZOE}`) && !firstNames.some((f) => new RegExp(`\\b${f}\\b`).test(toldText)), `her family is told (${told.length}), the notification opens her card and names no child`, toldText.slice(0, 160))
  const card = (await parent.client.rpc('player_card', { p_player: ZOE })).data
  check(card?.concussion?.status === 'active', "the child's card shows the concussion to her own family, as it always has")
  r = await coach.client.rpc('answer_safety_check', { p_event: g2, p_answers: { head_knocks: [ZOE] } })
  check(!r.error && r.data.already === true && ((await admin.from('player_concussions').select('id').eq('player_id', ZOE).neq('status', 'cleared')).data ?? []).length === 1, 'sent twice is one answer and one record')

  // The board's game: a sending-off.
  r = await coach.client.rpc('answer_safety_check', { p_event: g4, p_answers: { head_knocks: [], cards: sc.cards } })
  check(Boolean(r.error) && /sending-off/.test(r.error.message), 'a sending-off needs an answer: 1 game, another number, or none — no rule is invented', r.error?.message)
  r = await coach.client.rpc('answer_safety_check', { p_event: g4, p_answers: { head_knocks: [], cards: [...sc.cards, { player: others[2], kind: 'yellow' }], suspensions: [{ player: others[0], games: 2 }] } })
  const susp = (await admin.from('suspensions').select('*').eq('from_club_event_id', g4)).data ?? []
  row = await checkRow(g4)
  check(!r.error && susp.length === 1 && susp[0].scope === 'club' && susp[0].competition_id === null && susp[0].entry_id === null && susp[0].games === 2 && susp[0].served === 0 && susp[0].player_id === others[0],
    "the coach's answer (2 games) makes the club's own suspension: no competition, no entry — the league's serving can never reach it", r.error?.message)
  check(row.cards.length === 3 && row.cards.some((c) => c.from === 'typed') && row.served.length === 0, 'the cards are kept as confirmed (two from the board, one typed on the sheet); nothing is served in the game it was given in')
  r = await coach.client.rpc('board_save_result', { p_event: g4 })
  check(!r.error && (await scoreOf(g4)).our_score === 1, 'and the board saves the result', r.error?.message)
  // The suspended player in the planner, with no other change.
  const pl = (await coach.client.rpc('lineup_planner', { p_event: g5 })).data
  const st = pl?.players?.find((p) => p.id === others[0])?.status
  check(st?.suspended?.scope === 'club' && st.suspended.games_left === 2 && /is suspended \(2 games to serve\)/.test(st.refusal ?? ''), "the line-up planner picks the club's suspension up with no other change: 2 games to serve, cannot be selected", JSON.stringify(st))
  r = await coach.client.rpc('save_lineup_plan', { p_event: g5, p_plan: null, p_data: { format: 7, formation: '2-3-1', lineup: { on: [{ p: others[0], slot: 0 }], bench: [] } } })
  check(Boolean(r.error) && /is suspended/.test(r.error.message), 'and refuses to put them in the side', r.error?.message)

  // Served: the file's game (after the board's game) — the player took no part.
  r = await coach.client.rpc('answer_safety_check', { p_event: g3, p_answers: { head_knocks: [] } })
  let s1 = (await admin.from('suspensions').select('served, status').eq('id', susp[0].id).single()).data
  check(!r.error && r.data.served.length === 1 && r.data.served[0].left === 1 && s1.served === 1 && s1.status === 'active' && (await scoreOf(g3)).our_score === 4, 'the next game counts it down by one (1 left), and the file\'s held score is written', r.error?.message ?? JSON.stringify(s1))
  await coach.client.rpc('answer_safety_check', { p_event: g3, p_answers: { head_knocks: [] } })
  s1 = (await admin.from('suspensions').select('served, status').eq('id', susp[0].id).single()).data
  check(s1.served === 1, 'answered twice, counted once')
  // An earlier game answered late does not count it down (it was before the sending-off).
  // (g1 and g2 were answered before the suspension existed.)

  // ------------------------------------------------------------------------
  head('4. One line in the activity log')
  const log = (await admin.from('activity_log').select('action, subject_name, detail').eq('subject_id', g4).eq('action', 'result.safety_check')).data ?? []
  const logText = JSON.stringify(log)
  check(log.length === 1 && log[0].detail.cards === 3 && log[0].detail.suspensions === 1 && log[0].detail.head_knocks === 0 && !firstNames.some((f) => new RegExp(`\\b${f}\\b`).test(logText)), 'one line for the game, in counts (3 cards, 1 suspension), naming no child', logText.slice(0, 200))

  // ------------------------------------------------------------------------
  head('5. Private')
  const doors = []
  for (const [who, c] of [['a parent', parent.client], ['another club', other.client], ['a stranger', anon]]) {
    const a = await c.rpc('safety_check', { p_event: g5 })
    const b = await c.rpc('answer_safety_check', { p_event: g5, p_answers: { head_knocks: [] } })
    const t = await c.from('result_safety_checks').select('event_id').limit(1)
    const s = await c.from('suspensions').select('id').eq('id', susp[0].id)
    const cs = await c.rpc('club_suspensions', { p_team: U8 })
    doors.push(`${who}: ${[a, b, cs].every((x) => Boolean(x.error)) && h.refusedOrEmpty(t) && h.refusedOrEmpty(s)}`)
  }
  check(doors.every((d) => d.endsWith('true')) && !(await checkRow(g5)), 'a parent, another club and a stranger read no check, answer none, and read no suspension of somebody else\'s child', doors.join('; '))
  const own = await parent2.client.from('suspensions').select('id').eq('id', susp[0].id)
  const guardians = (await admin.from('player_guardians').select('profile_id').eq('player_id', others[0])).data ?? []
  check(guardians.some((g) => g.profile_id === parent2.session.user.id) ? (own.data ?? []).length === 1 : (own.data ?? []).length === 0, "the club's suspension is read by the child's own family only")
  const list = (await coach.client.rpc('club_suspensions', { p_team: U8 })).data ?? []
  r = await coach.client.rpc('lift_club_suspension', { p_suspension: susp[0].id, p_note: 'Gates28 FC appeal' })
  const lifted = (await admin.from('suspensions').select('status').eq('id', susp[0].id).single()).data
  check(list.some((x) => x.id === susp[0].id && x.left === 1) && !r.error && lifted.status === 'overturned', 'the coach lists the squad\'s club suspensions and can lift one', r.error?.message)

  // ------------------------------------------------------------------------
  head('6. In a browser, 375 × 812')
  {
    const { context, page } = await h.open(coach, `/calendar/${g5}#sheet`)
    await page.waitForSelector('[data-add-score]', { timeout: 30000 })
    await page.waitForSelector('[data-safety-card="todo"]', { timeout: 30000 })
    check(/Safety check/.test(await h.text(page, '[data-safety-card]')), 'the game page shows the coach the check to do')
    let taps = 0
    await h.tap(page, '[data-add-score]')
    await page.waitForSelector('[data-result-form]')
    const boxes = await page.$$('[data-result-form] input[inputmode="numeric"]')
    await boxes[0].type('2'); await boxes[1].type('0')
    await h.tap(page, '[data-result-save]'); taps++
    await page.waitForSelector('[data-safety-check] [data-check-heads]', { timeout: 20000 })
    await sleep(300)
    const sheet = await h.text(page, '[data-safety-check]')
    check(/Any head knocks or suspected concussions today\?/.test(sheet) && /Cards and suspensions/i.test(sheet), 'Save the result opens the check on one sheet: head knocks, then cards and suspensions')
    check(await page.$eval('[data-save-check]', (b) => b.disabled), 'the check cannot be saved until the head-knock question is answered')
    // A look at the full sheet: yes → a player; a red card typed → the staff-only prompt.
    await h.tap(page, '[data-knock="yes"]')
    await page.waitForSelector('[data-head-players]')
    await h.tap(page, `[data-head-player="${others[5]}"]`)
    await page.select('[data-card-player]', others[4])
    await h.tap(page, '[data-add-card="red"]')
    await page.waitForSelector('[data-red-decision]')
    const prompt = await h.text(page, '[data-red-decision]')
    check(/was sent off\. Record a suspension\?/.test(prompt) && /1 game/.test(prompt) && /Other/.test(prompt) && /Only the team’s staff see this/.test(prompt), 'a red card typed on the sheet asks the staff-only question: "Sent off. Record a suspension? 1 game / Other / None"')
    check(await h.fits(page), 'no sideways scroll at 375px')
    await h.shot(page, 'check-sheet')
    // Back to the plain answer for the three-tap count.
    await page.$eval('[data-card-row="red"] button', (b) => b.click())
    await h.tap(page, '[data-knock="no"]'); taps++
    await sleep(200)
    await h.shot(page, 'check-none')
    await h.tap(page, '[data-save-check]'); taps++
    await page.waitForFunction(() => /Won v Gates28 FC/.test(document.body.innerText), { timeout: 20000 })
    await page.waitForSelector('[data-safety-done]', { timeout: 20000 })
    const sc5 = await scoreOf(g5)
    check(taps === 3 && sc5.our_score === 2 && sc5.their_score === 0, `from the typed score to a saved result in ${taps} taps (Save the result, No, Save the check)`, JSON.stringify(sc5))
    check(/Safety check done by .*: no head knocks reported/.test(await h.text(page, '[data-safety-done]')), 'and the page keeps one quiet line: "Safety check done … no head knocks reported"')
    await page.$eval('[data-safety-done]', (el) => el.scrollIntoView({ block: 'center' }))
    await h.shot(page, 'done')
    await context.close()
  }
  // The waiting card after the whistle.
  const g6 = await makeGame('waiting', 90)
  for (const kind of ['kick_off', 'goal_for', 'full_time']) await coach.client.rpc('live_tick', { p_event: g6, p_kind: kind })
  {
    const { context, page } = await h.open(coach, `/calendar/${g6}#sheet`)
    await page.waitForSelector('[data-safety-card="held"]', { timeout: 30000 })
    check(/Full time 1–0 is waiting/.test(await h.text(page, '[data-safety-card]')), 'after the whistle the game page says "Full time 1–0 is waiting" with Start')
    await page.$eval('[data-safety-card]', (el) => el.scrollIntoView({ block: 'center' }))
    await h.shot(page, 'waiting')
    await h.tap(page, '[data-start-check]')
    await page.waitForSelector('[data-safety-check] [data-check-heads]')
    check(/Save the check and the result 1–0/.test(await h.text(page, '[data-save-check]')), 'and the sheet\'s button says what it will save: "Save the check and the result 1–0"')
    await context.close()
  }
  {
    const { context, page } = await h.open(parent, `/calendar/${g6}#sheet`)
    await page.waitForSelector('[role="tablist"]', { timeout: 30000 })
    await sleep(2000)
    check(await page.$('[data-safety-card]') === null && await page.$('[data-safety-done]') === null && !/Safety check/i.test(await h.text(page)), 'a parent sees nothing of the check on the game page')
    await context.close()
  }
  await h.unlend()
  {
    const { context, page } = await h.open(coach, `/calendar/${g6}#sheet`)
    await page.waitForSelector('[data-coach-pro-lock="Result safety checks"]', { timeout: 30000 })
    check(/Result safety checks are part of Coach Pro/.test(await h.text(page, '[data-coach-pro-lock="Result safety checks"]')), 'switch on without Coach Pro: the one-line lock in its place')
    await h.shot(page, 'lock')
    await context.close()
  }
  await h.setSwitch('safety_gates', false)
  {
    const { context, page } = await h.open(coach, `/calendar/${g6}#sheet`)
    await page.waitForSelector('[role="tablist"]', { timeout: 30000 })
    await sleep(2000)
    check(await page.$('[data-safety-card]') === null && await page.$('[data-coach-pro-lock="Result safety checks"]') === null && !/Safety check/i.test(await h.text(page)), 'switch off: nothing on the game page')
    await context.close()
  }
} catch (e) {
  h.stopped(e)
} finally {
  await h.finish()
}
