// Run: BASE_URL=http://localhost:3102 node --env-file=.env.local scripts/test-hiro-18-attendance-reasons.mjs
//   (needs the app running). SHOTS=0 skips the screenshots.
//
// hiro item 18 (0601): "Attendance with reasons and staff-only tags,
// per-player history."
//
//   1. The gate: the club's switch `attendance_reasons`. Off, the register is
//      exactly as it was and a card has no attendance section.
//   2. The coach says why beside a mark, and tags it; a reason is from the
//      list; a player must be on the register first. A parent, another club
//      and a stranger write nothing; the table answers no browser.
//   3. The history: the coach reads marks, reasons and tags; a parent reads
//      their OWN child's marks and reasons and never a tag, and nothing of
//      another child's.
//   4. In a browser at 375px: reasons and tags under the register; the card
//      for the coach (with tags) and for the parent (without).
//
// A squad of its own. The demo is left as found.
import { hiro, MARCUS, sleep } from './_hiro.mjs'

const h = await hiro({ item: '18', hold: { attendance_reasons: true } })
const { admin, anon, coach, parent, other, check, head, DEMO_ACADEMY } = h
const detail = async (event, player) => (await admin.from('attendance_details').select('*').eq('event_id', event).eq('player_id', player).maybeSingle()).data

