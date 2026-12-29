// Run: BASE_URL=http://localhost:3101 node --env-file=.env.local scripts/test-hiro-06-member-record.mjs
//   (needs the app running)
//
// hiro item 6 (docs/HIRO_BUILD.md): "Unified member record: registering once
// sets up parents, family link, team, team chat and availability on every
// path (registration, offer, join link, claim, import)."  No switch and no
// screen of its own: what each path WRITES. Migration 0355.
//
// The rule now lives on the three tables a path can write, so the suite makes
// each path's rows in the order that path makes them and asks the same five
// questions of the result — is the adult a member, linked to the child, in
// the squad, in its chat, and shown the squad's sessions to answer:
//
//   1. a join link or a registration (member, then child and link);
//   2. an accepted offer (the link exists, the adult is not a member yet, the
//      squad comes last) — the gap of 20 Dec;
//   3. an adult who becomes a member after the child was placed;
//   4. somebody the club removed is not put back;
//   5. an import: the parents on the file's lines — linked at once where an
//      account has proved the address, waiting otherwise, and linked the
//      moment that address signs up (the claim); a mobile links nobody; a
//      coach cannot import parents;
//   6. `member_record_gaps` finds nothing missing for any of them;
//   7. the roster import screen: the tick, for the people who may (375px);
//   8. 0607 (Joey, 30 Dec): a link taken away takes what it made — the squad
//      place, the club membership and every chat seat — unless another link
//      keeps it or the person is there in their own right; and linking again
//      settles them again.
//
// Demo Academy: one tagged squad with its own session, tagged children and
// throwaway demo accounts, all removed.
import { hiroSuite, DEMO_ACADEMY, sleep } from './_hiro-suite.mjs'
import { createAccount, deleteAccount, accountId } from './_account.mjs'

const TAG = 'ZZ-hiro06'
const MAIL = (n) => `zz.hiro06.${n}@squadroom-demo.test`
const PEOPLE = ['link', 'offer', 'later', 'removed', 'filed', 'claims', 'unlink', 'two', 'code', 'staff']
const s = await hiroSuite({ item: '06', switches: ['imports'], people: ['owner', 'coach', 'parent', 'ravens'] })
const { BASE, admin, stranger, check, head, who, sessionCookie, clientOf, setSwitch, phone, has, words, fits, tap, shots } = s
const { owner, coach, parent, ravens } = who

async function tidy() {
  const ids = []
  for (const n of PEOPLE) { const id = await accountId(admin, MAIL(n)).catch(() => null); if (id) ids.push(id) }
  const { data: teams } = await admin.from('teams').select('id').eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  const teamIds = (teams ?? []).map((t) => t.id)
  const { data: kids } = await admin.from('players').select('id').eq('academy_id', DEMO_ACADEMY).like('full_name', `${TAG}%`)
  const kidIds = (kids ?? []).map((k) => k.id)
  if (kidIds.length) {
    await admin.from('event_rsvps').delete().in('player_id', kidIds)
    await admin.from('family_invites').delete().in('player_id', kidIds)
    await admin.from('player_guardians').delete().in('player_id', kidIds)
    await admin.from('squad_numbers').delete().in('player_id', kidIds)
    await admin.from('players').update({ team_id: null }).in('id', kidIds)
  }
  await admin.from('family_invites').delete().eq('academy_id', DEMO_ACADEMY).like('email', 'zz.hiro06.%')
  if (teamIds.length) {
    await admin.from('events').delete().in('team_id', teamIds)
    await admin.from('team_members').delete().in('team_id', teamIds)
    await admin.from('teams').delete().in('id', teamIds)
  }
  if (kidIds.length) await admin.from('players').delete().in('id', kidIds)
  await admin.from('import_batches').delete().eq('academy_id', DEMO_ACADEMY).like('file_name', `${TAG}%`)
  for (const id of ids) {
    await admin.from('club_roles').delete().eq('profile_id', id).eq('academy_id', DEMO_ACADEMY)
    await admin.from('notification_queue').delete().eq('profile_id', id)
    await admin.from('team_members').delete().eq('profile_id', id)
    await admin.from('academy_members').delete().eq('profile_id', id)
  }
  for (const n of PEOPLE) await deleteAccount(admin, MAIL(n)).catch(() => {})
}
await tidy()

