'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { getOrg } from '@/lib/org'
import { useSimple } from '@/lib/simple'

/**
 * The feature switches (Joey, 10 Nov 2026; docs/SIMPLICITY.md; 0242).
 *
 * Core needs no switch: chat and notices, fixtures and availability, team
 * sheets and match sheets, registration and payments, roles, safeguarding,
 * branding, offline scores, "Message the club". Everything else is here,
 * with the one line Settings → Features shows. A switch is ON unless the
 * organisation turned it off; when it is off, nothing of the feature is
 * rendered — no empty tab, button or settings row (`<WhenOn>`, `useFeatures`).
 * The database holds only what is off (`features_off`, `set_feature`).
 */
export type FeatureKey =
  | 'player_of_match' | 'sponsors' | 'fixture_flowing' | 'development' | 'referee_self_appoint' | 'referee_pay'
  | 'training_slots' | 'trial_ratings' | 'duty_roster' | 'team_creator' | 'blue_cards' | 'ladder_breakdown'
  | 'find_a_club' | 'card_fee_passthrough' | 'active_kids' | 'scheduled_messages' | 'digest'
  | 'helpers' | 'match_photos' | 'kit' | 'match_video' | 'respect_marks' | 'polls' | 'scan'
  | 'club_health' | 'game_day' | 'accreditations' | 'role_requests' | 'bans' | 'registrations_csv'
  // The lean app's own (0307): parts of the old app that were core and are now added from More.
  | 'rosters' | 'activity' | 'discipline' | 'past_seasons' | 'head_to_head' | 'programs' | 'venues' | 'imports' | 'referees'
  // The hiro work (20 Dec 2026; docs/HIRO_BUILD.md): each new or upgraded feature, off until added.
  | 'competition_links' | 'live_today'
  // hiro items 8 and 9 (0361–0366): offers after a trial; the signed Code of Conduct and deposits.
  | 'offers' | 'conduct_deposits'
  // Coach Pro (0450): the coaching and development features. Each is a club's switch like any other AND needs
  // the team's Coach Pro (lib/coach-pro.ts, components/coach-pro-lock.tsx). Listed in PRO_FEATURES below.
  | 'match_board' | 'lineup_planner' | 'safety_gates' | 'concussion_standdown' | 'playbook' | 'idp'
  | 'fitness_testing' | 'training_load' | 'career_record' | 'coach_dashboard'
  // Agent 1, club admin (hiro items 10–13, 15, 16, 36): each key is added here with its item.
  | 'kit_orders' | 'xero_export' | 'compliance' | 'rollover_wizard' | 'squad_view' | 'season_analysis' | 'club_site' | 'player_profile' | 'notice_nudge'
  // hiro item 21 (0400): season leaderboards. A club's switch, free (not Coach Pro).
  | 'leaderboards'
  // The master brief (22 Dec 2026), Agent 5: a 13–17 player's own login, with a parent's yes (0570–0571).
  | 'player_accounts'
  // hiro Part 2, team management (items 17–24; 0600–0606). A club's switch each, free (not Coach Pro).
  // `match_video` above is item 22's other half: the moments on a game's video need both.
  | 'chat_groups' | 'attendance_reasons' | 'branded_alerts' | 'potm_voting' | 'video_clips' | 'match_kit' | 'official_duties'

