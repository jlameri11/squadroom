// Run: BASE_URL=http://localhost:3101 node --env-file=.env.local scripts/test-hiro-15-squad-view.mjs
//   (needs the app running)
//
// hiro item 15 (docs/HIRO_BUILD.md): "Squad-wide view: all teams' fixtures,
// rosters, attendance and suspensions together."  Switch: `squad_view`, off
// by default. Migration 0382.
//
//   1. switch off — nothing, the owner included;
//   2. one row a squad: the next fixture, the roster and its gaps (no
//      coach, no manager, under strength), attendance this month from real
//      register marks (or no figure), suspensions and stand-downs;
//   3. who sees names: owners and admins; a coordinator gets the counts;
//      a coach, a parent, another club and a stranger nothing;
//   4. the screen at 375px, light and dark: filter by age group, one tap
//      into a squad (.shots/hiro/15-*.png).
//
// Demo Academy only. The suite makes one tagged squad with its own players,
// sessions, register, suspension and head knock, and removes them.
import { hiroSuite, DEMO_ACADEMY, sleep } from './_hiro-suite.mjs'
import { createAccount, deleteAccount, accountId } from './_account.mjs'

const KEY = 'squad_view'
const TAG = 'ZZ-hiro15'
const CO_EMAIL = 'zz.hiro15.coordinator@squadroom-demo.test'
const s = await hiroSuite({ item: '15', switches: [KEY] })
const { BASE, admin, stranger, check, head, who, sessionCookie, clientOf, setSwitch, phone, has, words, fits, tap, shots } = s
const { owner, coach, parent, ravens } = who

