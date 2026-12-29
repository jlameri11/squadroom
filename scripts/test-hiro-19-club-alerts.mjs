// Run: BASE_URL=http://localhost:3102 node --env-file=.env.local scripts/test-hiro-19-club-alerts.mjs
//   (needs the app running). SHOTS=0 skips the screenshots.
//
// hiro item 19 (0602): "Club-branded notifications for weather calls, ground
// changes and reminders, only to those affected."
//
//   1. The gate: the club's switch `branded_alerts`. Off, nobody sends one
//      and a reminder reads as it always has.
//   2. Who sends: a coach to their OWN squad; not another squad; a parent,
//      another club and a stranger send nothing.
//   3. Only those affected: it is queued for the squad's own people (a game's
//      squad, when aimed at a game), never the sender, never anybody else.
//   4. A push names no child: a body with a first name of the squad is
//      refused, with a sentence that says which.
//   5. In the club's name: the title starts with the club and the payload
//      carries its name and crest; so does a reminder while the switch is on.
//   6. In a browser at 375px: the composer says who it reaches before it
//      sends; the refusal; the sent list.
//
// Everything is aimed at a squad of its own: Joey's account coaches the
// demo's real squads and is never told. The demo is left as found.
import { hiro, U12, SAM, MARCUS, OWNER, sleep } from './_hiro.mjs'

const h = await hiro({ item: '19', hold: { branded_alerts: true } })
const { admin, anon, coach, parent, other, check, head, DEMO_ACADEMY } = h
const MARK = 'Probe19'
const alerts = async () => ((await admin.from('club_alerts').select('*').like('body', `%${MARK}%`)).data ?? [])
const tidy = async () => {
  const rows = await alerts()
  for (const a of rows) await admin.from('notification_queue').delete().eq('payload->>alert_id', a.id)
  await admin.from('notification_queue').delete().like('dedupe_key', 'test-hiro-19%')
  await admin.from('club_alerts').delete().like('body', `%${MARK}%`)
}
h.tidies.push(tidy)
await tidy()

