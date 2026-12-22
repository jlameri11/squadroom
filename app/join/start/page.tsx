import { ThreeWays } from './three-ways'

/**
 * /join/start — the first screen for somebody with no link (Joey's master
 * brief, 22 Dec 2026): three big choices. It is where a signed-in person
 * who is in no club lands, where "Add a club or team" on Home leads, and it
 * works signed out too, because two of the three ways need no account.
 */
export const metadata = {
  title: 'Join a club or follow a team',
  description: 'Enter a code, find your club, or just follow a team.',
}

export default function JoinStartPage() {
  return <ThreeWays />
}
