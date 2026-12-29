// Run: node --env-file=.env.local scripts/test-hiro-09-conduct-deposits.mjs
//   (needs the app running — npm run dev)
//
// hiro item 9 (Joey, 20 Dec 2026; docs/HIRO_BUILD.md): "Code-of-conduct
// sign-off and deposits on every registration."  Switch: `conduct_deposits`,
// off by default. Migrations 0364–0366.
//
//   1. switch off — the public page carries no Code of Conduct and no
//      deposit, the editor refuses, every requirement in the database is
//      dormant, a fee's schedule is what it was;
//   2. the club writes its Code of Conduct: versions, a separate one for
//      coaches, the old tick-box readers never list it;
//   3. switch on — every path is REFUSED BY THE DATABASE without the typed
//      name: the public form (and PlayFootball's Step 2, the same table), a
//      coach registering, a program joined in the app, an accepted offer, a
//      join by link that adds a child; signed, each goes through and the
//      signature is kept against the version that was signed;
//   4. the club sees who has and has not signed; the family reads what it
//      signed, and an old signature keeps its version after a new one is
//      published;
//   5. deposits — the maths (an amount, a percentage), ONE total with its
//      split, the balance as an ordinary amount owing with its due date and
//      instalments, "Deposit paid $X · $Y to pay by …" on Home and the
//      payments list, the Treasurer's register, the finance export's
//      columns, the receipt, recorded by hand, the refund path, the club's
//      "non-refundable" words;
//   6. another club and a stranger see nothing; a parent cannot write any of it;
//   7. the screens at 375px, light and dark (.shots/hiro/09-*.png).
//
// Demo Academy only. Everything made here is tagged and removed, and the
// feature list is put back as found.
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
import { signInBoth } from './_auth.mjs'
import { createAccount, deleteAccount, accountId } from './_account.mjs'
import { resolveBaseUrl } from './_base-url.mjs'
import { DEMO_ACADEMY } from './_orgs.mjs'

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

const KEY = 'conduct_deposits'
const TAG = 'ZZ-hiro09'
const FAM_EMAIL = 'zz.hiro09.family@squadroom-demo.test'
const FAM2_EMAIL = 'zz.hiro09.joiner@squadroom-demo.test'
const ADULT_EMAIL = 'zz.hiro09.adult@squadroom-demo.test'
const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
const REST_BY = day(40)
const restByWords = new Date(REST_BY + 'T12:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })

const owner = await signInBoth(admin, 'head@squadroom-demo.test')
const coach = await signInBoth(admin, 'p61400000002@squadroom.invalid')
const oldParent = await signInBoth(admin, 'p61400000011@squadroom.invalid')
const ravens = await signInBoth(admin, 'p61400000091@squadroom.invalid')
if (!owner || !coach || !oldParent || !ravens) {
  console.log("  could not sign in — the project's auth rate limit, not a failure")
  process.exit(2)
}
const cookieOf = (who) => `sb-${ref}-auth-token=base64-${Buffer.from(JSON.stringify(who.session)).toString('base64')}`
const post = (path, body, cookie) =>
  fetch(`${BASE}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) })
const clientOf = (cookies) => {
  // The session a route gave an account, as a supabase-js client of its own.
  const raw = cookies.filter((c) => c.name.startsWith(`sb-${ref}-auth-token`)).sort((a, b) => a.name.localeCompare(b.name)).map((c) => c.value).join('')
  const session = JSON.parse(Buffer.from(decodeURIComponent(raw).replace(/^base64-/, ''), 'base64').toString('utf8'))
  return { client: createClient(URL_, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${session.access_token}` } } }), session }
}

// ------------------------------------------------------------------ tidy
async function tidy() {
  const ids = []
  for (const e of [FAM_EMAIL, FAM2_EMAIL, ADULT_EMAIL]) {
    const id = await accountId(admin, e).catch(() => null)
    if (id) ids.push(id)
  }
  const { data: progs } = await admin.from('programs').select('id, payment_request_id').eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  const { data: kids } = await admin.from('players').select('id').eq('academy_id', DEMO_ACADEMY).like('full_name', `${TAG}%`)
  const kidIds = (kids ?? []).map((k) => k.id)
  if (kidIds.length) {
    await admin.from('refunds').delete().in('player_id', kidIds)
    await admin.from('payments').delete().in('player_id', kidIds)
  }
  await admin.from('registration_requests').delete().eq('academy_id', DEMO_ACADEMY).like('child_name', `${TAG}%`)
  await admin.from('join_requests').delete().eq('academy_id', DEMO_ACADEMY).like('full_name', `${TAG}%`)
  await admin.from('join_links').delete().eq('academy_id', DEMO_ACADEMY).eq('label', TAG)
  for (const p of progs ?? []) await admin.from('programs').delete().eq('id', p.id)
  await admin.from('payment_requests').delete().eq('academy_id', DEMO_ACADEMY).like('title', `${TAG}%`)
  if (kidIds.length) await admin.from('players').delete().in('id', kidIds)
  await admin.from('consent_documents').delete().eq('academy_id', DEMO_ACADEMY).not('audience', 'is', null)
  if (ids.length) {
    await admin.from('notification_queue').delete().in('profile_id', ids)
    await admin.from('academy_members').delete().in('profile_id', ids)
  }
  await admin.from('activity_log').delete().eq('academy_id', DEMO_ACADEMY).in('action', ['conduct_published', 'payment_recorded_by_hand']).then(() => {}, () => {})
  for (const e of [FAM_EMAIL, FAM2_EMAIL, ADULT_EMAIL]) await deleteAccount(admin, e).catch(() => {})
}
await tidy()

// The features as found; this suite adds and removes only its own two rows.
const { data: extrasBefore } = await admin.from('academy_extras').select('feature').eq('academy_id', DEMO_ACADEMY)
const had = new Set((extrasBefore ?? []).map((r) => r.feature))
const setSwitch = async (feature, on) => {
  if (on) await admin.from('academy_extras').upsert({ academy_id: DEMO_ACADEMY, feature }, { onConflict: 'academy_id,feature', ignoreDuplicates: true })
  else await admin.from('academy_extras').delete().eq('academy_id', DEMO_ACADEMY).eq('feature', feature)
}
const restoreSwitches = async () => {
  for (const f of [KEY, 'programs']) await setSwitch(f, had.has(f))
}

