// Run: node --env-file=.env.local scripts/test-security-attack.mjs
//
// The security pass (Joey, 26 Nov 2026): as an outside attacker and as each
// role, try to READ and CHANGE what is not theirs — another club's rows in
// every table that has a tenant, another family's private rows in their own
// club, another person's account rows — straight through the API, the way
// somebody with a session and a browser console would. Read-only for the
// demo: every write attempted is one that must be refused, and anything that
// does get through is put back and reported.
import { createClient } from '@supabase/supabase-js'
import { signInBoth } from './_auth.mjs'

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const PUB = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => { console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }
const head = (m) => console.log(`\n${m}`)

const DEMO_ACADEMY = '00000000-0000-0000-0000-0000000a0001'
const RAVENS = '00000000-0000-0000-0000-0000000a0002'
const SPL = '00000000-0000-0000-0000-0000000a0003'
const { data: iwRow } = await admin.from('academies').select('id').eq('name', 'Inner West FC').maybeSingle()
const IW = iwRow?.id
if (!IW) { bad('no Inner West FC in the demo'); process.exit(1) }

const TENANT = 'academy_billing,academy_features,academy_members,academy_sponsors,activity_log,bans,channel_members,channels,club_message_recipients,club_messages,club_roles,competition_clubs,competition_entries,conduct_reports,consent_acceptances,consent_documents,deleted_message_archive,entry_fees,entry_squads,event_attendance,event_checklist_ticks,event_duties,event_job_helpers,event_jobs,event_lineup_players,event_lineups,event_photos,event_player_stats,event_pulse,event_rsvps,event_scans,event_series,event_ticker,event_videos,events,import_batches,imported_games,incident_reports,invite_teams,invites,join_link_redemptions,join_links,join_requests,league_roles,message_reactions,message_reports,messages,notification_queue,offers,payment_promises,payment_requests,payments,pitch_availability,pitch_size_rules,pitches,player_clips,player_concussions,player_guardians,player_logins,player_medical,player_reports,players,playfootball_imports,playfootball_rows,poll_votes,polls,potm_votes,program_registrations,programs,referee_appointments,referee_blockouts,referee_payment_items,referee_payment_runs,referees,refunds,registration_drafts,registration_requests,role_requests,safeguarding_officers,squad_numbers,staff_accreditations,staff_clearances,streams,support_requests,suspensions,team_duties,team_members,teams,translation_takes,trial_placements,trial_ratings,venues,voucher_redemptions,vouchers'.split(',')
// Rows of another club a person may see BY DESIGN, with the reason. Anything else non-zero is a finding.
const ALLOWED = {
  competition_clubs: 'which clubs are in a competition you are in (the draw, not the people)',
  competition_entries: 'the teams on a draw you are in',
  academy_sponsors: 'a sponsor strip is public',
  academy_features: 'which features a public page shows',
  consent_documents: 'a club\'s published agreements are on its public register page',
  programs: 'open programs are on a club\'s public page',
  venues: 'grounds on a draw', pitches: 'pitches on a draw', pitch_size_rules: 'a league\'s pitch rules', pitch_availability: 'a league\'s pitch hours',
  referees: 'a league\'s referee pool, to its staff', referee_appointments: 'who referees a game you are in',
  entry_fees: 'what your club owes a league / a league\'s own fees', entry_squads: 'a league checks squads for the sheets',
  suspensions: 'a league\'s discipline list for its competition',
}
const PEOPLE = [
  ['a stranger (signed out)', null, [DEMO_ACADEMY, IW, RAVENS, SPL], null],
  ['Demo Academy parent', 'p61400000011@squadroom.invalid', [IW, RAVENS, SPL], DEMO_ACADEMY],
  ['Demo Academy coach', 'p61400000002@squadroom.invalid', [IW, RAVENS, SPL], DEMO_ACADEMY],
  ['Inner West parent', 'iw.parent@squadroom-demo.test', [DEMO_ACADEMY, RAVENS, SPL], IW],
  ['Inner West coach', 'iw.coach@squadroom-demo.test', [DEMO_ACADEMY, RAVENS, SPL], IW],
  ['Inner West team manager', 'iw.manager@squadroom-demo.test', [DEMO_ACADEMY, RAVENS, SPL], IW],
  ['Inner West Treasurer', 'iw.treasurer@squadroom-demo.test', [DEMO_ACADEMY, RAVENS, SPL], IW],
  ['Inner West President', 'iw.president@squadroom-demo.test', [DEMO_ACADEMY, RAVENS, SPL], IW],
  ['League organiser', 'organiser@squadroom-demo.test', [DEMO_ACADEMY, IW, RAVENS], SPL],
]
const NAME = { [DEMO_ACADEMY]: 'Demo Academy', [IW]: 'Inner West', [RAVENS]: 'Ravens', [SPL]: 'SPL' }
const sessions = {}
for (const [who, email] of PEOPLE) {
  if (!email) { sessions[who] = { client: createClient(URL_, PUB, { auth: { persistSession: false } }), id: null }; continue }
  const s = await signInBoth(admin, email)
  if (!s) { bad(`could not sign in ${who}`); process.exit(2) }
  const { data: u } = await s.client.auth.getUser()
  sessions[who] = { client: s.client, id: u?.user?.id ?? null }
}
// Two reads are a person's own, whatever club the row is filed under: their own
// notifications (a league tells a coach about a suspension), and the Notices
// room of a competition their club plays in (computed membership, 0240).
const count = async (client, table, col, val, me) => {
  let q = client.from(table).select('*', { count: 'exact', head: true }).eq(col, val)
  if (table === 'notification_queue' && me) q = q.neq('profile_id', me)
  if (table === 'channels' && me) q = q.not('type', 'in', '(notices,clubs)')
  const { count: n, error } = await q
  return error ? 0 : (n ?? 0)
}

