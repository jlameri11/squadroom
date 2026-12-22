import { FollowATeam } from './follow-a-team'

/** /join/follow — "Just follow a team": games, results and the ladder with no account (0560, 0317). */
export const metadata = {
  title: 'Follow a team',
  description: 'See a team’s games, results and ladder. No account needed.',
}

export default function FollowATeamPage() {
  return <FollowATeam />
}
