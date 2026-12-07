// Run: node --env-file=.env.local scripts/split-demo-from-nrifa.mjs [--dry]
//
// Demo and real, apart (Joey, 7 Dec 2026):
//   1. The club that was "NRIFA Football Academy" keeps every demo family,
//      team and season and becomes "Demo Academy" (/demo-academy). Its
//      entries in the demo competitions and the games written from them say
//      "Demo …" where they said "NRIFA …".
//   2. The demo "Sydney Premier League" becomes "Demo Premier League".
//   3. A fresh, empty "NRIFA Football Academy" (/nrifa) is created, owned by
//      joeylameri@outlook.com, with NRIFA's crest and colour.
//   4. It ends by checking that the real club holds no demo account.
// Dev only (scripts/_project.mjs guards the project). Safe to run again.
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { assertOurs } from './_project.mjs'
import { DEMO_ACADEMY, DEMO_LEAGUE, JOEY, REAL_NRIFA, demoAccountsIn } from './_orgs.mjs'

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
assertOurs(URL_)
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const DRY = process.argv.includes('--dry')

const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const note = (m) => console.log(`  \x1b[2m… ${m}\x1b[0m`)
const bad = (m) => { console.log(`  \x1b[31m✗\x1b[0m ${m}`); process.exitCode = 1 }
const must = (error, what) => { if (error) throw new Error(`${what}: ${error.message}`) }

const OLD_CLUB = 'NRIFA Football Academy'
const OLD_LEAGUE = 'Sydney Premier League'
const CLUB = 'Demo Academy'
const LEAGUE = 'Demo Premier League'

console.log(`\nDemo and real, apart${DRY ? ' (dry run: nothing is written)' : ''}\n`)

// --- 1 and 2: the demo's two organisations take their demo names ----------
const { data: before } = await admin.from('academies').select('id, name, slug, primary_colour, secondary_colour, timezone').in('id', [DEMO_ACADEMY, DEMO_LEAGUE])
const club = before?.find((a) => a.id === DEMO_ACADEMY)
const league = before?.find((a) => a.id === DEMO_LEAGUE)
if (!club || !league) { bad('the demo club or the demo league is missing'); process.exit(1) }

for (const [row, name, slug] of [[club, CLUB, 'demo-academy'], [league, LEAGUE, 'demo-premier-league']]) {
  if (row.name === name && row.slug === slug) { ok(`${name} is already named (/${slug})`); continue }
  if (!DRY) must((await admin.from('academies').update({ name, slug }).eq('id', row.id)).error, `renaming ${row.name}`)
  ok(`${row.name} (/${row.slug}) is now ${name} (/${slug})`)
}

// The names written elsewhere when the rows were made.
async function rewrite(table, column, filter, from, to, what) {
  const { data, error } = await filter(admin.from(table).select(`id, ${column}`)).like(column, `%${from}%`)
  must(error, what)
  for (const r of data ?? []) {
    const swapped = r[column].split(from).join(to)
    const next = swapped === 'Demo' ? CLUB : swapped
    if (!DRY) must((await admin.from(table).update({ [column]: next }).eq('id', r.id)).error, what)
  }
  ;(data ?? []).length ? ok(`${what}: ${data.length} renamed`) : note(`${what}: nothing left to rename`)
}
await rewrite('channels', 'name', (q) => q.eq('academy_id', DEMO_ACADEMY), OLD_CLUB, CLUB, "the demo club's own chats")
await rewrite('channels', 'name', (q) => q.eq('academy_id', DEMO_LEAGUE), OLD_LEAGUE, LEAGUE, "the demo league's own chats")
await rewrite('competitions', 'organiser', (q) => q.eq('organiser_id', DEMO_LEAGUE), OLD_LEAGUE, LEAGUE, 'who runs the demo seasons')
await rewrite('competitions', 'organiser', (q) => q.eq('organiser_id', DEMO_ACADEMY), OLD_CLUB, CLUB, "who runs the demo club's own competitions")
// A finished season refuses every write (0279) and "the league can reopen it
// for a correction". This is one: reopened, renamed, and put back exactly as
// it ended, with the day it ended unchanged.
{
  const { data: named } = await admin.from('competition_entries').select('competition_id').eq('academy_id', DEMO_ACADEMY).like('display_name', '%NRIFA%')
  const ids = [...new Set((named ?? []).map((e) => e.competition_id))]
  const { data: over } = ids.length ? await admin.from('competitions').select('id, name, ended_at').in('id', ids).eq('status', 'ended') : { data: [] }
  if (!DRY) for (const c of over ?? []) must((await admin.from('competitions').update({ status: 'active' }).eq('id', c.id)).error, `reopening ${c.name}`)
  try {
    await rewrite('competition_entries', 'display_name', (q) => q.eq('academy_id', DEMO_ACADEMY), 'NRIFA', 'Demo', "the demo club's teams in competitions")
  } finally {
    if (!DRY) for (const c of over ?? []) {
      must((await admin.from('competitions').update({ status: 'ended', ended_at: c.ended_at }).eq('id', c.id)).error, `closing ${c.name} again`)
      ok(`${c.name} was reopened for the rename and is ended again, as of ${c.ended_at}`)
    }
  }
}
// Another demo club's games against them (written from the entry's name).
await rewrite('events', 'title', (q) => q.neq('academy_id', REAL_NRIFA), 'NRIFA', 'Demo', 'game titles that named them')
await rewrite('events', 'opponent', (q) => q.neq('academy_id', REAL_NRIFA), 'NRIFA', 'Demo', 'opponents that named them')

