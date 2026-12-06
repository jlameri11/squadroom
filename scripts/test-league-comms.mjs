// Run: node --env-file=.env.local scripts/test-league-comms.mjs
//
// L-11: a league's announcement reaches each club's STAFF and never a family.
//
// Until 0213 it landed in each club's coaches channel. From 0213 (Joey, 5 Nov
// 2026: a competition's Notices) it lands in the competition's Notices, sent
// to club staff only — families are in that channel and must still read
// nothing. The suite asks which world it is in and holds either to account.
import { createClient } from '@supabase/supabase-js'

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const PUB = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => {
  console.log(`  \x1b[31m✗\x1b[0m ${m}`)
  process.exitCode = 1
}
const head = (m) => console.log(`\n${m}`)

const DEMO_ACADEMY = '00000000-0000-0000-0000-0000000a0001'
const SPL = '00000000-0000-0000-0000-0000000a0003'
const OWNER = '00000000-0000-0000-0000-0000000000a1'
const LEAGUE_OWNER = '3ec941d6-6d58-456e-99c6-b7898c0dfc10' // organiser@squadroom-demo.test — owns the SPL since the ownership fix of 16 Nov 2026 (docs/DEMO.md)
const MARCUS = '00000000-0000-0000-0000-0000000000a2'
const PARENT = '00000000-0000-0000-0000-0000000000b1'
const TAG = 'COMMSTEST'

async function signIn(profileId) {
  const { data: u } = await admin.auth.admin.getUserById(profileId)
  const { data: link } = await admin.auth.admin.generateLink({ type: 'magiclink', email: u.user.email })
  if (!link?.properties?.hashed_token) return null
  const client = createClient(URL_, PUB, { auth: { persistSession: false } })
  const { data } = await client.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: 'email' })
  return data?.session ? client : null
}
const owner = await signIn(LEAGUE_OWNER) // the league's owner
const marcus = await signIn(MARCUS)
const parent = await signIn(PARENT)
if (!owner || !marcus || !parent) {
  console.log("  could not sign in — the project's auth rate limit, not a failure")
  process.exit(2)
}

async function cleanup() {
  await admin.from('messages').delete().like('body', `%${TAG}%`)
  const { data: comps } = await admin.from('competitions').select('id').like('name', `${TAG} %`)
  for (const c of comps ?? []) await admin.from('competitions').delete().eq('id', c.id)
}
await cleanup()

const { data: comp } = await admin.from('competitions').insert({
  organiser_id: SPL, name: `${TAG} League`, type: 'season', season: '2026', status: 'active', mode: 'managed', visibility: 'participants', created_by: LEAGUE_OWNER,
}).select('id').single()
await admin.from('competition_clubs').insert({ competition_id: comp.id, academy_id: DEMO_ACADEMY, status: 'active', joined_at: new Date().toISOString() })
// the Demo Academy's U8 entered, so Sam is a family IN the competition — the hard case.
await admin.from('competition_entries').insert({ competition_id: comp.id, academy_id: DEMO_ACADEMY, team_id: '00000000-0000-0000-0000-0000000d0008', display_name: `${TAG} Demo U8` })
const { error: noNotices } = await admin.from('channels').select('competition_id').limit(1)
const NOTICES = !noNotices
console.log(NOTICES ? '  (0213 applied: the broadcast goes to the Notices, club staff only)' : '  (before 0213: the broadcast goes to each club\'s coaches channel)')

head(NOTICES ? '1. The organiser sends; it lands in the competition\'s Notices, for club staff only' : '1. The organiser sends; it lands in the club\'s coaches channel, not academy-wide')
{
  const { error: pErr } = await parent.rpc('broadcast_to_competition', { p_competition: comp.id, p_body: `${TAG} from a parent` })
  pErr?.code === '42501' ? ok('a parent cannot send to the competition') : bad('a parent broadcast')
  const { data: n, error } = await owner.rpc('broadcast_to_competition', { p_competition: comp.id, p_body: `${TAG} sheets are due Monday 9am` })
  error ? bad(`broadcast: ${error.message}`) : ok(`delivered to ${n} club${n === 1 ? '' : 's'}`)
  if (NOTICES) {
    const { data: msgs } = await admin.from('messages').select('channel_id, audience, channels(type, competition_id)').like('body', `%${TAG} sheets%`)
    const m = msgs ?? []
    m.length === 1 && m[0].channels?.type === 'notices' && m[0].channels?.competition_id === comp.id && m[0].audience === 'club_staff'
      ? ok("one message, in the competition's Notices, for club staff only")
      : bad(`landed as: ${JSON.stringify(m)}`)
  } else {
    const { data: msgs } = await admin.from('messages').select('channel_id, channels(type)').like('body', `%${TAG} sheets%`).eq('academy_id', DEMO_ACADEMY)
    const types = (msgs ?? []).map((m) => m.channels?.type)
    types.length === 1 && types[0] === 'coaches' ? ok("one message, in the Demo Academy's coaches channel") : bad(`landed in: ${JSON.stringify(types)}`)
  }
}

head('2. Staff read it; a family does not')
{
  const { data: m } = await admin.from('messages').select('channel_id').like('body', `%${TAG} sheets%`).single()
  const { data: coachRows } = await marcus.from('messages').select('id, body').eq('channel_id', m.channel_id).like('body', `%${TAG}%`)
  const coachSees = (coachRows ?? []).length
  coachSees === 1 ? ok('Marcus, a coach, reads it') : bad(`the coach reads ${coachSees} copies of the announcement`)
  const { data: parentRows } = await parent.from('messages').select('id').eq('channel_id', m.channel_id).like('body', `%${TAG}%`)
  const leaked = (parentRows ?? []).length
  leaked === 0 ? ok('Sam, a parent, sees nothing') : bad(`a parent read ${leaked} league announcement(s)`)
  const { data: anywhere } = await parent.from('messages').select('id').like('body', `%${TAG}%`)
  const anywhereN = (anywhere ?? []).length
  anywhereN === 0 ? ok(NOTICES ? 'and nowhere else either — a family in the competition reads no staff notice' : 'and it is in no channel a parent is in') : bad(`a parent can see it in ${anywhereN} channel(s)`)
}

await cleanup()
console.log(process.exitCode ? '\n\x1b[31mLEAGUE COMMS ARE WRONG\x1b[0m\n' : '\n\x1b[32mall good\x1b[0m\n')