let browser = null
try {
  await setSwitch('programs', true)
  await setSwitch(KEY, false)

  // ------------------------------------------------------------ what it works on
  const fam = await createAccount(BASE, { first: TAG, last: 'Parent', email: FAM_EMAIL, mobile: '0400 909 001' })
  const famId = await accountId(admin, FAM_EMAIL)
  const famC = clientOf(fam.cookies)
  const { data: fee } = await admin.from('payment_requests').insert({ academy_id: DEMO_ACADEMY, title: `${TAG} Squad fee`, amount_cents: 30000, per_player: true, due_on: REST_BY }).select('id').single()
  const { data: squad } = await admin.from('programs').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} Squad`, kind: 'squad', status: 'open', season: '2027', payment_request_id: fee.id, payment_required: true }).select('id').single()
  await admin.from('payment_requests').update({ program_id: squad.id }).eq('id', fee.id)
  const { data: second } = await admin.from('programs').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} Holiday camp`, kind: 'camp', status: 'open', season: '2027' }).select('id').single()
  const { data: trial } = await admin.from('programs').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} Trial`, kind: 'trial', status: 'open', season: '2027' }).select('id').single()
  const pub = async () => (await stranger.rpc('public_programs', { p_slug: 'demo-academy' })).data
  const required = ((await pub()).consents ?? []).filter((c) => c.required).map((c) => ({ id: c.id, version: c.version }))
  const register = (body, cookie = fam.cookie) =>
    post('/api/register/request', { slug: 'demo-academy', programId: squad.id, childName: `${TAG} Alex`, childDob: '2014-04-04', consents: required, ...body }, cookie)

  // ============================================================ 1. switch off
  head('1. Switch off: nothing on the public page, the editor refuses, the database asks for nothing')
  {
    const p0 = await pub()
    check(p0.conduct == null, 'the public registration page carries no Code of Conduct to sign', `conduct: ${JSON.stringify(p0.conduct)}`)
    // A deposit written straight onto the fee, and a live document, both by the service role: still dormant.
    await admin.from('payment_requests').update({ deposit_cents: 10000 }).eq('id', fee.id)
    const { data: planted } = await admin.from('consent_documents').insert({ academy_id: DEMO_ACADEMY, kind: 'code_of_conduct', title: `${TAG} planted`, body: 'Planted with the switch off — nobody is asked to sign this.', version: 1, audience: 'everyone', live_at: new Date().toISOString() }).select('id').single()
    const p1 = await pub()
    const prog = p1.programs.find((x) => x.id === squad.id)
    check(p1.conduct == null && prog.deposit_cents == null && prog.amount_cents === 30000, 'a document and a deposit in the tables change nothing while the switch is off', `${JSON.stringify(p1.conduct)} ${prog.deposit_cents}`)
    const pubd = await owner.client.rpc('publish_conduct', { p_academy: DEMO_ACADEMY, p_audience: 'everyone', p_title: 'Code of Conduct', p_body: 'A club without the switch cannot publish one of these.' })
    check(pubd.error?.code === '42501' && /Add features/.test(pubd.error.message), 'the club cannot publish a Code of Conduct until it adds the switch', pubd.error?.message)
    const dep = await owner.client.rpc('set_program_deposit', { p_program: squad.id, p_deposit_cents: 10000, p_deposit_percent: null })
    check(dep.error?.code === '42501', 'nor set a deposit', dep.error?.message)
    const q = (await owner.client.rpc('quote_payment', { p_request: fee.id })).data
    check(q && q.schedule.length === 1 && q.schedule[0].amount_cents === 30000 && !('deposit_cents' in q) && !('label' in q.schedule[0]), 'a fee is quoted as one payment of the whole amount, with no deposit keys', JSON.stringify(q))
    const res = await register({})
    const body = await res.json()
    check(res.ok && body.requestId, 'a registration goes through with no signature, as it does today', `${res.status} ${JSON.stringify(body)}`)
    const { data: row } = await admin.from('registration_requests').select('conduct_document_id, conduct_signed_name').eq('id', body.requestId).single()
    check(row.conduct_document_id === null && row.conduct_signed_name === null, 'and nothing about a Code of Conduct is kept on it')
    await admin.from('registration_requests').delete().eq('id', body.requestId)
    await admin.from('consent_documents').delete().eq('id', planted.id)
    await admin.from('payment_requests').update({ deposit_cents: null }).eq('id', fee.id)
  }

  // ============================================================ 2. the editor
  head('2. Switch on: the club writes its Code of Conduct, in versions')
  await setSwitch(KEY, true)
  const V1 = 'Version one. We respect the referee, the other team and each other.\n\nWe cheer for every child.'
  const V2 = 'Version two. We respect the referee, the other team and each other.\n\nWe cheer for every child, and we stay behind the barrier.'
  let docV2 = null
  let coachesDoc = null
  {
    const no = await famC.client.rpc('publish_conduct', { p_academy: DEMO_ACADEMY, p_audience: 'everyone', p_title: 'Mine', p_body: 'A stranger to the committee writing the club rules.' })
    check(no.error?.code === '42501', 'someone who does not run the club cannot write it', no.error?.message)
    const coachNo = await coach.client.rpc('publish_conduct', { p_academy: DEMO_ACADEMY, p_audience: 'everyone', p_title: 'Mine', p_body: 'A coach writing the club rules on their own.' })
    check(coachNo.error?.code === '42501', 'nor can a coach')
    const a = await owner.client.rpc('publish_conduct', { p_academy: DEMO_ACADEMY, p_audience: 'everyone', p_title: `${TAG} Code of Conduct`, p_body: V1 })
    check(!a.error && a.data.version === 1 && a.data.changed, 'the owner publishes it: version 1', a.error?.message)
    const same = await owner.client.rpc('publish_conduct', { p_academy: DEMO_ACADEMY, p_audience: 'everyone', p_title: `${TAG} Code of Conduct`, p_body: V1 })
    check(!same.error && same.data.version === 1 && same.data.changed === false, 'publishing the same words again makes no new version')
    const short = await owner.client.rpc('publish_conduct', { p_academy: DEMO_ACADEMY, p_audience: 'everyone', p_title: 'x', p_body: 'short' })
    check(short.error?.code === '22023', 'a title and some words are needed', short.error?.message)
    const b = await owner.client.rpc('publish_conduct', { p_academy: DEMO_ACADEMY, p_audience: 'everyone', p_title: `${TAG} Code of Conduct`, p_body: V2 })
    check(!b.error && b.data.version === 2, 'a change is version 2')
    docV2 = b.data.id
    const c = await owner.client.rpc('publish_conduct', { p_academy: DEMO_ACADEMY, p_audience: 'coaches', p_title: `${TAG} Coaches’ Code`, p_body: 'Coaches give every player fair time and are never alone with one child.' })
    check(!c.error && c.data.version === 1, 'coaches can have their own, with its own version 1')
    coachesDoc = c.data.id
    const list = (await owner.client.rpc('conduct_documents', { p_academy: DEMO_ACADEMY })).data
    const live = list.documents.filter((d) => !d.retired_at)
    check(list.on && list.documents.length === 3 && live.length === 2 && list.documents.some((d) => d.audience === 'everyone' && d.version === 1 && d.retired_at), 'the editor lists what is live for each and keeps version 1 as it was', JSON.stringify(list.documents.map((d) => [d.audience, d.version, Boolean(d.retired_at)])))
    const p = await pub()
    check(p.conduct?.parents?.id === docV2 && p.conduct.parents.version === 2 && p.conduct.parents.body === V2, 'the public page hands a parent version 2 to read and sign')
    check(p.conduct.coaches?.id === coachesDoc && p.conduct.players?.id === docV2, 'a coach gets the coaches’ one; a player, with none of their own, the one for everyone')
    check(!(p.consents ?? []).some((x) => x.id === docV2 || x.id === coachesDoc), 'it is never also a tick box among the old agreements')
    const mine = await famC.client.rpc('conduct_to_sign', { p_academy: DEMO_ACADEMY, p_for: 'parents' })
    check(mine.data?.id === docV2, 'a signed-in person is handed the same one')
  }

  // ============================================================ 3. refused without it
  head('3. Every way of registering is refused by the database without the typed name')
  let alex = null
  let alexRequest = null
  {
    // a. The public form.
    const none = await register({})
    const noneBody = await none.json()
    check(none.status === 400 && /Code of Conduct/.test(noneBody.error ?? ''), 'the public form without a signature: refused, in words', `${none.status} ${JSON.stringify(noneBody)}`)
    const blank = await register({ conductDocumentId: docV2, conductSignedName: ' ' })
    check(blank.status === 400, 'a blank name is not a signature')
    const { data: v1 } = await admin.from('consent_documents').select('id').eq('academy_id', DEMO_ACADEMY).eq('audience', 'everyone').eq('version', 1).single()
    const stale = await register({ conductDocumentId: v1.id, conductSignedName: `${TAG} Parent` })
    check(stale.status === 400, 'nor is a signature on a version the club has replaced')
    const direct = await admin.from('registration_requests').insert({ academy_id: DEMO_ACADEMY, program_id: squad.id, profile_id: famId, guardian_name: 'x', guardian_email: FAM_EMAIL, child_name: `${TAG} Direct`, child_dob: '2016-01-01', secret_hash: 'x'.repeat(64) })
    check(Boolean(direct.error) && /Code of Conduct/.test(direct.error.message), 'even the service role cannot write a request without it (a trigger, not the form)', direct.error?.message)
    const good = await register({ conductDocumentId: docV2, conductSignedName: `  ${TAG} Parent ` })
    const goodBody = await good.json()
    check(good.ok && goodBody.requestId, 'signed with a typed name it goes through', `${good.status} ${JSON.stringify(goodBody)}`)
    alexRequest = goodBody.requestId
    const { data: kept } = await admin.from('registration_requests').select('conduct_document_id, conduct_signed_name, conduct_signed_at').eq('id', alexRequest).single()
    check(kept.conduct_document_id === docV2 && kept.conduct_signed_name === `${TAG} Parent` && Boolean(kept.conduct_signed_at), 'the request keeps the version, the name (trimmed) and the time')

    // b. PlayFootball's Step 2 is the same table: a program that requires PlayFootball is no way round.
    await admin.from('programs').update({ requires_official_rego: true }).eq('id', second.id)
    const pf = await admin.from('registration_requests').insert({ academy_id: DEMO_ACADEMY, program_id: second.id, profile_id: famId, guardian_name: 'x', guardian_email: FAM_EMAIL, child_name: `${TAG} PF`, child_dob: '2016-01-01', secret_hash: 'y'.repeat(64), ffa_number: '12345678' })
    check(Boolean(pf.error) && /Code of Conduct/.test(pf.error.message), 'PlayFootball’s Step 2 (the same request, with an FFA number) is refused without it too')
    await admin.from('programs').update({ requires_official_rego: false }).eq('id', second.id)

    // c. An adult registering as a coach signs the coaches' one.
    const role = (doc) => admin.from('registration_requests').insert({ academy_id: DEMO_ACADEMY, profile_id: famId, guardian_name: 'x', guardian_email: FAM_EMAIL, child_name: `${TAG} Coach`, child_dob: '1990-01-01', for_self: true, register_as: 'coach', secret_hash: 'z'.repeat(64), ...(doc ? { conduct_document_id: doc, conduct_signed_name: `${TAG} Coach` } : {}) }).select('id').maybeSingle()
    check(Boolean((await role(null)).error), 'a coach registering without a signature: refused')
    check(Boolean((await role(docV2)).error), 'a coach signing the parents’ one: refused — theirs is the coaches’ one')
    const roleOk = await role(coachesDoc)
    check(!roleOk.error && roleOk.data?.id, 'signing the coaches’ one goes through', roleOk.error?.message)
    await admin.from('registration_requests').delete().eq('id', roleOk.data?.id ?? '00000000-0000-0000-0000-000000000000')

    // The club approves the public one: a player, a guardian, a registration — and the signature against the version.
    const appr = await post('/api/register/approve', { requestId: alexRequest, decision: 'approve' }, cookieOf(owner))
    const apprBody = await appr.json().catch(() => ({}))
    check(appr.ok, 'the club approves it', `${appr.status} ${JSON.stringify(apprBody)}`)
    const { data: after } = await admin.from('registration_requests').select('player_id, status').eq('id', alexRequest).single()
    alex = after.player_id
    const { data: sig } = await admin.from('consent_acceptances').select('signed_name, accepted, accepted_at, document_id').eq('player_id', alex).eq('profile_id', famId).eq('document_id', docV2).maybeSingle()
    check(sig?.signed_name === `${TAG} Parent` && sig.accepted === true && Boolean(sig.accepted_at), 'approval keeps the signature: the adult, their typed name, the time, version 2', JSON.stringify(sig))
  }

  // d. A program joined in the app.
  let bo = null
  {
    const { data: b } = await admin.from('players').insert({ academy_id: DEMO_ACADEMY, full_name: `${TAG} Bo`, dob: '2015-03-03' }).select('id').single()
    bo = b.id
    await admin.from('player_guardians').insert({ academy_id: DEMO_ACADEMY, player_id: bo, profile_id: famId, relationship: 'parent' })
    const reg = () => famC.client.from('program_registrations').insert({ academy_id: DEMO_ACADEMY, program_id: second.id, player_id: bo, submitted_by: famId }).select('id').maybeSingle()
    const no = await reg()
    check(Boolean(no.error) && /Code of Conduct/.test(no.error.message), 'a program joined in the app for a child nobody has signed for: refused', no.error?.message ?? 'went through')
    const other = await oldParent.client.rpc('sign_conduct', { p_academy: DEMO_ACADEMY, p_player: bo, p_name: 'Not Their Parent' })
    check(other.error?.code === '42501', 'another parent cannot sign for someone else’s child')
    const one = await famC.client.rpc('sign_conduct', { p_academy: DEMO_ACADEMY, p_player: bo, p_name: 'J' })
    check(one.error?.code === '22023', 'one letter is not a name')
    const s = await famC.client.rpc('sign_conduct', { p_academy: DEMO_ACADEMY, p_player: bo, p_name: `${TAG} Parent` })
    check(!s.error && s.data.version === 2, 'the parent signs with their typed name', s.error?.message)
    const yes = await reg()
    check(!yes.error && yes.data?.id, 'and then it goes through', yes.error?.message)
    // The club adding somebody by hand is not the family registering: allowed, and it shows as not signed.
    const { data: cy } = await admin.from('players').insert({ academy_id: DEMO_ACADEMY, full_name: `${TAG} Cy`, dob: '2015-05-05' }).select('id').single()
    const byClub = await owner.client.from('program_registrations').insert({ academy_id: DEMO_ACADEMY, program_id: second.id, player_id: cy.id, submitted_by: owner.session.user.id, status: 'approved' })
    check(!byClub.error, 'the club adding a child by hand is the club’s act, not a family registering — it is let through and shows as not signed', byClub.error?.message)
  }

  // e. An accepted offer.
  let dee = null
  let offerId = null
  {
    const { data: d } = await admin.from('players').insert({ academy_id: DEMO_ACADEMY, full_name: `${TAG} Dee`, dob: '2016-06-06' }).select('id').single()
    dee = d.id
    await admin.from('player_guardians').insert({ academy_id: DEMO_ACADEMY, player_id: dee, profile_id: famId, relationship: 'parent' })
    const { data: tr } = await admin.from('program_registrations').insert({ academy_id: DEMO_ACADEMY, program_id: trial.id, player_id: dee, submitted_by: famId, status: 'approved' }).select('id').single()
    const made = await owner.client.rpc('make_offer', { p_registration: tr.id, p_squad_program: squad.id, p_days: 7 })
    check(!made.error && made.data, 'the club offers a trialist a place', made.error?.message)
    offerId = made.data
    const no = await famC.client.rpc('accept_offer', { p_offer: offerId })
    check(Boolean(no.error) && /Code of Conduct/.test(no.error.message), 'accepting the offer without signing: refused', no.error?.message ?? 'accepted')
    const { data: still } = await admin.from('offers').select('status').eq('id', offerId).single()
    check(still.status === 'open', 'and the offer is still open, nothing half-done')
    await famC.client.rpc('sign_conduct', { p_academy: DEMO_ACADEMY, p_player: dee, p_name: `${TAG} Parent` })
    const yes = await famC.client.rpc('accept_offer', { p_offer: offerId })
    check(!yes.error, 'signed, the offer is accepted', yes.error?.message)
  }

  // f. A join by link that adds a child.
  let joinedKid = null
  {
    const { data: link } = await admin.from('join_links').insert({ academy_id: DEMO_ACADEMY, role: 'parent', label: TAG, created_by: owner.session.user.id }).select('id, token').single()
    const fam2 = await createAccount(BASE, { first: TAG, last: 'Joiner', email: FAM2_EMAIL, mobile: '0400 909 002' })
    const fam2Id = await accountId(admin, FAM2_EMAIL)
    const kid = [{ name: `${TAG} Eli`, dob: '2017-07-07' }]
    const no = await post('/api/join/request', { token: link.token, children: kid }, fam2.cookie)
    const noBody = await no.json()
    check(no.status === 400 && /Code of Conduct/.test(noBody.error ?? ''), 'joining by link with a child and no signature: refused, in words', `${no.status} ${JSON.stringify(noBody)}`)
    const alone = await admin.from('join_requests').insert({ academy_id: DEMO_ACADEMY, join_link_id: link.id, profile_id: fam2Id, full_name: `${TAG} Nobody`, secret_hash: 'q'.repeat(64), children_names: [], children: [] }).select('id').maybeSingle()
    check(!alone.error, 'a join that adds no child is asked for nothing', alone.error?.message)
    await admin.from('join_requests').delete().eq('id', alone.data?.id ?? '00000000-0000-0000-0000-000000000000')
    const yes = await post('/api/join/request', { token: link.token, children: kid, conductDocumentId: docV2, conductSignedName: `${TAG} Joiner` }, fam2.cookie)
    const yesBody = await yes.json()
    check(yes.ok && yesBody.requestId, 'signed, the request is made', `${yes.status} ${JSON.stringify(yesBody)}`)
    const appr = await post('/api/join/approve', { requestId: yesBody.requestId, decision: 'approve' }, cookieOf(owner))
    check(appr.ok, 'the club approves the join', `${appr.status} ${await appr.text()}`)
    const { data: eli } = await admin.from('players').select('id').eq('academy_id', DEMO_ACADEMY).eq('full_name', `${TAG} Eli`).maybeSingle()
    joinedKid = eli?.id ?? null
    const { data: sig } = joinedKid ? await admin.from('consent_acceptances').select('signed_name, document_id').eq('player_id', joinedKid).eq('profile_id', fam2Id).maybeSingle() : { data: null }
    check(sig?.signed_name === `${TAG} Joiner` && sig.document_id === docV2, 'and the signature is kept against the child the join made', JSON.stringify(sig))
  }

  // g. A player with their own login signs for themselves.
  let adultPlayer = null
  {
    const adult = await createAccount(BASE, { first: TAG, last: 'Adult', email: ADULT_EMAIL, mobile: '0400 909 003' })
    const adultId = await accountId(admin, ADULT_EMAIL)
    const adultC = clientOf(adult.cookies)
    await admin.from('academy_members').insert({ academy_id: DEMO_ACADEMY, profile_id: adultId, role: 'player', status: 'active' })
    const { data: pl, error: plErr } = await admin.from('players').insert({ academy_id: DEMO_ACADEMY, full_name: `${TAG} Adult`, dob: '2000-01-01', profile_id: adultId }).select('id').single()
    if (plErr) bad(`could not make the adult player: ${plErr.message}`)
    adultPlayer = pl?.id
    const reg = () => adultC.client.from('program_registrations').insert({ academy_id: DEMO_ACADEMY, program_id: second.id, player_id: adultPlayer, submitted_by: adultId }).select('id').maybeSingle()
    check(Boolean((await reg()).error), 'a player registering themselves without signing: refused')
    const s = await adultC.client.rpc('sign_conduct', { p_academy: DEMO_ACADEMY, p_player: adultPlayer, p_name: `${TAG} Adult` })
    check(!s.error, 'the player signs for themselves', s.error?.message)
    check(!(await reg()).error, 'and is registered')
    const own = (await adultC.client.rpc('my_conduct')).data ?? []
    check(own.length === 1 && own[0].mine === true && own[0].signed?.name === `${TAG} Adult`, 'their own record says what they signed')
  }

  // ============================================================ 4. who signed
  head('4. The club sees who has signed; the family reads what it signed')
  {
    const all = (await owner.client.rpc('conduct_signatures', { p_academy: DEMO_ACADEMY, p_program: second.id })).data
    const names = Object.fromEntries(all.rows.map((r) => [r.player, r]))
    check(all.asked && all.signed === 2 && all.unsigned === 1, `the camp: ${all.signed} signed, ${all.unsigned} not — a count`, JSON.stringify(all))
    check(names[`${TAG} Bo`]?.signed && names[`${TAG} Bo`].signed_name === `${TAG} Parent` && names[`${TAG} Bo`].version === 2, 'a row says who signed, by what name, and which version')
    check(names[`${TAG} Cy`]?.signed === false, 'the child the club added by hand shows as not signed')
    check(names[`${TAG} Adult`]?.player_signed === true, 'and a player who signed for themselves is marked')
    check(all.rows[0].signed === false, 'not signed comes first')
    check((await famC.client.rpc('conduct_signatures', { p_academy: DEMO_ACADEMY, p_program: second.id })).data === null, 'a parent cannot read the club’s list')
    check((await ravens.client.rpc('conduct_signatures', { p_academy: DEMO_ACADEMY, p_program: second.id })).data === null, 'nor can another club’s owner')

    // A newer version: the old signature keeps pointing at what was signed.
    const V3 = V2 + '\n\nNo dogs on the field.'
    const c = await owner.client.rpc('publish_conduct', { p_academy: DEMO_ACADEMY, p_audience: 'everyone', p_title: `${TAG} Code of Conduct`, p_body: V3 })
    check(!c.error && c.data.version === 3, 'the club publishes version 3')
    const mine = (await famC.client.rpc('my_conduct')).data
    const a = mine.find((r) => r.player_id === alex)
    check(a?.signed?.version === 2 && a.signed.body === V2 && a.signed.name === `${TAG} Parent` && a.signed.current === false && a.current?.version === 3, 'the family still reads the words of version 2, which is what it signed, and is shown version 3 to sign', JSON.stringify(a?.signed))
    const { data: accRow } = await admin.from('consent_acceptances').select('document_id, signed_name').eq('player_id', alex).eq('profile_id', famId).eq('document_id', docV2).maybeSingle()
    check(accRow?.document_id === docV2 && accRow.signed_name === `${TAG} Parent`, 'the acceptance row still points at version 2')
    const edit = await owner.client.from('consent_documents').update({ body: 'Rewritten under their signatures.' }).eq('id', docV2).select('id')
    check(Boolean(edit.error), 'and nobody can rewrite version 2 under those signatures', edit.error?.message ?? 'it was rewritten')
    const again = await famC.client.rpc('sign_conduct', { p_academy: DEMO_ACADEMY, p_player: alex, p_name: `${TAG} Parent` })
    check(!again.error && again.data.version === 3, 'signing version 3 is a new signature')
    const { count } = await admin.from('consent_acceptances').select('id', { count: 'exact', head: true }).eq('player_id', alex).eq('profile_id', famId).in('document_id', [docV2, c.data.id])
    check(count === 2, 'beside the old one, which is kept')
    const sAfter = (await owner.client.rpc('conduct_signatures', { p_academy: DEMO_ACADEMY, p_program: second.id })).data
    check(sAfter.unsigned === 3, 'after a new version, the ones who signed only the old one count as not signed', JSON.stringify([sAfter.signed, sAfter.unsigned]))
  }

  // ============================================================ 5. deposits
  head('5. Deposits: one total with its split, the balance an ordinary amount owing')
  let depositPayment = null
  {
    const no = await famC.client.rpc('set_program_deposit', { p_program: squad.id, p_deposit_cents: 10000, p_deposit_percent: null })
    check(no.error?.code === '42501', 'a parent cannot set a deposit')
    const both = await owner.client.rpc('set_program_deposit', { p_program: squad.id, p_deposit_cents: 10000, p_deposit_percent: 25 })
    check(both.error?.code === '22023', 'an amount or a percentage, not both')
    const tiny = await owner.client.rpc('set_program_deposit', { p_program: squad.id, p_deposit_cents: 29950, p_deposit_percent: null })
    check(tiny.error?.code === '22023', 'a deposit that leaves 50 cents is refused')
    const noFee = await owner.client.rpc('set_program_deposit', { p_program: second.id, p_deposit_cents: 1000, p_deposit_percent: null })
    check(noFee.error?.code === '22023' && /fee first/.test(noFee.error.message), 'a program with no fee has nothing to take a deposit of')
    const pct = await owner.client.rpc('set_program_deposit', { p_program: squad.id, p_deposit_cents: null, p_deposit_percent: 25, p_rest_by: REST_BY })
    check(!pct.error && pct.data.deposit_cents === 7500 && pct.data.balance_cents === 22500 && pct.data.total_cents === 30000, '25% of $300.00 is a $75.00 deposit and $225.00 to come', JSON.stringify(pct.data ?? pct.error))
    const amt = await owner.client.rpc('set_program_deposit', { p_program: squad.id, p_deposit_cents: 10000, p_deposit_percent: null, p_rest_by: REST_BY, p_non_refundable: true })
    check(!amt.error && amt.data.deposit_cents === 10000 && amt.data.balance_cents === 20000, 'or an amount: $100.00 now, $200.00 to come')

    const prog = (await pub()).programs.find((x) => x.id === squad.id)
    check(prog.amount_cents === 30000 && prog.deposit_cents === 10000 && prog.balance_due_on === REST_BY && prog.deposit_non_refundable === true, 'the public page shows ONE total ($300.00) with its split, the day and the club’s words', JSON.stringify([prog.amount_cents, prog.deposit_cents, prog.balance_due_on, prog.deposit_non_refundable]))

    const q = (await famC.client.rpc('quote_payment', { p_request: fee.id, p_player: alex })).data
    const sum = q.schedule.reduce((n, s) => n + s.amount_cents, 0)
    check(q.net_cents === 30000 && q.deposit_cents === 10000 && q.balance_cents === 20000 && sum === 30000, 'the family’s quote: one total, a deposit and a balance that add up to it', JSON.stringify(q))
    check(q.schedule.length === 2 && q.schedule[0].label === 'deposit' && q.schedule[0].amount_cents === 10000 && q.schedule[1].label === 'balance' && q.schedule[1].due_on === REST_BY, 'the deposit is part 1, due now; the balance is due on the fee’s own day')
    check(q.outstanding_cents === 30000 && q.deposit_non_refundable === true, 'all of it is owing until something is paid')

    await admin.from('payment_requests').update({ instalments: 2, instalment_every_days: 30 }).eq('id', fee.id)
    const q2 = (await famC.client.rpc('quote_payment', { p_request: fee.id, p_player: alex })).data
    check(q2.schedule.length === 3 && q2.schedule.map((s) => s.amount_cents).join() === '10000,10000,10000' && q2.schedule[2].due_on === day(70), 'instalments still work — on the balance: $100 deposit, then two of $100 a month apart', JSON.stringify(q2.schedule))
    await admin.from('payment_requests').update({ instalments: 1 }).eq('id', fee.id)

    // Home, before anything is paid: a plain amount.
    const before = ((await famC.client.rpc('needs_you', { p_academy: DEMO_ACADEMY })).data ?? []).find((x) => x.kind === 'fees')
    check(Boolean(before) && /outstanding/.test(before.detail), `Home before paying: "${before?.detail}"`)

    // Nobody but Stripe's webhook (the service role) writes a card payment.
    const pIns = await famC.client.from('payments').insert({ academy_id: DEMO_ACADEMY, request_id: fee.id, profile_id: famId, player_id: alex, amount_cents: 10000, status: 'paid', instalment_seq: 1 })
    const oIns = await owner.client.from('payments').insert({ academy_id: DEMO_ACADEMY, request_id: fee.id, profile_id: famId, player_id: alex, amount_cents: 10000, status: 'paid', instalment_seq: 1 })
    check(Boolean(pIns.error) && Boolean(oIns.error), 'neither a parent nor the owner can write a payment row themselves')
    // The webhook's write, stood in for: part 1 paid.
    const { data: pay, error: payErr } = await admin.from('payments').insert({ academy_id: DEMO_ACADEMY, request_id: fee.id, profile_id: famId, player_id: alex, amount_cents: 10000, currency: 'aud', status: 'paid', paid_at: new Date().toISOString(), instalment_seq: 1 }).select('id, part').single()
    if (payErr) bad(`could not stand in for the webhook: ${payErr.message}`)
    depositPayment = pay?.id
    check(pay?.part === 'deposit', 'the paid part 1 is marked as the deposit by the database')

    const q3 = (await famC.client.rpc('quote_payment', { p_request: fee.id, p_player: alex })).data
    check(q3.deposit_status === 'paid' && q3.outstanding_cents === 20000 && q3.balance_owing_cents === 20000, 'deposit paid: $200.00 is what is owing')
    const line = `Deposit paid $100.00 · $200.00 to pay by ${restByWords}`
    const fees = ((await famC.client.rpc('needs_you', { p_academy: DEMO_ACADEMY })).data ?? []).find((x) => x.kind === 'fees')
    check(fees?.detail === line, `Home’s To do says "${line}"`, `said "${fees?.detail}"`)
    const home = (await famC.client.rpc('simple_home', { p_academy: DEMO_ACADEMY, p_persona: 'parent' })).data
    const todo = (home?.parent?.todo ?? []).find((t) => t.kind === 'fees')
    check(todo?.detail === line, 'and the lean Home carries the same line', JSON.stringify(home?.parent?.todo))
    const mine = ((await famC.client.rpc('my_payment_requests', { p_academy: DEMO_ACADEMY })).data ?? []).filter((r) => r.request_id === fee.id && r.player_id === alex)
    check(mine.length === 1 && mine[0].status === 'deposit_paid' && mine[0].deposit_cents === 10000 && mine[0].balance_cents === 20000 && mine[0].total_cents === 30000 && mine[0].amount_cents === 30000, 'the payments list has ONE row for the fee: deposit paid, $200.00 to come, of a $300.00 total', JSON.stringify(mine))
    const owes = ((await owner.client.rpc('outstanding_fees', { p_academy: DEMO_ACADEMY })).data ?? []).find((r) => r.request_id === fee.id && r.player_id === alex)
    check(owes?.paid_cents === 10000 && owes.outstanding_cents === 20000, 'the club’s who-owes list: $100.00 paid, $200.00 outstanding — the ordinary machinery')
    const reg = ((await owner.client.rpc('payment_register', { p_request: fee.id })).data ?? []).find((r) => r.player_id === alex)
    check(reg?.status === 'deposit_paid' && reg.deposit_cents === 10000 && reg.balance_cents === 20000, 'the Treasurer’s register tells deposit paid from paid', JSON.stringify(reg))
    const exp = ((await owner.client.rpc('finance_export', { p_academy: DEMO_ACADEMY })).data ?? []).find((r) => r.request_id === fee.id && r.player_id === alex)
    check(exp?.deposit_cents === 10000 && exp.deposit_paid_cents === 10000 && exp.balance_cents === 20000 && exp.status === 'part paid' && exp.paid_cents === 10000, 'the finance export’s row: deposit $100.00, paid $100.00, balance $200.00', JSON.stringify(exp))
    const csvRes = await fetch(`${BASE}/api/export/finance?academyId=${DEMO_ACADEMY}`, { headers: { Cookie: cookieOf(owner) } })
    const csv = await csvRes.text()
    const headerRow = csv.split('\r\n')[0]
    const mineRow = csv.split('\r\n').find((l) => l.includes(`${TAG} Squad fee`) && l.includes(`${TAG} Alex`))
    check(csvRes.ok && /Deposit,Deposit paid,Balance owing$/.test(headerRow) && /,100\.00,100\.00,200\.00$/.test(mineRow ?? ''), 'the downloaded CSV has Deposit, Deposit paid and Balance owing columns', `${headerRow} | ${mineRow}`)
    const rc = (await famC.client.rpc('payment_receipt', { p_payment: depositPayment })).data
    check(rc?.part === 'deposit' && rc.deposit?.balance_owing_cents === 20000 && rc.deposit.non_refundable === true && rc.amount_cents === 10000, 'the receipt says it is the deposit, with what is left and the club’s words')

    const change = await owner.client.rpc('set_program_deposit', { p_program: squad.id, p_deposit_cents: 5000, p_deposit_percent: null })
    check(change.error?.code === '22023' && /already paid/.test(change.error.message), 'once a family has paid, the split cannot change under them')
    const dayOnly = await owner.client.rpc('set_program_deposit', { p_program: squad.id, p_deposit_cents: 10000, p_deposit_percent: null, p_rest_by: REST_BY, p_non_refundable: true })
    check(!dayOnly.error, 'though the day and the words still can')

    // The checkout is the fees' own: it asks the same quote. Here the demo club has no card payments set up.
    const co = await post('/api/payments/checkout', { requestId: fee.id, playerId: alex }, fam.cookie)
    const coBody = await co.json().catch(() => ({}))
    check(co.status === 409 || co.status === 503 || co.ok, `paying the rest goes through the fees’ own checkout (here: ${co.status} "${coBody.error ?? 'a Stripe test session'}")`)

    // By hand.
    const handNo = await famC.client.rpc('record_payment_by_hand', { p_request: fee.id, p_player: alex })
    check(handNo.error?.code === '42501', 'a parent cannot record a payment')
    const notOn = await owner.client.rpc('record_payment_by_hand', { p_request: fee.id, p_player: bo })
    check(notOn.error?.code === '22023', 'nor is one recorded for a child who is not on the fee', notOn.error?.message)
    await admin.from('program_registrations').insert({ academy_id: DEMO_ACADEMY, program_id: squad.id, player_id: bo, submitted_by: famId, status: 'approved' })
    const hand = await owner.client.rpc('record_payment_by_hand', { p_request: fee.id, p_player: bo, p_note: 'cash at the canteen' })
    check(hand.error === null, 'the club records a deposit received by hand (a club with no card payments set up)', hand.error?.message)
    const { data: byHand } = await admin.from('payments').select('id, part, method, recorded_by, amount_cents, status').eq('request_id', fee.id).eq('player_id', bo).eq('instalment_seq', 1).maybeSingle()
    check(byHand?.method === 'by_hand' && byHand.part === 'deposit' && byHand.amount_cents === 10000 && byHand.status === 'paid' && byHand.recorded_by === owner.session.user.id, 'the row says by hand, who recorded it, and that it was the deposit', JSON.stringify(byHand))
    const rest = await owner.client.rpc('record_payment_by_hand', { p_request: fee.id, p_player: bo })
    check(!rest.error && rest.data.part === 'balance' && rest.data.amount_cents === 17000 && rest.data.outstanding_cents === 0, 'then the rest — $170.00 for a second child, the club’s sibling discount off the one total — and nothing is left owing', JSON.stringify(rest.data ?? rest.error))
    const third = await owner.client.rpc('record_payment_by_hand', { p_request: fee.id, p_player: bo })
    check(third.error?.code === '22023', 'a third time there is nothing left to record')
    const { data: restRow } = await admin.from('payments').select('id').eq('request_id', fee.id).eq('player_id', bo).eq('instalment_seq', 2).single()
    const undoFirst = await owner.client.rpc('unrecord_payment_by_hand', { p_payment: byHand.id })
    check(undoFirst.error?.code === '22023', 'a slip is undone from the last part back')
    const undo = await owner.client.rpc('unrecord_payment_by_hand', { p_payment: restRow.id })
    check(!undo.error, 'the balance recorded by mistake is taken back')
    const stripeUndo = await owner.client.rpc('unrecord_payment_by_hand', { p_payment: depositPayment })
    check(stripeUndo.error?.code === '22023', 'a card payment can never be taken back that way')

    // The refund path is the fees' own.
    const { data: alexReg } = await admin.from('program_registrations').select('id').eq('program_id', squad.id).eq('player_id', alex).single()
    const wd = await famC.client.rpc('withdraw_registration', { p_registration: alexReg.id, p_reason: 'moving away' })
    check(!wd.error && wd.data.refund_cents === 10000, 'the family withdraws: the deposit’s refund is asked for through the one refund path', JSON.stringify(wd.data ?? wd.error))
    const refunds = ((await owner.client.rpc('refunds_to_issue', { p_academy: DEMO_ACADEMY })).data ?? []).find((r) => r.player === `${TAG} Alex`)
    check(refunds?.part === 'deposit' && refunds.non_refundable === true && refunds.status === 'requested', 'the Treasurer sees it is a deposit the club called non-refundable, and decides', JSON.stringify(refunds))

    // Pay on registration asks the database the same question.
    const d1 = await admin.rpc('deposit_cents_for', { p_request: fee.id, p_net: 30000 })
    const d2 = await famC.client.rpc('deposit_cents_for', { p_request: fee.id, p_net: 30000 })
    check(d1.data === 10000 && Boolean(d2.error), 'pay-on-registration charges the deposit (the server asks; a browser cannot)')
    const whole = await admin.rpc('deposit_cents_for', { p_request: fee.id, p_net: 8000 })
    check(whole.data === 0, 'a voucher that brings the fee under the deposit leaves nothing to split')

    await setSwitch(KEY, false)
    const off = (await owner.client.rpc('quote_payment', { p_request: fee.id, p_player: bo })).data
    check(off && !('deposit_cents' in off) && off.schedule.length === 1, 'switch the feature off and the fee is quoted as it always was')
    await setSwitch(KEY, true)
  }

  // ============================================================ 6. nobody else
  head('6. Another club and a stranger')
  {
    check((await ravens.client.rpc('conduct_documents', { p_academy: DEMO_ACADEMY })).data === null, 'another club’s owner cannot open this club’s editor')
    check((await ravens.client.rpc('quote_payment', { p_request: fee.id, p_player: alex })).data === null, 'nor read what a family here owes')
    const rp = await ravens.client.rpc('publish_conduct', { p_academy: DEMO_ACADEMY, p_audience: 'everyone', p_title: 'Ours now', p_body: 'Another club rewriting this club’s rules.' })
    check(rp.error?.code === '42501', 'nor publish here')
    const rs = await ravens.client.rpc('sign_conduct', { p_academy: DEMO_ACADEMY, p_player: alex, p_name: 'Ravens Owner' })
    check(rs.error?.code === '42501', 'nor sign for a child here')
    const s1 = await stranger.rpc('conduct_to_sign', { p_academy: DEMO_ACADEMY })
    const s2 = await stranger.rpc('my_conduct')
    const s3 = await stranger.rpc('conduct_signatures', { p_academy: DEMO_ACADEMY })
    const s4 = await stranger.rpc('record_payment_by_hand', { p_request: fee.id, p_player: alex })
    check([s1, s2, s3, s4].every((r) => Boolean(r.error)), 'a stranger can call none of the new functions')
    const s5 = await stranger.from('consent_acceptances').select('id').limit(1)
    check((s5.data ?? []).length === 0, 'nor read a signature')
    check((await oldParent.client.rpc('my_conduct')).data.every((r) => !String(r.player).startsWith(TAG)), 'another family reads only its own children’s')
  }

  // ============================================================ 7. screens
  head('7. The screens at 375px, light and dark')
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
  async function shots(page, name, sel) {
    for (const scheme of ['light', 'dark']) {
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }])
      await sleep(250)
      if (sel) await page.$eval(sel, (el) => el.scrollIntoView({ block: 'center' })).catch(() => {})
      await page.screenshot({ path: `${SHOTS}/09-${name}-${scheme}.png`, fullPage: !sel })
    }
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
  }
  const setValue = (page, sel, value) => page.$eval(sel, (i, v) => {
    const proto = i.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(i, v)
    i.dispatchEvent(new Event('input', { bubbles: true }))
  }, value)
  {
    const o = await phone(sessionCookie(owner))
    await o.go('/settings/academy', '[data-conduct-editor]')
    check(await has(o.page, '[data-conduct-editor]'), 'Settings → Club has the Code of Conduct editor')
    const t = await words(o.page, '[data-conduct-editor]')
    check(/Everyone · v3/i.test(t) && /Coaches · v1/i.test(t), 'with a tab for each audience and its version', t.slice(0, 160))
    check(await fits(o.page), 'it fits a 375px phone')
    await shots(o.page, 'conduct-editor', '[data-conduct-editor]')
    await o.go(`/admin/programs/${squad.id}`, '[data-program-deposit]')
    const dt = await words(o.page, '[data-program-deposit]')
    check(/Deposit of \$100\.00 now, the rest of \$200\.00 by/.test(dt) && /non-refundable/.test(dt), 'the program’s fee card previews what families see: one total and its split', dt.slice(0, 200))
    await o.go(`/admin/programs/${second.id}`, '[data-conduct-signed]')
    check(/\d+ of \d+ signed/.test(await words(o.page, '[data-conduct-count]')), 'the program’s registrations carry the signed count')
    await o.page.$eval('[data-conduct-signed] button', (b) => b.click())
    await sleep(300)
    await o.page.$eval('[data-conduct-filter]', (b) => b.click())
    await sleep(300)
    const rows = await o.page.$$eval('[data-conduct-signed-row]', (els) => els.map((e) => e.getAttribute('data-conduct-signed-row')))
    check(rows.length > 0 && rows.every((r) => r === 'no'), 'and a filter to the ones who have not signed')
    await shots(o.page, 'who-signed', '[data-conduct-signed]')
    await o.go(`/admin/programs/${squad.id}`, '[data-program-deposit]')
    await shots(o.page, 'program-deposit', '[data-program-deposit]')
    await o.context.close()

    const f = await phone(fam.browserCookies)
    await f.go('/payments', '[data-deposit-line]')
    // Alex withdrew above, so the row left on the list is Bo's: the deposit recorded by hand, the rest to come.
    const pt = await words(f.page)
    check(new RegExp(`Deposit paid \\$100\\.00 · \\$170\\.00 to pay by ${restByWords}`).test(pt), 'the family’s payments list says "Deposit paid $100.00 · $170.00 to pay by …"', pt.slice(0, 300))
    check(await fits(f.page), 'it fits')
    await shots(f.page, 'payments-deposit-paid')
    await f.go('/', '[data-home-todo]')
    const ht = await words(f.page, '[data-home-todo="fees"]')
    check(/Deposit paid \$100\.00 · \$170\.00 to pay by/.test(ht), 'and so does Home’s To do', ht)
    await shots(f.page, 'home-todo')
    await f.go('/settings/family', '[data-conduct-record]')
    check(await has(f.page, '[data-conduct-record]'), 'Settings → Family shows the Code of Conduct, child by child')
    await f.page.$eval('[data-conduct-row][data-conduct-state="signed"] [data-conduct-read]', (b) => b.click()).catch(() => {})
    await sleep(300)
    const ft = await words(f.page, '[data-conduct-record]')
    check(/Signed as ZZ-hiro09 Parent on/.test(ft) && /version 3/.test(ft), 'with what was signed, by what name, and when', ft.slice(0, 200))
    check(await has(f.page, '[data-conduct-signed-text]'), 'and the words that were signed, to read again')
    await shots(f.page, 'family-signed', '[data-conduct-record]')
    await f.go(`/receipts/${(await admin.from('payments').select('id').eq('request_id', fee.id).eq('player_id', bo).eq('instalment_seq', 1).single()).data.id}`, '[data-receipt-card]')
    const rt = await words(f.page, '[data-receipt-card]')
    check(/deposit/i.test(rt) && /received by hand/.test(rt) && /Deposit paid \$100\.00 · \$170\.00 to pay/.test(rt), 'the receipt says it is the deposit, what is left, and that the club recorded it by hand', rt.slice(0, 300))
    await shots(f.page, 'receipt-deposit')

    // The public form, signed in: the sign block and the deposit split.
    await f.go('/demo-academy/register', 'button[data-program-option]')
    await f.page.$$eval('button[data-program-option]', (bs, name) => bs.find((b) => b.textContent.includes(name))?.click(), `${TAG} Squad`)
    await sleep(300)
    await f.page.evaluate((name) => {
      const label = [...document.querySelectorAll('label')].find((l) => l.textContent.trim().startsWith('Their full name'))
      const i = label?.querySelector('input')
      if (!i) return
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, name)
      i.dispatchEvent(new Event('input', { bubbles: true }))
    }, `${TAG} Fay`)
    await setValue(f.page, 'input[type=date]', '2016-08-08')
    await sleep(300)
    await f.page.$$eval('button', (bs) => bs.find((b) => b.textContent.trim() === 'Continue')?.click())
    await sleep(700)
    check(await has(f.page, '[data-conduct-sign]'), 'the public form shows the Code of Conduct with a box for a typed name')
    await f.page.$$eval('input[type=checkbox]', (bs) => bs.forEach((b) => { if (!b.checked) b.click() }))
    await sleep(300)
    const label1 = await f.page.$$eval('button', (bs) => bs.map((b) => b.textContent.trim()).find((t) => /Sign the Code of Conduct|Continue|Agree|Fill|email/i.test(t) && t !== 'Back'))
    check(/Sign the Code of Conduct/.test(label1 ?? ''), 'and will not continue until it is signed ("Sign the Code of Conduct")', label1)
    await shots(f.page, 'register-sign', '[data-conduct-sign]')
    await setValue(f.page, '[data-conduct-name]', `${TAG} Parent`)
    await sleep(300)
    const taps = await f.page.$$eval('button', (bs) => { const b = bs.find((x) => x.textContent.trim() === 'Continue'); if (b && !b.disabled) { b.click(); return true } return false })
    await sleep(700)
    check(taps, 'typed, it continues')
    const review = await words(f.page)
    check(/Deposit of \$100\.00 now, the rest of \$200\.00 by/.test(review) && /One total/.test(review) && /non-refundable/.test(review), 'the review shows the fee as one total with the deposit split and the club’s words', review.slice(0, 400))
    check(/version 3\) as ZZ-hiro09 Parent/.test(review), 'and what was signed, as whom')
    check(await fits(f.page), 'it fits')
    await shots(f.page, 'register-deposit', '[data-fee-deposit]')
    await f.context.close()

    // Switch off: none of it is drawn.
    await setSwitch(KEY, false)
    const o2 = await phone(sessionCookie(owner))
    await o2.go('/settings/academy', '[data-features-link]')
    check(!(await has(o2.page, '[data-conduct-editor]')), 'switch off: no editor in Settings → Club')
    await o2.go(`/admin/programs/${squad.id}`)
    check(!(await has(o2.page, '[data-program-deposit]')) && !(await has(o2.page, '[data-conduct-signed]')), 'no deposit card or signed list on a program')
    await o2.go('/more/features', 'body')
    check(/Code of conduct and deposits/i.test(await words(o2.page)), 'and More → Add features offers "Code of conduct and deposits"')
    await shots(o2.page, 'add-features')
    await o2.context.close()
    const f2 = await phone(fam.browserCookies)
    await f2.go('/demo-academy/register', 'button[data-program-option]')
    await f2.page.$$eval('button[data-program-option]', (bs, name) => bs.find((b) => b.textContent.includes(name))?.click(), `${TAG} Squad`)
    await sleep(300)
    check(!(await has(f2.page, '[data-conduct-sign]')) && !/Deposit of/.test(await words(f2.page)), 'the public form is as it was: nothing to sign, no deposit')
    await f2.go('/settings/family')
    check(!(await has(f2.page, '[data-conduct-record]')), 'and Settings → Family has no Code of Conduct block')
    await f2.context.close()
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
  check([KEY, 'programs'].every((f) => now.has(f) === had.has(f)), 'the switches this suite touched are as they were found')
  const { count: left } = await admin.from('consent_documents').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).not('audience', 'is', null)
  check(left === 0, 'and nothing of the suite’s is left in the demo')
}

console.log(`\n${process.exitCode ? '\x1b[31mFAILED\x1b[0m' : '\x1b[32mAll passed\x1b[0m'} — ${passed} checks`)
