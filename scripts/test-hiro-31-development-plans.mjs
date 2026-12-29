// Run: BASE_URL=http://localhost:3102 node --env-file=.env.local scripts/test-hiro-31-development-plans.mjs
//   (needs the app running). SHOTS=0 skips the screenshots.
//
// hiro item 31 (0471): "Individual Development Plans: versioned, locked when
// agreed, visible to the family."
//
//   1. The gate: the club's switch AND the team's Coach Pro.
//   2. A draft is the coach's alone; shared, the family reads it and may ask
//      for a change (which makes it a draft again) or agree.
//   3. Agreed, it LOCKS: the database refuses any change, by anybody. A
//      change is the next version; the agreed one stays in force until the
//      next is agreed, then is kept as history.
//   4. Reviews: progress on each goal and the next review date, read by the
//      family; a coach's private note stays private.
//   5. Private: another family, another club, a stranger. No notification
//      names a child.
//   6. In a browser at 375px: write → share in three taps; the family agrees
//      in one; the locked plan on the child's card.
//
// The demo is left as found.
import { hiro, U8, LEO, sleep } from './_hiro.mjs'

const h = await hiro({ item: '31', hold: { idp: true, development: true } })
const { admin, anon, coach, parent, parent2, other, check, head, DEMO_ACADEMY } = h
const MARK = 'IDP31'

const tidy = async () => {
  const { data: plans } = await admin.from('development_plans').select('id').eq('player_id', LEO)
  for (const p of plans ?? []) await admin.from('notification_queue').delete().eq('payload->>plan_id', p.id)
  await admin.from('player_reports').delete().eq('player_id', LEO).like('body', `${MARK}%`)
  await admin.from('development_plans').delete().eq('player_id', LEO)
}
const had = (await admin.from('development_plans').select('id').eq('academy_id', DEMO_ACADEMY)).data ?? []
if (had.length) { console.log(`  the demo already has ${had.length} development plans — this suite expects none and will not touch them`); process.exit(1) }
h.tidies.push(tidy)
await tidy()

const { data: playerRows } = await admin.from('players').select('id, full_name, preferred_name').eq('team_id', U8)
const firstNames = playerRows.map((p) => p.preferred_name || p.full_name.split(' ')[0])
const goals1 = [{ goal: `${MARK} First touch under pressure`, measure: 'Controls 8 of 10 in the rondo', target_on: '2027-03-01' }, { goal: `${MARK} Use the left foot`, measure: 'Three left-foot passes a game', target_on: '2027-04-01' }]
const read = async (who) => (await who.client.rpc('development_plans', { p_player: LEO }))

