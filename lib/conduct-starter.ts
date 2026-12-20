/**
 * A starter Code of Conduct (hiro item 9, 0364). GENERIC wording a club
 * edits before publishing: it names no governing body's policy and is not
 * legal advice. The editor says so above the box.
 */
export type ConductAudience = 'everyone' | 'players' | 'parents' | 'coaches'

export const CONDUCT_AUDIENCES: { key: ConductAudience; label: string; who: string }[] = [
  { key: 'everyone', label: 'Everyone', who: 'Signed by every parent, player and coach unless they have their own below.' },
  { key: 'parents', label: 'Parents', who: 'Signed by a parent registering a child.' },
  { key: 'players', label: 'Players', who: 'Signed by a player registering themselves.' },
  { key: 'coaches', label: 'Coaches', who: 'Signed by a coach, manager, volunteer or referee registering.' },
]

const SHARED = [
  'Football here is for the children. We want every player to enjoy it, learn, and come back next week.',
  'Respect the referee and their decisions, including when you disagree. Many of our referees are teenagers.',
  'Respect opponents, team-mates, coaches and volunteers. No abuse, threats, discrimination or bullying, at the ground or online.',
  'Raise a concern with the coach or the club calmly, away from the players, and not on the day of the game if it can wait.',
]

export function starterConduct(audience: ConductAudience, club: string): { title: string; body: string } {
  const name = club.trim() || 'the club'
  const extra: Record<ConductAudience, string[]> = {
    everyone: [
      'Parents: cheer for every child, leave the coaching to the coach, and stay behind the barrier.',
      'Players: turn up on time, try your best, and shake hands at the end whatever the score.',
      'Coaches: give every player fair time, never be alone with one child, and keep messages in the team chat.',
    ],
    parents: [
      'Cheer for every child on both teams. Leave the coaching to the coach.',
      'Stay behind the barrier and off the field unless a coach or referee asks you on.',
      'Get your child to training and games on time, and tell the coach early if they cannot come.',
      'No alcohol, smoking or vaping around the players.',
    ],
    players: [
      'Turn up on time with your kit, boots and water.',
      'Try your best, listen to your coach, and encourage your team-mates.',
      'Play fair. Shake hands at the end whatever the score.',
      'Tell a coach or a parent if something is wrong, on the field or off it.',
    ],
    coaches: [
      'Give every player fair time and a fair go. Development comes before the result.',
      'Never be alone with one child. Keep messages to players in the team chat where parents can see them.',
      'Hold a current Working With Children Check and tell the club at once if that changes.',
      'Follow the club’s safety rules: concussion, heat, lightning and injuries come before the game.',
    ],
  }
  const titles: Record<ConductAudience, string> = {
    everyone: 'Code of Conduct',
    parents: 'Parents’ Code of Conduct',
    players: 'Players’ Code of Conduct',
    coaches: 'Coaches’ Code of Conduct',
  }
  const body = [
    `By signing, I agree to follow this Code of Conduct while I am part of ${name}.`,
    ...SHARED,
    ...extra[audience],
    `If I break this code, ${name} may speak with me, stand me down from games or training, or end my registration.`,
  ].join('\n\n')
  return { title: titles[audience], body }
}
