// Run: BASE_URL=http://localhost:3102 node --env-file=.env.local scripts/test-hiro-33-training-load.mjs
//   (needs the app running). SHOTS=0 skips the screenshots.
//
// hiro item 33 (0477): "Training load: RPE 1–10 after sessions, load per
// player and squad, warnings."
//
//   1. The gate: the club's switch AND the team's Coach Pro.
//   2. An answer, 1 to 10, by a parent for their own child or the coach for
//      the squad (`log_rpe` is the one door — a teen's Home will call it);
//      load = RPE × the session's minutes, or the board's minutes in a game.
//   3. A week's load per player and squad; the last 7 days against the last
//      28; the plain flags: a spike, a big drop, nothing logged.
//   4. The prompt: a quiet card on Home, only with the switch and Coach Pro,
//      only for the family's own child, gone once answered; no push at all.
//   5. Private: another family, another club, a stranger.
//   6. In a browser at 375px.
//
// The demo is left as found.
import { hiro, U8, OWNER, LEO, ZOE, sleep } from './_hiro.mjs'

const TAG = 'TEST:: load33'
const h = await hiro({ item: '33', hold: { training_load: true, safety_gates: false } })
const { admin, anon, coach, parent, parent2, other, check, head, DEMO_ACADEMY } = h

const had = (await admin.from('training_loads').select('event_id').eq('academy_id', DEMO_ACADEMY)).data ?? []
if (had.length) { console.log(`  the demo already has ${had.length} training-load answers — this suite expects none and will not touch them`); process.exit(1) }
const tidy = async () => {
  const { data: evs } = await admin.from('events').select('id').like('title', `${TAG}%`)
  for (const e of evs ?? []) await admin.from('notification_queue').delete().eq('payload->>event_id', e.id)
  await admin.from('events').delete().like('title', `${TAG}%`)
  await admin.from('training_loads').delete().eq('team_id', U8)
}
h.tidies.push(tidy)
await tidy()

const makeEvent = async (name, type, hoursAgo, minutes) => {
  const t0 = Math.floor((Date.now() - hoursAgo * 3600e3) / 1000) * 1000
  const { data, error } = await admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: U8, type, title: `${TAG} ${name}`, opponent: type === 'match' ? 'Load33 FC' : null, venue: 'Test Oval 33', starts_at: new Date(t0).toISOString(), ends_at: new Date(t0 + minutes * 60e3).toISOString(), created_by: OWNER }).select('id, starts_at').single()
  if (error) throw new Error(error.message)
  return data
}
const { data: playerRows } = await admin.from('players').select('id, full_name').eq('team_id', U8).order('full_name')
const others = playerRows.map((p) => p.id).filter((id) => id !== LEO && id !== ZOE)
const rowOf = async (e, p) => (await admin.from('training_loads').select('*').eq('event_id', e).eq('player_id', p).maybeSingle()).data
const queueBefore = (await admin.from('notification_queue').select('id', { count: 'exact', head: true }).in('kind', ['rpe', 'rpe_prompt', 'training_load'])).count ?? 0

