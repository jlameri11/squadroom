// Run: node --env-file=.env.local scripts/test-people-02-host-an-event.mjs
//   (needs the app running; BASE_URL=http://localhost:3105 in the people worktree)
//
// Host an event, end to end (Joey's master brief, 22 Dec 2026, Agent 5 part
// b; 0561–0563): create on one screen, the invitation, Going / Can't go with
// adults and kids, the waiting list and its automatic promotion, paying in
// Stripe TEST mode the way every suite here does (a SIGNED event posted to
// the real webhook; nothing is charged), a paid waitlister's held place, the
// host's view, Nudge, an update, cancel = told and refunded, reminders,
// check-in with no signal, the public face, the desk's function — and that a
// club which hosts nothing sees nothing.
//
// Demo organisations by id; Joey's account is never used. Every event here
// carries TAG and is removed at the end with everything that hung on it;
// the club's Stripe row is put back exactly as found.
import { mkdirSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import Stripe from 'stripe'
import { signInBoth } from './_auth.mjs'
import { resolveBaseUrl } from './_base-url.mjs'
import { DEMO_ACADEMY, RAVENS } from './_orgs.mjs'
import { csvCell, eventShareText, partyWords } from '../lib/events.ts'

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const PUB = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const ref = new URL(URL_).host.split('.')[0]
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const anon = createClient(URL_, PUB, { auth: { persistSession: false } })
const BASE = await resolveBaseUrl()
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => { console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }
const note = (m) => console.log(`  \x1b[2m· ${m}\x1b[0m`)
const check = (cond, yes, no) => (cond ? ok(yes) : bad(`${yes}${no ? ` — ${typeof no === 'string' ? no : JSON.stringify(no)}` : ''}`))
const head = (m) => console.log(`\n${m}`)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

const U8 = '00000000-0000-0000-0000-0000000d0008'
const SAM = '00000000-0000-0000-0000-0000000000b1'    // a U8 parent
const PRIYA = '00000000-0000-0000-0000-0000000000b2'  // another U8 parent
const MARCUS = '00000000-0000-0000-0000-0000000000a2' // the U8 coach
const STRANGER = '00000000-0000-0000-0000-0000000000c2' // another club altogether
const OWNER_EMAIL = 'head@squadroom-demo.test'
const TAG = 'TESTEVENT'
const SHOTS = '.shots/events'
mkdirSync(SHOTS, { recursive: true })
const ACCT = 'acct_test_squadroom'

async function person(id) {
  const { data } = await admin.auth.admin.getUserById(id)
  const signed = data?.user?.email ? await signInBoth(admin, data.user.email) : null
  if (!signed) { console.log("  could not sign in — the project's auth rate limit, not a failure"); process.exit(2) }
  return { client: signed.client, session: signed.session, id }
}
const sam = await person(SAM)
const priya = await person(PRIYA)
const marcus = await person(MARCUS)
const stranger = await person(STRANGER)
const ownerSigned = await signInBoth(admin, OWNER_EMAIL)
if (!ownerSigned) { console.log("  could not sign in — the project's auth rate limit, not a failure"); process.exit(2) }
const owner = { client: ownerSigned.client, session: ownerSigned.session, id: ownerSigned.session.user.id }
const cookieOf = (p) => `sb-${ref}-auth-token=base64-${Buffer.from(JSON.stringify(p.session)).toString('base64')}`

const { data: club } = await admin.from('academies').select('id, name, slug, timezone').eq('id', DEMO_ACADEMY).single()
const { data: billingBefore } = await admin.from('academy_billing').select('*').eq('academy_id', DEMO_ACADEMY).maybeSingle()
const { data: otherTeam } = await admin.from('teams').select('id').eq('academy_id', DEMO_ACADEMY).neq('id', U8).eq('status', 'active').limit(1).single()

const mine = async () => (await admin.from('club_events').select('id').like('title', `${TAG}%`)).data?.map((e) => e.id) ?? []
async function tidy() {
  const ids = await mine()
  for (const id of ids) {
    await admin.from('notification_queue').delete().eq('payload->>club_event_id', id)
    const { data: files } = await admin.storage.from('event-photos').list(`${DEMO_ACADEMY}/${id}`)
    if (files?.length) await admin.storage.from('event-photos').remove(files.map((f) => `${DEMO_ACADEMY}/${id}/${f.name}`))
  }
  if (ids.length) await admin.from('club_events').delete().in('id', ids)
  if (billingBefore) await admin.from('academy_billing').upsert(billingBefore, { onConflict: 'academy_id' })
  else await admin.from('academy_billing').delete().eq('academy_id', DEMO_ACADEMY).eq('stripe_account_id', ACCT)
}
const inDays = (d, h = 18) => { const t = new Date(Date.now() + d * 864e5); t.setUTCHours(h - 11, 0, 0, 0); return t.toISOString() }
const save = (who, data, event = null, academy = DEMO_ACADEMY) => who.client.rpc('save_club_event', { p_academy: academy, p_event: event, p_data: data })
const rsvp = (who, event, going, adults = 1, kids = 0, lines = []) => who.client.rpc('rsvp_club_event', { p_event: event, p_going: going, p_adults: adults, p_kids: kids, p_lines: lines })
const booking = async (event, profile) => (await admin.from('club_event_bookings').select('*').eq('event_id', event).eq('profile_id', profile).maybeSingle()).data
const told = async (event, kind) => (await admin.from('notification_queue').select('profile_id, title, body, url, kind').eq('payload->>club_event_id', event).eq('kind', kind)).data ?? []

// A signed event, the way Stripe would send it, to the real webhook.
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY ?? 'sk_test_placeholder')
const secret = process.env.STRIPE_WEBHOOK_SECRET
async function hook(type, object, account = ACCT, sign = true) {
  const payload = JSON.stringify({
    id: `evt_test_${Math.random().toString(36).slice(2)}`, object: 'event', type, created: Math.floor(Date.now() / 1000), livemode: false,
    api_version: '2026-01-01', pending_webhooks: 0, request: null, account, data: { object },
  })
  const signature = sign ? stripe.webhooks.generateTestHeaderString({ payload, secret }) : 't=1,v1=deadbeef'
  const res = await fetch(`${BASE}/api/payments/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': signature }, body: payload })
  return res.status
}
const route = (path, body, who) =>
  fetch(`${BASE}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(who ? { Cookie: cookieOf(who) } : {}) }, body: JSON.stringify(body) })
    .then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))

