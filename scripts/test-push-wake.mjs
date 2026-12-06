import { createClient } from '@supabase/supabase-js'
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {auth:{persistSession:false}})
const ok=m=>console.log(`  \x1b[32m✓\x1b[0m ${m}`), bad=m=>{console.log(`  \x1b[31m✗\x1b[0m ${m}`);process.exitCode=1}
const head=m=>console.log(`\n${m}`)
const DEMO_ACADEMY='00000000-0000-0000-0000-0000000a0001'
const sleep=ms=>new Promise(r=>setTimeout(r,ms))

const { data: who } = await admin.from('profiles').select('id').limit(1).single()

async function enqueue(key, scheduledFor) {
  await admin.from('notification_queue').delete().eq('dedupe_key', key)
  const { data, error } = await admin.from('notification_queue').insert({
    academy_id: DEMO_ACADEMY, profile_id: who.id, kind: 'announcement',
    title: 'wake probe', body: 'probe', url: '/', scheduled_for: scheduledFor,
    dedupe_key: key,
  }).select('id').single()
  if (error) throw new Error(error.message)
  return data.id
}

// A due row that wakes nobody: put in for tomorrow (the trigger skips what
// is not due, and fires on insert only), then made due. Checks 5 and 6 count
// attempts on their own rows, and a row that wakes the real sender is claimed
// by it as well — attempts=2 after "one" claim (full runs, 30 Nov).
async function enqueueQuietly(key) {
  const id = await enqueue(key, new Date(Date.now() + 864e5).toISOString())
  const { error } = await admin.from('notification_queue').update({ scheduled_for: new Date(Date.now() - 60000).toISOString() }).eq('id', id)
  if (error) throw new Error(error.message)
  return id
}

// pg_net records every request it makes, which is the only way to see from
// here whether the database actually called out.
async function netCalls() {
  const { data } = await admin.rpc('recent_wake_calls')
  return data ?? []
}

const PROBE_ENDPOINT = 'https://probe.invalid/push-wake-test'

/**
 * A limit that covers the whole due queue. Since 0147 a claim takes every
 * due row, device or not; a fixed 200 can leave the probe behind older
 * rows that will never be sent. 0149 puts deliverable rows first, but the
 * no-device check in 6 has to reach its row regardless.
 */
async function deep() {
  const { count } = await admin.from('notification_queue')
    .select('*', { count: 'exact', head: true })
    .is('sent_at', null).lt('attempts', 5).lte('scheduled_for', new Date().toISOString())
  return (count ?? 100) + 50
}

/**
 * A device to deliver to.
 *
 * Checks 2 and 5 were asserting something that could not happen: the project
 * has 0 registered devices, `claim_notifications` only claims a row that has
 * a live subscription behind it, and so `attempts` could never move. The test
 * read as "push-now did not drain" when the truth was "there was nothing to
 * drain to".
 *
 * The endpoint is deliberately unreachable. We are testing the CLAIM — that
 * the database hands a row over and counts the attempt — not Apple's or
 * Google's servers, which a test must never depend on.
 */
async function addProbeDevice() {
  await admin.from('push_subscriptions').delete().eq('endpoint', PROBE_ENDPOINT)
  const { data, error } = await admin.from('push_subscriptions').insert({
    profile_id: who.id, platform: 'web', endpoint: PROBE_ENDPOINT,
    p256dh: 'probe', auth: 'probe',
  }).select('id').single()
  if (error) throw new Error(`could not add a probe device: ${error.message}`)
  return data.id
}
const removeProbeDevice = () =>
  admin.from('push_subscriptions').delete().eq('endpoint', PROBE_ENDPOINT)

const device = await addProbeDevice()

// THE WAKE-UP IS DEBOUNCED TO ONE CALL PER 15 SECONDS, which is the whole
// point of it — an announcement to 300 parents must wake Netlify once. But it
// means this suite cannot assume the window is free: run inside a full
// `test:all` and another suite's notification has usually just spent it, so
// check 1 failed with "the trigger did not fire" and passed when run alone.
//
// Same family of mistake as the global-count rule in CLAUDE.md: the thing
// being measured is shared. Wait for the window, so the probe owns it.
await sleep(16000)

head('1. Something due now wakes Netlify')
// Count calls by id, never by the length of the list: recent_wake_calls is
// a rolling ten minutes, so a call ageing out mid-check made the list one
// shorter and check 3 read "woke -1 times" (full run, 30 Nov).
const newest = (rows) => rows.reduce((m, r) => Math.max(m, Number(r.id)), 0)
const since = (rows, id) => rows.filter((r) => Number(r.id) > id)
// The trigger wakes the sender at most once per 15 seconds (0057). In a full
// run another suite's notification may have woken it a moment ago, and then
// this probe is — correctly — not a second call: "the trigger did not fire"
// (full run, 30 Nov). Wait out the quiet window first.
{
  const last = (await netCalls()).reduce((m, r) => Math.max(m, new Date(r.created).getTime()), 0)
  const wait = last + 17000 - Date.now()
  if (wait > 0) await sleep(Math.min(wait, 17000))
}
const before = newest(await netCalls())
const id1 = await enqueue('wake-probe-now', new Date().toISOString())
// pg_net answers on its own worker; in a busy full run the record of the
// call can land well after six seconds (full run #23). Look for it, up to
// twenty seconds, rather than once.
let after = await netCalls()
for (let waited = 0; since(after, before).length === 0 && waited < 20000; waited += 1000) {
  await sleep(1000)
  after = await netCalls()
}
since(after, before).length > 0
  ? ok(`the database called out: HTTP ${after[0].status_code}`)
  : bad('no outbound request — the trigger did not fire')

