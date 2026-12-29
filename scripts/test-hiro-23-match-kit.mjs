// Run: BASE_URL=http://localhost:3102 node --env-file=.env.local scripts/test-hiro-23-match-kit.mjs
//   (needs the app running). SHOTS=0 skips the screenshots.
//
// hiro item 23 (0605): "Match kit per fixture (field and keeper), shown on
// fixture, reminders and team sheet."
//
//   1. The gate: the club's switch `match_kit`. Off, a game has no kit and a
//      reminder reads as it always has.
//   2. The squad's coach writes the squad's kits in words and says which one
//      this game is, and what the keeper wears. Only a game has a kit. A
//      parent, another club and a stranger set nothing.
//   3. Shown: the squad's families read it on the fixture; another club and
//      a stranger read nothing.
//   4. In the reminder: the kit is in the words of the reminder and of the
//      "you are in the side" note, and of nothing else.
//   5. In a browser at 375px: the coach sets it on the fixture; it is on the
//      fixture for a parent, and a line on the team sheet.
//
// A squad of its own. The demo is left as found.
import { hiro, SAM, sleep } from './_hiro.mjs'

const h = await hiro({ item: '23', hold: { match_kit: true } })
const { admin, anon, coach, parent, other, check, head, DEMO_ACADEMY } = h
const tidy = async () => { await admin.from('notification_queue').delete().like('dedupe_key', 'test-hiro-23%') }
h.tidies.push(tidy)
await tidy()
const remind = async (key, kind, event, body = 'Be there at 8.') => (await admin.from('notification_queue').insert({ academy_id: DEMO_ACADEMY, profile_id: SAM, kind, title: 'Game tomorrow', body, url: '/calendar', payload: { event_id: event }, dedupe_key: `test-hiro-23-${key}` }).select('body, payload').single())

