// Run: BASE_URL=http://localhost:3101 node --env-file=.env.local scripts/test-hiro-03-self-serve-start.mjs
//   (needs the app running)
//
// hiro item 3 (docs/HIRO_BUILD.md): "Self-serve start: a new club goes from
// sign-up to first team and join link in under 10 minutes with no help. Time
// it and fix anything slower."  No switch. Migration 0346.
//
//   1. the road, timed: an account, the club's name, the first team — and the
//      join link is on the screen. The suite's own clock, the database's
//      (`start_timing`), and what a PERSON has to do: fields typed and taps.
//      A script is faster than a volunteer, so the count is the claim that
//      matters: nine things to type, four taps;
//   2. the link works: a stranger opens it and is asked to join THAT team;
//   3. coming back to the step shows the same team and link, never a second;
//   4. what was slower and is fixed: the founder is no longer met by "Setting
//      up is for a club's owner" on the set-up list — the two-step wall
//      stands there and the list answers once it is passed;
//   5. who cannot: a parent of another club, a stranger; a league is sent to
//      its own set-up;
//   6. the screens at 375px, light and dark (.shots/hiro/03-*.png).
//
// A throwaway club and founder (a demo address), removed at the end. The demo
// organisations are not touched.
import { hiroSuite, sleep } from './_hiro-suite.mjs'
import { createAccount, deleteAccount, accountId } from './_account.mjs'

const TAG = 'ZZ-hiro03'
const EMAIL = 'zz.hiro03.founder@squadroom-demo.test'
const s = await hiroSuite({ item: '03', switches: [], people: ['parent'] })
const { BASE, admin, stranger, check, head, who, clientOf, phone, has, words, fits, tap, setValue, shots } = s
const { parent } = who

async function tidy() {
  const { data: clubs } = await admin.from('academies').select('id').like('name', `${TAG}%`)
  for (const c of clubs ?? []) {
    await admin.from('join_links').delete().eq('academy_id', c.id)
    await admin.from('teams').delete().eq('academy_id', c.id)
    await admin.from('academies').delete().eq('id', c.id)
  }
  await deleteAccount(admin, EMAIL).catch(() => {})
}
await tidy()

