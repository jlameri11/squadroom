// Run: BASE_URL=http://localhost:3102 node --env-file=.env.local scripts/test-hiro-17-chat-rooms.mjs
//   (needs the app running). SHOTS=0 skips the screenshots.
//
// hiro item 17 (0600): "Team chat: players only, parents only, or both. Plus
// coaches-only chat and staff-only notes."
//
//   1. The gate: the club's switch `chat_groups`. Off, the rooms do not exist.
//   2. The squad's coach opens a parents' room and a coaches' room; a parent,
//      another club and a stranger open nothing.
//   3. Who is in each is the squad's own list: the parents' room holds the
//      parents and the coaches and no player's login; the coaches' room the
//      coaches alone. A parent who joins the squad is in the parents' room,
//      and out of it when they leave.
//   4. The players' room is People's supervised chat (0571): refused, with a
//      sentence, while the squad has fewer than two coaches with a current
//      Working With Children Check. (With two it opens, and a parent in it
//      reads and does not write: proved in test-rls 6000, where a second
//      cleared coach can be made and rolled back. The demo has one coach who
//      is not Joey.)
//   5. A closed room keeps its messages and reopens as the same room.
//   6. In a browser at 375px: the card on the squad's page, a room opened by
//      a tap, the room in a parent's chat list.
//
// A squad of its own (Joey's account is in the demo's real squads). The demo
// is left as found.
import { hiro, MARCUS, SAM, OWNER, sleep } from './_hiro.mjs'

const PRIYA = '00000000-0000-0000-0000-0000000000b2'
const h = await hiro({ item: '17', hold: { chat_groups: true } })
const { admin, anon, coach, parent, parent2, other, check, head, DEMO_ACADEMY } = h
const members = async (channel) => ((await admin.from('channel_members').select('profile_id, role').eq('channel_id', channel)).data ?? [])
const room = async (team, audience) => (await admin.from('channels').select('id, name, audience, status, type').eq('team_id', team).eq('type', 'custom').eq('audience', audience).maybeSingle()).data