try {
  await h.holdAll()
  const sq = await h.squad('alerts19')
  const G = await h.game(sq.id, 'TEST:: alerts19 game', 26 * 60)
  const { data: club } = await admin.from('academies').select('name, logo_url').eq('id', DEMO_ACADEMY).single()
  const ownerBefore = (await admin.from('notification_queue').select('id', { count: 'exact', head: true }).eq('profile_id', OWNER)).count
  const scope = { team_id: sq.id }

  head('1. The gate: the club\'s switch')
  await h.setSwitch('branded_alerts', false)
  let r = await coach.client.rpc('send_club_alert', { p_academy: DEMO_ACADEMY, p_kind: 'weather', p_scope: scope, p_body: `${MARK} training is off tonight.` })
  check(h.refused(r) && (await alerts()).length === 0, 'with the switch off the coach sends nothing', r.error?.message)
  let q = await admin.from('notification_queue').insert({ academy_id: DEMO_ACADEMY, profile_id: SAM, kind: 'event_reminder', title: 'Game tomorrow', body: 'Be there at 8.', url: '/calendar', payload: { event_id: G }, dedupe_key: 'test-hiro-19-plain' }).select('title, payload').single()
  check(q.data?.title === 'Game tomorrow' && !q.data.payload.brand, 'and a reminder reads as it always has', q.error?.message)
  await h.setSwitch('branded_alerts', true)

  head('2. Who sends')
  r = await parent.client.rpc('send_club_alert', { p_academy: DEMO_ACADEMY, p_kind: 'weather', p_scope: scope, p_body: `${MARK} off.` })
  const r2 = await parent.client.rpc('club_alert_targets', { p_academy: DEMO_ACADEMY })
  check(h.refused(r) && h.refused(r2), 'a parent sends nothing and is offered no targets')
  r = await other.client.rpc('preview_club_alert', { p_academy: DEMO_ACADEMY, p_scope: scope })
  check(h.refused(r), 'another club previews nothing')
  r = await anon.rpc('club_alert_targets', { p_academy: DEMO_ACADEMY })
  check(Boolean(r.error), 'a stranger is refused')
  r = await coach.client.rpc('preview_club_alert', { p_academy: DEMO_ACADEMY, p_scope: { team_id: U12 } })
  check(h.refused(r), 'a coach does not aim at a squad that is not theirs', r.error?.message)
  r = await coach.client.rpc('club_alert_targets', { p_academy: DEMO_ACADEMY })
  check(r.data?.teams?.some((t) => t.id === sq.id) && !r.data.teams.some((t) => t.id === U12) && r.data.grounds.length === 0 && r.data.events.some((e) => e.id === G),
    'a coach is offered their own squads and games, and no ground (a ground crosses squads: the club\'s staff\'s)', r.error?.message)
  r = await coach.client.rpc('send_club_alert', { p_academy: DEMO_ACADEMY, p_kind: 'party', p_scope: scope, p_body: `${MARK} x` })
  check(r.error?.code === '22023', 'an alert is a weather call, a ground change or a reminder')

  head('3. Only those affected, and 4. it names no child')
  r = await coach.client.rpc('preview_club_alert', { p_academy: DEMO_ACADEMY, p_scope: scope })
  check(r.data?.people === 1 && r.data.teams?.[0] === sq.name, `the preview: 1 person, "${r.data?.teams?.[0]}" (the squad's parent; the sender is not told)`, r.error?.message)
  r = await coach.client.rpc('send_club_alert', { p_academy: DEMO_ACADEMY, p_kind: 'weather', p_scope: scope, p_body: `${MARK} Ada and the rest: training is off.` })
  check(r.error?.code === '22023' && /names no child/.test(r.error.message) && /Ada/.test(r.error.message) && (await alerts()).length === 0, `a child's first name is refused: "${r.error?.message}"`)
  r = await coach.client.rpc('send_club_alert', { p_academy: DEMO_ACADEMY, p_kind: 'weather', p_scope: scope, p_body: `${MARK} training is off tonight: the ground is closed.` })
  check(!r.error && r.data.people === 1 && r.data.teams === 1, 'sent: 1 person, 1 squad', r.error?.message)
  const sent = (await alerts())[0]
  let rows = (await admin.from('notification_queue').select('profile_id, kind, title, body, payload, url').eq('payload->>alert_id', sent.id)).data ?? []
  check(rows.length === 1 && rows[0].profile_id === SAM && rows[0].kind === 'club_alert', 'queued for the squad\'s parent and nobody else', JSON.stringify(rows.map((x) => x.profile_id)))
  check(!rows.some((x) => x.profile_id === MARCUS || x.profile_id === OWNER), 'not the sender, not Joey')
  r = await coach.client.rpc('send_club_alert', { p_academy: DEMO_ACADEMY, p_kind: 'ground', p_scope: { event_id: G }, p_body: `${MARK} Saturday's game has moved to Field 2.` })
  const byGame = (await alerts()).find((a) => a.kind === 'ground')
  const rows2 = (await admin.from('notification_queue').select('profile_id, url, payload').eq('payload->>alert_id', byGame?.id ?? '-')).data ?? []
  check(!r.error && rows2.length === 1 && rows2[0].profile_id === SAM && rows2[0].url === `/calendar/${G}`, 'aimed at a game: that game\'s squad, and it opens the game', r.error?.message ?? JSON.stringify(rows2))

  head('5. In the club\'s name')
  check(rows[0].title.startsWith(`${club.name}: `) && rows[0].payload.brand?.name === club.name && 'logo_url' in rows[0].payload.brand, `the title starts with the club ("${rows[0].title}") and the payload carries its name and crest`)
  check(!/Ada|Bea|Cy\b/.test(`${rows[0].title} ${rows[0].body}`), 'no child is named in it')
  q = await admin.from('notification_queue').insert({ academy_id: DEMO_ACADEMY, profile_id: SAM, kind: 'event_reminder', title: 'Game tomorrow', body: 'Be there at 8.', url: '/calendar', payload: { event_id: G }, dedupe_key: 'test-hiro-19-branded' }).select('title, payload').single()
  check(q.data?.title.startsWith(club.name) && q.data.payload.brand?.name === club.name, `a reminder is in the club's name too ("${q.data?.title}")`, q.error?.message)
  q = await admin.from('notification_queue').insert({ academy_id: DEMO_ACADEMY, profile_id: SAM, kind: 'message', title: 'Marcus', body: 'hello', url: '/chat', payload: {}, dedupe_key: 'test-hiro-19-chat' }).select('title, payload').single()
  check(q.data?.title === 'Marcus' && !q.data.payload.brand, 'a chat message is not: that is a person talking, not the club')
  r = await coach.client.rpc('club_alert_targets', { p_academy: DEMO_ACADEMY })
  check(r.data?.sent?.filter((s) => s.body.includes(MARK)).length === 2, 'the coach sees what they sent')
  const closed = await coach.client.from('club_alerts').select('id')
  check(Boolean(closed.error) || closed.data.length === 0, 'the table answers no browser')
  const ownerAfter = (await admin.from('notification_queue').select('id', { count: 'exact', head: true }).eq('profile_id', OWNER)).count
  check(ownerAfter === ownerBefore, 'nothing was queued for Joey\'s account by any of it')

  head('6. In a browser at 375px')
  {
    const { context, page } = await h.open(coach, `/admin/alerts?team=${sq.id}`)
    await page.waitForSelector('[data-alert-preview]', { timeout: 30000 })
    check(/Goes to 1 person/.test(await h.text(page, '[data-alert-preview]')), 'arriving from the squad, it is chosen, and the screen says who it reaches')
    await h.tap(page, '[data-alert-kind="reminder"]')
    await h.type(page, '[data-alert-body]', `${MARK} Bea needs her boots`)
    await h.tap(page, '[data-alert-send]')
    await page.waitForSelector('[data-alert-error]', { timeout: 20000 })
    check(/names no child/.test(await h.text(page, '[data-alert-error]')), 'a child\'s name: the screen says why it did not send')
    await h.shot(page, 'composer-refused')
    await page.$eval('[data-alert-body]', (el) => { el.focus(); el.select() })
    await page.keyboard.press('Backspace')
    await h.type(page, '[data-alert-body]', `${MARK} photo day on Saturday: full kit, please.`)
    await h.tap(page, '[data-alert-send]')
    await page.waitForSelector('[data-alert-done]', { timeout: 20000 })
    check(/Sent to 1 person in 1 squad/.test(await h.text(page, '[data-alert-done]')), 'sent, and it says to how many')
    check((await alerts()).length === 3, 'three alerts on the record')
    check(await h.fits(page), 'fits 375px')
    await h.shot(page, 'composer-sent', true)
    await context.close()
  }
  {
    const { context, page } = await h.open(parent, '/admin/alerts')
    await sleep(2500)
    check(!(await page.$('[data-alert-send]')), 'a parent who types the address has no composer')
    await context.close()
  }
} catch (e) {
  h.stopped(e)
} finally {
  await h.finish()
}
