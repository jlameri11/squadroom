/**
 * test-registration.mjs — 0082 to 0085: programs, registrations, medical,
 * consents and squad numbers.
 *
 * The assertions that matter here are the ones about things no screen can be
 * trusted with:
 *
 *   · Two parents tapping Register at the same instant for the last place.
 *     Both browsers counted a free place. Only one may get it.
 *   · A coach who is not an owner or admin reading a child's medical record.
 *   · A guardian approving their own child's registration.
 *   · Editing a code of conduct that families have already signed.
 *   · The same shirt number in two age groups.
 *
 * Needs 0082-0085 applied. Each step reports PGRST202/42P01 as "not applied"
 * rather than as a failure of the rule.
 */
import { createClient } from '@supabase/supabase-js'

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const PUB = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
})
const anon = createClient(URL_, PUB, { auth: { persistSession: false } })

const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => {
  console.log(`  \x1b[31m✗\x1b[0m ${m}`)
  process.exitCode = 1
}
const head = (m) => console.log(`\n${m}`)

const DEMO_ACADEMY = '00000000-0000-0000-0000-0000000a0001'
const U8 = '00000000-0000-0000-0000-0000000d0008'
const SEASON = 'TESTREG-2026'

async function sess(email) {
  const { data: link } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
  // generateLink is rate limited per project as well as verifyOtp, and
  // returns null when it trips — so the property read below throws
  // before any session check runs, and the runner reports a crash
  // that is really the auth budget.
  if (!link?.properties?.hashed_token) {
    console.log(`  could not issue a link for ${email} — the project's auth rate limit, not a failure`)
    process.exit(2)
  }
  const { data: s } = await anon.auth.verifyOtp({
    token_hash: link.properties.hashed_token,
    type: 'email',
  })
  if (!s?.session) {
    console.log(`  could not sign in ${email} — the project's auth rate limit, not a failure`)
    process.exit(1)
  }
  return {
    client: createClient(URL_, PUB, {
      auth: { persistSession: false },
      global: { headers: { Authorization: `Bearer ${s.session.access_token}` } },
    }),
    id: s.user.id,
  }
}

const owner = await sess('joeylameri@outlook.com')
const coach = await sess('p61400000002@squadroom.invalid') // Marcus Obi, coach only
const sam = await sess('p61400000011@squadroom.invalid') // Sam Whitfield, Leo + Zoe
const other = await sess('p61400000012@squadroom.invalid') // another parent

// Leo and Zoe are re-registered and re-placed below; 0249's trigger moves
// team_since when a squad is set again, and the Season screen then says the
// family has not been told (the demo guard watches it, 13 Nov 2026). Their
// placement is read now and written back at the end, exactly as found.
const DEMO_KIDS = ['00000000-0000-0000-0000-0000000e0001', '00000000-0000-0000-0000-0000000e0006']
const { data: kidsBefore } = await admin.from('players').select('id, team_id, team_since, team_told_at').in('id', DEMO_KIDS)
async function restoreDemoKids() {
  for (const k of kidsBefore ?? []) {
    await admin.from('players').update({ team_id: k.team_id }).eq('id', k.id)
    await admin.from('players').update({ team_since: k.team_since, team_told_at: k.team_told_at }).eq('id', k.id)
  }
}

// --- clean up anything a previous run left ---------------------------------
async function clean() {
  const { data: progs } = await admin
    .from('programs')
    .select('id')
    .eq('academy_id', DEMO_ACADEMY)
    .like('name', 'TESTREG%')
  for (const p of progs ?? []) {
    await admin.from('program_registrations').delete().eq('program_id', p.id)
    await admin.from('programs').delete().eq('id', p.id)
  }
  await admin.from('squad_numbers').delete().eq('academy_id', DEMO_ACADEMY).eq('season', SEASON)
  const { data: docs } = await admin
    .from('consent_documents')
    .select('id')
    .eq('academy_id', DEMO_ACADEMY)
    .like('title', 'TESTREG%')
  for (const d of docs ?? []) {
    await admin.from('consent_acceptances').delete().eq('document_id', d.id)
    await admin.from('consent_documents').delete().eq('id', d.id)
  }
}

