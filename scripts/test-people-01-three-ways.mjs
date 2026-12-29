// Run: node --env-file=.env.local scripts/test-people-01-three-ways.mjs
//   (needs the app running; BASE_URL=http://localhost:3105 in the people worktree)
//
// The first screen for a parent with no link (Joey's master brief, 22 Dec
// 2026, Agent 5 part a; 0560): three big choices, and the sentence that
// matters most — nobody gets into a team chat without the club's approval or
// a valid link.
//
//   1. Find my club follows the club's own choice to be listed.
//   2. Ask to join is a pending request and opens nothing.
//   3. The asker cannot let themselves in by any write of their own.
//   4. Approved without a squad: in the club, in no team chat.
//   5. A link's code: pending, then the coach's yes puts them in the chat.
//   6. A code expires with its link, and cannot be searched for.
//   7. Just follow a team: no account, public names only.
//   8. The screens at 375px, light and dark (.shots/join/).
//
// Demo organisations by id; Joey's account is never used. Every row made here
// is removed at the end, and the switch it borrows is given back.
import { mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
import { signInBoth } from './_auth.mjs'
import { createAccount, deleteAccount, accountId } from './_account.mjs'
import { resolveBaseUrl } from './_base-url.mjs'
import { DEMO_ACADEMY, RAVENS, DEMO_LEAGUE } from './_orgs.mjs'

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const PUB = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const ref = new URL(URL_).host.split('.')[0]
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const anon = createClient(URL_, PUB, { auth: { persistSession: false } })
const BASE = await resolveBaseUrl()
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => { console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }
const check = (cond, yes, no) => (cond ? ok(yes) : bad(no ?? `NOT: ${yes}`))
const head = (m) => console.log(`\n${m}`)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

const U8 = '00000000-0000-0000-0000-0000000d0008'
const OWNER_EMAIL = 'head@squadroom-demo.test'
const PARENT_EMAIL = 'p61400000011@squadroom.invalid'
const COACH_EMAIL = 'p61400000002@squadroom.invalid'
const ASKER = 'people.ask.parent@squadroom-demo.test'
const LINKER = 'people.link.parent@squadroom-demo.test'
const LABEL = 'TESTPEOPLE01'
const KID = 'Peoplefirst Testchild'
const SHOTS = '.shots/join'
mkdirSync(SHOTS, { recursive: true })
// Two made-up addresses for the rate limit (TEST-NET-3, never routed).
const IP_GUESSER = '203.0.113.71'
const IP_OTHER = '203.0.113.72'
const keyHash = (ip) => createHash('md5').update(createHash('sha256').update(ip).digest('hex')).digest('hex')

const { data: clubs } = await admin.from('academies').select('id, name, slug, type').in('id', [DEMO_ACADEMY, RAVENS, DEMO_LEAGUE])
const demo = clubs.find((c) => c.id === DEMO_ACADEMY)
const ravens = clubs.find((c) => c.id === RAVENS)
const league = clubs.find((c) => c.id === DEMO_LEAGUE)
const { data: u8chat } = await admin.from('channels').select('id').eq('team_id', U8).eq('type', 'team').single()

// The switch as found, for both clubs: Demo Academy is listed for the run, the other club is not.
const { data: hadExtras } = await admin.from('academy_extras').select('*').in('academy_id', [DEMO_ACADEMY, RAVENS]).eq('feature', 'find_a_club')
const list = async (id, on) => {
  if (on) await admin.from('academy_extras').upsert({ academy_id: id, feature: 'find_a_club' }, { onConflict: 'academy_id,feature', ignoreDuplicates: true })
  else await admin.from('academy_extras').delete().eq('academy_id', id).eq('feature', 'find_a_club')
}

async function tidy() {
  for (const email of [ASKER, LINKER]) {
    const id = await accountId(admin, email).catch(() => null)
    if (id) {
      const { data: kids } = await admin.from('player_guardians').select('player_id').eq('profile_id', id)
      await admin.from('join_requests').delete().eq('profile_id', id)
      await admin.from('team_members').delete().eq('profile_id', id)
      await admin.from('academy_members').delete().eq('profile_id', id)
      for (const k of kids ?? []) await admin.from('players').delete().eq('id', k.player_id).eq('full_name', KID)
      await admin.from('notification_queue').delete().eq('profile_id', id)
    }
    await deleteAccount(admin, email)
  }
  await admin.from('players').delete().eq('academy_id', DEMO_ACADEMY).eq('full_name', KID)
  const { data: links } = await admin.from('join_links').select('id').eq('label', LABEL)
  for (const l of links ?? []) {
    await admin.from('notification_queue').delete().eq('kind', 'join_request').eq('payload->>team_id', U8).like('body', 'People %')
    await admin.from('join_requests').delete().eq('join_link_id', l.id)
  }
  await admin.from('join_links').delete().eq('label', LABEL)
  await admin.from('security_attempts').delete().in('key_hash', [keyHash(IP_GUESSER), keyHash(IP_OTHER)])
  await admin.from('academy_extras').delete().in('academy_id', [DEMO_ACADEMY, RAVENS]).eq('feature', 'find_a_club')
  for (const row of hadExtras ?? []) await admin.from('academy_extras').insert(row)
}

await tidy()
let browser
try {
  const asker = await createAccount(BASE, { first: 'People', last: 'Asker', email: ASKER, mobile: '0400 000 561' })
  const linker = await createAccount(BASE, { first: 'People', last: 'Linker', email: LINKER, mobile: '0400 000 562' })
  const askerId = await accountId(admin, ASKER)
  const linkerId = await accountId(admin, LINKER)
  const a = await signInBoth(admin, ASKER)
  const l = await signInBoth(admin, LINKER)
  const owner = await signInBoth(admin, OWNER_EMAIL)
  if (!a || !l || !owner) { console.log("  could not sign in — the project's auth rate limit, not a failure"); await tidy(); process.exit(2) }
  const ownerCookie = `sb-${ref}-auth-token=base64-${Buffer.from(JSON.stringify(owner.session)).toString('base64')}`
  const post = (path, body, cookie, ip) =>
    fetch(`${BASE}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(ip ? { 'x-forwarded-for': ip } : {}) }, body: JSON.stringify(body) })
      .then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))
  const term = demo.name.slice(0, 4)

  // ---------------------------------------------------------------- 1
  head('1. Find my club follows the club\'s own choice to be listed')
  await list(DEMO_ACADEMY, false)
  await list(RAVENS, false)
  {
    const { data } = await a.client.rpc('clubs_to_join', { p_query: term })
    check(Array.isArray(data) && !data.some((c) => c.slug === demo.slug), 'a club that has not chosen to be listed is not found by name')
    const { data: bySlug } = await a.client.rpc('clubs_to_join', { p_query: demo.slug })
    check(Array.isArray(bySlug) && bySlug.length === 0, 'nor by its address')
    const r1 = await a.client.rpc('ask_to_join', { p_slug: demo.slug })
    const r2 = await a.client.rpc('ask_to_join', { p_slug: 'no-such-club-at-all' })
    check(r1.error && r2.error && r1.error.message === r2.error.message, `an unlisted club and a club that does not exist refuse in the same words ("${r1.error?.message}")`, `unlisted: ${r1.error?.message} · missing: ${r2.error?.message}`)
    const { count } = await admin.from('join_requests').select('id', { count: 'exact', head: true }).eq('profile_id', askerId)
    check(count === 0, 'and no request was made')
  }
  await list(DEMO_ACADEMY, true)
  {
    const { data } = await a.client.rpc('clubs_to_join', { p_query: term })
    const row = (data ?? []).find((c) => c.slug === demo.slug)
    check(Boolean(row) && row.member === false && row.asked === false && typeof row.open === 'number', `listed, it is found: "${row?.name}", ${row?.open} open`)
    check(row && Object.keys(row).sort().join() === 'asked,logo_url,member,name,open,primary_colour,slug,suburb,type', 'a result is a club\'s name, crest, suburb and what is open — never a person')
    check(!(data ?? []).some((c) => c.slug === ravens.slug), 'the other club, not listed, is still not found')
    const { data: one } = await a.client.rpc('clubs_to_join', { p_query: term.slice(0, 1) })
    check(Array.isArray(one) && one.length === 0, 'one letter finds nothing: the list cannot be browsed')
    const { data: lg } = await a.client.rpc('clubs_to_join', { p_query: league.name.slice(0, 5) })
    check(!(lg ?? []).some((c) => c.slug === league.slug), 'a league is never a club to join')
    const stranger = await anon.rpc('clubs_to_join', { p_query: term })
    check(Boolean(stranger.error), `somebody signed out cannot search (${stranger.error?.code})`)
    const strangerAsk = await anon.rpc('ask_to_join', { p_slug: demo.slug })
    check(Boolean(strangerAsk.error), 'or ask')
  }

  // ---------------------------------------------------------------- 2
  head('2. Ask to join is a pending request in the club\'s Join requests, and opens nothing')
  const ask = await a.client.rpc('ask_to_join', { p_slug: demo.slug, p_children: [{ name: KID, dob: '2017-05-05' }], p_message: 'Under 9s please' })
  let requestId = ask.data?.request_id
  if (ask.data?.sign) {
    // The demo club has a Code of Conduct live: sign it, as the screen does.
    const again = await a.client.rpc('ask_to_join', { p_slug: demo.slug, p_children: [{ name: KID, dob: '2017-05-05' }], p_message: 'Under 9s please', p_conduct_document: ask.data.sign.id, p_conduct_name: 'People Asker' })
    requestId = again.data?.request_id
    check(Boolean(requestId), 'the club asks for its Code of Conduct to be signed first, and the signed ask goes through', again.error?.message)
  }
  check(Boolean(requestId) && !ask.error, 'the ask is accepted', ask.error?.message)
  const { data: row } = await admin.from('join_requests').select('*').eq('id', requestId).maybeSingle()
  check(row?.status === 'pending' && row.academy_id === DEMO_ACADEMY && row.team_id === null && row.join_link_id === null && row.profile_id === askerId, 'a pending request: this club, this account, no squad, no link')
  check(row?.full_name === 'People Asker' && row.children_names?.[0] === KID && row.message === 'Under 9s please', 'with the account\'s own name, the child and the line for the club')
  const twice = await a.client.rpc('ask_to_join', { p_slug: demo.slug })
  check(twice.data?.already === true && twice.data.request_id === requestId, 'asking twice is the same ask')
  {
    const { data: seen } = await owner.client.from('join_requests').select('id, message').eq('id', requestId).maybeSingle()
    check(seen?.id === requestId, 'the club\'s owner reads it in Join requests')
    const { data: told } = await admin.from('notification_queue').select('profile_id, body, url').eq('kind', 'join_request').eq('payload->>join_request_id', requestId)
    check((told ?? []).length > 0 && told.every((n) => n.url === '/admin/requests' && !n.body.includes(KID)), `the club is told (${told?.length}), a line that names no child`)
    const { data: mine } = await a.client.rpc('my_join_requests')
    check((mine ?? []).length === 1 && mine[0].club === demo.name && mine[0].status === 'pending', 'the asker sees what they are waiting on')
    const { data: theirs } = await l.client.rpc('my_join_requests')
    check((theirs ?? []).length === 0, 'and nobody else\'s request')
    const { data: otherRead } = await l.client.from('join_requests').select('id').eq('id', requestId)
    check((otherRead ?? []).length === 0, 'another family cannot read it')
  }

  // ---------------------------------------------------------------- 3
  head('3. Waiting, the asker is in nothing and cannot let themselves in')
  const inAnything = async (id) => {
    const [m, t, c] = await Promise.all([
      admin.from('academy_members').select('academy_id').eq('profile_id', id).eq('academy_id', DEMO_ACADEMY),
      admin.from('team_members').select('team_id').eq('profile_id', id),
      admin.from('channel_members').select('channel_id').eq('profile_id', id),
    ])
    return { club: m.data?.length ?? 0, teams: t.data?.length ?? 0, chats: c.data?.length ?? 0, chatIds: (c.data ?? []).map((x) => x.channel_id) }
  }
  {
    const now = await inAnything(askerId)
    check(now.club === 0 && now.teams === 0 && now.chats === 0, 'no membership, no squad, no chat')
    const read = await a.client.rpc('channel_messages', { p_channel: u8chat.id, p_limit: 5 })
    check(Boolean(read.error) || (read.data ?? []).length === 0, 'the team chat reads as nothing')
    const mineChats = await a.client.rpc('my_channels', { p_academy: DEMO_ACADEMY })
    check(Boolean(mineChats.error) || (mineChats.data ?? []).length === 0, 'their chat list is empty')
    const w1 = await a.client.from('academy_members').insert({ academy_id: DEMO_ACADEMY, profile_id: askerId, role: 'parent' })
    const w2 = await a.client.from('team_members').insert({ academy_id: DEMO_ACADEMY, team_id: U8, profile_id: askerId, role: 'parent' })
    const w3 = await a.client.from('channel_members').insert({ academy_id: DEMO_ACADEMY, channel_id: u8chat.id, profile_id: askerId })
    const w4 = await a.client.from('messages').insert({ academy_id: DEMO_ACADEMY, channel_id: u8chat.id, sender_id: askerId, body: 'TEST::people let me in' })
    const w5 = await a.client.from('join_requests').update({ status: 'approved', decided_at: new Date().toISOString() }).eq('id', requestId).select('id')
    check(Boolean(w1.error), 'they cannot write themselves a membership')
    check(Boolean(w2.error), 'or a squad place')
    check(Boolean(w3.error), 'or a seat in the team chat')
    check(Boolean(w4.error), 'or a message in it')
    check(Boolean(w5.error) || (w5.data ?? []).length === 0, 'or approve their own request')
    const appr = await post('/api/join/approve', { requestId, decision: 'approve' }, asker.cookie)
    check(appr.status === 404, `the approve route does not know the request for them (${appr.status})`)
    const after = await inAnything(askerId)
    check(after.club === 0 && after.teams === 0 && after.chats === 0, 'after all of it: still in nothing')
  }

  // The caps: the same club twice in thirty days.
  {
    const back = await a.client.rpc('withdraw_join_request', { p_request: requestId })
    check(back.data === true, 'the asker can take the request back')
    const { data: gone } = await admin.from('join_requests').select('status').eq('id', requestId).single()
    check(gone.status === 'expired', 'and it leaves the club\'s queue')
    const notTheirs = await l.client.rpc('withdraw_join_request', { p_request: requestId })
    check(notTheirs.data === false, 'nobody else can take back a request that is not theirs')
    const second = await a.client.rpc('ask_to_join', { p_slug: demo.slug, p_children: [], p_message: 'second' })
    check(Boolean(second.data?.request_id) && second.data.already === false, 'a second ask is allowed')
    await a.client.rpc('withdraw_join_request', { p_request: second.data.request_id })
    const third = await a.client.rpc('ask_to_join', { p_slug: demo.slug })
    check(/twice this month/.test(third.error?.message ?? ''), `a third in a month is refused ("${third.error?.message}")`)
    await admin.from('join_requests').delete().eq('profile_id', askerId)
  }

  // ---------------------------------------------------------------- 4
  head('4. Approved without a squad: in the club, in no team chat')
  {
    const fresh = await a.client.rpc('ask_to_join', { p_slug: demo.slug, p_children: [], p_message: 'For my nephew' })
    const id = fresh.data?.request_id
    const appr = await post('/api/join/approve', { requestId: id, decision: 'approve' }, ownerCookie)
    check(appr.status === 200, `the owner approves (${appr.status} ${JSON.stringify(appr.body)})`)
    const now = await inAnything(askerId)
    check(now.club === 1, 'the asker is a member of the club')
    check(now.teams === 0, 'in no squad')
    const { data: chats } = await admin.from('channels').select('id, type').in('id', now.chatIds.length ? now.chatIds : ['00000000-0000-0000-0000-000000000000'])
    check(!(chats ?? []).some((c) => c.type === 'team' || c.type === 'age_group'), `and in no team chat (only: ${(chats ?? []).map((c) => c.type).join(', ') || 'none'})`)
    const read = await a.client.rpc('channel_messages', { p_channel: u8chat.id, p_limit: 5 })
    check(Boolean(read.error) || (read.data ?? []).length === 0, 'the U8 chat still reads as nothing: a squad is the club\'s to give')
    const { data: found } = await a.client.rpc('clubs_to_join', { p_query: term })
    check((found ?? []).find((c) => c.slug === demo.slug)?.member === true, 'Find my club now says they are already in')
    const again = await a.client.rpc('ask_to_join', { p_slug: demo.slug })
    check(/already in/.test(again.error?.message ?? ''), 'and a member cannot ask again')
  }

  // ---------------------------------------------------------------- 5
  head('5. A link\'s code: pending, then the coach\'s yes')
  const { data: link, error: linkErr } = await admin.from('join_links')
    .insert({ academy_id: DEMO_ACADEMY, team_id: U8, role: 'parent', label: LABEL, created_by: owner.session.user.id })
    .select('id, token, code, expires_at').single()
  if (linkErr) throw new Error(linkErr.message)
  check(/^[ABCDEFGHJKMNPQRSTVWXYZ23456789]{6}$/.test(link.code), `the link carries a six-character code (${link.code}) from the alphabet with no O, 0, I, 1, L or U`)
  {
    const { count } = await admin.from('join_links').select('id', { count: 'exact', head: true }).eq('code', link.code)
    check(count === 1, 'one code, one link')
    const r = await post('/api/join/request', { token: link.code, children: [] }, linker.cookie, IP_OTHER)
    check(r.status === 200 && Boolean(r.body?.requestId), `typed as a code, the request is made (${r.status})`)
    const { data: jr } = await admin.from('join_requests').select('status, join_link_id, team_id').eq('id', r.body.requestId).single()
    check(jr.status === 'pending' && jr.join_link_id === link.id && jr.team_id === U8, 'pending, on the link\'s squad')
    const before = await inAnything(linkerId)
    check(before.club === 0 && before.teams === 0 && before.chats === 0, 'a valid code alone opens nothing: no membership, no chat')
    const read = await l.client.rpc('channel_messages', { p_channel: u8chat.id, p_limit: 5 })
    check(Boolean(read.error) || (read.data ?? []).length === 0, 'the team chat reads as nothing while they wait')
    const appr = await post('/api/join/approve', { requestId: r.body.requestId, decision: 'approve' }, ownerCookie)
    check(appr.status === 200, 'the club approves')
    const after = await inAnything(linkerId)
    check(after.teams === 1 && after.chatIds.includes(u8chat.id), 'now, and only now, they are in the team chat')
    const read2 = await l.client.rpc('channel_messages', { p_channel: u8chat.id, p_limit: 1 })
    check(!read2.error, 'and can read it')
  }

  // ---------------------------------------------------------------- 6
  head('6. A code expires with its link, and cannot be searched for')
  const pageAt = async (path, ip) => {
    const r = await fetch(`${BASE}${path}`, { headers: ip ? { 'x-forwarded-for': ip } : {} })
    return r.text()
  }
  {
    const live = await pageAt(`/join/${link.code}`, IP_OTHER)
    check(live.includes(demo.name) && !/has expired/.test(live), 'the code opens the club\'s join page while the link is live')
    const was = link.expires_at
    await admin.from('join_links').update({ expires_at: new Date(Date.now() - 60_000).toISOString() }).eq('id', link.id)
    const deadCode = await pageAt(`/join/${link.code}`, IP_OTHER)
    const deadToken = await pageAt(`/join/${link.token}`, IP_OTHER)
    check(/has expired/.test(deadCode) && !deadCode.includes(demo.name), 'the link expired: the code says expired and names no club')
    check(/has expired/.test(deadToken), 'and so does the link (one row, one expiry)')
    const r = await post('/api/join/request', { token: link.code, children: [] }, asker.cookie, IP_OTHER)
    check(r.status === 404, `the request route refuses the expired code (${r.status})`)
    await admin.from('join_links').update({ expires_at: was }).eq('id', link.id)
    await admin.from('join_links').update({ revoked_at: new Date().toISOString() }).eq('id', link.id)
    const revoked = await pageAt(`/join/${link.code}`, IP_OTHER)
    check(/has expired/.test(revoked), 'revoked, the code is dead too')
    await admin.from('join_links').update({ revoked_at: null }).eq('id', link.id)
    await admin.from('security_attempts').delete().eq('key_hash', keyHash(IP_OTHER))

    // Thirty wrong codes from one address, then the real one.
    const alphabet = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'
    const wrong = (i) => { let s = ''; let n = i * 7919 + 13; for (let k = 0; k < 6; k++) { s += alphabet[n % 30]; n = Math.floor(n / 30) + 17 * (k + 1) } return s }
    let throttledAt = null
    for (let i = 0; i < 30; i++) {
      const html = await pageAt(`/join/${wrong(i)}`, IP_GUESSER)
      if (/Too many tries/.test(html) && throttledAt === null) throttledAt = i
    }
    check(throttledAt === null, 'thirty wrong codes are each answered "expired"', `throttled early, at try ${throttledAt}`)
    const { count } = await admin.from('security_attempts').select('id', { count: 'exact', head: true }).eq('kind', 'join_code_miss').eq('key_hash', keyHash(IP_GUESSER))
    check(count === 30, `each one counted against the address (${count})`)
    const real = await pageAt(`/join/${link.code}`, IP_GUESSER)
    check(/Too many tries/.test(real) && !real.includes(demo.name), 'past thirty, the REAL code from that address gets "Too many tries" and no club\'s name')
    const viaRoute = await post('/api/join/request', { token: link.code, children: [] }, asker.cookie, IP_GUESSER)
    check(viaRoute.status === 429, `and the request route refuses it too (${viaRoute.status})`)
    const elsewhere = await pageAt(`/join/${link.code}`, IP_OTHER)
    check(elsewhere.includes(demo.name), 'from another address the same code still works')
    const token = await pageAt(`/join/${link.token}`, IP_GUESSER)
    check(token.includes(demo.name), 'the 24-character link itself is not rate-limited (nobody guesses those)')
  }

  // ---------------------------------------------------------------- 7
  head('7. Just follow a team: no account, public names only')
  {
    const { data: entry } = await admin.from('competition_entries').select('id, display_name, division, competitions!inner(id, name, public_slug, published_at, ended_at)')
      .not('competitions.published_at', 'is', null).not('competitions.public_slug', 'is', null).is('competitions.ended_at', null).is('withdrawn_at', null).limit(1).maybeSingle()
    if (!entry) bad('the demo has no published competition to follow a team in')
    else {
      const q = entry.display_name.slice(0, 6)
      const { data, error } = await anon.rpc('public_teams_to_follow', { p_query: q })
      const hit = (data ?? []).find((t) => t.entry === entry.id)
      check(!error && Boolean(hit), `somebody with no account finds "${entry.display_name}" by name`, error?.message)
      check(hit && Object.keys(hit).sort().join() === 'competition,division,entry,slug,starts_on,team', 'a result is a team, its division, its competition and the public page\'s address — never a person')
      const { data: short } = await anon.rpc('public_teams_to_follow', { p_query: q.slice(0, 2) })
      check(Array.isArray(short) && short.length === 0, 'two letters find nothing')
      const slugs = [...new Set((data ?? []).map((t) => t.slug))]
      const { data: comps } = await admin.from('competitions').select('public_slug, published_at, ended_at').in('public_slug', slugs)
      check((comps ?? []).every((c) => c.published_at && !c.ended_at), 'every result is in a published, running competition')
      const { data: drafts } = await admin.from('competition_entries').select('id, display_name, competitions!inner(published_at)').is('competitions.published_at', null).limit(1)
      if (drafts?.[0]) {
        const { data: d } = await anon.rpc('public_teams_to_follow', { p_query: drafts[0].display_name })
        check(!(d ?? []).some((t) => t.entry === drafts[0].id), 'a team in an unpublished competition is not found')
      }
      const page = await fetch(`${BASE}/c/${hit.slug}?${new URLSearchParams({ division: hit.division, team: hit.entry })}`)
      const html = await page.text()
      check(page.status === 200 && /Follow/i.test(html), 'its page opens with no session and offers Follow')
    }
  }

  // ---------------------------------------------------------------- 8
  head('8. The screens at 375px')
  browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] })
  const open = async (cookies, scheme = 'light', org = null) => {
    const ctx = await browser.createBrowserContext()
    const page = await ctx.newPage()
    await page.setViewport({ width: 375, height: 760, deviceScaleFactor: 2 })
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }])
    if (cookies) await page.setCookie(...cookies)
    if (org) await page.evaluateOnNewDocument((o) => { try { localStorage.setItem('squadroom.org', o) } catch {} }, org)
    return page
  }
  const sessionCookie = (s) => [{ name: `sb-${ref}-auth-token`, value: 'base64-' + Buffer.from(JSON.stringify(s)).toString('base64'), domain: new URL(BASE).hostname, path: '/' }]
  const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true })
  const tap = (page, sel) => page.$eval(sel, (e) => { e.scrollIntoView({ block: 'center' }); e.click() })

  // Somebody with an account and no club: take the asker's membership away first.
  await admin.from('academy_members').delete().eq('profile_id', askerId)
  await admin.from('join_requests').delete().eq('profile_id', askerId)
  for (const scheme of ['light', 'dark']) {
    const page = await open(asker.browserCookies, scheme)
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle2' })
    await page.waitForSelector('[data-three-ways]', { timeout: 30_000 }).catch(() => {})
    const at = new URL(page.url()).pathname
    if (scheme === 'light') {
      check(at === '/join/start', `signed in with no club, Home sends them to the three choices (${at})`)
      const ways = await page.$$eval('[data-way]', (els) => els.map((e) => ({ way: e.dataset.way, text: e.innerText, h: e.getBoundingClientRect().height, href: e.getAttribute('href') })))
      check(ways.length === 3 && ways.map((w) => w.way).join() === 'code,find,follow', 'three choices, in Joey\'s order')
      check(/I have a link or code/.test(ways[0]?.text) && /Find my club/.test(ways[1]?.text) && /Just follow a team/.test(ways[2]?.text), 'in his words')
      check(ways.every((w) => w.h >= 56), `each a big target (${ways.map((w) => Math.round(w.h)).join(', ')}px)`)
      check(ways[0].href === '/join' && ways[1].href === '/join/find' && ways[2].href === '/join/follow', 'each one tap from the screen that does it')
      const wide = await page.evaluate(() => document.documentElement.scrollWidth)
      check(wide <= 375, `nothing wider than the phone (${wide}px)`)
      const tabs = await page.$('nav[aria-label="Main"], [data-tab-bar]')
      check(!tabs, 'no tab bar: there is nowhere to tab to yet')
      check(Boolean(await page.$('[data-set-up]')), 'somebody who runs a club is still offered "Set one up"')
    }
    await shot(page, `01-three-ways-${scheme}`)

    await tap(page, '[data-way="find"]')
    await page.waitForSelector('[data-find-input]', { timeout: 30_000 })
    await page.type('[data-find-input]', term)
    await page.waitForSelector(`[data-club="${demo.slug}"]`, { timeout: 15_000 })
    await shot(page, `02-find-my-club-${scheme}`)
    if (scheme === 'light') {
      const card = await page.$eval(`[data-club="${demo.slug}"]`, (e) => e.innerText)
      check(/Ask to join/.test(card), 'the club\'s card offers Ask to join')
      await tap(page, `[data-club="${demo.slug}"] [data-club-ask]`)
      await page.waitForSelector('[data-ask-form]')
      await page.type('[data-ask-message]', 'Under 9s, from the suite')
      await shot(page, `03-ask-to-join-${scheme}`)
      await tap(page, '[data-ask-send]')
      await page.waitForSelector('[data-ask-sent], [data-conduct-sign], [data-ask-error]', { timeout: 15_000 })
      const sent = await page.$('[data-ask-sent]')
      check(Boolean(sent), 'two taps and a line: the request is sent, and the screen says they are in once the club approves', await page.$eval('[data-ask-form]', (e) => e.innerText).catch(() => 'no form'))
      await shot(page, `04-asked-${scheme}`)
      const state = await page.$eval(`[data-club="${demo.slug}"]`, (e) => e.innerText)
      check(/Waiting for the club/i.test(state), 'the card now says it is waiting')
      await page.goto(`${BASE}/join/start`, { waitUntil: 'networkidle2' })
      await page.waitForSelector('[data-waiting-row]', { timeout: 15_000 }).catch(() => {})
      check(Boolean(await page.$('[data-waiting-row="pending"]')), 'the first screen says what they are waiting on')
      await shot(page, `05-waiting-${scheme}`)
    } else {
      await tap(page, `[data-club="${demo.slug}"] [data-club-ask]`).catch(() => {})
      await wait(400)
      await shot(page, `03-ask-to-join-${scheme}`)
    }

    await page.goto(`${BASE}/join/follow`, { waitUntil: 'networkidle2' })
    await page.type('[data-follow-input]', 'Demo')
    await page.waitForSelector('[data-follow-results], [data-follow-empty]', { timeout: 15_000 })
    await shot(page, `06-follow-a-team-${scheme}`)
    if (scheme === 'light') check(Boolean(await page.$('[data-follow-team]')), 'Just follow a team lists teams to follow')
    await page.browserContext().close()
  }

  // Signed out: the same screen works, and two of the three need no account.
  {
    const page = await open(null)
    await page.goto(`${BASE}/join/start`, { waitUntil: 'networkidle2' })
    await page.waitForSelector('[data-three-ways]')
    const ways = await page.$$eval('[data-way]', (els) => els.map((e) => e.getAttribute('href')))
    check(ways[0] === '/join' && ways[2] === '/join/follow', 'signed out: the code and Follow need no account')
    check(/^\/signup\?next=/.test(ways[1] ?? ''), 'and Find my club goes through Create account and straight back')
    await page.goto(`${BASE}/join/follow`, { waitUntil: 'networkidle2' })
    await page.type('[data-follow-input]', 'Demo')
    await page.waitForSelector('[data-follow-team]', { timeout: 15_000 }).catch(() => {})
    const cookies = await page.cookies()
    check(!cookies.some((c) => /auth-token/.test(c.name)), 'following a team sets no session')
    await page.browserContext().close()
  }

  // The code under the QR, for the coach.
  for (const scheme of ['light', 'dark']) {
    const page = await open(sessionCookie(owner.session), scheme, DEMO_ACADEMY)
    await page.goto(`${BASE}/admin/teams/${U8}`, { waitUntil: 'networkidle2' })
    const qr = await page.evaluateHandle(() => [...document.querySelectorAll('button')].find((b) => /QR code/i.test(b.textContent ?? '')))
    if (qr.asElement()) {
      await qr.asElement().evaluate((e) => { e.scrollIntoView({ block: 'center' }); e.click() })
      await page.waitForSelector('[data-qr-code]', { timeout: 10_000 }).catch(() => {})
      const under = await page.$eval('[data-qr-code]', (e) => ({ code: e.textContent.trim(), below: e.getBoundingClientRect().top > (e.parentElement.querySelector('svg')?.getBoundingClientRect().bottom ?? 1e9) - 1, words: e.parentElement.innerText })).catch(() => null)
      if (scheme === 'light') {
        check(under && /^[ABCDEFGHJKMNPQRSTVWXYZ23456789]{6}$/.test(under.code) && under.below, `the six characters are printed under the QR (${under?.code})`)
        check(under && /expires with the link/i.test(under.words), 'with the sentence that it expires with the link')
      }
      await page.$eval('[data-qr-code]', (e) => e.scrollIntoView({ block: 'center' })).catch(() => {})
      await page.screenshot({ path: `${SHOTS}/07-code-under-qr-${scheme}.png` })
    } else if (scheme === 'light') bad('the squad\'s page shows no QR button for its join link')
    await page.browserContext().close()
  }

  // Home: one quiet line for a family, nothing for the people who run things.
  {
    const parent = await signInBoth(admin, PARENT_EMAIL)
    const coach = await signInBoth(admin, COACH_EMAIL)
    for (const scheme of ['light', 'dark']) {
      const page = await open(sessionCookie(parent.session), scheme, DEMO_ACADEMY)
      await page.goto(`${BASE}/`, { waitUntil: 'networkidle2' })
      await page.waitForSelector('[data-simple-home]', { timeout: 30_000 })
      const add = await page.$eval('[data-home-add]', (e) => ({ text: e.innerText, href: e.getAttribute('href'), h: e.parentElement.getBoundingClientRect().height })).catch(() => null)
      if (scheme === 'light') {
        check(add?.text === 'Add a club or team' && add.href === '/join/start', 'a parent\'s Home has "Add a club or team"')
        check(add && add.h <= 64, `as one quiet line (${Math.round(add?.h ?? 0)}px)`)
        const last = await page.evaluate(() => {
          const add = document.querySelector('[data-home-add]').getBoundingClientRect().top
          const blocks = [...document.querySelectorAll('[data-simple-home] [data-block], [data-simple-home] .card')].map((b) => b.getBoundingClientRect().bottom)
          return blocks.every((b) => b <= add + 1)
        })
        check(last, 'below every block, so no block moved')
      }
      await page.$eval('[data-home-add]', (e) => e.scrollIntoView({ block: 'end' })).catch(() => {})
      await page.screenshot({ path: `${SHOTS}/08-home-add-${scheme}.png` })
      if (scheme === 'light') {
        await tap(page, '[data-home-add]')
        await page.waitForSelector('[data-three-ways]', { timeout: 30_000 })
        // The title follows once the page has asked whether this person is already in a club.
        await page.waitForSelector('[data-back-home]', { timeout: 15_000 }).catch(() => {})
        const h1 = await page.$eval('[data-three-ways] h1', (e) => e.innerText)
        check(/add a club or team/i.test(h1) && Boolean(await page.$('[data-back-home]')), 'one tap to the three choices, titled for somebody who already has a club, with the way back')
        await shot(page, '09-add-from-home-light')
      }
      await page.browserContext().close()
    }
    for (const [who, s] of [['the owner', owner.session], ['a coach', coach.session]]) {
      const page = await open(sessionCookie(s), 'light', DEMO_ACADEMY)
      await page.goto(`${BASE}/`, { waitUntil: 'networkidle2' })
      await page.waitForSelector('[data-simple-home]', { timeout: 30_000 })
      const persona = await page.$eval('[data-simple-home]', (e) => e.dataset.simpleHome)
      check(persona === 'parent' || !(await page.$('[data-home-add]')), `${who}'s Home (${persona}) is untouched`)
      await page.browserContext().close()
    }
  }
} catch (e) {
  bad(`stopped: ${e.stack ?? e.message}`)
} finally {
  if (browser) await browser.close().catch(() => {})
  await tidy()
  const left = await Promise.all([
    admin.from('join_links').select('id', { count: 'exact', head: true }).eq('label', LABEL),
    admin.from('players').select('id', { count: 'exact', head: true }).eq('full_name', KID),
    admin.from('security_attempts').select('id', { count: 'exact', head: true }).in('key_hash', [keyHash(IP_GUESSER), keyHash(IP_OTHER)]),
  ])
  const { data: nowExtras } = await admin.from('academy_extras').select('academy_id').in('academy_id', [DEMO_ACADEMY, RAVENS]).eq('feature', 'find_a_club')
  head('Tidy')
  check(left.every((r) => (r.count ?? 0) === 0), 'no link, child or counted try of this suite is left')
  check((nowExtras ?? []).length === (hadExtras ?? []).length, 'the Find a club switch is as it was found')
  check((await accountId(admin, ASKER).catch(() => null)) == null && (await accountId(admin, LINKER).catch(() => null)) == null, 'the two accounts are gone')
}
