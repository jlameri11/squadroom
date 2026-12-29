// Run: BASE_URL=http://localhost:3102 node --env-file=.env.local scripts/test-hiro-34-career-record.mjs
//   (needs the app running). SHOTS=0 skips the screenshots.
//
// hiro item 34 (0480): "Career record across seasons: minutes, goals,
// assists, Player of the Match."
//
//   1. The gate: the club's switch AND the team's Coach Pro.
//   2. A row a season and squad, and the totals: games, minutes, goals,
//      assists, Player of the Match, cards — following the player from last
//      season's squad into this season's.
//   3. For the coaches and the child's own family (the same helper as a
//      development plan); nobody else.
//   4. In a browser at 375px: the child's card.
//
// The demo is left as found.
import { hiro, U8, OWNER, LEO, sleep } from './_hiro.mjs'

const TAG = 'TEST:: career34'
const h = await hiro({ item: '34', hold: { career_record: true, safety_gates: false } })
const { admin, anon, coach, parent, parent2, other, check, head, DEMO_ACADEMY } = h

const tidy = async () => {
  await admin.from('events').delete().like('title', `${TAG}%`)
  const { data: ts } = await admin.from('teams').select('id').eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  await admin.from('teams').delete().eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  // The activity log's line about a squad the suite made goes with it.
  if (ts?.length) await admin.from('activity_log').delete().in('subject_id', ts.map((t) => t.id))
}
h.tidies.push(tidy)
await tidy()
const statsBefore = (await admin.from('event_player_stats').select('event_id').eq('player_id', LEO)).data ?? []
if (statsBefore.length) { console.log(`  Leo already has ${statsBefore.length} stat rows in the demo — this suite's totals are exact and expect none`); process.exit(1) }

const makeGame = async (team, name, daysAgo) => {
  const t0 = Math.floor((Date.now() - daysAgo * 864e5) / 1000) * 1000
  const { data, error } = await admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: team, type: 'match', title: `${TAG} ${name}`, opponent: 'Career34 FC', venue: 'Test Oval 34', starts_at: new Date(t0).toISOString(), ends_at: new Date(t0 + 3600e3).toISOString(), created_by: OWNER }).select('id').single()
  if (error) throw new Error(error.message)
  return data.id
}
const stat = async (event, goals, assists, minutes, potm = false) => { const r = await admin.from('event_player_stats').upsert({ academy_id: DEMO_ACADEMY, event_id: event, player_id: LEO, goals, assists, minutes, potm }); if (r.error) throw new Error(r.error.message) }
const career = (who, p = LEO) => who.client.rpc('player_career', { p_player: p })