try {
  await h.holdAll()
  const sq = await h.squad('reasons18')
  const [ADA, BEA, CY] = sq.players.map((p) => p.id)
  const E1 = await h.game(sq.id, 'TEST:: reasons18 training', -26 * 60, { type: 'training', opponent: null })
  const E2 = await h.game(sq.id, 'TEST:: reasons18 game', -50 * 60)
  const mark = (event, player, status) => ({ academy_id: DEMO_ACADEMY, event_id: event, player_id: player, status, marked_by: MARCUS })
  const m = await admin.from('event_attendance').insert([mark(E1, ADA, 'absent'), mark(E1, BEA, 'late'), mark(E1, CY, 'present'), mark(E2, ADA, 'present'), mark(E2, BEA, 'absent')])
  if (m.error) throw new Error(m.error.message)

  head('1. The gate: the club\'s switch')
  await h.setSwitch('attendance_reasons', false)
  let r = await coach.client.rpc('attendance_details', { p_event: E1 })
  check(h.refused(r), 'with the switch off the coach has no reasons', r.error?.message)
  r = await coach.client.rpc('set_attendance_detail', { p_event: E1, p_player: ADA, p_reason: 'sick' })
  check(h.refused(r) && !(await detail(E1, ADA)), 'and writes none')
  r = await parent.client.rpc('player_attendance', { p_player: ADA })
  check(!r.error && r.data === null, 'a card has no attendance history')
  await h.setSwitch('attendance_reasons', true)

  head('2. Why, and the staff\'s tags')
  r = await coach.client.rpc('attendance_details', { p_event: E1 })
  check(r.data?.players?.length === 3 && r.data.reasons.includes('sick') && r.data.tags.includes('to follow up'), 'the coach reads the register\'s three marks with the reasons and tags on offer', r.error?.message)
  r = await coach.client.rpc('set_attendance_detail', { p_event: E1, p_player: ADA, p_reason: 'sick', p_reason_note: 'a cold', p_tags: ['To follow up'] })
  let d = await detail(E1, ADA)
  check(!r.error && d?.reason === 'sick' && d.tags?.[0] === 'to follow up' && d.set_by === MARCUS, 'a reason and a tag beside an absence (the tag kept in lower case)', r.error?.message)
  r = await coach.client.rpc('set_attendance_detail', { p_event: E1, p_player: CY, p_reason: null, p_tags: ['no kit'] })
  check(!r.error && (await detail(E1, CY))?.tags?.[0] === 'no kit', 'a tag on somebody who came')
  r = await coach.client.rpc('set_attendance_detail', { p_event: E1, p_player: ADA, p_reason: 'bored' })
  check(r.error?.code === '22023', `a reason is from the list: "${r.error?.message}"`)
  r = await coach.client.rpc('set_attendance_detail', { p_event: E2, p_player: CY, p_reason: 'away' })
  check(r.error?.code === '22023', `a player is marked on the register first: "${r.error?.message}"`)
  r = await coach.client.rpc('set_attendance_detail', { p_event: E1, p_player: ADA, p_reason: 'sick', p_tags: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] })
  check(r.error?.code === '22023', 'six tags on a mark is the most')
  r = await parent.client.rpc('set_attendance_detail', { p_event: E1, p_player: ADA, p_reason: 'away' })
  const r2 = await parent.client.rpc('attendance_details', { p_event: E1 })
  check(h.refused(r) && h.refused(r2) && (await detail(E1, ADA)).reason === 'sick', 'a parent neither writes a reason nor reads the register\'s')
  r = await other.client.rpc('attendance_details', { p_event: E1 })
  check(h.refused(r), 'another club reads nothing')
  r = await anon.rpc('attendance_details', { p_event: E1 })
  check(Boolean(r.error), 'a stranger reads nothing')
  const direct = await coach.client.from('attendance_details').select('event_id')
  const directP = await parent.client.from('attendance_details').select('event_id')
  check((direct.error || direct.data.length === 0) && (directP.error || directP.data.length === 0), 'the table answers no browser, not even the coach\'s')
  const reg = await admin.from('event_attendance').select('status').eq('event_id', E1).eq('player_id', ADA).single()
  check(reg.data.status === 'absent', 'the register\'s own mark is untouched')

  head('3. The history')
  await coach.client.rpc('set_attendance_detail', { p_event: E2, p_player: BEA, p_reason: 'away', p_tags: ['late pick-up'] })
  r = await coach.client.rpc('player_attendance', { p_player: ADA })
  check(r.data?.staff === true && r.data.counts.marked === 2 && r.data.counts.absent === 1 && r.data.counts.pct === 50 && r.data.reasons.sick === 1, 'the coach reads Ada\'s: 2 marked, 1 absent, 50%, sick once', JSON.stringify(r.data?.counts))
  check(r.data?.sessions?.some((s) => s.event_id === E1 && s.reason === 'sick' && s.tags?.[0] === 'to follow up'), 'with the tag')
  r = await parent.client.rpc('player_attendance', { p_player: ADA })
  check(r.data?.staff === false && r.data.sessions.some((s) => s.event_id === E1 && s.reason === 'sick'), 'her parent reads the marks and the reason', r.error?.message)
  check(!JSON.stringify(r.data).includes('follow up') && !r.data.sessions.some((s) => 'tags' in s), 'and never a tag')
  r = await parent.client.rpc('player_attendance', { p_player: BEA })
  check(h.refused(r), 'a parent reads nothing of another child\'s')
  r = await other.client.rpc('player_attendance', { p_player: ADA })
  check(h.refused(r), 'nor does another club')
  r = await anon.rpc('player_attendance', { p_player: ADA })
  check(Boolean(r.error), 'nor a stranger')

  head('4. In a browser at 375px')
  {
    const { context, page } = await h.open(coach, `/calendar/${E1}`)
    await page.waitForSelector('[data-reasons-toggle]', { timeout: 30000 })
    await h.tap(page, '[data-reasons-toggle]')
    await page.waitForSelector(`[data-reason-row="${BEA}"]`, { timeout: 20000 })
    const words = await h.text(page, '[data-attendance-reasons]')
    check(/Ada Probe/.test(words) && /Tags are for the staff only/.test(words), 'under the register: each marked player, and who sees what')
    await page.select(`[data-reason-row="${BEA}"] [data-reason-select]`, 'transport')
    await sleep(1500)
    check((await detail(E1, BEA))?.reason === 'transport', 'choosing a reason saves it')
    await h.tap(page, `[data-reason-row="${BEA}"] [data-tag="left early"]`)
    await sleep(1500)
    check((await detail(E1, BEA))?.tags?.includes('left early'), 'a tap adds a tag')
    check(!(await page.$(`[data-reason-row="${CY}"] [data-reason-select]`)), 'somebody who came has tags, and no "why"')
    check(await h.fits(page), 'fits 375px')
    await page.$eval('[data-attendance-reasons]', (el) => el.scrollIntoView({ block: 'start' }))
    await h.shot(page, 'register-reasons')
    await context.close()
  }
  {
    const { context, page } = await h.open(coach, `/card/${ADA}`)
    await page.waitForSelector('[data-player-attendance]', { timeout: 30000 })
    const words = await h.text(page, '[data-player-attendance]')
    check(/50%/.test(words) && /Sick/.test(words) && /Staff: to follow up/.test(words), 'the card for the coach: the share, the reason, the tag')
    await page.$eval('[data-player-attendance]', (el) => el.scrollIntoView({ block: 'start' }))
    check(await h.fits(page), 'fits 375px')
    await h.shot(page, 'card-coach')
    await context.close()
  }
  {
    const { context, page } = await h.open(parent, `/card/${ADA}`)
    await page.waitForSelector('[data-player-attendance]', { timeout: 30000 })
    const words = await h.text(page, '[data-player-attendance]')
    check(/50%/.test(words) && /Sick/.test(words) && !/follow up|Staff/.test(words), 'the card for her parent: the share and the reason, no tag')
    await page.$eval('[data-player-attendance]', (el) => el.scrollIntoView({ block: 'start' }))
    await h.shot(page, 'card-parent')
    await context.close()
  }
  await h.setSwitch('attendance_reasons', false)
  {
    const { context, page } = await h.open(parent, `/card/${ADA}`)
    await sleep(2000)
    check(!(await page.$('[data-player-attendance]')), 'with the switch off the card has no attendance section')
    await context.close()
  }
} catch (e) {
  h.stopped(e)
} finally {
  await h.finish()
}