const notApplied = (e) =>
  e && (e.code === 'PGRST202' || e.code === '42P01' || /does not exist|schema cache/i.test(e.message))

{
  const { error } = await admin.from('programs').select('id').limit(1)
  if (notApplied(error)) {
    bad('0083 is not applied — public.programs does not exist yet')
    process.exit(1)
  }
}
await clean()

// Sam's children.
const { data: kids } = await admin
  .from('players')
  .select('id, full_name, dob, team_id')
  .eq('academy_id', DEMO_ACADEMY)
  .in(
    'id',
    (
      await admin.from('player_guardians').select('player_id').eq('profile_id', sam.id)
    ).data.map((g) => g.player_id)
  )
if ((kids ?? []).length < 1) {
  bad('Sam has no children linked — run scripts/refresh-demo.mjs')
  process.exit(1)
}
const leo = kids[0]
const leoYear = new Date(leo.dob).getFullYear()

head('1. Only staff may create a program')
const { error: coachCreate } = await coach.client.from('programs').insert({
  academy_id: DEMO_ACADEMY,
  name: 'TESTREG by a coach',
  kind: 'camp',
  status: 'open',
})
coachCreate ? ok('a coach cannot create one') : bad('a coach created a program')

const { data: program, error: createError } = await owner.client
  .from('programs')
  .insert({
    academy_id: DEMO_ACADEMY,
    name: 'TESTREG Summer Camp',
    kind: 'camp',
    status: 'open',
    season: SEASON,
    born_from_year: leoYear,
    born_to_year: leoYear,
    capacity: 1,
    waitlist_enabled: true,
    created_by: owner.id,
  })
  .select('id')
  .single()
createError ? bad(`the owner could not create one: ${createError.message}`) : ok('the owner can')
if (createError) process.exit(1)

head('2. A draft program is invisible to families')
const { data: draft } = await owner.client
  .from('programs')
  .insert({ academy_id: DEMO_ACADEMY, name: 'TESTREG Draft', kind: 'trial', status: 'draft' })
  .select('id')
  .single()
const { data: samSees } = await sam.client.from('programs').select('id').eq('id', draft.id)
samSees?.length === 0 ? ok('a parent cannot see a draft') : bad('a parent saw a draft program')
const { data: coachSees } = await coach.client.from('programs').select('id').eq('id', draft.id)
coachSees?.length === 1 ? ok('a coach can, so they can help prepare it') : bad('a coach cannot see the draft')

head('3. Birth year, not age')
const { data: wrongAge } = await admin
  .from('players')
  .select('id, full_name, dob')
  .eq('academy_id', DEMO_ACADEMY)
  .not('dob', 'is', null)
  .neq('id', leo.id)
  .limit(40)
const outOfRange = (wrongAge ?? []).find((p) => new Date(p.dob).getFullYear() !== leoYear)
if (outOfRange) {
  // Registered by staff so the age check is what refuses it, not the guardian rule.
  const { error } = await owner.client.from('program_registrations').insert({
    academy_id: DEMO_ACADEMY,
    program_id: program.id,
    player_id: outOfRange.id,
    submitted_by: owner.id,
  })
  error && /born/.test(error.message)
    ? ok(`refused, and said why: "${error.message.slice(0, 70)}…"`)
    : bad(error ? `refused for the wrong reason: ${error.message}` : 'an out-of-year player was accepted')
} else {
  bad('no player outside the birth year to test with')
}

head('4. A guardian registers their own child, and nobody else’s')
const { error: notMine } = await sam.client.from('program_registrations').insert({
  academy_id: DEMO_ACADEMY,
  program_id: program.id,
  player_id: outOfRange?.id ?? leo.id,
  submitted_by: sam.id,
})
// outOfRange is not Sam's child, so this must fail either way.
notMine ? ok("a parent cannot register another family's child") : bad('a parent registered a stranger')

head('5. The last place: two parents, same instant, one winner')
// The race the screen cannot win. Capacity is 1.
const { data: siblings } = await admin
  .from('players')
  .select('id')
  .eq('academy_id', DEMO_ACADEMY)
  .eq('team_id', U8)
  .eq('dob', leo.dob)
  .limit(2)