// The gala day's public page.
{
  const { data: gala } = await admin.from('competitions').select('id').eq('organiser_id', DEMO_ACADEMY).eq('public_slug', 'nrifa-spring-gala').maybeSingle()
  if (gala) {
    if (!DRY) must((await admin.from('competitions').update({ public_slug: 'demo-spring-gala' }).eq('id', gala.id)).error, 'the gala day link')
    ok('Spring Gala Day is published at /c/demo-spring-gala')
  } else note('the gala day link is already /c/demo-spring-gala')
}

// --- 3: the real club ------------------------------------------------------
const { data: real } = await admin.from('academies').select('id, name, slug, logo_url').eq('id', REAL_NRIFA).maybeSingle()
if (real) ok(`${real.name} already exists (/${real.slug})`)
else {
  const { data: taken } = await admin.from('academies').select('id, name').eq('slug', 'nrifa').maybeSingle()
  if (taken && !DRY) { bad(`/nrifa still belongs to ${taken.name}`); process.exit(1) }
  if (!DRY) {
    must((await admin.from('academies').insert({
      id: REAL_NRIFA, name: OLD_CLUB, slug: 'nrifa', type: 'academy',
      two_step_required: false, primary_colour: club.primary_colour, secondary_colour: club.secondary_colour, timezone: club.timezone, created_by: JOEY,
    })).error, 'creating the real club')
    // As create_academy does: the founder is its owner, brought in by nobody.
    must((await admin.from('academy_members').insert({ academy_id: REAL_NRIFA, profile_id: JOEY, role: 'owner', status: 'active', invited_by: null })).error, 'making Joey its owner')
  }
  ok(`${OLD_CLUB} created (/nrifa), colour ${club.primary_colour}, owned by Joey`)
}
if (!DRY) {
  const { data: now } = await admin.from('academies').select('logo_url').eq('id', REAL_NRIFA).single()
  if (now.logo_url) ok('it has its crest')
  else {
    const path = `${REAL_NRIFA}/crest.svg`
    must((await admin.storage.from('club-logos').upload(path, readFileSync(new URL('../public/brand/nrifa-crest.svg', import.meta.url)), { contentType: 'image/svg+xml', upsert: true })).error, 'uploading the crest')
    const url = admin.storage.from('club-logos').getPublicUrl(path).data.publicUrl
    must((await admin.from('academies').update({ logo_url: url }).eq('id', REAL_NRIFA)).error, 'setting the crest')
    ok("NRIFA's crest is on it (its own copy)")
  }
}

// Two-step off, as the club had it under its old row ("NRIFA does not
// require it yet"). A new club starts with it on, and the code goes by text
// or email: with no Twilio or Resend key on the site nothing can carry one,
// and Joey's own account would be shut out of every screen. He turns it on
// in Settings → Club once docs/GO_LIVE.md is done; it is one way.
if (!DRY) {
  const { data: t } = await admin.from('academies').select('two_step_required').eq('id', REAL_NRIFA).single()
  const keys = Boolean(process.env.RESEND_API_KEY || process.env.TWILIO_VERIFY_SERVICE_SID)
  if (t.two_step_required && !keys) {
    must((await admin.from('academies').update({ two_step_required: false }).eq('id', REAL_NRIFA)).error, 'two-step off')
    ok('two-step is off on it until a code can be delivered')
  } else ok(t.two_step_required ? 'two-step is on (a key is set, so a code can be delivered)' : 'two-step is off on it until Joey turns it on')
}

// --- 4: what is in the real club ------------------------------------------
if (!DRY) {
  const { data: members } = await admin.from('academy_members').select('profile_id, role, status').eq('academy_id', REAL_NRIFA)
  const count = async (t) => (await admin.from(t).select('*', { count: 'exact', head: true }).eq('academy_id', REAL_NRIFA)).count ?? 0
  const [teams, players, events, programs] = await Promise.all(['teams', 'players', 'events', 'programs'].map(count))
  console.log(`\n  ${OLD_CLUB}: ${members?.length ?? 0} member(s) [${(members ?? []).map((m) => `${m.profile_id === JOEY ? 'Joey' : m.profile_id} ${m.role}`).join(', ')}], ${teams} teams, ${players} players, ${events} events, ${programs} programs`)
  const leaked = await demoAccountsIn(admin)
  leaked.length ? leaked.forEach(bad) : ok('no demo account is in the real club')
}
console.log('')