try {
  // ============================================================ 1. the road, timed
  head('1. Sign-up → club → first team and its link, timed')
  const t0 = Date.now()
  // The account: six things a person types (first name, last name, email, mobile, password, the emailed code).
  const account = await createAccount(BASE, { first: TAG, last: 'Founder', email: EMAIL, mobile: '0400 903 001', next: '/start' })
  const tAccount = Date.now()
  const founder = clientOf(account.cookies)
  const f = await phone(account.browserCookies, { org: null })
  let typed = 6
  let taps = 1 // Create account
  await f.go('/start', '[data-start-type]')
  check(/Set up your organisation/i.test(await words(f.page)), 'a new account lands on "Set up your organisation"')
  await shots(f.page, 'club')
  await setValue(f.page, 'input[required]', `${TAG} United`)
  typed++
  await tap(f.page, '[data-start-type="Club"] input')
  taps++
  await tap(f.page, 'button[type="submit"]')
  taps++
  await f.page.waitForSelector('[data-first-team-name]', { timeout: 30000 }).catch(() => null)
  const tClub = Date.now()
  check(new URL(f.page.url()).pathname === '/start/team' && (await has(f.page, '[data-first-team-name]')), 'naming the club goes straight to "Your first team" — not a list of eleven links', f.page.url())
  check(/Step 2 of 2/i.test(await words(f.page)), 'and says it is the second of two steps')
  check(await fits(f.page), 'it fits a 375px phone')
  await shots(f.page, 'first-team')
  await setValue(f.page, '[data-first-team-name]', `${TAG} Under 9s`)
  typed++
  await setValue(f.page, '[data-first-team-age]', 'U9')
  typed++
  await tap(f.page, '[data-first-team-create]')
  taps++
  await f.page.waitForSelector('[data-first-link-url]', { timeout: 30000 }).catch(() => null)
  const tLink = Date.now()
  const url = (await words(f.page, '[data-first-link-url]')).trim()
  const code = (await words(f.page, '[data-first-link-code]')).trim()
  check(/\/join\/[0-9a-f]{24}$/.test(url), 'the join link is on the screen', url)
  check(/^[A-Z0-9]{6}$/.test(code), 'with a six-character code to read out at training', code)
  const seconds = Math.round((tLink - t0) / 1000)
  check(seconds < 600, `sign-up to the link in ${seconds} s by the suite's clock (account ${Math.round((tAccount - t0) / 1000)} s, club ${Math.round((tClub - tAccount) / 1000)} s, team and link ${Math.round((tLink - tClub) / 1000)} s) — under ten minutes`)
  check(typed === 9 && taps === 4, `what a person does: ${typed} things to type and ${taps} taps, on three screens — nothing to find, nobody to ask`)

  const { data: club } = await admin.from('academies').select('id, created_at, first_link_at, type').like('name', `${TAG} United`).maybeSingle()
  const { data: teams } = await admin.from('teams').select('id, name, age_group').eq('academy_id', club?.id ?? '')
  const { data: links } = await admin.from('join_links').select('token, code, team_id, role').eq('academy_id', club?.id ?? '')
  check(teams?.length === 1 && teams[0].name === `${TAG} Under 9s` && teams[0].age_group === 'U9', 'one team was made, as named')
  check(links?.length === 1 && url.endsWith(links[0].token) && links[0].code === code && links[0].team_id === teams?.[0]?.id && links[0].role === 'parent', 'and one link, for its families')
  const timing = (await founder.client.rpc('start_timing', { p_academy: club.id })).data
  check(timing?.seconds != null && timing.seconds < 600 && club.first_link_at != null, `the database kept the time too: ${timing?.seconds} s from making the club to its first link`, JSON.stringify(timing))

  await tap(f.page, '[data-first-link-qr]')
  await f.page.waitForSelector('[data-first-link-qr-code] svg', { timeout: 10000 }).catch(() => null)
  check(await has(f.page, '[data-first-link-qr-code] svg'), 'a QR code of the link, one tap')
  check(await fits(f.page), 'and the page still fits')
  await shots(f.page, 'link')

  // ============================================================ 2. the link works
  head('2. The link works')
  {
    const v = await phone(null, { org: null })
    await v.go(new URL(url).pathname, 'body')
    const t = await words(v.page)
    check(new RegExp(`${TAG} Under 9s|${TAG} United`, "i").test(t) && !/not found|expired|no longer/i.test(t), 'a stranger who opens it is asked to join that team', t.slice(0, 160))
    await v.context.close()
  }

  // ============================================================ 3. again is the same
  head('3. Coming back is the same team and link')
  {
    await f.go('/start/team', '[data-first-link-url]')
    check((await words(f.page, '[data-first-link-url]')).trim() === url, 'reloading the step shows the same link')
    const again = (await founder.client.rpc('start_first_team', { p_academy: club.id, p_name: `${TAG} Another`, p_age_group: 'U10' })).data
    const { count } = await admin.from('teams').select('id', { count: 'exact', head: true }).eq('academy_id', club.id)
    check(again?.team_id === teams[0].id && again.made === false && count === 1, 'asking again makes no second team')
  }

  // ============================================================ 4. what was slower
  head('4. Fixed on the way: the set-up list no longer refuses the founder')
  {
    await tap(f.page, '[data-first-team-next]')
    await f.page.waitForFunction(() => location.pathname === '/start/setup', { timeout: 20000 }).catch(() => null)
    await sleep(2500)
    const t = await words(f.page)
    // A new club asks for two-step sign-in; until it is done the owner's powers are held back.
    check(/code/i.test(t) && !/Setting up is for a club.s owner or admin/i.test(t.split('\n')[0] ?? ''), 'the two-step step stands on the set-up list, where there used to be only "Setting up is for a club’s owner"', t.slice(0, 200))
    await shots(f.page, 'two-step-on-setup')
    // As the founder would: the six digits (a demo account's are shown, never sent), then Continue.
    await f.page.waitForSelector('[data-two-step-demo-code]', { timeout: 20000 }).catch(() => null)
    const digits = (await words(f.page, '[data-two-step-demo-code]')).replace(/\D/g, '')
    await setValue(f.page, '[data-two-step-wall-code]', digits)
    await sleep(200)
    await tap(f.page, '[data-two-step-wall] button[type="submit"]')
    await f.page.waitForFunction(() => !document.querySelector('[data-two-step-wall]'), { timeout: 20000 }).catch(() => null)
    check(!(await has(f.page, '[data-two-step-wall]')), 'six digits and Continue, and the wall is gone')
    await sleep(5500)
    const after = (await founder.client.rpc('setup_progress', { p_academy: club.id })).data
    check(after?.steps?.some((x) => x.id === 'squads' && x.done), 'once it is passed the list answers, with "squads" already ticked', JSON.stringify(after?.steps?.map((x) => [x.id, x.done])).slice(0, 200))
    check(!/Setting up is for a club.s owner or admin/i.test(await words(f.page)), 'and the page shows the list without a reload')
    await shots(f.page, 'setup-list')
  }
  await f.context.close()

  // ============================================================ 5. who cannot
  head('5. Who cannot')
  {
    check((await parent.client.rpc('start_first_team', { p_academy: club.id, p_name: 'x', p_age_group: 'U9' })).error?.code === '42501', 'somebody who is not the founder is refused')
    check((await stranger.rpc('start_first_team', { p_academy: club.id, p_name: 'x', p_age_group: 'U9' })).error != null, 'a stranger cannot call it')
    check((await parent.client.rpc('start_timing', { p_academy: club.id })).data === null, 'and reads no timing')
    const { data: league } = await founder.client.rpc('create_academy', { p_name: `${TAG} League`, p_type: 'league' })
    check((await founder.client.rpc('start_first_team', { p_academy: league, p_name: 'x', p_age_group: 'U9' })).error != null, 'a league makes no squad of its own here (its road is the set-up list)')
  }
} catch (e) {
  s.bad(`the suite stopped: ${e.stack ?? e.message}`)
} finally {
  await s.finish()
  const id = await accountId(admin, EMAIL).catch(() => null)
  await tidy()
  await s.restoreSwitches()
  const { count: left } = await admin.from('academies').select('id', { count: 'exact', head: true }).like('name', `${TAG}%`)
  check(left === 0 && (id === null || (await accountId(admin, EMAIL).catch(() => null)) === null), 'the throwaway club and its founder are gone')
}
s.verdict()
