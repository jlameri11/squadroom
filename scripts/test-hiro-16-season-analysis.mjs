// Run: BASE_URL=http://localhost:3101 node --env-file=.env.local scripts/test-hiro-16-season-analysis.mjs
//   (needs the app running)
//
// hiro item 16 (docs/HIRO_BUILD.md): "Season analysis for the committee:
// participation, attendance, results, ladder positions, finals-chance
// outlook per team, with a plain-English AI summary (staff only)."
// Switch: `season_analysis`, off by default. Migration 0385.
//
//   1. switch off — nothing;
//   2. the numbers, each from real rows: participation, attendance,
//      results, the ladder position;
//   3. the finals outlook is arithmetic: made / in a place / can (needs N
//      wins) / cannot / missed, with its working in words — never a chance;
//   4. the summary in words is made by rule, with no API call, and names
//      no person; nor does what an AI rewrite would be sent;
//   5. the AI rewrite is optional, staff only and limited by the database.
//      THIS SUITE NEVER CALLS IT (no money on API keys in tests): it asks
//      only whether it is offered, and counts the limit;
//   6. a coach, a parent, another club and a stranger;
//   7. the screen at 375px, light and dark (.shots/hiro/16-*.png).
//
// Demo Academy only; one tagged squad, its games, register and a tagged
// competition of four, all removed.
import { hiroSuite, DEMO_ACADEMY, sleep } from './_hiro-suite.mjs'
import { seasonSummary, outlookWords, rewriteFacts } from '../lib/season-summary.ts'

const KEY = 'season_analysis'
const TAG = 'ZZ-hiro16'
const s = await hiroSuite({ item: '16', switches: [KEY] })
const { admin, stranger, check, head, who, cookieOf, sessionCookie, get, setSwitch, phone, has, words, fits, tap, setValue, shots } = s
const { owner, coach, parent, ravens } = who

async function tidy() {
  await admin.from('season_ai_rewrites').delete().eq('academy_id', DEMO_ACADEMY)
  const { data: comps } = await admin.from('competitions').select('id').eq('organiser_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  for (const c of comps ?? []) {
    await admin.from('fixtures').delete().eq('competition_id', c.id)
    await admin.from('competition_entries').delete().eq('competition_id', c.id)
    await admin.from('competitions').delete().eq('id', c.id)
  }
  const { data: teams } = await admin.from('teams').select('id').eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  const teamIds = (teams ?? []).map((t) => t.id)
  const { data: kids } = await admin.from('players').select('id').eq('academy_id', DEMO_ACADEMY).like('full_name', `${TAG}%`)
  const kidIds = (kids ?? []).map((k) => k.id)
  if (kidIds.length) {
    await admin.from('event_attendance').delete().in('player_id', kidIds)
    await admin.from('players').update({ team_id: null }).in('id', kidIds)
  }
  if (teamIds.length) {
    await admin.from('events').delete().in('team_id', teamIds)
    await admin.from('team_members').delete().in('team_id', teamIds)
    await admin.from('teams').delete().in('id', teamIds)
  }
  if (kidIds.length) await admin.from('players').delete().in('id', kidIds)
}
await tidy()