export const FEATURES: { key: FeatureKey; label: string; what: string; builtYet?: false }[] = [
  { key: 'registrations_csv', label: 'Registrations spreadsheet', what: 'Download the registrations as a CSV with a column per question — the whole club or one program. For the staff and the Registrar.' },
  { key: 'bans', label: 'Bans', what: 'The club or the league bans a person for a period with a reason: no answering for games, no posting, no team sheet while it runs. On the Welfare screen and the league’s Discipline tab.' },
  { key: 'role_requests', label: 'Role requests', what: 'A member asks to be a coach, manager, volunteer, referee or committee member from Settings; the committee approves or declines under Requests. Nothing opens until they do.' },
  { key: 'accreditations', label: 'Coaching accreditation', what: 'Course certificates with dates on the Checks screen; the person and the club reminded thirty days out.' },
  { key: 'game_day', label: 'Game day (the Saturday view)', what: 'Every game today across the club by ground: called off, live, finished, squads short, nobody in charge, referees and team sheets missing.' },
  { key: 'club_health', label: 'Club health', what: 'One card for the committee: families joined per squad, squads with nobody in front of them, checks running out, PlayFootball not done.' },
  { key: 'player_of_match', label: 'Player of the Match', what: 'The coach picks one after a game; the squad’s families see it.' },
  { key: 'sponsors', label: 'Sponsors', what: 'Your sponsors on the match centre and the share cards. Squadroom takes nothing.' },
  { key: 'fixture_flowing', label: 'Fixture Flowing', what: 'A window in which a home club may move its own game before the draw locks.' },
  { key: 'development', label: 'Player stats and development notes', what: 'Coaches’ notes, ratings and clips on the player card; a family reads what is shared.' },
  { key: 'referee_self_appoint', label: 'Referee self-appointment', what: 'Referees take open games themselves instead of waiting to be appointed.' },
  { key: 'referee_pay', label: 'Referee pay tracker', what: 'What each referee is owed per game, and marking a run paid. Tracking only.' },
  { key: 'training_slots', label: 'Training-ground slots', what: 'Weekly training on a pitch or half-pitch: clashes and closed hours refused, the slot on the team page and in every session.' },
  { key: 'trial_ratings', label: 'Trial ratings and grading', what: 'Coaches rate players privately at a trial (1–5 and a note); the coordinator pencils teams and publishes them in one message per family.' },
  { key: 'duty_roster', label: 'Team duty rotation', what: 'Oranges, linesperson, kit wash — one family per duty per game, the fewest turns first, with swaps asked for in the chat.' },
  { key: 'team_creator', label: 'Team Creator', what: 'A captain enters a team of their own from the public page; once accepted they get a code, teammates join with it and pay their share (or the captain pays), and the team lives with the organiser.' },
  { key: 'blue_cards', label: 'Blue cards (sin bin)', what: 'Recorded on the match sheet with the minute shown and the minute back on, where a league turns them on in its discipline rules.' },
  { key: 'ladder_breakdown', label: 'Ladder breakdown', what: 'Tap a ladder row to see how every point was earned: each game with its points, forfeits named, the league’s adjustments with their reasons — on the league’s page and the public match centre.' },
  { key: 'find_a_club', label: 'Find a club', what: 'Be listed on Squadroom’s public Find a club page (by name or suburb) while you have something open to register for. Your suburb is set in Settings → Club.' },
  { key: 'card_fee_passthrough', label: 'Card-fee pass-through', what: 'Lets the club pass Stripe’s card fee (1.7% + 30c) on to families, shown as its own line before paying. The club turns it on in Settings → Club; off by default there too.' },
  { key: 'active_kids', label: 'Active & Creative Kids vouchers', what: 'The NSW voucher at checkout ($50 off, once the club says it is a provider in Settings → Club), and the Treasurer’s list to redeem in Service NSW.' },
  { key: 'scheduled_messages', label: 'Scheduled messages', what: '“Send later…” in the composer: a message posted at a chosen time.' },
  { key: 'digest', label: 'Digest', what: 'Bundle ordinary chat into one notification every 10, 30 or 60 minutes.' },
  { key: 'helpers', label: 'Helpers wanted', what: 'Jobs on a game day — canteen, BBQ, linesman — that families put their hand up for.' },
  { key: 'match_photos', label: 'Game photos', what: 'The coach adds photos after a game; only the squad sees them, and any family can take one down.' },
  { key: 'kit', label: 'Kit list', what: 'Sizes per player and what to order.' },
  { key: 'match_video', label: 'Game video', what: 'A link or upload per played game, for the squad.' },
  { key: 'respect_marks', label: 'Respect marks', what: 'Behaviour marks after a game, for the league’s dashboard; never public.' },
  { key: 'polls', label: 'Polls', what: 'A question with options in a chat; members vote.' },
  { key: 'scan', label: 'Scan a draw', what: 'A screenshot of a fixture list read into the calendar.' },
]

/**
 * The lean app's list (the simplicity rebuild, 30 Nov 2026; 0307): what More →
 * Add features offers, in the order it offers it, each with a name of a few
 * words and one short line. Everything here is OFF until the organisation
 * adds it; the keys shared with FEATURES above are the same features.
 */
