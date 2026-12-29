// Run: BASE_URL=http://localhost:3101 node --env-file=.env.local scripts/test-hiro-07-player-profile.mjs
//   (needs the app running)
//
// hiro item 7 (docs/HIRO_BUILD.md): "Member profile: jersey number, position,
// captain/vice-captain, attendance %, development status, informational
// injured flag, history across seasons."  Switch: `player_profile`, off by
// default. Migration 0358.
//
//   1. switch off — nothing on the card, and the database answers nothing;
//   2. the coach's part: position, a second position, captain or vice-captain
//      (one of each a squad), a development status; a nonsense value refused;
//   3. attendance % from the register's own marks, and no figure without any;
//   4. history: each season the player left a trace in — the squad, the
//      number, the games, the attendance;
//   5. the family's side: everything but the coach's development status; they
//      cannot change the coach's part; they can say "injured" — informational,
//      seen by the coach, nobody notified, nothing refused because of it;
//   6. a coach of another squad, a parent of another child, another club and
//      a stranger get nothing; the armband does not follow a player to a new
//      squad;
//   7. the card at 375px, light and dark, as the family and as the coach
//      (.shots/hiro/07-*.png).
//
// Demo Academy: tagged squads in seasons of their own (2098, 2099), tagged
// children and one throwaway family account, all removed.
import { hiroSuite, DEMO_ACADEMY, sleep } from './_hiro-suite.mjs'
import { createAccount, deleteAccount, accountId } from './_account.mjs'
import { attendanceWords, POSITIONS, STATUSES } from '../lib/player-profile.ts'

const KEY = 'player_profile'
const TAG = 'ZZ-hiro07'
const FAM = 'zz.hiro07.family@squadroom-demo.test'
const s = await hiroSuite({ item: '07', switches: [KEY] })
const { BASE, admin, stranger, check, head, who, sessionCookie, clientOf, setSwitch, phone, has, words, fits, tap, setValue, shots } = s
const { owner, coach, parent, ravens } = who

