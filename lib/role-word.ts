/**
 * The word for who somebody is at this club, in the header and the
 * "Signed in as …" line (Joey's usability pass, 29 Nov 2026).
 *
 * The Treasurer's Home said "Parent": the header read the membership's base
 * role, and a Treasurer, Registrar or President is a committee role
 * (`club_roles`, 0236) held by a member whose base role is usually parent.
 * The hat being worn on Home (`home_jobs.persona`) already knows; when it is
 * a committee hat, its word wins. A base hat (parent, coach, owner, a
 * league's organiser) keeps the word the screen already had.
 */
const CLUB_ROLE_WORD: Record<string, string> = {
  president: 'President',
  treasurer: 'Treasurer',
  registrar: 'Registrar',
  coordinator: 'Coordinator',
  manager: 'Team manager',
  welfare: 'Welfare officer',
  volunteers: 'Volunteer coordinator',
}

export function roleWordFor(persona: string | null | undefined, fallback: string): string {
  return (persona && CLUB_ROLE_WORD[persona]) || fallback
}

/**
 * The ONE map from a hat (`home_jobs.persona`) to its word (Joey, 30 Dec
 * 2026). There were three — the lean Home's, the long Home's and the desk's —
 * and they disagreed: the hat called `owner` is worn by a club's owner AND by
 * its admins (it is "the people who run it"), and two of the maps printed
 * "Admin" for it while the desk printed "Owner", so the same person read as
 * two things. The hat does not say which; the membership's own role does.
 */
const BASE_HAT_WORD: Record<string, string> = { parent: 'Parent', player: 'Player', coach: 'Coach', league: 'Organiser' }

/**
 * A hat's word. `role` is the person's own role at that organisation
 * (`academy_members.role`: the strongest hat they hold) and decides the one
 * hat that covers two roles: an owner is "Owner", an admin is "Admin". With
 * no role known (it is still loading) the `owner` hat has no word yet, rather
 * than a wrong one.
 */
export function hatWordFor(persona: string | null | undefined, role?: string | null): string {
  if (!persona) return 'Member'
  if (persona === 'owner') return role === 'owner' ? 'Owner' : role === 'admin' ? 'Admin' : ''
  return CLUB_ROLE_WORD[persona] ?? BASE_HAT_WORD[persona] ?? 'Member'
}

/** Every hat that has a word: the committee's and the base ones. */
export const isKnownHat = (persona: string): boolean => persona === 'owner' || persona in CLUB_ROLE_WORD || persona in BASE_HAT_WORD