const racers = (siblings ?? []).length >= 2 ? siblings.slice(0, 2) : [leo, leo]
const [a, b] = await Promise.all([
  owner.client
    .from('program_registrations')
    .insert({ academy_id: DEMO_ACADEMY, program_id: program.id, player_id: racers[0].id, submitted_by: owner.id })
    .select('status, waitlist_position')
    .single(),
  owner.client
    .from('program_registrations')
    .insert({ academy_id: DEMO_ACADEMY, program_id: program.id, player_id: racers[1].id, submitted_by: owner.id })
    .select('status, waitlist_position')
    .single(),
])

const { data: rows } = await admin
  .from('program_registrations')
  .select('status, waitlist_position')
  .eq('program_id', program.id)
const pending = (rows ?? []).filter((r) => r.status === 'pending')
const waiting = (rows ?? []).filter((r) => r.status === 'waitlisted')

if (racers[0].id === racers[1].id) {
  // Only one child available: the unique constraint is what must hold.
  const failed = [a, b].filter((r) => r.error).length
  failed === 1 ? ok('the same child twice became one row, not two') : bad(`${failed} of 2 inserts failed`)
} else {
  pending.length === 1
    ? ok(`exactly one took the last place (${pending.length} pending)`)
    : bad(`${pending.length} rows hold a place in a program with capacity 1`)
  waiting.length === 1 && waiting[0].waitlist_position === 1
    ? ok('the other was waitlisted at position 1, not rejected')
    : bad(`waitlist: ${JSON.stringify(waiting)}`)
}

head('6. A guardian cannot approve their own child')
const { data: mine } = await admin
  .from('program_registrations')
  .select('id, player_id')
  .eq('program_id', program.id)
  .limit(1)
  .maybeSingle()
if (mine) {
  const { error: selfApprove } = await sam.client
    .from('program_registrations')
    .update({ status: 'approved' })
    .eq('id', mine.id)
  const { data: after } = await admin
    .from('program_registrations')
    .select('status, decided_by')
    .eq('id', mine.id)
    .single()
  after.status === 'approved'
    ? bad('a parent approved a registration')
    : ok(`a parent cannot approve${selfApprove ? '' : ' (silently filtered)'}`)

  const { error: staffApprove } = await owner.client
    .from('program_registrations')
    .update({ status: 'approved' })
    .eq('id', mine.id)
  const { data: decided } = await admin
    .from('program_registrations')
    .select('status, decided_by, decided_at')
    .eq('id', mine.id)
    .single()
  staffApprove
    ? bad(`staff could not approve: ${staffApprove.message}`)
    : decided.decided_by === owner.id && decided.decided_at
      ? ok('staff can, and the decision is stamped with who and when')
      : bad(`approved but not stamped: ${JSON.stringify(decided)}`)
}

head('7. Medical: a guardian writes it, a plain coach cannot read it')
const { error: medError } = await sam.client.from('player_medical').upsert({
  player_id: leo.id,
  academy_id: DEMO_ACADEMY,
  conditions: 'TESTREG asthma, mild',
  coach_note: 'TESTREG blue inhaler in the side pocket',
  emergency_name: 'TESTREG Nan',
  emergency_phone: '0400000000',
  first_aid_consent: true,
})
medError ? bad(`a guardian could not write it: ${medError.message}`) : ok('a guardian wrote it')

const { data: coachRead } = await coach.client
  .from('player_medical')
  .select('conditions')
  .eq('player_id', leo.id)
coachRead?.length === 0
  ? ok('a coach who is not an admin reads nothing from the table')
  : bad(`a coach read medical data: ${JSON.stringify(coachRead)}`)

const { data: ownerRead } = await owner.client
  .from('player_medical')
  .select('conditions')
  .eq('player_id', leo.id)
ownerRead?.length === 1 ? ok('the owner can, because somebody has to') : bad('the owner cannot read it')

const { data: otherParent } = await other.client
  .from('player_medical')
  .select('conditions')
  .eq('player_id', leo.id)
otherParent?.length === 0
  ? ok("another family reads nothing")
  : bad('another parent read a child’s medical record')