try {
  await h.holdAll()
  // ------------------------------------------------------------------------
  head('1. The gate')
  await h.setSwitch('idp', false)
  let r = await read(coach)
  check(h.refused(r), 'switch off: the database refuses the plans')
  await h.setSwitch('idp', true)
  r = await coach.client.rpc('save_development_plan', { p_player: LEO, p_data: { goals: goals1 } })
  const fam0 = await read(parent)
  check(h.refused(r) && h.refused(fam0), 'switch on without Coach Pro: the coach writes nothing and the family reads nothing')
  await h.lend()

  // ------------------------------------------------------------------------
  head('2. Drafted, shared, answered')
  r = await coach.client.rpc('save_development_plan', { p_player: LEO, p_data: { goals: goals1, review_on: '2027-02-01', coach_comment: `${MARK} draft words` } })
  if (r.error) throw new Error(`save: ${r.error.message}`)
  const v1 = r.data
  await coach.client.rpc('write_player_report', { p_player: LEO, p_kind: 'note', p_body: `${MARK}-STAFF-NOTE not ready for the top squad` })
  let fam = await read(parent)
  check(v1.version === 1 && v1.status === 'draft' && v1.goals.length === 2 && v1.goals[0].measure && !fam.error && fam.data.current === null && fam.data.waiting === null && fam.data.draft == null && !JSON.stringify(fam.data).includes(MARK),
    'a draft (goals, each with a measure and a target date; a review date) is the coach\'s alone: the family reads nothing of it', fam.error?.message)
  r = await parent.client.rpc('answer_development_plan', { p_plan: v1.id, p_agree: true })
  check(Boolean(r.error) && /not been shared/.test(r.error.message), 'and cannot agree to what has not been shared')
  r = await coach.client.rpc('share_development_plan', { p_plan: v1.id })
  fam = await read(parent)
  check(!r.error && fam.data.waiting?.id === v1.id && fam.data.waiting.goals.length === 2 && fam.data.waiting.coach_comment.includes('draft words') && !JSON.stringify(fam.data).includes('STAFF-NOTE'), 'shared: the family reads the goals and the coach\'s words — and never the coach\'s private note', r.error?.message)
  r = await parent.client.rpc('answer_development_plan', { p_plan: v1.id, p_agree: false })
  const needWords = Boolean(r.error)
  r = await parent.client.rpc('answer_development_plan', { p_plan: v1.id, p_agree: false, p_comment: `${MARK} could the first date be later?` })
  check(needWords && !r.error && r.data.family_comment.includes('later') && r.data.status === 'shared' && r.data.locked === false, 'the family asks for a change in their own words; nothing locks')
  r = await coach.client.rpc('save_development_plan', { p_player: LEO, p_data: { goals: [{ ...goals1[0], id: v1.goals[0].id, target_on: '2027-03-20' }, { ...goals1[1], id: v1.goals[1].id }], review_on: '2027-02-01', coach_comment: `${MARK} moved the date` } })
  fam = await read(parent)
  check(!r.error && r.data.version === 1 && r.data.status === 'draft' && fam.data.waiting === null, 'the coach changes it: the same version, a draft again — the family agrees only to what it has read')
  await coach.client.rpc('share_development_plan', { p_plan: v1.id })

  // ------------------------------------------------------------------------
  head('3. Agreed and locked; a change is the next version')
  r = await parent.client.rpc('answer_development_plan', { p_plan: v1.id, p_agree: true, p_comment: `${MARK} thank you` })
  check(!r.error && r.data.locked === true && r.data.status === 'agreed' && Boolean(r.data.agreed_at), 'the family agrees: the version locks', r.error?.message)
  const tries = [
    await admin.from('development_plans').update({ goals: [] }).eq('id', v1.id).select('id'),
    await admin.from('development_plans').update({ coach_comment: 'changed' }).eq('id', v1.id).select('id'),
    await admin.from('development_plans').update({ status: 'draft' }).eq('id', v1.id).select('id'),
  ]
  const disc = await coach.client.rpc('discard_development_plan', { p_plan: v1.id })
  const again = await parent.client.rpc('answer_development_plan', { p_plan: v1.id, p_agree: false, p_comment: 'changed my mind' })
  const kept = (await admin.from('development_plans').select('goals, coach_comment, status').eq('id', v1.id).single()).data
  check(tries.every((t) => t.error && /locked/.test(t.error.message)) && Boolean(disc.error) && Boolean(again.error) && kept.goals.length === 2 && kept.status === 'agreed', 'locked by the database itself: not its goals, its words or its status can be changed — not by the coach, the family, or the service key', tries.map((t) => t.error?.message ?? 'accepted').join('; '))
  r = await coach.client.rpc('save_development_plan', { p_player: LEO, p_data: { goals: [...goals1, { goal: `${MARK} Talk more in defence` }] } })
  const v2 = r.data
  fam = await read(parent)
  check(!r.error && v2.version === 2 && v2.status === 'draft' && v2.id !== v1.id && fam.data.current.id === v1.id && fam.data.waiting === null && !JSON.stringify(fam.data).includes('Talk more'), 'a change makes version 2; the agreed plan stays in force and the family reads nothing new until it is shared', r.error?.message)

  // ------------------------------------------------------------------------
  head('4. Reviews and progress')
  r = await coach.client.rpc('review_development_plan', { p_plan: v1.id, p_body: `${MARK} review: much calmer on the ball`, p_progress: { [v1.goals[0].id]: 'done', [v1.goals[1].id]: 'under_way' }, p_next_review: '2027-03-15' })
  fam = await read(parent)
  check(!r.error && fam.data.current.progress[v1.goals[0].id] === 'done' && fam.data.current.progress[v1.goals[1].id] === 'under_way' && fam.data.current.next_review_on === '2027-03-15' && fam.data.current.reviews.length === 1, 'a review records each goal\'s progress and the next review date; the family reads it on the plan', r.error?.message)
  const dev = (await parent.client.rpc('player_development', { p_player: LEO })).data
  check(dev.reports.some((x) => x.body.includes('much calmer')) && !dev.reports.some((x) => x.body.includes('STAFF-NOTE')), 'built on the reports that were there: the review is a shared report in Development; the staff note is still nobody\'s but the staff\'s')
  r = await coach.client.rpc('review_development_plan', { p_plan: v2.id, p_body: 'x' })
  check(Boolean(r.error) && /agreed plan/.test(r.error.message), 'a review is of the agreed plan, never a draft')
  await coach.client.rpc('share_development_plan', { p_plan: v2.id })
  r = await parent.client.rpc('answer_development_plan', { p_plan: v2.id, p_agree: true })
  fam = await read(parent)
  check(!r.error && fam.data.current.id === v2.id && fam.data.current.version === 2 && fam.data.history.length === 1 && fam.data.history[0].id === v1.id && fam.data.history[0].goals.length === 2, 'version 2 agreed: it is the plan now, and version 1 is kept, as it was agreed, in the history')

  // ------------------------------------------------------------------------
  head('5. Private')
  const doors = []
  for (const [who, c] of [['another family', parent2.client], ['another club', other.client], ['a stranger', anon]]) {
    const a = await c.rpc('development_plans', { p_player: LEO })
    const b = await c.rpc('answer_development_plan', { p_plan: v2.id, p_agree: true })
    const d = await c.rpc('save_development_plan', { p_player: LEO, p_data: { goals: goals1 } })
    const t = await c.from('development_plans').select('id').limit(1)
    doors.push(`${who}: ${[a, b, d].every((x) => Boolean(x.error)) && h.refusedOrEmpty(t)}`)
  }
  const ownTable = await parent.client.from('development_plans').select('id').limit(1)
  const pw = await parent.client.rpc('save_development_plan', { p_player: LEO, p_data: { goals: goals1 } })
  check(doors.every((d) => d.endsWith('true')) && h.refusedOrEmpty(ownTable) && h.refused(pw), 'another family, another club and a stranger read and answer nothing; the child\'s own family cannot write a plan or read the table', doors.join('; '))
  const q = (await admin.from('notification_queue').select('profile_id, title, body, url').in('payload->>plan_id', [v1.id, v2.id])).data ?? []
  const qt = q.map((n) => `${n.title} ${n.body}`).join(' | ')
  check(q.some((n) => n.profile_id === parent.session.user.id && /read and agree/.test(n.title)) && q.some((n) => n.profile_id === coach.session.user.id && /was agreed/.test(n.title)) && q.every((n) => n.url === `/card/${LEO}#plan`) && !firstNames.some((f) => new RegExp(`\\b${f}\\b`).test(qt)), `the family is told when a plan is shared, the coach when it is agreed (${q.length}); each opens the card; no child is named`, qt.slice(0, 200))

  // ------------------------------------------------------------------------
  head('6. In a browser, 375 × 812')
  await tidy()
  {
    const { context, page } = await h.open(coach, `/card/${LEO}`)
    await page.waitForSelector('[data-development-plan] [data-edit-plan]', { timeout: 30000 })
    check(/No plan yet/.test(await h.text(page, '[data-plan-empty]')), 'the coach\'s view of the card: "No plan yet" and Write a plan')
    let taps = 0
    await h.tap(page, '[data-edit-plan]'); taps++
    await page.waitForSelector('[data-plan-sheet="edit"]')
    await h.type(page, '[data-goal-text]', `${MARK} First touch under pressure`)
    await h.type(page, '[data-goal-measure]', 'Controls 8 of 10 in the rondo')
    await page.$eval('[data-goal-date]', (el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '2027-03-01'); el.dispatchEvent(new Event('input', { bubbles: true })) })
    await h.type(page, '[data-coach-comment]', 'Two things to work on this term.')
    await sleep(200)
    await h.shot(page, 'write', true)
    await h.tap(page, '[data-save-plan]'); taps++
    await page.waitForSelector('[data-plan="draft"]', { timeout: 15000 })
    check(/only the team’s staff see this/.test(await h.text(page, '[data-plan="draft"]')), 'saved as a draft, marked staff only')
    await h.shot(page, 'draft')
    await h.tap(page, '[data-share-plan]'); taps++
    await page.waitForSelector('[data-plan="waiting"]', { timeout: 15000 })
    check(taps === 3 && /Waiting for the family to agree/.test(await h.text(page, '[data-plan="waiting"]')), `written and shared in ${taps} taps (Write a plan, Save the draft, Share with the family)`)
    await context.close()
  }
  {
    const { context, page } = await h.open(parent, `/card/${LEO}`)
    await page.waitForSelector('[data-plan="waiting"] [data-agree-plan]', { timeout: 30000 })
    const body = await h.text(page, '[data-development-plan]')
    check(/For you to read and agree/.test(body) && /First touch under pressure/.test(body) && /How we will know: Controls 8 of 10/.test(body) && /By 1 Mar 2027/.test(body) && await page.$('[data-edit-plan]') === null, 'the family sees the shared plan on the child\'s card: the goal, its measure and date, Agree and Ask for a change — and no way to edit')
    check(await h.fits(page), 'no sideways scroll at 375px')
    await page.$eval('[data-development-plan]', (el) => el.scrollIntoView({ block: 'start' }))
    await page.evaluate(() => window.scrollBy(0, -72))
    await h.shot(page, 'family-to-agree')
    await h.tap(page, '[data-agree-plan]')
    await page.waitForSelector('[data-plan="agreed"] [data-plan-locked]', { timeout: 15000 })
    check(/Agreed .* version 1 · locked/.test(await h.text(page, '[data-plan-locked]')) && await page.$('[data-agree-plan]') === null, 'one tap agrees: "Agreed … version 1 · locked"')
    await page.$eval('[data-development-plan]', (el) => el.scrollIntoView({ block: 'start' }))
    await page.evaluate(() => window.scrollBy(0, -72))
    await h.shot(page, 'family-agreed')
    await context.close()
  }
  {
    const { context, page } = await h.open(coach, `/card/${LEO}`)
    await page.waitForSelector('[data-review-plan]', { timeout: 30000 })
    await h.tap(page, '[data-review-plan]')
    await page.waitForSelector('[data-plan-sheet="review"]')
    await h.tap(page, '[data-progress="under_way"]')
    await h.type(page, '[data-review-body]', `${MARK} review: getting there`)
    await sleep(200)
    await h.shot(page, 'review', true)
    await h.tap(page, '[data-save-review]')
    await page.waitForSelector('[data-goal-progress="under_way"]', { timeout: 15000 })
    check(/Change the plan/.test(await h.text(page, '[data-edit-plan]')) && /getting there/.test(await h.text(page, '[data-plan-reviews]')), 'the coach reviews it: progress shows on the goal, and the button now reads "Change the plan" (a new version)')
    await context.close()
  }
  {
    const { context, page } = await h.open(parent2, `/card/${LEO}`)
    await sleep(2500)
    check(await page.$('[data-development-plan]') === null && !new RegExp(MARK).test(await h.text(page)), 'another family opening the card\'s address sees no plan')
    await context.close()
  }
  await h.unlend()
  {
    const { context, page } = await h.open(coach, `/card/${LEO}`)
    await page.waitForSelector('[data-coach-pro-lock="Development plans"]', { timeout: 30000 })
    check(/Development plans are part of Coach Pro/.test(await h.text(page, '[data-coach-pro-lock="Development plans"]')), 'switch on without Coach Pro: the one-line lock for the coach')
    await h.shot(page, 'lock')
    await context.close()
  }
  {
    const { context, page } = await h.open(parent, `/card/${LEO}`)
    await sleep(3000)
    check(await page.$('[data-development-plan]') === null && await page.$('[data-coach-pro-lock]') === null, 'and nothing at all for the family')
    await context.close()
  }
  await h.setSwitch('idp', false)
  {
    const { context, page } = await h.open(coach, `/card/${LEO}`)
    await sleep(3000)
    check(await page.$('[data-development-plan]') === null && await page.$('[data-coach-pro-lock="Development plans"]') === null && !/Development plan/i.test(await h.text(page)), 'switch off: nothing on the card')
    await context.close()
  }
} catch (e) {
  h.stopped(e)
} finally {
  await h.finish()
}