export const EXTRAS: { key: FeatureKey; label: string; what: string; for?: 'club' | 'league'; pro?: true }[] = [
  { key: 'kit', label: 'Kit list', what: 'Sizes and what to order.', for: 'club' },
  { key: 'sponsors', label: 'Sponsors', what: 'Logos on your public pages.' },
  { key: 'rosters', label: 'Rosters', what: 'Duties and helpers by game.', for: 'club' },
  { key: 'programs', label: 'Programs', what: 'Camps, trials and holiday clinics.', for: 'club' },
  { key: 'club_health', label: 'Club health', what: 'One card on how the club is going.', for: 'club' },
  { key: 'activity', label: 'Activity log', what: 'Who changed what.' },
  { key: 'discipline', label: 'Discipline', what: 'Cards, suspensions and bans.' },
  { key: 'referees', label: 'Referees', what: 'Appoint a referee to each game.', for: 'league' },
  { key: 'referee_pay', label: 'Referee payments', what: 'What each referee is owed.', for: 'league' },
  { key: 'past_seasons', label: 'Past seasons', what: 'Old draws, results and ladders.' },
  { key: 'head_to_head', label: 'Head to head', what: 'Two teams’ meetings this season.' },
  { key: 'venues', label: 'Grounds and pitches', what: 'Fields, hours and training slots.' },
  { key: 'imports', label: 'Import a file', what: 'Fixtures or players from a spreadsheet.' },
  { key: 'game_day', label: 'Game day', what: 'Every game today, by ground.', for: 'club' },
  { key: 'match_photos', label: 'Game photos', what: 'Photos for the squad only.', for: 'club' },
  { key: 'match_video', label: 'Game video', what: 'A link or upload per game.', for: 'club' },
  { key: 'player_of_match', label: 'Player of the Match', what: 'The coach picks one.', for: 'club' },
  { key: 'development', label: 'Player notes', what: 'Coaches’ notes and ratings.', for: 'club' },
  { key: 'polls', label: 'Polls', what: 'A question in a chat.' },
  { key: 'scheduled_messages', label: 'Send later', what: 'A message posted at a set time.' },
  { key: 'scan', label: 'Scan a draw', what: 'A screenshot read into the calendar.', for: 'club' },
  { key: 'active_kids', label: 'Active Kids vouchers', what: '$50 NSW voucher at checkout.', for: 'club' },
  { key: 'card_fee_passthrough', label: 'Card fee', what: 'Pass the card fee on to families.', for: 'club' },
  { key: 'find_a_club', label: 'Find a club', what: 'Be listed on Squadroom’s search.', for: 'club' },
  { key: 'role_requests', label: 'Role requests', what: 'Members ask to coach or help.', for: 'club' },
  { key: 'accreditations', label: 'Coaching certificates', what: 'Course dates and reminders.', for: 'club' },
  { key: 'team_creator', label: 'Captains enter a team', what: 'A captain signs up their own team.', for: 'league' },
  { key: 'fixture_flowing', label: 'Clubs move a game', what: 'A home club may move its own game.', for: 'league' },
  { key: 'ladder_breakdown', label: 'Ladder breakdown', what: 'How every point was earned.', for: 'league' },
  { key: 'respect_marks', label: 'Respect marks', what: 'Behaviour marks after a game.', for: 'league' },
  // One switch, two sides (hiro item 1): a club's teams beside what they play in; a league's clubs beside their heads.
  { key: 'competition_links', label: 'Leagues on your teams', what: 'Each team’s league and its table, one tap.', for: 'club' },
  { key: 'competition_links', label: 'Clubs and their heads', what: 'Every club entered, one tap to message.', for: 'league' },
  // hiro item 2 (0343): the organiser's public page of today's games. A league's, and a club's that runs a tournament.
  { key: 'live_today', label: 'Live scores page', what: 'Every game today by ground, live, for anyone.' },
  // hiro item 8 (0361–0363): a trial's group invited, confirmed, declined or offered places in one go, with the club's own emails.
  { key: 'offers', label: 'Trial offers', what: 'Offer places to a group; families accept by link.', for: 'club' },
  // hiro item 9 (0364–0366): the club's own Code of Conduct signed by name on every registration, and a deposit on a fee.
  { key: 'conduct_deposits', label: 'Code of conduct and deposits', what: 'Signed on every registration; a deposit holds a place.', for: 'club' },
  // Coach Pro (0450; hiro items 25–35): `pro` shows the small "Coach Pro" pill here, and the feature also
  // needs the team's Coach Pro. Nothing is gated on these until its item is built.
  { key: 'match_board', label: 'Match board', what: 'Subs, goals and the clock, live.', for: 'club', pro: true },
  { key: 'lineup_planner', label: 'Line-up planner', what: 'Plan the team in private first.', for: 'club', pro: true },
  { key: 'safety_gates', label: 'Result safety checks', what: 'Concussion and suspensions on publish.', for: 'club', pro: true },
  { key: 'concussion_standdown', label: 'Concussion stand-down', what: 'No selection until the return date.', for: 'club', pro: true },
  { key: 'playbook', label: 'Playbook', what: 'Formations, set pieces and drills.', for: 'club', pro: true },
  { key: 'idp', label: 'Development plans', what: 'A plan per player, agreed and kept.', for: 'club', pro: true },
  { key: 'fitness_testing', label: 'Fitness testing', what: 'Beep, sprints and agility, charted.', for: 'club', pro: true },
  { key: 'training_load', label: 'Training load', what: 'Effort after sessions, with warnings.', for: 'club', pro: true },
  { key: 'career_record', label: 'Career record', what: 'Minutes and goals across seasons.', for: 'club', pro: true },
  { key: 'coach_dashboard', label: 'Coach dashboard', what: 'Attendance, testing and plans together.', for: 'club', pro: true },
  // hiro item 10 (0367–0368): kit chosen where a family registers, paid with the fee, and the supplier's file.
  { key: 'kit_orders', label: 'Kit ordering', what: 'Sizes chosen at registration, paid with the fee.', for: 'club' },
  // hiro item 11 (0370): the Treasurer's files in Xero's import templates, and the casual-staff pay record.
  { key: 'xero_export', label: 'Xero export', what: 'Payments, fees and pay as Xero import files.' },
  // hiro item 12 (0373): the committee's one view of Working With Children Checks and coaching certificates. The Checks screen itself is never behind a switch.
  { key: 'compliance', label: 'Compliance dashboard', what: 'Every check and certificate, with reminders.', for: 'club' },
  // hiro item 13 (0376): the new season proposed, the exceptions first, one confirm and an undo.
  { key: 'rollover_wizard', label: 'Rollover wizard', what: 'Next season’s teams on one screen, one confirm.', for: 'club' },
  // hiro item 15 (0382): every squad on one screen.
  { key: 'squad_view', label: 'Squad-wide view', what: 'Every squad’s games, roster and attendance together.', for: 'club' },
  // hiro item 16 (0385): the season in numbers for the committee, with a summary in words made by rule.
  { key: 'season_analysis', label: 'Season analysis', what: 'Attendance, results and the finals outlook per squad.', for: 'club' },
  // hiro item 36 (0486–0487): the club's public website on /{slug} and its own domain.
  { key: 'club_site', label: 'Club website', what: 'Your site: live scores, fixtures, ladders, news.', for: 'club' },
  // hiro item 21 (0400): goals, assists and minutes per squad and age group. Staff only unless the club chooses; none for the youngest by default.
  { key: 'leaderboards', label: 'Leaderboards', what: 'Goals, assists and minutes this season.', for: 'club' },
  // The master brief, Agent 5 (0570–0571): a player of 13 to 17 gets their own login once a parent approves. Off, nobody under 18 has one.
  { key: 'player_accounts', label: 'Player accounts (13+)', what: 'A teen’s own login, with a parent’s yes.', for: 'club' },
  // hiro Part 2, team management (0600–0606).
  { key: 'chat_groups', label: 'Chat rooms by audience', what: 'Parents-only, players-only and coaches’ rooms per squad.', for: 'club' },
  { key: 'attendance_reasons', label: 'Attendance reasons', what: 'Why they missed it, staff tags, a history.', for: 'club' },
  { key: 'branded_alerts', label: 'Club alerts', what: 'Weather and ground calls, only to those affected.', for: 'club' },
  { key: 'potm_voting', label: 'Squad vote', what: 'Players and parents vote Player of the Match.', for: 'club' },
  { key: 'video_clips', label: 'Video moments', what: 'A game’s goals and marks on its video.', for: 'club' },
  { key: 'match_kit', label: 'Match kit', what: 'Which kit for each game, keeper too.', for: 'club' },
  { key: 'official_duties', label: 'Official duties', what: 'A concussion spotter and the referee per game.', for: 'club' },
  // hiro item 7 (0358).
  { key: 'player_profile', label: 'Player profiles', what: 'Position, captain, injured flag, seasons.', for: 'club' },
  // hiro item 5 (0352).
  { key: 'notice_nudge', label: 'Nudge clubs on notices', what: 'Which clubs opened a notice; one tap to nudge.', for: 'league' },
]