async function tidy() {
  const famId = await accountId(admin, FAM).catch(() => null)
  const { data: teams } = await admin.from('teams').select('id').eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  const teamIds = (teams ?? []).map((t) => t.id)
  const { data: kids } = await admin.from('players').select('id').eq('academy_id', DEMO_ACADEMY).like('full_name', `${TAG}%`)
  const kidIds = (kids ?? []).map((k) => k.id)
  if (kidIds.length) {
    await admin.from('player_profiles').delete().in('player_id', kidIds)
    await admin.from('event_attendance').delete().in('player_id', kidIds)
    await admin.from('squad_numbers').delete().in('player_id', kidIds)
    await admin.from('player_guardians').delete().in('player_id', kidIds)
    await admin.from('players').update({ team_id: null }).in('id', kidIds)
  }
  if (teamIds.length) {
    await admin.from('events').delete().in('team_id', teamIds)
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
  const account = await createAccount(BASE, { first: TAG, last: 'Parent', email: FAM, mobile: '0400 907 001' })
  const famId = await accountId(admin, FAM)
  const family = { ...clientOf(account.cookies), cookies: account.browserCookies }
  await admin.from('academy_members').insert({ academy_id: DEMO_ACADEMY, profile_id: famId, role: 'parent', status: 'active' })
  const team = async (name, age, season, status) => {
    const { data, error } = await admin.from('teams').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} ${name}`, age_group: age, season, status }).select('id').single()
    if (error) throw new Error(`team ${name}: ${error.message}`)
    return data.id
  }
  const last = await team('U9 Green', 'U9', '2098', 'ended')
  const now = await team('U10 Green', 'U10', '2099', 'active')
  const other = await team('U10 Gold', 'U10', '2099', 'active')
  const born = `${new Date().getFullYear() - 10}-04-04`
  const kid = async (name, teamId) => {
    const { data, error } = await admin.from('players').insert({ academy_id: DEMO_ACADEMY, full_name: `${TAG} ${name}`, dob: born, team_id: teamId }).select('id').single()
    if (error) throw new Error(`player ${name}: ${error.message}`)
    return data.id
  }
  const kai = await kid('Kai', now)
  const lou = await kid('Lou', now)
  const mia = await kid('Mia', now)       // nobody marks a register for Mia
  await admin.from('player_guardians').insert({ academy_id: DEMO_ACADEMY, player_id: kai, profile_id: famId, relationship: 'parent' })
  await admin.from('squad_numbers').insert([{ academy_id: DEMO_ACADEMY, player_id: kai, season: '2098', number: 97 }, { academy_id: DEMO_ACADEMY, player_id: kai, season: '2099', number: 99 }])
  const event = async (teamId, type, daysAgo) => {
    const { data, error } = await admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: teamId, type, title: `${TAG} ${type}`, opponent: type === 'match' ? `${TAG} Rovers` : null, starts_at: new Date(Date.now() - daysAgo * 864e5).toISOString(), created_by: owner.session.user.id }).select('id').single()
    if (error) throw new Error(`event: ${error.message}`)
    return data.id
  }
  const mark = (eventId, playerId, status) => admin.from('event_attendance').insert({ academy_id: DEMO_ACADEMY, event_id: eventId, player_id: playerId, status, marked_by: owner.session.user.id })
  // This season: three sessions — present, late, absent: 67% for Kai. Last season: two games, both there.
  const e = [await event(now, 'training', 9), await event(now, 'training', 6), await event(now, 'match', 3)]
  await mark(e[0], kai, 'present'); await mark(e[1], kai, 'late'); await mark(e[2], kai, 'absent')
  await mark(e[0], lou, 'present')
  const g = [await event(last, 'match', 400), await event(last, 'match', 393)]
  await mark(g[0], kai, 'present'); await mark(g[1], kai, 'present')
  const profile = async (playerId, c = owner.client) => (await c.rpc('player_profile', { p_player: playerId })).data

  // ============================================================ 1. switch off
  head('1. Switch off: nothing')
  {
    check((await profile(kai)) === null && (await profile(kai, family.client)) === null, 'no profile for the coach or the family')
    check((await owner.client.rpc('set_player_profile', { p_player: kai, p_data: { position: 'forward' } })).error?.code === '42501', 'and nothing can be set')
    const f = await phone(family.cookies)
    await f.go(`/card/${kai}`, 'body')
    await sleep(1200)
    check(/kai/i.test(await words(f.page)) && !(await has(f.page, '[data-player-profile]')), 'the card is the card it was: no Profile section', (await words(f.page)).slice(0, 120))
    await f.context.close()
  }

  // ============================================================ 2. the coach's part
  head('2. The coach’s part')
  await setSwitch(KEY, true)
  {
    const p = (await owner.client.rpc('set_player_profile', { p_player: kai, p_data: { position: 'midfielder', second_position: 'defender', captaincy: 'captain', development_status: 'confident' } })).data
    check(p?.position === 'midfielder' && p.second_position === 'defender' && p.captaincy === 'captain' && p.development_status === 'confident' && p.can_edit === true, 'position, a second position, the armband and a development status are kept')
    check(p?.number === 99, 'with this season’s jersey number beside them')
    await owner.client.rpc('set_player_profile', { p_player: lou, p_data: { captaincy: 'vice_captain' } })
    const moved = (await owner.client.rpc('set_player_profile', { p_player: lou, p_data: { captaincy: 'captain' } })).data
    check(moved?.captaincy === 'captain' && (await profile(kai)).captaincy === null, 'one captain a squad: naming Lou takes it from Kai')
    await owner.client.rpc('set_player_profile', { p_player: kai, p_data: { captaincy: 'captain' } })
    check((await profile(kai)).position === 'midfielder', 'changing one thing leaves the others')
    check((await owner.client.rpc('set_player_profile', { p_player: kai, p_data: { position: 'sweeper' } })).error != null, 'a position that is not one of the choices is refused')
    check(POSITIONS.length === 4 && STATUSES.length === 4, 'the screen’s choices are the database’s')
    const sq = (await owner.client.rpc('squad_profiles', { p_team: now })).data
    check(sq?.length === 3 && sq.find((x) => x.player_id === kai)?.captaincy === 'captain', 'the squad at a glance for its coach: who plays where and who wears the armband')
  }

  // ============================================================ 3. attendance
  head('3. Attendance from the register’s own marks')
  {
    const a = (await profile(kai)).attendance
    check(a.marked === 3 && a.there === 2 && a.rate === 67, `Kai: ${attendanceWords(a)} (present and late count; absent does not)`, JSON.stringify(a))
    const m = (await profile(mia)).attendance
    check(m.marked === 0 && m.rate === null && attendanceWords(m) === 'No register marked yet', 'Mia, for whom nobody marked a register: no figure, and it says so')
  }

  // ============================================================ 4. seasons
  head('4. History across seasons')
  {
    const p = await profile(kai)
    const cur = p.seasons.find((x) => x.current)
    const old = p.seasons.find((x) => x.season === '2098')
    check(p.seasons.length === 2 && cur?.season === '2099' && cur.team === `${TAG} U10 Green` && cur.number === 99, 'this season first: the squad and the number')
    check(old?.team === `${TAG} U9 Green` && old.number === 97 && old.games === 2 && old.rate === 100, 'then last season: the squad they were in, the number they wore, 2 games, 100% there', JSON.stringify(old))
    check((await profile(mia)).seasons.length === 1, 'a player with no past has one season')
  }

  // ============================================================ 5. the family's side
  head('5. The family’s side')
  {
    const p = await profile(kai, family.client)
    check(p && p.position === 'midfielder' && p.captaincy === 'captain' && p.attendance.rate === 67 && p.seasons.length === 2 && p.can_edit === false, 'the family reads position, the armband, attendance and the seasons')
    check(!('development_status' in p) && !JSON.stringify(p).includes('confident'), 'and never the coach’s development status — it is not in their answer at all')
    check((await family.client.rpc('set_player_profile', { p_player: kai, p_data: { captaincy: 'captain' } })).error?.code === '42501', 'they cannot change the coach’s part')
    const t0 = new Date().toISOString()
    const inj = await family.client.rpc('set_player_injury', { p_player: kai, p_injured: true, p_note: `${TAG} rolled ankle`, p_back_about: new Date(Date.now() + 14 * 864e5).toLocaleDateString('en-CA') })
    check(inj.error == null && inj.data.injured?.note === `${TAG} rolled ankle`, 'they can say Kai is injured, with a note and "back about"', inj.error?.message)
    check((await profile(kai)).injured?.note === `${TAG} rolled ankle`, 'and the coach sees it')
    const { count: told } = await admin.from('notification_queue').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).gte('created_at', t0).or(`title.ilike.%${TAG}%,body.ilike.%${TAG}%,body.ilike.%injur%`)
    check(told === 0, 'nobody is notified: it is on the card for the coach, and nowhere else')
    const { data: lineup } = await owner.client.rpc('squad_profiles', { p_team: now })
    check(lineup.find((x) => x.player_id === kai)?.injured === true, 'informational: the squad list shows it, and nothing refuses a selection because of it')
    check((await family.client.rpc('set_player_injury', { p_player: kai, p_injured: false })).data?.injured === null, 'and "back playing" clears it')
  }

  // ============================================================ 6. who gets nothing
  head('6. Another squad’s coach, another family, another club, a stranger')
  {
    for (const [name, c] of [['a coach of another squad', coach], ['a parent of another child', parent], ['another club', ravens]]) {
      check((await profile(kai, c.client)) === null, `${name} reads nothing`)
      check((await c.client.rpc('set_player_injury', { p_player: kai, p_injured: true })).error?.code === '42501', `${name} can flag nothing`)
    }
    check((await stranger.rpc('player_profile', { p_player: kai })).error != null, 'a stranger cannot call it')
    check((await owner.client.from('player_profiles').select('player_id').limit(1)).error != null, 'the table is read by no browser, the owner’s included')
    await admin.from('players').update({ team_id: other }).eq('id', kai)
    check((await profile(kai)).captaincy === null && (await profile(kai)).position === 'midfielder', 'moved to another squad, the armband stays behind; the position goes with the player')
    await admin.from('players').update({ team_id: now }).eq('id', kai)
    await owner.client.rpc('set_player_profile', { p_player: kai, p_data: { captaincy: 'captain' } })
  }

  // ============================================================ 7. the card
  head('7. The card at 375px')
  {
    const f = await phone(family.cookies)
    await f.go(`/card/${kai}`, '[data-player-profile]')
    const t = await words(f.page, '[data-player-profile]')
    check(/Midfielder/.test(t) && /also defender/.test(t) && /Captain/.test(t), 'the family’s card: position and the armband', t.slice(0, 200))
    check(/67% — 2 of 3/.test(t), 'attendance this season with its marks')
    check(/2098/.test(t) && /U9 Green/.test(t) && /#97/.test(t) && /2 games/.test(t), 'last season: the squad, the number, the games')
    check(!/Development/.test(t) && !(await has(f.page, '[data-profile-edit]')), 'no development status and no Change for a family')
    check(await fits(f.page), 'it fits a 375px phone')
    await shots(f.page, 'family', '[data-player-profile]')
    await tap(f.page, '[data-injury-flag]')
    await f.page.waitForSelector('[data-injury-sheet]', { timeout: 10000 }).catch(() => null)
    await setValue(f.page, '[data-injury-note]', `${TAG} sore knee`)
    await sleep(200)
    await shots(f.page, 'injury-sheet', '[data-injury-sheet]')
    await tap(f.page, '[data-injury-save]')
    await f.page.waitForSelector('[data-profile-injury="injured"]', { timeout: 15000 }).catch(() => null)
    check(/Injured/.test(await words(f.page, '[data-profile-injury]')) && /sore knee/.test(await words(f.page, '[data-profile-injury]')), 'two taps and a few words: "Mark as injured", Save — and the card says so')
    check(/does not take .* out of a team sheet/i.test(await words(f.page, '[data-profile-injury]')), 'and says it is for the coach to know, not a selection rule')
    await shots(f.page, 'family-injured', '[data-profile-injury]')
    await f.context.close()

    const o = await phone(sessionCookie(owner))
    await o.go(`/card/${kai}`, '[data-player-profile]')
    const c = await words(o.page, '[data-player-profile]')
    check(/sore knee/.test(c) && /Development/.test(c) && /Confident/.test(c) && /coaches only/.test(c), 'the coach’s card: the injury, and the development status marked "coaches only"', c.slice(0, 240))
    await tap(o.page, '[data-profile-edit]')
    await o.page.waitForSelector('[data-profile-sheet]', { timeout: 10000 }).catch(() => null)
    check(await fits(o.page), 'the coach’s sheet fits')
    await shots(o.page, 'coach-sheet', '[data-profile-sheet]')
    await tap(o.page, '[data-profile-choice="position"] [data-choice="forward"]')
    await sleep(1500)
    check((await profile(kai)).position === 'forward', 'Change, then a tap on Forward: two taps from the card, saved')
    await tap(o.page, '[data-profile-done]')
    await sleep(500)
    await shots(o.page, 'coach', '[data-player-profile]')

    await setSwitch(KEY, false)
    await o.go(`/card/${kai}`, 'body')
    await sleep(1200)
    check(!(await has(o.page, '[data-player-profile]')), 'switched off again: the section is gone from the card')
    await o.go('/more/features', 'body')
    check(/Player profiles/i.test(await words(o.page)), 'More → Add features offers "Player profiles"')
    await shots(o.page, 'add-features')
    await o.context.close()
  }
} catch (e) {
  s.bad(`the suite stopped: ${e.stack ?? e.message}`)
} finally {
  await s.finish()
  await tidy()
  await s.restoreSwitches()
  const { count: left } = await admin.from('players').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).like('full_name', `${TAG}%`)
  check(left === 0, 'nothing of the suite’s is left in the demo')
}
s.verdict()
