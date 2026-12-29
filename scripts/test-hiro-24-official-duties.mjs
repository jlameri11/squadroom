// Run: BASE_URL=http://localhost:3102 node --env-file=.env.local scripts/test-hiro-24-official-duties.mjs
//   (needs the app running). SHOTS=0 skips the screenshots.
//
// hiro item 24 (0606): "Official duties: concussion spotter rostered,
// appointed club referee shown to team management."
//
//   1. The gate: the club's switch `official_duties`.
//   2. Team management — the squad's coach — rosters a concussion spotter
//      from the squad's adults, and writes in the club's referee for a game
//      of the club's own. Nobody outside the squad's adults is rostered.
//   3. Shown to team management only: a family is not shown who spots or who
//      referees; another club and a stranger read nothing; the table answers
//      no browser.
//   4. The spotter is told, and the note names no child; they see their own
//      duty; they can say they can't, and the coach hears.
//   5. In a browser at 375px: the card for the coach; the duty on the
//      spotter's Home and on the game, and "I can't do it".
//
// Referee payments are not part of this: they stay parked.
// A squad of its own. The demo is left as found.
import { hiro, SAM, MARCUS, OWNER, sleep } from './_hiro.mjs'

const h = await hiro({ item: '24', hold: { official_duties: true } })
const { admin, anon, coach, parent, parent2, other, check, head, DEMO_ACADEMY } = h
const rows = async (event) => ((await admin.from('event_officials').select('*').eq('event_id', event)).data ?? [])
const duty = (list, event) => list.filter((n) => n.payload?.event_id === event)