try {
  await h.holdAll()
  const old1 = await makeEvent('three weeks ago', 'training', 20 * 24, 60)
  const old2 = await makeEvent('two weeks ago', 'training', 13 * 24 - 2, 60)
  const tr = await makeEvent('training', 'training', 30, 90)
  const game = await makeEvent('the game', 'match', 50, 60)
  const future = await makeEvent('to come', 'training', -48, 60)

  head('1. The gate')
  await h.setSwitch('training_load', false)
  let r = await parent.client.rpc('log_rpe', { p_event: tr.id, p_player: LEO, p_rpe: 6 })
  const p0 = (await parent.client.rpc('my_rpe_prompts')).data ?? []
  check(h.refused(r) && !p0.some((p) => p.event_id === tr.id), 'switch off: the database refuses an answer and prompts nobody')
  await h.setSwitch('training_load', true)
  r = await parent.client.rpc('log_rpe', { p_event: tr.id, p_player: LEO, p_rpe: 6 })
  const p1 = (await parent.client.rpc('my_rpe_prompts')).data ?? []
  check(h.refused(r) && /Coach Pro is not on/.test(r.error.message) && !p1.some((p) => p.event_id === tr.id), 'switch on without Coach Pro: refused, and still no prompt')
  await h.lend()

  head('2. An answer, and the load')
  r = await parent.client.rpc('log_rpe', { p_event: tr.id, p_player: LEO, p_rpe: 7 })
  let row = await rowOf(tr.id, LEO)
  check(!r.error && r.data.load === 630 && row.rpe === 7 && row.minutes === 90 && row.load === 630 && row.logged_as === 'family', 'a parent answers 7 after a 90-minute training: load = 7 × 90 = 630, logged as the family', r.error?.message)
  r = await parent.client.rpc('log_rpe', { p_event: tr.id, p_player: LEO, p_rpe: 8 })
  row = await rowOf(tr.id, LEO)
  check(!r.error && row.load === 720 && ((await admin.from('training_loads').select('event_id').eq('event_id', tr.id).eq('player_id', LEO)).data ?? []).length === 1, 'answering again changes the one answer (8 → 720)')
  const bad = [await parent.client.rpc('log_rpe', { p_event: tr.id, p_player: LEO, p_rpe: 0 }), await parent.client.rpc('log_rpe', { p_event: tr.id, p_player: LEO, p_rpe: 11 }), await parent.client.rpc('log_rpe', { p_event: future.id, p_player: LEO, p_rpe: 5 }), await parent.client.rpc('log_rpe', { p_event: old1.id, p_player: LEO, p_rpe: 5 })]
  check(bad.every((x) => Boolean(x.error)) && /1 \(very easy\) to 10/.test(bad[1].error.message) && /not happened yet/.test(bad[2].error.message) && /two weeks ago/.test(bad[3].error.message), 'only 1 to 10, only a session that has happened, only within two weeks')
  // A game: the board's minutes for that player, when it kept them.
  await admin.from('event_player_stats').upsert({ academy_id: DEMO_ACADEMY, event_id: game.id, player_id: LEO, goals: 0, assists: 0, minutes: 25 })
  r = await coach.client.rpc('log_squad_rpe', { p_event: game.id, p_entries: [{ player: LEO, rpe: 9 }, { player: others[0], rpe: 5 }, { player: others[1], rpe: 6 }] })
  row = await rowOf(game.id, LEO)
  const o0 = await rowOf(game.id, others[0])
  check(!r.error && r.data.logged === 3 && row.minutes === 25 && row.load === 225 && row.logged_as === 'coach' && o0.minutes === 60 && o0.load === 300, 'the coach answers for the squad in one call; in a game a player\'s minutes are the board\'s (25 → 225), otherwise the game\'s length', r.error?.message)
  r = await coach.client.rpc('log_rpe', { p_event: tr.id, p_player: others[0], p_rpe: 4 })
  check(!r.error && r.data.as === 'coach', 'log_rpe is the one door for one answer: the same call from the coach is logged as the coach')

  head('3. Weeks, the ratio and the flags')
  // History, written directly (older than a person may log for): Leo light, others[0] heavy, others[2] nothing.
  for (const [e, p, rpe] of [[old1, LEO, 3], [old2, LEO, 3], [old1, others[0], 9], [old2, others[0], 9], [old1, others[1], 6], [old2, others[1], 6]]) {
    const ins = await admin.from('training_loads').insert({ event_id: e.id, player_id: p, academy_id: DEMO_ACADEMY, team_id: U8, rpe, minutes: 60, session_at: e.starts_at, logged_as: 'coach' })
    if (ins.error) throw new Error(ins.error.message)
  }
  await admin.from('training_loads').delete().eq('event_id', tr.id).eq('player_id', others[0])
  await admin.from('training_loads').delete().eq('event_id', game.id).eq('player_id', others[0])
  await coach.client.rpc('log_rpe', { p_event: tr.id, p_player: others[5], p_rpe: 7 })
  const team = (await coach.client.rpc('team_load', { p_team: U8 })).data
  const tp = (id) => team.players.find((p) => p.id === id)
  check(tp(LEO).acute === 945 && tp(LEO).flag === 'spike' && tp(LEO).ratio > 1.5, `Leo: 945 in the last 7 days against a usual week of ${tp(LEO).chronic} — "a spike" (${tp(LEO).ratio}×)`, JSON.stringify(tp(LEO)).slice(0, 160))
  check(tp(others[0]).flag === 'drop' && tp(others[0]).acute === 0, 'a player with heavy earlier weeks and nothing this week: "a big drop"')
  check(tp(others[2]).flag === 'nothing_logged' && tp(others[1]).flag === 'steady', 'nobody answered for a player in two weeks: "nothing logged"; about the usual week: steady')
  check(tp(others[5]).flag === 'starting' && tp(others[5]).acute === 630, 'a player whose first answer was this week is "just started", not a spike: there is nothing earlier to compare with', JSON.stringify(tp(others[5])))
  const thisWeek = team.weeks[team.weeks.length - 1]
  const everyAnswer = ((await admin.from('training_loads').select('load').eq('team_id', U8)).data ?? []).reduce((n, x) => n + x.load, 0)
  check(team.weeks.length === 6 && team.weeks.reduce((n, w) => n + w.load, 0) === everyAnswer && everyAnswer > 0 && thisWeek.load >= 0 && team.sessions.some((s) => s.event_id === tr.id && s.answered === 2), 'the squad: six weeks of load adding up to every answer, and its recent sessions with how many have answered', JSON.stringify(team.weeks))
  const mine = (await parent.client.rpc('player_load', { p_player: LEO })).data
  check(mine?.flag === 'spike' && mine.weeks.length === 6 && mine.recent.length === 4 && mine.recent[0].load != null, 'the family reads their own child\'s weeks, flag and recent sessions')

  head('4. The prompt')
  let prompts = (await parent.client.rpc('my_rpe_prompts')).data ?? []
  check(prompts.some((p) => p.event_id === tr.id && p.player_id === ZOE && p.first === 'Zoe') && !prompts.some((p) => p.event_id === tr.id && p.player_id === LEO) && !prompts.some((p) => p.event_id === old2.id || p.event_id === future.id) && prompts.every((p) => [LEO, ZOE].includes(p.player_id)),
    'Home is asked only for the family\'s own children, for sessions of the last three days with no answer (Zoe\'s training, not Leo\'s, which is answered)', JSON.stringify(prompts).slice(0, 200))
  const queueAfter = (await admin.from('notification_queue').select('id', { count: 'exact', head: true }).in('kind', ['rpe', 'rpe_prompt', 'training_load'])).count ?? 0
  const evQueue = (await admin.from('notification_queue').select('id').in('payload->>event_id', [tr.id, game.id])).data ?? []
  check(queueAfter === queueBefore && evQueue.length === 0, 'no notification is queued by any of it: the prompt is a card, never a push')

  head('5. Private')
  const doors = []
  for (const [who, c, target] of [['Leo\'s parent, for another child', parent.client, others[0]], ['another family', parent2.client, LEO], ['another club', other.client, LEO], ['a stranger', anon, LEO]]) {
    const a = await c.rpc('log_rpe', { p_event: tr.id, p_player: target, p_rpe: 5 })
    const b = await c.rpc('player_load', { p_player: target })
    const d = await c.rpc('team_load', { p_team: U8 })
    const e = await c.rpc('log_squad_rpe', { p_event: tr.id, p_entries: [{ player: target, rpe: 5 }] })
    const t = await c.from('training_loads').select('event_id').limit(1)
    doors.push(`${who}: ${[a, b, d, e].every((x) => Boolean(x.error)) && h.refusedOrEmpty(t)}`)
  }
  const ev = (await parent.client.rpc('event_rpe', { p_event: tr.id })).data
  check(doors.every((d) => d.endsWith('true')) && ev.players.length === 2 && ev.players.every((p) => [LEO, ZOE].includes(p.id)), 'nobody logs or reads for somebody else\'s child, a parent gets no squad view, and a family\'s view of a session holds its own children only', doors.join('; '))

  head('6. In a browser, 375 × 812')
  {
    // Home asks ONE question at a time, the latest session first. On an evening the demo's own training has just
    // started and is asked about too: those are answered for the length of this block (and the answers taken
    // away again), so the card on the screen is this suite's session whatever the time of day.
    const ahead = ((await parent.client.rpc('my_rpe_prompts')).data ?? []).filter((p) => p.event_id !== tr.id)
    for (const p of ahead) await admin.from('training_loads').insert({ event_id: p.event_id, player_id: p.player_id, academy_id: DEMO_ACADEMY, team_id: U8, rpe: 5, minutes: 60, session_at: p.starts_at, logged_as: 'coach' })
    const putBack = async () => { for (const p of ahead) await admin.from('training_loads').delete().eq('event_id', p.event_id).eq('player_id', p.player_id) }
    const { context, page } = await h.open(parent, '/')
    await page.waitForSelector(`[data-rpe-prompt="${tr.id}"]`, { timeout: 30000 }).catch(() => null)
    const card = await h.text(page, '[data-rpe-prompt]')
    check(/How hard was training for Zoe\?/.test(card) && (await page.$$('[data-rpe-prompt] [data-rpe]')).length === 10, 'a parent\'s Home has one quiet card: "How hard was training for Zoe?" with 1 to 10')
    check(await h.fits(page), 'no sideways scroll at 375px')
    await page.$eval('[data-rpe-prompt]', (el) => el.scrollIntoView({ block: 'center' }))
    await h.shot(page, 'home-prompt')
    await h.tap(page, '[data-rpe-prompt] [data-rpe="6"]')
    await page.waitForFunction((id) => document.querySelector('[data-rpe-prompt]')?.getAttribute('data-rpe-prompt') !== id, { timeout: 15000 }, tr.id)
    const z = await rowOf(tr.id, ZOE)
    check(z?.rpe === 6 && z.load === 540, 'one tap answers it (6 × 90 = 540) and that question is gone')
    await context.close()
    await putBack()
  }
  {
    const { context, page } = await h.open(coach, `/calendar/${tr.id}`)
    await page.waitForSelector('[data-event-effort="coach"] [data-open-effort]', { timeout: 30000 })
    check(/3 of 17 logged/.test(await h.text(page, '[data-event-effort="coach"]')), 'the coach\'s session page says how many are logged (3 of 17)')
    await h.tap(page, '[data-open-effort]')
    await page.waitForSelector('[data-squad-effort]')
    await h.type(page, `[data-effort-input="${others[3]}"]`, '5')
    await h.type(page, `[data-effort-input="${others[4]}"]`, '7')
    await sleep(150)
    await page.$eval('[data-squad-effort]', (el) => el.scrollIntoView({ block: 'start' }))
    await page.evaluate(() => window.scrollBy(0, -90))
    await h.shot(page, 'squad-entry')
    await h.tap(page, '[data-save-effort]')
    await page.waitForFunction(() => /5 of 17 logged/.test(document.querySelector('[data-event-effort="coach"]')?.innerText ?? ''), { timeout: 15000 })
    check((await rowOf(tr.id, others[4]))?.load === 630, 'the coach fills in the rest down one list with a number pad')
    await context.close()
  }
  {
    const { context, page } = await h.open(coach, `/admin/teams/${U8}`)
    await page.waitForSelector('[data-pro-entry="load"]', { timeout: 30000 })
    await h.tap(page, '[data-pro-entry="load"]')
    await page.waitForSelector('[data-team-load]', { timeout: 30000 })
    const body = await h.text(page, '[data-team-load]')
    const firstRow = await page.$eval('[data-load-row]', (el) => el.getAttribute('data-flag'))
    check(/A spike/.test(body) && /A big drop/.test(body) && /Nothing logged/.test(body) && /not medical advice/.test(body) && firstRow === 'spike', 'the squad\'s screen: the weeks as bars, each player\'s week and flag in plain words, flags first, labelled a guide, not medical advice')
    check(await h.fits(page), 'no sideways scroll at 375px')
    await h.shot(page, 'team-load', true)
    await context.close()
  }
  {
    const { context, page } = await h.open(parent, `/card/${LEO}`)
    await page.waitForSelector('[data-load-card] [data-week-bars]', { timeout: 30000 })
    const body = await h.text(page, '[data-load-card]')
    check(/A spike/.test(body) && /Load is effort \(1 to 10\) times minutes/.test(body) && /not medical advice/.test(body), 'the child\'s card shows the family the weeks and the flag, with the same words')
    await page.$eval('[data-load-card]', (el) => el.scrollIntoView({ block: 'start' }))
    await page.evaluate(() => window.scrollBy(0, -72))
    await h.shot(page, 'card-family')
    await context.close()
  }
  await h.unlend()
  {
    const { context, page } = await h.open(parent, '/')
    await sleep(4000)
    check(await page.$('[data-rpe-prompt]') === null, 'without Coach Pro Home asks nothing')
    await context.close()
    const c = await h.open(coach, `/admin/teams/${U8}`)
    await c.page.waitForSelector('[data-coach-pro-lock="Training load"]', { timeout: 30000 })
    check(/Training load is part of Coach Pro/.test(await h.text(c.page, '[data-coach-pro-lock="Training load"]')), 'and the coach sees the one-line lock')
    await h.shot(c.page, 'lock')
    await c.context.close()
  }
  await h.setSwitch('training_load', false)
  {
    const { context, page } = await h.open(coach, `/calendar/${tr.id}`)
    await page.waitForSelector('main, [data-panel]', { timeout: 30000 })
    await sleep(2500)
    check(await page.$('[data-event-effort]') === null && await page.$('[data-coach-pro-lock="Training load"]') === null && !/RPE|How hard/i.test(await h.text(page)), 'switch off: nothing on the session')
    await context.close()
  }
} catch (e) {
  h.stopped(e)
} finally {
  await h.finish()
}