await tidy()
let browser
try {
  // ---------------------------------------------------------------- 0
  head('0. A club that hosts nothing sees nothing')
  {
    const { data: none } = await sam.client.rpc('my_club_events', { p_academy: DEMO_ACADEMY })
    const { data: noneOwner } = await owner.client.rpc('my_club_events', { p_academy: DEMO_ACADEMY })
    check(Array.isArray(none) && none.length === 0 && Array.isArray(noneOwner) && noneOwner.length === 0, 'the Home and Fixtures read answers an empty list for a parent and the owner', { none, noneOwner })
    const { data: desk } = await owner.client.rpc('desk_events', { p_academy: DEMO_ACADEMY })
    check(desk && desk.week.length === 0 && desk.todo.length === 0, 'the desk reads no tile and no job')
  }

  // ---------------------------------------------------------------- 1
  head('1. Who may host, and for whom')
  const base = (extra = {}) => ({ title: `${TAG} barbecue`, starts_at: inDays(6), venue: 'ELS Hall, test only', audience: { club: true }, ...extra })
  {
    const p = await save(sam, base())
    check(Boolean(p.error) && /run the club|coach/.test(p.error.message), `a parent cannot host ("${p.error?.message}")`)
    const s = await save(stranger, base())
    check(Boolean(s.error), 'somebody from another club cannot host here')
    const c1 = await save(marcus, base({ audience: { club: true } }))
    check(Boolean(c1.error) && /own teams/.test(c1.error.message), `a coach cannot invite the whole club ("${c1.error?.message}")`)
    const c2 = await save(marcus, base({ audience: { teams: [otherTeam.id] } }))
    check(Boolean(c2.error), 'nor a team they do not coach')
    const c3 = await save(marcus, base({ audience: { public: true } }))
    check(Boolean(c3.error), 'nor the public')
    const c4 = await save(marcus, base({ title: `${TAG} U8 pizza`, audience: { teams: [U8] } }))
    check(!c4.error && Boolean(c4.data), 'a coach hosts for the team they coach', c4.error?.message)
    const l = await save(owner, base({ audience: { league_clubs: true } }))
    check(/league/.test(l.error?.message ?? ''), 'only a league invites "every club"')
    const nobody = await save(owner, base({ audience: {} }))
    check(/who is invited/i.test(nobody.error?.message ?? ''), 'an event with nobody invited is refused')
    const past = await save(owner, base({ starts_at: new Date(Date.now() - 864e5).toISOString() }))
    check(Boolean(past.error), 'so is one in the past')
    const priced = await admin.from('academy_billing').delete().eq('academy_id', DEMO_ACADEMY)
    const noStripe = await save(owner, base({ tickets: [{ name: 'Adult', who: 'adult', price_cents: 2500 }] }))
    check(/Stripe/.test(noStripe.error?.message ?? ''), `a priced ticket without the club's Stripe account is refused in words ("${noStripe.error?.message?.slice(0, 60)}…")`, priced.error?.message)
    const { count } = await admin.from('club_events').select('id', { count: 'exact', head: true }).like('title', `${TAG} barbecue`)
    check(count === 0, 'and none of the refused ones exists')
    // The coach's event reaches the team's families and nobody else.
    const inv = await told(c4.data, 'invite')
    const { data: u8people } = await admin.from('team_members').select('profile_id').eq('team_id', U8)
    const { data: u8guardians } = await admin.from('player_guardians').select('profile_id, players!inner(team_id)').eq('players.team_id', U8)
    const allowed = new Set([...(u8people ?? []).map((x) => x.profile_id), ...(u8guardians ?? []).map((x) => x.profile_id)])
    check(inv.length > 0 && inv.every((n) => allowed.has(n.profile_id)) && !inv.some((n) => n.profile_id === MARCUS), `the team's event invited ${inv.length} people, all of the team, and not the coach who made it`)
    const { data: seen } = await sam.client.rpc('club_event', { p_event: c4.data })
    check(seen?.id === c4.data && seen.can_host === false, 'a U8 parent reads it')
    const { data: hostByOwner } = await owner.client.rpc('club_event_host', { p_event: c4.data })
    check(Boolean(hostByOwner?.event), 'the club\'s owner can run a coach\'s event too')
  }

  // ---------------------------------------------------------------- 2
  head('2. Create on one screen: the invitation, Home and Fixtures')
  const made = await save(owner, base({ capacity: 3, description: 'Bring a chair.' }))
  const E = made.data
  check(!made.error && Boolean(E), 'the owner hosts a free event for the whole club, room for 3', made.error?.message)
  {
    const inv = await told(E, 'invite')
    const { count: members } = await admin.from('academy_members').select('profile_id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).eq('status', 'active')
    check(inv.length === members - 1, `everyone in the club is invited at once (${inv.length} of ${members}, less the host)`)
    check(inv.every((n) => n.url === `/calendar/events/${E}` && /You're invited/.test(n.title)), 'the notification opens the event itself')
    const { data: kids } = await admin.from('players').select('full_name').eq('academy_id', DEMO_ACADEMY).limit(1000)
    const named = inv.filter((n) => (kids ?? []).some((k) => `${n.title} ${n.body}`.includes(k.full_name)))
    check(named.length === 0, 'and names no child: it is the event, a time and a place', named[0])
    const { data: forSam } = await sam.client.rpc('my_club_events', { p_academy: DEMO_ACADEMY })
    const row = (forSam ?? []).find((e) => e.id === E)
    check(Boolean(row) && row.status === null && row.host === false && row.going === null, 'it is on a parent\'s Home and Fixtures, unanswered, with no head count')
    const { data: forOwner } = await owner.client.rpc('my_club_events', { p_academy: DEMO_ACADEMY })
    check((forOwner ?? []).find((e) => e.id === E)?.host === true, 'and on the host\'s, as theirs')
    const { data: forStranger } = await stranger.client.rpc('my_club_events', { p_academy: RAVENS })
    check(!(forStranger ?? []).some((e) => e.id === E), 'another club\'s person does not have it')
    const { data: none } = await stranger.client.rpc('club_event', { p_event: E })
    check(none?.none === true, 'and reads nothing of it')
    const { data: rows } = await stranger.client.from('club_events').select('id').eq('id', E)
    const { data: anonRows } = await anon.from('club_events').select('id').eq('id', E)
    check((rows ?? []).length === 0 && (anonRows ?? []).length === 0, 'the table shows it to neither them nor a stranger')
    check((await anon.rpc('public_club_event', { p_event: E })).data === null, 'it is not public: the public function answers nothing')
  }

  // ---------------------------------------------------------------- 3
  head('3. Going / Can\'t go with adults and kids, and the waiting list')
  {
    const r1 = await rsvp(sam, E, true, 2, 1)
    check(r1.data?.status === 'going' && r1.data.adults === 2 && r1.data.kids === 1 && r1.data.pay === false, 'Sam: Going, 2 adults and 1 child', r1.error?.message)
    const big = await rsvp(priya, E, true, 3, 0)
    check(/own family/.test(big.error?.message ?? ''), 'guests are off: three adults in one answer is refused')
    const zero = await rsvp(priya, E, true, 0, 0)
    check(/how many/i.test(zero.error?.message ?? ''), 'Going with nobody is refused')
    const r2 = await rsvp(priya, E, true, 1, 1)
    check(r2.data?.status === 'waitlist' && r2.data.position === 1, 'it is full: Priya (1 + 1) is on the waiting list, first')
    const r3 = await rsvp(marcus, E, true, 1, 0)
    check(r3.data?.status === 'waitlist' && r3.data.position === 2, 'the coach is second')
    const out = await rsvp(stranger, E, true, 1, 0)
    check(Boolean(out.error) && !(await booking(E, STRANGER)), `somebody not invited cannot answer ("${out.error?.message}")`)
    // Nobody writes a booking by hand.
    const w1 = await priya.client.from('club_event_bookings').update({ status: 'going' }).eq('event_id', E).eq('profile_id', PRIYA).select('id')
    const w2 = await stranger.client.from('club_event_bookings').insert({ event_id: E, academy_id: DEMO_ACADEMY, profile_id: STRANGER, status: 'going', adults: 1 })
    check((Boolean(w1.error) || (w1.data ?? []).length === 0) && Boolean(w2.error), 'nobody moves themselves up, or in, by writing the table')
    const { data: others } = await sam.client.from('club_event_bookings').select('profile_id').eq('event_id', E)
    check((others ?? []).length === 1 && others[0].profile_id === SAM, 'a guest reads their own answer and nobody else\'s')
    const code = await sam.client.from('club_event_bookings').select('check_code').eq('event_id', E)
    check(Boolean(code.error), 'and no door code off the table')

    // Sam's party shrinks to one: 1 + Priya's 2 = 3. Priya moves up by herself; the coach waits.
    const r4 = await rsvp(sam, E, true, 1, 0)
    check(r4.data?.status === 'going' && r4.data.adults === 1, 'Sam now brings one')
    const p = await booking(E, PRIYA)
    const m = await booking(E, MARCUS)
    check(p.status === 'going' && Boolean(p.promoted_at) && p.pay_status === 'none', 'Priya is promoted automatically')
    check(m.status === 'waitlist', 'the coach, behind her, still waits (strictly in order)')
    const news = (await told(E, 'event_changed')).filter((n) => n.profile_id === PRIYA)
    check(news.length === 1 && /You're in/.test(news[0].title), `and is told ("${news[0]?.title}")`)
    // Can't go.
    const r5 = await rsvp(sam, E, false)
    check(r5.data?.status === 'not_going', 'Sam: Can\'t go')
    check((await booking(E, MARCUS)).status === 'going', 'which lets the coach in')
    const { data: view } = await priya.client.rpc('club_event', { p_event: E })
    check(view.mine.status === 'going' && typeof view.mine.check_code === 'string' && view.places_left === 0, 'Priya\'s screen: going, her own door code, no places left')
  }

  // ---------------------------------------------------------------- 4
  head('4. The host\'s view: counts, not answered with Nudge, an update')
  {
    const { data: h } = await owner.client.rpc('club_event_host', { p_event: E })
    check(h.counts.going === 2 && h.counts.adults === 2 && h.counts.kids === 1 && h.counts.not_going === 1 && h.counts.waitlist === 0, `counts: ${h.counts.adults} adults, ${h.counts.kids} child going; 1 can't go`, h.counts)
    check(h.counts.not_answered === h.counts.invited - 3 && Array.isArray(h.not_answered) && h.not_answered.length === h.counts.not_answered, `not answered: ${h.counts.not_answered} of ${h.counts.invited}, by name (this club's own people)`)
    check(h.bookings.length === 3 && h.bookings.every((b) => typeof b.name === 'string'), 'the list of who answered')
    check((await sam.client.rpc('club_event_host', { p_event: E })).data === null, 'a guest gets no host\'s view')
    const n1 = await owner.client.rpc('nudge_club_event', { p_event: E })
    const nudged = await told(E, 'rsvp_nudge')
    check(n1.data === h.counts.not_answered && nudged.length === n1.data && !nudged.some((n) => [SAM, PRIYA, MARCUS].includes(n.profile_id)), `Nudge reaches the ${n1.data} who have not answered, and nobody who has`)
    const n2 = await owner.client.rpc('nudge_club_event', { p_event: E })
    check(/today already/.test(n2.error?.message ?? ''), 'a second nudge the same day is refused')
    check(Boolean((await sam.client.rpc('nudge_club_event', { p_event: E })).error), 'a guest cannot nudge')
    const u = await owner.client.rpc('send_club_event_update', { p_event: E, p_body: `${TAG} gates open at 5` })
    const ann = await told(E, 'announcement')
    check(u.data === 2 && ann.length === 2 && ann.every((n) => [PRIYA, MARCUS].includes(n.profile_id)), 'an update goes to everyone going, and only them')
    check(Boolean((await priya.client.rpc('send_club_event_update', { p_event: E, p_body: 'hello' })).error), 'a guest cannot send one')
    const { data: view } = await priya.client.rpc('club_event', { p_event: E })
    check(view.updates[0]?.body === `${TAG} gates open at 5`, 'and it is on the event for anyone who answers later')
    check(csvCell('=SUM(A1)') === "'=SUM(A1)" && csvCell('Smith, Jo') === '"Smith, Jo"' && partyWords(2, 1) === '2 adults, 1 child', 'the export\'s cells are quoted and never a formula')
  }

  // ---------------------------------------------------------------- 5
  head('5. Check-in, by the list or the ticket\'s code')
  {
    const pb = await booking(E, PRIYA)
    const c1 = await owner.client.rpc('check_in_club_event', { p_event: E, p_booking: pb.id })
    check(c1.data?.arrived_adults === 1 && c1.data.arrived_kids === 1 && Boolean(c1.data.checked_in_at), 'by name: Priya\'s party of two is in')
    const again = await owner.client.rpc('check_in_club_event', { p_event: E, p_booking: pb.id, p_adults: 1, p_kids: 1 })
    check(again.data?.checked_in_at === c1.data.checked_in_at, 'the same tick sent twice is one arrival')
    const mb = await booking(E, MARCUS)
    const c2 = await owner.client.rpc('check_in_club_event', { p_event: E, p_code: mb.check_code })
    check(c2.data?.id === mb.id && c2.data.arrived_adults === 1, 'by the QR\'s code: the coach is in')
    const wrong = await owner.client.rpc('check_in_club_event', { p_event: E, p_code: 'not-a-code' })
    check(/isn't for this event/.test(wrong.error?.message ?? ''), 'a code from somewhere else is refused')
    const sb = await booking(E, SAM)
    const no = await owner.client.rpc('check_in_club_event', { p_event: E, p_booking: sb.id })
    check(/can't come/.test(no.error?.message ?? ''), 'somebody who said they can\'t come is not ticked in by mistake')
    check(Boolean((await priya.client.rpc('check_in_club_event', { p_event: E, p_booking: pb.id })).error), 'a guest cannot check anyone in')
    const undo = await owner.client.rpc('check_in_club_event', { p_event: E, p_booking: mb.id, p_adults: 0, p_kids: 0 })
    check(undo.data?.checked_in_at === null, 'a tick can be undone')
  }

  // ---------------------------------------------------------------- 6
  head('6. Tickets: pay in the same tap (Stripe test mode, a signed webhook)')
  await admin.from('academy_billing').upsert({ academy_id: DEMO_ACADEMY, stripe_account_id: ACCT, charges_enabled: true }, { onConflict: 'academy_id' })
  const paidMade = await save(owner, { title: `${TAG} trivia night`, starts_at: inDays(9), venue: 'ELS Hall, test only', audience: { club: true, public: true }, capacity: 2, guests_allowed: true, max_party: 4,
    tickets: [{ name: 'Adult', who: 'adult', price_cents: 2500 }, { name: 'Child', who: 'child', price_cents: 0 }] })
  const P = paidMade.data
  check(!paidMade.error && Boolean(P), 'with the club\'s Stripe account connected, an event with a $25 ticket is made', paidMade.error?.message)
  const { data: tickets } = await admin.from('club_event_tickets').select('id, who, price_cents').eq('event_id', P)
  const adult = tickets.find((t) => t.who === 'adult').id
  if (!secret) note('no STRIPE_WEBHOOK_SECRET in .env.local — the paying half is skipped')
  else {
    const r = await rsvp(sam, P, true, 0, 0, [{ ticket_id: adult, qty: 2, price_cents: 1 }])
    check(r.data?.status === 'going' && r.data.amount_cents === 5000 && r.data.pay === true && r.data.pay_status === 'due', 'Sam: 2 adult tickets — Going, $50 to pay, and the price is the database\'s whatever the browser sent', r.error?.message ?? r.data)
    let sb = await booking(P, SAM)
    check(Boolean(sb.hold_until) && new Date(sb.hold_until) > new Date() && new Date(sb.hold_until) < new Date(Date.now() + 31 * 60e3), 'the place is held for half an hour while they pay')
    const cheat = await sam.client.from('club_event_bookings').update({ pay_status: 'paid', amount_cents: 1 }).eq('id', sb.id).select('id')
    check(Boolean(cheat.error) || (cheat.data ?? []).length === 0, 'the browser cannot mark it paid or change the amount')
    check(Boolean((await sam.client.rpc('club_event_booking_paid', { p_session: 'cs_x', p_intent: 'pi_x' })).error), 'nor call the function the webhook calls')
    const notMine = await route('/api/events/checkout', { bookingId: sb.id }, priya)
    check(notMine.status === 404, `the checkout route does not know Sam's booking for Priya (${notMine.status})`)
    const signedOut = await route('/api/events/checkout', { bookingId: sb.id }, null)
    check(signedOut.status === 401, 'or for nobody')

    // Full now (capacity 2): Priya waits, and a waiting ticket is never paid for.
    const w = await rsvp(priya, P, true, 0, 0, [{ ticket_id: adult, qty: 1 }])
    check(w.data?.status === 'waitlist' && w.data.pay === false && w.data.amount_cents === 2500, 'Priya: on the waiting list, nothing to pay')
    const early = await route('/api/events/checkout', { bookingId: (await booking(P, PRIYA)).id }, priya)
    check(early.status === 409 && /waiting list/.test(early.body?.error ?? ''), `the checkout refuses a waiting ticket ("${early.body?.error}")`)

    // What the checkout route does on Stripe's answer, then Stripe's signed word.
    const session = `cs_test_${TAG}_${Date.now()}`
    await admin.from('club_event_bookings').update({ stripe_session_id: session }).eq('id', sb.id)
    const forged = await hook('checkout.session.completed', { id: session, object: 'checkout.session', mode: 'payment', payment_status: 'paid', payment_intent: 'pi_forged', metadata: { kind: 'event_booking', booking_id: sb.id } }, ACCT, false)
    check(forged === 400 && (await booking(P, SAM)).pay_status === 'due', 'an unsigned "paid" is thrown out and nothing changes')
    const unpaid = await hook('checkout.session.completed', { id: session, object: 'checkout.session', mode: 'payment', payment_status: 'unpaid', payment_intent: 'pi_1', metadata: { kind: 'event_booking', booking_id: sb.id } })
    check(unpaid === 200 && (await booking(P, SAM)).pay_status === 'due', 'a finished checkout that has not been paid is not paid')
    const paid = await hook('checkout.session.completed', { id: session, object: 'checkout.session', mode: 'payment', payment_status: 'paid', payment_intent: `pi_${TAG}_1`, metadata: { kind: 'event_booking', booking_id: sb.id } })
    sb = await booking(P, SAM)
    check(paid === 200 && sb.pay_status === 'paid' && sb.status === 'going' && sb.hold_until === null && sb.stripe_payment_intent === `pi_${TAG}_1`, 'Stripe\'s signed word marks it paid: Going, the hold gone')
    const receipt = (await told(P, 'receipt')).filter((n) => n.profile_id === SAM)
    check(receipt.length === 1 && /\$50\.00/.test(receipt[0].body) && /went to the club/.test(receipt[0].body), `Sam is told ("${receipt[0]?.body}")`)
    const { data: h } = await owner.client.rpc('club_event_host', { p_event: P })
    check(h.money.paid_cents === 5000 && h.money.paid === 1 && h.counts.waitlist === 1, 'the host\'s money: $50 paid by 1; 1 waiting')
    check(!Object.keys(sb).some((k) => /fee|platform/.test(k)), 'the booking has no fee column: the whole amount is the club\'s')
    const change = await rsvp(sam, P, true, 0, 0, [{ ticket_id: adult, qty: 1 }])
    check(/Ask the host/.test(change.error?.message ?? ''), 'a paid booking is not changed by the guest')

    // ------------------------------------------------------------ 7
    head('7. A paid waitlister: promoted, a held place, and what happens if they do not pay')
    const cant = await rsvp(sam, P, false)
    sb = await booking(P, SAM)
    check(cant.data?.status === 'not_going' && sb.pay_status === 'paid', 'Sam can\'t go after paying: it stays paid — the refund is the host\'s call')
    let pb = await booking(P, PRIYA)
    check(pb.status === 'going' && pb.pay_status === 'due' && Boolean(pb.promoted_at) && new Date(pb.hold_until) > new Date(Date.now() + 23 * 3600e3), 'Priya is promoted: Going, $25 to pay, the place held 24 hours')
    const up = (await told(P, 'event_changed')).filter((n) => n.profile_id === PRIYA)
    check(up.length === 1 && /place has come up/.test(up[0].title) && /24 hours/.test(up[0].body), `and told to pay to keep it ("${up[0]?.title}")`)
    const one = await owner.client.rpc('refund_club_event_booking', { p_booking: sb.id })
    check(one.data === true && (await booking(P, SAM)).pay_status === 'refund_due', 'the host refunds Sam: marked due')
    check(Boolean((await sam.client.rpc('refund_club_event_booking', { p_booking: sb.id })).error), 'a guest cannot refund themselves')
    // The hold lapses.
    await admin.from('club_event_bookings').update({ hold_until: new Date(Date.now() - 60e3).toISOString() }).eq('id', pb.id)
    const swept = await admin.rpc('sweep_club_events')
    pb = await booking(P, PRIYA)
    check(!swept.error && pb.status === 'not_going' && pb.pay_status === 'none', 'unpaid after the hold: the place is released', swept.error?.message)
    const rel = (await told(P, 'event_changed')).filter((n) => n.profile_id === PRIYA && /released/.test(n.title))
    check(rel.length === 1, 'and she is told it went to the next person')
    check(Boolean((await sam.client.rpc('sweep_club_events')).error), 'the sweep is the server\'s, not a browser\'s')

    // ------------------------------------------------------------ 8
    head('8. Cancel = everyone told and refunded')
    // Marcus pays for one, so there is a second refund on the cancel.
    const mr = await rsvp(marcus, P, true, 0, 0, [{ ticket_id: adult, qty: 1 }])
    const mb0 = await booking(P, MARCUS)
    const s2 = `cs_test_${TAG}_m_${Date.now()}`
    await admin.from('club_event_bookings').update({ stripe_session_id: s2 }).eq('id', mb0.id)
    await hook('checkout.session.completed', { id: s2, object: 'checkout.session', mode: 'payment', payment_status: 'paid', payment_intent: `pi_${TAG}_2`, metadata: { kind: 'event_booking', booking_id: mb0.id } })
    check(mr.data?.pay === true && (await booking(P, MARCUS)).pay_status === 'paid', 'the coach buys a ticket and pays')
    check(Boolean((await sam.client.rpc('cancel_club_event', { p_event: P, p_reason: 'no' })).error), 'a guest cannot cancel')
    const c = await owner.client.rpc('cancel_club_event', { p_event: P, p_reason: `${TAG} hall double-booked` })
    check(c.data?.refunds === 1 && c.data.told > 0, `the host cancels: ${c.data?.told} told, ${c.data?.refunds} more refund due`, c.error?.message)
    const off = await told(P, 'event_cancelled')
    const { count: members } = await admin.from('academy_members').select('profile_id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).eq('status', 'active')
    check(off.length === members - 2 && off.some((n) => n.profile_id === MARCUS) && off.every((n) => /Cancelled/.test(n.title) && /hall double-booked/.test(n.body) && /refunded in full/.test(n.body)), `everyone it was for is told, with the reason and the refund (${off.length})`)
    check(!off.some((n) => n.profile_id === PRIYA) && !off.some((n) => n.profile_id === SAM), 'the two who had already said they can\'t go are not told it is off')
    check((await booking(P, MARCUS)).pay_status === 'refund_due' && (await booking(P, SAM)).pay_status === 'refund_due', 'both payments are owed back')
    check(/cancelled/.test((await rsvp(priya, P, true, 0, 0, [{ ticket_id: adult, qty: 1 }])).error?.message ?? ''), 'nobody can answer a cancelled event')
    const again = await owner.client.rpc('cancel_club_event', { p_event: P })
    check(again.data?.already === true, 'cancelling twice tells nobody twice')
    const { data: desk } = await owner.client.rpc('desk_events', { p_academy: DEMO_ACADEMY })
    const job = desk.todo.find((t) => t.kind === 'event_refunds' && t.event_id === P)
    check(job?.count === 2 && job.href === `/calendar/events/${P}?tab=host`, 'the desk\'s To do has the 2 refunds to send')
    // The route: only the host; and with a stand-in account Stripe refuses, so nothing is marked refunded by a claim.
    const byGuest = await route('/api/events/refund', { eventId: P }, sam)
    check(byGuest.status === 404, `the refund route is the host's (${byGuest.status} for a guest)`)
    const byHost = await route('/api/events/refund', { eventId: P }, owner)
    check([502, 503].includes(byHost.status) && (await booking(P, MARCUS)).pay_status === 'refund_due', `on a stand-in Stripe account the refund cannot be issued (${byHost.status}); it stays due and the host is told so ("${(byHost.body?.error ?? '').slice(0, 50)}…")`)
    // Stripe's signed word.
    const wrongClub = await hook('refund.updated', { id: 're_1', object: 'refund', status: 'succeeded', metadata: { event_booking_id: mb0.id } }, 'acct_someone_else')
    check(wrongClub === 200 && (await booking(P, MARCUS)).pay_status === 'refund_due', 'a refund event from another club\'s Stripe account names our booking in vain')
    const done = await hook('refund.updated', { id: `re_${TAG}_1`, object: 'refund', status: 'succeeded', metadata: { event_booking_id: mb0.id } })
    const mb1 = await booking(P, MARCUS)
    check(done === 200 && mb1.pay_status === 'refunded' && Boolean(mb1.refunded_at), 'Stripe\'s signed refund marks it refunded')
    const { data: forMarcus } = await marcus.client.rpc('my_club_events', { p_academy: DEMO_ACADEMY })
    check((forMarcus ?? []).find((e) => e.id === P)?.cancelled === true, 'on a guest\'s Home it now reads Cancelled')
  }

  // ---------------------------------------------------------------- 9
  head('9. Reminders: the day before and two hours before')
  {
    const soon = await save(owner, { title: `${TAG} quick meeting`, starts_at: new Date(Date.now() + 90 * 60e3).toISOString(), audience: { teams: [U8] } })
    const tomorrow = await save(owner, { title: `${TAG} working bee`, starts_at: new Date(Date.now() + 20 * 3600e3).toISOString(), audience: { teams: [U8] } })
    await rsvp(sam, soon.data, true, 1, 0)
    await rsvp(priya, soon.data, false)
    await rsvp(sam, tomorrow.data, true, 1, 0)
    await rsvp(priya, tomorrow.data, true, 1, 0)
    // Sam answered yesterday; Priya a minute ago.
    await admin.from('club_event_bookings').update({ answered_at: new Date(Date.now() - 864e5).toISOString() }).eq('event_id', tomorrow.data).eq('profile_id', SAM)
    await admin.rpc('sweep_club_events')
    await admin.rpc('sweep_club_events')
    const two = await told(soon.data, 'event_reminder')
    check(two.length === 1 && two[0].profile_id === SAM && /In two hours/.test(two[0].title), 'two hours before: the person going is reminded once, however often the sweep runs; the one who can\'t go is not')
    const day = await told(tomorrow.data, 'event_reminder')
    check(day.length === 1 && day[0].profile_id === SAM && /Tomorrow/.test(day[0].title), 'the day before: reminded once — and not somebody who answered a minute ago')
    const { data: jobs } = await admin.rpc('sweep_club_events')
    check(jobs.day_before === 0 && jobs.two_hours === 0, 'a third sweep sends nothing')
  }

  // ---------------------------------------------------------------- 10
  head('10. Public events, for the club website and a shared link')
  const pub = await save(owner, { title: `${TAG} open day`, starts_at: inDays(12, 10), venue: 'ELS Hall, test only', description: 'Come and try.', audience: { public: true }, capacity: 40 })
  const PUBLIC = pub.data
  {
    const { data: list, error } = await anon.rpc('public_club_events', { p_slug: club.slug })
    const row = (list ?? []).find((e) => e.id === PUBLIC)
    check(!error && Boolean(row), 'somebody with no account reads the club\'s public events', error?.message)
    check(!(list ?? []).some((e) => e.id === E), 'an event for the club alone is not among them')
    check(!(list ?? []).some((e) => e.id === P), 'nor a cancelled one')
    check(row && Object.keys(row).sort().join() === 'address,description,ends_at,free,full,id,org,photo_path,rsvp_closes_at,starts_at,tickets,title,venue', 'a public event is its name, time, place, words and prices — no head count, no person')
    check(row?.free === true && row.full === false, 'free, with room')
    const { data: one } = await anon.rpc('public_club_event', { p_event: PUBLIC })
    check(one?.id === PUBLIC, 'the shared link\'s read answers for it')
    const s = await rsvp(stranger, PUBLIC, true, 1, 0)
    check(s.data?.status === 'going', 'somebody from another club, signed in, can say they are coming to a public event')
    check(Boolean((await anon.rpc('rsvp_club_event', { p_event: PUBLIC, p_going: true })).error), 'answering needs an account')
    const { data: h } = await owner.client.rpc('club_event_host', { p_event: PUBLIC })
    check(h.counts.invited === 0 && h.counts.not_answered === 0, 'the public is nobody in particular: no "not answered" list is made of it')
    const text = eventShareText({ title: 'Open day', when: 'Sat 3 Jan 10:00 am', venue: 'ELS Hall', link: `${BASE}/e/${PUBLIC}` })
    check(text.includes(`/e/${PUBLIC}`) && text.startsWith('Open day'), `the share text: "${text.slice(0, 60)}…"`)
    const page = await fetch(`${BASE}/e/${PUBLIC}`)
    check(page.status === 200, 'the shared link opens with no session')
    const { data: desk } = await owner.client.rpc('desk_events', { p_academy: DEMO_ACADEMY })
    check(desk.week.some((w) => w.id === E) && desk.week.every((w) => typeof w.going === 'number' && w.href.startsWith('/calendar/events/')), 'the desk\'s week has this week\'s events with how many are coming')
    check((await sam.client.rpc('desk_events', { p_academy: DEMO_ACADEMY })).data === null, 'and answers nothing to a parent')
  }

  // ---------------------------------------------------------------- 11
  head('11. The screens at 375px')
  browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] })
  const open = async (who, scheme = 'light') => {
    const ctx = await browser.createBrowserContext()
    const page = await ctx.newPage()
    await page.setViewport({ width: 375, height: 760, deviceScaleFactor: 2 })
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }])
    if (who) {
      await page.setCookie({ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(who.session)).toString('base64'), domain: new URL(BASE).hostname, path: '/' })
      await page.evaluateOnNewDocument((o) => { try { localStorage.setItem('squadroom.org', o) } catch {} }, DEMO_ACADEMY)
    }
    return page
  }
  const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true })
  const tap = (page, sel) => page.$eval(sel, (e) => { e.scrollIntoView({ block: 'center' }); e.click() })
  const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= 375)

  for (const scheme of ['light', 'dark']) {
    // The host: Fixtures → "Add or call off" → Host an event → one screen → Invite them.
    const page = await open(owner, scheme)
    await page.goto(`${BASE}/calendar`, { waitUntil: 'networkidle2' })
    await page.waitForSelector('details summary', { timeout: 30_000 })
    let taps = 0
    await page.evaluate(() => { const d = [...document.querySelectorAll('details')].find((x) => x.querySelector('[data-host-event]')); if (d) d.open = true }); taps++
    await tap(page, '[data-host-event]'); taps++
    await page.waitForSelector('[data-event-form] [data-event-title]', { timeout: 30_000 })
    if (scheme === 'light') {
      check(taps <= 2, `creating an event is ${taps} taps from Fixtures, where adding a session lives`)
      await shot(page, '01-host-an-event-light')
      await page.type('[data-event-title]', `${TAG} screen made`)
      const d = new Date(Date.now() + 15 * 864e5).toISOString().slice(0, 10)
      await page.$eval('[data-event-date]', (el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })) }, d)
      await page.type('[data-event-venue]', 'ELS Hall, test only')
      await tap(page, '[data-audience="club"]')
      check(await fits(page), 'the form fits the phone')
      await tap(page, '[data-event-save]')
      await page.waitForSelector('[data-event-made]', { timeout: 30_000 }).catch(() => {})
      check(Boolean(await page.$('[data-event-made]')), 'four fields and a button: the event is made and everyone is told', await page.$eval('[data-event-error]', (e) => e.innerText).catch(() => 'no confirmation'))
      await shot(page, '02-made-light')
    } else {
      await page.$eval('[data-event-more] summary', (e) => e.click())
      await tap(page, '[data-ticket-add]')
      await shot(page, '01-host-an-event-dark')
    }
    // The host's view of the first event.
    await page.goto(`${BASE}/calendar/events/${E}?tab=host`, { waitUntil: 'networkidle2' })
    await page.waitForSelector('[data-host-view] [data-host-counts]', { timeout: 30_000 })
    if (scheme === 'light') {
      const words = await page.$eval('[data-host-view]', (e) => e.innerText)
      check(/coming/i.test(words) && /not answered/i.test(words) && /Check-in/.test(words) && /Export/.test(words) && /Update everyone going/i.test(words) && /Cancel the event/.test(words), 'the host\'s view has the counts, Not answered, Check-in, Export, an update and Cancel')
      check(await fits(page), 'and fits the phone')
      await tap(page, '[data-host-export]')
      await wait(300)
      check(!(await page.$('[data-host-error]')), 'Export makes its file without a word of complaint')
    }
    await shot(page, `03-host-view-${scheme}`)
    await page.goto(`${BASE}/calendar/events/${P}?tab=host`, { waitUntil: 'networkidle2' })
    await page.waitForSelector('[data-host-view] [data-host-money]', { timeout: 30_000 }).catch(() => {})
    await shot(page, `04-host-cancelled-money-${scheme}`)
    await page.browserContext().close()
  }

  // A guest: Home has the Events block, the event answers in two taps.
  await admin.from('club_event_bookings').delete().eq('event_id', PUBLIC).eq('profile_id', SAM)
  for (const scheme of ['light', 'dark']) {
    const page = await open(sam, scheme)
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle2' })
    await page.waitForSelector('[data-coming-events]', { timeout: 30_000 }).catch(() => {})
    if (scheme === 'light') {
      const onHome = await page.$$eval('[data-coming-event]', (els) => els.map((e) => e.innerText))
      check(onHome.length > 0 && onHome.length <= 3 && onHome.every((t) => t.includes('TESTEVENT')), `a parent's Home lists the next events they are invited to, three at most (${onHome.length})`, onHome)
    }
    await page.$eval('[data-coming-events]', (e) => e.scrollIntoView({ block: 'center' })).catch(() => {})
    await page.screenshot({ path: `${SHOTS}/05-home-events-${scheme}.png` })
    await page.goto(`${BASE}/calendar`, { waitUntil: 'networkidle2' })
    await page.waitForSelector('[data-coming-events]', { timeout: 30_000 }).catch(() => {})
    if (scheme === 'light') {
      check(Boolean(await page.$(`[data-coming-event="${PUBLIC}"]`)), 'and so does Fixtures')
      check(!(await page.$('[data-host-event]')), 'a parent is not offered "Host an event"')
    }
    await page.screenshot({ path: `${SHOTS}/06-fixtures-events-${scheme}.png` })
    await tap(page, `[data-coming-event="${PUBLIC}"]`)
    await page.waitForSelector('[data-answer-form], [data-my-answer]', { timeout: 30_000 })
    if (scheme === 'light') {
      await tap(page, '[data-stepper="kids"] [data-more]')
      await tap(page, '[data-stepper="kids"] [data-more]')
      await shot(page, '07-answer-light')
      await tap(page, '[data-going]')
      await page.waitForSelector('[data-my-answer="going"]', { timeout: 15_000 }).catch(() => {})
      const b = await booking(PUBLIC, SAM)
      check(b?.status === 'going' && b.adults === 1 && b.kids === 2, 'Going with 1 adult and 2 kids, from the steppers', b)
      check(/You're going/i.test(await page.$eval('[data-my-answer]', (e) => e.innerText).catch(() => '')), 'and the screen says so at once')
      await tap(page, '[data-show-ticket]')
      await page.waitForFunction(() => document.querySelector('[data-ticket-qr] svg'), { timeout: 10_000 }).catch(() => {})
      check(Boolean(await page.$('[data-ticket-qr] svg')), 'their ticket is a QR drawn on the phone')
      check(await fits(page), 'the event fits the phone')
    }
    await shot(page, `08-my-answer-${scheme}`)
    await page.browserContext().close()
  }

  // The door with no signal.
  {
    const page = await open(owner, 'light')
    await page.goto(`${BASE}/calendar/events/${PUBLIC}/check-in`, { waitUntil: 'networkidle2' })
    await page.waitForSelector('[data-check-in] [data-door-row]', { timeout: 30_000 })
    const sb = await booking(PUBLIC, SAM)
    await page.setOfflineMode(true)
    await tap(page, `[data-door-row="${sb.id}"] [data-door-tick]`)
    await page.waitForFunction((id) => document.querySelector(`[data-door-row="${id}"]`)?.getAttribute('data-door-in') === 'all', { timeout: 10_000 }, sb.id).catch(() => {})
    await page.waitForSelector('[data-door-kept]', { timeout: 12_000 }).catch(() => {})
    const state = await page.$eval(`[data-door-row="${sb.id}"]`, (e) => ({ in: e.getAttribute('data-door-in'), words: e.innerText }))
    check(state.in === 'all', 'with no signal, a tick at the door shows at once')
    check(/kept on this phone/.test(state.words) || Boolean(await page.$('[data-door-kept]')), 'and says it is kept on this phone')
    check((await booking(PUBLIC, SAM)).checked_in_at === null, 'nothing has reached the database yet')
    await shot(page, '09-door-no-signal-light')
    await page.setOfflineMode(false)
    let row = null
    for (let i = 0; i < 30 && !row?.checked_in_at; i++) { await wait(800); row = await booking(PUBLIC, SAM) }
    check(Boolean(row?.checked_in_at) && row.arrived_adults === 1 && row.arrived_kids === 2 && row.checked_in_by === owner.id, 'signal back: the arrival is in the database, by the host who ticked it', row && { at: row.checked_in_at, a: row.arrived_adults, k: row.arrived_kids })
    await page.browserContext().close()
    for (const scheme of ['light', 'dark']) {
      const p2 = await open(owner, scheme)
      await p2.goto(`${BASE}/calendar/events/${PUBLIC}/check-in`, { waitUntil: 'networkidle2' })
      await p2.waitForSelector('[data-check-in] [data-door-row]', { timeout: 30_000 })
      await shot(p2, `10-door-${scheme}`)
      await p2.browserContext().close()
    }
  }

  // The shared link, signed out.
  for (const scheme of ['light', 'dark']) {
    const page = await open(null, scheme)
    await page.goto(`${BASE}/e/${PUBLIC}`, { waitUntil: 'networkidle2' })
    await page.waitForSelector('[data-public-event]', { timeout: 30_000 }).catch(() => {})
    if (scheme === 'light') {
      const words = await page.$eval('[data-public-event]', (e) => e.innerText).catch(() => '')
      check(/open day/i.test(words) && /Say you're coming/.test(words) && !/People Asker|Whitfield/.test(words), 'a public event\'s page: what, when, where, "Say you\'re coming" — and nobody\'s name')
      check(!(await page.$('nav[aria-label="Main"]')), 'with no tab bar to a sign-in screen')
      await page.goto(`${BASE}/e/${E}`, { waitUntil: 'networkidle2' })
      await page.waitForSelector('[data-event-private]', { timeout: 30_000 }).catch(() => {})
      const priv = await page.$eval('[data-event-private]', (e) => e.innerText).catch(() => '')
      check(/people invited/i.test(priv) && !priv.includes(TAG), 'a club-only event\'s link tells a stranger nothing, not even its name')
      await shot(page, '12-private-link-light')
      await page.goto(`${BASE}/e/${PUBLIC}`, { waitUntil: 'networkidle2' })
      await page.waitForSelector('[data-public-event]', { timeout: 30_000 }).catch(() => {})
    }
    await shot(page, `11-public-event-${scheme}`)
    await page.browserContext().close()
  }
} catch (e) {
  bad(`stopped: ${e.stack ?? e.message}`)
} finally {
  if (browser) await browser.close().catch(() => {})
  await tidy()
  head('Tidy')
  const left = await mine()
  const { data: billingAfter } = await admin.from('academy_billing').select('*').eq('academy_id', DEMO_ACADEMY).maybeSingle()
  check(left.length === 0, 'no event of this suite is left')
  const same = (a, b) => JSON.stringify({ ...(a ?? {}), updated_at: null }) === JSON.stringify({ ...(b ?? {}), updated_at: null })
  check(same(billingAfter, billingBefore), 'the club\'s Stripe row is as it was found', { billingBefore, billingAfter })
  const { data: after } = await sam.client.rpc('my_club_events', { p_academy: DEMO_ACADEMY })
  check(Array.isArray(after) && after.length === 0, 'and a parent\'s Home has no Events again')
}