try {
  await h.holdAll()
  const sq = await h.squad('duties24')
  const G = await h.game(sq.id, 'TEST:: duties24 game', 26 * 60)
  const TR = await h.game(sq.id, 'TEST:: duties24 training', 30 * 60, { type: 'training', opponent: null })
  const ownerBefore = (await admin.from('notification_queue').select('id', { count: 'exact', head: true }).eq('profile_id', OWNER)).count

  head('1. The gate: the club\'s switch')
  await h.setSwitch('official_duties', false)
  let r = await coach.client.rpc('event_officials', { p_event: G })
  check(h.refused(r), 'with the switch off the coach has no officials card', r.error?.message)
  r = await coach.client.rpc('set_event_official', { p_event: G, p_role: 'concussion_spotter', p_profile: SAM })
  check(h.refused(r) && (await rows(G)).length === 0, 'and rosters nobody')
  await h.setSwitch('official_duties', true)

  head('2. Team management rosters')
  r = await coach.client.rpc('event_officials', { p_event: G })
  const adults = r.data?.adults ?? []
  check(!r.error && adults.length === 2 && adults.some((a) => a.profile_id === SAM && a.role === 'parent') && adults.some((a) => a.profile_id === MARCUS && a.role === 'coach') && r.data.spotter === null && r.data.referee === null && r.data.in_competition === false,
    'the coach is offered the squad\'s adults (its parent and its coach); nobody is rostered yet', r.error?.message)
  r = await coach.client.rpc('set_event_official', { p_event: G, p_role: 'concussion_spotter', p_profile: other.session.user.id })
  const r2 = await coach.client.rpc('set_event_official', { p_event: G, p_role: 'concussion_spotter', p_profile: parent2.session.user.id })
  check(r.error?.code === '22023' && r2.error?.code === '22023' && (await rows(G)).length === 0, `somebody from another club, or a parent of another squad, is not rostered: "${r2.error?.message}"`)
  r = await coach.client.rpc('set_event_official', { p_event: G, p_role: 'linesman', p_profile: SAM })
  const r3 = await coach.client.rpc('set_event_official', { p_event: TR, p_role: 'concussion_spotter', p_profile: SAM })
  check(r.error?.code === '22023' && r3.error?.code === '22023', 'the duties are the spotter and the referee, and only a game has them')
  r = await coach.client.rpc('set_event_official', { p_event: G, p_role: 'concussion_spotter', p_profile: SAM })
  check(!r.error && (await rows(G)).some((o) => o.role === 'concussion_spotter' && o.profile_id === SAM && o.set_by === MARCUS), 'the coach rosters the squad\'s parent as concussion spotter', r.error?.message)
  r = await coach.client.rpc('set_event_official', { p_event: G, p_role: 'referee', p_name: 'Pat Example' })
  check(!r.error && (await rows(G)).some((o) => o.role === 'referee' && o.name === 'Pat Example' && o.profile_id === null), 'and writes in the club\'s referee for a game of the club\'s own', r.error?.message)
  r = await coach.client.rpc('event_officials', { p_event: G })
  check(r.data?.spotter?.profile_id === SAM && r.data.spotter.declined === false && r.data.referee?.name === 'Pat Example' && r.data.referee.from === 'club', 'the card reads both back')

  head('3. Shown to team management only')
  r = await parent.client.rpc('event_officials', { p_event: G })
  check(h.refused(r), 'a family is not shown who spots or who referees — not even the spotter, who sees only their own duty', r.error?.message)
  r = await parent.client.rpc('set_event_official', { p_event: G, p_role: 'referee', p_name: 'Me' })
  check(h.refused(r) && (await rows(G)).find((o) => o.role === 'referee').name === 'Pat Example', 'a parent rosters nobody')
  r = await other.client.rpc('event_officials', { p_event: G })
  check(h.refused(r), 'another club reads nothing')
  r = await anon.rpc('event_officials', { p_event: G })
  check(Boolean(r.error), 'nor a stranger')
  const direct = await coach.client.from('event_officials').select('event_id')
  const directP = await parent.client.from('event_officials').select('event_id')
  check((direct.error || direct.data.length === 0) && (directP.error || directP.data.length === 0), 'the table answers no browser')

  head('4. The spotter is told, sees their duty, and can say they can\'t')
  const note = duty(await h.queued('official_duty', SAM), G)
  check(note.length === 1 && /concussion spotter/.test(note[0].title) && note[0].url === `/calendar/${G}`, `the spotter has one note: "${note[0]?.title}"`)
  check(!/\b(Ada|Bea|Cy)\b/.test(`${note[0]?.title} ${note[0]?.body}`), 'and it names no child')
  check(duty(await h.queued('official_duty', MARCUS), G).length === 0, 'the coach who rostered them is not told')
  r = await parent.client.rpc('my_official_duties', { p_academy: DEMO_ACADEMY })
  check(r.data?.length === 1 && r.data[0].event_id === G && r.data[0].role === 'concussion_spotter', 'the spotter reads their own duty', r.error?.message)
  r = await parent2.client.rpc('my_official_duties', { p_academy: DEMO_ACADEMY })
  check(!r.error && r.data.length === 0, 'somebody with none reads none')
  r = await coach.client.rpc('decline_official_duty', { p_event: G, p_role: 'concussion_spotter' })
  check(h.refused(r), 'nobody declines a duty that is not theirs')

  head('5. In a browser at 375px')
  {
    const { context, page } = await h.open(coach, `/calendar/${G}`)
    await page.waitForSelector('[data-officials]', { timeout: 30000 })
    const words = await h.text(page, '[data-officials]')
    check(/Team management only/.test(words) && /Concussion spotter/.test(words) && /Pat Example/.test(words) && (await h.text(page, '[data-spotter-name]')).length > 0, 'the coach on the fixture: the spotter by name, the referee, "team management only"')
    check(await h.fits(page), 'fits 375px')
    await page.$eval('[data-officials]', (el) => el.scrollIntoView({ block: 'center' }))
    await h.shot(page, 'officials-coach')
    await context.close()
  }
  {
    const { context, page } = await h.open(parent, '/')
    await page.waitForSelector('[data-home-duties]', { timeout: 30000 }).catch(() => {})
    check(Boolean(await page.$(`[data-home-duty="${G}"]`)) && /Concussion spotter/.test(await h.text(page, '[data-home-duties]')), 'the spotter\'s Home has the duty, a line')
    if (await page.$('[data-home-duties]')) await page.$eval('[data-home-duties]', (el) => el.scrollIntoView({ block: 'center' }))
    await h.shot(page, 'duty-home')
    await context.close()
  }
  {
    const { context, page } = await h.open(parent, `/calendar/${G}`)
    await page.waitForSelector('[data-my-duty="concussion_spotter"]', { timeout: 30000 })
    check(/You are the concussion spotter for this game/.test(await h.text(page, '[data-my-duty]')) && !(await page.$('[data-officials]')), 'on the game: what the duty is — and no officials card, which is team management\'s')
    await page.$eval('[data-my-duty]', (el) => el.scrollIntoView({ block: 'center' }))
    await h.shot(page, 'duty-game')
    await h.tap(page, '[data-duty-decline]')
    await page.waitForSelector('[data-duty-declined]', { timeout: 20000 })
    check((await rows(G)).find((o) => o.role === 'concussion_spotter')?.declined_at != null, '"I can\'t do it" is recorded')
    await context.close()
  }
  const heard = duty(await h.queued('official_duty', MARCUS), G)
  check(heard.length === 1 && /can't do it/.test(heard[0].title), `the coach hears: "${heard[0]?.title}"`)
  r = await coach.client.rpc('event_officials', { p_event: G })
  check(r.data?.spotter?.declined === true, 'and the card says so, so somebody else can be asked')
  r = await coach.client.rpc('set_event_official', { p_event: G, p_role: 'concussion_spotter', p_profile: MARCUS })
  check(!r.error && (await rows(G)).find((o) => o.role === 'concussion_spotter').profile_id === MARCUS && (await rows(G)).find((o) => o.role === 'concussion_spotter').declined_at === null, 'the coach rosters somebody else (here, themselves)')
  r = await coach.client.rpc('set_event_official', { p_event: G, p_role: 'referee' })
  check(!r.error && !(await rows(G)).some((o) => o.role === 'referee'), 'and takes the referee off')
  const ownerAfter = (await admin.from('notification_queue').select('id', { count: 'exact', head: true }).eq('profile_id', OWNER)).count
  check(ownerAfter === ownerBefore, 'nothing was queued for Joey\'s account by any of it')
} catch (e) {
  h.stopped(e)
} finally {
  await h.finish()
}
