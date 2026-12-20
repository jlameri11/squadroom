// Run: NODE_NO_WARNINGS=1 node scripts/test-desk-commands.mjs
//
// The Club desk's "Do anything" bar (Joey, 20 Dec 2026): a deterministic
// plain-words matcher, lib/desk/commands.ts — no model, no key, nothing
// leaves the browser. This is its unit test: forty-odd things a person would
// type, each with where the first answer must go; what must be asked once
// before it runs; and what must NOT be offered (a feature that is off, the
// league's screens to a club, a guess at nothing).
//
// No database and no browser: the file is import-free, so Node loads the
// TypeScript as it is.
import { matchCommands, teamsIn, groundsIn, dayIn, personIn } from '../lib/desk/commands.ts'

const ok = (m) => console.log(`  \x1b[32m✓\x1b[0m ${m}`)
const bad = (m) => {
  console.log(`  \x1b[31m✗\x1b[0m ${m}`)
  process.exitCode = 1
}
const check = (pass, yes, no) => (pass ? ok(yes) : bad(no ?? yes))
const head = (m) => console.log(`\n${m}`)

const TEAMS = [
  { id: 't8', name: 'U8 SPL', age_group: 'U8', chat: 'c8' },
  { id: 't10', name: 'U10', age_group: 'U10', chat: 'c10' },
  { id: 't11', name: 'SPL U11S', age_group: 'U11', chat: null },
  { id: 't12', name: 'U12', age_group: 'U12', chat: 'c12' },
  { id: 't12g', name: 'U12 Girls', age_group: 'U12', chat: 'c12g' },
  { id: 'tw', name: 'Wanderers', age_group: 'Open', chat: 'cw' },
]
const GROUNDS = [{ id: 'g1', name: 'Cintra Park' }, { id: 'g2', name: 'ELS Hall Park' }, { id: 'g3', name: 'Hawthorne Oval' }]
const club = {
  kind: 'club', teams: TEAMS, grounds: GROUNDS, features: ['programs', 'venues'], today: '2026-12-16', // a Wednesday
  results: [{ id: 'e1', title: 'Round 17 vs Hornsby Heat' }],
  nudges: [{ event_id: 'ev12', team_id: 't12', title: 'U12 training', missing: 6 }, { event_id: 'ev8', team_id: 't8', title: 'U8 SPL training', missing: 3 }],
  approvable: 7, owing: true,
}
const league = { kind: 'league', teams: [], grounds: [], features: ['referees'], competition: 'comp1', results: [{ id: 'f1', title: 'Ravens U8 v Demo U8 SPL' }] }

const first = (text, ctx = club) => matchCommands(text, ctx)[0] ?? null
const where = (a) => (a ? a.href ?? `run:${a.run?.kind}${a.run?.venue ? ':' + a.run.venue : ''}${a.run?.event ? ':' + a.run.event : ''}${a.run?.id ? ':' + a.run.id : ''}${a.run?.date ? ':' + a.run.date : ''}` : 'nothing')

head('A club: what is typed opens the right screen')
const CLUB = [
  ['message U12 parents', '/chat/c12?do=write'],
  ['msg the u12s', '/chat/c12?do=write'],
  ['text under 12 girls', '/chat/c12g?do=write'],
  ['tell the under-8s training is on', '/chat/c8?do=write'],
  ['write to wanderers', '/chat/cw?do=write'],
  ['Message U11 parents', '/admin/teams/t11'], // no chat yet: the team page
  ['message everyone', '/admin/message'],
  ['send a notice', '/admin/message'],
  ['announcement to all families', '/admin/message'],
  ['add a team', '/teams?do=team'],
  ['new squad', '/teams?do=team'],
  ['create team', '/teams?do=team'],
  ['who owes?', '/admin/payments?do=owes'],
  ['who hasn’t paid', '/admin/payments?do=owes'],
  ['overdue fees', '/admin/payments?do=owes'],
  ['outstanding', '/admin/payments?do=owes'],
  ['payments', '/admin/payments'],
  ['refund', '/admin/payments'],
  ['approve registrations', 'run:approve_all'],
  ['accept everyone waiting', 'run:approve_all'],
  ['registrations', '/admin/requests'],
  ['who is waiting', '/admin/requests'],
  ['new training', '/calendar?do=training'],
  ['schedule a session', '/calendar?do=training'],
  ['new fixture', 'run:new_game'],
  ['add a game for u10', 'run:new_game'],
  ['book a friendly', 'run:new_game'],
  ['invite a coach', '/teams'],
  ['invite a coach to u8', '/admin/teams/t8'],
  ['make sam treasurer', '/admin/roles'],
  ['invite parents to u10', '/admin/teams/t10?do=invite'],
  ['add players to u12 girls', '/admin/teams/t12g?do=players'],
  ['close cintra', 'run:close_ground:g1:2026-12-16'],
  ['close Cintra Park on Saturday', 'run:close_ground:g1:2026-12-19'],
  ['shut hawthorne tomorrow', 'run:close_ground:g3:2026-12-17'],
  ['close the ground', '/calendar?do=call-off'],
  ['call off saturday', '/calendar?do=call-off'],
  ['enter results', '/calendar/e1'],
  ['put in a score', '/calendar/e1'],
  ['find Sarah Nguyen', '/directory?q=Sarah%20Nguyen'],
  ['look up marcus', '/directory?q=marcus'],
  ['phone number for Priya', '/directory?q=Priya'],
  ['remind families to pay', 'run:remind_owing'],
  ['chase overdue fees', 'run:remind_owing'],
  ['nudge u12', 'run:nudge:ev12'],
  ['remind the under 8s to answer', 'run:nudge:ev8'],
  ['new tournament', '/competitions/new'],
  ['start a gala day', '/competitions/new'],
  ['ladder', '/competitions'],
  ['wwcc', '/admin/clearances'],
  ['working with children checks', '/admin/clearances'],
  ['holiday camp', '/admin/programs'],
  ['register link', '/admin/registrations'],
  ['club colours', '/settings/academy'],
  ['fixtures', '/calendar'],
  ['chat', '/chat'],
  ['grounds', '/admin/venues'],
  ['report a concern', '/settings/report'],
]
for (const [text, want] of CLUB) {
  const got = where(first(text))
  check(got === want, `“${text}” → ${want}`, `“${text}” went to ${got}, not ${want}`)
}