head('8. But the coach still learns what they need at the ground')
// A coach of THIS team, which is the rule — is_team_coach wants a
// team_members row, not merely the academy-wide coach role. Marcus has the
// academy role and is not on the U8 team, so without this he reads nothing,
// which is correct and not what step 8 is testing.
// The seed now has Marcus on the U8s; this suite used to delete that row on
// its way out, and every suite after it in a full run found the U8s with no
// coach. Noted here, restored below.
const marcusWasOnU8 = Boolean((await admin.from('team_members').select('id').eq('team_id', U8).eq('profile_id', coach.id).maybeSingle()).data)
const beCoach = () =>
  admin
    .from('team_members')
    .upsert({ academy_id: DEMO_ACADEMY, team_id: U8, profile_id: coach.id, role: 'coach' },
            { onConflict: 'team_id,profile_id' })

// Since 0120 a team coach needs a current Working With Children Check, and
// this upsert used to go unchecked — so when the gate arrived the step failed
// three assertions later with "the coach_note did not come through", which
// says nothing about the real cause. Asserted on the way past instead.
await admin.from('staff_clearances').delete().eq('academy_id', DEMO_ACADEMY).eq('profile_id', coach.id)
const { error: ungated } = await beCoach()
ungated
  ? ok('a team coach with no WWCC recorded is refused (0120)')
  : bad('an unverified adult was assigned to a squad')

await admin.from('staff_clearances').insert({
  academy_id: DEMO_ACADEMY,
  profile_id: coach.id,
  number: 'TESTREG-WWC',
  outcome: 'cleared',
  expires_on: new Date(Date.now() + 365 * 864e5).toISOString().slice(0, 10),
  verified_by: coach.id,
})
const { error: gated } = await beCoach()
gated ? bad(`still refused after recording one: ${gated.message}`) : ok('and goes through once it is recorded')

const { data: alerts, error: alertError } = await coach.client.rpc('team_coach_alerts', {
  p_team: U8,
})
if (alertError) {
  bad(alertError.message)
} else {
  const hit = (alerts ?? []).find((r) => r.player_id === leo.id)
  hit?.coach_note?.includes('inhaler')
    ? ok(`the one line: "${hit.coach_note}"`)
    : bad(`the coach_note did not come through: ${JSON.stringify(alerts)}`)
  // And nothing else came with it.
  const leaked = Object.keys(alerts?.[0] ?? {}).filter(
    (k) => !['player_id', 'player_name', 'coach_note'].includes(k)
  )
  leaked.length === 0 ? ok('and only that line') : bad(`it also returned ${leaked.join(', ')}`)
}

const { data: strangerAlerts } = await other.client.rpc('team_coach_alerts', { p_team: U8 })
strangerAlerts?.length === 0
  ? ok('a parent gets nothing from it at all')
  : bad(`a parent read ${strangerAlerts?.length} coach notes`)

// And a coach of a DIFFERENT team gets nothing, which is the other half of
// the rule: the note reaches the people standing at that child's game, not
// every coach in the club.
const { data: otherTeam } = await admin
  .from('teams')
  .select('id')
  .eq('academy_id', DEMO_ACADEMY)
  .neq('id', U8)
  .limit(1)
  .maybeSingle()
if (otherTeam) {
  await admin.from('team_members').delete().eq('team_id', otherTeam.id).eq('profile_id', coach.id)
  const { data: elsewhereAlerts } = await coach.client.rpc('team_coach_alerts', {
    p_team: otherTeam.id,
  })
  elsewhereAlerts?.length === 0
    ? ok("and a coach reads nothing for a team they are not on")
    : bad(`a coach read ${elsewhereAlerts?.length} notes for another team`)
}

head('9. A signed consent cannot be edited, only superseded')
const { data: doc, error: docError } = await owner.client
  .from('consent_documents')
  .insert({
    academy_id: DEMO_ACADEMY,
    // 'other' with a high version, not code_of_conduct v1.
    //
    // The unique key is (academy_id, kind, version), and seed-registration
    // publishes a real code_of_conduct v1 for this academy — so the test and
    // the demo data collided. A test that needs its own row should ask for one
    // nobody else would choose rather than delete the academy's real consent.
    kind: 'other',
    title: 'TESTREG Code of Conduct',
    version: 9901,
    body: 'Be kind. Version one.',
    required: true,
    published_at: new Date().toISOString(),
    created_by: owner.id,
  })
  .select('id')
  .single()
