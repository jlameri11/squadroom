// Run: NODE_NO_WARNINGS=1 node --env-file=.env.local scripts/test-hiro-08-offers.mjs
//   (needs the app running — npm run dev)
//
// hiro item 8 (Joey, 20 Dec 2026; docs/HIRO_BUILD.md): "Trials → offers:
// trial form; bulk invite/confirm/decline with editable club-branded email
// templates; turn a group into offers in one action; family accepts by
// secure link, signs code of conduct (required), pays a deposit; accepting
// makes them a member."  Switch: `offers`, off by default. 0361–0363.
//
//   1. switch off — no list, no templates, the functions refuse, an offer is
//      made and accepted exactly as it is today;
//   2. the trial form: the short form in one tap, a trialist registers from
//      the club's public page and lands on the trial's list;
//   3. templates: the club rewords an email, never a child's name in a
//      subject, the rendered email carries the club's wording, crest and
//      colour (rendered from lib/mail, nothing sent), reset puts it back;
//   4. one action for a group: invite, confirm, tell them it is a no — the
//      counts, a message in the app that never names a child, and with no
//      mail key the answer says email is not set up;
//   5. "make offers to a group" in three taps from the trial's list;
//   6. the link: made for one account, refused to another, expiry, replay;
//      no link accepts anything without the account signed in;
//   7. accepting: the Code of Conduct first, the deposit holds the place,
//      the membership is made when the deposit is paid (or recorded by
//      hand, or at once with no deposit) — registration, team, team chat,
//      the balance owing; PlayFootball first still holds;
//   8. decline with a reason, the place to the next child, expiry, a
//      reminder to the undecided, the board's counts;
//   9. another club, a stranger, a parent: nothing; the tables are closed;
//  10. the screens at 375px, light and dark (.shots/hiro/08-*.png), and the
//      taps counted.
//
// Demo Academy only; everything is tagged and removed; no email is sent.
import { createClient } from '@supabase/supabase-js'
import { createHash } from 'node:crypto'
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
import { signInBoth } from './_auth.mjs'
import { createAccount, deleteAccount, accountId } from './_account.mjs'
import { resolveBaseUrl } from './_base-url.mjs'
import { DEMO_ACADEMY } from './_orgs.mjs'
import { renderClubEmail, fillTemplate, DEFAULT_CLUB_EMAILS, CLUB_EMAIL_KINDS } from '../lib/mail/club-templates.ts'

const BASE = await resolveBaseUrl()
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const ref = new URL(URL_).hostname.split('.')[0]
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const stranger = createClient(URL_, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } })
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const SHOTS = '.shots/hiro'
mkdirSync(SHOTS, { recursive: true })

let passed = 0
const ok = (m) => { passed++; console.log(`  \x1b[32m✓\x1b[0m ${m}`) }
const bad = (m) => { console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }
const check = (pass, yes, no) => (pass ? ok(yes) : bad(no ?? yes))
const head = (m) => console.log(`\n${m}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const TAG = 'ZZ-hiro08'
const FAM_EMAIL = 'zz.hiro08.family@squadroom-demo.test'
const FAM2_EMAIL = 'zz.hiro08.second@squadroom-demo.test'
const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
const KIDS = ['Zadie', 'Quill', 'Wren', 'Yarrow', 'Xanthe'] // names no notification may carry
const MAIL_KEY = Boolean(process.env.RESEND_API_KEY)

const owner = await signInBoth(admin, 'head@squadroom-demo.test')
const oldParent = await signInBoth(admin, 'p61400000011@squadroom.invalid')
const ravens = await signInBoth(admin, 'p61400000091@squadroom.invalid')
if (!owner || !oldParent || !ravens) {
  console.log("  could not sign in — the project's auth rate limit, not a failure")
  process.exit(2)
}
if (MAIL_KEY) {
  console.log('  a mail key is set on this machine — this suite sends nothing, so it will not run with one (exit 2)')
  process.exit(2)
}
const cookieOf = (who) => `sb-${ref}-auth-token=base64-${Buffer.from(JSON.stringify(who.session)).toString('base64')}`
const post = (path, body, cookie) =>
  fetch(`${BASE}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) })
