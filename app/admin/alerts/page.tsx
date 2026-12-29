import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { AppShellPage } from '@/components/shell-page'
import { AlertsScreen } from './alerts-screen'

/**
 * More → Club alerts (hiro item 19; 0602; switch `branded_alerts`): a weather
 * call, a ground change or a reminder, in the club's name, only to the people
 * it affects. The club's staff aim at any squad or a ground on a day; a coach
 * at their own squad. The database decides who, and refuses a child's name.
 */
export default async function AlertsPage() {
  const userId = await getUserId()
  if (!userId) redirect('/signin')
  return (
    <AppShellPage title="Club alerts" back="/more">
      <AlertsScreen />
    </AppShellPage>
  )
}
