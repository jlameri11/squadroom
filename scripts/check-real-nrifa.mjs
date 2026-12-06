// Run: node --env-file=.env.local scripts/check-real-nrifa.mjs
//
// The real NRIFA Football Academy holds no demo account (Joey, 7 Dec 2026).
// Read-only. Prints who is in the club by role, never a name, and fails if
// a demo account, a demo family's child or a demo squad is found in it.
import { createClient } from '@supabase/supabase-js'
import { assertOurs } from './_project.mjs'
import { DEMO_ACADEMY, DEMO_LEAGUE, JOEY, REAL_NRIFA, demoAccountsIn } from './_orgs.mjs'

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
assertOurs(URL_)
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => { console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }

console.log('\nThe real NRIFA, and the demo beside it\n')
const { data: orgs } = await admin.from('academies').select('id, name, slug').in('id', [REAL_NRIFA, DEMO_ACADEMY, DEMO_LEAGUE])
const by = Object.fromEntries((orgs ?? []).map((o) => [o.id, o]))
by[REAL_NRIFA]?.name === 'NRIFA Football Academy' && by[REAL_NRIFA].slug === 'nrifa' ? ok('NRIFA Football Academy exists at /nrifa') : bad(`the real club is ${JSON.stringify(by[REAL_NRIFA] ?? null)}`)
by[DEMO_ACADEMY]?.name === 'Demo Academy' ? ok('the demo club is called Demo Academy') : bad(`the demo club is called ${by[DEMO_ACADEMY]?.name}`)
by[DEMO_LEAGUE]?.name === 'Demo Premier League' ? ok('the demo league is called Demo Premier League') : bad(`the demo league is called ${by[DEMO_LEAGUE]?.name}`)

const { data: members } = await admin.from('academy_members').select('profile_id, role, status').eq('academy_id', REAL_NRIFA)
const owners = (members ?? []).filter((m) => m.role === 'owner' && m.status === 'active')
owners.some((m) => m.profile_id === JOEY) ? ok('Joey owns it') : bad('Joey is not an active owner of it')
const roles = {}
for (const m of members ?? []) roles[m.role] = (roles[m.role] ?? 0) + 1
console.log(`    members: ${Object.entries(roles).map(([r, n]) => `${n} ${r}`).join(', ') || 'none'}`)

const leaked = await demoAccountsIn(admin)
leaked.length ? leaked.forEach(bad) : ok('no demo account is in it')

// Nothing of the demo's was moved across: no squad, child or game carries a seeded id.
for (const t of ['teams', 'players', 'events', 'programs', 'channels']) {
  const { data, error } = await admin.from(t).select('id').eq('academy_id', REAL_NRIFA).limit(5000)
  if (error) bad(`${t}: ${error.message}`)
  else if ((data ?? []).some((r) => String(r.id).startsWith('00000000-0000-0000-'))) bad(`${t}: a seeded demo row is in the real club`)
}
// And no demo competition lists the real club.
const { data: entries } = await admin.from('competition_entries').select('id').eq('academy_id', REAL_NRIFA)
const { data: clubs } = await admin.from('competition_clubs').select('competition_id').eq('academy_id', REAL_NRIFA)
;(entries ?? []).length === 0 && (clubs ?? []).length === 0 ? ok('it is entered in no demo competition') : bad(`it has ${(entries ?? []).length} entries and ${(clubs ?? []).length} competition rows`)
console.log('')