try {
  await h.holdAll()
  const sq = await h.squad('kit23')
  const G = await h.game(sq.id, 'TEST:: kit23 game', 26 * 60)
  const G2 = await h.game(sq.id, 'TEST:: kit23 second game', 50 * 60)
  const TR = await h.game(sq.id, 'TEST:: kit23 training', 30 * 60, { type: 'training', opponent: null })
  const row = async (id) => (await admin.from('events').select('kit_field, kit_field_words, kit_keeper_words, kit_note').eq('id', id).single()).data

  head('1. The gate: the club\'s switch')
  await h.setSwitch('match_kit', false)
  let r = await coach.client.rpc('set_match_kit', { p_event: G, p_field: 'home' })
  check(h.refused(r) && (await row(G)).kit_field === null, 'with the switch off the coach sets no kit', r.error?.message)
  r = await parent.client.rpc('event_kit', { p_event: G })
  check(!r.error && r.data === null, 'a family is shown none')
  await h.setSwitch('match_kit', true)

  head('2. Who sets it')
  r = await coach.client.rpc('set_team_kits', { p_team: sq.id, p_home: 'Blue shirt, white shorts', p_away: 'All white', p_alt: null, p_keeper: 'Green top' })
  const team = (await admin.from('teams').select('kit_home, kit_away, kit_alt, kit_keeper').eq('id', sq.id).single()).data
  check(!r.error && team.kit_home === 'Blue shirt, white shorts' && team.kit_away === 'All white' && team.kit_alt === null && team.kit_keeper === 'Green top', 'the coach writes the squad\'s kits in words', r.error?.message)
  r = await coach.client.rpc('set_match_kit', { p_event: G, p_field: 'away', p_note: 'Bring both shirts' })
  check(!r.error && r.data.kit.field === 'All white' && r.data.kit.label === 'Away' && r.data.kit.keeper === 'Green top', 'this game is the away kit: read as its words, the keeper in the squad\'s usual', r.error?.message)
  r = await coach.client.rpc('set_match_kit', { p_event: G2, p_field: 'other', p_field_words: 'Training tops', p_keeper_words: 'Orange top' })
  check(!r.error && r.data.kit.field === 'Training tops' && r.data.kit.keeper === 'Orange top', 'another game: something described, and a keeper\'s kit of its own')
  check((await row(G)).kit_field === 'away' && (await row(G2)).kit_field === 'other', 'each fixture keeps its own')
  r = await coach.client.rpc('set_match_kit', { p_event: G, p_field: 'pyjamas' })
  const r2 = await coach.client.rpc('set_match_kit', { p_event: G, p_field: 'other', p_field_words: '  ' })
  const r3 = await coach.client.rpc('set_match_kit', { p_event: TR, p_field: 'home' })
  check(r.error?.code === '22023' && r2.error?.code === '22023' && r3.error?.code === '22023', `refused: a kit that is not one, "other" with no words, and a training session ("${r3.error?.message}")`)
  r = await parent.client.rpc('set_match_kit', { p_event: G, p_field: 'home' })
  const p2 = await parent.client.rpc('set_team_kits', { p_team: sq.id, p_home: 'x', p_away: 'y' })
  const direct = await parent.client.from('events').update({ kit_field: 'home' }).eq('id', G).select('id')
  check(h.refused(r) && h.refused(p2) && (direct.error || direct.data.length === 0) && (await row(G)).kit_field === 'away', 'a parent sets nothing, by the function or by the table')

  head('3. Who is shown it')
  r = await parent.client.rpc('event_kit', { p_event: G })
  check(r.data?.kit?.field === 'All white' && r.data.kit.keeper === 'Green top' && r.data.kit.note === 'Bring both shirts' && r.data.can_set === false && r.data.team === null, 'the squad\'s family reads the kit, the keeper\'s and the note', r.error?.message)
  r = await other.client.rpc('event_kit', { p_event: G })
  check(h.refused(r), 'another club reads nothing')
  r = await anon.rpc('event_kit', { p_event: G })
  check(Boolean(r.error), 'nor a stranger')

  head('4. In the reminder')
  let q = await remind('reminder', 'event_reminder', G)
  check(q.data?.body === 'Be there at 8. Kit: All white.' && q.data.payload.kit === 'All white', `the reminder says it: "${q.data?.body}"`, q.error?.message)
  q = await remind('line', 'event_reminder', G, 'Sat 9:00am · Test Oval · arrive 8:30am')
  check(q.data?.body === 'Sat 9:00am · Test Oval · arrive 8:30am · Kit: All white', `the app's own reminder line takes it the way it is written: "${q.data?.body}"`)
  q = await remind('selected', 'selected', G2)
  check(q.data?.body === 'Be there at 8. Kit: Training tops.', `so does "you are in the side": "${q.data?.body}"`, q.error?.message)
  q = await remind('training', 'event_reminder', TR)
  check(q.data?.body === 'Be there at 8.', 'a reminder for an event with no kit is untouched')
  q = await remind('cancelled', 'event_cancelled', G)
  check(q.data?.body === 'Be there at 8.', 'and no other kind of note carries it')
  await h.setSwitch('match_kit', false)
  q = await remind('off', 'event_reminder', G)
  check(q.data?.body === 'Be there at 8.', 'with the switch off the reminder reads as it always has')
  await h.setSwitch('match_kit', true)

  head('5. In a browser at 375px')
  await coach.client.rpc('set_match_kit', { p_event: G2, p_field: null })
  {
    const { context, page } = await h.open(coach, `/calendar/${G2}`)
    await page.waitForSelector('[data-match-kit]', { timeout: 30000 })
    check(/No kit set for this game/.test(await h.text(page, '[data-match-kit]')), 'the coach on a fixture with none: it says so, and where it will show')
    await h.tap(page, '[data-kit-edit]')
    await page.waitForSelector('[data-kit-form]')
    await h.tap(page, '[data-kit-choice="alt"]')
    await h.type(page, '[data-kit-words]', 'Yellow bibs over blue')
    await h.shot(page, 'kit-form')
    await h.tap(page, '[data-kit-save]')
    await page.waitForSelector('[data-kit-field]', { timeout: 20000 })
    const k = await row(G2)
    const t2 = (await admin.from('teams').select('kit_alt').eq('id', sq.id).single()).data
    check(k.kit_field === 'alt' && t2.kit_alt === 'Yellow bibs over blue' && /Yellow bibs over blue/.test(await h.text(page, '[data-kit-card]')), 'three taps and a few words: the third kit, written once for the squad, set for this game')
    check(await h.fits(page), 'fits 375px')
    await context.close()
  }
  {
    const { context, page } = await h.open(parent, `/calendar/${G}`)
    await page.waitForSelector('[data-kit-card]', { timeout: 30000 })
    const words = await h.text(page, '[data-match-kit]')
    check(/Away: All white/.test(words) && /Keeper: Green top/.test(words) && /Bring both shirts/.test(words) && !(await page.$('[data-kit-edit]')), 'a parent on the fixture: the kit, the keeper\'s, the note, nothing to change')
    await page.$eval('[data-match-kit]', (el) => el.scrollIntoView({ block: 'center' }))
    await h.shot(page, 'kit-fixture-parent')
    await context.close()
  }
  {
    const { context, page } = await h.open(parent, `/calendar/${G}#sheet`)
    await page.waitForSelector('[data-kit-line]', { timeout: 30000 })
    check(/Kit: All white · Keeper: Green top/.test(await h.text(page, '[data-kit-line]')), 'on the team sheet: one line')
    check(await h.fits(page), 'fits 375px')
    await h.shot(page, 'kit-team-sheet')
    await context.close()
  }
  {
    const { context, page } = await h.open(parent, `/calendar/${TR}`)
    await sleep(2500)
    check(!(await page.$('[data-match-kit]')), 'a training session has no kit card')
    await context.close()
  }
} catch (e) {
  h.stopped(e)
} finally {
  await h.finish()
}
