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
