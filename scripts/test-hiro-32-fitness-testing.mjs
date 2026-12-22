// Run: BASE_URL=http://localhost:3102 node --env-file=.env.local scripts/test-hiro-32-fitness-testing.mjs
//   (needs the app running). SHOTS=0 skips the screenshots.
//
// hiro item 32 (0474): "Fitness testing battery (beep, Yo-Yo, 2km, Cooper,
// sprints, agility) charted against squad and age-group percentiles."
//
//   1. The gate: the club's switch AND the team's Coach Pro.
//   2. The battery, a session for a squad on a day, and the whole squad's
//      numbers saved in one call; a number outside a test's range refused.
//   3. A player's results over time; where the latest stands in the squad
//      and the club's age group, from the club's OWN data, said with N —
//      and not said under five players. Lower is better for a sprint.
//   4. A family reads its own child only: no other child, no name, no list.
//   5. In a browser at 375px: entry for the squad on one sheet with a number
//      pad; the chart on the child's card; the lock.
//
// The demo is left as found.
import { hiro, U8, LEO, ZOE, sleep } from './_hiro.mjs'

const h = await hiro({ item: '32', hold: { fitness_testing: true } })
const { admin, anon, coach, parent, parent2, other, check, head, DEMO_ACADEMY } = h
const NOTE = 'TEST:: fitness32'

const had = (await admin.from('fitness_sessions').select('id').eq('academy_id', DEMO_ACADEMY)).data ?? []
if (had.length) { console.log(`  the demo already has ${had.length} fitness sessions — this suite expects none and will not touch them`); process.exit(1) }
const tidy = async () => { await admin.from('fitness_sessions').delete().eq('team_id', U8) }
h.tidies.push(tidy)
await tidy()

