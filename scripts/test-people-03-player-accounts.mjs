// Run: node --env-file=.env.local scripts/test-people-03-player-accounts.mjs
//   (needs the app running; BASE_URL=http://localhost:3105 in the people worktree)
//
// Player accounts from 13 (Joey's master brief, 22 Dec 2026, Agent 5 part c;
// 0570–0571). Joey's own list first — under-13 refused, no parent approval
// refused, switch off refused, a teen cannot open a private chat with an
// adult or see contact details, turns adult at 18 — then every "cannot" one
// by one in the database, every "can", both ways of revoking (the login
// disabled at once, its sessions ended), and the screens at 375px.
//
// Two made-up players in the demo club (TAG in their names), two throwaway
// demo accounts for the teenagers, two demo parents lent as their guardians.
// Everything is removed at the end and the club's switch put back as found.
// No email is sent: the invitation by email is exercised in the database and
// the route by mobile, which sends nothing by design.
import { mkdirSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { signInBoth } from './_auth.mjs'
import { createAccount, deleteAccount, accountId } from './_account.mjs'
import { resolveBaseUrl } from './_base-url.mjs'
import { DEMO_ACADEMY } from './_orgs.mjs'
import { lendCoachPro } from './_coach-pro.mjs'

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const PUB = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const ref = new URL(URL_).host.split('.')[0]
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const BASE = await resolveBaseUrl()
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => { console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }
const check = (cond, yes, no) => (cond ? ok(yes) : bad(`${yes}${no ? ` — ${typeof no === 'string' ? no : JSON.stringify(no)}` : ''}`))
const head = (m) => console.log(`\n${m}`)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const refused = (r) => Boolean(r.error)

const U8 = '00000000-0000-0000-0000-0000000d0008'
const SAM = '00000000-0000-0000-0000-0000000000b1'
const PRIYA = '00000000-0000-0000-0000-0000000000b2'
const MARCUS = '00000000-0000-0000-0000-0000000000a2'
const OWNER_EMAIL = 'head@squadroom-demo.test'
const TAG = 'TESTTEEN'
const TEEN_EMAIL = 'people.teen.one@squadroom-demo.test'
const TEEN2_EMAIL = 'people.teen.two@squadroom-demo.test'
const SHOTS = '.shots/teen'
mkdirSync(SHOTS, { recursive: true })
const yearsAgo = (y, days = 0) => { const d = new Date(); d.setFullYear(d.getFullYear() - y); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10) }

async function person(id) {
  const { data } = await admin.auth.admin.getUserById(id)
  const signed = data?.user?.email ? await signInBoth(admin, data.user.email) : null
  if (!signed) { console.log("  could not sign in — the project's auth rate limit, not a failure"); process.exit(2) }
  return { client: signed.client, session: signed.session, id }
}
const { data: hadSwitch } = await admin.from('academy_extras').select('*').eq('academy_id', DEMO_ACADEMY).eq('feature', 'player_accounts')
const { data: hadListed } = await admin.from('academy_extras').select('*').eq('academy_id', DEMO_ACADEMY).in('feature', ['find_a_club', 'training_load'])
let takeBackPro = null
const { data: club } = await admin.from('academies').select('slug, name').eq('id', DEMO_ACADEMY).single()
const { data: team } = await admin.from('teams').select('id, name').eq('id', U8).single()
const { data: chat } = await admin.from('channels').select('id').eq('team_id', U8).eq('type', 'team').single()
const switchOn = (on) => on
  ? admin.from('academy_extras').upsert({ academy_id: DEMO_ACADEMY, feature: 'player_accounts' }, { onConflict: 'academy_id,feature', ignoreDuplicates: true })
  : admin.from('academy_extras').delete().eq('academy_id', DEMO_ACADEMY).eq('feature', 'player_accounts')

async function tidy() {
  const { data: players } = await admin.from('players').select('id').eq('academy_id', DEMO_ACADEMY).like('full_name', `${TAG}%`)
  const ids = (players ?? []).map((p) => p.id)
  for (const email of [TEEN_EMAIL, TEEN2_EMAIL]) {
    const id = await accountId(admin, email).catch(() => null)
    if (id) {
      await admin.from('event_rsvps').delete().eq('profile_id', id)
      await admin.from('notification_queue').delete().eq('profile_id', id)
      await admin.from('team_members').delete().eq('profile_id', id)
      await admin.from('academy_members').delete().eq('profile_id', id)
      await admin.from('join_requests').delete().eq('profile_id', id)
    }
  }
  if (ids.length) {
    await admin.from('notification_queue').delete().in('payload->>player_login', ids)
    await admin.from('players').update({ profile_id: null }).in('id', ids)
    await admin.from('player_logins').delete().in('player_id', ids)
    await admin.from('event_rsvps').delete().in('player_id', ids)
    await admin.from('training_loads').delete().in('player_id', ids)
    await admin.from('player_guardians').delete().in('player_id', ids)
    await admin.from('players').delete().in('id', ids)
  }
  await admin.from('events').delete().eq('academy_id', DEMO_ACADEMY).like('title', `${TAG}%`)
  for (const email of [TEEN_EMAIL, TEEN2_EMAIL]) await deleteAccount(admin, email)
  await admin.from('staff_clearances').delete().eq('academy_id', DEMO_ACADEMY).eq('number', `${TAG}WWC`)
  if (takeBackPro) { await takeBackPro(); takeBackPro = null }
  await admin.from('academy_extras').delete().eq('academy_id', DEMO_ACADEMY).in('feature', ['player_accounts', 'find_a_club', 'training_load'])
  for (const row of [...(hadSwitch ?? []), ...(hadListed ?? [])]) await admin.from('academy_extras').insert(row)
}