try {
  await setSwitch(KEY, false)
  const analysis = async (c = owner.client, places = 4) => (await c.rpc('season_analysis', { p_academy: DEMO_ACADEMY, p_places: places })).data

  // ------------------------------------------------------------ what it works on
  const { data: team, error: tErr } = await admin.from('teams').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} U13 Gold`, age_group: 'U13', season: '2026', status: 'active' }).select('id').single()
  if (tErr) throw new Error(`team: ${tErr.message}`)
  const kids = []
  for (const first of ['Ada', 'Bix']) {
    const { data: p } = await admin.from('players').insert({ academy_id: DEMO_ACADEMY, full_name: `${TAG} ${first}`, dob: '2013-05-05', team_id: team.id }).select('id').single()
    kids.push(p.id)
  }
  const at = (d) => new Date(Date.now() + d * 864e5).toISOString()
  // Two friendlies with a result: a 3–1 win and a 1–1 draw. One training with four register marks: three there.
  await admin.from('events').insert([
    { academy_id: DEMO_ACADEMY, team_id: team.id, title: `${TAG} friendly 1`, type: 'match', opponent: 'Rovers', starts_at: at(-10), our_score: 3, their_score: 1, venue: `${TAG} Oval` },
    { academy_id: DEMO_ACADEMY, team_id: team.id, title: `${TAG} friendly 2`, type: 'match', opponent: 'United', starts_at: at(-5), our_score: 1, their_score: 1, venue: `${TAG} Oval` },
  ])
  const { data: tr } = await admin.from('events').insert([
    { academy_id: DEMO_ACADEMY, team_id: team.id, title: `${TAG} training 1`, type: 'training', starts_at: at(-3), venue: `${TAG} Oval` },
    { academy_id: DEMO_ACADEMY, team_id: team.id, title: `${TAG} training 2`, type: 'training', starts_at: at(-2), venue: `${TAG} Oval` },
  ]).select('id')
  for (const [e, k, status] of [[0, 0, 'present'], [0, 1, 'late'], [1, 0, 'present'], [1, 1, 'absent']]) {
    await admin.from('event_attendance').insert({ academy_id: DEMO_ACADEMY, event_id: tr[e].id, player_id: kids[k], status, marked_by: owner.session.user.id })
  }
  // A competition of four, a win is 3: the leader has won all three (9); ours and two others have 0 with two to play.
  const { data: comp, error: cErr } = await admin.from('competitions').insert({ organiser_id: DEMO_ACADEMY, name: `${TAG} Cup`, type: 'season', season: '2026', status: 'active', mode: 'managed', visibility: 'participants', created_by: owner.session.user.id }).select('id').single()
  if (cErr) throw new Error(`competition: ${cErr.message}`)
  const { data: entries, error: eErr } = await admin.from('competition_entries').insert([
    { competition_id: comp.id, academy_id: DEMO_ACADEMY, team_id: team.id, display_name: `${TAG} Gold`, division: 'U13' },
    { competition_id: comp.id, academy_id: null, team_id: null, display_name: `${TAG} Bears`, division: 'U13' },
    { competition_id: comp.id, academy_id: null, team_id: null, display_name: `${TAG} Cats`, division: 'U13' },
    { competition_id: comp.id, academy_id: null, team_id: null, display_name: `${TAG} Dogs`, division: 'U13' },
  ]).select('id, display_name')
  if (eErr) throw new Error(`entries: ${eErr.message}`)
  const id = (n) => entries.find((e) => e.display_name === `${TAG} ${n}`).id
  const fx = (h, a, day, hs, as) => ({ competition_id: comp.id, division: 'U13', round: 'R', home_entry_id: id(h), away_entry_id: id(a), starts_at: at(day), status: hs == null ? 'scheduled' : 'final', home_score: hs, away_score: as, stage: 'group' })
  // The leader's wins are over the other two; ours has not met it — so ours is level on 0 with two to play.
  const { error: fErr } = await admin.from('fixtures').insert([fx('Cats', 'Bears', -9, 2, 0), fx('Cats', 'Dogs', -8, 2, 0)])
  if (fErr) throw new Error(`fixtures: ${fErr.message}`)
  const { error: f2Err } = await admin.from('fixtures').insert([fx('Gold', 'Bears', 20, null, null), fx('Gold', 'Dogs', 27, null, null), fx('Gold', 'Cats', 34, null, null), fx('Bears', 'Dogs', 41, null, null)].map(({ home_score, away_score, ...r }) => r))
  if (f2Err) throw new Error(`fixtures to come: ${f2Err.message}`)

  // ============================================================ 1. switch off
  head('1. Switch off: nothing')
  check((await analysis()) === null, 'the owner gets no analysis')
  check((await owner.client.rpc('season_ai_take', { p_academy: DEMO_ACADEMY })).error?.code === '42501', 'and no AI rewrite can be counted')

  // ============================================================ 2. the numbers
  head('2. Switch on: the numbers, from real rows')
  await setSwitch(KEY, true)
  let a, mine
  {
    a = await analysis()
    const { count: active } = await admin.from('teams').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).eq('status', 'active')
    check(a && a.club === 'Demo Academy' && a.teams.length === active, `a row for every active squad (${active})`)
    mine = a.teams.find((t) => t.id === team.id)
    check(mine.roster === 2 && mine.matches >= 2 && mine.trainings === 2, 'participation: 2 players, the games played and 2 training sessions', JSON.stringify({ r: mine.roster, m: mine.matches, t: mine.trainings }))
    check(mine.attendance.marked === 4 && mine.attendance.there === 3 && mine.attendance.rate === 75, 'attendance: 3 of 4 register marks present or late = 75%', JSON.stringify(mine.attendance))
    check(mine.scores_shown === (mine.results !== null), 'results are given exactly where scores are kept for the age group')
    if (mine.results) check(mine.results.played === 2 && mine.results.won === 1 && mine.results.drawn === 1 && mine.results.lost === 0 && mine.results.gf === 4 && mine.results.ga === 2, 'results: a win and a draw, goals 4–2', JSON.stringify(mine.results))
    const u8 = a.teams.find((t) => t.id === '00000000-0000-0000-0000-0000000d0008')
    const { count: u8n } = await admin.from('players').select('id', { count: 'exact', head: true }).eq('team_id', '00000000-0000-0000-0000-0000000d0008')
    check(u8?.roster === u8n, 'the demo’s own U8s show their real roster')
    check(a.teams.every((t) => t.attendance.marked > 0 ? t.attendance.rate === Math.round((100 * t.attendance.there) / t.attendance.marked) : t.attendance.rate === null), 'every squad’s rate is its own marks, and a squad with none has no figure')
    check(a.teams.every((t) => t.scores_shown || (t.results === null && t.competitions.length === 0)), 'an age group whose scores are not kept has no results, ladder or outlook')
  }

  // ============================================================ 3. the outlook
  head('3. The finals outlook is arithmetic')
  {
    const o4 = mine.competitions.find((c) => c.competition_id === comp.id)
    check(o4 && o4.teams === 4 && o4.places === 4 && o4.places_from === 'assumed' && o4.state === 'made' && o4.every_team_through, 'with four places for four teams, every team goes through — and it says the places are an assumption (no finals are drawn)', JSON.stringify(o4))
    const a1 = (await analysis(owner.client, 1)).teams.find((t) => t.id === team.id).competitions.find((c) => c.competition_id === comp.id)
    // One place: the leader has 6 from 2 with one to play; ours has 0 with three to play, best possible 9.
    check(a1.state === 'can' && a1.points === 0 && a1.games_left === 3 && a1.best_possible === 9 && a1.last_place_points === 6 && a1.needs_wins === 2, 'one place: ours can still make it — best possible 9, the place is on 6, so at least 2 wins from 3', JSON.stringify(a1))
    const w = outlookWords(a1)
    check(/Can still make the finals: it needs at least 2 wins from its 3 games to reach the 6 points that 1st place has now \(6 points away\)/.test(w) && /worked out as if the top 1 go through/.test(w), 'and the sentence shows the working', w)
    check(!/%|chance|likely|probab|odds/i.test(w), 'no percentage, chance or likelihood in it')
    // The leader wins its last game against ours: 9 points, out of reach of a side whose best is now 6.
    await admin.from('fixtures').update({ status: 'final', home_score: 0, away_score: 1 }).eq('competition_id', comp.id).eq('home_entry_id', id('Gold')).eq('away_entry_id', id('Cats'))
    const b1 = (await analysis(owner.client, 1)).teams.find((t) => t.id === team.id).competitions.find((c) => c.competition_id === comp.id)
    check(b1.state === 'cannot' && b1.best_possible === 6, 'after losing to the leader: cannot — its best possible is 6 and one team already has more', JSON.stringify(b1))
    check(/Cannot make the finals: its best possible total is 6 points, and 1 team already has more/.test(outlookWords(b1)), 'said as arithmetic', outlookWords(b1))
    const b2 = (await analysis(owner.client, 2)).teams.find((t) => t.id === team.id).competitions.find((c) => c.competition_id === comp.id)
    check(['can', 'in_place'].includes(b2.state), `with two places it is still alive (${b2.state})`)
    check((await owner.client.rpc('season_analysis', { p_academy: DEMO_ACADEMY, p_places: 0 })).error != null, 'a number of places that makes no sense is refused')
    a = await analysis()
  }

  // ============================================================ 4. in words
  head('4. The summary in words: by rule, no API call, no names')
  {
    const text = seasonSummary(a)
    const all = text.join(' ')
    check(text.length >= 3 && /Demo Academy has \d+ squads and \d+ players/.test(text[0]), 'it opens with the club’s squads and players: ' + text[0])
    check(/Attendance is \d+% across the club: \d+ of \d+ register marks/.test(all), 'attendance with the counts it comes from')
    check(/won \d+, drawn \d+ and lost \d+/.test(all), 'results')
    check(/This is arithmetic from points and games left, not a prediction\./.test(all), 'the finals outlook is said to be arithmetic, not a prediction')
    check(!/\bchance|likely|probab|odds\b/i.test(all), 'no chance, likelihood or odds anywhere')
    const { data: people } = await admin.from('players').select('full_name').eq('academy_id', DEMO_ACADEMY).limit(1000)
    const { data: adults } = await admin.from('academy_members').select('profiles(full_name)').eq('academy_id', DEMO_ACADEMY).limit(1000)
    const names = [...(people ?? []).map((p) => p.full_name), ...(adults ?? []).map((m) => m.profiles?.full_name)].filter((n) => n && n.length > 5)
    const facts = rewriteFacts(a)
    check(names.length > 20 && names.every((n) => !all.includes(n) && !facts.includes(n) && !JSON.stringify(a).includes(n)), `no child’s or adult’s name (${names.length} checked) in the numbers, the summary, or what a rewrite would be sent`)
    check(/"squad":/.test(facts) && facts.includes(`${TAG} U13 Gold`) && !/profile|guardian|email|phone|dob/i.test(facts), 'what a rewrite would be sent is squads and numbers')
    check(seasonSummary({ club: 'X FC', places_assumed: 4, teams: [] })[0] === 'X FC has no active squads this season, so there is nothing to sum up yet.', 'a club with no squads gets an honest line, not an empty box')
  }

  // ============================================================ 5. the AI rewrite
  head('5. The AI rewrite: optional, limited by the database, and never called here')
  {
    const res = await get('/api/season-analysis/rewrite', cookieOf(owner))
    const body = await res.json().catch(() => ({}))
    check(res.status === 200 && typeof body.available === 'boolean', `the screen can ask whether a rewrite is offered on this server (${body.available}) — that spends nothing`)
    check((await get('/api/season-analysis/rewrite')).status === 401, 'signed out, even that is refused')
    const takes = []
    for (let i = 0; i < 6; i++) takes.push(await owner.client.rpc('season_ai_take', { p_academy: DEMO_ACADEMY }))
    check(takes.slice(0, 5).every((t) => t.error == null) && takes[0].data === 4 && takes[4].data === 0, 'the database counts five rewrites a club a day')
    check(/five AI rewrites for today/.test(takes[5].error?.message ?? ''), 'and refuses the sixth, in a sentence')
    for (const [name, c] of [['a parent', parent], ['a coach', coach], ['another club', ravens]]) check((await c.client.rpc('season_ai_take', { p_academy: DEMO_ACADEMY })).error?.code === '42501', `${name} cannot take one`)
    console.log('  \x1b[33m!\x1b[0m the POST that calls the model is NOT exercised by this suite, by rule (no money on API keys in tests)')
  }

  // ============================================================ 6. others
  head('6. A coach, a parent, another club and a stranger')
  {
    for (const [name, c] of [['a coach', coach], ['a parent', parent], ['another club', ravens]]) { const got = await analysis(c.client); check(got === null, `${name} gets nothing`, JSON.stringify(got)?.slice(0, 200)) }
    check((await stranger.rpc('season_analysis', { p_academy: DEMO_ACADEMY })).error != null, 'a stranger cannot call it')
    const t = await owner.client.from('season_ai_rewrites').select('id').limit(1)
    check(t.error != null || (t.data ?? []).length === 0, 'the rewrite count is read by no browser')
  }

  // ============================================================ 7. the screen
  head('7. The screen at 375px, light and dark')
  {
    const o = await phone(sessionCookie(owner))
    // The suite must never spend money: any POST to the rewrite route is stopped before it leaves the browser.
    await o.page.setRequestInterception(true)
    let posted = 0
    o.page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().includes('/api/season-analysis/rewrite')) { posted++; return void r.abort() }
      void r.continue()
    })
    await o.go('/more', '[data-more-row="season_analysis"]')
    check(await has(o.page, '[data-more-row="season_analysis"]'), 'More has a "Season analysis" row')
    await tap(o.page, '[data-more-row="season_analysis"]')
    await o.page.waitForSelector('[data-analysis-summary]', { timeout: 30000 }).catch(() => null)
    await sleep(800)
    const order = await o.page.evaluate(() => {
      const q = (s) => document.querySelector(s)
      const before = (x, y) => Boolean(x && y && x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING)
      return before(q('[data-analysis-totals]'), q('[data-analysis-teams]')) && before(q('[data-analysis-teams]'), q('[data-analysis-summary]'))
    })
    check(order === true, 'numbers first: the club’s totals, then squad by squad, then the words')
    const row = `[data-analysis-team="${team.id}"]`
    const t = await words(o.page, row)
    check(/2 players/.test(t) && /75% — 3 of 4 register marks/.test(t) && /1–1–1 from 3 games · goals 4–3/.test(t), 'a squad’s card: taking part, attendance with its marks, results (the league’s 0–1 with its own two)', t.slice(0, 260))
    check((await o.page.$$eval(`${row} [data-analysis-source]`, (els) => els.map((e) => e.getAttribute('href')))).some((h) => h === `/admin/teams/${team.id}`) && (await o.page.$$eval(`${row} [data-analysis-source="ladder"]`, (els) => els.map((e) => e.getAttribute('href')))).some((h) => h.startsWith(`/competitions/${comp.id}?tab=ladder`)), 'each number’s source is one tap away: the squad, the ladder')
    const how = await words(o.page, '[data-analysis-how]')
    check(/best possible total is its points plus a win in every game it has left/i.test(how) && /never a percentage/i.test(how), 'the screen says how the outlook is worked out')
    check(await fits(o.page), 'it fits a 375px phone')
    await o.page.$eval(row, (e) => e.scrollIntoView({ block: 'center' }))
    await shots(o.page, 'analysis')
    await setValue(o.page, '[data-analysis-places]', '2')
    await sleep(1500)
    const st = await o.page.$eval(`${row} [data-analysis-ladder]`, (e) => e.getAttribute('data-state')).catch(() => null)
    check(['can', 'in_place'].includes(st), `changing the assumed finals places reworks the outlook (top 2: ${st})`)
    check(/worked out as if the top 2 go through/.test(await words(o.page, `${row} [data-analysis-working]`)), 'and the card says which assumption it used')
    await shots(o.page, 'outlook', `${row} [data-analysis-ladder]`)
    const sum = await words(o.page, '[data-analysis-summary]')
    check(/Written by rule from the numbers above — no AI, and no names\./.test(sum) && /Demo Academy has/.test(sum), 'the words are there with no key at all, labelled as written by rule')
    const offered = (await (await get('/api/season-analysis/rewrite', cookieOf(owner))).json()).available
    check((await has(o.page, '[data-analysis-ai-button]')) === offered, offered ? '"Rewrite with AI" is offered (a key is set on this server) — and NOT tapped' : 'no key on this server: no "Rewrite with AI" at all')
    if (offered) check(/Sends squad names and numbers only — never a person.s name — and is limited to five a day/.test(sum), 'with what it sends and its limit said beside it')
    check(posted === 0, 'this suite sent nothing to the rewrite route')
    await shots(o.page, 'summary', '[data-analysis-summary]')
    await o.context.close()

    const c = await phone(sessionCookie(coach))
    await c.go('/admin/analysis', 'body')
    await sleep(1200)
    check(await has(c.page, '[data-analysis-refused]') && !(await has(c.page, '[data-analysis-teams]')), 'a coach who opens the address is told who it is for')
    await c.context.close()

    await setSwitch(KEY, false)
    const o2 = await phone(sessionCookie(owner))
    await o2.go('/more', '[data-more]')
    check(!(await has(o2.page, '[data-more-row="season_analysis"]')), 'switch off: no "Season analysis" in More')
    await o2.go('/admin/analysis', 'body')
    await sleep(1000)
    check(!(await has(o2.page, '[data-analysis]')), 'and the address draws nothing')
    await o2.go('/more/features', 'body')
    check(/Season analysis/i.test(await words(o2.page)), 'More → Add features offers "Season analysis"')
    await shots(o2.page, 'add-features')
    await o2.context.close()
  }
} catch (e) {
  s.bad(`the suite stopped: ${e.stack ?? e.message}`)
} finally {
  await s.finish()
  await tidy()
  await s.restoreSwitches()
  const { count: left } = await admin.from('teams').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  const { count: left2 } = await admin.from('season_ai_rewrites').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY)
  check(left === 0 && left2 === 0, 'nothing of the suite’s is left in the demo')
}
s.verdict()
