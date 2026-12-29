// Run: BASE_URL=http://localhost:3101 node --env-file=.env.local scripts/test-hiro-13-rollover-wizard.mjs
//   (needs the app running)
//
// hiro item 13 (docs/HIRO_BUILD.md): "Season rollover wizard: players moved
// into next season's teams automatically, reviewed and confirmed on one
// screen."  Switch: `rollover_wizard`, off by default. Migration 0376.
//
//   1. switch off — nothing proposed, nothing confirmed, no row in More;
//   2. the proposal: next season's squads from this season's by age, every
//      child placed with the reason, the exceptions told apart (no team,
//      too many, playing up, playing down, money owing, the oldest group);
//   3. ONE confirm does it all: the squads, the players (one moved by hand,
//      one left out, one who was on no squad placed), the old season ended,
//      each family told ONCE in a notification that names no child;
//   4. undo: refused once the new season's first event has started; before
//      that, everybody back and the new squads gone;
//   5. a coach, a parent, another club and a stranger;
//   6. the one screen at 375px, light and dark: exceptions first, a tap to
//      change, one confirm, undo (.shots/hiro/13-*.png).
//
// The demo's own season is never rolled: the suite makes two tagged squads
// in a season of their own ("1998") with tagged children, rolls THAT into
// "1999", and removes all of it.
import { hiroSuite, DEMO_ACADEMY, sleep } from './_hiro-suite.mjs'
import { createAccount, deleteAccount, accountId } from './_account.mjs'

const KEY = 'rollover_wizard'
const TAG = 'ZZ-hiro13'
// Years long past, because a child cannot be born in the future (players_dob_sane).
const FROM = '1998'
const TO = '1999'
const FAM_EMAIL = 'zz.hiro13.family@squadroom-demo.test'
const s = await hiroSuite({ item: '13', switches: [KEY] })
const { BASE, admin, stranger, check, head, who, sessionCookie, setSwitch, phone, has, words, fits, tap, setValue, shots } = s
const { owner, coach, parent, ravens } = who

async function tidy() {
  const famId = await accountId(admin, FAM_EMAIL).catch(() => null)
  await admin.from('season_rollovers').delete().eq('academy_id', DEMO_ACADEMY).in('to_season', [TO])
  const { data: teams } = await admin.from('teams').select('id').eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  const teamIds = (teams ?? []).map((t) => t.id)
  const { data: kids } = await admin.from('players').select('id').eq('academy_id', DEMO_ACADEMY).like('full_name', `${TAG}%`)
  const kidIds = (kids ?? []).map((k) => k.id)
  if (kidIds.length) {
    await admin.from('squad_numbers').delete().in('player_id', kidIds)
    await admin.from('payments').delete().in('player_id', kidIds)
    await admin.from('players').update({ team_id: null }).in('id', kidIds)
  }
  await admin.from('payment_requests').delete().eq('academy_id', DEMO_ACADEMY).like('title', `${TAG}%`)
  if (teamIds.length) {
    await admin.from('programs').delete().in('team_id', teamIds)
    await admin.from('events').delete().in('team_id', teamIds)
    await admin.from('team_members').delete().in('team_id', teamIds)
    await admin.from('teams').delete().in('id', teamIds)
  }
  await admin.from('programs').delete().eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  if (kidIds.length) {
    await admin.from('player_guardians').delete().in('player_id', kidIds)
    await admin.from('players').delete().in('id', kidIds)
  }
  if (famId) {
    await admin.from('notification_queue').delete().eq('profile_id', famId)
    await admin.from('team_members').delete().eq('profile_id', famId)
    await admin.from('academy_members').delete().eq('profile_id', famId)
  }
  await deleteAccount(admin, FAM_EMAIL).catch(() => {})
}
await tidy()
const demoTeams = async () => (await admin.from('teams').select('id, name, season, status').eq('academy_id', DEMO_ACADEMY).not('name', 'like', `${TAG}%`).order('id')).data
const teamsBefore = await demoTeams()