/** The features Coach Pro unlocks, in the order the Coach Pro screen lists them (read from EXTRAS' `pro` flag). */
export const PRO_FEATURES: { key: FeatureKey; label: string; what: string }[] = EXTRAS.filter((e) => e.pro).map(({ key, label, what }) => ({ key, label, what }))

/**
 * The lean app's list is shorter than the old one, so some old switches ride
 * with a lean feature (adding Rosters turns on helpers and duty rotation)
 * and a few belong to the core and are simply on.
 */
const RIDES_WITH: Partial<Record<FeatureKey, FeatureKey>> = {
  helpers: 'rosters', duty_roster: 'rosters',
  bans: 'discipline', blue_cards: 'discipline',
  training_slots: 'venues',
  referee_self_appoint: 'referees',
  trial_ratings: 'programs',
  digest: 'scheduled_messages',
}
const LEAN_CORE = new Set<FeatureKey>(['registrations_csv'])

const CACHE = new Map<string, Set<string>>()
const WAITERS = new Map<string, Set<(off: Set<string>) => void>>()

/**
 * What an organisation has. A feature outside the core is on only once the
 * organisation added it (0307; the database's own gates agree since 0321),
 * and until the answer arrives nothing outside the core is shown — an extra
 * never flashes onto a screen. The same list on the lean app and behind the
 * `?simple=off` hatch: the hatch changes the layout, not what a club has.
 */
