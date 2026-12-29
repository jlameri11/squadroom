// A team's Coach Pro, for suites (20 Dec 2026; 0450).
//
// Coach Pro is a paid add-on per team, and no demo team has it — the demo
// looks the way a new club does. A suite about a Coach Pro feature (hiro
// items 25–35) needs TWO things on: the club's switch for the feature
// (scripts/_extras.mjs: lendAll, or one row in academy_extras) and the
// team's Coach Pro, which is lent here without Stripe:
//
//   import { lendCoachPro } from './_coach-pro.mjs'
//   const takeBack = await lendCoachPro(admin, TEAM_ID)
//   try { … } finally { await takeBack() }
//
// It goes through the database's own door (`comp_coach_pro`, the service
// role), so the gate the suite then meets is the real one. The team's row,
// its history and the club's activity log are put back exactly as found.
// Demo organisations only (scripts/_orgs.mjs).
import { REAL_ORGS } from './_orgs.mjs'

/** Everything about a team's Coach Pro, to put back later. */
async function snapshot(admin, teamId) {
  const { data: row } = await admin.from('team_coach_pro').select('*').eq('team_id', teamId).maybeSingle()
  const { data: history } = await admin.from('team_coach_pro_history').select('id').eq('team_id', teamId)
  const { data: log } = await admin.from('activity_log').select('id').eq('subject_id', teamId).like('action', 'coach_pro.%')
  return { row: row ?? null, history: new Set((history ?? []).map((h) => h.id)), log: new Set((log ?? []).map((l) => l.id)) }
}

/** Put a team's Coach Pro back to a snapshot: the row as it was, and only the history and log rows made since removed. */
export async function restoreCoachPro(admin, teamId, was) {
  await admin.from('team_coach_pro').delete().eq('team_id', teamId)
  if (was.row) await admin.from('team_coach_pro').insert(was.row)
  const { data: history } = await admin.from('team_coach_pro_history').select('id').eq('team_id', teamId)
  const newHistory = (history ?? []).map((h) => h.id).filter((id) => !was.history.has(id))
  if (newHistory.length) await admin.from('team_coach_pro_history').delete().in('id', newHistory)
  const { data: log } = await admin.from('activity_log').select('id').eq('subject_id', teamId).like('action', 'coach_pro.%')
  const newLog = (log ?? []).map((l) => l.id).filter((id) => !was.log.has(id))
  if (newLog.length) await admin.from('activity_log').delete().in('id', newLog)
}

export { snapshot as snapshotCoachPro }

/**
 * Lend Coach Pro to a team (comped, no Stripe). Returns the function that
 * takes it back. `until`: an ISO time it runs to (default: no end).
 */
export async function lendCoachPro(admin, teamId, { until = null, reason = 'lent to a suite' } = {}) {
  const { data: team } = await admin.from('teams').select('academy_id').eq('id', teamId).maybeSingle()
  if (!team) throw new Error(`no such team: ${teamId}`)
  if (REAL_ORGS.includes(team.academy_id)) throw new Error('a suite never touches a real club')
  const was = await snapshot(admin, teamId)
  const { error } = await admin.rpc('comp_coach_pro', { p_team: teamId, p_until: until, p_reason: reason, p_on: true })
  if (error) throw new Error(`could not lend Coach Pro: ${error.message}`)
  return () => restoreCoachPro(admin, teamId, was)
}

/**
 * Hold some of a club's switches OFF for a suite (the full run lends every
 * switch): a suite about the match board saves a result on a team with Coach
 * Pro, and with `safety_gates` on that result would wait for its check
 * (0462). Returns the function that puts back exactly the rows it removed.
 */
export async function holdOff(admin, academyId, features) {
  if (REAL_ORGS.includes(academyId)) throw new Error('a suite never touches a real club')
  const { data } = await admin.from('academy_extras').select('*').eq('academy_id', academyId).in('feature', features)
  const rows = data ?? []
  if (rows.length) await admin.from('academy_extras').delete().eq('academy_id', academyId).in('feature', features)
  return async () => {
    for (const r of rows) await admin.from('academy_extras').upsert(r, { onConflict: 'academy_id,feature', ignoreDuplicates: true })
  }
}

// ---------------------------------------------- a failed card, and a team that goes (0521, 0608)

/**
 * What the server records after Stripe, without Stripe: `coach_pro_record`
 * through the service role with a made-up subscription id (`sub_suite_…`).
 * Returns the function's word (added, past_due, renewed, same, cancelled, stale).
 */
export async function recordCoachPro(admin, teamId, status, { sub = 'sub_suite_grace', profile = null, days = 30, customer = 'cus_suite' } = {}) {
  const { data, error } = await admin.rpc('coach_pro_record', {
    p_team: teamId, p_status: status, p_profile: profile, p_customer: customer, p_subscription: sub, p_session: null,
    p_period_end: new Date(Date.now() + days * 864e5).toISOString(), p_cancel_at_period_end: false, p_price_cents: 1000, p_currency: 'aud', p_interval: 'month',
  })
  if (error) throw new Error(`coach_pro_record: ${error.message}`)
  return data
}

/**
 * THE SUITE'S CLOCK for the grace: the gate reads one stored day
 * (`team_coach_pro.past_due_since`) against now(), so "N days after the card
 * failed" is that day moved N days back — nothing else is touched and no
 * function is called, which is exactly what "no webhook arrived" means.
 */
export async function failedDaysAgo(admin, teamId, days) {
  const { error } = await admin.from('team_coach_pro').update({ past_due_since: new Date(Date.now() - days * 864e5).toISOString() }).eq('team_id', teamId)
  if (error) throw new Error(error.message)
}

/** The cancellations waiting (or done) for these subscriptions or this team, oldest first. */
export async function cancelRequests(admin, { subscription, teamId }) {
  let q = admin.from('billing_jobs').select('id, payload, attempts, done_at, last_error, result').eq('kind', 'cancel_coach_pro')
  q = subscription ? q.eq('payload->>subscription', subscription) : q.eq('payload->>team_id', teamId)
  const { data } = await q.order('id')
  return data ?? []
}
