// Run: BASE_URL=http://localhost:3102 node --env-file=.env.local scripts/test-hiro-21-leaderboards.mjs
//   (needs the app running). SHOTS=0 skips the screenshots.
//
// hiro item 21 (0400): "Season leaderboards: golden boot, assists, minutes,
// live."
//
//   1. The club's switch (free: no Coach Pro). Off: nothing, and refused.
//   2. A squad's board from the stats already kept: goals, assists, minutes.
//   3. Live: a goal tapped in a game under way moves the board before any
//      result is saved.
//   4. Who sees it: staff always; a squad's own families only where the
//      club chose that; never another squad's family, another club, a
//      stranger; only owners and admins change the setting.
//   5. The youngest age groups have none by default, with the sentence why;
//      the club may change the age.
//   6. Club-wide by age group, for staff.
//   7. In a browser at 375px.
//
// The demo is left as found.
import { hiro, U8, U12, OWNER, LEO, sleep } from './_hiro.mjs'

const TAG = 'TEST:: boards21'
const h = await hiro({ item: '21', hold: { leaderboards: true, safety_gates: false, match_board: false }, people: { u12parent: 'p61400000016@squadroom.invalid' } })
const { admin, anon, coach, parent, other, owner, u12parent, check, head, DEMO_ACADEMY } = h

const was = (await admin.from('academies').select('leaderboards_audience, leaderboards_min_age').eq('id', DEMO_ACADEMY).single()).data
const logWas = new Set(((await admin.from('activity_log').select('id').eq('academy_id', DEMO_ACADEMY).eq('action', 'leaderboards.set')).data ?? []).map((l) => l.id))
const tidy = async () => {
  const { data: evs } = await admin.from('events').select('id').like('title', `${TAG}%`)
  for (const e of evs ?? []) {
    const { data: ms } = await admin.from('messages').select('id').eq('event_id', e.id)
    if (ms?.length) await admin.from('deleted_message_archive').delete().in('message_id', ms.map((m) => m.id))
    await admin.from('messages').delete().eq('event_id', e.id)
    await admin.from('notification_queue').delete().eq('payload->>event_id', e.id)
  }
  await admin.from('events').delete().like('title', `${TAG}%`)
  await admin.from('academies').update(was).eq('id', DEMO_ACADEMY)
  const { data: log } = await admin.from('activity_log').select('id').eq('academy_id', DEMO_ACADEMY).eq('action', 'leaderboards.set')
  const mine = (log ?? []).map((l) => l.id).filter((id) => !logWas.has(id))
  if (mine.length) await admin.from('activity_log').delete().in('id', mine)
}
h.tidies.push(tidy)
await tidy()
const statsBefore = (await admin.from('event_player_stats').select('event_id, events!inner(team_id)').in('events.team_id', [U8, U12])).data ?? []
if (statsBefore.length) { console.log(`  the demo's U8 and U12 already have ${statsBefore.length} stat rows — this suite expects none (its numbers are exact)`); process.exit(1) }

const makeGame = async (team, name, hoursAgo) => {
  const t0 = Math.floor((Date.now() - hoursAgo * 3600e3) / 1000) * 1000
  const { data, error } = await admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: team, type: 'match', title: `${TAG} ${name}`, opponent: 'Boards21 FC', venue: 'Test Oval 21', starts_at: new Date(t0).toISOString(), ends_at: new Date(t0 + 3600e3).toISOString(), created_by: OWNER }).select('id').single()
  if (error) throw new Error(error.message)
  return data.id
}
const { data: u12 } = await admin.from('players').select('id, full_name').eq('team_id', U12).order('full_name')
const [A, B, C, D] = u12.map((p) => p.id)
const stat = async (event, player, goals, assists, minutes) => { const r = await admin.from('event_player_stats').upsert({ academy_id: DEMO_ACADEMY, event_id: event, player_id: player, goals, assists, minutes }); if (r.error) throw new Error(r.error.message) }
const board = (who, team = U12) => who.client.rpc('team_leaderboard', { p_team: team })
const set = (who, audience, min) => who.client.rpc('set_leaderboards', { p_academy: DEMO_ACADEMY, p_audience: audience, p_min_age: min })

