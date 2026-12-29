import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { AppShellPage } from '@/components/shell-page'
import { ComplianceScreen } from './compliance-screen'

/**
 * More → Compliance (hiro item 12; 0373; switch `compliance`): everyone who
 * needs a Working With Children Check or a coaching certificate, by team
 * and role, with one-tap reminders and an export for the association. The
 * Checks screen itself is untouched and never behind a switch.
 */
export default async function CompliancePage() {
  const userId = await getUserId()
  if (!userId) redirect('/signin')
  return (
    <AppShellPage title="Compliance" back="/more">
      <ComplianceScreen />
    </AppShellPage>
  )
}
