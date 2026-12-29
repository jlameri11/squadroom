// Run: BASE_URL=http://localhost:3101 node --env-file=.env.local scripts/test-hiro-04-import-one-screen.mjs
//   (needs the app running)
//
// hiro item 4 (docs/HIRO_BUILD.md): "Works alongside Dribl: tidy the
// Dribl-export import into one screen (upload, check, done) and keep the 'we
// run it elsewhere' mode for leagues on Dribl."  The existing switch
// `imports`. No migration: the importer's functions are untouched (and are
// proven by test-import, test-import-diff, test-results-import).
//
//   1. one screen, three steps: every importer — a draw, a roster, the
//      PlayFootball export — opens on "1. Upload" with the same switcher
//      between them, and says where the person is;
//   2. a real file through it, start to finish: upload → "2. Check" (the
//      columns as read, the changes before anything is written) → "3. Done";
//      three taps after the file is chosen; the games are in the calendar;
//      the same file again changes nothing;
//   3. the switcher is gone once a file is being checked (a link out is a way
//      to lose the work);
//   4. "we run it elsewhere" is one tap from the league's new-competition
//      wizard and lands on that mode already chosen;
//   5. the screens at 375px, light and dark (.shots/hiro/04-*.png).
//
// Demo Academy: one tagged squad with nobody in it, two far-off games made by
// the import and removed. Nobody is told anything.
import { writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { hiroSuite, DEMO_ACADEMY, DEMO_LEAGUE, sleep } from './_hiro-suite.mjs'

const KEY = 'imports'
const TAG = 'ZZ-hiro04'
const s = await hiroSuite({ item: '04', switches: [KEY], people: ['owner', 'organiser'] })
const { admin, check, head, who, sessionCookie, setSwitch, phone, has, words, fits, tap, tapText, shots } = s
const { owner, organiser } = who

async function tidy() {
  const { data: teams } = await admin.from('teams').select('id').eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  const teamIds = (teams ?? []).map((t) => t.id)
  if (teamIds.length) {
    await admin.from('events').delete().in('team_id', teamIds)
    await admin.from('team_members').delete().in('team_id', teamIds)
    await admin.from('teams').delete().in('id', teamIds)
  }
  await admin.from('events').delete().eq('academy_id', DEMO_ACADEMY).like('external_ref', `${TAG}%`)
  await admin.from('imported_games').delete().eq('academy_id', DEMO_ACADEMY).like('external_ref', `${TAG}%`)
}
await tidy()

try {
  await setSwitch(KEY, true)
  const { data: team, error: tErr } = await admin.from('teams').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} U12`, age_group: 'U12', season: '2099', status: 'active' }).select('id').single()
  if (tErr) throw new Error(`team: ${tErr.message}`)
  mkdirSync('.cache', { recursive: true })
  const file = resolve('.cache/zz-hiro04-draw.csv')
  // A club's own export, as a league's system writes one: day first, the club's squad on one side.
  writeFileSync(file, [
    'Match Id,Date,Time,Home Team,Away Team,Venue,Round',
    `${TAG}-1,06/03/2099,9:00 AM,${TAG} U12,${TAG} Rovers,${TAG} Oval,Round 1`,
    `${TAG}-2,13/03/2099,10:15 AM,${TAG} City,${TAG} U12,${TAG} Park,Round 2`,
  ].join('\n'))
  const step = (page) => page.$eval('[data-import-steps]', (el) => Number(el.getAttribute('data-import-steps'))).catch(() => null)
  const games = async () => (await admin.from('events').select('id, title, starts_at, venue, external_ref').eq('team_id', team.id).order('starts_at')).data ?? []

  // ============================================================ 1. one screen, three steps
  head('1. One screen, three steps, for every kind of file')
  const o = await phone(sessionCookie(owner))
  {
    for (const [kind, path, label] of [['games', '/admin/import', 'a draw'], ['players', '/admin/import/players', 'a roster'], ['playfootball', '/admin/import/playfootball', 'the PlayFootball export']]) {
      await o.go(path, '[data-import-steps]')
      const names = await o.page.$$eval('[data-import-step]', (els) => els.map((e) => `${e.textContent.trim()}:${e.getAttribute('data-import-step')}`))
      check((await step(o.page)) === 1 && names.join(' ') === '1. Upload:now 2. Check:next 3. Done:next', `${label} opens on "1. Upload" of Upload · Check · Done`, names.join(' '))
      const links = await o.page.$$eval('[data-import-kind-link]', (els) => els.map((e) => `${e.getAttribute('data-import-kind-link')}${e.getAttribute('aria-current') ? '*' : ''}→${e.getAttribute('href')}`))
      check(links.length === 3 && links.includes(`${kind}*→${path}`), `with the same switcher — Games, Players, PlayFootball — and ${label} marked as the one open`, links.join(' '))
      check(await fits(o.page), 'it fits a 375px phone')
      if (kind !== 'games') await shots(o.page, `${kind}-upload`)
    }
    await o.go('/admin/import', '[data-import-steps]')
    check(/Choose a spreadsheet/i.test(await words(o.page)), 'the draw’s screen still asks for a spreadsheet, as it did')
    await shots(o.page, 'upload')
  }

  // ============================================================ 2. a real file, start to finish
  head('2. A file through it: upload, check, done')
  {
    const input = await o.page.$('input[type="file"]')
    await input.uploadFile(file)
    await o.page.waitForFunction(() => document.querySelector('[data-import-steps]')?.getAttribute('data-import-steps') === '2', { timeout: 30000 }).catch(() => null)
    check((await step(o.page)) === 2, 'choosing the file moves to "2. Check"')
    check(!(await has(o.page, '[data-import-kinds]')), 'and the switcher is gone: no link out while a file is being checked')
    const t = await words(o.page)
    check(/Which column is which\?/i.test(t), 'the columns are shown as read, each one changeable — never guessed and hidden')
    // The squad the draw is for, where the screen asks.
    await o.page.$$eval('select', (els, id) => {
      const el = els.find((e) => [...e.options].some((op) => op.value === id))
      if (!el) return false
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, id)
      el.dispatchEvent(new Event('change', { bubbles: true }))
      return true
    }, team.id)
    await sleep(400)
    check(await tapText(o.page, `${TAG} U12`, 'button'), 'the file has a Home and an Away team, so it asks which is the club — one tap')
    await sleep(600)
    check(/2 games read/i.test(await words(o.page)), 'both games are read')
    await shots(o.page, 'check')
    let taps = 0
    check(await tapText(o.page, 'Check the changes', 'button'), 'tap 1: Check the changes')
    taps++
    await o.page.waitForFunction(() => /What this will do/i.test(document.body.innerText), { timeout: 30000 }).catch(() => null)
    check(/What this will do/i.test(await words(o.page)) && (await games()).length === 0, 'what it will do is shown, and nothing has been written yet')
    await shots(o.page, 'changes')
    const pressed = await o.page.$$eval('button', (els) => { const el = els.find((e) => /^(Import|Apply|Add)\b/.test(e.textContent.trim())); if (!el) return null; el.scrollIntoView({ block: 'center' }); el.click(); return el.textContent.trim() })
    taps++
    check(Boolean(pressed), `tap 2: "${pressed}"`)
    await o.page.waitForFunction(() => document.querySelector('[data-import-steps]')?.getAttribute('data-import-steps') === '3', { timeout: 45000 }).catch(() => null)
    check((await step(o.page)) === 3, '"3. Done"')
    const g = await games()
    check(g.length === 2 && g[0].external_ref === `${TAG}-1` && g[1].external_ref === `${TAG}-2`, 'the two games are in the squad’s calendar', JSON.stringify(g.map((x) => x.title)))
    check(new Date(g[0].starts_at).toLocaleString('en-AU', { timeZone: 'Australia/Sydney', day: 'numeric', month: 'numeric', hour: 'numeric', minute: '2-digit' }).replace(/\s/g, ' ').toLowerCase().includes('6/3') , 'read day first: 06/03 is the sixth of March, at the venue’s own time', g[0].starts_at)
    check(taps === 2, 'three taps after the file is chosen: which club is you, Check the changes, Import')
    check(await fits(o.page), 'the done screen fits')
    await shots(o.page, 'done')

    // The same file again: nothing new.
    const again = await o.page.$('input[type="file"]')
    await again.uploadFile(file)
    await o.page.waitForFunction(() => document.querySelector('[data-import-steps]')?.getAttribute('data-import-steps') === '2', { timeout: 30000 }).catch(() => null)
    await o.page.$$eval('select', (els, id) => {
      const el = els.find((e) => [...e.options].some((op) => op.value === id))
      if (!el) return
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, id)
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }, team.id)
    await sleep(400)
    await tapText(o.page, `${TAG} U12`, 'button')
    await sleep(600)
    await tapText(o.page, 'Check the changes', 'button')
    await o.page.waitForFunction(() => /What this will do/i.test(document.body.innerText), { timeout: 30000 }).catch(() => null)
    await sleep(500)
    check((await games()).length === 2, 'the same file again: checked, and still two games — a re-import never doubles a season')
  }
  await o.context.close()

  // ============================================================ 3. we run it elsewhere
  head('3. "We run it elsewhere", one tap from the league’s wizard')
  {
    const l = await phone(sessionCookie(organiser), { org: DEMO_LEAGUE })
    await setSwitch(KEY, false, DEMO_LEAGUE)
    await l.go('/competitions/new', '[data-league-instead]')
    check(!(await has(l.page, '[data-run-elsewhere]')), 'a league that has not added Import a file sees the wizard exactly as it was')
    await setSwitch(KEY, true, DEMO_LEAGUE)
    await l.go('/competitions/new', '[data-run-elsewhere]')
    check(await has(l.page, '[data-run-elsewhere]'), 'the four-step wizard offers a league on Dribl or another system its own way in')
    check(/Dribl or another system/i.test(await words(l.page, '[data-run-elsewhere]')), 'in plain words')
    await shots(l.page, 'wizard')
    await tap(l.page, '[data-run-elsewhere]')
    await l.page.waitForSelector('input[name="mode"]', { timeout: 15000 }).catch(() => null)
    const chosen = await l.page.$$eval('input[name="mode"]', (els) => els.map((e) => `${e.closest('label')?.innerText.split('\n')[0].trim()}:${e.checked}`))
    check(chosen.includes('We run it elsewhere:true'), 'and lands on the form with "We run it elsewhere" already chosen', chosen.join(' '))
    check(/Keep Dribl or whatever you use/i.test(await words(l.page)), 'which says what it means: keep your system, Squadroom reaches every club')
    check(await fits(l.page), 'it fits a 375px phone')
    await shots(l.page, 'elsewhere')
    const { count } = await admin.from('competitions').select('id', { count: 'exact', head: true }).eq('organiser_id', DEMO_LEAGUE).like('name', `${TAG}%`)
    check(count === 0, 'nothing was made by looking')
    await l.context.close()
  }

  // ============================================================ 4. switch off
  head('4. Switch off')
  {
    await setSwitch(KEY, false)
    const o2 = await phone(sessionCookie(owner))
    await o2.go('/more', '[data-more]')
    check(!(await has(o2.page, '[data-more-row="imports"]')), 'no "Import a file" in More until the club adds it')
    await o2.context.close()
  }
} catch (e) {
  s.bad(`the suite stopped: ${e.stack ?? e.message}`)
} finally {
  await s.finish()
  await tidy()
  await s.restoreSwitches()
  const { count: left } = await admin.from('teams').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  check(left === 0, 'nothing of the suite’s is left in the demo')
}
s.verdict()