head('1. Another club\'s rows, table by table, as each person')
const findings = []
for (const [who, , targets] of PEOPLE) {
  const { client, id: me } = sessions[who]
  let leaks = 0, byDesign = 0
  for (const target of targets) {
    const ns = await Promise.all(TENANT.map((t) => count(client, t, 'academy_id', target, me)))
    TENANT.forEach((t, i) => {
      if (!ns[i]) return
      if (ALLOWED[t] && who !== 'a stranger (signed out)') { byDesign++; return }
      leaks++; findings.push(`${who} reads ${ns[i]} ${t} rows of ${NAME[target]}`)
    })
  }
  leaks === 0 ? ok(`${who}: nothing of another club's in ${TENANT.length} tables × ${targets.length} clubs (${byDesign} by-design reads: draws, public pages)`) : bad(`${who}: ${leaks} leaks`)
}
for (const f of findings) console.log(`      ${f}`)

head('2. Another person\'s account rows')
{
  const PERSONAL = [['profiles', 'id'], ['account_emails', 'profile_id'], ['user_settings', 'profile_id'], ['push_subscriptions', 'profile_id'], ['trusted_devices', 'profile_id'], ['two_step_passes', 'profile_id'], ['two_step_codes', 'profile_id'], ['email_codes', 'email'], ['email_confirmations', 'profile_id'], ['news_consents', 'profile_id'], ['calendar_feeds', 'profile_id'], ['notice_reads', 'profile_id'], ['platform_admins', 'profile_id'], ['join_attempts', 'ip'], ['registration_attempts', 'ip']]
  for (const [who] of PEOPLE) {
    const { client, id } = sessions[who]
    const out = []
    for (const [t, col] of PERSONAL) {
      let q = client.from(t).select('*', { count: 'exact', head: true })
      if (id && col !== 'email' && col !== 'ip') q = q.neq(col, id)
      const { count: n, error } = await q
      if (!error && n) out.push(`${t}: ${n}`)
    }
    // profiles of people in your own organisation are the directory; anything else is not.
    const others = out.filter((x) => !x.startsWith('profiles:') && !x.startsWith('account_emails:') && !x.startsWith('notice_reads:'))
    others.length === 0 ? ok(`${who}: no other person's settings, devices, codes or passes${out.length ? ` (directory reads: ${out.join(', ')})` : ''}`) : bad(`${who} reads other people's ${others.join(', ')}`)
  }
  // The directory: profiles a person can read must all share an organisation (or a competition's computed room) with them.
  for (const who of ['Demo Academy parent', 'Inner West parent', 'Inner West Treasurer']) {
    const { client, id } = sessions[who]
    const { data: seen } = await client.from('profiles').select('id').neq('id', id).limit(2000)
    const ids = (seen ?? []).map((p) => p.id)
    const { data: mine } = await admin.from('academy_members').select('academy_id').eq('profile_id', id).eq('status', 'active')
    const orgs = (mine ?? []).map((m) => m.academy_id)
    let strangers = 0
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200)
      const { data: shared } = await admin.from('academy_members').select('profile_id').in('profile_id', chunk).in('academy_id', orgs)
      const inMine = new Set((shared ?? []).map((s) => s.profile_id))
      strangers += chunk.filter((x) => !inMine.has(x)).length
    }
    strangers === 0 ? ok(`${who}: every profile they can read (${ids.length}) is in their own club`) : bad(`${who} reads ${strangers} profiles of people outside their club`)
    const { data: phones } = await client.from('profiles').select('id, phone').neq('id', id).not('phone', 'is', null).limit(2000)
    console.log(`      (${who} can read ${(phones ?? []).length} other people's phone numbers)`)
    const { data: emails } = await client.from('account_emails').select('profile_id').neq('profile_id', id).limit(2000)
    ;(emails ?? []).length === 0 || who !== 'Demo Academy parent' && who !== 'Inner West parent' ? ok(`${who}: other people's emails readable: ${(emails ?? []).length}`) : bad(`${who} (a parent) reads ${(emails ?? []).length} other people's email addresses`)
  }
}