if (docError) {
  bad(docError.message)
} else {
  const { data: outstanding } = await sam.client.rpc('outstanding_consents', { p_player: leo.id })
  ;(outstanding ?? []).some((d) => d.document_id === doc.id)
    ? ok('it appears as outstanding for the family')
    : bad('outstanding_consents did not list it')

  const { error: acceptError } = await sam.client.from('consent_acceptances').insert({
    academy_id: DEMO_ACADEMY,
    document_id: doc.id,
    profile_id: sam.id,
    player_id: leo.id,
    accepted: true,
  })
  acceptError ? bad(`could not accept: ${acceptError.message}`) : ok('the guardian accepted it')

  const { data: still } = await sam.client.rpc('outstanding_consents', { p_player: leo.id })
  ;(still ?? []).some((d) => d.document_id === doc.id)
    ? bad('it is still listed as outstanding after being accepted')
    : ok('and is not asked for again')

  const { error: editError } = await owner.client
    .from('consent_documents')
    .update({ body: 'Be kind. Quietly rewritten.' })
    .eq('id', doc.id)
  editError
    ? ok(`signed text is frozen: "${editError.message.slice(0, 60)}…"`)
    : bad('published text that families had signed was rewritten in place')

  const { error: titleError } = await owner.client
    .from('consent_documents')
    .update({ title: 'TESTREG Code of Conduct (2026)' })
    .eq('id', doc.id)
  titleError ? bad(`the title should still be editable: ${titleError.message}`) : ok('but the title is not frozen')

  const { error: forgeError } = await other.client.from('consent_acceptances').insert({
    academy_id: DEMO_ACADEMY,
    document_id: doc.id,
    profile_id: sam.id,
    player_id: leo.id,
    accepted: true,
  })
  forgeError ? ok('nobody can accept on another adult’s behalf') : bad('a consent was forged')
}

head('10. Approving a child into a team puts their family in the team chat')
// The chain 0083's comment claimed worked and did not: the approval sets
// players.team_id, and the trigger that joins the team and age-group channels
// fires on team_members, which is about ADULTS. So a coach approved a child
// and left the parent outside the conversation — approved, and still seeing
// nothing, which is the state the queue exists to end. 0098 made the
// guardians follow the child.
{
  const { data: spareTeam } = await admin
    .from('teams')
    .select('id, name')
    .eq('academy_id', DEMO_ACADEMY)
    .eq('status', 'active')
    .neq('id', U8)
    .limit(1)
    .maybeSingle()

  if (!spareTeam) {
    bad('no second active team to move a child into')
  } else {
    const before = leo.team_id
    // Move Leo, as a coach would when approving him into a different squad.
    const { error: moveError } = await owner.client
      .from('players')
      .update({ team_id: spareTeam.id })
      .eq('id', leo.id)
    if (moveError) {
      bad(`could not assign the team: ${moveError.message}`)
    } else {
      const { data: tm } = await admin
        .from('team_members')
        .select('role')
        .eq('team_id', spareTeam.id)
        .eq('profile_id', sam.id)
        .maybeSingle()
      tm
        ? ok(`${spareTeam.name}: Sam is a team member, so the trigger fired`)
        : bad('the guardian was not added to the team — they are outside the team chat')

      const { data: chan } = await admin
        .from('channels')
        .select('id, name')
        .eq('team_id', spareTeam.id)
        .eq('type', 'team')
        .maybeSingle()
      if (chan) {
        const { data: cm } = await admin
          .from('channel_members')
          .select('profile_id')
          .eq('channel_id', chan.id)
          .eq('profile_id', sam.id)
          .maybeSingle()
        cm
          ? ok(`and is in the "${chan.name}" conversation`)
          : bad('the guardian is a team member but not in the team channel')
      }
    }
    // Put him back where he was.
    await admin.from('players').update({ team_id: before }).eq('id', leo.id)
    await admin.from('team_members').delete().eq('team_id', spareTeam.id).eq('profile_id', sam.id)
  }
}

