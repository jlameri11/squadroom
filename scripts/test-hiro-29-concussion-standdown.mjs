// Run: BASE_URL=http://localhost:3102 node --env-file=.env.local scripts/test-hiro-29-concussion-standdown.mjs
//   (needs the app running). SHOTS=0 skips the screenshots.
//
// hiro item 29 (0465): "Concussion stand-down: can't be selected until the
// return date."
//
//   1. The gate: the club's switch AND the team's Coach Pro; without them a
//      concussion is exactly as before.
//   2. A head knock starts a stand-down: the club's number of days (21 by
//      default, the club's to change) from the day it happened.
//   3. Until the return date AND the club's clearance the player cannot be
//      selected: the planner, the team sheet, the board's set-up, a
//      substitute coming on. Cleared early is still out; a game after the
//      date, once cleared, is not.
//   4. The return steps, ticked by the club in order.
//   5. Who is told (the family, the coaches; the day before the return
//      date) and that no notification names a child.
//   6. Private: staff and the child's own family; nobody else.
//   7. In a browser at 375px: the child's card for the family, the squad's
//      list for the coach, the board leaving the player out, the lock.
//
// The demo is left as found.
import { hiro, U8, OWNER, ZOE, LEO, sleep } from './_hiro.mjs'

const TAG = 'TEST:: standdown29'
const h = await hiro({ item: '29', hold: { concussion_standdown: true, safety_gates: false, match_board: true, lineup_planner: true } })
const { admin, anon, coach, parent, parent2, other, owner, check, head, DEMO_ACADEMY } = h

const daysWas = (await admin.from('academies').select('standdown_days').eq('id', DEMO_ACADEMY).single()).data?.standdown_days ?? 21
const logWas = new Set(((await admin.from('activity_log').select('id').eq('academy_id', DEMO_ACADEMY).like('action', 'standdown.%')).data ?? []).map((l) => l.id))
const tidy = async () => {
  const { data: cs } = await admin.from('player_concussions').select('id').eq('academy_id', DEMO_ACADEMY).eq('note', TAG)
  for (const c of cs ?? []) await admin.from('notification_queue').delete().eq('payload->>concussion_id', c.id)
  await admin.from('player_concussions').delete().eq('academy_id', DEMO_ACADEMY).eq('note', TAG)
  const { data: evs } = await admin.from('events').select('id').like('title', `${TAG}%`)
  for (const e of evs ?? []) {
    await admin.from('messages').delete().eq('event_id', e.id)
    await admin.from('notification_queue').delete().eq('payload->>event_id', e.id)
  }
  await admin.from('events').delete().like('title', `${TAG}%`)
  await admin.from('academies').update({ standdown_days: daysWas }).eq('id', DEMO_ACADEMY)
  const { data: log } = await admin.from('activity_log').select('id').eq('academy_id', DEMO_ACADEMY).like('action', 'standdown.%')
  const mine = (log ?? []).map((l) => l.id).filter((id) => !logWas.has(id))
  if (mine.length) await admin.from('activity_log').delete().in('id', mine)
}
h.tidies.push(tidy)
await tidy()

const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney' }).format(new Date())
const plus = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const nice = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })
const makeGame = async (name, daysAhead) => {
  const t0 = Math.floor((Date.now() + daysAhead * 864e5) / 1000) * 1000
  const { data, error } = await admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: U8, type: 'match', title: `${TAG} ${name}`, opponent: 'Standdown29 FC', venue: 'Test Oval 29', starts_at: new Date(t0).toISOString(), ends_at: new Date(t0 + 3600e3).toISOString(), created_by: OWNER }).select('id').single()
  if (error) throw new Error(error.message)
  return data.id
}
const { data: playerRows } = await admin.from('players').select('id, full_name, preferred_name').eq('team_id', U8).order('full_name')
const firstNames = playerRows.map((p) => p.preferred_name || p.full_name.split(' ')[0])
const others = playerRows.map((p) => p.id).filter((id) => id !== LEO && id !== ZOE)
const namesNoChild = (t) => !firstNames.some((f) => new RegExp(`\\b${f}\\b`).test(t))
const standdownOf = async (c) => (await admin.from('concussion_standdowns').select('*').eq('concussion_id', c).maybeSingle()).data