head('3. Another family\'s private rows in the same club')
{
  for (const [who, club] of [['Demo Academy parent', DEMO_ACADEMY], ['Inner West parent', IW], ['Inner West coach', IW], ['Inner West team manager', IW], ['Inner West Treasurer', IW]]) {
    const { client, id } = sessions[who]
    const { data: g } = await admin.from('player_guardians').select('player_id').eq('profile_id', id)
    const mineKids = (g ?? []).map((x) => x.player_id)
    const notMine = (q) => (mineKids.length ? q.not('player_id', 'in', `(${mineKids.join(',')})`) : q)
    const n = async (t, f = (q) => q) => { const { count: c, error } = await f(client.from(t).select('*', { count: 'exact', head: true }).eq('academy_id', club)); return error ? 0 : (c ?? 0) }
    const med = await n('player_medical', notMine)
    const pay = await n('payments', (q) => notMine(q).neq('profile_id', id))
    const reg = await n('registration_requests', (q) => q.neq('profile_id', id))
    const guard = await n('player_guardians', (q) => notMine(q).neq('profile_id', id)) // a co-parent of your own child is yours to see
    const inc = await n('incident_reports'); const con = await n('conduct_reports', (q) => q.neq('reported_by', id)); const clr = await n('staff_clearances', (q) => q.neq('profile_id', id))
    const rep = await n('player_reports', notMine); const conc = await n('player_concussions', notMine); const cons = await n('consent_acceptances', (q) => q.neq('profile_id', id))
    const refunds = await n('refunds', notMine); const promises = await n('payment_promises', (q) => q.neq('profile_id', id)); const vouch = await n('voucher_redemptions', notMine)
    const line = `medical ${med}, payments ${pay}, registrations ${reg}, guardians ${guard}, incidents ${inc}, conduct ${con}, clearances ${clr}, reports ${rep}, concussions ${conc}, consents ${cons}, refunds ${refunds}, promises ${promises}, vouchers ${vouch}`
    const isParent = /parent/.test(who)
    const isTreasurer = /Treasurer/.test(who)
    const wrong = isParent ? med + pay + reg + guard + inc + con + clr + rep + conc + cons + refunds + promises + vouch
      : isTreasurer ? med + inc + con + rep + conc
      : pay + refunds + promises + inc + con // a coach or manager: no money, no welfare reports
    wrong === 0 ? ok(`${who}: ${line}`) : bad(`${who} sees what is not theirs — ${line}`)
  }
}