try {
  const person = async (n, mobile) => {
    const a = await createAccount(BASE, { first: TAG, last: n, email: MAIL(n), mobile })
    return { id: await accountId(admin, MAIL(n)), ...clientOf(a.cookies), cookies: a.browserCookies }
  }
  const { data: team, error: tErr } = await admin.from('teams').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} U9`, age_group: 'U9', season: '2099', status: 'active' }).select('id').single()
  if (tErr) throw new Error(`team: ${tErr.message}`)
  const { data: session, error: eErr } = await admin.from('events').insert({ academy_id: DEMO_ACADEMY, team_id: team.id, type: 'training', title: `${TAG} training`, starts_at: new Date(Date.now() + 5 * 864e5).toISOString(), created_by: owner.session.user.id }).select('id').single()
  if (eErr) throw new Error(`event: ${eErr.message}`)
  const born = `${new Date().getFullYear() - 9}-03-03`
  const kid = async (name, teamId = null) => {
    const { data, error } = await admin.from('players').insert({ academy_id: DEMO_ACADEMY, full_name: `${TAG} ${name}`, dob: born, team_id: teamId }).select('id').single()
    if (error) throw new Error(`player ${name}: ${error.message}`)
    return data.id
  }
  const member = (id, status = 'active') => admin.from('academy_members').insert({ academy_id: DEMO_ACADEMY, profile_id: id, role: 'parent', status })
  const link = (playerId, profileId) => admin.from('player_guardians').insert({ academy_id: DEMO_ACADEMY, player_id: playerId, profile_id: profileId, relationship: 'parent' })
  /** The five questions, asked of one adult and one child. */
  const record = async (p, playerId) => {
    const { data: am } = await admin.from('academy_members').select('status, role').eq('academy_id', DEMO_ACADEMY).eq('profile_id', p.id).maybeSingle()
    const { data: pg } = await admin.from('player_guardians').select('id').eq('player_id', playerId).eq('profile_id', p.id).maybeSingle()
    const { data: tm } = await admin.from('team_members').select('role').eq('team_id', team.id).eq('profile_id', p.id).maybeSingle()
    const { data: chans } = await admin.from('channels').select('id').eq('team_id', team.id)
    const { count: chat } = await admin.from('channel_members').select('id', { count: 'exact', head: true }).eq('profile_id', p.id).in('channel_id', (chans ?? []).map((c) => c.id))
    const training = (await p.client.rpc('my_training', { p_academy: DEMO_ACADEMY })).data
    return { member: am?.status === 'active', linked: Boolean(pg), squad: Boolean(tm), chat: (chat ?? 0) >= 1, toAnswer: Boolean(training?.events?.[session.id]) }
  }
  const whole = (r) => r.member && r.linked && r.squad && r.chat && r.toAnswer

  // ============================================================ 1. a join link or a registration
  head('1. A join link or a registration: the adult, then the child and the link')
  {
    const p = await person('link', '0400 906 001')
    await member(p.id)
    const k = await kid('Ada', team.id)
    await link(k, p.id)
    const r = await record(p, k)
    check(whole(r), 'the parent is a member, linked to the child, in the squad, in its chat, and shown the squad’s session to answer', JSON.stringify(r))
    const all = await p.client.rpc('answer_all_training', { p_player: k })
    check(all.error == null && (all.data?.count ?? 0) >= 1, `availability is the family’s to give — one tap answers ${all.data?.count} coming session (0304); nothing was answered for them`, all.error?.message)
  }

  // ============================================================ 2. an accepted offer
  head('2. An accepted offer: linked first, a member of nothing, the squad last')
  {
    const p = await person('offer', '0400 906 002')
    const k = await kid('Ben')
    await link(k, p.id)
    const before = await record(p, k)
    check(before.member && before.linked && !before.squad, 'linking a parent to a child makes them a member of the club (a parent, nothing more)')
    const { data: am } = await admin.from('academy_members').select('role, roles').eq('academy_id', DEMO_ACADEMY).eq('profile_id', p.id).single()
    check(am.role === 'parent' && JSON.stringify(am.roles) === '["parent"]', 'with the parent’s hat only', JSON.stringify(am))
    await admin.from('players').update({ team_id: team.id }).eq('id', k)      // what accepting the offer writes
    const r = await record(p, k)
    check(whole(r), 'placing the child then puts the family in the squad and its chat, with the sessions to answer — the gap an offer used to leave', JSON.stringify(r))
  }

  // ============================================================ 3. a member afterwards
  head('3. An adult who becomes a member after the child was placed')
  {
    const p = await person('later', '0400 906 003')
    const k = await kid('Cy', team.id)
    await admin.from('academy_members').insert({ academy_id: DEMO_ACADEMY, profile_id: p.id, role: 'parent', status: 'invited' })
    await link(k, p.id)
    const before = await record(p, k)
    check(!before.member && !before.squad, 'while only invited they are in nothing')
    await admin.from('academy_members').update({ status: 'active' }).eq('academy_id', DEMO_ACADEMY).eq('profile_id', p.id)
    const r = await record(p, k)
    check(whole(r), 'becoming a member brings their child’s squad and chat with it', JSON.stringify(r))
  }

  // ============================================================ 4. removed stays removed
  head('4. Somebody the club removed is not put back')
  {
    const p = await person('removed', '0400 906 004')
    await member(p.id, 'removed')
    const k = await kid('Dee')
    await link(k, p.id)
    await admin.from('players').update({ team_id: team.id }).eq('id', k)
    const r = await record(p, k)
    check(!r.member && !r.squad && !r.chat, 'a removed adult stays out of the club, the squad and the chat, whatever is linked or placed', JSON.stringify(r))
  }

  // ============================================================ 5. an import
  head('5. An import: the parents on the file’s lines')
  {
    const filed = await person('filed', '0400 906 005')       // already has an account, has proved the address
    const { data: batch, error: bErr } = await owner.client.rpc('start_import_batch', { p_academy: DEMO_ACADEMY, p_kind: 'players', p_file: `${TAG} roster.csv` })
    if (bErr) throw new Error(`batch: ${bErr.message}`)
    const rows = [
      { full_name: `${TAG} Eli`, dob: born, guardian_email: MAIL('filed').toUpperCase(), guardian_name: `${TAG} filed` },
      { full_name: `${TAG} Fay`, dob: born, guardian_email: MAIL('claims'), guardian_name: `${TAG} claims`, guardian_phone: '0400 906 006' },
      { full_name: `${TAG} Gus`, dob: born, guardian_phone: '0400 906 005' },                       // a mobile only: the filed parent's own number
      { full_name: `${TAG} Hal`, dob: born, guardian_email: 'not-an-address' },
    ]
    const imp = await owner.client.rpc('import_players', { p_academy: DEMO_ACADEMY, p_team: team.id, p_rows: rows, p_batch: batch })
    check(imp.error == null && imp.data.created === 4, 'the roster is imported: four players', imp.error?.message ?? JSON.stringify(imp.data))
    check((await coach.client.rpc('import_guardians', { p_academy: DEMO_ACADEMY, p_rows: rows, p_batch: batch })).error?.code === '42501', 'a coach may import a roster but not its parents (owners, admins and the Registrar only)')
    const g = await owner.client.rpc('import_guardians', { p_academy: DEMO_ACADEMY, p_rows: rows, p_batch: batch })
    const { data: au } = await admin.auth.admin.getUserById(filed.id)
    console.log(`    (the filed parent's sign-in: ${au?.user?.email}, confirmed ${Boolean(au?.user?.email_confirmed_at)})`)
    check(g.error == null && g.data.linked === 1 && g.data.waiting === 1 && g.data.skipped.length === 1 && /email address/.test(g.data.skipped[0].why), 'the parents: 1 linked now, 1 waiting, 1 line refused with the reason, and the line with only a mobile left alone', g.error?.message ?? JSON.stringify(g.data))
    const { data: kids } = await admin.from('players').select('id, full_name').eq('academy_id', DEMO_ACADEMY).like('full_name', `${TAG}%`)
    const id = (n) => kids.find((k) => k.full_name === `${TAG} ${n}`)?.id
    check(whole(await record(filed, id('Eli'))), 'a parent whose account had already proved that address is whole at once: member, link, squad, chat, sessions')
    const { count: gus } = await admin.from('player_guardians').select('id', { count: 'exact', head: true }).eq('player_id', id('Gus'))
    check(gus === 0, 'a mobile number links nobody — not even the parent whose number it is')
    const { count: fay } = await admin.from('player_guardians').select('id', { count: 'exact', head: true }).eq('player_id', id('Fay'))
    check(fay === 0, 'an address nobody has proved links nobody yet')
    check((await owner.client.from('family_invites').select('id').limit(1)).error != null, 'the waiting lines are read by no browser, the owner’s included')
    const again = await owner.client.rpc('import_guardians', { p_academy: DEMO_ACADEMY, p_rows: rows, p_batch: batch })
    check(again.data?.linked === 0 && again.data.waiting === 0 && again.data.already === 2, 'the same file again adds nothing')
    const { count: queued } = await admin.from('notification_queue').select('id', { count: 'exact', head: true }).eq('profile_id', filed.id)
    check(queued === 0, 'and nothing was sent to anybody about it')

    // The claim: that address signs up, proves itself by its code, and is linked with no approval.
    const claims = await person('claims', '0400 906 006')
    check(whole(await record(claims, id('Fay'))), 'the moment that address makes an account and proves itself, the family is whole: member, link, squad, chat, sessions')
    const { data: inv } = await admin.from('family_invites').select('linked_profile, linked_at').eq('player_id', id('Fay')).single()
    check(inv.linked_profile === claims.id && inv.linked_at != null, 'and the waiting line is marked done')
  }

  // ============================================================ 6. the check
  head('6. Whose record is not whole')
  {
    const gaps = (await owner.client.rpc('member_record_gaps', { p_academy: DEMO_ACADEMY })).data
    const mine = (gaps?.gaps ?? []).filter((x) => x.name.startsWith(TAG))
    const names = mine.map((x) => `${x.name.replace(`${TAG} `, '')}: ${x.missing.join('+')}`).sort().join(' · ')
    check(names === 'Dee: not_a_member · Gus: no_family · Hal: no_family', `only the three that should be: ${names}`)
    check((await parent.client.rpc('member_record_gaps', { p_academy: DEMO_ACADEMY })).data === null && (await ravens.client.rpc('member_record_gaps', { p_academy: DEMO_ACADEMY })).data === null, 'a parent and another club are told nothing')
    check((await stranger.rpc('member_record_gaps', { p_academy: DEMO_ACADEMY })).error != null && (await stranger.rpc('import_guardians', { p_academy: DEMO_ACADEMY, p_rows: [] })).error != null, 'a stranger can call neither')
  }

  // ============================================================ 7. the screen
  head('7. The roster import at 375px')
  {
    await setSwitch('imports', true)
    const o = await phone(sessionCookie(owner))
    await o.go('/admin/import/players', '[data-import-file], input[type="file"]')
    await sleep(800)
    check(await has(o.page, '[data-import-parents-tick]'), 'the owner is offered "Link parents by their email address", unticked')
    check((await o.page.$eval('[data-import-parents-tick]', (i) => i.checked)) === false, 'off unless ticked: an import without it is exactly the import it was')
    check(/prove that address/i.test(await words(o.page, '[data-import-parents]')) && /Nobody is linked by a mobile number/i.test(await words(o.page, '[data-import-parents]')), 'and it says how a parent is linked, and how nobody is')
    check(await fits(o.page), 'it fits a 375px phone')
    await shots(o.page, 'import-parents')
    await tap(o.page, '[data-import-parents-tick]')
    await sleep(300)
    await shots(o.page, 'import-parents-ticked')
    await o.context.close()
    const c = await phone(sessionCookie(coach))
    await c.go('/admin/import/players', 'input[type="file"]')
    await sleep(800)
    check(!(await has(c.page, '[data-import-parents]')), 'a coach is not offered it')
    await c.context.close()
  }

  // ============================================================ 8. a link taken away (0607)
  head('8. A link taken away takes what it made (0607)')
  {
    const { data: second, error: sErr } = await admin.from('teams').insert({ academy_id: DEMO_ACADEMY, name: `${TAG} U10`, age_group: 'U10', season: '2099', status: 'active' }).select('id').single()
    if (sErr) throw new Error(`second team: ${sErr.message}`)
    const unlink = (playerId, profileId) => admin.from('player_guardians').delete().eq('player_id', playerId).eq('profile_id', profileId)
    /** What is left of one adult in the club: the membership row, the squad places, the chat seats. */
    const left = async (p) => {
      const { data: am } = await admin.from('academy_members').select('status, via_family').eq('academy_id', DEMO_ACADEMY).eq('profile_id', p.id).maybeSingle()
      const { data: tms } = await admin.from('team_members').select('team_id, via_family').eq('academy_id', DEMO_ACADEMY).eq('profile_id', p.id)
      const { count: seats } = await admin.from('channel_members').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).eq('profile_id', p.id)
      return { member: am?.status ?? null, marked: am?.via_family ?? null, squads: (tms ?? []).map((t) => t.team_id), squadMarked: (tms ?? []).every((t) => t.via_family), seats: seats ?? 0 }
    }

    // link → member; unlink → gone, chat seats and all; link again → settled again.
    const a = await person('unlink', '0400 906 011')
    const k1 = await kid('Ivy', team.id)
    await link(k1, a.id)
    let st = await left(a)
    check(st.member === 'active' && st.marked === true && st.squads.includes(team.id) && st.squadMarked && st.seats >= 1, `link → a member, in the squad, ${st.seats} chat seats — and the rows know a link made them`, JSON.stringify(st))
    await unlink(k1, a.id)
    st = await left(a)
    check(st.member === null && st.squads.length === 0 && st.seats === 0, 'unlink → gone: no membership, no squad place, no chat seat', JSON.stringify(st))
    await link(k1, a.id)
    st = await left(a)
    check(st.member === 'active' && st.squads.includes(team.id) && st.seats >= 1 && whole(await record(a, k1)), 'link again → settled again (no "removed" row was left in the way)', JSON.stringify(st))

    // the child moves squad: the old squad's place goes with them, the club stays.
    await admin.from('players').update({ team_id: second.id }).eq('id', k1)
    st = await left(a)
    check(st.member === 'active' && st.squads.length === 1 && st.squads[0] === second.id, 'the child moves squad → the family is in the new squad and out of the old one; still a member', JSON.stringify(st))
    await admin.from('players').update({ team_id: team.id }).eq('id', k1)

    // two children: unlinking one changes nothing; the last one takes it all.
    const b = await person('two', '0400 906 012')
    const k2 = await kid('Jay', team.id)
    const k3 = await kid('Kit', team.id)
    await link(k2, b.id); await link(k3, b.id)
    await unlink(k2, b.id)
    st = await left(b)
    check(st.member === 'active' && st.squads.includes(team.id) && st.seats >= 1, 'two children, one unlinked → stays (the other link keeps it)', JSON.stringify(st))
    await unlink(k3, b.id)
    st = await left(b)
    check(st.member === null && st.squads.length === 0 && st.seats === 0, 'the last one unlinked → gone')

    // joined another way, then linked, then unlinked → the membership is theirs and stays.
    const c = await person('code', '0400 906 013')
    await member(c.id)                                             // as an approved join writes it
    const k4 = await kid('Lux', team.id)
    await link(k4, c.id)
    await admin.rpc('claim_membership', { p_academy: DEMO_ACADEMY, p_profile: c.id, p_team: team.id })   // as the approve route's joinTeam does
    await unlink(k4, c.id)
    st = await left(c)
    check(st.member === 'active' && st.marked === false && st.squads.includes(team.id) && st.seats >= 1, 'joined by code, then linked, then unlinked → stays: club and squad, with the seats', JSON.stringify(st))

    // a link made them a member, then the club gave them a role → they are somebody here whatever the link does.
    const d = await person('staff', '0400 906 014')
    const k5 = await kid('Max', team.id)
    await link(k5, d.id)
    const { error: rErr } = await admin.from('club_roles').insert({ academy_id: DEMO_ACADEMY, profile_id: d.id, role: 'treasurer', granted_by: owner.session.user.id })
    if (rErr) throw new Error(`role: ${rErr.message}`)
    await unlink(k5, d.id)
    st = await left(d)
    check(st.member === 'active' && st.squads.length === 0, 'a committee member who was also a parent → stays a member (out of the child’s squad, which only the link put them in)', JSON.stringify(st))

    // a deleted child takes its link, and what the link made, with it.
    await admin.from('players').delete().eq('id', k1)
    st = await left(a)
    check(st.member === null && st.squads.length === 0 && st.seats === 0, 'a deleted child → the parent it alone tied to the club is gone too')

    check((await owner.client.rpc('claim_membership', { p_academy: DEMO_ACADEMY, p_profile: a.id })).error != null, 'no browser can say a membership is held in its own right — only the server’s own writers')
    const { count: marked } = await admin.from('academy_members').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).eq('via_family', true).not('profile_id', 'in', `(${[a, b, c, d].map((x) => x.id).join(',')})`)
    const { data: mine } = await admin.from('academy_members').select('profile_id').eq('academy_id', DEMO_ACADEMY).eq('via_family', true)
    const made = new Set((await Promise.all(PEOPLE.map((n) => accountId(admin, MAIL(n)).catch(() => null)))).filter(Boolean))
    check((mine ?? []).every((r) => made.has(r.profile_id)), `nobody in the demo but this suite’s own people is marked (${marked} others counted before the suite’s own are taken out)`)
  }
} catch (e) {
  s.bad(`the suite stopped: ${e.stack ?? e.message}`)
} finally {
  await s.finish()
  await tidy()
  await s.restoreSwitches()
  const { count: left } = await admin.from('players').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).like('full_name', `${TAG}%`)
  const { count: teamsLeft } = await admin.from('teams').select('id', { count: 'exact', head: true }).eq('academy_id', DEMO_ACADEMY).like('name', `${TAG}%`)
  check(left === 0 && teamsLeft === 0, 'nothing of the suite’s is left in the demo')
}
s.verdict()
