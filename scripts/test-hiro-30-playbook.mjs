// Run: BASE_URL=http://localhost:3102 node --env-file=.env.local scripts/test-hiro-30-playbook.mjs
//   (needs the app running). SHOTS=0 skips the screenshots.
//
// hiro item 30 (0468): "Coaching playbook: formations, set pieces, sessions
// and drills, reused weekly, shared pre-match; a playbook formation loads
// onto the match board."
//
//   1. The gate: the squad's coach, the club's switch AND the team's Coach Pro.
//   2. The library: a formation (a named shape, or free placement with a
//      role on each spot), a set piece (markers and arrows kept as JSON), a
//      drill, a session (drills in order, with a total); a starter set to
//      copy; the club's shared library.
//   3. A session attaches to a training and next week reuses it in one call.
//   4. "Share before the game": families read a copy of what was shared and
//      nothing else of the playbook; a later edit changes nothing they see.
//   5. A playbook formation loads onto the match board through board_setup.
//   6. Private: a parent, another club and a stranger.
//   7. In a browser at 375px.
//
// The demo is left as found.
import { hiro, U8, OWNER, LEO, ZOE, sleep } from './_hiro.mjs'

const TAG = 'TEST:: playbook30'
const h = await hiro({ item: '30', hold: { playbook: true, match_board: true, safety_gates: false, concussion_standdown: false } })
const { admin, anon, coach, parent, other, owner, check, head, DEMO_ACADEMY } = h

const tidy = async () => {
  const { data: evs } = await admin.from('events').select('id').like('title', `${TAG}%`)
  for (const e of evs ?? []) await admin.from('notification_queue').delete().eq('payload->>event_id', e.id)
  await admin.from('events').delete().like('title', `${TAG}%`)
  // Everything the suite put in U8's and the club's library: U8 had no playbook before.
  await admin.from('playbook_items').delete().eq('academy_id', DEMO_ACADEMY).or(`team_id.eq.${U8},name.like.P30 %`)
}
const before = (await admin.from('playbook_items').select('id').eq('academy_id', DEMO_ACADEMY)).data ?? []
if (before.length) { console.log(`  the demo already has ${before.length} playbook items — this suite expects none and will not touch them`); process.exit(1) }
h.tidies.push(tidy)
await tidy()

const makeEvent = async (name, type, daysAhead) => {
  const t0 = Math.floor((Date.now() + daysAhead * 864e5) / 1000) * 1000
  const { data, error } = await admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: U8, type, title: `${TAG} ${name}`, opponent: type === 'match' ? 'Playbook30 FC' : null, venue: 'Test Oval 30', starts_at: new Date(t0).toISOString(), ends_at: new Date(t0 + 3600e3).toISOString(), created_by: OWNER }).select('id').single()
  if (error) throw new Error(error.message)
  return data.id
}
const save = async (who, kind, name, data, extra = {}) => {
  const r = await who.client.rpc('save_playbook_item', { p_team: U8, p_item: null, p_kind: kind, p_name: name, p_data: data, ...extra })
  if (r.error) throw new Error(`save ${name}: ${r.error.message}`)
  return r.data
}
const { data: playerRows } = await admin.from('players').select('id, full_name, preferred_name').eq('team_id', U8).order('full_name')
const firstNames = playerRows.map((p) => p.preferred_name || p.full_name.split(' ')[0])
const others = playerRows.map((p) => p.id).filter((id) => id !== LEO && id !== ZOE)