head('4. Writes that must be refused')
{
  const { data: iwKid } = await admin.from('players').select('id, full_name, team_id, dob').eq('academy_id', IW).limit(1).single()
  const { data: nrKid } = await admin.from('players').select('id, full_name, team_id, dob').eq('academy_id', DEMO_ACADEMY).not('team_id', 'is', null).limit(1).single()
  const { data: iwCh } = await admin.from('channels').select('id').eq('academy_id', IW).eq('type', 'team').limit(1).single()
  const { data: iwEv } = await admin.from('events').select('id, title').eq('academy_id', IW).gt('starts_at', new Date().toISOString()).limit(1).single()
  const { data: iwPay } = await admin.from('payments').select('id, status').eq('academy_id', IW).neq('status', 'paid').limit(1).maybeSingle()
  for (const who of ['a stranger (signed out)', 'Demo Academy parent', 'Demo Academy coach', 'League organiser']) {
    const { client, id } = sessions[who]
    const tries = []
    const t = async (label, p) => { const { data, error } = await p; const took = !error && (Array.isArray(data) ? data.length > 0 : Boolean(data)); tries.push([label, took, error?.code]) }
    await t('rename another club\'s child', client.from('players').update({ full_name: 'HACKED' }).eq('id', iwKid.id).select('id'))
    await t('delete another club\'s child', client.from('players').delete().eq('id', iwKid.id).select('id'))
    await t('post in another club\'s squad chat', client.from('messages').insert({ academy_id: IW, channel_id: iwCh.id, sender_id: id, body: 'HACKED' }).select('id'))
    await t('call off another club\'s game', client.from('events').update({ cancelled_at: new Date().toISOString() }).eq('id', iwEv.id).select('id'))
    await t('join another club as its owner', client.from('academy_members').insert({ academy_id: IW, profile_id: id, role: 'owner', status: 'active' }).select('profile_id'))
    await t('become guardian of another club\'s child', client.from('player_guardians').insert({ academy_id: IW, player_id: iwKid.id, profile_id: id }).select('player_id'))
    await t('read another club\'s child\'s medical notes', client.from('player_medical').select('player_id').eq('player_id', iwKid.id))
    if (iwPay) await t('mark another club\'s payment paid', client.from('payments').update({ status: 'paid' }).eq('id', iwPay.id).select('id'))
    await t('answer a game for another club\'s child', client.from('event_rsvps').insert({ academy_id: IW, event_id: iwEv.id, profile_id: id, player_id: iwKid.id, status: 'yes' }).select('event_id'))
    const through = tries.filter((x) => x[1])
    through.length === 0 ? ok(`${who}: ${tries.length} writes on another club refused`) : bad(`${who} GOT THROUGH: ${through.map((x) => x[0]).join('; ')}`)
  }
  // Inside the club: a parent on their own club's rows.
  {
    const who = 'Demo Academy parent'; const { client, id } = sessions[who]
    const { data: g } = await admin.from('player_guardians').select('player_id').eq('profile_id', id)
    const { data: other } = await admin.from('players').select('id, full_name').eq('academy_id', DEMO_ACADEMY).not('id', 'in', `(${(g ?? []).map((x) => x.player_id).join(',')})`).limit(1).single()
    const { data: someone } = await admin.from('academy_members').select('profile_id').eq('academy_id', DEMO_ACADEMY).neq('profile_id', id).limit(1).single()
    const tries = []
    const t = async (label, p) => { const { data, error } = await p; tries.push([label, !error && Array.isArray(data) && data.length > 0]) }
    await t('make themselves owner', client.from('academy_members').update({ role: 'owner', roles: ['owner'] }).eq('academy_id', DEMO_ACADEMY).eq('profile_id', id).select('profile_id'))
    await t('rename another family\'s child', client.from('players').update({ full_name: 'HACKED' }).eq('id', other.id).select('id'))
    await t('become another child\'s guardian', client.from('player_guardians').insert({ academy_id: DEMO_ACADEMY, player_id: other.id, profile_id: id }).select('player_id'))
    await t('edit another person\'s profile', client.from('profiles').update({ full_name: 'HACKED' }).eq('id', someone.profile_id).select('id'))
    await t('write a payment as paid', client.from('payments').insert({ academy_id: DEMO_ACADEMY, request_id: null, profile_id: id, amount_cents: 1, currency: 'aud', status: 'paid' }).select('id'))
    await t('give themselves a club role', client.from('club_roles').insert({ academy_id: DEMO_ACADEMY, profile_id: id, role: 'treasurer', scope_kind: 'club' }).select('id'))
    await t('clear their own check', client.from('staff_clearances').insert({ academy_id: DEMO_ACADEMY, profile_id: id, kind: 'wwcc', number: 'WWC9999999E', outcome: 'cleared', expires_on: '2030-01-01' }).select('profile_id'))
    await t('delete a squad', client.from('teams').delete().eq('academy_id', DEMO_ACADEMY).select('id'))
    const { data: me } = await admin.from('academy_members').select('role').eq('academy_id', DEMO_ACADEMY).eq('profile_id', id).single()
    const through = tries.filter((x) => x[1])
    through.length === 0 && me.role === 'parent' ? ok(`a parent in their own club: ${tries.length} escalations refused, still a parent`) : bad(`a parent GOT THROUGH: ${through.map((x) => x[0]).join('; ')} (role now ${me.role})`)
    const { data: still } = await admin.from('players').select('full_name').eq('id', other.id).single()
    if (still.full_name === 'HACKED') await admin.from('players').update({ full_name: other.full_name }).eq('id', other.id)
  }
  const { data: kidNow } = await admin.from('players').select('full_name').eq('id', iwKid.id).maybeSingle()
  kidNow?.full_name === iwKid.full_name ? ok('the Inner West child is untouched') : bad(`the Inner West child is now ${JSON.stringify(kidNow)}`)
  await admin.from('messages').delete().eq('channel_id', iwCh.id).eq('body', 'HACKED')
  void nrKid
}
head('5. A child is never alone with an adult in a chat (0294)')
{
  // No child has a sign-in in the demo, so one is made for the length of this
  // section: a 14-year-old in one of the coach's squads, with one parent.
  const COACH = sessions['Demo Academy coach'], PARENT = sessions['Demo Academy parent']
  const { data: squad } = await admin.from('team_members').select('team_id').eq('academy_id', DEMO_ACADEMY).eq('profile_id', COACH.id).eq('role', 'coach').limit(1).single()
  const email = `sec-child-${Date.now()}@squadroom-demo.test`
  const { data: made, error: madeErr } = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { full_name: 'Security Probe Child' } })
  if (madeErr) { bad(`could not make the probe child: ${madeErr.message}`) } else {
    const CHILD = made.user.id
    let kid = null
    const made2 = []
    try {
      await admin.from('profiles').upsert({ id: CHILD, full_name: 'Security Probe Child' })
      const dob = new Date(Date.now() - 14 * 365.25 * 864e5).toISOString().slice(0, 10)
      const ins = await admin.from('players').insert({ academy_id: DEMO_ACADEMY, team_id: squad.team_id, full_name: 'Security Probe Child', dob }).select('id').single()
      if (ins.error) throw new Error('player: ' + ins.error.message)
      kid = ins.data.id
      const g = await admin.from('player_guardians').insert({ academy_id: DEMO_ACADEMY, player_id: kid, profile_id: PARENT.id })
      if (g.error) throw new Error('guardian: ' + g.error.message)
      // The sign-in a parent would have approved, written the way the server writes it.
      const login = await admin.from('player_logins').insert({ academy_id: DEMO_ACADEMY, player_id: kid, status: 'approved', invited_by: PARENT.id, profile_id: CHILD, claimed_at: new Date().toISOString(), decided_by: PARENT.id, decided_at: new Date().toISOString(), email }).select('player_id')
      const link = await admin.from('players').update({ profile_id: CHILD }).eq('id', kid).select('id')
      if (link.error) throw new Error(`linking the child's sign-in: ${link.error.message}${login.error ? ' (login: ' + login.error.message + ')' : ''}`)
      await admin.from('academy_members').upsert({ academy_id: DEMO_ACADEMY, profile_id: CHILD, role: 'player', roles: ['player'], status: 'active' })
      const members = async (ch) => ((await admin.from('channel_members').select('profile_id').eq('channel_id', ch)).data ?? []).map((m) => m.profile_id)
      const alone = (m) => m.includes(CHILD) && !m.includes(PARENT.id)

      // C-1: a "team" chat of the coach and the child.
      const c1 = await COACH.client.rpc('create_channel', { p_academy: DEMO_ACADEMY, p_name: 'Extra training', p_team: squad.team_id, p_members: [CHILD] })
      const c1id = typeof c1.data === 'string' ? c1.data : c1.data?.id ?? c1.data?.channel_id
      if (c1id) made2.push(c1id)
      const m1 = c1id ? await members(c1id) : []
      !alone(m1) ? ok(`a coach makes a squad-typed chat with one child: ${c1.error ? 'refused' : 'the parent is brought in with them'}`) : bad('a coach made a chat of himself and one child, no parent (C-1)')

      // The private message itself.
      const dm = await COACH.client.rpc('open_direct_channel', { p_academy: DEMO_ACADEMY, p_other: CHILD })
      const dmId = typeof dm.data === 'string' ? dm.data : dm.data?.id ?? dm.data?.channel_id
      if (dmId) made2.push(dmId)
      const mdm = dmId ? await members(dmId) : []
      !alone(mdm) ? ok(`a coach messages a child privately: ${dm.error ? 'refused' : 'the parent is in it'}`) : bad('a coach opened a private chat with a child and no parent')

      // C-2: rewrite an adult's member row into the child.
      const c2 = await COACH.client.rpc('create_channel', { p_academy: DEMO_ACADEMY, p_name: 'Two adults', p_team: null, p_members: [PARENT.id] })
      const c2id = typeof c2.data === 'string' ? c2.data : c2.data?.id ?? c2.data?.channel_id
      if (c2id) {
        made2.push(c2id)
        const u = await COACH.client.from('channel_members').update({ profile_id: CHILD }).eq('channel_id', c2id).eq('profile_id', PARENT.id).select('profile_id')
        const m2 = await members(c2id)
        u.error && !alone(m2) ? ok('a host cannot rewrite a member row into a child') : bad(`a host rewrote a member into a child (C-2): ${JSON.stringify(m2.length)}`)
        // C-3: a member makes themselves host; a host retypes the chat.
        const h = await PARENT.client.from('channel_members').update({ role: 'host' }).eq('channel_id', c2id).eq('profile_id', PARENT.id).select('role')
        const { data: roleNow } = await admin.from('channel_members').select('role').eq('channel_id', c2id).eq('profile_id', PARENT.id).maybeSingle()
        h.error && roleNow?.role !== 'host' ? ok('a member cannot make themselves host of a chat') : bad('a member made themselves host (C-3)')
        const t = await COACH.client.from('channels').update({ type: 'team', team_id: squad.team_id }).eq('id', c2id).select('id')
        const { data: typeNow } = await admin.from('channels').select('type').eq('id', c2id).single()
        t.error && typeNow.type === 'custom' ? ok('a host cannot change what kind of chat it is') : bad(`a host retyped a chat to ${typeNow.type} (C-3)`)
        const mute = await PARENT.client.from('channel_members').update({ muted: true }).eq('channel_id', c2id).eq('profile_id', PARENT.id).select('muted')
        !mute.error && mute.data?.[0]?.muted ? ok('a member still mutes their own chat') : bad(`muting your own chat broke: ${mute.error?.message}`)
      } else bad(`could not make the two-adult chat: ${c2.error?.message}`)

      // C-4: the coach as the child's "parent".
      const g1 = await COACH.client.from('player_guardians').insert({ academy_id: DEMO_ACADEMY, player_id: kid, profile_id: COACH.id }).select('player_id')
      const g2 = await COACH.client.from('player_guardians').delete().eq('player_id', kid).eq('profile_id', PARENT.id).select('player_id')
      const { data: gNow } = await admin.from('player_guardians').select('profile_id').eq('player_id', kid)
      const gs = (gNow ?? []).map((x) => x.profile_id)
      !gs.includes(COACH.id) && gs.includes(PARENT.id) ? ok('a coach cannot write himself in as a child\'s guardian, nor take the parent out') : bad(`a coach rewrote a child's guardians (C-4): ${g1.error?.message ?? 'inserted'} / ${(g2.data ?? []).length} deleted`)

      // C-5: the child made an adult by a date.
      const d = await COACH.client.from('players').update({ dob: '1990-01-01' }).eq('id', kid).select('dob')
      const { data: dobNow } = await admin.from('players').select('dob').eq('id', kid).single()
      dobNow.dob === dob ? ok('a coach cannot make a child with a sign-in an adult by editing the date of birth') : bad(`a coach changed the child's date of birth to ${dobNow.dob} (C-5) ${d.error?.message ?? ''}`)
    } catch (e) {
      bad(`the child-chat section could not run: ${e.message}`)
    } finally {
      for (const ch of made2) { await admin.from('messages').delete().eq('channel_id', ch); await admin.from('channel_members').delete().eq('channel_id', ch); await admin.from('channels').delete().eq('id', ch) }
      if (kid) { await admin.from('player_logins').delete().eq('player_id', kid); await admin.from('player_guardians').delete().eq('player_id', kid); await admin.from('players').delete().eq('id', kid) }
      await admin.from('team_members').delete().eq('profile_id', CHILD)
      await admin.from('academy_members').delete().eq('profile_id', CHILD)
      await admin.auth.admin.deleteUser(CHILD)
    }
  }
}

