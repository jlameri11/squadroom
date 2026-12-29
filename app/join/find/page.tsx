import { FindMyClub } from './find-my-club'

/** /join/find — "Find my club": search, register where something is open, otherwise ask to join (0560). */
export const metadata = {
  title: 'Find my club',
  description: 'Search for your club, register, or ask to join.',
}

export default function FindMyClubPage() {
  return <FindMyClub />
}