export function useFeatures(orgId?: string | null): { off: Set<string>; on: (key: FeatureKey) => boolean; loaded: boolean; lean: boolean } {
  const org = orgId ?? getOrg()
  const lean = useSimple()
  const cacheKey = org ?? null
  const [known, setKnown] = useState<{ key: string; set: Set<string> } | null>(() => {
    const c = cacheKey ? CACHE.get(cacheKey) : undefined
    return cacheKey && c ? { key: cacheKey, set: c } : null
  })
  useEffect(() => {
    if (!org || !cacheKey) return
    let live = true
    const take = (set: Set<string>) => { if (live) setKnown({ key: cacheKey, set }) }
    const cached = CACHE.get(cacheKey)
    if (cached) {
      // Known already (another screen asked): apply it after this render,
      // not inside the effect itself (react-hooks/set-state-in-effect).
      queueMicrotask(() => take(cached))
      return () => {
        live = false
      }
    }
    const waiters = WAITERS.get(cacheKey) ?? new Set()
    waiters.add(take)
    WAITERS.set(cacheKey, waiters)
    if (waiters.size === 1) {
      createClient().rpc('extras_on', { p_academy: org }).then(({ data }) => {
        const set = new Set<string>((data as string[] | null) ?? [])
        CACHE.set(cacheKey, set)
        for (const w of WAITERS.get(cacheKey) ?? []) w(set)
        WAITERS.delete(cacheKey)
      })
    }
    return () => {
      live = false
    }
  }, [org, cacheKey])
  const set = known && known.key === cacheKey ? known.set : null
  const added = set ?? new Set<string>()
  const isOn = (key: FeatureKey) => LEAN_CORE.has(key) || added.has(key) || (RIDES_WITH[key] ? added.has(RIDES_WITH[key]!) : false)
  // `off` keeps its meaning for the callers that read it: everything not on.
  const off = new Set<string>([...EXTRAS.map((e) => e.key), ...FEATURES.map((f) => f.key)].filter((k) => !isOn(k)))
  return { off, on: isOn, loaded: set !== null, lean }
}

/** After a switch is flipped, so every open screen re-reads. */
export function forgetFeatures(orgId?: string | null) {
  const org = orgId ?? getOrg()
  if (!org) return
  CACHE.delete(org)
}