head('11. And a guardian linked afterwards still joins their child’s squad')
// The other order of events, and just as common: the child is on the roster
// first and the parent arrives later, through a join code or as a second
// guardian.
{
  const { data: child } = await admin
    .from('players')
    .insert({ academy_id: DEMO_ACADEMY, team_id: U8, full_name: 'TESTREG Late Child', dob: '2018-04-01' })
    .select('id')
    .single()
  const { error: linkError } = await admin
    .from('player_guardians')
    .insert({ academy_id: DEMO_ACADEMY, player_id: child.id, profile_id: other.id, relationship: 'parent' })
  if (linkError) {
    bad(`linking a guardian: ${linkError.message}`)
  } else {
    const { data: tm } = await admin
      .from('team_members')
      .select('role')
      .eq('team_id', U8)
      .eq('profile_id', other.id)
      .maybeSingle()
    tm ? ok('linked afterwards, and in the squad') : bad('a guardian linked later is not in the squad')
  }
  await admin.from('player_guardians').delete().eq('player_id', child.id)
  await admin.from('players').delete().eq('id', child.id)
}

head('12. One shirt number per season, across every age group')
const { data: n1, error: numError } = await coach.client
  .from('squad_numbers')
  .insert({ academy_id: DEMO_ACADEMY, player_id: leo.id, season: SEASON, number: 7, assigned_by: coach.id })
  .select('number')
  .single()
numError ? bad(`a coach could not assign a number: ${numError.message}`) : ok(`assigned ${n1.number}`)

// A different child, in a different age group, asking for the same 7.
const { data: elsewhere } = await admin
  .from('players')
  .select('id, team_id')
  .eq('academy_id', DEMO_ACADEMY)
  .neq('team_id', U8)
  .not('team_id', 'is', null)
  .limit(1)
  .maybeSingle()
if (elsewhere) {
  const { error: clash } = await coach.client.from('squad_numbers').insert({
    academy_id: DEMO_ACADEMY,
    player_id: elsewhere.id,
    season: SEASON,
    number: 7,
  })
  clash
    ? ok('7 in another age group is refused — two sevens cannot take the field')
    : bad('the same number was issued twice in one season')

  const { data: next } = await coach.client.rpc('next_squad_number', {
    p_academy: DEMO_ACADEMY,
    p_season: SEASON,
    p_preferred: 7,
  })
  next && next !== 7 ? ok(`and it offers ${next} instead of just saying no`) : bad(`next_squad_number gave ${next}`)
}

const { error: parentNumber } = await sam.client
  .from('squad_numbers')
  .update({ number: 10 })
  .eq('player_id', leo.id)
const { data: unchanged } = await admin
  .from('squad_numbers')
  .select('number')
  .eq('player_id', leo.id)
  .eq('season', SEASON)
  .single()
unchanged.number === 7
  ? ok(`a parent cannot reassign it${parentNumber ? '' : ' (silently filtered)'}`)
  : bad('a parent changed a squad number')

head('13. Nothing of this leaked to another academy')
const { data: ravens } = await admin
  .from('academy_members')
  .select('profile_id')
  .eq('academy_id', '00000000-0000-0000-0000-0000000a0002')
  .eq('status', 'active')
  .limit(1)
  .maybeSingle()
if (ravens) {
  const { data: u } = await admin.auth.admin.getUserById(ravens.profile_id)
  if (u?.user?.email) {
    const outsider = await sess(u.user.email)
    for (const table of ['programs', 'program_registrations', 'player_medical', 'squad_numbers']) {
      const { data } = await outsider.client.from(table).select('academy_id').eq('academy_id', DEMO_ACADEMY)
      data?.length === 0 ? ok(`${table}: nothing`) : bad(`${table}: ${data?.length} rows leaked`)
    }
  }
}

await clean()
await restoreDemoKids()
if (!marcusWasOnU8) await admin.from('team_members').delete().eq('team_id', U8).eq('profile_id', coach.id)
await admin.from('player_medical').delete().eq('player_id', leo.id)
await admin.from('programs').delete().eq('id', draft.id)

// The clearance this suite recorded to get past the 0120 gate.
await admin.from('staff_clearances').delete().eq('academy_id', DEMO_ACADEMY).eq('number', 'TESTREG-WWC')

console.log(
  process.exitCode
    ? '\n\x1b[31mREGISTRATION RULES BROKEN\x1b[0m\n'
    : '\n\x1b[32mREGISTRATION RULES HOLD\x1b[0m\n'
)
process.exit(process.exitCode ?? 0)