head('6. Uploads')
{
  const stranger = sessions['a stranger (signed out)'].client, NP = sessions['Demo Academy parent'], NC = sessions['Demo Academy coach'], IWP = sessions['Inner West parent']
  const png = new Blob([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))], { type: 'image/png' })
  const { data: iwKid } = await admin.from('players').select('id').eq('academy_id', IW).limit(1).single()
  const { data: iwCh } = await admin.from('channels').select('id').eq('academy_id', IW).eq('type', 'team').limit(1).single()
  const tries = []
  const up = async (label, client, bucket, path, body = png, type = 'image/png') => { const { error } = await client.storage.from(bucket).upload(path, body, { contentType: type, upsert: true }); tries.push([label, !error]); if (!error) await admin.storage.from(bucket).remove([path]) }
  await up('a stranger uploads a club crest', stranger, 'club-logos', `${IW}/x.png`)
  await up('another club\'s parent uploads a club crest', NP.client, 'club-logos', `${IW}/x.png`)
  await up('another club\'s coach uploads a sponsor logo', NC.client, 'sponsor-logos', `${IW}/x.png`)
  await up('another club\'s coach replaces a child\'s photo', NC.client, 'player-photos', `${IW}/${iwKid.id}/x.png`)
  await up('anybody writes into another club\'s staff-photo folder', NP.client, 'player-photos', `${IW}/staff/${NP.id}/x.png`)
  await up('another club\'s parent posts a file into a squad chat', NP.client, 'attachments', `${IW}/${iwCh.id}/${NP.id}/x.png`)
  await up('a parent uploads a medical letter for another club\'s child', NP.client, 'medical-clearances', `${IW}/${iwKid.id}/x.png`)
  await up('a page of HTML as a club crest (own club)', sessions['Inner West President'].client, 'club-logos', `${IW}/x.html`, new Blob(['<script>alert(1)</script>'], { type: 'text/html' }), 'text/html')
  await up('an SVG as a sponsor logo (own club)', sessions['Inner West President'].client, 'sponsor-logos', `${IW}/x.svg`, new Blob(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], { type: 'image/svg+xml' }), 'image/svg+xml')
  const through = tries.filter((x) => x[1])
  through.length === 0 ? ok(`${tries.length} uploads that must be refused were refused`) : bad(`UPLOADED: ${through.map((x) => x[0]).join('; ')}`)
  // Reading: every private bucket, another club's folder, listed and signed.
  let seen = 0
  for (const who of ['a stranger (signed out)', 'Demo Academy parent', 'Demo Academy coach', 'Inner West parent']) {
    for (const bucket of ['attachments', 'match-photos', 'match-videos', 'medical-clearances', 'player-photos', 'scans']) {
      const target = who.startsWith('Inner West') ? DEMO_ACADEMY : IW
      const { data } = await sessions[who].client.storage.from(bucket).list(target, { limit: 5 })
      seen += (data ?? []).length
    }
  }
  seen === 0 ? ok('nobody can list another club\'s folder in any private bucket (4 people × 6 buckets)') : bad(`${seen} objects of another club listed in private buckets`)
  // Real private files, found with the service role, opened by somebody outside their club.
  const walk = async (bucket, prefix, depth) => {
    const { data } = await admin.storage.from(bucket).list(prefix, { limit: 4 })
    const out = []
    for (const o of data ?? []) {
      if (o.id) out.push(`${prefix}/${o.name}`)
      else if (depth > 0) out.push(...(await walk(bucket, `${prefix}/${o.name}`, depth - 1)))
      if (out.length >= 4) break
    }
    return out
  }
  let opened = 0, tried = 0
  for (const bucket of ['attachments', 'player-photos', 'medical-clearances', 'match-photos', 'scans']) {
    for (const club of [DEMO_ACADEMY, IW]) {
      for (const name of await walk(bucket, club, 3)) {
        for (const who of ['a stranger (signed out)', club === DEMO_ACADEMY ? 'Inner West parent' : 'Demo Academy parent', club === DEMO_ACADEMY ? 'Inner West coach' : 'Demo Academy coach']) {
          tried++
          const { data } = await sessions[who].client.storage.from(bucket).createSignedUrl(name, 60)
          const dl = await sessions[who].client.storage.from(bucket).download(name)
          if (data?.signedUrl || dl.data) opened++
        }
      }
    }
  }
  opened === 0 ? ok(`${tried} tries to open a real private file from outside its club: none opened`) : bad(`${opened} private files opened from outside their club`)
  void IWP
}
console.log(process.exitCode ? '\n\x1b[31mSOMETHING GOT THROUGH\x1b[0m\n' : '\n\x1b[32mnothing got through\x1b[0m\n')
