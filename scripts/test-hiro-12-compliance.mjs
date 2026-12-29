// Run: BASE_URL=http://localhost:3101 node --env-file=.env.local scripts/test-hiro-12-compliance.mjs
//   (needs the app running)
//
// hiro item 12 (docs/HIRO_BUILD.md): "Compliance dashboard: WWCC and
// coaching licences, expiring and missing flagged, reminders sent."
// Switch: `compliance`, off by default. Migration 0373.
//
//   1. switch off — no dashboard, reminder or export; the Checks screen is
//      exactly as it was (safeguarding is never behind a switch);
//   2. the dashboard: every person who needs a check, by team and role, in
//      one of seven states; the counts add up; no check's number on it;
//   3. a one-tap Remind goes to the PERSON through the existing queue, once
//      a day, and is recorded; "Remind all missing";
//   4. coaching certificates the same way, where the club has them;
//   5. the association's export;
//   6. a coach, a parent, another club and a stranger;
//   7. the screens at 375px, light and dark (.shots/hiro/12-*.png).
//
// Demo Academy only. No clearance row is written: the suite reads the demo
// as it stands (Marcus coaches the U8s with no check on file) and removes
// the reminders and notifications it made.
import { hiroSuite, DEMO_ACADEMY, RAVENS, sleep } from './_hiro-suite.mjs'
import { STATE_ORDER } from '../lib/compliance.ts'

const KEY = 'compliance'
const MARCUS = '00000000-0000-0000-0000-0000000000a2'
const s = await hiroSuite({ item: '12', switches: [KEY, 'accreditations'] })
const { admin, stranger, check, head, who, cookieOf, sessionCookie, get, setSwitch, phone, has, words, fits, tap, shots } = s
const { owner, coach, parent, ravens } = who

async function tidy() {
  await admin.from('compliance_reminders').delete().in('academy_id', [DEMO_ACADEMY, RAVENS])
  await admin.from('notification_queue').delete().in('academy_id', [DEMO_ACADEMY, RAVENS]).in('kind', ['wwcc_expiring', 'accreditation_expiring']).eq('payload->>reminder', 'true')
}
await tidy()
const { data: clearancesBefore } = await admin.from('staff_clearances').select('id, profile_id, outcome, expires_on, number').eq('academy_id', DEMO_ACADEMY).order('id')

