// Run: BASE_URL=http://localhost:3102 node --env-file=.env.local scripts/test-hiro-35-coach-dashboard.mjs
//   (needs the app running). SHOTS=0 skips the screenshots.
//
// hiro item 35 (0483): "Coach development dashboard: attendance, testing,
// RPE, IDPs in one view."
//
//   1. The gate: the squad's coach, the club's switch AND the team's Coach Pro.
//   2. One row a player: attendance %, the latest test results and which way
//      they moved, the load flag, the plan's status and next review, and
//      stand-down and suspended flags — each read from its own feature; the
//      squad's numbers at the top.
//   3. A column the club has not added is not there.
//   4. It only reads: nothing in the database changes by opening it.
//   5. Private: a parent, another club, a stranger.
//   6. In a browser at 375px: sortable, one tap into each.
//
// The demo is left as found.
import { hiro, U8, OWNER, LEO, ZOE, sleep } from './_hiro.mjs'

const TAG = 'TEST:: dash35'
const ALL = { coach_dashboard: true, idp: true, fitness_testing: true, training_load: true, concussion_standdown: true, safety_gates: true, match_board: true, playbook: true }
const h = await hiro({ item: '35', hold: ALL })
const { admin, anon, coach, parent, other, check, head, DEMO_ACADEMY } = h

for (const [table, col] of [['development_plans', 'academy_id'], ['fitness_sessions', 'academy_id'], ['training_loads', 'academy_id']]) {
  const n = ((await admin.from(table).select('*', { count: 'exact', head: true }).eq(col, DEMO_ACADEMY)).count) ?? 0
  if (n) { console.log(`  the demo already has ${n} rows in ${table} — this suite expects none and will not touch them`); process.exit(1) }
}
const tidy = async () => {
  const { data: evs } = await admin.from('events').select('id').like('title', `${TAG}%`)
  for (const e of evs ?? []) await admin.from('notification_queue').delete().eq('payload->>event_id', e.id)
  await admin.from('events').delete().like('title', `${TAG}%`)
  const { data: cs } = await admin.from('player_concussions').select('id').eq('academy_id', DEMO_ACADEMY).eq('note', TAG)
  for (const c of cs ?? []) await admin.from('notification_queue').delete().eq('payload->>concussion_id', c.id)
  await admin.from('player_concussions').delete().eq('academy_id', DEMO_ACADEMY).eq('note', TAG)
  await admin.from('suspensions').delete().eq('academy_id', DEMO_ACADEMY).eq('note', TAG)
  const { data: plans } = await admin.from('development_plans').select('id').eq('academy_id', DEMO_ACADEMY)
  for (const p of plans ?? []) await admin.from('notification_queue').delete().eq('payload->>plan_id', p.id)
  await admin.from('development_plans').delete().eq('academy_id', DEMO_ACADEMY)
  await admin.from('fitness_sessions').delete().eq('team_id', U8)
  await admin.from('training_loads').delete().eq('team_id', U8)
}
h.tidies.push(tidy)
await tidy()

const { data: playerRows } = await admin.from('players').select('id, full_name').eq('team_id', U8).order('full_name')
const others = playerRows.map((p) => p.id).filter((id) => id !== LEO && id !== ZOE)
const ago = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney' }).format(new Date(Date.now() - n * 864e5))
const makeEvent = async (name, type, hoursAgo) => {
  const t0 = Math.floor((Date.now() - hoursAgo * 3600e3) / 1000) * 1000
  const { data, error } = await admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: U8, type, title: `${TAG} ${name}`, venue: 'Test Oval 35', starts_at: new Date(t0).toISOString(), ends_at: new Date(t0 + 3600e3).toISOString(), created_by: OWNER }).select('id').single()
  if (error) throw new Error(error.message)
  return data.id
}
const must = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data }
const counts = async () => Object.fromEntries(await Promise.all(['development_plans', 'fitness_results', 'training_loads', 'player_concussions', 'suspensions', 'concussion_standdowns'].map(async (t) => [t, (await admin.from(t).select('*', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY)).count])))