const { data: playerRows } = await admin.from('players').select('id, full_name, preferred_name').eq('team_id', U8).order('full_name')
const others = playerRows.map((p) => p.id).filter((id) => id !== LEO && id !== ZOE)
const nameOf = (id) => playerRows.find((p) => p.id === id).full_name
const ago = (n) => { const d = new Date(Date.now() - n * 864e5); return new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney' }).format(d) }
const save = (who, args) => who.client.rpc('save_fitness_session', { p_team: U8, p_session: null, p_note: NOTE, ...args })
const testOf = (f, key) => f.tests.find((t) => t.key === key)

try {
  await h.holdAll()
  head('1. The gate')
  await h.setSwitch('fitness_testing', false)
  let r = await coach.client.rpc('fitness_team', { p_team: U8 })
  check(h.refused(r), 'switch off: the database refuses fitness testing')
  await h.setSwitch('fitness_testing', true)
  r = await save(coach, { p_held_on: ago(0), p_tests: ['beep'], p_results: [] })
  check(h.refused(r) && /Coach Pro is not on/.test(r.error.message), 'switch on without Coach Pro: "Coach Pro is not on for this team"')
  await h.lend()

  head('2. The battery and a session')
  r = await coach.client.rpc('fitness_team', { p_team: U8 })
  const keys = (r.data?.tests ?? []).map((t) => t.key)
  check(!r.error && ['beep', 'yoyo', 'run_2km', 'cooper', 'sprint_10', 'sprint_20', 'sprint_40', 'agility'].every((k) => keys.includes(k)) && r.data.players.length === playerRows.length && r.data.sessions.length === 0,
    `the battery: beep, Yo-Yo, 2 km, Cooper, sprints and agility (${keys.length} tests), and the squad of ${r.data?.players?.length}`, r.error?.message)
  // A month ago: three players only.
  r = await save(coach, { p_held_on: ago(30), p_tests: ['beep', 'sprint_20'], p_results: [
    { player: LEO, test: 'beep', value: 6.5 }, { player: ZOE, test: 'beep', value: 7.5 }, { player: others[0], test: 'beep', value: 5.5 }, { player: LEO, test: 'sprint_20', value: 4.1 }] })
  if (r.error) throw new Error(`save: ${r.error.message}`)
  const s1 = r.data.session
  let f = (await coach.client.rpc('player_fitness', { p_player: LEO })).data
  check(r.data.results === 4 && testOf(f, 'beep').squad.percentile === null && testOf(f, 'beep').squad.n === 3 && testOf(f, 'beep').age.percentile === null, 'three players tested: results are kept, and no percentile is given (fewer than five)')
  // Today: the whole squad's beep in one call, five sprints, one 2 km.
  const beeps = [[LEO, 8.0], [ZOE, 9.0], [others[0], 6.0], [others[1], 7.0], [others[2], 5.0], [others[3], 4.0]]
  const sprints = [[LEO, 3.9], [ZOE, 4.2], [others[0], 4.5], [others[1], 4.3], [others[2], 4.8]]
  r = await save(coach, { p_held_on: ago(0), p_tests: ['beep', 'sprint_20', 'run_2km'], p_results: [...beeps.map(([player, value]) => ({ player, test: 'beep', value })), ...sprints.map(([player, value]) => ({ player, test: 'sprint_20', value })), { player: LEO, test: 'run_2km', value: 585 }, { player: others[5], test: 'beep', value: '' }] })
  const s2 = r.data?.session
  check(!r.error && r.data.results === 12, `a session is a date and its tests, and one call saves the squad's numbers (${r.data?.results} results; an empty box is nobody's result)`, r.error?.message)
  r = await coach.client.rpc('save_fitness_session', { p_team: U8, p_session: s2, p_held_on: ago(0), p_tests: ['beep', 'sprint_20', 'run_2km'], p_results: [{ player: LEO, test: 'beep', value: 99 }] })
  const bad1 = Boolean(r.error) && /is not a Beep test result/.test(r.error.message)
  r = await save(coach, { p_held_on: ago(0), p_tests: ['star_jumps'], p_results: [] })
  check(bad1 && Boolean(r.error) && /from the list/.test(r.error.message), 'a number outside a test\'s range and a test that is not in the battery are refused')

  head('3. Over time, against the squad and the age group')
  f = (await coach.client.rpc('player_fitness', { p_player: LEO })).data
  const beep = testOf(f, 'beep'), sprint = testOf(f, 'sprint_20'), run = testOf(f, 'run_2km')
  check(beep.results.length === 2 && beep.results[0].value === 6.5 && beep.results[1].value === 8 && beep.results[0].held_on === ago(30), 'a player\'s results over time: beep 6.5 a month ago, 8.0 today')
  check(beep.squad.n === 6 && beep.squad.percentile === 80 && beep.better === 'higher', `in the squad: as good as or better than 80% of the ${beep.squad.n} players tested (second best of six)`, JSON.stringify(beep.squad))
  check(sprint.squad.n === 5 && sprint.squad.percentile === 100 && sprint.better === 'lower', 'a sprint counts the other way: the quickest of five is 100%', JSON.stringify(sprint.squad))
  check(beep.age.n >= 6 && beep.age.percentile != null && f.age_group === 'U8', `in the club's age group (${f.age_group}): its own number and N (${beep.age.percentile}% of ${beep.age.n})`)
  check(run.results.length === 1 && run.squad.percentile === null && run.squad.n === 1, 'a test only one player has done shows the result and no percentile')
  check(!JSON.stringify(f).includes('norm') && f.min_n === 5, 'nothing but the club\'s own data: no outside norm is in the answer, and the minimum is five players')

  head('4. A family reads its own child only')
  const mine = await parent.client.rpc('player_fitness', { p_player: LEO })
  const text = JSON.stringify(mine.data ?? {})
  check(!mine.error && testOf(mine.data, 'beep').squad.percentile === 80 && !others.some((id) => text.includes(id)) && !others.some((id) => text.includes(nameOf(id).split(' ')[0])) && !('players' in mine.data), 'the family reads their child\'s results and standing — no other child\'s id, name or number is in the answer', mine.error?.message)
  const doors = []
  for (const [who, c] of [['Leo\'s own parent, for another child', parent.client], ['another family', parent2.client], ['another club', other.client], ['a stranger', anon]]) {
    const target = who.startsWith('Leo') ? others[0] : LEO
    const a = await c.rpc('player_fitness', { p_player: target })
    const b = await c.rpc('fitness_team', { p_team: U8 })
    const d = await c.rpc('save_fitness_session', { p_team: U8, p_session: s2, p_held_on: ago(0), p_tests: ['beep'], p_results: [] })
    const e = await c.rpc('delete_fitness_session', { p_session: s1 })
    const t1 = await c.from('fitness_results').select('player_id').limit(1)
    const t2 = await c.from('fitness_sessions').select('id').limit(1)
    doors.push(`${who}: ${[a, b, d, e].every((x) => Boolean(x.error)) && h.refusedOrEmpty(t1) && h.refusedOrEmpty(t2)}`)
  }
  check(doors.every((d) => d.endsWith('true')), 'no other child\'s results, no squad list, no entry and neither table — for a parent, another family, another club and a stranger', doors.join('; '))

  head('5. In a browser, 375 × 812')
  {
    const { context, page } = await h.open(coach, `/admin/teams/${U8}`)
    await page.waitForSelector('[data-pro-entry="fitness"]', { timeout: 30000 })
    let taps = 0
    await h.tap(page, '[data-pro-entry="fitness"]'); taps++
    await page.waitForSelector('[data-fitness]', { timeout: 30000 })
    check(/2 km run|Beep test/.test(await h.text(page, '[data-fitness]')) && (await page.$$('[data-session]')).length === 2, 'the squad\'s screen lists its test sessions and each player\'s latest results')
    await h.shot(page, 'sessions', true)
    await h.tap(page, '[data-new-session]'); taps++
    await page.waitForSelector('[data-fitness-entry="tests"]')
    await h.tap(page, '[data-test="agility"]')
    await h.tap(page, '[data-test="run_2km"]')
    await sleep(150)
    await h.shot(page, 'pick-tests')
    await h.tap(page, '[data-to-entry]'); taps++
    await page.waitForSelector('[data-entry-table]')
    const rows = await page.$$('[data-entry-row]')
    const pad = await page.$eval(`[data-entry="${LEO}:agility"]`, (el) => el.inputMode)
    check(rows.length === playerRows.length && pad === 'decimal', `entry is one sheet: one row a player (${rows.length}), each box a number pad`)
    await h.type(page, `[data-entry="${LEO}:agility"]`, '11.2')
    await h.type(page, `[data-entry="${ZOE}:agility"]`, '12.05')
    await h.type(page, `[data-entry="${ZOE}:run_2km"]`, '9.45')
    check(await h.fits(page), 'no sideways scroll of the page at 375px')
    await h.shot(page, 'entry', true)
    await h.tap(page, '[data-save-session]'); taps++
    await page.waitForFunction(() => !document.querySelector('[data-fitness-entry]'), { timeout: 15000 })
    const savedRows = (await admin.from('fitness_results').select('player_id, test, value, fitness_sessions!inner(team_id, tests)').eq('fitness_sessions.team_id', U8).in('test', ['agility', 'run_2km'])).data ?? []
    const zoeRun = savedRows.find((x) => x.player_id === ZOE && x.test === 'run_2km' && x.fitness_sessions.tests.includes('agility'))
    check(savedRows.filter((x) => x.test === 'agility').length === 2 && Number(zoeRun?.value) === 585 && taps === 4, `a new session entered and saved in ${taps} taps plus the typing; "9.45" for the 2 km run is 9 minutes 45 seconds (${zoeRun?.value} s)`, JSON.stringify(savedRows).slice(0, 200))
    await context.close()
  }
  {
    const { context, page } = await h.open(parent, `/card/${LEO}`)
    await page.waitForSelector('[data-fitness-card] [data-fitness-chart]', { timeout: 30000 })
    const body = await h.text(page, '[data-fitness-card]')
    check(/Beep test/.test(body) && /As good as or better than 80% of the 6 players tested in the squad/.test(body) && /the club’s U8s/.test(body) && /Higher is better/.test(body) && /Lower is better/.test(body), 'on the child\'s card the family sees each test charted, with "as good as or better than 80% of the 6 players tested in the squad" and the age group')
    check(/Not enough players tested yet to compare/.test(body) && /Compared with your club’s own players only/.test(body), 'a test with too few players says so instead of a percentile, and the card says no outside standards are used')
    const aria = await page.$eval('[data-fitness-test="beep"] svg', (el) => el.getAttribute('aria-label'))
    check(/2 results/.test(aria) && /latest Level 8/.test(aria) && await page.$('[data-fitness-test="beep"] details table') !== null, 'the chart is labelled for a screen reader and every value is also in a list')
    check(!others.some((id) => body.includes(nameOf(id))) && await h.fits(page), 'no other child is named; no sideways scroll')
    await page.$eval('[data-fitness-card]', (el) => el.scrollIntoView({ block: 'start' }))
    await page.evaluate(() => window.scrollBy(0, -72))
    await h.shot(page, 'card-family', false)
    await h.shot(page, 'card-family-full', true)
    await context.close()
  }
  {
    const { context, page } = await h.open(parent2, `/card/${LEO}`)
    await sleep(2500)
    check(await page.$('[data-fitness-card]') === null, 'another family opening the card\'s address sees no results')
    await context.close()
  }
  await h.unlend()
  {
    const { context, page } = await h.open(coach, `/admin/teams/${U8}`)
    await page.waitForSelector('[data-coach-pro-lock="Fitness testing"]', { timeout: 30000 })
    check(/Fitness testing is part of Coach Pro/.test(await h.text(page, '[data-coach-pro-lock="Fitness testing"]')) && await page.$('[data-pro-entry="fitness"]') === null, 'switch on without Coach Pro: the one-line lock in its place')
    await h.shot(page, 'lock')
    await context.close()
  }
  await h.setSwitch('fitness_testing', false)
  {
    const { context, page } = await h.open(coach, `/admin/teams/${U8}`)
    await sleep(3000)
    check(await page.$('[data-pro-entry="fitness"]') === null && await page.$('[data-coach-pro-lock="Fitness testing"]') === null && !/Fitness testing/i.test(await h.text(page)), 'switch off: nothing on the squad page')
    await context.close()
  }
} catch (e) {
  h.stopped(e)
} finally {
  await h.finish()
}