try {
  await h.holdAll()
  const sq = await h.squad('rooms17')
  const T = sq.id

  head('1. The gate: the club\'s switch')
  await h.setSwitch('chat_groups', false)
  let r = await coach.client.rpc('team_rooms', { p_team: T })
  check(h.refused(r), 'with the switch off the coach is refused the rooms', r.error?.message)
  r = await coach.client.rpc('open_team_room', { p_team: T, p_audience: 'parents' })
  check(h.refused(r) && !(await room(T, 'parents')), 'and opens none')
  await h.setSwitch('chat_groups', true)

  head('2. Who opens a room')
  r = await parent.client.rpc('open_team_room', { p_team: T, p_audience: 'parents' })
  check(h.refused(r), 'a parent of the squad opens nothing', r.error?.message)
  r = await other.client.rpc('team_rooms', { p_team: T })
  check(h.refused(r), 'another club reads nothing')
  r = await anon.rpc('team_rooms', { p_team: T })
  check(Boolean(r.error), 'a stranger reads nothing')
  r = await coach.client.rpc('open_team_room', { p_team: T, p_audience: 'everyone' })
  check(r.error?.code === '22023', 'a room is for parents, players or coaches: anything else is refused', r.error?.message)
  r = await coach.client.rpc('open_team_room', { p_team: T, p_audience: 'parents' })
  const parents = await room(T, 'parents')
  check(!r.error && parents?.id === r.data?.channel_id && parents.status === 'active', `the coach opens the parents' room ("${parents?.name}")`, r.error?.message)
  r = await coach.client.rpc('open_team_room', { p_team: T, p_audience: 'staff' })
  const staff = await room(T, 'staff')
  check(!r.error && staff?.status === 'active', `and the coaches' room ("${staff?.name}")`, r.error?.message)

  head('3. Who is in each: the squad\'s own list')
  let pm = await members(parents.id)
  check(pm.length === 2 && pm.some((m) => m.profile_id === SAM) && pm.some((m) => m.profile_id === MARCUS && m.role === 'host'), 'the parents\' room: the squad\'s parent and its coach (as host)', JSON.stringify(pm))
  check(!pm.some((m) => m.profile_id === OWNER), 'Joey\'s own account is not in it')
  const sm = await members(staff.id)
  check(sm.length === 1 && sm[0].profile_id === MARCUS, 'the coaches\' room: the coach alone', JSON.stringify(sm))
  await admin.from('team_members').insert({ academy_id: DEMO_ACADEMY, team_id: T, profile_id: PRIYA, role: 'parent' })
  pm = await members(parents.id)
  check(pm.some((m) => m.profile_id === PRIYA) && !(await members(staff.id)).some((m) => m.profile_id === PRIYA), 'a parent who joins the squad is in the parents\' room, and not the coaches\'')
  await admin.from('team_members').delete().eq('team_id', T).eq('profile_id', PRIYA)
  check(!(await members(parents.id)).some((m) => m.profile_id === PRIYA), 'and out of it when they leave the squad')
  const said = await parent.client.from('messages').insert({ academy_id: DEMO_ACADEMY, channel_id: parents.id, sender_id: SAM, body: 'TEST:: rooms17 who is driving on Saturday?' }).select('id').single()
  check(!said.error, 'a parent writes in the parents\' room', said.error?.message)
  const seen = await parent2.client.from('messages').select('id').eq('channel_id', parents.id)
  check((seen.data ?? []).length === 0, 'a parent who is not in the squad reads none of it')
  const st = await parent.client.from('messages').select('id').eq('channel_id', staff.id)
  const sw = await parent.client.from('messages').insert({ academy_id: DEMO_ACADEMY, channel_id: staff.id, sender_id: SAM, body: 'TEST:: rooms17 let me in' })
  check((st.data ?? []).length === 0 && Boolean(sw.error), 'a parent neither reads nor writes in the coaches\' room')

  head('4. The players\' room waits for two cleared coaches')
  r = await coach.client.rpc('team_rooms', { p_team: T })
  check(r.data?.cleared_staff === 1 && r.data.rooms.length === 3, `the card is told how many cleared coaches the squad has (${r.data?.cleared_staff})`)
  r = await coach.client.rpc('open_team_room', { p_team: T, p_audience: 'players' })
  check(h.refused(r) && /two staff with a current Working With Children Check/.test(r.error.message) && !(await room(T, 'players')), `refused with a sentence: "${r.error?.message}"`)

  head('5. Closing keeps it; reopening is the same room')
  r = await coach.client.rpc('close_team_room', { p_team: T, p_audience: 'parents' })
  let again = await room(T, 'parents')
  check(!r.error && again.status === 'archived', 'closed: archived, not deleted', r.error?.message)
  r = await parent.client.rpc('close_team_room', { p_team: T, p_audience: 'staff' })
  check(h.refused(r), 'a parent closes nothing')
  r = await coach.client.rpc('open_team_room', { p_team: T, p_audience: 'parents' })
  again = await room(T, 'parents')
  const kept = await admin.from('messages').select('id').eq('channel_id', parents.id)
  check(again.id === parents.id && again.status === 'active' && (kept.data ?? []).length === 1, 'opened again: the same room with its message')

  head('6. In a browser at 375px')
  await coach.client.rpc('close_team_room', { p_team: T, p_audience: 'staff' })
  {
    const { context, page } = await h.open(coach, `/admin/teams/${T}`)
    await page.waitForSelector('[data-team-rooms]', { timeout: 30000 })
    const words = await h.text(page, '[data-team-rooms]')
    check(/Parents only/.test(words) && /Players only/.test(words) && /Coaches only/.test(words), 'the squad\'s page lists the three rooms')
    check(/Needs two coaches on this squad with a current Working With Children Check\. It has 1\./.test(words) && !(await page.$('[data-room="players"] [data-room-open]')), 'the players\' room says what it needs, and has no button')
    await h.tap(page, '[data-room="staff"] [data-room-open]')
    await page.waitForSelector('[data-room="staff"][data-open="true"]', { timeout: 20000 })
    check((await room(T, 'staff'))?.status === 'active', 'a tap opens the coaches\' room')
    check(await h.fits(page), 'fits 375px')
    await page.$eval('[data-team-rooms]', (el) => el.scrollIntoView({ block: 'start' }))
    await h.shot(page, 'rooms-card')
    await context.close()
  }
  {
    const { context, page } = await h.open(parent, '/chat')
    await sleep(1500)
    const words = await h.text(page)
    check(/Parents/.test(words) && /rooms17/.test(words), 'the parents\' room is in a parent\'s chat list')
    check(!/rooms17 · Coaches/.test(words), 'and the coaches\' room is not')
    await h.shot(page, 'parent-chat-list')
    await context.close()
  }
  {
    const { context, page } = await h.open(parent, `/admin/teams/${T}`)
    await sleep(1200)
    check(!(await page.$('[data-team-rooms]')), 'a parent on the squad\'s page has no rooms card')
    await context.close()
  }
} catch (e) {
  h.stopped(e)
} finally {
  await h.finish()
}