try {
  await h.holdAll()
  head('1. The gate')
  await h.setSwitch('coach_dashboard', false)
  let r = await coach.client.rpc('coach_dashboard', { p_team: U8 })
  check(h.refused(r), 'switch off: the database refuses the dashboard')
  await h.setSwitch('coach_dashboard', true)
  r = await coach.client.rpc('coach_dashboard', { p_team: U8 })
  check(h.refused(r) && /Coach Pro is not on/.test(r.error.message), 'switch on without Coach Pro: "Coach Pro is not on for this team"')
  await h.lend()

  // Something of everything, made through each feature's own door.
  const tr1 = await makeEvent('training a', 'training', 30)
  const tr2 = await makeEvent('training b', 'training', 54)
  for (const [ev, p, status] of [[tr1, LEO, 'present'], [tr2, LEO, 'absent'], [tr1, ZOE, 'present'], [tr2, ZOE, 'late']]) {
    const ins = await admin.from('event_attendance').insert({ academy_id: DEMO_ACADEMY, event_id: ev, player_id: p, status, marked_by: OWNER })
    if (ins.error) throw new Error(`attendance: ${ins.error.message}`)
  }
  must(await coach.client.rpc('save_fitness_session', { p_team: U8, p_session: null, p_held_on: ago(30), p_tests: ['beep', 'sprint_20'], p_results: [{ player: LEO, test: 'beep', value: 6.5 }, { player: LEO, test: 'sprint_20', value: 4.0 }] }), 'fitness 1')
  must(await coach.client.rpc('save_fitness_session', { p_team: U8, p_session: null, p_held_on: ago(1), p_tests: ['beep', 'sprint_20'], p_results: [{ player: LEO, test: 'beep', value: 8 }, { player: LEO, test: 'sprint_20', value: 4.2 }, { player: ZOE, test: 'beep', value: 7 }] }), 'fitness 2')
  must(await coach.client.rpc('log_squad_rpe', { p_event: tr1, p_entries: [{ player: LEO, rpe: 9 }, { player: ZOE, rpe: 5 }] }), 'rpe')
  const plan = must(await coach.client.rpc('save_development_plan', { p_player: LEO, p_data: { goals: [{ goal: `${TAG} first touch` }], review_on: '2027-03-01' } }), 'plan')
  must(await coach.client.rpc('share_development_plan', { p_plan: plan.id }), 'share')
  must(await parent.client.rpc('answer_development_plan', { p_plan: plan.id, p_agree: true }), 'agree')
  must(await coach.client.rpc('save_development_plan', { p_player: others[0], p_data: { goals: [{ goal: `${TAG} draft goal` }] } }), 'draft')
  must(await coach.client.rpc('record_concussion', { p_player: ZOE, p_occurred_on: ago(0), p_note: TAG }), 'concussion')
  const sus = await admin.from('suspensions').insert({ academy_id: DEMO_ACADEMY, player_id: others[1], scope: 'club', reason: 'red card', games: 2, note: TAG }).select('id').single()
  if (sus.error) throw new Error(`suspension: ${sus.error.message}`)

  head('2. One row a player, the squad at the top')
  // The demo has its own register: what is expected is worked out from it.
  const att = (await admin.from('event_attendance').select('player_id, status, events!inner(team_id, cancelled_at)').eq('events.team_id', U8).is('events.cancelled_at', null)).data ?? []
  const pctOf = (rows) => Math.round((100 * rows.filter((a) => ['present', 'late'].includes(a.status)).length) / rows.length)
  const attOf = (id) => pctOf(att.filter((a) => a.player_id === id))
  const before = await counts()
  r = await coach.client.rpc('coach_dashboard', { p_team: U8 })
  const d = r.data
  const row = (id) => d.players.find((p) => p.id === id)
  check(!r.error && d.players.length === playerRows.length && Object.values(d.has).every(Boolean), `one row for each of the squad's ${playerRows.length} players`, r.error?.message)
  const leo = row(LEO), zoe = row(ZOE)
  check(leo.attendance.pct === attOf(LEO) && leo.attendance.marked === att.filter((a) => a.player_id === LEO).length && zoe.attendance.pct === attOf(ZOE) && attOf(LEO) < 100, `attendance %: of the sessions the register was taken at, how many each player was at (Leo ${leo.attendance.pct}% of ${leo.attendance.marked}; an absence counts against, late counts as there)`, JSON.stringify(leo.attendance))
  const beep = leo.tests.find((t) => t.key === 'beep'), sprint = leo.tests.find((t) => t.key === 'sprint_20')
  check(Number(beep.value) === 8 && beep.trend === 'better' && Number(sprint.value) === 4.2 && sprint.trend === 'worse' && zoe.tests[0].trend == null, 'the latest test results and their trend, the right way round: beep 6.5 → 8 is better, a sprint 4.0 → 4.2 s is not; one result has no trend', JSON.stringify(leo.tests))
  check(leo.load.acute === 540 && typeof leo.load.flag === 'string' && row(others[2]).load.flag === 'nothing_logged', 'the load flag from the training-load feature (Leo 540 this week; a player nobody answered for: nothing logged)', JSON.stringify(leo.load))
  check(leo.plan.status === 'agreed' && leo.plan.next_review_on === '2027-03-01' && row(others[0]).plan.status === 'draft' && zoe.plan.status === 'none', 'the plan: agreed with its next review, a draft, none')
  check(zoe.standdown?.until && !leo.standdown && row(others[1]).suspended?.left === 2 && !leo.suspended, 'stand-down (with its date) and suspended (games left) flags')
  const s = d.squad
  check(s.players === playerRows.length && s.attendance === pctOf(att) && s.tested === 2 && s.plans_agreed === 1 && s.plans_waiting === 1 && s.standing_down >= 1 && s.suspended === 1 && s.nothing_logged === playerRows.length - 2,
    `the squad's numbers at the top: ${s.attendance}% attendance, 2 tested, 1 plan agreed and 1 to do, who is out`, JSON.stringify(s))

  head('3. A column the club has not added is not there')
  await h.setSwitch('idp', false); await h.setSwitch('training_load', false); await h.setSwitch('fitness_testing', false)
  r = await coach.client.rpc('coach_dashboard', { p_team: U8 })
  const bare = r.data.players.find((p) => p.id === LEO)
  check(!r.error && r.data.has.idp === false && !('plan' in bare) && !('load' in bare) && !('tests' in bare) && 'attendance' in bare, 'with plans, load and testing not added the rows carry none of them (attendance is core and stays)')
  await h.holdAll()

  head('4. It only reads')
  const after = await counts()
  check(JSON.stringify(before) === JSON.stringify(after), 'opening the dashboard changes nothing: every table it reads has the same rows', `${JSON.stringify(before)} → ${JSON.stringify(after)}`)

  head('5. Private')
  const doors = []
  for (const [who, c] of [['a parent', parent.client], ['another club', other.client], ['a stranger', anon]]) doors.push(`${who}: ${Boolean((await c.rpc('coach_dashboard', { p_team: U8 })).error)}`)
  check(doors.every((x) => x.endsWith('true')), 'a parent, another club and a stranger read nothing', doors.join('; '))

  head('6. In a browser, 375 × 812')
  {
    const { context, page } = await h.open(coach, `/admin/teams/${U8}`)
    await page.waitForSelector('[data-pro-entry="dashboard"]', { timeout: 30000 })
    await h.tap(page, '[data-pro-entry="dashboard"]')
    await page.waitForSelector('[data-coach-dashboard] [data-dashboard-rows]', { timeout: 30000 })
    const tiles = await h.text(page, '[data-squad-tiles]')
    check(new RegExp(`${s.attendance}% Attendance`, 'i').test(tiles) && /2 of 17 Players tested/i.test(tiles) && /1 of 17 Plans agreed/i.test(tiles) && /Standing down/i.test(tiles), 'one tap from the squad\'s page: the squad\'s numbers across the top')
    const leoRow = await h.text(page, `[data-row="${LEO}"]`)
    check(new RegExp(`${leo.attendance.pct}% there \\(${leo.attendance.there} of ${leo.attendance.marked}\\)`).test(leoRow) && /Plan agreed · review 1 Mar/.test(leoRow) && /Load:/.test(leoRow) && /Beep test Level 8 ↑ better/.test(leoRow) && /20 m sprint 4\.20 s ↓ down/.test(leoRow), 'a player\'s row: attendance, plan and review, load, the latest tests with their trend', leoRow)
    check(/Stand-down until/.test(await h.text(page, `[data-row="${ZOE}"]`)) && /Suspended, 2 games left/.test(await h.text(page, `[data-row="${others[1]}"]`)), 'and who is standing down or suspended')
    check(await h.fits(page), 'no sideways scroll at 375px')
    await h.shot(page, 'dashboard', true)
    await page.select('[data-sort]', 'flags')
    await sleep(200)
    const first = await page.$eval('[data-dashboard-rows] [data-row]', (el) => el.getAttribute('data-row'))
    check([ZOE, others[1]].includes(first), 'sortable: "Out or flagged first" brings the stood-down and suspended players to the top')
    await page.select('[data-sort]', 'attendance')
    await sleep(200)
    const lowest = Math.min(...d.players.filter((p) => p.attendance).map((p) => p.attendance.pct))
    const top = await page.$eval('[data-dashboard-rows] [data-row]', (el) => el.getAttribute('data-row'))
    check(row(top)?.attendance?.pct === lowest, `and "Attendance, lowest first" brings the lowest (${lowest}%)`)
    await h.shot(page, 'dashboard-sorted')
    // One tap into each.
    const hrefs = await page.$$eval(`[data-row="${LEO}"] a`, (as) => as.map((a) => a.getAttribute('href')))
    check(hrefs.includes(`/card/${LEO}`) && hrefs.includes(`/card/${LEO}#plan`) && hrefs.includes(`/card/${LEO}#load`) && hrefs.includes(`/card/${LEO}#fitness`) && await page.$(`[data-tile="tested"][href="/admin/teams/${U8}/fitness"]`) !== null, 'one tap into each: the player\'s card, their plan, load and tests; the squad\'s testing and load from the tiles')
    await h.tap(page, `[data-lift="${sus.data.id}"]`)
    await page.waitForFunction((id) => !document.querySelector(`[data-lift="${id}"]`), { timeout: 15000 }, sus.data.id)
    check((await admin.from('suspensions').select('status').eq('id', sus.data.id).single()).data.status === 'overturned', 'a club suspension can be lifted from its chip (the result check\'s own function)')
    await context.close()
  }
  await h.unlend()
  {
    const { context, page } = await h.open(coach, `/admin/teams/${U8}`)
    await page.waitForSelector('[data-coach-pro-lock="Coach dashboard"]', { timeout: 30000 })
    check(/The coach dashboard is part of Coach Pro/.test(await h.text(page, '[data-coach-pro-lock="Coach dashboard"]')) && await page.$('[data-pro-entry="dashboard"]') === null, 'switch on without Coach Pro: the one-line lock in its place')
    await h.shot(page, 'lock')
    await context.close()
  }
  await h.setSwitch('coach_dashboard', false)
  {
    const { context, page } = await h.open(coach, `/admin/teams/${U8}`)
    await sleep(3000)
    check(await page.$('[data-pro-entry="dashboard"]') === null && await page.$('[data-coach-pro-lock="Coach dashboard"]') === null && !/Coach dashboard/i.test(await h.text(page)), 'switch off: nothing on the squad page')
    await context.close()
  }
} catch (e) {
  h.stopped(e)
} finally {
  await h.finish()
}
