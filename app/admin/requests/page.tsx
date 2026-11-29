import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { WaitingScreen } from './waiting-screen'

/**
 * Thin: the sign-in gate. Everything waiting on the club — families asking
 * to join, members asking for a role, registrations, sign-ups from the
 * public link — is one client screen for the organisation the browser is
 * showing (it used to be read here, on the server, for every organisation
 * the person is in at once).
 *
 * No authorisation code beyond "are you signed in": RLS already limits each
 * list to what this person may decide.
 */
export default async function RequestsPage() {
  const userId = await getUserId()
  if (!userId) redirect('/signin')
  return <WaitingScreen />
}