head('A league: its own screens')
const LEAGUE = [
  ['send a notice', '/competitions/comp1?tab=send'],
  ['message the clubs', '/competitions/comp1?tab=send'],
  ['enter results', 'run:enter_result:f1'],
  ['appoint a referee', '/competitions/comp1?tab=referees'],
  ['clubs entered', '/competitions/comp1?tab=clubs'],
  ['invite a club', '/competitions/comp1?tab=clubs'],
  ['enter a team', 'run:enter_team'],
  ['the draw', '/competitions/comp1?tab=run'],
  ['move a game', '/competitions/comp1?tab=run'],
  ['new tournament', '/competitions/new'],
  ['ladder', '/competitions/comp1?tab=ladder'],
  ['find jo', '/admin/members'],
]
for (const [text, want] of LEAGUE) {
  const got = where(first(text, league))
  check(got === want, `“${text}” → ${want}`, `“${text}” went to ${got}, not ${want}`)
}

head('Anything that changes data is asked once first; opening a screen is not')
for (const text of ['close cintra', 'remind families to pay', 'nudge u12']) {
  const a = first(text)
  check(Boolean(a?.run && a.confirm && a.confirm.endsWith('.') === true || a?.confirm?.includes('?')), `“${text}” carries the sentence it asks before running`, `“${text}” would run without asking: ${JSON.stringify(a)}`)
}
for (const text of ['add a team', 'who owes?', 'message U12 parents', 'find Sarah', 'new training']) {
  const a = first(text)
  check(Boolean(a?.href) && !a.confirm && !a.run, `“${text}” only opens a screen`, `“${text}” is not a plain link: ${JSON.stringify(a)}`)
}
check(first('approve registrations')?.run?.kind === 'approve_all' && !first('approve registrations')?.href, 'approving opens the one confirm (which families), never a silent run')

head('As you type')
check(where(first('who ow')) === '/admin/payments?do=owes', '“who ow” is already Who owes')
check(where(first('add a te')) === '/teams?do=team', '“add a te” is already Add a team')
check(where(first('mess')) === '/admin/message', '“mess” offers Message the club')
check(matchCommands('', club).length >= 4 && matchCommands('', club).every((a) => a.href), 'nothing typed: the week’s usual jobs, all plain links')
check(matchCommands('message u12', club).filter((a) => a.intent === 'message_team').length === 2, '“message u12” offers both U12 teams')
check(matchCommands('xyzzy plugh', club).length === 0, 'nonsense offers nothing rather than a guess')
check(matchCommands('a', club).length === 0, 'one letter offers nothing')
check(matchCommands('message u12 parents', club).length <= 6, 'six answers at most')

head('Not offered where it does not belong')
check(!matchCommands('holiday camp', { ...club, features: [] }).some((a) => a.href === '/admin/programs'), 'Programs is not offered with the feature off')
check(!matchCommands('grounds', { ...club, features: [] }).some((a) => a.href === '/admin/venues'), 'Grounds is not offered with the feature off')
check(!matchCommands('appoint a referee', { ...league, features: [] }).some((a) => String(a.href).includes('referees')), 'Referees is not offered to a league without it')
check(!matchCommands('who owes', league).some((a) => String(a.href).includes('payments')), 'a league is not offered a club’s money screen')
check(!matchCommands('approve registrations', { ...club, approvable: 0 }).some((a) => a.run), 'nothing to approve: no approve action, just the screen')
check(where(first('remind families to pay', { ...club, owing: false })) === '/admin/payments?do=owes', 'nobody owes: no reminder to send, the list instead')
check(matchCommands('close wembley', club).every((a) => a.run?.kind !== 'close_ground'), 'a ground that is not the club’s is never closed')
check(matchCommands('nudge u10', club).every((a) => a.run?.kind !== 'nudge'), 'a team with everyone answered is not nudged')

head('The parts')
check(teamsIn('the under 12s', TEAMS).map((t) => t.id).join() === 't12,t12g', 'under 12s → both U12 teams')
check(teamsIn('u8', TEAMS).map((t) => t.id).join() === 't8', 'u8 → U8 SPL')
check(teamsIn('u1', TEAMS).length === 0, 'u1 is not U10, U11 or U12')
check(teamsIn('spl', TEAMS).map((t) => t.id).join() === 't8,t11', 'a word of the name finds its teams')
check(groundsIn('els hall', GROUNDS).map((g) => g.id).join() === 'g2', 'els hall → ELS Hall Park')
check(groundsIn('the park', GROUNDS).length === 0, '“park” alone names no ground')
check(dayIn('sunday', '2026-12-16').date === '2026-12-20' && dayIn('wed', '2026-12-16').date === '2026-12-16' && dayIn('monday', '2026-12-16').date === '2026-12-21', 'a named day is the next one, never one gone')
check(personIn('phone number for Priya Patel?') === 'Priya Patel' && personIn("who's Marcus") === 'Marcus', 'a name is what is left of the question')

console.log(process.exitCode ? '\n\x1b[31mSome checks failed.\x1b[0m\n' : '\n\x1b[32mAll checks passed.\x1b[0m\n')