async function tidy() {
  const coId = await accountId(admin, CO_EMAIL).catch(() => null)
  const { data: teams } = await admin.from('teams').select('id').eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  const teamIds = (teams ?? []).map((t) => t.id)
  const { data: kids } = await admin.from('players').select('id').eq('academy_id', DEMO_ACADEMY).like('full_name', `${TAG}%`)
  const kidIds = (kids ?? []).map((k) => k.id)
  if (kidIds.length) {
    await admin.from('suspensions').delete().in('player_id', kidIds)
    await admin.from('player_concussions').delete().in('player_id', kidIds)
    await admin.from('event_attendance').delete().in('player_id', kidIds)
    await admin.from('players').update({ team_id: null }).in('id', kidIds)
  }
  const { data: comps } = await admin.from('competitions').select('id').eq('organiser_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  for (const c of comps ?? []) await admin.from('competitions').delete().eq('id', c.id)
  if (teamIds.length) {
    await admin.from('events').delete().in('team_id', teamIds)
    await admin.from('team_members').delete().in('team_id', teamIds)
    await admin.from('teams').delete().in('id', teamIds)
  }
  if (kidIds.length) await admin.from('players').delete().in('id', kidIds)
  if (coId) {
    await admin.from('club_roles').delete().eq('profile_id', coId)
    await admin.from('notification_queue').delete().eq('profile_id', coId)
    await admin.from('academy_members').delete().eq('profile_id', coId)
  }
  await deleteAccount(admin, CO_EMAIL).catch(() => {})
}
await tidy()

try {
  await setSwitch(KEY, false)
  const view = async (c = owner.client) => (await c.rpc('squad_view', { p_academy: DEMO_ACADEMY })).data

  // ------------------------------------------------------------ what it works on
  const { data: team, error: tErr } = await admin.from('teams').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} U9 Green`, age_group: 'U9', season: '2026', status: 'active', capacity: 14 }).select('id').single()
  if (tErr) throw new Error(`team: ${tErr.message}`)
  const kids = []
  for (const first of ['Ada', 'Bix', 'Cam']) {
    const { data: p, error } = await admin.from('players').insert({ academy_id: DEMO_ACADEMY, full_name: `${TAG} ${first}`, dob: '2017-05-05', team_id: team.id }).select('id').single()
    if (error) throw new Error(`player: ${error.message}`)
    kids.push(p.id)
  }
  const at = (h) => new Date(Date.now() + h * 3600e3).toISOString()
  const { data: game } = await admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: team.id, title: `${TAG} v Ravens`, type: 'match', opponent: 'Ravens U9', was_home: true, venue: `${TAG} Oval`, starts_at: at(72) }).select('id').single()
  const { data: tr } = await admin.from('events').insert([
    { academy_id: DEMO_ACADEMY, team_id: team.id, title: `${TAG} training A`, type: 'training', starts_at: at(-3), venue: `${TAG} Oval` },
    { academy_id: DEMO_ACADEMY, team_id: team.id, title: `${TAG} training B`, type: 'training', starts_at: at(-2), venue: `${TAG} Oval` },
  ]).select('id')
  // Six marks: three present, one late, two absent — four of six were there.
  const marks = [[0, 0, 'present'], [0, 1, 'present'], [0, 2, 'absent'], [1, 0, 'present'], [1, 1, 'late'], [1, 2, 'absent']]
  for (const [e, k, status] of marks) {
    const { error } = await admin.from('event_attendance').insert({ academy_id: DEMO_ACADEMY, event_id: tr[e].id, player_id: kids[k], status, marked_by: owner.session.user.id })
    if (error) throw new Error(`attendance: ${error.message}`)
  }
  const sameMonth = new Date(at(-3)).getMonth() === new Date().getMonth()
  const { data: comp, error: cErr } = await admin.from('competitions').insert({ organiser_id: DEMO_ACADEMY, name: `${TAG} Cup`, type: 'tournament', season: '2026', status: 'active', mode: 'managed', visibility: 'participants', created_by: owner.session.user.id }).select('id').single()
  if (cErr) throw new Error(`competition: ${cErr.message}`)
  const { error: sErr } = await admin.from('suspensions').insert({ competition_id: comp.id, player_id: kids[0], academy_id: DEMO_ACADEMY, reason: `${TAG} red card`, games: 2, served: 1, status: 'active' })
  if (sErr) throw new Error(`suspension: ${sErr.message}`)
  const { error: kErr } = await admin.from('player_concussions').insert({ academy_id: DEMO_ACADEMY, player_id: kids[1], occurred_on: new Date().toLocaleDateString('en-CA'), status: 'active', recorded_by: owner.session.user.id })
  if (kErr) throw new Error(`head knock: ${kErr.message}`)
  // A coordinator who is not staff.
  const co = await createAccount(BASE, { first: TAG, last: 'Coordinator', email: CO_EMAIL, mobile: '0400 915 001' })
  const coId = await accountId(admin, CO_EMAIL)
  await admin.from('academy_members').insert({ academy_id: DEMO_ACADEMY, profile_id: coId, role: 'parent', status: 'active' })
  const { error: rErr } = await admin.from('club_roles').insert({ academy_id: DEMO_ACADEMY, profile_id: coId, role: 'coordinator', scope_kind: 'age_group', age_group: 'U9' })
  if (rErr) throw new Error(`club role: ${rErr.message}`)
  const coC = clientOf(co.cookies)

  // ============================================================ 1. switch off
  head('1. Switch off: nothing')
  check((await view()) === null, 'the owner gets no squad view')

  // ============================================================ 2. one row a squad
  head('2. Switch on: one row a squad, from real data')
  await setSwitch(KEY, true)
  {
    const v = await view()
    const { count: active } = await admin.from('teams').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).eq('status', 'active')
    check(v && v.teams.length === active, `a row for every active squad (${active})`)
    const ages = v.teams.map((t) => (t.age_group && /^U\d+$/.test(t.age_group) ? Number(t.age_group.slice(1)) : 99))
    check(ages.every((a, i) => i === 0 || ages[i - 1] <= a), 'youngest first')
    const t = v.teams.find((x) => x.id === team.id)
    check(t.next?.event_id === game.id && t.next.opponent === 'Ravens U9' && t.next.venue === `${TAG} Oval`, 'the next fixture: who, when and where', JSON.stringify(t.next))
    check(t.roster === 3 && t.capacity === 14 && t.min_players === 7, 'the roster: 3 of 14, where a U9 side is 7')
    check(['no_coach', 'no_manager', 'under_strength'].every((g) => t.gaps.includes(g)), 'its gaps: no coach, no team manager, under strength', JSON.stringify(t.gaps))
    if (sameMonth) check(t.attendance.sessions === 2 && t.attendance.marked === 6 && t.attendance.there === 4 && t.attendance.rate === 67, 'attendance this month: 4 of 6 register marks present or late = 67%', JSON.stringify(t.attendance))
    check(t.suspended === 1 && t.suspended_names?.[0]?.name === `${TAG} Ada` && t.suspended_names[0].games_left === 1, 'one suspended: Ada, one game left (the owner sees the name)')
    check(t.stood_down === 1 && t.stood_down_names?.[0]?.name === `${TAG} Bix`, 'one stood down after a head knock: Bix')
    const quiet = v.teams.find((x) => x.id !== team.id && x.attendance.marked === 0)
    if (quiet) check(quiet.attendance.rate === null, 'a squad nobody has marked a register for shows no rate — never a made-up one')
    const u8 = v.teams.find((x) => x.id === '00000000-0000-0000-0000-0000000d0008')
    const { count: u8n } = await admin.from('players').select('id', { count: 'exact', head: true }).eq('team_id', '00000000-0000-0000-0000-0000000d0008')
    check(u8?.roster === u8n, 'the demo’s own U8s show their real roster')
    // The gaps close as they are filled.
    // A coach needs a current Working With Children Check (0120); the demo's coach has none recorded, so
    // lend one for this step and take exactly it back.
    const { data: hadCheck } = await admin.from('staff_clearances').select('id').eq('academy_id', DEMO_ACADEMY).eq('profile_id', coach.session.user.id).maybeSingle()
    if (!hadCheck) await admin.from('staff_clearances').insert({ academy_id: DEMO_ACADEMY, profile_id: coach.session.user.id, kind: 'wwcc', number: 'WWC0000015E', outcome: 'cleared', verified_by: owner.session.user.id, expires_on: new Date(Date.now() + 400 * 864e5).toISOString().slice(0, 10) })
    const { error: tmErr } = await admin.from('team_members').insert({ academy_id: DEMO_ACADEMY, team_id: team.id, profile_id: coach.session.user.id, role: 'coach' })
    const t2 = (await view()).teams.find((x) => x.id === team.id)
    check(!t2.gaps.includes('no_coach') && t2.gaps.includes('no_manager'), 'give it a coach and "no coach" goes; the manager gap stays', `${tmErr?.message ?? 'inserted'} ${JSON.stringify(t2.gaps)}`)
    await admin.from('team_members').delete().eq('team_id', team.id).eq('profile_id', coach.session.user.id)
    if (!hadCheck) await admin.from('staff_clearances').delete().eq('academy_id', DEMO_ACADEMY).eq('profile_id', coach.session.user.id).eq('number', 'WWC0000015E')
  }

  // ============================================================ 3. who sees what
  head('3. Names for owners and admins; counts for a coordinator; nothing for anyone else')
  {
    const c = await view(coC.client)
    const t = c?.teams.find((x) => x.id === team.id)
    check(c && c.names === false && t.suspended === 1 && t.stood_down === 1, 'a coordinator opens the view and sees the counts')
    check(t.suspended_names === null && t.stood_down_names === null && !JSON.stringify(c).includes('red card') && !JSON.stringify(c).includes(`${TAG} Ada`), 'and no suspended or stood-down child’s name, nor the reason')
    for (const [name, x] of [['a coach', coach], ['a parent', parent], ['another club', ravens]]) check((await view(x.client)) === null, `${name} gets nothing`)
    check((await stranger.rpc('squad_view', { p_academy: DEMO_ACADEMY })).error != null, 'a stranger cannot call it')
  }

  // ============================================================ 4. the screen
  head('4. The screen at 375px, light and dark')
  {
    const o = await phone(sessionCookie(owner))
    await o.go('/more', '[data-more-row="squad_view"]')
    check(await has(o.page, '[data-more-row="squad_view"]'), 'More has an "All squads" row')
    await tap(o.page, '[data-more-row="squad_view"]')
    await o.page.waitForSelector('[data-squads-list]', { timeout: 30000 }).catch(() => null)
    await sleep(600)
    const row = `[data-squad="${team.id}"]`
    const t = await words(o.page, row)
    check(/NEXT GAME|Next game/i.test(t) && /Ravens U9/.test(t) && /3 of 14 players/.test(t) && /No coach/i.test(t) && /Under strength \(a side is 7\)/i.test(t), 'tap 1: a squad’s card — next game, roster, gaps', t.slice(0, 260))
    if (sameMonth) check(/67% there/.test(t) && /4 of 6 marks at 2 sessions/.test(t), 'attendance with where the number comes from')
    check(/1 suspended: .*Ada \(1 game left\)/.test(t) && /1 stood down after a head knock: .*Bix/.test(t), 'and who cannot play, by name for the owner')
    check(await fits(o.page), 'it fits a 375px phone')
    await o.page.$eval(row, (e) => e.scrollIntoView({ block: 'center' }))
    await shots(o.page, 'squads')
    await tap(o.page, '[data-squads-age="U9"]')
    await sleep(300)
    const agesShown = await o.page.$$eval('[data-squad]', (els) => els.map((e) => e.getAttribute('data-age')))
    check(agesShown.length >= 1 && agesShown.every((a) => a === 'U9'), 'a filter by age group: only the U9s')
    await shots(o.page, 'squads-u9')
    await tap(o.page, `${row} [data-squad-open]`)
    await o.page.waitForFunction((id) => location.pathname === `/admin/teams/${id}`, { timeout: 30000 }, team.id).catch(() => null)
    check(new URL(o.page.url()).pathname === `/admin/teams/${team.id}`, 'tap 2: one tap into the squad’s own page')
    await o.context.close()

    const c = await phone(co.browserCookies)
    await c.go('/admin/squads', '[data-squads-list]')
    await sleep(600)
    const ct = await words(c.page, `[data-squad="${team.id}"]`)
    check(/1 suspended/.test(ct) && /1 stood down/.test(ct) && !/Ada|Bix/.test(ct), 'the coordinator’s card has the counts and no names')
    check(/their names are for the club.s owners and admins/.test(await words(c.page, '[data-squads-how]')), 'and the screen says why')
    await c.page.$eval(`[data-squad="${team.id}"]`, (e) => e.scrollIntoView({ block: 'center' }))
    await shots(c.page, 'squads-coordinator', `[data-squad="${team.id}"]`)
    await c.context.close()

    const p = await phone(sessionCookie(coach))
    await p.go('/admin/squads', 'body')
    await sleep(1200)
    check(await has(p.page, '[data-squads-refused]') && !(await has(p.page, '[data-squads-list]')), 'a coach who opens the address is told who it is for')
    await p.context.close()

    await setSwitch(KEY, false)
    const o2 = await phone(sessionCookie(owner))
    await o2.go('/more', '[data-more]')
    check(!(await has(o2.page, '[data-more-row="squad_view"]')), 'switch off: no "All squads" in More')
    await o2.go('/admin/squads', 'body')
    await sleep(1000)
    check(!(await has(o2.page, '[data-squads]')), 'and the address draws nothing')
    await o2.go('/more/features', 'body')
    check(/Squad-wide view/i.test(await words(o2.page)), 'More → Add features offers "Squad-wide view"')
    await shots(o2.page, 'add-features')
    await o2.context.close()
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
