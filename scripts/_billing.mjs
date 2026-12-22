// Club billing, for suites (22 Dec 2026; 0520–0521).
//
// Billing is dormant: `billing_live` is false and no club is billed. A suite
// about billing never turns it on for the platform — squadroom-dev is also
// the live site's database, and the real clubs must never see a bill because
// a test ran. It puts a DEMO organisation in the PILOT instead (the setting
// `billing_pilot`: billing on for the organisations named and nobody else),
// and takes it out again:
//
//   import { pilotBilling } from './_billing.mjs'
//   const endPilot = await pilotBilling(admin, [DEMO_ACADEMY])
//   try { … } finally { await endPilot() }
//
// Everything a suite then does to the club's billing (its row, invoices,
// reminders, history, queued jobs, notifications, log lines) is removed by
// the function it gets back, and the settings are put back exactly as found.
import { DEMO_ACADEMY, RAVENS, DEMO_LEAGUE, REAL_ORGS } from './_orgs.mjs'

const DEMO = [DEMO_ACADEMY, RAVENS, DEMO_LEAGUE]

/** Refuses to go on when billing is live for the platform: a suite must not be the thing that changes a real club's bill. */
export async function billingIsDormant(admin) {
  const { data } = await admin.from('platform_settings').select('key, value').in('key', ['billing_live', 'billing_pilot'])
  const live = data?.find((r) => r.key === 'billing_live')?.value === true
  const pilot = Object.keys(data?.find((r) => r.key === 'billing_pilot')?.value ?? {})
  return { live, pilot }
}

async function wipe(admin, academyId, since) {
  await admin.from('org_billing_reminders').delete().eq('academy_id', academyId)
  await admin.from('org_billing_invoices').delete().eq('academy_id', academyId)
  await admin.from('org_billing_history').delete().eq('academy_id', academyId)
  await admin.from('org_billing').delete().eq('academy_id', academyId)
  await admin.from('notification_queue').delete().eq('academy_id', academyId).eq('kind', 'billing')
  await admin.from('billing_jobs').delete().contains('payload', { academy_id: academyId })
  await admin.from('activity_log').delete().eq('academy_id', academyId).gte('at', since).or('action.like.billing.%,action.like.coach_pro.%,action.like.feature.%,action.like.club_role.%')
}

/**
 * Put demo organisations in the billing pilot. Returns the function that
 * ends it: the pilot setting as it was, the markers refreshed, and every
 * billing row of those organisations removed (a demo club has none of its own).
 */
export async function pilotBilling(admin, academyIds = [DEMO_ACADEMY], { began = new Date().toISOString() } = {}) {
  for (const id of academyIds) {
    if (REAL_ORGS.includes(id) || !DEMO.includes(id)) throw new Error('billing is piloted on a demo organisation only')
  }
  const { live } = await billingIsDormant(admin)
  if (live) throw new Error('billing is LIVE on this platform: a suite does not run against it')
  const since = new Date().toISOString()
  const { data: was } = await admin.from('platform_settings').select('value').eq('key', 'billing_pilot').maybeSingle()
  const value = { ...(was?.value ?? {}) }
  for (const id of academyIds) value[id] = began
  const { error } = await admin.from('platform_settings').upsert({ key: 'billing_pilot', value }, { onConflict: 'key' })
  if (error) throw new Error(`could not start the pilot: ${error.message}`)
  const { error: e2 } = await admin.rpc('billing_refresh_markers')
  if (e2) throw new Error(`could not refresh the markers: ${e2.message}`)
  return async () => {
    for (const id of academyIds) await wipe(admin, id, since)
    if (was) await admin.from('platform_settings').update({ value: was.value }).eq('key', 'billing_pilot')
    else await admin.from('platform_settings').delete().eq('key', 'billing_pilot')
    await admin.rpc('billing_refresh_markers')
  }
}

/** Move a piloted club in time: its free start ended `days` ago (no subscription), so the ladder can be walked without waiting. */
export async function freeStartEnded(admin, academyId, days, hours = 2) {
  const at = new Date(Date.now() - days * 86400000 - hours * 3600000).toISOString()
  const { error } = await admin.from('org_billing').upsert({ academy_id: academyId, trial_ends_at: at, status: 'none', unpaid_since: null }, { onConflict: 'academy_id' })
  if (error) throw new Error(error.message)
  return at
}

/** The seven days' notice of the club's current episode, aged: as if it was sent `days` ago. */
export async function ageNotice(admin, academyId, days) {
  await admin.from('org_billing_reminders').update({ sent_at: new Date(Date.now() - days * 86400000).toISOString() }).eq('academy_id', academyId).eq('step', 'notice')
}

/** Thirty-one days unpaid with the notice given eight days ago: club set-up is read-only. */
export async function makeReadOnly(admin, academyId) {
  await admin.from('org_billing_reminders').delete().eq('academy_id', academyId)
  await freeStartEnded(admin, academyId, 31)
  await admin.rpc('queue_billing_reminders')
  await ageNotice(admin, academyId, 8)
  await admin.rpc('queue_billing_reminders')
}
