// Run: BASE_URL=http://localhost:3101 node --env-file=.env.local scripts/test-hiro-14-club-rosters.mjs
//   (needs the app running)
//
// hiro item 14 (docs/HIRO_BUILD.md): "Club-wide volunteer and duty rosters in
// one place."  The existing switch `rosters`. Migration 0379.
//
// Helpers (0225), duties (0252) and the fortnight's gaps were there and are
// proven by test-helpers and test-volunteers. This proves what "in one place"
// still lacked:
//
//   1. switch off — the club-wide read answers nothing;
//   2. every job and every duty of every squad by day, with who is on each
//      and what is still open — not only what is short;
//   3. who has done what this year: an adult's jobs, a family's duties, done
//      and coming; and how many families have had neither;
//   4. the same thing as a file (the columns, a line a person, dates day first);
//   5. a coach, a parent, another club and a stranger get nothing;
//   6. the Rosters screen at 375px, light and dark: the gaps as before, then
//      everything, filtered to one squad in one tap (.shots/hiro/14-*.png).
//
// Demo Academy: one tagged squad with its own games, jobs and duties, tagged
// children and one throwaway family account, all removed. Nobody is asked or
// reminded of anything: the suite writes the rows and reads them.
import { hiroSuite, DEMO_ACADEMY, sleep } from './_hiro-suite.mjs'
import { createAccount, deleteAccount, accountId } from './_account.mjs'
import { rosterRows, rosterFilled, ROSTER_COLUMNS } from '../lib/rosters.ts'
import { toCsv } from '../lib/csv.ts'

const KEY = 'rosters'
const TAG = 'ZZ-hiro14'
const FAM = 'zz.hiro14.family@squadroom-demo.test'
const s = await hiroSuite({ item: '14', switches: [KEY] })
const { BASE, admin, stranger, check, head, who, sessionCookie, setSwitch, phone, has, words, fits, tap, setValue, shots } = s
const { owner, coach, parent, ravens } = who

async function tidy() {
  const famId = await accountId(admin, FAM).catch(() => null)
  const { data: teams } = await admin.from('teams').select('id').eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  const teamIds = (teams ?? []).map((t) => t.id)
  const { data: kids } = await admin.from('players').select('id').eq('academy_id', DEMO_ACADEMY).like('full_name', `${TAG}%`)
  const kidIds = (kids ?? []).map((k) => k.id)
  if (teamIds.length) {
    const { data: evs } = await admin.from('events').select('id').in('team_id', teamIds)
    const evIds = (evs ?? []).map((e) => e.id)
    if (evIds.length) {
      await admin.from('event_duties').delete().in('event_id', evIds)
      await admin.from('event_jobs').delete().in('event_id', evIds)
      await admin.from('notification_queue').delete().in('payload->>event_id', evIds)
      await admin.from('events').delete().in('id', evIds)
    }
  }
  if (kidIds.length) {
    await admin.from('player_guardians').delete().in('player_id', kidIds)
    await admin.from('players').update({ team_id: null }).in('id', kidIds)
  }
  if (teamIds.length) {
    await admin.from('team_duties').delete().in('team_id', teamIds)
    await admin.from('team_members').delete().in('team_id', teamIds)
    await admin.from('teams').delete().in('id', teamIds)
  }
  if (kidIds.length) await admin.from('players').delete().in('id', kidIds)
  if (famId) {
    await admin.from('notification_queue').delete().eq('profile_id', famId)
    await admin.from('team_members').delete().eq('profile_id', famId)
    await admin.from('academy_members').delete().eq('profile_id', famId)
  }
  await deleteAccount(admin, FAM).catch(() => {})
}
await tidy()

