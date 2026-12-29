// Run: BASE_URL=http://localhost:3101 node --env-file=.env.local scripts/test-hiro-05-notice-nudge.mjs
//   (needs the app running)
//
// hiro item 5 (docs/HIRO_BUILD.md): "Notices with 'Seen by' and one-tap nudge
// work for club → families and league → clubs."  Switch: `notice_nudge` (the
// organiser's), off by default. Migration 0352.
//
//   1. switch off — the league's notice shows "Seen by N of M" as before and
//      nothing else; the database lists no club and nudges nobody;
//   2. switch on — per notice: how many entered CLUBS have opened it and which
//      have not, by club name, never by person; one tap nudges those clubs'
//      heads once a day in words that are not the notice's;
//   3. a club that has opened it is never nudged;
//   4. a club, a parent and a stranger see none of it;
//   5. club → families, which was already level: Seen by and re-ping are
//      still there (the functions answer; nothing is sent by this suite);
//   6. the league's phone at 375px, light and dark (.shots/hiro/05-*.png).
//
// The suite's own tagged competition in the Demo Premier League with ONE club
// entered — the second demo club — so no notice and no nudge of the suite's
// reaches the Demo Academy (which has a real person among its owners). It
// refuses to run if a real person would be among the people told.
import { hiroSuite, DEMO_ACADEMY, DEMO_LEAGUE, RAVENS, sleep } from './_hiro-suite.mjs'

const KEY = 'notice_nudge'
const TAG = 'ZZ-hiro05'
const REAL_PERSON = '00000000-0000-0000-0000-0000000000a1'
const s = await hiroSuite({ item: '05', switches: [KEY], people: ['organiser', 'ravens', 'parent', 'owner'] })
const { admin, stranger, check, head, who, sessionCookie, setSwitch, phone, has, words, fits, tap, shots } = s
const { organiser, ravens, parent, owner } = who

async function tidy() {
  const { data: comps } = await admin.from('competitions').select('id').eq('organiser_id', DEMO_LEAGUE).like('name', `${TAG}%`)
  for (const c of comps ?? []) {
    await admin.from('notification_queue').delete().eq('payload->>competition_id', c.id)
    const { data: chans } = await admin.from('channels').select('id').eq('competition_id', c.id)
    for (const ch of chans ?? []) {
      await admin.from('notification_queue').delete().eq('payload->>channel_id', ch.id)
      await admin.from('notice_reads').delete().eq('channel_id', ch.id)
      await admin.from('messages').delete().eq('channel_id', ch.id)
    }
    await admin.from('competition_clubs').delete().eq('competition_id', c.id)
    await admin.from('competitions').delete().eq('id', c.id)
  }
}
await tidy()