try {
  await h.holdAll()
  const soon = await makeGame('next week', 6)
  const later = await makeGame('after the date', 40)

  // ------------------------------------------------------------------------
  head('1. The gate')
  await h.setSwitch('concussion_standdown', false)
  let r = await owner.client.rpc('record_concussion', { p_player: others[0], p_occurred_on: today, p_note: TAG })
  if (r.error) throw new Error(`record_concussion: ${r.error.message}`)
  const cOff = r.data
  r = await coach.client.rpc('set_lineup', { p_event: soon, p_players: [{ player_id: others[0], role: 'starting' }], p_formation: null })
  const t0 = await coach.client.rpc('team_standdowns', { p_team: U8 })
  check(!(await standdownOf(cOff)) && !r.error && h.refused(t0), 'switch off: a recorded concussion starts no stand-down, the free team sheet checks nothing (as before), and the database refuses the list', r.error?.message)
  await admin.from('event_lineups').delete().eq('event_id', soon)
  await admin.from('player_concussions').delete().eq('id', cOff)
  await h.setSwitch('concussion_standdown', true)
  r = await owner.client.rpc('record_concussion', { p_player: others[0], p_occurred_on: today, p_note: TAG })
  const cNoPro = r.data
  const t1 = await coach.client.rpc('team_standdowns', { p_team: U8 })
  check(!(await standdownOf(cNoPro)) && h.refused(t1) && /Coach Pro is not on/.test(t1.error.message), 'switch on without Coach Pro: still none ("Coach Pro is not on for this team")')
  await admin.from('player_concussions').delete().eq('id', cNoPro)
  await h.lend()

  // ------------------------------------------------------------------------
  head('2. A head knock starts the stand-down')
  r = await owner.client.rpc('record_concussion', { p_player: ZOE, p_occurred_on: today, p_note: TAG })
  if (r.error) throw new Error(`record_concussion: ${r.error.message}`)
  const c = r.data
  let sd = await standdownOf(c)
  check(sd?.days === 21 && sd.return_on === plus(today, 21), `the default is 21 days from the day of the head knock: return ${sd?.return_on}`, JSON.stringify(sd))
  r = await coach.client.rpc('set_standdown_days', { p_academy: DEMO_ACADEMY, p_days: 28 })
  const coachRefused = h.refused(r)
  r = await owner.client.rpc('set_standdown_days', { p_academy: DEMO_ACADEMY, p_days: 28 })
  const set28 = !r.error
  r = await owner.client.rpc('record_concussion', { p_player: others[1], p_occurred_on: plus(today, -3), p_note: TAG })
  const c28 = r.data
  const sd28 = await standdownOf(c28)
  check(coachRefused && set28 && sd28?.days === 28 && sd28.return_on === plus(today, 25) && (await standdownOf(c)).days === 21, "the length is the club's own number: an owner sets 28 (a coach may not), the next head knock runs 28 days from when it happened, the one already running keeps its date")
  r = await owner.client.rpc('set_standdown_days', { p_academy: DEMO_ACADEMY, p_days: 3 })
  check(Boolean(r.error) && /7 to 120/.test(r.error.message), 'a length outside 7 to 120 days is refused')
  await owner.client.rpc('set_standdown_days', { p_academy: DEMO_ACADEMY, p_days: 21 })

  // ------------------------------------------------------------------------
  head('3. Cannot be selected until the return date AND the clearance')
  const pl = (await coach.client.rpc('lineup_planner', { p_event: soon })).data
  const st = pl?.players?.find((p) => p.id === ZOE)?.status
  check(st?.head?.until === sd.return_on && new RegExp(`Zoe is standing down until ${nice(sd.return_on).replace(/ /g, ' ')}`).test(st?.refusal ?? ''), `the planner reads "standing down until ${nice(sd.return_on)}"`, JSON.stringify(st))
  const tries = {
    planner: await coach.client.rpc('save_lineup_plan', { p_event: soon, p_plan: null, p_data: { format: 7, formation: '2-3-1', lineup: { on: [{ p: ZOE, slot: 0 }], bench: [] } } }),
    sheetStart: await coach.client.rpc('set_lineup', { p_event: soon, p_players: [{ player_id: ZOE, role: 'starting' }], p_formation: null }),
    sheetBench: await coach.client.rpc('set_lineup', { p_event: soon, p_players: [{ player_id: ZOE, role: 'bench' }], p_formation: null }),
    boardOn: await coach.client.rpc('board_setup', { p_event: soon, p_setup: { format: 7, formation: '2-3-1', lineup: { on: [{ p: ZOE, slot: 0 }], bench: [] } } }),
    boardBench: await coach.client.rpc('board_setup', { p_event: soon, p_setup: { format: 7, formation: '2-3-1', lineup: { on: [], bench: [ZOE] } } }),
  }
  const allRefused = Object.entries(tries).filter(([, x]) => !(x.error && /standing down until/.test(x.error.message))).map(([k, x]) => `${k}: ${x.error?.message ?? 'accepted'}`)
  check(allRefused.length === 0, 'refused by name in the planner, on the team sheet (starting or bench) and in the board\'s set-up (on the pitch or the bench)', allRefused.join('; '))
  r = await coach.client.rpc('set_lineup', { p_event: soon, p_players: [{ player_id: LEO, role: 'starting' }, { player_id: ZOE, role: 'out' }], p_formation: null })
  check(!r.error, 'she may still be listed as not playing', r.error?.message)
  await admin.from('event_lineups').delete().eq('event_id', soon)
  // A substitute coming on, in a game under way.
  const live = await makeGame('under way', 0)
  await admin.from('events').update({ starts_at: new Date(Date.now() - 20 * 60e3).toISOString(), ends_at: new Date(Date.now() + 40 * 60e3).toISOString() }).eq('id', live)
  r = await coach.client.rpc('board_setup', { p_event: live, p_setup: { format: 7, formation: '2-3-1', lineup: { on: [LEO, ...others.slice(2, 8)].map((p, slot) => ({ p, slot })), bench: [others[8]] } } })
  if (r.error) throw new Error(`board_setup: ${r.error.message}`)
  r = await coach.client.rpc('board_event', { p_event: live, p_client_id: crypto.randomUUID(), p_kind: 'kick_off', p_at: new Date(Date.now() - 19 * 60e3).toISOString() })
  if (r.error) throw new Error(`kick_off: ${r.error.message}`)
  r = await coach.client.rpc('board_event', { p_event: live, p_client_id: crypto.randomUUID(), p_kind: 'sub', p_at: new Date(Date.now() - 5 * 60e3).toISOString(), p_detail: { on: ZOE, off: LEO } })
  const subOk = await coach.client.rpc('board_event', { p_event: live, p_client_id: crypto.randomUUID(), p_kind: 'sub', p_at: new Date(Date.now() - 4 * 60e3).toISOString(), p_detail: { on: others[8], off: LEO } })
  check(Boolean(r.error) && /standing down until/.test(r.error.message) && !subOk.error, 'a substitution that brings her on is refused; another substitute comes on as usual', r.error?.message ?? subOk.error?.message)
  const mb = (await coach.client.rpc('match_board', { p_event: soon })).data
  check(new RegExp(`^Stand-down until ${nice(sd.return_on)}$`).test(mb?.players?.find((p) => p.id === ZOE)?.standdown ?? '') && mb.players.find((p) => p.id === LEO).standdown == null, 'the board is told who is standing down, so its default bench and "Fill the pitch" leave her out')
  // Cleared early: still out until the date. After the date: in.
  await admin.from('player_concussions').update({ status: 'cleared', cleared_at: new Date().toISOString(), cleared_by: OWNER }).eq('id', c)
  const early = await coach.client.rpc('set_lineup', { p_event: soon, p_players: [{ player_id: ZOE, role: 'starting' }], p_formation: null })
  const after = await coach.client.rpc('set_lineup', { p_event: later, p_players: [{ player_id: ZOE, role: 'starting' }], p_formation: null })
  check(Boolean(early.error) && /standing down until/.test(early.error.message) && !/medical clearance/.test(early.error.message) && !after.error, 'the club accepting a clearance early does not bring the date forward; a game after the return date is open again', early.error?.message ?? after.error?.message)
  await admin.from('event_lineups').delete().eq('event_id', later)
  await admin.from('player_concussions').update({ status: 'active', cleared_at: null, cleared_by: null }).eq('id', c)
  const notCleared = await coach.client.rpc('set_lineup', { p_event: later, p_players: [{ player_id: ZOE, role: 'starting' }], p_formation: null })
  check(Boolean(notCleared.error) && /until the club accepts a medical clearance/.test(notCleared.error.message), 'and past the date with no clearance she is still out: "until the club accepts a medical clearance"', notCleared.error?.message)

  // ------------------------------------------------------------------------
  head('4. The return steps')
  r = await coach.client.rpc('tick_standdown_step', { p_concussion: c, p_step: 'light' })
  const order = Boolean(r.error) && /in order/.test(r.error.message)
  r = await coach.client.rpc('tick_standdown_step', { p_concussion: c, p_step: 'rest' })
  const r2 = await coach.client.rpc('tick_standdown_step', { p_concussion: c, p_step: 'light' })
  const r3 = await coach.client.rpc('tick_standdown_step', { p_concussion: c, p_step: 'cleared' })
  check(order && !r.error && !r2.error && r2.data.steps.filter((s) => s.done_at).map((s) => s.key).join() === 'rest,light' && Boolean(r3.error), 'the club ticks rest → light activity → training without contact → full training in order; "cleared" is the club accepting the clearance, never a tick', r.error?.message ?? r2.error?.message)
  r = await parent.client.rpc('tick_standdown_step', { p_concussion: c, p_step: 'no_contact' })
  check(h.refused(r), 'a parent cannot tick a step')
  r = await coach.client.rpc('tick_standdown_step', { p_concussion: c, p_step: 'rest', p_done: false })
  check(!r.error && r.data.steps.every((s) => !s.done_at), 'unticking a step takes the later ones with it')
  await coach.client.rpc('tick_standdown_step', { p_concussion: c, p_step: 'rest' })

  // ------------------------------------------------------------------------
  head('5. Who is told')
  let q = (await admin.from('notification_queue').select('profile_id, kind, title, body, url').eq('payload->>concussion_id', c)).data ?? []
  const fam = q.filter((n) => n.url === `/card/${ZOE}`)
  const staff = q.filter((n) => n.url === `/admin/teams/${U8}`)
  const words = q.map((n) => `${n.title} ${n.body}`).join(' | ')
  check(fam.length >= 1 && fam.some((n) => n.profile_id === parent.session.user.id) && staff.some((n) => n.profile_id === coach.session.user.id) && q.every((n) => n.kind === 'standdown_started') && namesNoChild(words) && words.includes(nice(sd.return_on)),
    `when it starts: her family (${fam.length}) and the squad's coach (${staff.length}) are told the date; no child is named`, words.slice(0, 200))
  // The day before the return date.
  await admin.from('concussion_standdowns').update({ return_on: plus(today, 1) }).eq('concussion_id', c)
  r = await admin.rpc('queue_standdown_reminders')
  const again = await admin.rpc('queue_standdown_reminders')
  q = (await admin.from('notification_queue').select('profile_id, kind, title, body, url').eq('payload->>concussion_id', c).eq('kind', 'standdown_return')).data ?? []
  const rw = q.map((n) => `${n.title} ${n.body}`).join(' | ')
  check(!r.error && r.data >= 2 && again.data === 0 && q.some((n) => n.profile_id === parent.session.user.id) && q.some((n) => n.profile_id === coach.session.user.id) && namesNoChild(rw) && /return date is tomorrow/.test(rw),
    `the day before the return date the family and the coach are reminded once (${q.length}); no child is named`, r.error?.message ?? rw.slice(0, 200))
  const asCoach = await coach.client.rpc('queue_standdown_reminders')
  check(Boolean(asCoach.error), 'nobody signed in can run the reminder sweep')
  await admin.from('concussion_standdowns').update({ return_on: sd.return_on, reminded_on: null }).eq('concussion_id', c)

  // ------------------------------------------------------------------------
  head('6. Private')
  const mine = (await parent.client.rpc('player_standdown', { p_player: ZOE }))
  check(!mine.error && mine.data?.return_on === sd.return_on && mine.data.can_tick === false && mine.data.steps.length === 5, "her own family reads the date and the steps")
  const doors = []
  for (const [who, cl] of [['another family', parent2.client], ['another club', other.client], ['a stranger', anon]]) {
    const a = await cl.rpc('player_standdown', { p_player: ZOE })
    const b = await cl.from('concussion_standdowns').select('concussion_id').eq('concussion_id', c)
    const d = await cl.rpc('team_standdowns', { p_team: U8 })
    const e = await cl.rpc('set_standdown_return', { p_concussion: c, p_return_on: plus(today, 2) })
    doors.push(`${who}: ${Boolean(a.error) && h.refusedOrEmpty(b) && Boolean(d.error) && Boolean(e.error)}`)
  }
  check(doors.every((d) => d.endsWith('true')), 'another family, another club and a stranger read no stand-down and change none', doors.join('; '))
  const sheetOther = (await parent2.client.rpc('event_lineup', { p_event: soon })).data
  check(!JSON.stringify(sheetOther ?? {}).includes('tand-down'), 'to other families nothing about a stand-down is on the game')
  r = await coach.client.rpc('set_standdown_return', { p_concussion: c, p_return_on: plus(today, 30) })
  check(!r.error && (await standdownOf(c)).return_on === plus(today, 30), 'the club can move one player\'s return date', r.error?.message)
  await coach.client.rpc('set_standdown_return', { p_concussion: c, p_return_on: sd.return_on })

  // ------------------------------------------------------------------------
  head('7. In a browser, 375 × 812')
  {
    const { context, page } = await h.open(parent, `/card/${ZOE}`)
    await page.waitForSelector('[data-standdown-card]', { timeout: 30000 })
    const body = await h.text(page, '[data-standdown-card]')
    check(new RegExp(`Stand-down until ${nice(sd.return_on)}`).test(body) && /Rest/.test(body) && /Light activity/.test(body) && /Training without contact/.test(body) && /Full training/.test(body) && /Cleared by the club/.test(body), "on her card the family sees \"Stand-down until <date>\" and the five steps")
    check(/not medical advice/.test(body) && /at least 14 days symptom-free/.test(body) && /Check your association’s policy/.test(body), 'with the words: the club\'s own setting, not medical advice, the 14-day guidance, "check your association\'s policy"')
    check(await page.$('[data-tick-step]') === null, 'and no step is a button for a parent')
    check(await h.fits(page), 'no sideways scroll at 375px')
    await h.shot(page, 'card-family', true)
    await context.close()
  }
  {
    const { context, page } = await h.open(parent2, `/card/${ZOE}`)
    await sleep(2500)
    check(await page.$('[data-standdown-card]') === null && !/Stand-down/i.test(await h.text(page)), "another family opening her card's address sees no stand-down")
    await context.close()
  }
  {
    const { context, page } = await h.open(coach, `/admin/teams/${U8}`)
    await page.waitForSelector('[data-team-standdowns]', { timeout: 30000 })
    const body = await h.text(page, '[data-team-standdowns]')
    check(/2 players/i.test(body) && new RegExp(`Stand-down until ${nice(sd.return_on)}`).test(body) && /Stand-down length: 21 days/.test(body), "the coach's squad page lists who is standing down, each with a date, and the club's length")
    await h.tap(page, `[data-standdown-row="${ZOE}"] [data-tick-step="light"]`)
    await page.waitForSelector(`[data-standdown-row="${ZOE}"] [data-step="light"][data-done]`, { timeout: 15000 })
    check((await standdownOf(c)).steps.light != null, 'one tap ticks the next step')
    check(await page.$('[data-edit-days]') === null, 'a coach who is not an owner or admin is not offered "Change" on the length')
    await h.shot(page, 'squad-list', false)
    await page.$eval('[data-team-standdowns]', (el) => el.scrollIntoView({ block: 'start' }))
    await page.evaluate(() => window.scrollBy(0, -72))
    await h.shot(page, 'squad-list-top')
    await context.close()
  }
  {
    const { context, page } = await h.open(coach, `/calendar/${soon}/board`)
    await page.waitForSelector('[data-match-board]', { timeout: 30000 })
    await sleep(800)
    const benched = await page.$$eval('[data-chip][data-where="bench"]', (els) => els.map((e) => e.getAttribute('data-chip')))
    check(benched.length > 0 && !benched.includes(ZOE) && benched.includes(LEO), 'the board\'s default bench leaves her out')
    await h.tap(page, '[data-auto-fill]')
    await sleep(1500)
    const saved = (await admin.from('match_boards').select('lineup').eq('event_id', soon).maybeSingle()).data
    const all = [...(saved?.lineup?.on ?? []).map((o) => o.p), ...(saved?.lineup?.bench ?? [])]
    check(all.length > 0 && !all.includes(ZOE) && await page.$('[data-board-error]') === null, '"Fill the pitch" saves a side without her and the database does not refuse it', JSON.stringify(saved?.lineup).slice(0, 120))
    await context.close()
  }
  {
    const { context, page } = await h.open(coach, `/calendar/${soon}/planner`)
    await page.waitForSelector('[data-planner]', { timeout: 30000 })
    await sleep(600)
    check(new RegExp(`Stand-down until ${nice(sd.return_on)}`).test(await h.text(page, `[data-out-row="${ZOE}"]`)), 'the planner marks her "Stand-down until <date>", privately')
    await h.shot(page, 'planner')
    await context.close()
  }
  await h.unlend()
  {
    const { context, page } = await h.open(coach, `/admin/teams/${U8}`)
    await page.waitForSelector('[data-coach-pro-lock="Concussion stand-down"]', { timeout: 30000 })
    check(/Concussion stand-down is part of Coach Pro/.test(await h.text(page, '[data-coach-pro-lock="Concussion stand-down"]')), 'switch on without Coach Pro: the one-line lock in its place')
    await h.shot(page, 'lock')
    await context.close()
  }
  await h.setSwitch('concussion_standdown', false)
  {
    const { context, page } = await h.open(coach, `/admin/teams/${U8}`)
    await sleep(3000)
    check(await page.$('[data-team-standdowns]') === null && await page.$('[data-coach-pro-lock="Concussion stand-down"]') === null && !/Standing down|Stand-down/i.test(await h.text(page)), 'switch off: nothing on the squad page')
    await context.close()
  }
} catch (e) {
  h.stopped(e)
} finally {
  await h.finish()
}