try {
  await setSwitch(KEY, false)
  await createAccount(BASE, { first: TAG, last: 'Helper', email: FAM, mobile: '0400 914 001' })
  const famId = await accountId(admin, FAM)
  await admin.from('academy_members').insert({ academy_id: DEMO_ACADEMY, profile_id: famId, role: 'parent', status: 'active' })
  const { data: team, error: tErr } = await admin.from('teams').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} U11`, age_group: 'U11', season: '2099', status: 'active' }).select('id').single()
  if (tErr) throw new Error(`team: ${tErr.message}`)
  const born = `${new Date().getFullYear() - 11}-05-05`
  const kid = async (name) => (await admin.from('players').insert({ academy_id: DEMO_ACADEMY, full_name: `${TAG} ${name}`, dob: born, team_id: team.id }).select('id').single()).data.id
  const nia = await kid('Nia')
  const oli = await kid('Oli')
  await admin.from('player_guardians').insert({ academy_id: DEMO_ACADEMY, player_id: nia, profile_id: famId, relationship: 'parent' })
  await admin.from('player_guardians').insert({ academy_id: DEMO_ACADEMY, player_id: oli, profile_id: parent.session.user.id, relationship: 'parent' })   // a second family that has had no turn
  const game = async (days, opponent) => {
    const { data, error } = await admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: team.id, type: 'match', title: `${TAG} v ${opponent}`, opponent, starts_at: new Date(Date.now() + days * 864e5).toISOString(), created_by: owner.session.user.id }).select('id').single()
    if (error) throw new Error(`game: ${error.message}`)
    return data.id
  }
  const past = await game(-10, `${TAG} Rovers`)
  const next = await game(6, `${TAG} City`)
  const far = await game(80, `${TAG} Far`)      // beyond eight weeks
  const job = async (eventId, title, spots, helpers = []) => {
    const { data, error } = await admin.from('event_jobs').insert({ academy_id: DEMO_ACADEMY, event_id: eventId, title, spots, created_by: owner.session.user.id }).select('id').single()
    if (error) throw new Error(`job: ${error.message}`)
    for (const h of helpers) await admin.from('event_job_helpers').insert({ job_id: data.id, academy_id: DEMO_ACADEMY, profile_id: h })
    return data.id
  }
  await job(past, `${TAG} Canteen`, 1, [famId])
  await job(next, `${TAG} Canteen`, 2, [famId])
  await job(next, `${TAG} Set up`, 1)
  await job(far, `${TAG} Canteen`, 1)
  const { error: dErr } = await admin.from('event_duties').insert({ academy_id: DEMO_ACADEMY, event_id: next, team_id: team.id, title: `${TAG} Oranges`, player_id: nia })
  if (dErr) throw new Error(`duty: ${dErr.message}`)
  const rosters = async (c = owner.client, args = {}) => (await c.rpc('club_rosters', { p_academy: DEMO_ACADEMY, ...args })).data
  const { data: fam } = await admin.from('profiles').select('full_name').eq('id', famId).single()

  // ============================================================ 1. switch off
  head('1. Switch off: nothing')
  check((await rosters()) === null, 'the owner is told nothing with Rosters not added')

  // ============================================================ 2. everything, by day
  head('2. Switch on: every job and duty, by day, with who is on it')
  await setSwitch(KEY, true)
  let r = await rosters()
  {
    const mine = r.events.filter((e) => e.team_id === team.id)
    check(mine.length === 1 && mine[0].event_id === next, 'the next eight weeks: the coming game, not the one already played and not the one three months off', JSON.stringify(mine.map((e) => e.title)))
    const e = mine[0]
    const canteen = e.jobs.find((j) => j.title === `${TAG} Canteen`)
    const setup = e.jobs.find((j) => j.title === `${TAG} Set up`)
    check(canteen?.spots === 2 && canteen.helpers.length === 1 && canteen.helpers[0] === fam.full_name, 'a job with its spots and who has put a hand up')
    check(setup?.helpers.length === 0, 'a job nobody has taken is there too — the whole roster, not only the gaps')
    check(e.duties.length === 1 && e.duties[0].title === `${TAG} Oranges` && e.duties[0].player === `${TAG} Nia` && e.duties[0].family === fam.full_name && e.duties[0].swap_asked === false, 'a duty with the family it is rostered to')
    check(e.team === `${TAG} U11` && e.opponent === `${TAG} City` && /^\d{4}-\d\d-\d\d$/.test(e.date), 'each with its squad, opponent and day')
    const f = rosterFilled(mine)
    check(f.spots === 4 && f.filled === 2, 'the screen’s "2 of 4 filled" is counted from the same answer')
    const wide = await rosters(owner.client, { p_to: new Date(Date.now() + 100 * 864e5).toLocaleDateString('en-CA') })
    check(wide.events.filter((x) => x.team_id === team.id).length === 2, 'asked for further ahead, the far game is there as well')
    check(r.teams.some((t) => t.id === team.id), 'and the squads to filter by')
  }

  // ============================================================ 3. who has done what
  head('3. Who has done what this year')
  {
    const h = r.helpers.find((x) => x.name === fam.full_name)
    check(h?.done === 1 && h.coming === 1, 'an adult’s jobs: 1 done, 1 coming', JSON.stringify(h))
    const d = r.duty_families.find((x) => x.player === `${TAG} Nia`)
    check(d?.done === 0 && d.coming === 1 && d.team === `${TAG} U11`, 'a family’s duties, by their player: 1 coming')
    const before = r.families_yet_to_help
    check(before >= 1, `${before} players’ families have had neither a job nor a duty — a number, counted from the same rows`)
    await admin.from('event_duties').insert({ academy_id: DEMO_ACADEMY, event_id: far, team_id: team.id, title: `${TAG} Oranges`, player_id: oli })
    check((await rosters()).families_yet_to_help === before - 1, 'give one of them a duty and the number drops by one')
  }

  // ============================================================ 4. the file
  head('4. The same thing as a file')
  {
    const csv = toCsv(rosterRows(r.events.filter((e) => e.team_id === team.id))).split('\r\n')
    check(csv[0] === ROSTER_COLUMNS.join(','), `the columns: ${csv[0]}`)
    const [y, m, d] = r.events.find((e) => e.event_id === next).date.split('-')
    check(csv.some((l) => l.startsWith(`${d}/${m}/${y},${TAG} U11,v ${TAG} City,${TAG} Canteen,Job,${fam.full_name},1,`)), 'a line a person on a job, the date day first, with the spots still open', csv[1])
    check(csv.some((l) => l.includes(`${TAG} Set up,Job,,1,`)), 'a line for a job nobody has taken')
    check(csv.some((l) => l.includes(`${TAG} Oranges,Duty,${fam.full_name},0,`)), 'a line a duty')
  }

  // ============================================================ 5. who gets nothing
  head('5. A coach, a parent, another club and a stranger')
  {
    for (const [name, c] of [['a coach', coach], ['a parent', parent], ['another club', ravens]]) check((await rosters(c.client)) === null, `${name} is told nothing`)
    check((await stranger.rpc('club_rosters', { p_academy: DEMO_ACADEMY })).error != null, 'a stranger cannot call it')
    check((await owner.client.rpc('club_rosters', { p_academy: DEMO_ACADEMY, p_from: '2026-01-01', p_to: '2028-06-01' })).error != null, 'more than a year of days is refused')
  }

  // ============================================================ 6. the screen
  head('6. The Rosters screen at 375px')
  {
    const o = await phone(sessionCookie(owner))
    await o.go('/admin/rosters', '[data-all-rosters]')
    check((await has(o.page, '[data-rosters]')) && (await has(o.page, '[data-ground-days]')), 'the fortnight’s gaps are where they were')
    check(await has(o.page, '[data-roster-all]'), 'and under them, everything rostered')
    await setValue(o.page, '[data-roster-team]', team.id)
    await sleep(500)
    const t = await words(o.page, '[data-roster-all]')
    check(/Canteen/.test(t) && t.includes(fam.full_name) && /1 open/.test(t) && /Oranges/.test(t) && /2 of 4 filled|3 of 5 filled/.test(t), 'one tap filters to a squad: its jobs, who is on them, what is open, its duties', t.slice(0, 260))
    check((await o.page.$$eval('[data-roster-event]', (els) => els.length)) === 1, 'only that squad’s game')
    check(await fits(o.page), 'it fits a 375px phone')
    await shots(o.page, 'everything', '[data-roster-all]')
    check(await has(o.page, '[data-roster-download]'), '"Download as a spreadsheet" is there')
    await tap(o.page, '[data-roster-tally-open]')
    await sleep(400)
    const tally = await words(o.page, '[data-roster-tally]')
    check(tally.includes(fam.full_name) && /1 done · 1 coming/.test(tally) && /had no job or duty yet|has had no job or duty yet|Every family/.test(tally), 'who has done what, and how many families have not had a turn', tally.slice(0, 200))
    await shots(o.page, 'tally', '[data-roster-tally]')
    await shots(o.page, 'rosters')
    await setSwitch(KEY, false)
    await o.go('/admin/rosters', 'body')
    await sleep(1500)
    check(!(await has(o.page, '[data-all-rosters]')), 'switched off again: nothing of it is drawn')
    await o.go('/more', '[data-more]')
    check(!(await has(o.page, '[data-more-row="rosters"]')), 'and Rosters is not in More')
    await o.context.close()
  }
} catch (e) {
  s.bad(`the suite stopped: ${e.stack ?? e.message}`)
} finally {
  await s.finish()
  await tidy()
  await s.restoreSwitches()
  const { count: left } = await admin.from('teams').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  check(left === 0, 'nothing of the suite’s is left in the demo')
}
s.verdict()