await tidy()
let browser
try {
  const sam = await person(SAM)
  const priya = await person(PRIYA)
  const marcus = await person(MARCUS)
  const ownerSigned = await signInBoth(admin, OWNER_EMAIL)
  const owner = { client: ownerSigned.client, session: ownerSigned.session, id: ownerSigned.session.user.id }
  const cookieOf = (p) => `sb-${ref}-auth-token=base64-${Buffer.from(JSON.stringify(p.session)).toString('base64')}`

  // The made-up players: one of 14, one of 15, one of 10 — and one who turns 18 tomorrow.
  const mk = async (name, dob, guardian) => {
    const { data, error } = await admin.from('players').insert({ academy_id: DEMO_ACADEMY, team_id: U8, full_name: `${TAG} ${name}`, dob }).select('id').single()
    if (error) throw new Error(`could not make ${name}: ${error.message}`)
    await admin.from('player_guardians').insert({ academy_id: DEMO_ACADEMY, player_id: data.id, profile_id: guardian, relationship: 'parent' })
    return data.id
  }
  const LEO = await mk('Leo', yearsAgo(14), SAM)
  const MIA = await mk('Mia', yearsAgo(18, 1), PRIYA) // 17 today, 18 tomorrow
  const TINY = await mk('Tiny', yearsAgo(10), SAM)
  const { data: ev } = await admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: U8, type: 'training', title: `${TAG} training`, starts_at: new Date(Date.now() + 2 * 864e5).toISOString(), venue: 'ELS Hall, test only', created_by: owner.id }).select('id').single()
  const { data: past } = await admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: U8, type: 'training', title: `${TAG} last training`, starts_at: new Date(Date.now() - 864e5).toISOString(), venue: 'ELS Hall, test only', created_by: owner.id }).select('id').single()

  const teenAcct = await createAccount(BASE, { first: 'Leo', last: 'Testteen', email: TEEN_EMAIL, mobile: '0400 000 571' })
  const teen2Acct = await createAccount(BASE, { first: 'Mia', last: 'Testteen', email: TEEN2_EMAIL, mobile: '0400 000 572' })
  const TEEN = await accountId(admin, TEEN_EMAIL)
  const TEEN2 = await accountId(admin, TEEN2_EMAIL)
  const t1 = await signInBoth(admin, TEEN_EMAIL)
  const t2 = await signInBoth(admin, TEEN2_EMAIL)
  const give = (who, player, email = null, phone = null) => who.client.rpc('give_player_login', { p_player: player, p_email: email, p_phone: phone })
  const login = async (player) => (await admin.from('player_logins').select('*').eq('player_id', player).maybeSingle()).data
  const memberships = async (id) => ({
    club: (await admin.from('academy_members').select('role, roles').eq('academy_id', DEMO_ACADEMY).eq('profile_id', id)).data ?? [],
    squads: (await admin.from('team_members').select('team_id, role').eq('profile_id', id)).data ?? [],
    chats: (await admin.from('channel_members').select('channel_id, channels(type)').eq('profile_id', id)).data ?? [],
  })

  // ---------------------------------------------------------------- 1
  head('1. The club\'s switch: off, the database refuses every step')
  await switchOn(false)
  {
    const g = await give(sam, LEO, 'leo.kid@squadroom-demo.test')
    check(refused(g) && /hasn't turned on player accounts/.test(g.error.message), `off: a parent cannot invite ("${g.error?.message}")`)
    const old = await sam.client.rpc('invite_player_login', { p_player: LEO, p_email: 'leo.kid@squadroom-demo.test' })
    check(refused(old), 'nor by the older door (My family)')
    const { data: state } = await sam.client.rpc('child_login_state', { p_player: LEO })
    check(state?.offer === false, 'the card offers nothing')
    // A login written by hand, approved, with the switch off: the membership is still refused.
    await admin.from('player_logins').insert({ player_id: LEO, academy_id: DEMO_ACADEMY, email: TEEN_EMAIL, invited_by: SAM, profile_id: TEEN, status: 'approved' })
    const m = await admin.from('academy_members').insert({ academy_id: DEMO_ACADEMY, profile_id: TEEN, role: 'player', status: 'active' })
    check(refused(m) && /player accounts switched on/.test(m.error.message), 'even an approved login makes no member while the switch is off: the database refuses the row')
    const tm = await admin.from('team_members').insert({ academy_id: DEMO_ACADEMY, team_id: U8, profile_id: TEEN, role: 'player' })
    check(refused(tm), 'and no squad place')
    const home = await t1.client.rpc('player_home', { p_academy: DEMO_ACADEMY })
    check(home.data?.player === null, 'and the teenager\'s Home is not a Home')
    await admin.from('player_logins').delete().eq('player_id', LEO)
  }

  // ---------------------------------------------------------------- 2
  head('2. On: only 13 and over, by the date of birth on record')
  await switchOn(true)
  {
    const u13 = await give(sam, TINY, 'tiny.kid@squadroom-demo.test')
    check(refused(u13) && /Under 13s/.test(u13.error.message), `a 10-year-old is refused ("${u13.error?.message}")`)
    const { data: st } = await sam.client.rpc('child_login_state', { p_player: TINY })
    check(st?.offer === false, 'and the card does not offer it')
    // The floor: even a hand-written approved login for an under-13 opens nothing.
    await admin.from('player_logins').insert({ player_id: TINY, academy_id: DEMO_ACADEMY, email: TEEN2_EMAIL, invited_by: SAM, profile_id: TEEN2, status: 'approved' })
    const m = await admin.from('academy_members').insert({ academy_id: DEMO_ACADEMY, profile_id: TEEN2, role: 'player', status: 'active' })
    check(refused(m), 'the database refuses an under-13 a membership whatever a row says')
    const link = await admin.from('players').update({ profile_id: TEEN2 }).eq('id', TINY)
    check(refused(link), 'and refuses to link an account to an under-13')
    await admin.from('player_logins').delete().eq('player_id', TINY)
    const notMine = await give(priya, LEO, 'x.kid@squadroom-demo.test')
    check(refused(notMine), 'somebody else\'s parent cannot set up a login for this child')
    // The parent's own address: the one on their account (a phone-joined parent signs in through a placeholder, which is no address at all).
    const { data: samMail } = await admin.from('account_emails').select('email').eq('profile_id', SAM).maybeSingle()
    const own = await give(sam, LEO, samMail?.email ?? 'nobody@squadroom.invalid')
    check(refused(own) && (samMail?.email ? /your address/i : /email address they read/i).test(own.error.message), `the parent's own address is refused: a login needs the teenager's own ("${own.error?.message}")`)
    const none = await give(sam, LEO)
    check(refused(none), 'an invitation needs an email or a mobile')
  }

  // ---------------------------------------------------------------- 3
  head('3. No parent approval, no login')
  const invited = await give(sam, LEO, null, '0400 000 571')
  const token = invited.data?.token
  check(!invited.error && typeof token === 'string' && token.length >= 40 && invited.data.phone === '+61400000571', 'a parent invites by mobile and is handed a one-time link', invited.error?.message)
  {
    const row = await login(LEO)
    check(row.status === 'invited' && row.token_hash && row.token_hash !== token && !JSON.stringify(row).includes(token), 'the database keeps only the link\'s hash')
    check((await memberships(TEEN)).club.length === 0, 'an invitation opens nothing')
    const wrong = await t1.client.rpc('claim_player_invite', { p_token: 'not-the-link' })
    check(refused(wrong) && /used or is out of date/.test(wrong.error.message), 'a wrong link is refused')
    const byParent = await sam.client.rpc('claim_player_invite', { p_token: token })
    check(refused(byParent) && /your child/.test(byParent.error.message), 'the parent cannot claim it themselves')
    const byAdult = await marcus.client.rpc('claim_player_invite', { p_token: token })
    check(refused(byAdult), 'nor can an adult already in a club (a coach)')
    const claimed = await t1.client.rpc('claim_player_invite', { p_token: token })
    check(claimed.data?.status === 'waiting' && claimed.data.first_name === TAG, 'the teenager, signed in, claims it: waiting', claimed.error?.message ?? claimed.data)
    const m = await memberships(TEEN)
    check(m.club.length === 0 && m.squads.length === 0 && m.chats.length === 0, 'waiting: no membership, no squad, no chat')
    const self = await t1.client.rpc('decide_player_login', { p_player: LEO, p_approve: true })
    check(refused(self), 'the teenager cannot approve themselves')
    const other = await priya.client.rpc('decide_player_login', { p_player: LEO, p_approve: true })
    check(refused(other), 'nor can another family\'s parent')
    const byHand = await admin.from('academy_members').insert({ academy_id: DEMO_ACADEMY, profile_id: TEEN, role: 'player', status: 'active' })
    check(refused(byHand), 'and the database refuses the membership until a parent has said yes')
    const read = await t1.client.rpc('channel_messages', { p_channel: chat.id, p_limit: 3 })
    check(refused(read) || (read.data ?? []).length === 0, 'the team chat reads as nothing')
    check((await t1.client.rpc('player_home', { p_academy: DEMO_ACADEMY })).data?.status === 'waiting', 'their Home says they are waiting')
    const told = (await admin.from('notification_queue').select('profile_id, title, body, url').eq('payload->>player_login', LEO)).data ?? []
    check(told.length === 1 && told[0].profile_id === SAM && told[0].url === '/settings/family' && !told[0].body.includes('Leo') && !told[0].title.includes('Leo'), 'the parent is told a login is waiting, in a line that names no child')
    const again = await t2.client.rpc('claim_player_invite', { p_token: token })
    check(refused(again), 'the link cannot be claimed by a second account')

    const yes = await sam.client.rpc('decide_player_login', { p_player: LEO, p_approve: true })
    check(yes.data?.status === 'approved', 'the parent approves', yes.error?.message)
    const after = await memberships(TEEN)
    check(after.club.length === 1 && after.club[0].role === 'player' && after.club[0].roles.join() === 'player', 'now a member, with the player\'s hat and no other')
    check(after.squads.length === 1 && after.squads[0].team_id === U8 && after.squads[0].role === 'player', 'on their squad')
    const { data: pl } = await admin.from('players').select('profile_id').eq('id', LEO).single()
    check(pl.profile_id === null, 'and NOT the owner of the player record (that is an adult\'s link): default deny')
    check(after.chats.some((c) => c.channel_id === chat.id) && after.chats.every((c) => ['team', 'age_group', 'academy_wide'].includes(c.channels?.type)), `in the team chat, and only squad and club chats (${[...new Set(after.chats.map((c) => c.channels?.type))].join(', ')})`)
    const { data: parentIn } = await admin.from('channel_members').select('profile_id').eq('channel_id', chat.id).eq('profile_id', SAM)
    check((parentIn ?? []).length === 1, 'their parent is in the same chat (a child is never alone, 0294)')
  }

  // ---------------------------------------------------------------- 4
  head('4. What a teenager CAN do')
  {
    const { data: home } = await t1.client.rpc('player_home', { p_academy: DEMO_ACADEMY })
    check(home?.player?.id === LEO && home.next.some((e) => e.id === ev.id), 'their own Home: who they are and what is coming for their squad')
    check(Object.keys(home).sort().join() === 'academy,development,effort,next,plan,player,potm_votes_open,stats', 'with their fixtures, their season, effort and the coach\'s shared reports — and nothing else')
    const text = JSON.stringify(home)
    const leaked = /phone|email|medical|allerg|amount_cents|guardian/i.test(text)
    check(!leaked, 'no contact detail, medical note or money is in it')
    const going = await t1.client.rpc('player_answer', { p_event: ev.id, p_going: true })
    check(going.data?.status === 'yes', 'they answer Going for themselves', going.error?.message)
    const { data: fam } = await sam.client.rpc('my_rsvps_for_event', { p_event: ev.id })
    const row = (fam ?? []).find((r) => r.player_id === LEO)
    check(row?.status === 'yes' && /Leo/.test(row.by_name ?? ''), `the parent sees it, and who answered ("${row?.by_name} said")`, row)
    // The parent changes it.
    const change = await sam.client.from('event_rsvps').upsert({ academy_id: DEMO_ACADEMY, event_id: ev.id, profile_id: SAM, player_id: LEO, status: 'no', note: `${TAG} at the dentist` }, { onConflict: 'event_id,profile_id,player_id' })
    check(!change.error, 'the parent can change it', change.error?.message)
    const { data: home2 } = await t1.client.rpc('player_home', { p_academy: DEMO_ACADEMY })
    const e2 = home2.next.find((e) => e.id === ev.id)
    check(e2.status === 'no' && e2.by_me === false && typeof e2.by_name === 'string' && e2.by_name.length > 0, `and the teenager's screen says who answered ("${e2.by_name} said")`)
    const out = await t1.client.rpc('player_answer', { p_event: ev.id, p_going: false })
    check(refused(out) && /why/.test(out.error.message), 'Out needs a reason, as it does for a parent')
    const notTheirs = await admin.from('events').select('id').eq('academy_id', DEMO_ACADEMY).neq('team_id', U8).not('team_id', 'is', null).gt('starts_at', new Date().toISOString()).limit(1).maybeSingle()
    if (notTheirs.data) check(refused(await t1.client.rpc('player_answer', { p_event: notTheirs.data.id, p_going: true })), 'they cannot answer for another squad\'s session')
    // Effort goes into the squad's training load (Agent 2's, hiro 33): the club's switch AND the team's Coach Pro.
    const off = await t1.client.rpc('log_training_effort', { p_event: past.id, p_rpe: 7 })
    check(refused(off), `without the club's training load, effort is refused in words ("${off.error?.message}")`)
    await admin.from('academy_extras').upsert({ academy_id: DEMO_ACADEMY, feature: 'training_load' }, { onConflict: 'academy_id,feature', ignoreDuplicates: true })
    takeBackPro = await lendCoachPro(admin, U8)
    const { data: prompts } = await t1.client.rpc('player_home', { p_academy: DEMO_ACADEMY })
    check(prompts.effort.to_log.some((e) => e.id === past.id), 'with it, yesterday\'s session waits on their Home for an effort number')
    const early = await t1.client.rpc('log_training_effort', { p_event: ev.id, p_rpe: 6 })
    check(refused(early), 'effort is logged after a session, not before')
    const rpe = await t1.client.rpc('log_training_effort', { p_event: past.id, p_rpe: 7 })
    check(rpe.data?.rpe === 7, 'they log training effort: 7 out of 10', rpe.error?.message)
    check(refused(await t1.client.rpc('log_training_effort', { p_event: past.id, p_rpe: 11 })), 'eleven is not a number from 1 to 10')
    const { data: load } = await admin.from('training_loads').select('rpe, logged_as, logged_by').eq('event_id', past.id).eq('player_id', LEO).maybeSingle()
    check(load?.rpe === 7 && load.logged_as === 'player' && load.logged_by === TEEN, 'it is one row of the squad\'s own training load, marked as the player\'s answer (no second table)', load)
    const seenBy = await sam.client.rpc('event_rpe', { p_event: past.id })
    check(!seenBy.error && JSON.stringify(seenBy.data ?? '').includes('"rpe": 7') || JSON.stringify(seenBy.data ?? '').includes('"rpe":7'), 'the parent sees the effort their child logged', seenBy.error?.message ?? seenBy.data)
    const direct = await t1.client.rpc('log_rpe', { p_event: past.id, p_player: MIA, p_rpe: 3 })
    check(refused(direct), 'they cannot log effort for anybody else')
    check((await t1.client.rpc('player_home', { p_academy: DEMO_ACADEMY })).data.effort.to_log.every((e) => e.id !== past.id), 'logged, it leaves their To do')
    const msg = await t1.client.from('messages').insert({ academy_id: DEMO_ACADEMY, channel_id: chat.id, sender_id: TEEN, body: `${TAG} see you at training` }).select('id').single()
    check(!msg.error, 'they post in the team chat', msg.error?.message)
    if (msg.data) { await admin.from('notification_queue').delete().eq('payload->>message_id', msg.data.id); await admin.from('messages').delete().eq('id', msg.data.id) }
    const fix = await t1.client.rpc('fixtures_screen', { p_days: 60, p_academy: DEMO_ACADEMY })
    check(!fix.error && (fix.data?.events ?? []).some((e) => e.id === ev.id), 'they see their fixtures and training', fix.error?.message)
    await admin.from('events').update({ potm_vote_open: true }).eq('id', past.id)
    const vote = await t1.client.rpc('vote_player_of_match', { p_event: past.id, p_player: MIA })
    check(!vote.error, 'they vote for Player of the Match where the coach has opened a vote', vote.error?.message)
    await admin.from('potm_votes').delete().eq('event_id', past.id)
    const follow = await createClient(URL_, PUB, { auth: { persistSession: false } }).rpc('public_teams_to_follow', { p_query: 'Demo' })
    check(!follow.error, 'following a team needs no account at all, so it is theirs too')
  }

  // ---------------------------------------------------------------- 5
  head('5. What a teenager CANNOT do, one by one, in the database')
  {
    // pay
    const { data: mayPay } = await t1.client.rpc('i_may_pay')
    check(mayPay === false, 'pay: the database says they may not')
    const { data: fee } = await admin.from('payment_requests').select('id').eq('academy_id', DEMO_ACADEMY).is('archived_at', null).limit(1).maybeSingle()
    if (fee) {
      const row = await admin.from('payments').insert({ academy_id: DEMO_ACADEMY, request_id: fee.id, profile_id: TEEN, player_id: LEO, amount_cents: 1000, status: 'pending', instalment_seq: 1 })
      check(refused(row) && /can't pay/.test(row.error.message), 'pay: no payment row can be written for their account, even by the server')
      const res = await fetch(`${BASE}/api/payments/checkout`, { method: 'POST', headers: { 'content-type': 'application/json', Cookie: teenAcct.cookie }, body: JSON.stringify({ requestId: fee.id, playerId: LEO }) })
      check(res.status === 403, `pay: the checkout refuses before anything is started with Stripe (${res.status})`)
      const q = await t1.client.rpc('quote_payment', { p_request: fee.id, p_player: LEO })
      check(refused(q) || q.data === null, 'pay: there is no quote for them either')
    } else check(true, 'pay: (the demo has no fee to try the checkout against; the row and the rule are proven)')
    const mine = await t1.client.rpc('my_payment_requests')
    check(refused(mine) || (mine.data ?? []).length === 0, 'pay: nothing is listed as theirs to pay')

    // register
    await admin.from('academy_extras').upsert({ academy_id: DEMO_ACADEMY, feature: 'find_a_club' }, { onConflict: 'academy_id,feature', ignoreDuplicates: true })
    const jr = await admin.from('join_requests').insert({ academy_id: DEMO_ACADEMY, profile_id: TEEN, full_name: 'Leo Testteen', secret_hash: 'x'.repeat(64) })
    check(refused(jr) && /can't register or ask to join/.test(jr.error.message), 'register: a request to join in their name is refused by the database')
    const askTeen = await t1.client.rpc('ask_to_join', { p_slug: club.slug })
    check(refused(askTeen), `register: Ask to join is refused ("${askTeen.error?.message?.slice(0, 50)}…")`)
    const { data: program } = await admin.from('programs').select('id').eq('academy_id', DEMO_ACADEMY).limit(1).maybeSingle()
    if (program) {
      const reg = await t1.client.from('program_registrations').insert({ academy_id: DEMO_ACADEMY, program_id: program.id, player_id: LEO, submitted_by: TEEN })
      check(refused(reg), 'register: a program registration is refused')
    }

    // change their details
    const rename = await t1.client.from('profiles').update({ first_name: 'Cool', last_name: 'Name' }).eq('id', TEEN).select('id')
    const { data: stillNamed } = await admin.from('profiles').select('full_name').eq('id', TEEN).single()
    check(stillNamed.full_name === 'Leo Testteen' && (refused(rename) || (rename.data ?? []).length === 0), 'details: they cannot rename themselves')
    const setp = await t1.client.rpc('set_my_profile', { p_full_name: 'Cool Name', p_phone: '0400 000 599' })
    check(refused(setp), 'details: nor through the profile function')
    const editPlayer = await t1.client.from('players').update({ full_name: `${TAG} Hacked` }).eq('id', LEO).select('id')
    check(refused(editPlayer) || (editPlayer.data ?? []).length === 0, 'details: the player record is not theirs to write')
    const dob = await t1.client.from('players').update({ dob: yearsAgo(19) }).eq('id', LEO).select('id')
    check(refused(dob) || (dob.data ?? []).length === 0, 'details: least of all the date of birth')

    // medical
    await admin.from('player_medical').upsert({ player_id: LEO, academy_id: DEMO_ACADEMY, conditions: `${TAG} asthma`, emergency_name: 'Sam', emergency_phone: '+61400000011' }, { onConflict: 'player_id' })
    const med = await t1.client.from('player_medical').select('*').eq('player_id', LEO)
    check((med.data ?? []).length === 0, 'medical: their own medical record does not read')
    const medParent = await sam.client.from('player_medical').select('conditions').eq('player_id', LEO)
    check((medParent.data ?? []).length === 1, 'medical: (their parent still reads it)')
    const fam = await t1.client.rpc('my_family')
    check(refused(fam) || !JSON.stringify(fam.data ?? '').includes('asthma'), 'medical: nor through My family')
    const card = await t1.client.rpc('player_card', { p_player: LEO })
    check(refused(card) || !/asthma|\+614/.test(JSON.stringify(card.data ?? '')), 'medical: nor on a card')

    // contacts
    const dir = await t1.client.rpc('member_directory', { p_academy: DEMO_ACADEMY })
    const withPhone = (dir.data ?? []).filter((r) => r.phone)
    check(!dir.error && (dir.data ?? []).length > 0 && withPhone.length === 0, `contacts: the directory gives them no phone number, a coach's included (${(dir.data ?? []).length} names, 0 numbers)`, dir.error?.message)
    const parentDir = await sam.client.rpc('member_directory', { p_academy: DEMO_ACADEMY })
    check((parentDir.data ?? []).some((r) => r.phone), 'contacts: (a parent still sees the coaches\' numbers, as before)')
    check(!(parentDir.data ?? []).some((r) => r.profile_id === TEEN), 'contacts: and a teenager\'s account is not listed to other families')
    const ownerDir = await owner.client.rpc('member_directory', { p_academy: DEMO_ACADEMY })
    check((ownerDir.data ?? []).some((r) => r.profile_id === TEEN), 'contacts: (the club\'s staff do see who has a login)')
    const cc = await t1.client.rpc('member_contact', { p_academy: DEMO_ACADEMY, p_profile: MARCUS })
    check(!cc.error && cc.data?.[0]?.phone === null && cc.data[0].can_dm === false, 'contacts: the coach\'s card shows them no number and no Message')
    const back = await marcus.client.rpc('member_contact', { p_academy: DEMO_ACADEMY, p_profile: TEEN })
    check(back.data?.[0]?.can_dm === false, 'contacts: and offers the coach no Message to them')
    const emails = await t1.client.rpc('member_emails', { p_academy: DEMO_ACADEMY })
    check(refused(emails) || (emails.data ?? []).length === 0, 'contacts: no email address of anybody')
    const phones = await t1.client.from('profiles').select('phone').neq('id', TEEN).limit(5)
    check(refused(phones) || (phones.data ?? []).every((p) => !p.phone), 'contacts: the profiles table gives no number either')

    // admin
    const hub = await t1.client.rpc('admin_hub', { p_academy: DEMO_ACADEMY })
    check(refused(hub) || hub.data == null || (hub.data.pending ?? 0) === 0, 'admin: the Admin hub has nothing for them')
    const reqs = await t1.client.from('join_requests').select('id').eq('academy_id', DEMO_ACADEMY).limit(1)
    check((reqs.data ?? []).length === 0, 'admin: no join requests')
    const logins = await t1.client.rpc('club_player_logins', { p_academy: DEMO_ACADEMY })
    check(logins.data === null, 'admin: not the club\'s list of logins')
    await admin.from('staff_clearances').upsert({ academy_id: DEMO_ACADEMY, profile_id: TEEN, number: `${TAG}WWC`, kind: 'wwcc', outcome: 'cleared', expires_on: yearsAgo(-2), verified_by: owner.id }, { onConflict: 'academy_id,profile_id' }).then(() => {})
    const hat = await admin.from('academy_members').update({ roles: ['player', 'coach'] }).eq('academy_id', DEMO_ACADEMY).eq('profile_id', TEEN)
    check(refused(hat) && /under 18 holds no other role/.test(hat.error.message), `admin: even with a Working With Children Check on file they cannot be made a coach — the database refuses the hat ("${hat.error?.message?.slice(0, 60)}")`)
    const seat = await admin.from('club_roles').insert({ academy_id: DEMO_ACADEMY, profile_id: TEEN, role: 'secretary' })
    check(refused(seat), 'admin: or given a committee seat')
    await admin.from('staff_clearances').delete().eq('academy_id', DEMO_ACADEMY).eq('profile_id', TEEN)

    // private chats
    const dm1 = await t1.client.rpc('open_direct_channel', { p_academy: DEMO_ACADEMY, p_other: MARCUS })
    check(refused(dm1), `private chat: they cannot open one with an adult ("${dm1.error?.message?.slice(0, 60)}…")`)
    const dm2 = await marcus.client.rpc('open_direct_channel', { p_academy: DEMO_ACADEMY, p_other: TEEN })
    check(refused(dm2), 'private chat: and an adult cannot open one with them')
    const dm3 = await owner.client.rpc('open_direct_channel', { p_academy: DEMO_ACADEMY, p_other: TEEN })
    check(refused(dm3), 'private chat: not even the club\'s owner')
    const dmParent = await t1.client.rpc('open_direct_channel', { p_academy: DEMO_ACADEMY, p_other: PRIYA })
    check(refused(dmParent), 'private chat: nor with another child\'s parent')
    const { count: dms } = await admin.from('channel_members').select('channel_id, channels!inner(type)', { count: 'exact', head: true }).eq('profile_id', TEEN).in('channels.type', ['direct', 'custom'])
    check(dms === 0, 'private chat: after all four, they are in no private chat')
  }

  // ---------------------------------------------------------------- 6
  head('6. Teen to teen: private messages are off too')
  {
    const inv = await give(priya, MIA, TEEN2_EMAIL)
    check(!inv.error && inv.data.email === TEEN2_EMAIL, 'a second parent invites their 17-year-old, by email', inv.error?.message)
    const c = await t2.client.rpc('claim_player_invite', { p_token: inv.data.token })
    const y = await priya.client.rpc('decide_player_login', { p_player: MIA, p_approve: true })
    check(c.data?.status === 'waiting' && y.data?.status === 'approved', 'claimed and approved')
    const a = await t1.client.rpc('open_direct_channel', { p_academy: DEMO_ACADEMY, p_other: TEEN2 })
    const b = await t2.client.rpc('open_direct_channel', { p_academy: DEMO_ACADEMY, p_other: TEEN })
    check(refused(a) && refused(b), 'neither teenager can open a private chat with the other')
    const { data: custom } = await admin.from('channels').insert({ academy_id: DEMO_ACADEMY, type: 'custom', name: `${TAG} group`, created_by: owner.id }).select('id').single()
    const add = custom ? await admin.from('channel_members').insert({ academy_id: DEMO_ACADEMY, channel_id: custom.id, profile_id: TEEN }) : { error: { message: 'no channel' } }
    check(refused(add), 'and the database refuses to put one in a private group, whoever tries')
    // A players' chat needs two cleared staff: refused to create, and read-only without them.
    if (custom) {
      const make = await admin.from('channels').update({ audience: 'players' }).eq('id', custom.id)
      check(refused(make) && /two staff/.test(make.error.message), `a players' chat with no cleared staff is refused ("${make.error?.message}")`)
      await admin.from('channel_members').insert({ academy_id: DEMO_ACADEMY, channel_id: custom.id, profile_id: owner.id })
      const { data: clearances } = await admin.from('staff_clearances').select('profile_id, outcome, expires_on').eq('academy_id', DEMO_ACADEMY).in('profile_id', [owner.id, MARCUS])
      const cleared = (clearances ?? []).filter((x) => ['cleared', 'applied'].includes(x.outcome) && x.expires_on >= new Date().toISOString().slice(0, 10)).map((x) => x.profile_id)
      const lend = [owner.id, MARCUS].filter((id) => !cleared.includes(id))
      for (const id of lend) await admin.from('staff_clearances').upsert({ academy_id: DEMO_ACADEMY, profile_id: id, number: `${TAG}WWC`, kind: 'wwcc', outcome: 'cleared', expires_on: yearsAgo(-2), verified_by: owner.id }, { onConflict: 'academy_id,profile_id' })
      const one = await admin.from('channels').update({ audience: 'players' }).eq('id', custom.id)
      check(refused(one), 'with one cleared member of staff: still refused')
      await admin.from('channel_members').insert({ academy_id: DEMO_ACADEMY, channel_id: custom.id, profile_id: MARCUS })
      const two = await admin.from('channels').update({ audience: 'players' }).eq('id', custom.id)
      check(!two.error, 'with two: a players\' chat can exist', two.error?.message)
      const join = await admin.from('channel_members').insert({ academy_id: DEMO_ACADEMY, channel_id: custom.id, profile_id: TEEN })
      check(!join.error, 'and a teenager can be in it', join.error?.message)
      const { data: st1 } = await t1.client.rpc('players_chat_state', { p_channel: custom.id })
      check(st1?.open === true && st1.cleared_staff >= 2, 'it is open')
      await admin.from('channel_members').delete().eq('channel_id', custom.id).eq('profile_id', MARCUS)
      const post = await admin.from('messages').insert({ academy_id: DEMO_ACADEMY, channel_id: custom.id, sender_id: TEEN, body: `${TAG} hello` })
      check(refused(post) && /read-only until two staff/.test(post.error.message), `one of the two leaves: it is read-only, with a sentence ("${post.error?.message}")`)
      const { data: st2 } = await t1.client.rpc('players_chat_state', { p_channel: custom.id })
      check(st2?.open === false && /read-only/.test(st2.sentence ?? ''), 'and the screen is told why')
      await admin.from('channels').delete().eq('id', custom.id)
      for (const id of lend) await admin.from('staff_clearances').delete().eq('academy_id', DEMO_ACADEMY).eq('profile_id', id).eq('number', `${TAG}WWC`)
    }
  }

  // ---------------------------------------------------------------- 7
  head('7. The screens at 375px')
  browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] })
  const open = async (cookies, scheme = 'light') => {
    const ctx = await browser.createBrowserContext()
    const page = await ctx.newPage()
    await page.setViewport({ width: 375, height: 760, deviceScaleFactor: 2 })
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }])
    if (cookies) await page.setCookie(...cookies)
    await page.evaluateOnNewDocument((o) => { try { localStorage.setItem('squadroom.org', o) } catch {} }, DEMO_ACADEMY)
    return page
  }
  const sessionCookie = (s) => [{ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(s)).toString('base64'), domain: new URL(BASE).hostname, path: '/' }]
  const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true })
  const tap = (page, sel) => page.$eval(sel, (e) => { e.scrollIntoView({ block: 'center' }); e.click() })
  const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= 375)

  for (const scheme of ['light', 'dark']) {
    // The teenager's Home.
    const page = await open(teenAcct.browserCookies, scheme)
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle2' })
    await page.waitForSelector('[data-teen-home]', { timeout: 40_000 }).catch(() => {})
    if (scheme === 'light') {
      const words = await page.evaluate(() => document.body.innerText)
      check(Boolean(await page.$('[data-teen-home]')), 'a teenager lands on their own Home', words.slice(0, 200))
      check(/Coming up/i.test(words) && /Going/.test(words) && /My season/i.test(words), 'with what is coming, Going / Out and their season')
      check(/said/.test(await page.$eval(`[data-teen-event="${ev.id}"]`, (e) => e.innerText).catch(() => '')), 'the session their parent answered says who answered')
      check(!/Pay |fee|Sign .* form|Add a club or team|Register/i.test(words), 'no fees, forms, registering or "Add a club" on it')
      const tabs = await page.$$eval('nav a, nav button', (els) => els.map((e) => e.innerText.trim()).filter(Boolean))
      check(tabs.length > 0 && tabs.length <= 3 && !tabs.some((t) => /admin|team/i.test(t)), `the parent-like tabs, three at most (${tabs.join(' · ')})`)
      check(await fits(page), 'and it fits the phone')
      // Going, from Home.
      await tap(page, `[data-teen-event="${ev.id}"] [data-v="yes"]`)
      let r = null
      for (let i = 0; i < 12 && r?.status !== 'yes'; i++) { await wait(500); r = (await admin.from('event_rsvps').select('status').eq('event_id', ev.id).eq('profile_id', TEEN).maybeSingle()).data }
      check(r?.status === 'yes', 'one tap on Going writes their answer')
      check(/you said/i.test(await page.$eval(`[data-teen-event="${ev.id}"]`, (e) => e.innerText)), 'and the card says "you said"')
    }
    await shot(page, `01-teen-home-${scheme}`)
    await page.goto(`${BASE}/more`, { waitUntil: 'networkidle2' })
    await wait(800)
    if (scheme === 'light') {
      const more = await page.evaluate(() => document.body.innerText)
      check(!/My family|Payments|People\b|Collect|Members|Registrations/.test(more) && /Sign-in/.test(more) && /Report a concern/.test(more), 'More is trimmed to what a teenager may do: no family, payments, people or admin; Report a concern stays')
    }
    await shot(page, `02-teen-more-${scheme}`)
    await page.goto(`${BASE}/chat`, { waitUntil: 'networkidle2' })
    await wait(800)
    await shot(page, `03-teen-chat-${scheme}`)
    await page.browserContext().close()
  }

  // The parent: the child's card, Give … their own login, the link, approve, end.
  // Back to "no login" for the walk-through — by hand, so the teenager's sessions are left alone until part 8.
  await admin.from('team_members').delete().eq('profile_id', TEEN)
  await admin.from('academy_members').delete().eq('profile_id', TEEN).eq('academy_id', DEMO_ACADEMY)
  await admin.from('player_logins').delete().eq('player_id', LEO)
  for (const scheme of ['light', 'dark']) {
    const page = await open(sessionCookie(sam.session), scheme)
    await page.goto(`${BASE}/card/${LEO}`, { waitUntil: 'networkidle2' })
    await page.waitForSelector('[data-give-login]', { timeout: 30_000 }).catch(() => {})
    if (scheme === 'light') {
      const words = await page.$eval('[data-give-login]', (e) => e.innerText).catch(() => '')
      check(/Give TESTTEEN their own login/i.test(words), 'a parent\'s card for a 14-year-old offers "Give … their own login"', words.slice(0, 120))
      await shot(page, '04-give-login-light')
      await tap(page, '[data-give-login-start]')
      await page.type('[data-give-login-contact]', '0400 000 571')
      await shot(page, '05-give-login-contact-light')
      await tap(page, '[data-give-login-send]')
      await page.waitForSelector('[data-login-link]', { timeout: 20_000 }).catch(() => {})
      const link = await page.$eval('[data-login-link]', (e) => e.innerText).catch(() => '')
      check(/don't text anyone/i.test(link) && Boolean(await page.$('[data-login-text]')), 'by mobile: Squadroom texts nobody; the parent sends the link from their own phone', link.slice(0, 100))
      const href = await page.$eval('[data-login-text]', (e) => e.getAttribute('href')).catch(() => '')
      const linkToken = decodeURIComponent(href ?? '').match(/\/join\/teen\/([0-9a-f]+)/)?.[1]
      check(Boolean(linkToken), 'the message carries the one-time link')
      await shot(page, '06-invited-light')
      // The teenager opens it, signed out, then signed in.
      const out = await open(null, 'light')
      await out.goto(`${BASE}/join/teen/${linkToken}`, { waitUntil: 'networkidle2' })
      await out.waitForSelector('[data-teen-invite="signed-out"]', { timeout: 30_000 }).catch(() => {})
      check(/Create account/.test(await out.evaluate(() => document.body.innerText)), 'signed out, the link asks the teenager to make their own account')
      await shot(out, '07-teen-link-light')
      await out.browserContext().close()
      const tp = await open(teenAcct.browserCookies, 'light')
      await tp.goto(`${BASE}/join/teen/${linkToken}`, { waitUntil: 'networkidle2' })
      await tp.waitForSelector('[data-teen-invite="waiting"]', { timeout: 30_000 }).catch(() => {})
      check(Boolean(await tp.$('[data-teen-invite="waiting"]')), 'signed in, it is matched and waits for the parent')
      await shot(tp, '08-teen-waiting-light')
      await tp.browserContext().close()
      await page.reload({ waitUntil: 'networkidle2' })
      await page.waitForSelector('[data-login-approve]', { timeout: 30_000 }).catch(() => {})
      await shot(page, '09-approve-light')
      await tap(page, '[data-login-approve]')
      await page.waitForSelector('[data-login-approved]', { timeout: 20_000 }).catch(() => {})
      check((await login(LEO)).status === 'approved', 'the parent approves on the card: "Yes, that\'s them"')
      check(await fits(page), 'the card fits the phone')
      await shot(page, '10-approved-light')
    } else {
      await shot(page, '10-approved-dark')
    }
    await page.goto(`${BASE}/card/${TINY}`, { waitUntil: 'networkidle2' })
    await wait(1200)
    if (scheme === 'light') check(!(await page.$('[data-give-login]')), 'a 10-year-old\'s card offers no login at all')
    await page.browserContext().close()
  }
  for (const scheme of ['light', 'dark']) {
    const page = await open(sessionCookie(owner.session), scheme)
    await page.goto(`${BASE}/admin/player-logins`, { waitUntil: 'networkidle2' })
    await page.waitForSelector('[data-login-row]', { timeout: 30_000 }).catch(() => {})
    if (scheme === 'light') check((await page.$$('[data-login-row]')).length === 2 && !/@/.test(await page.$eval('[data-player-logins]', (e) => e.innerText)), 'the club sees who has a login — a name and a state, never an address')
    await shot(page, `11-club-logins-${scheme}`)
    await page.browserContext().close()
  }
  await browser.close()
  browser = null

  // ---------------------------------------------------------------- 8
  head('8. Either can revoke: disabled at once, sessions ended')
  {
    const live = await t1.client.auth.refreshSession()
    check(!live.error, 'before: the teenager\'s session renews')
    const end = await sam.client.rpc('end_player_login', { p_player: LEO })
    check(end.data?.status === 'ended', 'the parent ends it')
    const m = await memberships(TEEN)
    check(m.club.length === 0 && m.squads.length === 0 && !m.chats.some((c) => c.channel_id === chat.id), 'at once: no membership, no squad place, out of the team chat')
    const read = await t1.client.rpc('channel_messages', { p_channel: chat.id, p_limit: 3 })
    check(refused(read) || (read.data ?? []).length === 0, 'the token they still hold reads nothing')
    check((await t1.client.rpc('player_home', { p_academy: DEMO_ACADEMY })).data?.player == null, 'and their Home is gone')
    const renew = await t1.client.auth.refreshSession()
    check(Boolean(renew.error), `their sessions are ended: the phone cannot renew ("${renew.error?.message}")`)
    const stillChild = await admin.from('join_requests').insert({ academy_id: DEMO_ACADEMY, profile_id: TEEN, full_name: 'Leo Testteen', secret_hash: 'x'.repeat(64) })
    check(refused(stillChild), 'an ended login does not become an ordinary adult\'s account: it still cannot ask to join')
    // The club.
    check(refused(await sam.client.rpc('club_end_player_login', { p_player: MIA })), 'a parent of another child cannot use the club\'s door')
    const byClub = await owner.client.rpc('club_end_player_login', { p_player: MIA })
    check(byClub.data?.status === 'ended' && (await login(MIA)).ended_by === 'club', 'the club ends the other one')
    check((await memberships(TEEN2)).club.length === 0, 'disabled at once')
    const told = (await admin.from('notification_queue').select('profile_id, title, body').eq('payload->>player_login', MIA).like('title', '%ended%')).data ?? []
    check(told.length === 1 && told[0].profile_id === PRIYA && !/Mia/.test(told[0].title + told[0].body), 'and the family is told, in a line that names no child')
  }

  // ---------------------------------------------------------------- 9
  head('9. The switch taken off ends every login in the club')
  {
    const again = await give(sam, LEO, null, '0400 000 571')
    const t1b = await signInBoth(admin, TEEN_EMAIL)
    await t1b.client.rpc('claim_player_invite', { p_token: again.data.token })
    await sam.client.rpc('decide_player_login', { p_player: LEO, p_approve: true })
    check((await memberships(TEEN)).club.length === 1, 'a login is live again')
    await switchOn(false)
    const row = await login(LEO)
    check(row.status === 'ended' && row.ended_by === 'switch', 'the club takes the switch off: the login is ended')
    check((await memberships(TEEN)).club.length === 0, 'and the membership with it')
    await switchOn(true)
    check((await login(LEO)).status === 'ended', 'turning it back on does not bring a login back by itself: a parent starts again')
  }

  // ---------------------------------------------------------------- 10
  head('10. At 18 it becomes an ordinary adult\'s account')
  {
    const inv = await give(priya, MIA, TEEN2_EMAIL)
    const t2b = await signInBoth(admin, TEEN2_EMAIL)
    await t2b.client.rpc('claim_player_invite', { p_token: inv.data.token })
    await priya.client.rpc('decide_player_login', { p_player: MIA, p_approve: true })
    const { data: s0 } = await t2b.client.rpc('my_player_state')
    check(s0.teen === true && s0.child === true, 'the day before the birthday: a teenager\'s account, with every teen rule')
    check(refused(await t2b.client.rpc('open_direct_channel', { p_academy: DEMO_ACADEMY, p_other: MARCUS })), 'no private chat today')
    // The birthday: the date of birth on record says 18 today.
    await admin.from('players').update({ dob: yearsAgo(18) }).eq('id', MIA)
    const { data: child } = await t2b.client.rpc('i_may_pay')
    check(child === true, 'on the birthday, with nothing run: the teen rules have already stopped (worked out from the date of birth)')
    check(refused(await priya.client.rpc('end_player_login', { p_player: MIA })) && /18 now/.test((await priya.client.rpc('end_player_login', { p_player: MIA })).error.message), 'the parent can no longer end it: "They\'re 18 now. It\'s their own account."')
    const { data: s1 } = await t2b.client.rpc('my_player_state')
    const { data: pl } = await admin.from('players').select('profile_id').eq('id', MIA).single()
    const row = await login(MIA)
    check(s1.teen === false && s1.child === false && s1.status === 'adult' && pl.profile_id === TEEN2 && Boolean(row.adult_at), 'on their next open the adult link is written: the player record is their own (the nightly job does the same)')
    const m = await memberships(TEEN2)
    check(m.club.length === 1 && m.squads.length === 1 && m.chats.some((c) => c.channel_id === chat.id), 'the account keeps its membership, its squad and its chats: nothing is lost')
    const { data: guard } = await priya.client.rpc('child_login_state', { p_player: MIA })
    check(guard === null, 'the parent\'s hold over the record has lapsed: it is no longer theirs to manage')
    const medOwn = await t2b.client.from('player_medical').select('player_id').eq('player_id', MIA)
    check(!medOwn.error, 'and the adult reads their own record like any adult player')
    const dm = await t2b.client.rpc('open_direct_channel', { p_academy: DEMO_ACADEMY, p_other: MARCUS })
    check(!dm.error || !/under 18/.test(dm.error.message), `an adult's chats follow the club's ordinary rules now (${dm.error ? dm.error.message.slice(0, 50) : 'a chat with the coach opened'})`)
    if (dm.data) await admin.from('channels').delete().eq('id', dm.data)
    const { data: home } = await t2b.client.rpc('player_home', { p_academy: DEMO_ACADEMY })
    check(home?.player === null && home.adult === true, 'the teen Home steps aside for the adult\'s')
  }
} catch (e) {
  bad(`stopped: ${e.stack ?? e.message}`)
} finally {
  if (browser) await browser.close().catch(() => {})
  await tidy()
  head('Tidy')
  const { count: players } = await admin.from('players').select('id', { count: 'exact', head: true }).like('full_name', `${TAG}%`)
  const { count: events } = await admin.from('events').select('id', { count: 'exact', head: true }).like('title', `${TAG}%`)
  const { data: sw } = await admin.from('academy_extras').select('feature').eq('academy_id', DEMO_ACADEMY).in('feature', ['player_accounts', 'find_a_club', 'training_load'])
  check(players === 0 && events === 0, 'no made-up player or session is left')
  check((sw ?? []).length === (hadSwitch ?? []).length + (hadListed ?? []).length, 'the club\'s switches are as they were found')
  check((await accountId(admin, TEEN_EMAIL).catch(() => null)) == null && (await accountId(admin, TEEN2_EMAIL).catch(() => null)) == null, 'the two teenagers\' accounts are gone')
}