try {
  // Nobody real may be told anything by this suite: the league's own people and the one club's.
  const { data: real } = await admin.from('academy_members').select('academy_id').eq('profile_id', REAL_PERSON).in('academy_id', [DEMO_LEAGUE, RAVENS])
  const { data: realRole } = await admin.from('league_roles').select('academy_id').eq('profile_id', REAL_PERSON).eq('academy_id', DEMO_LEAGUE)
  if ((real ?? []).length > 0 || (realRole ?? []).length > 0) {
    console.log('  a real person is in the Demo Premier League or the second demo club today — not running, so nothing reaches them')
    process.exit(2)
  }

  await setSwitch(KEY, false, DEMO_LEAGUE)
  const { data: comp, error: cErr } = await admin.from('competitions').insert({ organiser_id: DEMO_LEAGUE, name: `${TAG} Cup`, type: 'season', season: '2099', status: 'active', mode: 'managed', visibility: 'participants', created_by: organiser.session.user.id }).select('id').single()
  if (cErr) throw new Error(`competition: ${cErr.message}`)
  const { error: ccErr } = await admin.from('competition_clubs').insert({ competition_id: comp.id, academy_id: RAVENS, status: 'active' })
  if (ccErr) throw new Error(`club: ${ccErr.message}`)
  const { data: chan } = await admin.from('channels').select('id').eq('competition_id', comp.id).eq('type', 'notices').maybeSingle()
  if (!chan) throw new Error('the competition has no notices channel')
  const WORDS = `${TAG} grounds are closed this Saturday`
  const { data: msg, error: mErr } = await admin.from('messages').insert({ academy_id: DEMO_LEAGUE, channel_id: chan.id, sender_id: organiser.session.user.id, body: WORDS, audience: 'club_staff' }).select('id').single()
  if (mErr) throw new Error(`notice: ${mErr.message}`)
  await admin.from('notice_reads').delete().eq('channel_id', chan.id).neq('profile_id', organiser.session.user.id)
  const seen = async (c = organiser.client) => (await c.rpc('notice_clubs_seen', { p_channel: chan.id, p_message_ids: [msg.id] })).data
  const nudge = (c = organiser.client) => c.rpc('nudge_notice_clubs', { p_message: msg.id })
  const queued = async () => (await admin.from('notification_queue').select('profile_id, academy_id, kind, title, body, url').eq('payload->>notice_message_id', msg.id)).data ?? []
  const { data: ravensClub } = await admin.from('academies').select('name').eq('id', RAVENS).single()
  const { data: heads } = await admin.from('academy_members').select('profile_id').eq('academy_id', RAVENS).eq('status', 'active').in('role', ['owner', 'admin'])

  // ============================================================ 1. switch off
  head('1. Switch off: Seen by as before, and nothing else')
  {
    check(JSON.stringify(await seen()) === '[]', 'the database lists no club')
    check((await nudge()).error?.code === '42501', 'and nudges nobody')
    const reach = (await organiser.client.rpc('notices_reach', { p_channel: chan.id, p_message_ids: [msg.id] })).data
    check(reach?.[0]?.total >= 1, `"Seen by ${reach?.[0]?.seen} of ${reach?.[0]?.total}" still answers for the league (0213)`)
    const o = await phone(sessionCookie(organiser), { org: DEMO_LEAGUE })
    await o.go(`/chat/${chan.id}`, '[data-notice-reach]')
    check((await has(o.page, '[data-notice-reach]')) && !(await has(o.page, '[data-notice-clubs]')), 'the notice shows "Seen by" and no clubs line')
    await o.context.close()
  }

  // ============================================================ 2. switch on
  head('2. Switch on: which clubs have opened it, and one tap to nudge the rest')
  await setSwitch(KEY, true, DEMO_LEAGUE)
  {
    const a = (await seen())?.[0]
    check(a?.seen === 0 && a.total === 1 && a.waiting?.[0] === ravensClub.name && a.nudged_today === false, `0 of 1 clubs have opened it; not yet: ${a?.waiting?.join(', ')}`, JSON.stringify(a))
    check(!/profile|@|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}.*[0-9a-f]{8}-/.test(JSON.stringify(a?.waiting)), 'clubs are named; no person is')
    const n1 = await nudge()
    check(n1.error == null && n1.data.clubs === 1 && n1.data.people === heads.length && heads.length >= 1, `one tap: ${n1.data?.clubs} club nudged (${n1.data?.people} of its heads)`, n1.error?.message ?? JSON.stringify(n1.data))
    const q = await queued()
    check(q.length === heads.length && q.every((r) => r.kind === 'announcement_repeat' && r.academy_id === RAVENS && heads.some((h) => h.profile_id === r.profile_id) && r.url === `/chat/${chan.id}`), 'a line in the app for each head of that club, opening the notices')
    check(q.every((r) => !`${r.title} ${r.body}`.includes('grounds are closed') && /a notice is waiting/.test(r.title)), 'in words that are not the notice’s (a club-staff notice is not for a lock screen)', q[0] ? `${q[0].title} — ${q[0].body}` : '')
    check(q.every((r) => ![DEMO_ACADEMY].includes(r.academy_id) && r.profile_id !== REAL_PERSON), 'nobody outside the one club entered is told')
    const n2 = await nudge()
    check(n2.data?.clubs === 0 && n2.data.already_today === 1 && (await queued()).length === heads.length, 'a second tap the same day nudges nobody again')
    check((await seen())?.[0]?.nudged_today === true, 'and the notice says it was nudged today')
  }

  // ============================================================ 3. a club that has opened it
  head('3. A club that has opened it is not nudged')
  {
    await admin.from('notice_nudges').delete().eq('message_id', msg.id)
    await admin.from('notification_queue').delete().eq('payload->>notice_message_id', msg.id)
    const { error } = await ravens.client.rpc('mark_channel_read', { p_channel: chan.id })
    check(error == null, 'the club’s owner opens the notices', error?.message)
    const a = (await seen())?.[0]
    check(a?.seen === 1 && a.waiting.length === 0, '1 of 1 clubs have opened it', JSON.stringify(a))
    const n = await nudge()
    check(n.data?.clubs === 0 && n.data.people === 0 && (await queued()).length === 0, 'and the nudge has nobody to go to')
  }

  // ============================================================ 4. who sees none of it
  head('4. A club, a parent and a stranger')
  {
    for (const [name, c] of [['an entered club', ravens], ['a parent', parent], ['another club’s owner', owner]]) {
      check(JSON.stringify(await seen(c.client)) === '[]', `${name} is told nothing about which clubs have opened it`)
      check((await nudge(c.client)).error?.code === '42501', `${name} can nudge nobody`)
    }
    check((await stranger.rpc('notice_clubs_seen', { p_channel: chan.id, p_message_ids: [msg.id] })).error != null && (await stranger.rpc('nudge_notice_clubs', { p_message: msg.id })).error != null, 'a stranger can call neither')
    check((await organiser.client.from('notice_nudges').select('message_id').limit(1)).error != null, 'the nudge log is read by no browser, the league’s included')
  }

  // ============================================================ 5. club → families
  head('5. Club → families: already level, still there')
  {
    const sent = await owner.client.rpc('club_messages_sent', { p_academy: DEMO_ACADEMY })
    check(sent.error == null, 'a club’s own messages still answer with their Seen by counts (0243) — its re-ping is one tap on the same screen')
    const o = await phone(sessionCookie(owner))
    await o.go('/admin/message', 'body')
    check(/Message|everyone/i.test(await words(o.page)), 'the club’s Message screen opens')
    await o.context.close()
  }

  // ============================================================ 6. the league's phone
  head('6. The league’s phone at 375px')
  {
    await admin.from('notice_nudges').delete().eq('message_id', msg.id)
    await admin.from('notice_reads').delete().eq('channel_id', chan.id).neq('profile_id', organiser.session.user.id)
    const o = await phone(sessionCookie(organiser), { org: DEMO_LEAGUE })
    await o.go(`/chat/${chan.id}`, '[data-notice-clubs]')
    const t = await words(o.page, '[data-notice-clubs]')
    check(/Opened by 0 of 1 club/.test(t) && t.includes(ravensClub.name), 'under the notice: "Opened by 0 of 1 club", and which club has not', t)
    check(await fits(o.page), 'it fits a 375px phone')
    await shots(o.page, 'notice')
    await tap(o.page, '[data-notice-nudge]')
    await o.page.waitForSelector('[data-notice-nudged]', { timeout: 15000 }).catch(() => null)
    check(/Nudged 1 club/.test(await words(o.page, '[data-notice-nudged]')), 'one tap: "Nudged 1 club" — two taps from the Chat tab (the notices, Nudge)')
    check((await queued()).length === heads.length, 'and that club’s heads have their line')
    await shots(o.page, 'nudged')
    await setSwitch(KEY, false, DEMO_LEAGUE)
    await o.go('/more/features', 'body')
    check(/Nudge clubs on notices/i.test(await words(o.page)), 'More → Add features offers the league "Nudge clubs on notices"')
    await shots(o.page, 'add-features')
    await o.go(`/chat/${chan.id}`, '[data-notice-reach]')
    await sleep(800)
    check(!(await has(o.page, '[data-notice-clubs]')), 'switched off again: the line is gone')
    await o.context.close()
  }
} catch (e) {
  s.bad(`the suite stopped: ${e.stack ?? e.message}`)
} finally {
  await s.finish()
  await tidy()
  await s.restoreSwitches()
  const { count: left } = await admin.from('competitions').select('id', { count: 'exact', head: true }).eq('organiser_id', DEMO_LEAGUE).like('name', `${TAG}%`)
  check(left === 0, 'nothing of the suite’s is left in the demo')
}
s.verdict()