try {
  await h.holdAll()
  const g1 = await makeGame(U12, 'round one', 14 * 24)
  const g2 = await makeGame(U12, 'round two', 7 * 24)
  const live = await makeGame(U12, 'under way', 0.4)
  const young = await makeGame(U8, 'the little ones', 7 * 24)
  await stat(g1, A, 2, 0, 50); await stat(g1, B, 1, 1, 60); await stat(g1, C, 0, 2, 30)
  await stat(g2, A, 1, 1, 60); await stat(g2, B, 1, 0, 45); await stat(g2, D, 0, 0, 20)
  await stat(young, LEO, 4, 0, 30)

  head('1. The switch')
  await h.setSwitch('leaderboards', false)
  let r = await board(owner)
  const fam0 = await board(u12parent)
  const mine0 = await u12parent.client.rpc('my_leaderboards', { p_academy: DEMO_ACADEMY })
  check(h.refused(r) && !fam0.error && fam0.data.shown === false && (mine0.data ?? []).length === 0, 'switch off: staff are refused ("the club has not added leaderboards") and a family is shown nothing')
  await h.setSwitch('leaderboards', true)
  await owner.client.rpc('set_leaderboards', { p_academy: DEMO_ACADEMY, p_audience: 'staff', p_min_age: 10 })

  head('2. A squad\'s board')
  r = await board(owner)
  const b = r.data
  check(!r.error && b.shown && b.goals.map((x) => `${x.player === A ? 'A' : x.player === B ? 'B' : '?'}${x.value}`).join() === 'A3,B2' && b.assists.length === 3 && b.assists[0].value === 2 && b.minutes[0].value === 110 && b.minutes[0].player === A && b.minutes.length === 4,
    'golden boot (3, then 2), assists and minutes, summed from the season\'s games — no Coach Pro needed', r.error?.message ?? JSON.stringify(b).slice(0, 200))
  check(b.live === false, 'no game on: the board is not marked live')

  head('3. Live')
  for (const args of [{ p_kind: 'kick_off' }, { p_kind: 'goal_for', p_player: B, p_assist: C }, { p_kind: 'goal_for', p_player: B }]) {
    r = await owner.client.rpc('live_tick', { p_event: live, ...args })
    if (r.error) throw new Error(`live_tick: ${r.error.message}`)
  }
  r = await board(owner)
  check(r.data.live === true && r.data.goals[0].player === B && r.data.goals[0].value === 4 && r.data.goals[1].value === 3 && r.data.assists.find((x) => x.player === C).value === 3 && (await admin.from('events').select('our_score').eq('id', live).single()).data.our_score === null,
    'two goals tapped in a game under way move the board at once (4 now leads 3), before any result is saved; the board says a game is on', JSON.stringify(r.data.goals))
  r = await owner.client.rpc('live_tick', { p_event: live, p_kind: 'full_time' })
  const after = (await board(owner)).data
  check(!r.error && after.goals[0].value === 4 && after.live === false, 'at full time the saved numbers are the same numbers: nothing is counted twice', r.error?.message ?? JSON.stringify(after.goals))

  head('4. Who sees it')
  let fam = await board(u12parent)
  let mine = (await u12parent.client.rpc('my_leaderboards', { p_academy: DEMO_ACADEMY })).data ?? []
  check(!fam.error && fam.data.shown === false && Object.keys(fam.data).length === 1 && mine.length === 0, 'by default (staff only) a squad\'s own family is shown nothing, not even that one exists')
  r = await set(coach, 'team', 10)
  const r2 = await set(u12parent, 'team', 10)
  check(h.refused(r) && h.refused(r2), 'a coach and a parent cannot change who sees it')
  r = await set(owner, 'team', 10)
  fam = await board(u12parent)
  mine = (await u12parent.client.rpc('my_leaderboards', { p_academy: DEMO_ACADEMY })).data ?? []
  check(!r.error && fam.data.shown === true && fam.data.staff === false && fam.data.goals[0].value === 4 && mine.some((t) => t.team_id === U12) && !mine.some((t) => t.team_id === U8), 'an owner chooses "each team\'s own families": the squad\'s family now reads its own squad\'s board')
  const doors = []
  for (const [who, c] of [['another squad\'s parent', parent.client], ['another club', other.client], ['a stranger', anon]]) {
    const a = await c.rpc('team_leaderboard', { p_team: U12 })
    const d = await c.rpc('club_leaderboards', { p_academy: DEMO_ACADEMY })
    doors.push(`${who}: ${Boolean(a.error) && Boolean(d.error)}`)
  }
  const famClub = await u12parent.client.rpc('club_leaderboards', { p_academy: DEMO_ACADEMY })
  check(doors.every((d) => d.endsWith('true')) && h.refused(famClub), 'never another squad\'s family, another club or a stranger; and no parent reads the club-wide boards', doors.join('; '))

  head('5. The youngest')
  r = await board(owner, U8)
  const famYoung = await board(parent, U8)
  const mineYoung = (await parent.client.rpc('my_leaderboards', { p_academy: DEMO_ACADEMY })).data ?? []
  check(r.data.shown === false && r.data.young === true && r.data.min_age === 10 && !('goals' in r.data) && famYoung.data.shown === false && !('young' in famYoung.data) && !mineYoung.some((t) => t.team_id === U8),
    'under 10s have no leaderboard by default — not for staff (who are told why), not for families — though the club chose "team"', JSON.stringify(r.data))
  r = await set(owner, 'team', 8)
  const u8now = (await board(owner, U8)).data
  check(!r.error && u8now.shown === true && u8now.goals[0].player === LEO && u8now.goals[0].value === 4, 'the age is the club\'s to change: from under 8s up, the U8 board exists')
  r = await set(owner, 'team', 4)
  check(Boolean(r.error), 'an age outside 5 to 19 is refused')
  await set(owner, 'team', 10)

  head('6. Club-wide, by age group')
  r = await owner.client.rpc('club_leaderboards', { p_academy: DEMO_ACADEMY })
  const g12 = r.data?.age_groups?.find((g) => g.age_group === 'U12')
  const g8 = r.data?.age_groups?.find((g) => g.age_group === 'U8')
  check(!r.error && g12 && g12.young === false && g12.goals[0].value === 4 && g12.goals[0].team === 'U12' && g8?.young === true && !('goals' in g8) && /taking part/.test(r.data.why_young) && r.data.can_set === true,
    'the club\'s boards, an age group each with the squad beside each name; the youngest listed as having none, with the sentence why', r.error?.message)
  const asCoach = await coach.client.rpc('club_leaderboards', { p_academy: DEMO_ACADEMY })
  check(!asCoach.error && asCoach.data.can_set === false, 'a coach reads the club\'s boards and cannot set them')

  head('7. In a browser, 375 × 812')
  {
    const { context, page } = await h.open(owner, `/admin/teams/${U12}`)
    await page.waitForSelector('[data-team-leaderboard] [data-board="goals"]', { timeout: 30000 })
    const body = await h.text(page, '[data-team-leaderboard]')
    check(/Golden boot/.test(body) && /Assists/.test(body) && /Minutes/.test(body) && /This squad’s families can see this/.test(body), 'the squad\'s page has its leaderboard: Golden boot, Assists, Minutes, and who can see it')
    check(await h.fits(page), 'no sideways scroll at 375px')
    await page.$eval('[data-team-leaderboard]', (el) => el.scrollIntoView({ block: 'start' }))
    await page.evaluate(() => window.scrollBy(0, -72))
    await h.shot(page, 'squad')
    await h.tap(page, '[data-club-boards]')
    await page.waitForSelector('[data-club-leaderboards] [data-board-settings]', { timeout: 30000 })
    const club = await h.text(page, '[data-club-leaderboards]')
    check(/No leaderboard for .*U8/.test(club) && /taking part, not about who scored most/.test(club) && /Never public, never another club/.test(club) && /Leaderboards start at under/.test(club), 'one tap to the club\'s boards by age group, with the two settings and the sentence about the youngest')
    await h.shot(page, 'club', true)
    await h.tap(page, '[data-audience="staff"]')
    await page.waitForFunction(() => document.querySelector('[data-audience="staff"]')?.getAttribute('aria-pressed') === 'true', { timeout: 15000 })
    check((await admin.from('academies').select('leaderboards_audience').eq('id', DEMO_ACADEMY).single()).data.leaderboards_audience === 'staff', 'one tap sets "Staff and coaches only"')
    await h.tap(page, '[data-audience="team"]')
    await page.waitForFunction(() => document.querySelector('[data-audience="team"]')?.getAttribute('aria-pressed') === 'true', { timeout: 15000 })
    await context.close()
  }
  {
    const { context, page } = await h.open(owner, `/admin/teams/${U8}`)
    await page.waitForSelector('[data-board-young]', { timeout: 30000 })
    check(/taking part, not about who scored most/.test(await h.text(page, '[data-board-young]')) && await page.$('[data-team-leaderboard] [data-board]') === null, 'on an under-8 squad\'s page staff read why there is no leaderboard, and no board')
    await page.$eval('[data-team-leaderboard]', (el) => el.scrollIntoView({ block: 'center' }))
    await h.shot(page, 'young')
    await context.close()
  }
  {
    const { context, page } = await h.open(u12parent, '/')
    await page.waitForSelector(`[data-home-leaderboard="${U12}"]`, { timeout: 30000 })
    await h.tap(page, `[data-home-leaderboard="${U12}"]`)
    await page.waitForSelector('[data-family-leaderboard] [data-board="goals"]', { timeout: 30000 })
    const body = await h.text(page, '[data-family-leaderboard]')
    check(/Golden boot/.test(body) && /Only this squad sees this/.test(body) && await page.$('[data-board-settings]') === null, 'a parent of the squad: one line on Home, one tap to the board; nothing to change')
    await h.shot(page, 'family', true)
    await context.close()
  }
  {
    const { context, page } = await h.open(parent, `/teams/leaderboard/${U12}`)
    await sleep(3000)
    check(await page.$('[data-board]') === null && /no leaderboard to show/i.test(await h.text(page)), 'another squad\'s parent at that address sees no board')
    await page.goto(`${h.BASE}/`, { waitUntil: 'networkidle2' })
    await sleep(2500)
    check(await page.$('[data-home-leaderboards]') === null, 'and an under-8 parent\'s Home has no leaderboard line')
    await context.close()
  }
  await h.setSwitch('leaderboards', false)
  {
    const { context, page } = await h.open(owner, `/admin/teams/${U12}`)
    await sleep(3500)
    check(await page.$('[data-team-leaderboard]') === null && !/Golden boot|Leaderboard/i.test(await h.text(page)), 'switch off: nothing on the squad page')
    await context.close()
    const p = await h.open(u12parent, '/')
    await sleep(3000)
    check(await p.page.$('[data-home-leaderboards]') === null, 'and nothing on a parent\'s Home')
    await p.context.close()
  }
} catch (e) {
  h.stopped(e)
} finally {
  await h.finish()
}