try {
  await setSwitch(KEY, false)
  await createAccount(BASE, { first: TAG, last: 'Parent', email: FAM_EMAIL, mobile: '0400 913 001' })
  const famId = await accountId(admin, FAM_EMAIL)
  await admin.from('academy_members').insert({ academy_id: DEMO_ACADEMY, profile_id: famId, role: 'parent', status: 'active' })
  const team = async (name, age, capacity) => (await admin.from('teams').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} ${name}`, age_group: age, season: FROM, status: 'active', capacity }).select('id').single()).data.id
  const red = await team('U9 Red', 'U9', 2)
  const blue = await team('U11 Blue', 'U11', 16)
  const kid = async (first, born, teamId) => {
    const { data: p, error } = await admin.from('players').insert({ academy_id: DEMO_ACADEMY, full_name: `${TAG} ${first}`, dob: `${born}-05-05`, team_id: teamId }).select('id').single()
    if (error) throw new Error(`player ${first}: ${error.message}`)
    await admin.from('player_guardians').insert({ academy_id: DEMO_ACADEMY, player_id: p.id, profile_id: famId, relationship: 'parent' })
    return p.id
  }
  // In 1999 a child born 1989 is U10. Red is U9 in 1998, so U10 in 1999.
  const ava = await kid('Ava', 1989, red) // by age
  const ben = await kid('Ben', 1990, red) // a year young: playing up
  const cal = await kid('Cal', 1988, red) // a year old: playing down
  const dot = await kid('Dot', 1987, blue) // U12 in 1999, with Blue: by age
  const eve = await kid('Eve', 1989, null) // on no squad
  await admin.from('squad_numbers').insert({ academy_id: DEMO_ACADEMY, player_id: ava, season: FROM, number: 98 })
  await admin.from('payment_requests').insert({ academy_id: DEMO_ACADEMY, team_id: blue, title: `${TAG} Blue levy`, amount_cents: 5000, per_player: true })
  const wizard = async (c = owner.client, from = FROM, to = null) => (await c.rpc('rollover_wizard', { p_academy: DEMO_ACADEMY, p_from: from, ...(to ? { p_to: to } : {}) })).data
  const told = async () => (await admin.from('notification_queue').select('title, body, url, payload').eq('profile_id', famId).eq('kind', 'team_published')).data ?? []

  // ============================================================ 1. switch off
  head('1. Switch off: nothing proposed, nothing confirmed')
  {
    check((await wizard()) === null, 'the owner has no wizard')
    check((await owner.client.rpc('confirm_rollover', { p_academy: DEMO_ACADEMY, p_from: FROM, p_to: TO, p_plan: { squads: [], players: {} } })).error?.code === '42501', 'and can confirm nothing through it')
    const { data: old } = await owner.client.rpc('preview_season_plan', { p_academy: DEMO_ACADEMY, p_from: FROM, p_to: TO })
    check(old?.squads?.length === 2, 'the New season screen’s own preview answers as it always did')
  }

  // ============================================================ 2. the proposal
  head('2. Switch on: the proposal, every child placed with the reason')
  await setSwitch(KEY, true)
  let w
  {
    w = await wizard()
    check(w.from === FROM && w.to === TO && w.year === 1999, 'from 1998 the next season is proposed as 1999')
    check(w.seasons.includes(FROM), 'the seasons with active squads are offered to roll from')
    const names = w.squads.map((q) => `${q.name}|${q.age_group}`).join(' ; ')
    check(w.squads.length === 2 && names === `${TAG} U10 Red|U10 ; ${TAG} U12 Blue|U12`, 'each squad moves up an age group and its name with it, youngest first', names)
    check(w.players.length === 4 && w.players.every((p) => p.to_key === p.from_key && p.reason.length > 10), 'all four children on a squad are placed, each with a reason in words')
    const by = Object.fromEntries(w.players.map((p) => [p.name.replace(`${TAG} `, ''), p]))
    check(by.Ava.flags.every((f) => f === 'unpaid') && /Born 1989: U10 in 1999, with their squad\./.test(by.Ava.reason), 'Ava, born 1989, is U10 by age and placed with her squad: no exception but what she owes the club', by.Ava.reason)
    check(by.Ben.flags.includes('playing_up') && /U9 by age in 1999 — placed with their squad in U10 \(playing up\)/.test(by.Ben.reason), 'Ben, a year younger, is flagged playing up, and told why', by.Ben.reason)
    check(by.Cal.flags.includes('playing_down') && /playing down/.test(by.Cal.reason), 'Cal, a year older, is flagged playing down')
    check(by.Dot.flags.includes('unpaid') && by.Dot.owing_cents >= 5000 && by.Dot.flags.includes('ageing_out'), 'Dot owes at least the $50.00 levy and is in the oldest age group: both flagged', JSON.stringify([by.Dot.flags, by.Dot.owing_cents]))
    check(w.unplaced.some((u) => u.id === eve && /On no squad this season\. U10 by age in 1999\./.test(u.reason)), 'Eve, on no squad, is listed as having no team — with the age group she would be', JSON.stringify(w.unplaced.find((u) => u.id === eve)))
    check(w.last === null || w.last.to !== TO, 'no rollover of this season has been made')
    const other = await wizard(owner.client, FROM, '1998/99')
    check(other.year === null && other.players.every((p) => !p.flags.includes('playing_up') && /Stays with/.test(p.reason)), 'a season that is not a year proposes the same squads without guessing ages')
  }

  // ============================================================ 3. one confirm
  head('3. ONE confirm does it all, and families are told once')
  let res
  const plan = () => ({
    squads: w.squads.map((q) => ({ key: q.key, from: q.from, name: q.name, age_group: q.age_group, capacity: q.capacity })),
    // Ben moved by hand to Blue; Cal left out on purpose.
    players: { [ava]: `t:${red}`, [ben]: `t:${blue}`, [cal]: null, [dot]: `t:${blue}` },
    extra: { [eve]: `t:${red}` },
    intake: [],
  })
  {
    for (const [name, c] of [['a parent', parent], ['a coach', coach], ['another club', ravens]]) {
      check((await wizard(c.client)) === null && (await c.client.rpc('confirm_rollover', { p_academy: DEMO_ACADEMY, p_from: FROM, p_to: TO, p_plan: plan() })).error?.code === '42501', `${name} sees no wizard and confirms nothing`)
    }
    const r = await owner.client.rpc('confirm_rollover', { p_academy: DEMO_ACADEMY, p_from: FROM, p_to: TO, p_plan: plan() })
    res = r.data
    check(r.error == null && res.teams === 2 && res.players === 3 && res.left_out === 1 && res.placed_from_no_squad === 1, 'the owner confirms: two squads, three players moved, one left out, one placed from no squad', r.error?.message ?? JSON.stringify(res))
    const { data: nt } = await admin.from('teams').select('id, name, season, status, rolled_from').eq('academy_id', DEMO_ACADEMY).eq('season', TO).like('name', `${TAG}%`)
    const newRed = nt.find((t) => t.rolled_from === red)
    const newBlue = nt.find((t) => t.rolled_from === blue)
    check(nt.length === 2 && newRed.name === `${TAG} U10 Red` && nt.every((t) => t.status === 'active'), 'the 1999 squads exist and are active')
    const { data: old } = await admin.from('teams').select('status').in('id', [red, blue])
    check(old.every((t) => t.status === 'ended'), 'the 1998 squads have ended')
    const { data: pl } = await admin.from('players').select('id, team_id').in('id', [ava, ben, cal, dot, eve])
    const at = Object.fromEntries(pl.map((p) => [p.id, p.team_id]))
    check(at[ava] === newRed.id && at[ben] === newBlue.id && at[cal] === null && at[dot] === newBlue.id && at[eve] === newRed.id, 'every child is where the plan said: Ava and Eve in Red, Ben and Dot in Blue, Cal on no squad')
    const { data: num } = await admin.from('squad_numbers').select('number').eq('player_id', ava).eq('season', TO).maybeSingle()
    check(num?.number === 98, 'Ava keeps her number 98 in the new season')
    const { count: progs } = await admin.from('programs').select('id', { count: 'exact', head: true }).in('team_id', [newRed.id, newBlue.id])
    check(progs === 2, 'each new squad has its registration open')
    const t = await told()
    check(res.families_told >= 1 && t.length === 1, `the family of four children is told ONCE (${res.families_told} adults told in all)`, JSON.stringify(t))
    check(t[0]?.title === 'Teams for 1999 are set' && t[0].url === '/teams' && !/Ava|Ben|Dot|Eve|Cal/.test(`${t[0].title} ${t[0].body}`), 'in a notification that names no child and opens Teams')
    const again = await owner.client.rpc('confirm_rollover', { p_academy: DEMO_ACADEMY, p_from: FROM, p_to: TO, p_plan: plan() })
    check(again.error != null, 'the same season cannot be rolled twice', again.error?.message)
    check(JSON.stringify(await demoTeams()) === JSON.stringify(teamsBefore), 'none of the demo’s own squads was touched')
  }

  // ============================================================ 4. undo
  head('4. Undo: until the new season’s first event')
  {
    const w2 = await wizard(owner.client, TO)
    check(w2.last?.id === res.rollover_id && w2.last.can_undo === true && w2.last.first_event_at === null, 'the wizard shows the rollover and that it can still be undone')
    const { data: nt } = await admin.from('teams').select('id').eq('academy_id', DEMO_ACADEMY).eq('season', TO).like('name', `${TAG}%`)
    // A future event does not stop it; one that has started does.
    await admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: nt[0].id, title: `${TAG} first training`, type: 'training', starts_at: new Date(Date.now() + 7 * 864e5).toISOString() })
    check((await wizard(owner.client, TO)).last.can_undo === true && (await wizard(owner.client, TO)).last.first_event_at !== null, 'a first training next week: still undoable, and the wizard says until when')
    const { data: ev } = await admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: nt[0].id, title: `${TAG} started`, type: 'training', starts_at: new Date(Date.now() - 3600e3).toISOString() }).select('id').single()
    const no = await owner.client.rpc('undo_rollover', { p_rollover: res.rollover_id })
    check(/The new season has started/.test(no.error?.message ?? ''), 'once an event of the new season has started the undo is refused, in a sentence', no.error?.message)
    check((await wizard(owner.client, TO)).last.can_undo === false, 'and the wizard no longer offers it')
    await admin.from('events').delete().eq('id', ev.id)
    check((await parent.client.rpc('undo_rollover', { p_rollover: res.rollover_id })).error?.code === '42501' && (await ravens.client.rpc('undo_rollover', { p_rollover: res.rollover_id })).error?.code === '42501', 'a parent and another club can undo nothing')
    const un = await owner.client.rpc('undo_rollover', { p_rollover: res.rollover_id })
    check(un.error == null && un.data.players_back === 5 && un.data.squads_removed === 2 && un.data.events_removed === 1, 'the owner undoes it: five children back, two squads removed, the scheduled training with them', un.error?.message ?? JSON.stringify(un.data))
    const { data: pl } = await admin.from('players').select('id, team_id').in('id', [ava, ben, cal, dot, eve])
    const at = Object.fromEntries(pl.map((p) => [p.id, p.team_id]))
    check(at[ava] === red && at[ben] === red && at[cal] === red && at[dot] === blue && at[eve] === null, 'every child is exactly where they were')
    const { data: old } = await admin.from('teams').select('status').in('id', [red, blue])
    const { count: gone } = await admin.from('teams').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).eq('season', TO).like('name', `${TAG}%`)
    check(old.every((t) => t.status === 'active') && gone === 0, 'the 1998 squads are active again and the 1999 ones are gone')
    const { count: nums } = await admin.from('squad_numbers').select('id', { count: 'exact', head: true }).eq('player_id', ava).eq('season', TO)
    check(nums === 0, 'the carried number is taken back')
    const t = await told()
    check(t.length === 2 && t.some((n) => n.title === 'Teams for 1999 are being redone'), 'the family is told once more, in as few words')
    check((await owner.client.rpc('undo_rollover', { p_rollover: res.rollover_id })).error != null, 'an undone rollover cannot be undone again')
    check((await wizard()).squads.every((q) => !q.already_rolled), 'and the season can be proposed afresh')
  }

  // ============================================================ 5. strangers
  head('5. A stranger')
  {
    check((await stranger.rpc('rollover_wizard', { p_academy: DEMO_ACADEMY })).error != null && (await stranger.rpc('undo_rollover', { p_rollover: res.rollover_id })).error != null, 'can call nothing')
    const t = await owner.client.from('season_rollovers').select('id').limit(1)
    check(t.error != null || (t.data ?? []).length === 0, 'the record is read by no browser, the owner’s included')
  }

  // ============================================================ 6. the screen
  head('6. The one screen at 375px, light and dark')
  {
    await admin.from('notification_queue').delete().eq('profile_id', famId)
    const o = await phone(sessionCookie(owner))
    await o.go('/more', '[data-more-row="rollover_wizard"]')
    check(await has(o.page, '[data-more-row="rollover_wizard"]'), 'More has a "New season wizard" row')
    await tap(o.page, '[data-more-row="rollover_wizard"]')
    await o.page.waitForSelector('[data-rollover-seasons]', { timeout: 30000 }).catch(() => null)
    await sleep(500)
    // The suite's own season (the demo's is never rolled).
    await setValue(o.page, '[data-rollover-from]', FROM)
    await o.page.waitForSelector(`[data-rollover-squad="t:${red}"]`, { timeout: 30000 }).catch(() => null)
    await sleep(600)
    const order = await o.page.evaluate(() => {
      const ex = document.querySelector('[data-rollover-exceptions]')
      const sq = document.querySelector('[data-rollover-squads]')
      return ex && sq ? Boolean(ex.compareDocumentPosition(sq) & Node.DOCUMENT_POSITION_FOLLOWING) : null
    })
    check(order === true, 'the exceptions come first, the squads after')
    // The demo's own club-wide fees are owed by the suite's children too, so the count is the database's.
    const owing = (await wizard()).players.filter((p) => p.flags.includes('unpaid')).length
    const n = (k) => o.page.$eval(`[data-rollover-exception="${k}"]`, (e) => Number(e.getAttribute('data-n'))).catch(() => 0)
    check((await n('no_team')) >= 1 && (await n('too_many')) === 1 && (await n('playing_up')) === 1 && (await n('playing_down')) === 1 && (await n('unpaid')) === owing, 'no team, too many (three for two places), playing up, playing down and money owing are each counted', JSON.stringify({ no: await n('no_team'), many: await n('too_many'), up: await n('playing_up'), down: await n('playing_down'), unpaid: await n('unpaid') }))
    check(await fits(o.page), 'it fits a 375px phone')
    await shots(o.page, 'wizard')
    await o.page.$eval('[data-rollover-exception="playing_up"] button', (b) => { b.scrollIntoView({ block: 'center' }); b.click() })
    await sleep(300)
    const reason = await words(o.page, '[data-rollover-exception="playing_up"]')
    check(/Ben/.test(reason) && /playing up/.test(reason), 'an exception opens to the child and the reason', reason.slice(0, 200))
    check((await o.page.$eval(`[data-rollover-player="${ben}"]`, (e) => e.getAttribute('draggable'))) === 'true', 'a child can be dragged (and tapped)')
    await tap(o.page, `[data-rollover-exception="playing_up"] [data-rollover-player="${ben}"] [data-rollover-move]`)
    await o.page.waitForSelector('[data-rollover-move-sheet]', { timeout: 10000 }).catch(() => null)
    await sleep(300)
    await shots(o.page, 'move', '[data-rollover-move-sheet]')
    await tap(o.page, `[data-rollover-to-squad="t:${blue}"]`)
    await sleep(400)
    check((await n('too_many')) === 0 && (await n('playing_up')) === 1, 'a tap moves Ben to Blue: Red is no longer over, and Ben is still counted as playing up', JSON.stringify({ many: await n('too_many'), up: await n('playing_up') }))
    check(Number(await o.page.$eval(`[data-rollover-squad="t:${red}"] [data-rollover-count]`, (e) => e.getAttribute('data-rollover-count'))) === 2, 'Red now shows two players')
    await o.page.$eval(`[data-rollover-squad="t:${red}"] details`, (d) => { d.open = true })
    await shots(o.page, 'squads', `[data-rollover-squad="t:${red}"]`)
    const label = await words(o.page, '[data-rollover-confirm]')
    check(/Confirm 1999: 2 squads, 4 players/.test(label), 'ONE button says what will happen: "Confirm 1999: 2 squads, 4 players"', label)
    await tap(o.page, '[data-rollover-confirm]')
    await o.page.waitForSelector('[data-rollover-confirm-sheet]', { timeout: 10000 }).catch(() => null)
    await sleep(300)
    const sheet = await words(o.page, '[data-rollover-confirm-sheet]')
    check(/2 new squads for 1999/.test(sheet) && /Tell families — one notification each/.test(sheet) && /undo this until the new season.s first event/.test(sheet), 'it asks once: what is made, that families are told once, and that it can be undone', sheet.slice(0, 240))
    await shots(o.page, 'confirm', '[data-rollover-confirm-sheet]')
    await tap(o.page, '[data-rollover-yes]')
    await o.page.waitForSelector('[data-rollover-done]', { timeout: 30000 }).catch(() => null)
    await sleep(600)
    check(/1999 is set: 2 squads, 4 players placed/.test(await words(o.page, '[data-rollover-done]')), 'confirmed from the screen — More, Confirm, Yes: three taps once the season is chosen', await words(o.page, '[data-rollover-done]'))
    const { data: pl } = await admin.from('players').select('id, team_id').eq('id', ben).single()
    const { data: nb } = await admin.from('teams').select('id').eq('rolled_from', blue).eq('season', TO).maybeSingle()
    check(nb && pl.team_id === nb.id, 'and Ben is in next season’s Blue, as tapped')
    check((await told()).length === 1, 'the family was told once')
    check(await has(o.page, '[data-rollover-undo]'), 'the screen now offers Undo')
    await shots(o.page, 'done', '[data-rollover-last]')
    await tap(o.page, '[data-rollover-undo]')
    await o.page.waitForSelector('[data-rollover-undo-sheet]', { timeout: 10000 }).catch(() => null)
    await sleep(300)
    await shots(o.page, 'undo', '[data-rollover-undo-sheet]')
    await tap(o.page, '[data-rollover-undo-yes]')
    await o.page.waitForSelector('[data-rollover-done]', { timeout: 30000 }).catch(() => null)
    await sleep(800)
    check(/Undone: 4 players back/.test(await words(o.page, '[data-rollover-done]')), 'and undoes it from the screen', await words(o.page, '[data-rollover-done]'))
    const { data: back } = await admin.from('players').select('team_id').eq('id', ben).single()
    check(back.team_id === red, 'Ben is back in Red')
    await o.context.close()

    const c = await phone(sessionCookie(coach))
    await c.go('/admin/rollover', 'body')
    await sleep(1200)
    check(await has(c.page, '[data-rollover-refused]') && !(await has(c.page, '[data-rollover-squads]')), 'a coach who opens the address is told who it is for')
    await c.context.close()

    await setSwitch(KEY, false)
    const o2 = await phone(sessionCookie(owner))
    await o2.go('/more', '[data-more]')
    check(!(await has(o2.page, '[data-more-row="rollover_wizard"]')), 'switch off: no wizard in More')
    await o2.go('/admin/rollover', 'body')
    await sleep(1000)
    check(!(await has(o2.page, '[data-rollover]')), 'the address draws nothing')
    await o2.go('/admin/season', 'body')
    await sleep(1500)
    check(/season/i.test(await words(o2.page)) && !(await has(o2.page, '[data-rollover-squads]')) && !(await has(o2.page, '[data-rollover-seasons]')), 'and the New season screen is there as before', (await words(o2.page)).slice(0, 200))
    await o2.go('/more/features', 'body')
    check(/Rollover wizard/i.test(await words(o2.page)), 'More → Add features offers "Rollover wizard"')
    await shots(o2.page, 'add-features')
    await o2.context.close()
  }
} catch (e) {
  s.bad(`the suite stopped: ${e.stack ?? e.message}`)
} finally {
  await s.finish()
  await tidy()
  await s.restoreSwitches()
  check(JSON.stringify(await demoTeams()) === JSON.stringify(teamsBefore), 'the demo’s own squads are exactly as found')
  const { count: left } = await admin.from('teams').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  const { count: left2 } = await admin.from('season_rollovers').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).eq('to_season', TO)
  check(left === 0 && left2 === 0, 'and nothing of the suite’s is left')
}
s.verdict()