try {
  await h.holdAll()
  const game = await makeEvent('the game', 'match', 6)
  const tr1 = await makeEvent('training one', 'training', 2)
  const tr2 = await makeEvent('training two', 'training', 9)

  // ------------------------------------------------------------------------
  head('1. The gate')
  await h.setSwitch('playbook', false)
  let r = await coach.client.rpc('playbook', { p_team: U8 })
  check(h.refused(r), 'switch off: the database refuses the playbook')
  await h.setSwitch('playbook', true)
  r = await coach.client.rpc('playbook', { p_team: U8 })
  check(h.refused(r) && /Coach Pro is not on/.test(r.error.message), 'switch on without Coach Pro: "Coach Pro is not on for this team"')
  await h.lend()
  r = await coach.client.rpc('playbook', { p_team: U8 })
  check(!r.error && r.data.items.length === 0 && r.data.format === 7 && r.data.starters.length >= 6, `both on: the squad's coach opens an empty playbook with a starter set for 7 a side (${r.data?.starters?.length} to copy)`, r.error?.message)
  const starters = r.data.starters

  // ------------------------------------------------------------------------
  head('2. The library')
  const named = await save(coach, 'formation', 'P30 Diamond press', { format: 7, formation: '2-3-1', notes: 'P30-NOTE press high' })
  const freeSlots = [{ x: 50, y: 90, role: 'GK' }, { x: 25, y: 70, role: 'LB' }, { x: 75, y: 70, role: 'RB' }, { x: 50, y: 55, role: 'CM' }, { x: 20, y: 35, role: 'LW' }, { x: 80, y: 35, role: 'RW' }, { x: 50, y: 18, role: 'ST' }]
  const free = await save(coach, 'formation', 'P30 Free wide', { format: 7, formation: 'free', slots: freeSlots })
  r = await coach.client.rpc('save_playbook_item', { p_team: U8, p_item: null, p_kind: 'formation', p_name: 'P30 bad', p_data: { format: 7, formation: '4-4-2' } })
  check(named.id && free.data.slots.length === 7 && free.data.slots[6].role === 'ST' && Boolean(r.error) && /does not fit 7 a side/.test(r.error.message), 'a formation is a named shape of the board\'s own, or free placement with a role on each spot; a shape that does not fit the size is refused', r.error?.message)
  const strokes = [{ kind: 'run', points: [[40, 60], [45, 40], [55, 20]] }, { kind: 'pass', points: [[90, 10], [60, 15]] }]
  const piece = await save(coach, 'set_piece', 'P30 Corner short', { markers: [{ id: 'm1', side: 'us', x: 40, y: 60, label: '9' }, { id: 'm2', side: 'them', x: 50, y: 15, label: '' }, { id: 'm3', side: 'ball', x: 90, y: 10, label: '' }], strokes, notes: 'P30-NOTE short then cross' })
  const secret = await save(coach, 'set_piece', 'P30 Secret free kick', { markers: [], strokes: [], notes: 'P30-SECRET never shared' })
  check(JSON.stringify(piece.data.strokes) === JSON.stringify(strokes) && piece.data.markers.length === 3, 'a set piece keeps its markers and its arrows as plain strokes (JSON), exactly as drawn')
  const drillA = await save(coach, 'drill', 'P30 Passing gates', { objective: 'Pass through the gate', minutes: 12, players: '6', equipment: 'cones', points: ['Head up', 'Weight of pass'], diagram: { markers: [{ id: 'm1', side: 'cone', x: 30, y: 30, label: '' }], strokes: [] } })
  const copied = (await coach.client.rpc('copy_playbook_item', { p_team: U8, p_starter: 'drill-keep-away' })).data
  check(drillA.data.minutes === 12 && drillA.data.points.length === 2 && copied?.starter_key === 'drill-keep-away' && copied.data.minutes === 10 && /square/i.test(copied.name), 'a drill has a name, objective, minutes, players, equipment, a diagram and coaching points; one from the starter set is copied in one call')
  const session = await save(coach, 'session', 'P30 Tuesday', { drills: [{ drill: copied.id }, { drill: drillA.id, minutes: 15 }], notes: 'P30-NOTE warm up first' })
  r = await coach.client.rpc('save_playbook_item', { p_team: U8, p_item: null, p_kind: 'session', p_name: 'P30 bad session', p_data: { drills: [{ drill: crypto.randomUUID() }] } })
  check(session.data.drills.length === 2 && Boolean(r.error) && /not in your playbook/.test(r.error.message), 'a session is an ordered list of the playbook\'s own drills')
  // The club's shared library.
  r = await coach.client.rpc('save_playbook_item', { p_team: U8, p_item: null, p_kind: 'formation', p_name: 'P30 club', p_data: { format: 7, formation: '3-2-1' }, p_club: true })
  const coachCannotShare = h.refused(r)
  const club = await save(owner, 'formation', 'P30 Club shape', { format: 7, formation: '3-2-1' }, { p_club: true })
  const seen = (await coach.client.rpc('playbook', { p_team: U8 })).data.items.find((i) => i.id === club.id)
  r = await coach.client.rpc('save_playbook_item', { p_team: U8, p_item: club.id, p_kind: 'formation', p_name: 'P30 Club shape', p_data: { format: 7, formation: '2-3-1' } })
  const cp = await coach.client.rpc('copy_playbook_item', { p_team: U8, p_item: club.id })
  check(coachCannotShare && seen?.club === true && h.refused(r) && !cp.error && cp.data.club === false, "the club's shared library: an owner adds to it, every squad's coach reads it, a coach cannot change it and copies it to make their own", r.error?.message ?? cp.error?.message)
  r = await coach.client.rpc('save_playbook_item', { p_team: U8, p_item: named.id, p_kind: 'formation', p_name: 'P30 Diamond press', p_data: { format: 7, formation: '2-3-1', notes: 'P30-NOTE press high' } })
  const del = await coach.client.rpc('delete_playbook_item', { p_team: U8, p_item: cp.data.id })
  check(!r.error && !del.error, 'an item is edited and deleted by the squad\'s coach', r.error?.message ?? del.error?.message)

  // ------------------------------------------------------------------------
  head('3. A session on a training, reused next week')
  r = await coach.client.rpc('attach_playbook', { p_event: tr1, p_items: [session.id], p_share: false })
  let ep = (await coach.client.rpc('event_playbook', { p_event: tr1 })).data
  const total = ep.items[0]?.data?.drills?.reduce((n, d) => n + (d.minutes ?? 0), 0)
  check(!r.error && ep.items.length === 1 && ep.items[0].data.drills.map((d) => d.name).join('|') === `${copied.name}|P30 Passing gates` && total === 25, `a session plan attaches to a training with its drills written out in order and the total minutes (${total})`, r.error?.message)
  ep = (await coach.client.rpc('event_playbook', { p_event: tr2 })).data
  check(ep.items.length === 0 && ep.previous?.event_id === tr1 && ep.previous.items[0] === session.id, 'next week\'s training offers last week\'s plan')
  r = await coach.client.rpc('attach_playbook', { p_event: tr2, p_items: ep.previous.items, p_share: false })
  check(!r.error && (await coach.client.rpc('event_playbook', { p_event: tr2 })).data.items[0].name === 'P30 Tuesday', 'and reuses it in one call')
  r = await coach.client.rpc('attach_playbook', { p_event: tr1, p_items: [named.id], p_share: false })
  check(Boolean(r.error) && /session or drills/.test(r.error.message), 'a formation is not a training\'s plan')
  const famTraining = (await parent.client.rpc('event_playbook', { p_event: tr1 })).data
  check(famTraining.items.length === 0, 'a family reads nothing of a training\'s plan')
  await coach.client.rpc('attach_playbook', { p_event: tr2, p_items: [], p_share: false })

  // ------------------------------------------------------------------------
  head('4. Share before the game')
  await coach.client.rpc('attach_playbook', { p_event: game, p_items: [named.id, piece.id], p_share: false })
  let fam = (await parent.client.rpc('event_playbook', { p_event: game })).data
  check(fam.items.length === 0, 'kept to the coach: a family reads nothing')
  r = await coach.client.rpc('attach_playbook', { p_event: game, p_items: [named.id, piece.id], p_share: true })
  fam = (await parent.client.rpc('event_playbook', { p_event: game })).data
  const famText = JSON.stringify(fam)
  check(!r.error && r.data.shared && fam.items.length === 2 && fam.items[0].kind === 'formation' && fam.items[1].data.strokes.length === 2 && !('coach' in fam) && !famText.includes('P30-SECRET') && !famText.includes('"id"'.concat(':"', secret.id)), 'shared: the squad\'s families read the formation and the set piece on the game — and nothing else of the playbook', r.error?.message)
  const q = (await admin.from('notification_queue').select('profile_id, title, body, url').eq('payload->>event_id', game).eq('kind', 'game_plan')).data ?? []
  const qText = q.map((n) => `${n.title} ${n.body}`).join(' | ')
  check(q.length > 0 && q.some((n) => n.profile_id === parent.session.user.id) && q.every((n) => n.url === `/calendar/${game}`) && !firstNames.some((f) => new RegExp(`\\b${f}\\b`).test(qText)), `the families are told once (${q.length}); the notification opens the game and names no child`, qText.slice(0, 140))
  await coach.client.rpc('save_playbook_item', { p_team: U8, p_item: named.id, p_kind: 'formation', p_name: 'P30 Diamond press', p_data: { format: 7, formation: '3-2-1', notes: 'P30-EDITED later' } })
  fam = (await parent.client.rpc('event_playbook', { p_event: game })).data
  check(fam.items[0].data.formation === '2-3-1' && !JSON.stringify(fam).includes('P30-EDITED'), 'what was shared is the copy made then: a later edit to the playbook changes nothing a family sees')
  r = await coach.client.rpc('attach_playbook', { p_event: game, p_items: [session.id], p_share: true })
  check(Boolean(r.error) && /formation and set pieces/.test(r.error.message), 'a game\'s plan is a formation and set pieces')

  // ------------------------------------------------------------------------
  head('5. A playbook formation on the match board')
  const on7 = [LEO, ...others.slice(0, 6)]
  r = await coach.client.rpc('board_setup', { p_event: game, p_setup: { format: 7, formation: '3-2-1', lineup: { on: on7.map((p, slot) => ({ p, slot })), bench: [] } } })
  if (r.error) throw new Error(`board_setup: ${r.error.message}`)
  r = await coach.client.rpc('board_setup', { p_event: game, p_setup: { formation: '2-3-1' } })
  let mb = (await coach.client.rpc('match_board', { p_event: game })).data
  check(!r.error && mb.setup.formation === '2-3-1' && mb.setup.lineup.on.length === 7, "a named playbook shape loads through board_setup(event, { formation: 'a-b-c' }) and the side stays", r.error?.message)
  r = await coach.client.rpc('board_setup', { p_event: game, p_setup: { formation: 'free', lineup: { on: on7.map((p, slot) => ({ p, slot, x: freeSlots[slot].x, y: freeSlots[slot].y })), bench: [] } } })
  mb = (await coach.client.rpc('match_board', { p_event: game })).data
  check(!r.error && mb.setup.formation === 'free' && mb.setup.lineup.on[6].x === 50 && mb.setup.lineup.on[6].y === 18, "free placement loads with x/y on each placed player", r.error?.message)
  await admin.from('match_boards').delete().eq('event_id', game)

  // ------------------------------------------------------------------------
  head('6. Private')
  const doors = []
  for (const [who, c] of [['a parent', parent.client], ['another club', other.client], ['a stranger', anon]]) {
    const a = await c.rpc('playbook', { p_team: U8 })
    const b = await c.rpc('save_playbook_item', { p_team: U8, p_item: named.id, p_kind: 'formation', p_name: 'x', p_data: { format: 7, formation: '2-3-1' } })
    const d = await c.rpc('delete_playbook_item', { p_team: U8, p_item: named.id })
    const e = await c.rpc('attach_playbook', { p_event: game, p_items: [named.id], p_share: true })
    const t1 = await c.from('playbook_items').select('id').limit(1)
    const t2 = await c.from('event_playbook').select('id').limit(1)
    doors.push(`${who}: ${[a, b, d, e].every((x) => Boolean(x.error)) && h.refusedOrEmpty(t1) && h.refusedOrEmpty(t2)}`)
  }
  const out = await other.client.rpc('event_playbook', { p_event: game })
  const none = await anon.rpc('event_playbook', { p_event: game })
  check(doors.every((d) => d.endsWith('true')) && Boolean(out.error) && Boolean(none.error), 'a parent, another club and a stranger open no playbook, change nothing and read neither table; another club and a stranger read no shared plan either', doors.join('; '))

  // ------------------------------------------------------------------------
  head('7. In a browser, 375 × 812')
  {
    const { context, page } = await h.open(coach, `/admin/teams/${U8}`)
    await page.waitForSelector('[data-playbook-entry]', { timeout: 30000 })
    await h.tap(page, '[data-playbook-entry]')
    await page.waitForSelector('[data-playbook]', { timeout: 30000 })
    await sleep(500)
    const first = await h.text(page, '[data-playbook]')
    check(/P30 Diamond press/.test(first) && /P30 Free wide/.test(first) && /the club’s/.test(first) && /Starter set/i.test(first), 'the playbook opens on the squad\'s formations, the club\'s marked, with the starter set below')
    check(await h.fits(page), 'no sideways scroll at 375px')
    await h.shot(page, 'playbook', true)
    // A starter copied in one tap.
    await h.tap(page, '[data-copy-starter="formation-solid"]')
    await page.waitForFunction(() => !document.querySelector('[data-copy-starter="formation-solid"]'), { timeout: 15000 })
    check(/Three at the back \(3-2-1\)/.test(await h.text(page, '[data-playbook] ul')), 'Copy puts a starter in the squad\'s own list')
    // A free formation: drag a spot.
    await h.tap(page, `[data-item="${free.id}"]`)
    await page.waitForSelector('[data-playbook-editor="formation"] [data-formation-view="free"]')
    await sleep(300)
    const box = await (await page.$('[data-formation-view="free"] svg')).boundingBox()
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.18)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.25, { steps: 5 })
    await page.mouse.up()
    await sleep(200)
    await page.$eval('[data-slot-role]', (el) => el.scrollIntoView({ block: 'center' }))
    await h.shot(page, 'formation-free')
    await h.tap(page, '[data-save-item]')
    await page.waitForFunction(() => !document.querySelector('[data-playbook-editor]'), { timeout: 15000 })
    const moved = (await admin.from('playbook_items').select('data').eq('id', free.id).single()).data.data.slots[6]
    check(Math.abs(moved.x - 60) < 4 && Math.abs(moved.y - 25) < 4, `free placement: a spot dragged on the pitch is where it is kept (${moved.x}, ${moved.y})`)
    // A new set piece: a player, then an arrow drawn by drag.
    await h.tap(page, '[data-playbook-tab="set_piece"]')
    await sleep(200)
    await h.tap(page, '[data-new-item]')
    await page.waitForSelector('[data-playbook-editor="set_piece"]')
    await h.type(page, '[data-item-name-input]', 'P30 Drawn here')
    await h.tap(page, '[data-add-marker="us"]')
    await h.tap(page, '[data-tool="run"]')
    await page.$eval('[data-diagram="edit"] svg', (el) => el.scrollIntoView({ block: 'center' }))
    await sleep(200)
    const d = await (await page.$('[data-diagram="edit"] svg')).boundingBox()
    await page.mouse.move(d.x + d.width * 0.3, d.y + d.height * 0.6)
    await page.mouse.down()
    for (let i = 1; i <= 8; i++) await page.mouse.move(d.x + d.width * (0.3 + i * 0.04), d.y + d.height * (0.6 - i * 0.05))
    await page.mouse.up()
    await sleep(200)
    check((await page.$$('[data-diagram="edit"] [data-stroke="run"]')).length === 1 && (await page.$$('[data-diagram="edit"] [data-marker="us"]')).length === 1, 'a set piece: a player added, and an arrow drawn by dragging on the pitch')
    await h.shot(page, 'set-piece-editor', true)
    await h.tap(page, '[data-save-item]')
    await page.waitForFunction(() => !document.querySelector('[data-playbook-editor]'), { timeout: 15000 })
    const drawn = (await admin.from('playbook_items').select('data').eq('name', 'P30 Drawn here').single()).data.data
    check(drawn.strokes.length === 1 && drawn.strokes[0].kind === 'run' && drawn.strokes[0].points.length >= 3 && drawn.markers.length === 1, `and it is kept: one stroke of ${drawn.strokes[0].points.length} points`)
    // Drills and sessions.
    await h.tap(page, '[data-playbook-tab="drill"]')
    await sleep(200)
    await h.tap(page, `[data-item="${drillA.id}"]`)
    await page.waitForSelector('[data-playbook-editor="drill"]')
    await h.shot(page, 'drill', true)
    await page.keyboard.press('Escape')
    await h.tap(page, '[data-playbook-tab="session"]')
    await sleep(200)
    await h.tap(page, `[data-item="${session.id}"]`)
    await page.waitForSelector('[data-playbook-editor="session"]')
    check(/Total: 25 minutes/.test(await h.text(page, '[data-session-total]')), 'a session lists its drills in order with the total: 25 minutes')
    await h.shot(page, 'session')
    await context.close()
  }
  // Share before the game, in three taps.
  await coach.client.rpc('attach_playbook', { p_event: game, p_items: [], p_share: false })
  await admin.from('notification_queue').delete().eq('payload->>event_id', game)
  {
    const { context, page } = await h.open(coach, `/calendar/${game}`)
    await page.waitForSelector('[data-game-plan="coach"] [data-open-plan]', { timeout: 30000 })
    let taps = 0
    await h.tap(page, '[data-open-plan]'); taps++
    await page.waitForSelector(`[data-plan-picker] [data-pick="${named.id}"]`)
    await h.tap(page, `[data-pick="${named.id}"]`); taps++
    await h.tap(page, `[data-pick="${piece.id}"]`)
    await sleep(200)
    await h.shot(page, 'share-sheet', true)
    await h.tap(page, '[data-share-plan]'); taps++
    await page.waitForSelector('[data-plan-state]', { timeout: 15000 })
    check(/Shared with the squad/.test(await h.text(page, '[data-plan-state]')) && taps === 3, `from the game to shared in ${taps} taps for a formation (Share before the game, the formation, Share with the squad)`)
    await context.close()
  }
  {
    const { context, page } = await h.open(parent, `/calendar/${game}`)
    await page.waitForSelector('[data-game-plan="family"]', { timeout: 30000 })
    const body = await h.text(page, '[data-game-plan="family"]')
    check(/The plan for this game/i.test(body) && /P30 Diamond press/.test(body) && /P30 Corner short/.test(body) && /Shared by the coach/.test(body) && !/P30 Secret/.test(await h.text(page)) && await page.$('[data-diagram="edit"]') === null && await page.$('[data-change-plan]') === null, 'a parent sees a read-only card on the game: the formation and the set piece, and nothing to edit')
    await page.$eval('[data-game-plan="family"]', (el) => el.scrollIntoView({ block: 'start' }))
    await page.evaluate(() => window.scrollBy(0, -72))
    await h.shot(page, 'family-card', true)
    await page.goto(`${h.BASE}/admin/teams/${U8}/playbook`, { waitUntil: 'networkidle2' })
    await sleep(2500)
    check(await page.$('[data-playbook]') === null && !/P30 /.test(await h.text(page)), "the playbook's address shows a parent nothing of it")
    await context.close()
  }
  // The board: load a playbook formation.
  {
    const { context, page } = await h.open(coach, `/calendar/${game}/board`)
    await page.waitForSelector('[data-match-board]', { timeout: 30000 })
    await sleep(600)
    await h.tap(page, '[data-strip="shape"], [data-mark="shape"], [data-board-strip="shape"]').catch(() => {})
    const opened = await page.waitForSelector('[data-board-sheet="shape"]', { timeout: 5000 }).then(() => true, () => false)
    if (!opened) throw new Error('could not open the board\'s Shape sheet')
    await page.waitForSelector(`[data-playbook-shape="${free.id}"]`, { timeout: 15000 })
    await h.shot(page, 'board-shapes')
    await h.tap(page, `[data-playbook-shape="${free.id}"]`)
    await sleep(1500)
    const b = (await admin.from('match_boards').select('format, formation').eq('event_id', game).maybeSingle()).data
    check(b?.formation === 'free' && b.format === 7, 'on the match board\'s Shape sheet "From your playbook" loads the formation in one tap', JSON.stringify(b))
    await context.close()
  }
  // A training: last week's plan in one tap.
  {
    const { context, page } = await h.open(coach, `/calendar/${tr2}`)
    await page.waitForSelector('[data-reuse-last]', { timeout: 30000 })
    check(/Use last week’s: P30 Tuesday/.test(await h.text(page, '[data-reuse-last]')), 'next week\'s training shows "Use last week\'s: P30 Tuesday"')
    await h.tap(page, '[data-reuse-last]')
    await page.waitForSelector('[data-plan-item="session"]', { timeout: 15000 })
    check(/P30 Tuesday · 25 minutes/.test(await h.text(page, '[data-plan-item="session"]')), 'one tap attaches it: the session with its total')
    await page.$eval('[data-game-plan="coach"]', (el) => el.scrollIntoView({ block: 'start' }))
    await page.evaluate(() => window.scrollBy(0, -72))
    await h.shot(page, 'training-plan')
    await context.close()
  }
  await h.unlend()
  {
    const { context, page } = await h.open(coach, `/admin/teams/${U8}`)
    await page.waitForSelector('[data-coach-pro-lock="Playbook"]', { timeout: 30000 })
    check(/The playbook is part of Coach Pro/.test(await h.text(page, '[data-coach-pro-lock="Playbook"]')) && await page.$('[data-playbook-entry]') === null, 'switch on without Coach Pro: the one-line lock in its place')
    await h.shot(page, 'lock')
    await context.close()
  }
  {
    const { context, page } = await h.open(parent, `/calendar/${game}`)
    await page.waitForSelector('[role="tablist"]', { timeout: 30000 })
    await sleep(2000)
    check(await page.$('[data-game-plan]') === null && await page.$('[data-coach-pro-lock]') === null, 'without Coach Pro a family sees no plan and no lock')
    await context.close()
  }
  await h.setSwitch('playbook', false)
  {
    const { context, page } = await h.open(coach, `/admin/teams/${U8}`)
    await sleep(3000)
    check(await page.$('[data-playbook-entry]') === null && await page.$('[data-coach-pro-lock="Playbook"]') === null && !/Playbook/i.test(await h.text(page)), 'switch off: nothing on the squad page')
    await page.goto(`${h.BASE}/calendar/${game}`, { waitUntil: 'networkidle2' })
    await sleep(2000)
    check(await page.$('[data-game-plan]') === null && !/Game plan/i.test(await h.text(page)), 'and nothing on the game')
    await context.close()
  }
} catch (e) {
  h.stopped(e)
} finally {
  await h.finish()
}