head('2. The row is claimed and attempted without any schedule running')
await sleep(4000)
const { data: probe } = await admin.from('notification_queue')
  .select('attempts, sent_at').eq('id', id1).single()
// attempts, not sent_at: the probe endpoint cannot receive anything, and a
// test that waited for a real delivery would depend on a push provider.
probe.attempts > 0
  ? ok(`attempts=${probe.attempts} — push-now drained it within seconds, not minutes`)
  : bad('the queue row was never claimed')

head('3. A reminder scheduled for tomorrow wakes nothing')
const quietBefore = newest(await netCalls())
await enqueue('wake-probe-later', new Date(Date.now() + 864e5).toISOString())
await sleep(6000)
const woke = since(await netCalls(), quietBefore).length
woke === 0
  ? ok('no outbound request for a notification that is not due yet')
  : bad(`woke ${woke} times for a future reminder`)

head('4. A burst of notifications wakes it once, not once per row')
const burstBefore = newest(await netCalls())
const rows = Array.from({length: 40}, (_, i) => ({
  academy_id: DEMO_ACADEMY, profile_id: who.id, kind: 'announcement',
  title: 'burst', body: 'b', url: '/', scheduled_for: new Date().toISOString(),
  dedupe_key: `wake-burst-${i}`,
}))
await admin.from('notification_queue').delete().like('dedupe_key', 'wake-burst-%')
await admin.from('notification_queue').insert(rows)
await sleep(6000)
const burst = since(await netCalls(), burstBefore).length
burst <= 1
  ? ok(`40 notifications in one statement → ${burst} wake call`)
  : bad(`40 rows produced ${burst} calls to Netlify`)

// 0131. Claiming used to be a data-modifying CTE inside a `language sql`
// function, which postgres is free to INLINE into the caller's query — and
// once inlined, how many times it runs is up to that plan. Measured on the
// same row: zero increments through PostgREST, two when wrapped in count(*).
// The retry cap is `attempts < 5`, so a counter that never moves is a cap
// that never engages and an undeliverable row is re-claimed for ever.
//
// This calls it THE WAY THE APP DOES — lib/push/drain.ts uses supabase.rpc —
// because a test that ran the SQL directly would have passed throughout.
head('5. Claiming through the RPC counts exactly one attempt (0131)')
const id5 = await enqueueQuietly('wake-probe-claim')
const { data: firstClaim, error: claimErr } = await admin.rpc('claim_notifications', { p_limit: await deep() })
if (claimErr) bad(`claim_notifications failed: ${claimErr.message}`)
const returnedOurs = (firstClaim ?? []).filter(r => r.id === id5).length
const attemptsAfterOne = (await admin.from('notification_queue')
  .select('attempts').eq('id', id5).single()).data?.attempts
returnedOurs === 1
  ? ok('the row is handed over once, with its device')
  : bad(`expected our row back once, got it ${returnedOurs} times`)
attemptsAfterOne === 1
  ? ok('attempts=1 after one call — not 0, and not 2')
  : bad(`attempts=${attemptsAfterOne} after a single RPC, expected exactly 1`)

await admin.rpc('claim_notifications', { p_limit: await deep() })
const attemptsAfterTwo = (await admin.from('notification_queue')
  .select('attempts').eq('id', id5).single()).data?.attempts
attemptsAfterTwo === 2
  ? ok('a second call makes it 2, so the attempts < 5 cap can engage')
  : bad(`attempts=${attemptsAfterTwo} after two RPCs, expected 2`)

head('6. A notification for somebody with no device is still claimed and counted')
// 0147, reversing 0131's choice. test-notifications had already decided
// this: the cap exists to stop a stuck row, and a row never claimed is the
// stuck row. It is tried five times and left; nothing is returned to send.
await removeProbeDevice()
const id6 = await enqueueQuietly('wake-probe-nodevice')
const { data: returned } = await admin.rpc('claim_notifications', { p_limit: await deep() })
const noDevice = (await admin.from('notification_queue')
  .select('attempts').eq('id', id6).single()).data?.attempts
// At least once, not exactly once: enqueuing a due row also wakes the real
// sender when its 15-second window is open, and it then claims the row too
// (attempts=2 in the full run of 30 Nov). Counted is the point; by whom is not.
noDevice >= 1
  ? ok('claimed and counted, so the attempts < 5 cap can end it')
  : bad(`attempts=${noDevice} for a profile with no registered device`)
;(returned ?? []).some((r) => r.id === id6)
  ? bad('a row with no device was handed over to send')
  : ok('and nothing was handed over to send — there is nowhere to send it')

await admin.from('notification_queue').delete().like('dedupe_key', 'wake-%')
await removeProbeDevice()
void device
console.log('\ncleaned up\n')