try {
  await h.holdAll()
  // Last season's squad (ended), and two seasons of games.
  const { data: old, error: te } = await admin.from('teams').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} U7 Blue`, age_group: 'U7', season: '2025', status: 'ended' }).select('id').single()
  if (te) throw new Error(te.message)
  const a1 = await makeGame(old.id, '2025 one', 420); const a2 = await makeGame(old.id, '2025 two', 400)
  const b1 = await makeGame(U8, '2026 one', 20); const b2 = await makeGame(U8, '2026 two', 6)
  await stat(a1, 2, 0, 30, true); await stat(a2, 0, 1, 25)
  await stat(b1, 1, 2, 40); await stat(b2, 3, 0, 35, true)
  const base = (await admin.from('events').select('id').eq('team_id', U8)).data.length // for nothing: just proves the read works
  await admin.from('event_ticker').insert({ academy_id: DEMO_ACADEMY, event_id: b1, kind: 'yellow', minute: 10, player_id: LEO, created_by: OWNER })
  await admin.from('event_ticker').insert({ academy_id: DEMO_ACADEMY, event_id: b2, kind: 'red', minute: 30, player_id: LEO, created_by: OWNER })

  head('1. The gate')
  await h.setSwitch('career_record', false)
  let r = await career(parent)
  check(h.refused(r), 'switch off: the database refuses the career record')
  await h.setSwitch('career_record', true)
  r = await career(coach)
  const r0 = await career(parent)
  check(h.refused(r) && h.refused(r0), 'switch on without Coach Pro: neither the coach nor the family reads it')
  await h.lend()

  head('2. Season by season, and the totals')
  r = await career(parent)
  const c = r.data
  const s25 = c?.seasons?.find((s) => s.season === '2025')
  const s26 = c?.seasons?.find((s) => s.season === '2026')
  check(!r.error && c.seasons.length === 2 && c.seasons[0].season === '2026' && s26.current === true && s25.team.endsWith('U7 Blue') && s25.current === false,
    'two rows: this season in this squad, and last season in the squad the player came from — the record follows the player', r.error?.message)
  check(s25.games === 2 && s25.minutes === 55 && s25.goals === 2 && s25.assists === 1 && s25.potm === 1 && s25.yellows === 0, 'last season: 2 games, 55 minutes, 2 goals, 1 assist, Player of the Match once', JSON.stringify(s25))
  check(s26.goals === 4 && s26.assists === 2 && s26.minutes === 75 && s26.potm === 1 && s26.yellows === 1 && s26.reds === 1 && s26.games >= 2, `this season: ${s26.games} games, 75 minutes, 4 goals, 2 assists, Player of the Match once, a yellow and a red`, JSON.stringify(s26))
  const t = c.totals
  check(t.seasons === 2 && t.teams === 2 && t.goals === 6 && t.assists === 3 && t.minutes === 130 && t.potm === 2 && t.yellows === 1 && t.reds === 1 && t.games === s25.games + s26.games, `the totals add the seasons up: ${t.games} games, 130 minutes, 6 goals, 3 assists, 2 Player of the Match, 2 cards`, JSON.stringify(t))
  check(base > 0 && !JSON.stringify(c).includes('"players"'), 'it is the one child\'s record and holds nobody else')

  head('3. Who reads it')
  const asCoach = await career(coach)
  const doors = []
  for (const [who, cl, target] of [['Leo\'s parent, for another child', parent.client, null], ['another family', parent2.client, LEO], ['another club', other.client, LEO], ['a stranger', anon, LEO]]) {
    const id = target ?? (await admin.from('players').select('id').eq('team_id', U8).neq('id', LEO).not('id', 'in', `(${(await admin.from('player_guardians').select('player_id').eq('profile_id', parent.session.user.id)).data.map((g) => g.player_id).join(',')})`).limit(1)).data[0].id
    const a = await cl.rpc('player_career', { p_player: id })
    doors.push(`${who}: ${Boolean(a.error)}`)
  }
  check(!asCoach.error && asCoach.data.totals.goals === 6 && doors.every((d) => d.endsWith('true')), 'the squad\'s coach reads it; another child\'s is refused to a parent, and another family, another club and a stranger read none', doors.join('; '))

  head('4. In a browser, 375 × 812')
  {
    const { context, page } = await h.open(parent, `/card/${LEO}`)
    await page.waitForSelector('[data-career] [data-career-seasons]', { timeout: 30000 })
    const body = await h.text(page, '[data-career]')
    check(/Leo at Demo Academy/i.test(body) && /2 seasons/i.test(body) && /Player of the Match/.test(body) && /2025 · .*U7 Blue/.test(body) && /2026 · U8 SPL/.test(body) && /1 yellow, 1 red/.test(body), 'on the child\'s card the family sees the totals and a row a season with its squad')
    check(await h.fits(page), 'no sideways scroll at 375px')
    await page.$eval('[data-career]', (el) => el.scrollIntoView({ block: 'start' }))
    await page.evaluate(() => window.scrollBy(0, -72))
    await h.shot(page, 'card-family')
    await context.close()
  }
  {
    const { context, page } = await h.open(parent2, `/card/${LEO}`)
    await sleep(2500)
    check(await page.$('[data-career]') === null, 'another family opening the card\'s address sees no career record')
    await context.close()
  }
  await h.unlend()
  {
    const { context, page } = await h.open(coach, `/card/${LEO}`)
    await page.waitForSelector('[data-coach-pro-lock="Career record"]', { timeout: 30000 })
    check(/The career record is part of Coach Pro/.test(await h.text(page, '[data-coach-pro-lock="Career record"]')), 'switch on without Coach Pro: the one-line lock for the coach')
    await h.shot(page, 'lock')
    await context.close()
    const p = await h.open(parent, `/card/${LEO}`)
    await sleep(3000)
    check(await p.page.$('[data-career]') === null && await p.page.$('[data-coach-pro-lock]') === null, 'and nothing for the family')
    await p.context.close()
  }
  await h.setSwitch('career_record', false)
  {
    const { context, page } = await h.open(coach, `/card/${LEO}`)
    await sleep(3000)
    check(await page.$('[data-career]') === null && await page.$('[data-coach-pro-lock="Career record"]') === null && !/Career record/i.test(await h.text(page)), 'switch off: nothing on the card')
    await context.close()
  }
} catch (e) {
  h.stopped(e)
} finally {
  await h.finish()
}
