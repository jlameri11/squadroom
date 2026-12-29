// Analysis Pro, for suites (22 Dec 2026; 0523).
//
// Analysis Pro is not on sale (`analysis_pro_live` is false). A suite never
// puts it on sale for the platform — squadroom-dev is also the live site's
// database. It puts a DEMO club's families in the PILOT (the setting
// `analysis_pro_pilot`) and takes them out again, and gives a child Analysis
// Pro without a shop through the database's own door (`comp_analysis_pro`,
// the service role):
//
//   import { pilotAnalysisPro, lendAnalysisPro } from './_analysis-pro.mjs'
//   const endPilot = await pilotAnalysisPro(admin, [DEMO_ACADEMY])
//   const takeBack = await lendAnalysisPro(admin, 'player', LEO)
//   try { … } finally { await takeBack(); await endPilot() }
//
// endPilot also removes everything a suite's people made under it: their
// entitlements, intents, own children, logged games, the queue's rows and
// the messages about them.
import { DEMO_ACADEMY, RAVENS, DEMO_LEAGUE, REAL_ORGS } from './_orgs.mjs'

const DEMO = [DEMO_ACADEMY, RAVENS, DEMO_LEAGUE]

export async function analysisProIsOff(admin) {
  const { data } = await admin.from('platform_settings').select('key, value').in('key', ['analysis_pro_live', 'analysis_pro_pilot'])
  return { live: data?.find((r) => r.key === 'analysis_pro_live')?.value === true, pilot: Object.keys(data?.find((r) => r.key === 'analysis_pro_pilot')?.value ?? {}) }
}

/** Everything of Analysis Pro belonging to these accounts and these clubs' players, gone. */
export async function wipeAnalysisPro(admin, { profiles = [], academies = [] } = {}) {
  for (const id of profiles) {
    await admin.from('family_games').delete().eq('owner_id', id)
    await admin.from('analysis_pro_intents').delete().eq('buyer_id', id)
    const { data: kids } = await admin.from('family_children').select('id').eq('owner_id', id)
    for (const k of kids ?? []) await admin.from('child_analysis_pro').delete().eq('family_child_id', k.id)
    await admin.from('family_children').delete().eq('owner_id', id)
    await admin.from('child_analysis_pro').delete().eq('buyer_id', id)
    await admin.from('notification_queue').delete().eq('profile_id', id).eq('kind', 'analysis_pro')
  }
  for (const a of academies) {
    if (REAL_ORGS.includes(a)) throw new Error('a suite never touches a real club')
    await admin.from('child_analysis_pro').delete().eq('academy_id', a)
    await admin.from('analysis_pro_intents').delete().eq('academy_id', a)
  }
  await admin.from('billing_jobs').delete().in('kind', ['end_analysis_pro', 'cancel_analysis_pro']).like('dedupe_key', '%sub_suite_%')
}

/** Put demo clubs' families in the Analysis Pro pilot. Returns the function that ends it and tidies. */
export async function pilotAnalysisPro(admin, academyIds = [DEMO_ACADEMY], { profiles = [] } = {}) {
  for (const id of academyIds) {
    if (REAL_ORGS.includes(id) || !DEMO.includes(id)) throw new Error('Analysis Pro is piloted on a demo organisation only')
  }
  const { live } = await analysisProIsOff(admin)
  if (live) throw new Error('Analysis Pro is ON SALE on this platform: a suite does not run against it')
  const { data: was } = await admin.from('platform_settings').select('value').eq('key', 'analysis_pro_pilot').maybeSingle()
  const value = { ...(was?.value ?? {}) }
  for (const id of academyIds) value[id] = new Date().toISOString()
  const { error } = await admin.from('platform_settings').upsert({ key: 'analysis_pro_pilot', value }, { onConflict: 'key' })
  if (error) throw new Error(`could not start the pilot: ${error.message}`)
  const { error: e2 } = await admin.rpc('analysis_pro_refresh_markers')
  if (e2) throw new Error(`could not refresh the markers: ${e2.message}`)
  return async () => {
    await wipeAnalysisPro(admin, { profiles, academies: academyIds })
    if (was) await admin.from('platform_settings').update({ value: was.value }).eq('key', 'analysis_pro_pilot')
    else await admin.from('platform_settings').delete().eq('key', 'analysis_pro_pilot')
    await admin.rpc('analysis_pro_refresh_markers')
  }
}

/** Give a child Analysis Pro (comped, no shop). kind: 'player' | 'own'. Returns the function that takes it back. */
export async function lendAnalysisPro(admin, kind, id, { until = null, reason = 'lent to a suite' } = {}) {
  const { error } = await admin.rpc('comp_analysis_pro', { p_kind: kind, p_id: id, p_until: until, p_reason: reason, p_on: true })
  if (error) throw new Error(`could not lend Analysis Pro: ${error.message}`)
  return async () => {
    const col = kind === 'player' ? 'player_id' : 'family_child_id'
    await admin.from('child_analysis_pro').delete().eq(col, id).eq('source', 'comp')
  }
}

/** What a shop would report, recorded as the server records it (no shop is called). Returns the answer's { action, entitlement, double }. */
export async function recordPurchase(admin, intent, source, over = {}) {
  // To the day, so the same purchase recorded twice is the same news.
  const now = Math.floor(Date.now() / 86400000) * 86400000
  const { data, error } = await admin.rpc('analysis_pro_record', { p: {
    intent, source, status: 'active', plan: 'month',
    period_start: new Date(now).toISOString(), period_end: new Date(now + 30 * 86400000).toISOString(), cancel_at_period_end: false,
    price_cents: 600, currency: 'aud',
    customer: source === 'stripe' ? 'cus_suite_ap' : null,
    subscription: source === 'stripe' ? `sub_suite_ap_${intent.slice(0, 8)}` : null,
    product_id: source === 'apple' ? 'analysis_pro.child1.monthly' : source === 'google' ? 'analysis_pro_child1' : null,
    original_id: source === 'stripe' ? null : `suite_${source}_${intent.slice(0, 8)}`,
    ...over,
  } })
  if (error) throw new Error(`could not record the purchase: ${error.message}`)
  return data
}
