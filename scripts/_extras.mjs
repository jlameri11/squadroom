// The features a club has, for suites (1 Dec 2026; 0307, 0321).
//
// A feature outside the core is on only once the organisation added it, and
// the demo clubs have added none — they look the way a new club does. A
// suite about Kit, Polls or the Referees tab therefore needs the feature
// there first:
//
//   · `npm run test:all` lends every feature to every organisation for the
//     length of the run and takes back exactly what it lent (lendAll);
//   · a suite run on its own may do the same for itself (lendAll too);
//   · the suites about the lean defaults want the opposite — the bare club —
//     and clear the list for their organisations while they look (bare).
//
// Either way the list is put back as it was found.
import { REAL_ORGS } from './_orgs.mjs'

export const ALL_EXTRAS = [
  'kit', 'sponsors', 'rosters', 'programs', 'club_health', 'activity', 'discipline', 'referees', 'referee_pay',
  'past_seasons', 'head_to_head', 'venues', 'imports', 'game_day', 'match_photos', 'match_video', 'player_of_match',
  'development', 'polls', 'scheduled_messages', 'scan', 'active_kids', 'card_fee_passthrough', 'find_a_club',
  'role_requests', 'accreditations', 'team_creator', 'fixture_flowing', 'ladder_breakdown', 'respect_marks',
  'competition_links', 'live_today',
  'offers', 'conduct_deposits',
  // Coach Pro's (0450): a club's switch each; the team's Coach Pro is lent separately (scripts/_coach-pro.mjs).
  'match_board', 'lineup_planner', 'safety_gates', 'concussion_standdown', 'playbook', 'idp',
  'fitness_testing', 'training_load', 'career_record', 'coach_dashboard',
  // Agent 1, club admin (hiro items 10–13, 15, 16, 36).
  'kit_orders', 'xero_export', 'compliance', 'rollover_wizard', 'squad_view', 'season_analysis', 'club_site', 'player_profile', 'notice_nudge',
  // hiro item 21 (0400).
  'leaderboards',
  // The master brief, Agent 5 (0570): taking it back ends any login a suite left approved.
  'player_accounts',
  // hiro Part 2, team management (items 17–24; 0600–0606).
  'chat_groups', 'attendance_reasons', 'branded_alerts', 'potm_voting', 'video_clips', 'match_kit', 'official_duties',
]

/** Lend every feature to every organisation (or the ones named). Returns the function that takes them back. */
export async function lendAll(admin, academyIds) {
  let ids = academyIds
  if (!ids) {
    // Never a real club: a suite neither reads nor writes one (7 Dec 2026).
    const { data } = await admin.from('academies').select('id')
    ids = (data ?? []).map((a) => a.id).filter((id) => !REAL_ORGS.includes(id))
  }
  const { data: have } = await admin.from('academy_extras').select('academy_id, feature').in('academy_id', ids)
  const had = new Set((have ?? []).map((r) => `${r.academy_id}:${r.feature}`))
  const lent = ids.flatMap((id) => ALL_EXTRAS.filter((f) => !had.has(`${id}:${f}`)).map((f) => ({ academy_id: id, feature: f })))
  for (let i = 0; i < lent.length; i += 500) {
    const { error } = await admin.from('academy_extras').upsert(lent.slice(i, i + 500), { onConflict: 'academy_id,feature', ignoreDuplicates: true })
    if (error) throw new Error(`could not lend the features: ${error.message}`)
  }
  return async () => {
    for (const id of ids) {
      const mine = lent.filter((r) => r.academy_id === id).map((r) => r.feature)
      if (mine.length) await admin.from('academy_extras').delete().eq('academy_id', id).in('feature', mine)
    }
  }
}

/** The bare club: nothing added, for the organisations named (or all of them). Returns the function that puts the list back. */
export async function bare(admin, ids) {
  let academyIds = ids
  if (!academyIds) {
    const { data } = await admin.from('academies').select('id')
    academyIds = (data ?? []).map((a) => a.id).filter((id) => !REAL_ORGS.includes(id))
  }
  const { data: rows } = await admin.from('academy_extras').select('*').in('academy_id', academyIds)
  if (rows?.length) await admin.from('academy_extras').delete().in('academy_id', academyIds)
  return async () => {
    await admin.from('academy_extras').delete().in('academy_id', academyIds)
    for (let i = 0; i < (rows?.length ?? 0); i += 500) await admin.from('academy_extras').insert(rows.slice(i, i + 500))
  }
}