try {
  const dash = async (c = owner.client) => (await c.rpc('compliance_dashboard', { p_academy: DEMO_ACADEMY })).data
  const board = async () => (await owner.client.rpc('clearance_board', { p_academy: DEMO_ACADEMY })).data

  // ============================================================ 1. switch off
  head('1. Switch off: no dashboard, and the Checks screen untouched')
  await setSwitch(KEY, false)
  const boardOff = await board()
  {
    check((await dash()) === null, 'the owner has no dashboard')
    check((await owner.client.rpc('compliance_remind', { p_academy: DEMO_ACADEMY, p_profile: MARCUS })).error?.code === '42501', 'no reminder can be sent')
    check((await owner.client.rpc('compliance_remind_all', { p_academy: DEMO_ACADEMY })).error?.code === '42501', 'nor to everyone')
    check((await get(`/api/export/compliance?academyId=${DEMO_ACADEMY}`, cookieOf(owner))).status === 403, 'and there is no export')
    check(Array.isArray(boardOff) && boardOff.length > 0, `the Checks screen answers as always (${boardOff?.length} people)`)
  }

  // ============================================================ 2. the dashboard
  head('2. Switch on: everyone who needs a check, by team and role')
  await setSwitch(KEY, true)
  await setSwitch('accreditations', false)
  let d
  {
    d = await dash()
    check(d && d.people.length === d.people_count && d.people_count > 0, `the owner opens the dashboard: ${d?.people_count} people who need a check`)
    const sum = STATE_ORDER.reduce((n, st) => n + (d.wwcc[st] ?? 0), 0)
    check(sum === d.people_count, 'every person is in exactly one state: the seven counts add up', `${sum} vs ${d.people_count} ${JSON.stringify(d.wwcc)}`)
    check(d.people.every((p) => STATE_ORDER.includes(p.wwcc.state) && p.roles.length > 0), 'each with a state and at least one role in words')
    const m = d.people.find((p) => p.profile_id === MARCUS)
    check(m?.wwcc.state === 'missing' && m.roles.includes('Coach') && m.teams.some((t) => /U8/.test(t)), 'Marcus, who coaches the U8s with no check on file, is Missing — with his role and team', JSON.stringify(m))
    const everyBoard = boardOff.every((b) => d.people.some((p) => p.profile_id === b.profile_id))
    check(everyBoard, 'everyone on the Checks screen is on the dashboard (it adds the committee and team coaches, and drops nobody)')
    const order = d.people.map((p) => STATE_ORDER.indexOf(p.wwcc.state))
    check(order.every((v, i) => i === 0 || order[i - 1] <= v), 'worst first: barred, missing, expired, not verified, expiring, current')
    const numbers = (clearancesBefore ?? []).map((c) => c.number).filter((n) => n && n.length > 5)
    check(numbers.every((n) => !JSON.stringify(d).includes(n)), 'no check’s number is on the dashboard')
    check(d.teams.some((t) => /U8/.test(t.name) && t.people > 0 && t.problems > 0), 'a team’s row says how many of its people need fixing')
    check(d.licences_on === false && d.licences === null && d.people.every((p) => p.licence === null), 'coaching certificates are not shown to a club that has not added them')
    check(JSON.stringify(await board()) === JSON.stringify(boardOff), 'the Checks screen answers exactly what it did with the switch off')
  }

  // ============================================================ 3. reminders
  head('3. Remind: to the person, through the existing queue, once a day, recorded')
  {
    const t0 = new Date(Date.now() - 5000).toISOString()
    const r1 = await owner.client.rpc('compliance_remind', { p_academy: DEMO_ACADEMY, p_profile: MARCUS })
    check(r1.error == null && r1.data.result === 'sent' && r1.data.reminded_at, 'one tap reminds Marcus', r1.error?.message ?? JSON.stringify(r1.data))
    const { data: q } = await admin.from('notification_queue').select('kind, title, body, url, payload').eq('academy_id', DEMO_ACADEMY).eq('profile_id', MARCUS).eq('kind', 'wwcc_expiring').gte('created_at', t0)
    const mine = (q ?? []).filter((n) => n.payload?.reminder === true)
    check(mine.length === 1 && mine[0].title === 'Your Working With Children Check is needed' && /Demo Academy has no check on file for you/.test(mine[0].body), 'a notification of the existing kind is queued for HIM, in plain words', JSON.stringify(mine))
    const { data: log } = await admin.from('compliance_reminders').select('what, sent_by').eq('academy_id', DEMO_ACADEMY).eq('profile_id', MARCUS)
    check(log.length === 1 && log[0].what === 'wwcc' && log[0].sent_by === owner.session.user.id, 'and recorded: who was reminded, of what, by whom')
    const r2 = await owner.client.rpc('compliance_remind', { p_academy: DEMO_ACADEMY, p_profile: MARCUS })
    check(r2.data?.result === 'today', 'a second tap the same day sends nothing ("already reminded today")')
    const after = (await dash()).people.find((p) => p.profile_id === MARCUS)
    check(Boolean(after.wwcc.reminded_at), 'the dashboard shows when he was last reminded')
    const fine = d.people.find((p) => p.wwcc.state === 'current')
    if (fine) check((await owner.client.rpc('compliance_remind', { p_academy: DEMO_ACADEMY, p_profile: fine.profile_id })).data?.result === 'fine', 'nobody whose check is in order is reminded')
    // "Remind all" is proven in the second demo club, whose only staff is its demo owner: the Demo
    // Academy has a real person among its coaches, and a suite never sends a real person anything.
    await setSwitch(KEY, true, RAVENS)
    const rd = (await ravens.client.rpc('compliance_dashboard', { p_academy: RAVENS })).data
    const missing = rd.wwcc.missing
    const all = await ravens.client.rpc('compliance_remind_all', { p_academy: RAVENS })
    check(all.error == null && missing >= 1 && all.data.sent === missing && all.data.already_today === 0, `"Remind all missing": ${all.data?.sent} sent`, all.error?.message ?? JSON.stringify(all.data) + ` of ${missing}`)
    const again = await ravens.client.rpc('compliance_remind_all', { p_academy: RAVENS })
    check(again.data?.sent === 0 && again.data.already_today === missing, 'and again the same day: nobody is sent a second one')
    const { count: logged } = await admin.from('compliance_reminders').select('id', { count: 'exact', head: true }).eq('academy_id', RAVENS)
    check(logged === missing, 'every one of them is recorded once')
    const { count: loggedHere } = await admin.from('compliance_reminders').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).neq('profile_id', MARCUS)
    check(loggedHere === 0, 'and in the Demo Academy nobody but Marcus was sent anything')
    check((await owner.client.rpc('compliance_remind', { p_academy: DEMO_ACADEMY, p_profile: MARCUS, p_what: 'licence' })).error != null, 'a certificate reminder is refused while the club has no Coaching certificates')
  }

  // ============================================================ 4. certificates
  head('4. Coaching certificates, where the club has added them')
  {
    await setSwitch('accreditations', true)
    const d2 = await dash()
    const coaches = d2.people.filter((p) => p.is_coach)
    check(d2.licences_on && d2.licences && coaches.length > 0 && coaches.every((p) => p.licence && ['current', 'expiring_30', 'expiring_60', 'expired', 'missing'].includes(p.licence.state)), `each of the ${coaches.length} coaches has a certificate state`)
    check(d2.people.filter((p) => !p.is_coach).every((p) => p.licence === null), 'someone who does not coach is not asked for one')
    const sum = ['current', 'expiring_30', 'expiring_60', 'expired', 'missing'].reduce((n, st) => n + d2.licences[st], 0)
    check(sum === coaches.length, 'and the certificate counts add up to the coaches')
    // Marcus and nobody else: the first coach on the list may be a real person.
    const none = coaches.find((p) => p.profile_id === MARCUS && p.licence.state === 'missing')
    if (none) {
      const r = await owner.client.rpc('compliance_remind', { p_academy: DEMO_ACADEMY, p_profile: none.profile_id, p_what: 'licence' })
      check(r.data?.result === 'sent', 'a coach with no certificate on file can be reminded of that, separately from the check', r.error?.message ?? JSON.stringify(r.data))
    }
  }

  // ============================================================ 5. the export
  head('5. The association’s export')
  {
    const res = await get(`/api/export/compliance?academyId=${DEMO_ACADEMY}`, cookieOf(owner))
    const text = await res.text()
    const lines = text.trim().split('\r\n')
    check(res.status === 200 && /compliance-\d{4}-\d{2}-\d{2}\.csv/.test(res.headers.get('content-disposition') ?? ''), 'the owner downloads a CSV')
    check(lines[0].startsWith('Club,Name,Roles,Teams,Check,Number,Expires,Status,Verified on,Verified by,Last reminded') && /Coaching certificates/.test(lines[0]), 'with the columns an association asks for: ' + lines[0])
    check(lines.length - 1 === d.people_count, 'one row a person')
    check(lines.some((l) => /Marcus/.test(l) && /,Missing,/.test(l)), 'Marcus’s row says Missing')
    const cleared = (clearancesBefore ?? []).find((c) => c.number && c.number.length > 5)
    if (cleared) check(text.includes(cleared.number), 'a check’s number is in the export (and only there)')
  }

  // ============================================================ 6. others
  head('6. A coach, a parent, another club and a stranger')
  {
    for (const [name, c] of [['a coach', coach], ['a parent', parent], ['another club', ravens]]) {
      check((await dash(c.client)) === null, `${name} has no dashboard`)
      check((await c.client.rpc('compliance_remind', { p_academy: DEMO_ACADEMY, p_profile: MARCUS })).error?.code === '42501', `${name} can remind nobody`)
      check((await get(`/api/export/compliance?academyId=${DEMO_ACADEMY}`, cookieOf(c))).status === 403, `${name} cannot export`)
    }
    check((await stranger.rpc('compliance_dashboard', { p_academy: DEMO_ACADEMY })).error != null && (await stranger.rpc('compliance_export', { p_academy: DEMO_ACADEMY })).error != null, 'a stranger can call nothing')
    const t = await owner.client.from('compliance_reminders').select('id').limit(1)
    check(t.error != null || (t.data ?? []).length === 0, 'the reminder log is read by no browser, the owner’s included')
    check((await get(`/api/export/compliance?academyId=${DEMO_ACADEMY}`)).status === 401, 'a signed-out download is refused')
  }

  // ============================================================ 7. screens
  head('7. The screens at 375px, light and dark')
  {
    await admin.from('compliance_reminders').delete().eq('academy_id', DEMO_ACADEMY).eq('profile_id', MARCUS)
    const o = await phone(sessionCookie(owner))
    await o.go('/more', '[data-more-row="compliance"]')
    check(await has(o.page, '[data-more-row="compliance"]'), 'More has a "Compliance" row')
    await tap(o.page, '[data-more-row="compliance"]')
    await o.page.waitForSelector('[data-compliance-people]', { timeout: 30000 }).catch(() => null)
    await sleep(600)
    const t = await words(o.page, '[data-compliance]')
    check(/who need a check/i.test(t) && /Missing/i.test(t) && /Expired/i.test(t) && /30 days/i.test(t) && /60 days/i.test(t) && /Not verified/i.test(t) && /Current/i.test(t), 'tap 1: the counts — missing, expired, 30 days, 60 days, not verified, current', t.slice(0, 200))
    check((await o.page.$eval('[data-compliance-count="missing"]', (e) => Number(e.getAttribute('data-n')))) === d.wwcc.missing, 'the Missing count is the database’s')
    check(await fits(o.page), 'it fits a 375px phone')
    await shots(o.page, 'dashboard')
    await tap(o.page, '[data-compliance-count="missing"]')
    await sleep(400)
    const states = await o.page.$$eval('[data-compliance-person]', (els) => els.map((e) => e.getAttribute('data-state')))
    check(states.length === d.wwcc.missing && states.every((x) => x === 'missing'), 'a count is a filter: tapping Missing lists only the missing')
    const sel = `[data-compliance-person="${MARCUS}"]`
    check(/Not reminded yet|Last reminded/.test(await words(o.page, sel)), 'each row says when the person was last reminded')
    await tap(o.page, `${sel} [data-compliance-remind]`)
    await sleep(1800)
    check(/Reminded just now|Last reminded/.test(await words(o.page, sel)), 'tap 2: Remind — sent, and the row says so (two taps from More)')
    await shots(o.page, 'missing')
    await tap(o.page, '[data-compliance-remind-all]')
    await o.page.waitForSelector('[data-compliance-confirm]', { timeout: 10000 }).catch(() => null)
    await sleep(300)
    check(/Anyone already reminded today is left alone/.test(await words(o.page, '[data-compliance-confirm]')), '"Remind all missing" asks once, and says who is left alone')
    await shots(o.page, 'remind-all', '[data-compliance-confirm]')
    await tap(o.page, '[data-compliance-confirm-no]')
    await sleep(1200)
    {
      const { count: others } = await admin.from('compliance_reminders').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).neq('profile_id', MARCUS)
      const open = await has(o.page, '[data-compliance-confirm]')
      check(!open && others === 0, '"Not now" closes it and sends nothing', `sheet ${open ? 'open' : 'closed'}, ${others} sent to others`)
    }
    await tap(o.page, '[data-compliance-what="licence"]')
    await sleep(500)
    check(/coach/i.test(await words(o.page, '[data-compliance-counts]')), 'Coaching certificates is the same view for the coaches')
    await shots(o.page, 'certificates')
    await o.context.close()

    // The confirm itself, on a phone, in the second demo club (see above).
    await admin.from('compliance_reminders').delete().eq('academy_id', RAVENS)
    const rv = await phone(sessionCookie(ravens))
    await rv.go('/admin/compliance', '[data-compliance-people]')
    await tap(rv.page, '[data-compliance-remind-all]')
    await rv.page.waitForSelector('[data-compliance-confirm]', { timeout: 10000 }).catch(() => null)
    await sleep(300)
    await tap(rv.page, '[data-compliance-confirm-all]')
    await sleep(1800)
    check(/reminders? sent/.test(await words(rv.page, '[data-compliance-note]')), 'confirmed, it reports what was sent', await words(rv.page, '[data-compliance-note]').catch(() => ''))
    await rv.context.close()

    const c = await phone(sessionCookie(coach))
    await c.go('/admin/compliance', 'body')
    await sleep(1200)
    check(await has(c.page, '[data-compliance-refused]') && !(await has(c.page, '[data-compliance-people]')), 'a coach who opens the address is told who it is for')
    await c.context.close()

    await setSwitch(KEY, false)
    const o2 = await phone(sessionCookie(owner))
    await o2.go('/more', '[data-more]')
    check(!(await has(o2.page, '[data-more-row="compliance"]')), 'switch off: no "Compliance" in More')
    check(await has(o2.page, '[data-more-row="checks"]'), 'Working With Children Checks is still there, as always')
    await o2.go('/admin/compliance', 'body')
    await sleep(1000)
    check(!(await has(o2.page, '[data-compliance]')), 'the address draws nothing')
    await o2.go('/admin/clearances', 'body')
    await sleep(1200)
    check(/Marcus/.test(await words(o2.page)), 'and the Checks screen works exactly as before')
    await o2.go('/more/features', 'body')
    check(/Compliance dashboard/i.test(await words(o2.page)), 'More → Add features offers "Compliance dashboard"')
    await shots(o2.page, 'add-features')
    await o2.context.close()
  }
} catch (e) {
  s.bad(`the suite stopped: ${e.stack ?? e.message}`)
} finally {
  await s.finish()
  await tidy()
  await s.restoreSwitches()
  const { data: clearancesAfter } = await admin.from('staff_clearances').select('id, profile_id, outcome, expires_on, number').eq('academy_id', DEMO_ACADEMY).order('id')
  check(JSON.stringify(clearancesAfter) === JSON.stringify(clearancesBefore), 'no check in the demo was touched')
  const { count: left } = await admin.from('compliance_reminders').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY)
  check(left === 0, 'and nothing of the suite’s is left')
}
s.verdict()