const clientOf = (cookies) => {
  const raw = cookies.filter((c) => c.name.startsWith(`sb-${ref}-auth-token`)).sort((a, b) => a.name.localeCompare(b.name)).map((c) => c.value).join('')
  const session = JSON.parse(Buffer.from(decodeURIComponent(raw).replace(/^base64-/, ''), 'base64').toString('utf8'))
  return createClient(URL_, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${session.access_token}` } } })
}
const sha = (s) => createHash('sha256').update(s).digest('hex')

async function tidy() {
  const ids = []
  for (const e of [FAM_EMAIL, FAM2_EMAIL]) {
    const id = await accountId(admin, e).catch(() => null)
    if (id) ids.push(id)
  }
  const { data: kids } = await admin.from('players').select('id').eq('academy_id', DEMO_ACADEMY).like('full_name', `%${TAG}`)
  const kidIds = (kids ?? []).map((k) => k.id)
  if (kidIds.length) {
    await admin.from('refunds').delete().in('player_id', kidIds)
    await admin.from('payments').delete().in('player_id', kidIds)
  }
  await admin.from('registration_requests').delete().eq('academy_id', DEMO_ACADEMY).like('child_name', `%${TAG}`)
  const { data: progs } = await admin.from('programs').select('id').eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  for (const p of progs ?? []) {
    await admin.from('events').delete().eq('program_id', p.id)
    await admin.from('programs').delete().eq('id', p.id)
  }
  await admin.from('events').delete().eq('academy_id', DEMO_ACADEMY).like('title', `${TAG}%`)
  await admin.from('payment_requests').delete().eq('academy_id', DEMO_ACADEMY).like('title', `${TAG}%`)
  if (kidIds.length) await admin.from('players').delete().in('id', kidIds)
  await admin.from('teams').delete().eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  await admin.from('consent_documents').delete().eq('academy_id', DEMO_ACADEMY).not('audience', 'is', null)
  await admin.from('club_email_templates').delete().eq('academy_id', DEMO_ACADEMY)
  if (ids.length) {
    await admin.from('notification_queue').delete().in('profile_id', ids)
    await admin.from('academy_members').delete().in('profile_id', ids)
  }
  await admin.from('activity_log').delete().eq('academy_id', DEMO_ACADEMY).in('action', ['conduct_published', 'payment_recorded_by_hand', 'trial_invite', 'trial_confirm', 'trial_decline', 'trial_offer', 'trial_remind']).then(() => {}, () => {})
  for (const e of [FAM_EMAIL, FAM2_EMAIL]) await deleteAccount(admin, e).catch(() => {})
}
await tidy()

const { data: extrasBefore } = await admin.from('academy_extras').select('feature').eq('academy_id', DEMO_ACADEMY)
const had = new Set((extrasBefore ?? []).map((r) => r.feature))
const { data: templatesBefore } = await admin.from('club_email_templates').select('kind').eq('academy_id', DEMO_ACADEMY)
const setSwitch = async (feature, on) => {
  if (on) await admin.from('academy_extras').upsert({ academy_id: DEMO_ACADEMY, feature }, { onConflict: 'academy_id,feature', ignoreDuplicates: true })
  else await admin.from('academy_extras').delete().eq('academy_id', DEMO_ACADEMY).eq('feature', feature)
}
const restoreSwitches = async () => {
  for (const f of ['offers', 'conduct_deposits', 'programs']) await setSwitch(f, had.has(f))
}

let browser = null
try {
  await setSwitch('programs', true)
  await setSwitch('offers', false)
  await setSwitch('conduct_deposits', false)
  browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
  async function phone(cookies) {
    const context = await browser.createBrowserContext()
    const page = await context.newPage()
    await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 })
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
    await page.setCookie(...cookies)
    await page.evaluateOnNewDocument((o) => { try { localStorage.setItem('squadroom.org', o) } catch {} }, DEMO_ACADEMY)
    const go = async (path, wait) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 90000 }).catch(() => null)
      if (wait) await page.waitForSelector(wait, { timeout: 30000 }).catch(() => null)
      await sleep(900)
    }
    return { page, go, context }
  }
  const sessionCookie = (who) => [{ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(who.session)).toString('base64'), domain: new URL(BASE).hostname, path: '/' }]
  const has = (page, sel) => page.$(sel).then(Boolean)
  const words = (page, sel = 'body') => page.$eval(sel, (el) => el.innerText).catch(() => '')
  const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= window.innerWidth + 1)
  const tapOn = async (page, sel) => {
    const found = await page.$eval(sel, (el) => { el.scrollIntoView({ block: 'center' }); el.click(); return true }).catch(() => false)
    await sleep(500)
    return found
  }
  async function shots(page, name, sel) {
    for (const scheme of ['light', 'dark']) {
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }])
      await sleep(250)
      if (sel) await page.$eval(sel, (el) => el.scrollIntoView({ block: 'start' })).then(() => page.evaluate(() => window.scrollBy(0, -72))).catch(() => {})
      await page.screenshot({ path: `${SHOTS}/08-${name}-${scheme}.png`, fullPage: !sel })
    }
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
  }
  const setValue = (page, sel, value) => page.$eval(sel, (i, v) => {
    const proto = i.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(i, v)
    i.dispatchEvent(new Event('input', { bubbles: true }))
  }, value)

  // ------------------------------------------------------------ what it works on
  const fam = await createAccount(BASE, { first: 'Parent', last: TAG, email: FAM_EMAIL, mobile: '0400 908 001' })
  const fam2 = await createAccount(BASE, { first: 'Second', last: TAG, email: FAM2_EMAIL, mobile: '0400 908 002' })
  const famId = await accountId(admin, FAM_EMAIL)
  const fam2Id = await accountId(admin, FAM2_EMAIL)
  const famC = clientOf(fam.cookies)
  const fam2C = clientOf(fam2.cookies)
  await admin.from('academy_members').insert({ academy_id: DEMO_ACADEMY, profile_id: fam2Id, role: 'parent', status: 'active' })

  const { data: team, error: teamErr } = await admin.from('teams').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} U10 Blue`, age_group: 'U10', season: '2099', status: 'active' }).select('id').single()
  if (teamErr) throw new Error(`team: ${teamErr.message}`)
  const { data: fee } = await admin.from('payment_requests').insert({ academy_id: DEMO_ACADEMY, title: `${TAG} Squad fee`, amount_cents: 30000, per_player: true, due_on: day(40), deposit_cents: 10000, deposit_non_refundable: true }).select('id').single()
  const { data: squad } = await admin.from('programs').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} U10 Blue 2099`, kind: 'squad', status: 'open', season: '2099', team_id: team.id, payment_request_id: fee.id, payment_required: true }).select('id').single()
  await admin.from('payment_requests').update({ program_id: squad.id }).eq('id', fee.id)
  const { data: squadB } = await admin.from('programs').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} U10 Gold 2099`, kind: 'squad', status: 'open', season: '2099' }).select('id').single()
  const { data: feeC } = await admin.from('payment_requests').insert({ academy_id: DEMO_ACADEMY, title: `${TAG} PF squad fee`, amount_cents: 20000, per_player: true, deposit_cents: 5000 }).select('id').single()
  const { data: squadC } = await admin.from('programs').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} U10 PlayFootball 2099`, kind: 'squad', status: 'open', season: '2099', requires_official_rego: true, payment_request_id: feeC.id, payment_required: true }).select('id').single()
  await admin.from('payment_requests').update({ program_id: squadC.id }).eq('id', feeC.id)
  const { data: trial } = await admin.from('programs').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} U10 trial`, kind: 'trial', status: 'open', season: '2099' }).select('id').single()
  const { data: sessionEvent, error: evErr } = await admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: team.id, title: `${TAG} trial session`, type: 'training', starts_at: new Date(Date.now() + 5 * 864e5).toISOString(), venue: `${TAG} Oval`, program_id: trial.id }).select('id').single()
  if (evErr) throw new Error(`session: ${evErr.message}`)

  const kid = async (first, guardian, dob) => {
    const { data: p, error } = await admin.from('players').insert({ academy_id: DEMO_ACADEMY, full_name: `${first} ${TAG}`, dob }).select('id').single()
    if (error) throw new Error(`player: ${error.message}`)
    await admin.from('player_guardians').insert({ academy_id: DEMO_ACADEMY, player_id: p.id, profile_id: guardian, relationship: 'parent' })
    const { data: r, error: rErr } = await admin.from('program_registrations').insert({ academy_id: DEMO_ACADEMY, program_id: trial.id, player_id: p.id, submitted_by: guardian, status: 'approved' }).select('id').single()
    if (rErr) throw new Error(`trial registration: ${rErr.message}`)
    return { player: p.id, reg: r.id, first }
  }
  const board = async (who = owner) => (await who.client.rpc('trialists', { p_program: trial.id })).data
  const bulk = (body, cookie = cookieOf(owner)) => post('/api/offers/bulk', { programId: trial.id, ...body }, cookie)
  const mine = async (client, offerId) => ((await client.rpc('my_offers')).data ?? []).find((o) => o.id === offerId)
  const told = async (profile) => ((await admin.from('notification_queue').select('title, body, url, payload').eq('profile_id', profile).eq('kind', 'offer').order('created_at')).data ?? [])

  // ============================================================ 1. switch off
  head('1. Switch off: no list, no templates, and an offer is what it is today')
  const yarrow = await kid('Yarrow', fam2Id, '2016-09-09')
  {
    check((await board()) === null, 'the trial has no Trialists list')
    const b = await bulk({ action: 'confirm', registrationIds: [yarrow.reg] })
    check(b.status === 403, 'one action for a group is refused', `${b.status}`)
    const t = await owner.client.rpc('save_email_template', { p_academy: DEMO_ACADEMY, p_kind: 'offer', p_subject: 'A place for you', p_body: 'We would like to offer a place.' })
    check(t.error?.code === '42501', 'the club cannot reword an email it does not send')
    const f = await owner.client.rpc('set_trial_form', { p_program: trial.id })
    check(f.error?.code === '42501', 'nor set the short trial form')
    // Today's offer, untouched: made one at a time, accepted at once — deposit or not.
    const made = await owner.client.rpc('make_offer', { p_registration: yarrow.reg, p_squad_program: squad.id, p_days: 7 })
    const acc = await fam2C.rpc('accept_offer', { p_offer: made.data })
    check(!made.error && !acc.error && acc.data.registration_id && !acc.data.needs_deposit, 'an offer made and accepted the old way makes the member at once', acc.error?.message ?? JSON.stringify(acc.data))
    const { data: pl } = await admin.from('players').select('team_id').eq('id', yarrow.player).single()
    check(pl.team_id === team.id, 'and puts the child in the squad, as before')
    const o = await phone(sessionCookie(owner))
    await o.go(`/admin/programs/${trial.id}`, 'h1, [data-skeleton]')
    check(!(await has(o.page, '[data-trialists]')), 'the trial’s screen draws no Trialists list')
    await o.go('/settings/academy', '[data-features-link]')
    check(!(await has(o.page, '[data-email-templates]')), 'and Settings → Club has no email wording')
    await o.go('/more/features', 'body')
    check(/Trial offers/i.test(await words(o.page)), 'More → Add features offers "Trial offers"')
    await o.context.close()
    // Put Yarrow back to a plain trialist for what follows.
    await admin.from('offers').delete().eq('id', made.data)
    await admin.from('program_registrations').delete().eq('program_id', squad.id).eq('player_id', yarrow.player)
    await admin.from('players').update({ team_id: null }).eq('id', yarrow.player)
    await admin.from('notification_queue').delete().eq('profile_id', fam2Id) // the old offer's message, which is today's wording
  }

  // ============================================================ 2. the trial form
  head('2. Switch on: the short trial form, and a trialist from the public page lands on the list')
  await setSwitch('offers', true)
  await setSwitch('conduct_deposits', true)
  const pubd = await owner.client.rpc('publish_conduct', { p_academy: DEMO_ACADEMY, p_audience: 'everyone', p_title: `${TAG} Code of Conduct`, p_body: 'We respect the referee, the other team and each other, on the field and off it.' })
  const conductId = pubd.data?.id
  let zadie = null
  {
    check((await famC.rpc('set_trial_form', { p_program: trial.id })).error?.code === '42501', 'a parent cannot set a trial’s form')
    const f = await owner.client.rpc('set_trial_form', { p_program: trial.id })
    check(!f.error && f.data.length === 2 && f.data[0].label === 'Current club and team' && f.data[1].label === 'Preferred position', 'one tap gives the trial a short form: current club and team, preferred position', f.error?.message)
    const pub = (await stranger.rpc('public_programs', { p_slug: 'demo-academy' })).data
    const prog = pub.programs.find((p) => p.id === trial.id)
    check(prog?.kind === 'trial' && prog.questions.length === 2 && pub.conduct?.parents?.id === conductId, 'the club’s public page carries the trial with its form and the Code of Conduct to sign')
    const required = (pub.consents ?? []).filter((c) => c.required).map((c) => ({ id: c.id, version: c.version }))
    const body = { slug: 'demo-academy', programId: trial.id, childName: `Zadie ${TAG}`, childDob: '2016-02-02', consents: required, conductDocumentId: conductId, conductSignedName: `Parent ${TAG}` }
    const short = await post('/api/register/request', { ...body, answers: { current_club: 'Riverside FC U9' } }, fam.cookie)
    check(short.status === 400, 'the form’s questions are required')
    const res = await post('/api/register/request', { ...body, answers: { current_club: 'Riverside FC U9', position: 'Midfielder' } }, fam.cookie)
    const made = await res.json()
    check(res.ok && made.requestId, 'a parent registers a trialist: child, birthday, current club, position, their own contact, the Code of Conduct', `${res.status} ${JSON.stringify(made)}`)
    const b0 = await board()
    check(b0 && b0.waiting === 1 && b0.program.has_form === true, 'the list says one registration is waiting for the club')
    const appr = await post('/api/register/approve', { requestId: made.requestId, decision: 'approve' }, cookieOf(owner))
    check(appr.ok, 'the club accepts it', `${appr.status} ${await appr.text()}`)
    const b1 = await board()
    const row = b1.players.find((p) => p.name === `Zadie ${TAG}`)
    check(Boolean(row) && row.status === 'approved' && row.answers?.position === 'Midfielder' && b1.waiting === 0, 'and the trialist is on the trial’s list, with what the form asked')
    zadie = { player: row.player_id, reg: row.registration_id, first: 'Zadie' }
  }
  const quill = await kid('Quill', famId, '2015-03-03')
  const wren = await kid('Wren', fam2Id, '2016-05-05')
  const xanthe = await kid('Xanthe', fam2Id, '2016-07-07')

  // ============================================================ 3. templates
  head('3. The club’s own emails: reworded, rendered with its crest, put back')
  {
    const { data: club } = await admin.from('academies').select('name, logo_url, primary_colour').eq('id', DEMO_ACADEMY).single()
    check((await famC.rpc('save_email_template', { p_academy: DEMO_ACADEMY, p_kind: 'offer', p_subject: 'A place for you', p_body: 'We would like to offer a place.' })).error?.code === '42501', 'a parent cannot reword the club’s emails')
    check((await famC.rpc('email_templates', { p_academy: DEMO_ACADEMY })).data === null, 'nor read them')
    const named = await owner.client.rpc('save_email_template', { p_academy: DEMO_ACADEMY, p_kind: 'offer', p_subject: 'A place for {{child_first_name}}', p_body: 'We would like to offer a place.' })
    check(named.error?.code === '22023' && /subject/.test(named.error.message), 'a child’s name in the subject line is refused: it shows on a lock screen', named.error?.message)
    const WORDS = 'Up the Demos! We would love {{child_first_name}} in {{team_name}} for {{season}}. {{fee_line}} Tell us by {{accept_by}}.'
    const saved = await owner.client.rpc('save_email_template', { p_academy: DEMO_ACADEMY, p_kind: 'offer', p_subject: 'Your place at {{club_name}} ({{team_name}})', p_body: `Dear {{parent_first_name}},\n\n${WORDS}` })
    check(!saved.error, 'the owner rewords the offer email', saved.error?.message)
    const t = (await owner.client.rpc('email_templates', { p_academy: DEMO_ACADEMY })).data
    check(Object.keys(t).join() === 'offer' && t.offer.subject.startsWith('Your place at'), 'only the reworded one is stored; the other five are the standard wording')
    const fields = { parent_first_name: 'Parent', child_first_name: 'Zadie', team_name: 'U10 Blue', season: '2099', accept_by: 'Friday 1 January', fee_line: 'The fee is $300.00: a deposit of $100.00 now, and the rest of $200.00 by 1 March.' }
    const out = renderClubEmail({ kind: 'offer', template: t.offer, club, fields, link: 'https://example.test/offer/1?k=abc', site: 'https://example.test' })
    check(out.html.includes('Up the Demos! We would love Zadie in U10 Blue for 2099.') && out.text.includes('Up the Demos!'), 'the rendered email carries the club’s wording, filled in for the family')
    check(out.html.includes('data-club-crest') && out.html.includes(club.logo_url.replace(/&/g, '&amp;')) && out.html.includes(`alt="${club.name} crest"`), 'the club’s crest')
    check(out.html.includes(`background:${club.primary_colour}`) && out.html.includes(`>${club.name}<`), 'its name and its colour')
    check(out.subject === `Your place at ${club.name} (U10 Blue)` && out.html.includes('href="https://example.test/offer/1?k=abc"') && /See the offer/.test(out.html), 'the subject and the button to the offer')
    check(out.html.includes('a deposit of $100.00 now, and the rest of $200.00') && !/\{\{/.test(out.html + out.subject + out.text), 'the fee as one total with its split, and no merge field left unfilled')
    check(fillTemplate('Hello {{child_first_name}} at {{club_name}}', { child_first_name: 'Zadie', club_name: 'Demo' }, true) === 'Hello  at Demo', 'a subject is never given a child’s name, whatever the template says')
    const std = renderClubEmail({ kind: 'trial_unsuccessful', club, fields })
    check(/Thank you for bringing Zadie/.test(std.text) && /not about Zadie’s future in the game/.test(std.text) && !/unfortunately|rejected|failed/i.test(std.text), 'the standard "unsuccessful" email is kind')
    check(CLUB_EMAIL_KINDS.length === 6 && CLUB_EMAIL_KINDS.every((k) => DEFAULT_CLUB_EMAILS[k.kind] && !/\{\{\s*child/.test(DEFAULT_CLUB_EMAILS[k.kind].subject)), 'six emails have standard wording, none with a child’s name in its subject')
    const pv = await post('/api/offers/preview', { academyId: DEMO_ACADEMY, kind: 'offer' }, cookieOf(owner))
    const pvBody = await pv.json()
    check(pv.ok && pvBody.html.includes('Up the Demos!') && pvBody.html.includes('data-club-crest'), 'the preview is the same email, drawn by the server and not sent')
    check((await post('/api/offers/preview', { academyId: DEMO_ACADEMY, kind: 'offer' }, fam.cookie)).status === 403, 'a parent cannot ask for it')
    const o = await phone(sessionCookie(owner))
    await o.go('/settings/academy', '[data-email-templates]')
    await tapOn(o.page, '[data-template-kind="offer"]')
    check(/yours/i.test(await words(o.page, '[data-template-kind="offer"]')) && (await o.page.$eval('[data-template-body]', (el) => el.value)).includes('Up the Demos!'), 'Settings → Club shows the club’s wording to edit')
    await tapOn(o.page, '[data-template-preview]')
    await o.page.waitForSelector('[data-template-preview-pane] iframe', { timeout: 20000 }).catch(() => null)
    check(await has(o.page, '[data-template-preview-pane] iframe'), 'with a preview')
    check(await fits(o.page), 'it fits a 375px phone')
    await shots(o.page, 'email-templates', '[data-email-templates]')
    await tapOn(o.page, '[data-template-reset]')
    await sleep(900)
    const after = (await owner.client.rpc('email_templates', { p_academy: DEMO_ACADEMY })).data
    check(Object.keys(after).length === 0 && (await o.page.$eval('[data-template-body]', (el) => el.value)).includes('Good news'), '"Reset to the standard wording" puts it back')
    await o.context.close()
  }

  // ============================================================ 4. the group
  head('4. One action for a group: invite, confirm, tell them it is a no')
  {
    check((await bulk({ action: 'confirm', registrationIds: [zadie.reg] }, fam.cookie)).status === 403, 'a parent cannot act on the trial')
    check((await famC.rpc('trial_bulk', { p_program: trial.id, p_action: 'offer', p_registrations: [zadie.reg], p_squad_program: squad.id })).error?.code === '42501', 'a parent cannot make an offer — not for their own child either')
    check((await bulk({ action: 'confirm', registrationIds: [zadie.reg] }, null)).status === 401, 'nobody signed out can')
    const inv = await bulk({ action: 'invite', registrationIds: [zadie.reg, quill.reg, wren.reg, yarrow.reg], eventId: sessionEvent.id })
    const invBody = await inv.json()
    check(inv.ok && invBody.done === 4 && invBody.families === 2 && invBody.messaged === 4, 'invite four to a session: 4 trialists, 2 families, a message for each child', JSON.stringify(invBody))
    check(invBody.email === 'not_set_up' && invBody.emailed === 0, 'with no mail key the action is done and the answer says email is not set up')
    const famMsgs = await told(famId)
    check(famMsgs.length === 2 && famMsgs.every((m) => m.title === 'You are invited to a trial session' && m.url === `/calendar/${sessionEvent.id}`), 'each parent has a message in the app that opens the session')
    const all = [...famMsgs, ...(await told(fam2Id))]
    check(all.every((m) => !KIDS.some((k) => (m.title + ' ' + m.body).includes(k))), 'and no message names a child (it is shown as a push)')
    const conf = await (await bulk({ action: 'confirm', registrationIds: [zadie.reg, quill.reg, wren.reg] })).json()
    check(conf.done === 3, 'confirm three')
    const dec = await (await bulk({ action: 'decline', registrationIds: [yarrow.reg] })).json()
    check(dec.done === 1 && dec.families === 1, 'tell one family it is a no')
    const b = await board()
    const step = Object.fromEntries(b.players.map((p) => [p.name.split(' ')[0], p.step]))
    check(step.Zadie === 'confirmed' && step.Quill === 'confirmed' && step.Wren === 'confirmed' && step.Yarrow === 'unsuccessful' && step.Xanthe === null, 'the list shows where each is up to', JSON.stringify(step))
    const last = (await told(fam2Id)).at(-1)
    check(last.title === 'An update on the trial' && !/unsuccessful|no place/i.test(last.title + last.body), 'the "no" arrives as a plain line in the app; the kind words are the email’s')
    const none = await bulk({ action: 'invite', registrationIds: [] })
    check(none.status === 400, 'nothing ticked is nothing done')
  }

  // ============================================================ 5. offers in three taps
  head('5. "Make offers to a group": three taps from the trial’s list')
  let offers = {}
  {
    for (const k of [zadie, quill]) await owner.client.rpc('place_trial_player', { p_program: trial.id, p_player: k.player, p_team: team.id })
    const o = await phone(sessionCookie(owner))
    await o.go(`/admin/programs/${trial.id}`, '[data-trialists]')
    check(await has(o.page, '[data-trialists]'), 'the trial’s screen has the Trialists list')
    await shots(o.page, 'trialists', '[data-trialists]')
    let taps = 0
    taps += (await tapOn(o.page, `[data-group="${team.id}"]`)) ? 1 : 0 // 1: the pencilled team
    check((await words(o.page, '[data-bulk-bar]')).includes('2 ticked'), 'tap 1 — the pencilled team: both of its trialists are ticked')
    taps += (await tapOn(o.page, '[data-bulk="offer"]')) ? 1 : 0 // 2: Make offers
    const sheet = await words(o.page, '[data-bulk-confirm="offer"]')
    check(/Offer 2 places/i.test(sheet) && /a deposit of \$100\.00 holds the place, the rest of \$200\.00/.test(sheet), 'tap 2 — Make offers: one confirm, with the squad for that team chosen and the fee as one total', sheet.slice(0, 200))
    check((await o.page.$eval('[data-offer-squad]', (s) => s.value)) === squad.id, 'the squad program of the pencilled team is the one offered')
    await shots(o.page, 'make-offers-confirm')
    taps += (await tapOn(o.page, '[data-bulk-go]')) ? 1 : 0 // 3: Send 2 offers
    await o.page.waitForSelector('[data-bulk-done="offer"]', { timeout: 30000 }).catch(() => null)
    const doneText = await words(o.page, '[data-bulk-done]')
    check(taps === 3 && /2 offers made/.test(doneText), `tap 3 — Send 2 offers: done in ${taps} taps`, doneText)
    check(/message in the app/.test(doneText) && /Email is not set up yet, so no email was sent/.test(doneText), 'and it says plainly that email is not set up')
    check(await fits(o.page), 'it fits a 375px phone')
    await shots(o.page, 'offers-made', '[data-trialists]')
    await o.context.close()

    const third = await (await bulk({ action: 'offer', registrationIds: [wren.reg, yarrow.reg], squadProgramId: squad.id, acceptBy: day(5) })).json()
    check(third.done === 2, 'two more by the same action (one of them told "no" earlier: offering undoes that)')
    const b = await board()
    for (const p of b.players) if (p.offer) offers[p.name.split(' ')[0]] = p.offer.id
    check(b.counts.offered === 4 && b.counts.accepted === 0 && b.players.find((p) => p.name.startsWith('Yarrow')).step !== 'unsuccessful', 'the board: 4 offered', JSON.stringify(b.counts))
    const { data: row } = await admin.from('offers').select('expires_at, kind, status').eq('id', offers.Wren).single()
    const endOfDay = new Date(row.expires_at).toLocaleString('en-AU', { timeZone: 'Australia/Sydney', hour12: false })
    check(row.kind === 'trial' && new Date(row.expires_at).toLocaleDateString('en-CA', { timeZone: 'Australia/Sydney' }) === day(5) && /23:59:59/.test(endOfDay), 'an offer runs to the end of the day the club set, at the club', endOfDay)
    const msgs = (await told(famId)).filter((m) => m.title === 'A place has been offered')
    check(msgs.length === 2 && msgs.every((m) => /^\/offer\//.test(m.url) && !KIDS.some((k) => (m.title + m.body).includes(k))), 'the family’s message opens the offer and names no child')
    const { data: links } = await admin.from('offer_links').select('offer_id, profile_id, token_hash, expires_at, used_at').in('offer_id', Object.values(offers))
    check(links.length === 4 && links.every((l) => /^[0-9a-f]{64}$/.test(l.token_hash) && !l.used_at), 'each offer’s email got a link for one account: only its hash is kept')
    check(links.find((l) => l.offer_id === offers.Zadie).profile_id === famId && links.find((l) => l.offer_id === offers.Wren).profile_id === fam2Id, 'made for the parent it was sent to')
    const spots = await admin.rpc('quote_payment', { p_request: fee.id })
    void spots
    const again = await (await bulk({ action: 'offer', registrationIds: [zadie.reg], squadProgramId: squad.id, acceptBy: day(6) })).json()
    const { count: oneOffer } = await admin.from('offers').select('id', { count: 'exact', head: true }).eq('trial_registration_id', zadie.reg).eq('squad_program_id', squad.id)
    check(again.done === 1 && oneOffer === 1, 'offering again re-dates the one offer; it never makes a second')
  }

  // ============================================================ 6. the link
  head('6. The link: one account’s, expiring, used once — and never enough on its own')
  const zLink = 'zadie-link-' + 'a'.repeat(32)
  {
    await admin.from('offer_links').delete().eq('offer_id', offers.Zadie)
    const { data: o } = await admin.from('offers').select('expires_at').eq('id', offers.Zadie).single()
    await admin.from('offer_links').insert({ academy_id: DEMO_ACADEMY, offer_id: offers.Zadie, profile_id: famId, token_hash: sha(zLink), expires_at: o.expires_at })
    const signedOut = await fetch(`${BASE}/offer/${offers.Zadie}?k=${zLink}`, { redirect: 'manual' })
    const to = (signedOut.headers.get('location') ?? '') + (await signedOut.text())
    check(to.includes(`signin?next=${encodeURIComponent(`/offer/${offers.Zadie}?k=${zLink}`)}`) && !to.includes('has been offered'), 'opened signed out, the link shows nothing and goes to sign in (or create the account) and straight back, link and all', `${signedOut.status}`)
    check(Boolean((await stranger.rpc('open_offer_link', { p_offer: offers.Zadie, p_token: zLink })).error) && Boolean((await stranger.rpc('accept_offer', { p_offer: offers.Zadie, p_token: zLink })).error), 'a stranger holding the link can open and accept nothing')
    check(!(await famC.rpc('open_offer_link', { p_offer: offers.Zadie, p_token: zLink })).error, 'the account it was made for: good')
    const wrong = await fam2C.rpc('open_offer_link', { p_offer: offers.Zadie, p_token: zLink })
    check(wrong.error?.code === '42501' && /different account/.test(wrong.error.message), 'another account, signed in, with the same link: "sent to a different account"', wrong.error?.message)
    const wrongAcc = await fam2C.rpc('accept_offer', { p_offer: offers.Zadie, p_token: zLink })
    check(wrongAcc.error?.code === '42501', 'and it cannot accept the offer')
    check((await oldParent.client.rpc('accept_offer', { p_offer: offers.Zadie })).error?.code === '42501', 'nor can any other parent, link or no link')
    const guess = await famC.rpc('open_offer_link', { p_offer: offers.Zadie, p_token: 'not-the-link' })
    check(guess.error?.code === '42501', 'a made-up link is refused')
    const borrowed = await fam2C.rpc('accept_offer', { p_offer: offers.Wren, p_token: zLink })
    check(Boolean(borrowed.error), 'a link is for its own offer: it does not open another')
    await admin.from('offer_links').update({ expires_at: new Date(Date.now() - 60e3).toISOString() }).eq('offer_id', offers.Zadie)
    const late = await famC.rpc('open_offer_link', { p_offer: offers.Zadie, p_token: zLink })
    check(late.error?.code === '22023' && /expired/.test(late.error.message), 'past its date the link has expired', late.error?.message)
    await admin.from('offer_links').update({ expires_at: o.expires_at }).eq('offer_id', offers.Zadie)
  }

  // ============================================================ 7. accepting
  head('7. Accepting: the Code of Conduct, the deposit that holds the place, the membership')
  const qLink = 'quill-link-' + 'b'.repeat(32)
  {
    const { data: qo } = await admin.from('offers').select('expires_at').eq('id', offers.Quill).single()
    await admin.from('offer_links').delete().eq('offer_id', offers.Quill)
    await admin.from('offer_links').insert({ academy_id: DEMO_ACADEMY, offer_id: offers.Quill, profile_id: famId, token_hash: sha(qLink), expires_at: qo.expires_at })
    // In the browser: open the link, type a name, ONE tap.
    const f = await phone(fam.browserCookies)
    await f.go(`/offer/${offers.Quill}?k=${qLink}`, '[data-offer-kind]')
    const t = await words(f.page, '[data-offer-kind]')
    // The heading is in capitals by CSS since the look.
    check(/Quill has been offered a place in/i.test(t) && /2099/.test(t) && /Demo Academy/i.test(t), 'the offer page: the team, the season, the club', t.slice(0, 200))
    const feeText = await words(f.page, '[data-offer-fee]')
    check(/\$300\.00/.test(feeText) && /Deposit of \$100\.00 now, the rest of \$200\.00 by/.test(feeText) && /One total/.test(feeText) && /non-refundable/.test(feeText), 'the fee as ONE total with the deposit split and the club’s words', feeText)
    check(await has(f.page, '[data-conduct-sign]'), 'the Code of Conduct to read and sign')
    const btn = () => f.page.$$eval('button', (bs) => { const b = bs.find((x) => /Accept and pay deposit/.test(x.textContent)); return b ? { disabled: b.disabled } : null })
    check((await btn())?.disabled === true, 'the button is "Accept and pay deposit", and it waits for the signature')
    const unsigned = await famC.rpc('accept_offer', { p_offer: offers.Quill, p_token: qLink })
    check(Boolean(unsigned.error) && /Code of Conduct/.test(unsigned.error.message), 'the database refuses the acceptance without it, whatever the page does', unsigned.error?.message)
    await shots(f.page, 'offer-page')
    await setValue(f.page, '[data-conduct-name]', `Parent ${TAG}`)
    await sleep(300)
    let taps = 0
    taps += (await f.page.$$eval('button', (bs) => { const b = bs.find((x) => /Accept and pay deposit/.test(x.textContent)); if (b && !b.disabled) { b.scrollIntoView({ block: 'center' }); b.click(); return true } return false })) ? 1 : 0
    await f.page.waitForSelector('[data-awaiting-deposit]', { timeout: 30000 }).catch(() => null)
    check(taps === 1 && (await has(f.page, '[data-awaiting-deposit]')), 'ONE tap after typing the name: the yes is recorded (three allowed)')
    const wt = await words(f.page, '[data-awaiting-deposit]')
    check(/You have said yes/.test(wt) && /deposit of \$100\.00/.test(wt) && /takes the deposit itself/.test(wt), 'this club has no card payments set up, so the page says how the deposit is taken — no dead Pay button', wt)
    check(await fits(f.page), 'it fits a 375px phone')
    await shots(f.page, 'offer-deposit-awaited')

    const { data: sig } = await admin.from('consent_acceptances').select('signed_name, document_id').eq('player_id', quill.player).eq('document_id', conductId).eq('profile_id', famId).maybeSingle()
    check(sig?.signed_name === `Parent ${TAG}`, 'the signature is kept: the name, the version')
    const st = await mine(famC, offers.Quill)
    check(st.state === 'awaiting_deposit' && st.fee.deposit_cents === 10000 && st.fee.net_cents === 30000, 'the offer: said yes, deposit awaited')
    const { data: notYet } = await admin.from('program_registrations').select('id').eq('program_id', squad.id).eq('player_id', quill.player)
    const { data: plBefore } = await admin.from('players').select('team_id').eq('id', quill.player).single()
    check(notYet.length === 0 && plBefore.team_id === null, 'not a member yet: no registration, not in the team')
    const { data: left } = await admin.rpc('quote_payment', { p_request: fee.id })
    void left
    const co = await post('/api/payments/checkout', { requestId: fee.id, playerId: quill.player }, fam.cookie)
    const coBody = await co.json().catch(() => ({}))
    check(co.status === 409 && /setting up payments/.test(coBody.error ?? ''), 'the deposit goes through the fees’ own checkout on the club’s own Stripe account (here the club has none yet, and it says so)', `${co.status} ${coBody.error}`)

    // Stripe's webhook, stood in for: the deposit is paid.
    const { data: chan } = await admin.from('channels').select('id').eq('team_id', team.id).eq('type', 'team').maybeSingle()
    const { error: payErr } = await admin.from('payments').insert({ academy_id: DEMO_ACADEMY, request_id: fee.id, profile_id: famId, player_id: quill.player, amount_cents: 10000, currency: 'aud', status: 'pending', instalment_seq: 1 })
    const pending = await mine(famC, offers.Quill)
    check(!payErr && pending.state === 'awaiting_deposit', 'a payment that has only been started changes nothing')
    await admin.from('payments').update({ status: 'paid', paid_at: new Date().toISOString() }).eq('request_id', fee.id).eq('player_id', quill.player)
    const done = await mine(famC, offers.Quill)
    check(done.state === 'accepted' && done.registration_status === 'approved', 'the deposit is paid: the offer is accepted — by the database, the moment the payment is', JSON.stringify([done.state, done.registration_status]))
    const { data: reg } = await admin.from('program_registrations').select('status, submitted_by, decided_by, note').eq('program_id', squad.id).eq('player_id', quill.player).single()
    check(reg.status === 'approved' && reg.submitted_by === famId && reg.decided_by === owner.session.user.id, 'a member: registered in the squad program, approved by the club that offered')
    const { data: pl } = await admin.from('players').select('team_id').eq('id', quill.player).single()
    check(pl.team_id === team.id, 'the player is in the team')
    const { data: g } = await admin.from('player_guardians').select('profile_id').eq('player_id', quill.player)
    check(g.some((x) => x.profile_id === famId), 'the parent is linked')
    const { data: cm } = chan ? await admin.from('channel_members').select('profile_id').eq('channel_id', chan.id).eq('profile_id', famId) : { data: [] }
    check(Boolean(chan) && cm.length === 1, 'and in the team’s chat')
    const owing = ((await famC.rpc('my_payment_requests', { p_academy: DEMO_ACADEMY })).data ?? []).find((r) => r.request_id === fee.id && r.player_id === quill.player)
    check(owing?.status === 'deposit_paid' && owing.balance_cents === 20000, 'the balance is an ordinary amount owing: deposit paid, $200.00 to pay')
    check((await told(famId)).some((m) => m.title === 'The place is yours'), 'the family is told in the app')
    const replay = await famC.rpc('open_offer_link', { p_offer: offers.Quill, p_token: qLink })
    check(replay.error?.code === '22023' && /already been used/.test(replay.error.message), 'the link is spent: a replay is refused', replay.error?.message)
    const twice = await famC.rpc('accept_offer', { p_offer: offers.Quill })
    check(/already accepted/.test(twice.error?.message ?? ''), 'and the offer cannot be accepted twice')
    const mail = await post('/api/offers/accepted', { offerId: offers.Quill }, fam.cookie)
    const mailBody = await mail.json()
    const { data: mailed } = await admin.from('offers').select('accepted_mailed_at').eq('id', offers.Quill).single()
    check(mail.ok && mailBody.email === 'not_set_up' && Boolean(mailed.accepted_mailed_at), 'the "accepted" email is the club’s template, asked for once (here: no mail key, said so)', JSON.stringify(mailBody))
    check((await post('/api/offers/accepted', { offerId: offers.Quill }, fam2.cookie)).status === 404, 'another family cannot ask about it')
    await f.go(`/offer/${offers.Quill}`, '[data-offer-kind]')
    check(/Accepted/.test(await words(f.page)), 'the page says accepted')
    await shots(f.page, 'offer-accepted')
    // Another account, signed in, following the first family's link.
    const w = await phone(fam2.browserCookies)
    await w.go(`/offer/${offers.Quill}?k=${qLink}`, '[data-offer-missing]')
    check(/sent to a different account/.test(await words(w.page, '[data-offer-missing]')), 'another account following the link is told to sign in as the one it was sent to, and sees nothing of the offer')
    await shots(w.page, 'offer-wrong-account')
    await w.context.close()
    await f.context.close()

    // Recorded by hand: the same family's second child (a club with no card payments).
    // Zadie's parent signed the Code of Conduct when registering for the trial: nothing asks twice.
    const q = await famC.rpc('accept_offer', { p_offer: offers.Zadie, p_token: zLink })
    check(!q.error && q.data.needs_deposit === true && q.data.deposit_cents === 10000, 'a second child, signed for at the trial form: yes with the link, nothing asked twice, and the deposit is awaited', q.error?.message)
    const hand = await owner.client.rpc('record_payment_by_hand', { p_request: fee.id, p_player: zadie.player, p_note: 'cash' })
    const qAfter = await mine(famC, offers.Zadie)
    check(!hand.error && hand.data.part === 'deposit' && qAfter.state === 'accepted', 'the Treasurer records the deposit by hand: the place is theirs', hand.error?.message ?? qAfter.state)

    // No deposit on the squad: accepting is final at once.
    const gold = await (await bulk({ action: 'offer', registrationIds: [xanthe.reg], squadProgramId: squadB.id, acceptBy: day(5) })).json()
    const xOffer = (await board()).players.find((p) => p.name.startsWith('Xanthe')).offer.id
    await fam2C.rpc('sign_conduct', { p_academy: DEMO_ACADEMY, p_player: xanthe.player, p_name: `Second ${TAG}` })
    const x = await fam2C.rpc('accept_offer', { p_offer: xOffer })
    check(gold.done === 1 && !x.error && !x.data.needs_deposit && Boolean(x.data.registration_id), 'a squad with no deposit: accepting makes the member immediately')

    // PlayFootball first still holds.
    await (await bulk({ action: 'offer', registrationIds: [yarrow.reg], squadProgramId: squadC.id, acceptBy: day(5) })).json()
    const { data: yOffers } = await admin.from('offers').select('id').eq('trial_registration_id', yarrow.reg).eq('squad_program_id', squadC.id)
    await fam2C.rpc('sign_conduct', { p_academy: DEMO_ACADEMY, p_player: yarrow.player, p_name: `Second ${TAG}` })
    const y = await fam2C.rpc('accept_offer', { p_offer: yOffers[0].id })
    const { data: yReg } = await admin.from('program_registrations').select('status').eq('program_id', squadC.id).eq('player_id', yarrow.player).maybeSingle()
    const { count: yPays } = await admin.from('payments').select('id', { count: 'exact', head: true }).eq('player_id', yarrow.player)
    check(!y.error && y.data.waiting_for === 'playfootball' && !y.data.needs_deposit && yReg?.status === 'pending' && yPays === 0, 'where PlayFootball comes first and is not confirmed: the place is held as pending and no deposit is asked — accepting never replaces PlayFootball', JSON.stringify(y.data ?? y.error))
  }

  // ============================================================ 8. no, next, expiry, reminder
  head('8. Declining with a reason, the next child, expiry, a reminder')
  {
    const stillYarrow = (await board()).players.find((p) => p.name.startsWith('Yarrow'))
    void stillYarrow
    const no = await fam2C.rpc('decline_offer', { p_offer: offers.Wren, p_reason: '  Moving to the coast  ' })
    check(!no.error, 'a family declines in one call, with a reason')
    const b = await board()
    const w = b.players.find((p) => p.name.startsWith('Wren'))
    check(w.offer.state === 'declined' && w.offer.decline_reason === 'Moving to the coast' && b.counts.declined === 1, 'the club sees the "no" and the reason')
    const noReason = await famC.rpc('decline_offer', { p_offer: offers.Zadie })
    check(Boolean(noReason.error), 'an accepted offer cannot be declined afterwards')
    // The place that came back goes to the next child: Yarrow's offer in the Blue squad is still open — expire it instead and use Xanthe? Everyone has an offer; make one more trialist.
    const next = await kid('Vesper', fam2Id, '2016-11-11')
    KIDS.push('Vesper')
    const o = await phone(sessionCookie(owner))
    await o.go(`/admin/programs/${trial.id}`, '[data-trialists]')
    check(await has(o.page, `[data-offer-next="${next.reg}"]`), 'beside the declined place: "Offer this place to" the next child')
    const tapped = await tapOn(o.page, `[data-offer-next="${next.reg}"]`)
    await o.page.waitForSelector('[data-bulk-done="offer"]', { timeout: 30000 }).catch(() => null)
    const b2 = await board()
    const v = b2.players.find((p) => p.name.startsWith('Vesper'))
    check(tapped && v.offer?.state === 'offered' && v.offer.squad_program_id === squad.id, 'one tap offers the same place to the next child')
    // Expiry.
    await admin.from('offers').update({ expires_at: new Date(Date.now() - 60e3).toISOString() }).eq('id', v.offer.id)
    const b3 = await board()
    check(b3.players.find((p) => p.name.startsWith('Vesper')).offer.state === 'expired' && b3.counts.expired === 1, 'past the day the club set, an unanswered offer is expired')
    await fam2C.rpc('sign_conduct', { p_academy: DEMO_ACADEMY, p_player: next.player, p_name: `Second ${TAG}` })
    const lateAcc = await fam2C.rpc('accept_offer', { p_offer: v.offer.id })
    check(/lapsed/.test(lateAcc.error?.message ?? ''), 'and can no longer be accepted')
    // Offer it again, then remind the undecided.
    await (await bulk({ action: 'offer', registrationIds: [next.reg], squadProgramId: squad.id, acceptBy: day(4) })).json()
    const before = (await told(fam2Id)).length
    await o.go(`/admin/programs/${trial.id}`, '[data-remind-undecided]')
    const counts = await words(o.page, '[data-offer-counts]')
    check(/1\s*offered/i.test(counts) && /4\s*accepted/i.test(counts) && /2\s*deposit paid/i.test(counts) && /1\s*declined/i.test(counts), 'the live board: offered, accepted, deposit paid, declined, expired', counts.replace(/\s+/g, ' '))
    await shots(o.page, 'offer-board', '[data-trialists]')
    const reminded = await tapOn(o.page, '[data-remind-undecided]')
    await o.page.waitForSelector('[data-bulk-done="remind"]', { timeout: 30000 }).catch(() => null)
    const after = await told(fam2Id)
    const nudge = after.at(-1)
    check(reminded && after.length === before + 1 && nudge.title === 'A place is waiting for your answer' && !KIDS.some((k) => (nudge.title + nudge.body).includes(k)), 'one tap reminds the undecided: a nudge that names no child', JSON.stringify(nudge))
    const twice = await (await bulk({ action: 'remind' })).json()
    check(twice.done === 0 && twice.skipped === 1, 'and not twice in a day')
    await o.context.close()
  }

  // ============================================================ 9. nobody else
  head('9. Another club, a stranger, and the tables themselves')
  {
    check((await ravens.client.rpc('trialists', { p_program: trial.id })).data === null, 'another club’s owner reads nothing of the trial')
    check((await ravens.client.rpc('trial_bulk', { p_program: trial.id, p_action: 'confirm', p_registrations: [zadie.reg] })).error?.code === '42501', 'and can do nothing to it')
    check((await ravens.client.rpc('email_templates', { p_academy: DEMO_ACADEMY })).data === null, 'nor read the club’s emails')
    check((await bulk({ action: 'confirm', registrationIds: [zadie.reg] }, cookieOf(ravens))).status === 403, 'nor through the route')
    const s = await Promise.all([
      stranger.rpc('trialists', { p_program: trial.id }), stranger.rpc('trial_bulk', { p_program: trial.id, p_action: 'confirm' }),
      stranger.rpc('email_templates', { p_academy: DEMO_ACADEMY }), stranger.rpc('my_offers'), stranger.rpc('decline_offer', { p_offer: offers.Wren }),
    ])
    check(s.every((r) => Boolean(r.error)), 'a stranger can call none of it')
    for (const who of [['a parent', famC], ['the owner', owner.client], ['a stranger', stranger]]) {
      const r = await Promise.all(['offer_links', 'club_email_templates', 'trialist_steps'].map((t) => who[1].from(t).select('*').limit(1)))
      check(r.every((x) => Boolean(x.error) || (x.data ?? []).length === 0), `${who[0]} reads no row of the links, the templates or the steps directly`)
    }
    const w = await owner.client.from('offer_links').insert({ academy_id: DEMO_ACADEMY, offer_id: offers.Wren, profile_id: famId, token_hash: sha('x'), expires_at: new Date().toISOString() })
    check(Boolean(w.error), 'nor can anybody mint a link from a browser')
    check(((await oldParent.client.rpc('my_offers')).data ?? []).every((o) => !Object.values(offers).includes(o.id)), 'another family sees none of these offers')
  }

  // ============================================================ 10. switch off again
  head('10. Switched off again')
  {
    await setSwitch('offers', false)
    check((await board()) === null, 'the list is gone')
    const o = await phone(sessionCookie(owner))
    await o.go(`/admin/programs/${trial.id}`, 'h1, [data-skeleton]')
    check(!(await has(o.page, '[data-trialists]')), 'and is not drawn')
    await o.context.close()
  }
} catch (e) {
  bad(`the suite stopped: ${e.stack ?? e.message}`)
} finally {
  if (browser) await browser.close().catch(() => {})
  await tidy()
  await restoreSwitches()
  const { data: extrasAfter } = await admin.from('academy_extras').select('feature').eq('academy_id', DEMO_ACADEMY)
  // Only this suite's own switches: another builder's suite may be lending its own to the demo at the same moment.
  const now = new Set((extrasAfter ?? []).map((r) => r.feature))
  check(['offers', 'conduct_deposits', 'programs'].every((f) => now.has(f) === had.has(f)), 'the switches this suite touched are as they were found')
  const { count: teamsLeft } = await admin.from('teams').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  const { count: tLeft } = await admin.from('club_email_templates').select('kind', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY)
  check(teamsLeft === 0 && tLeft === (templatesBefore ?? []).length, 'and nothing of the suite’s is left in the demo')
}

console.log(`\n${process.exitCode ? '\x1b[31mFAILED\x1b[0m' : '\x1b[32mAll passed\x1b[0m'} — ${passed} checks`)
