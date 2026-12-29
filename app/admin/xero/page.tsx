import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { AppShellPage } from '@/components/shell-page'
import { XeroScreen } from './xero-screen'

/**
 * More → Xero export (hiro item 11; 0370; switch `xero_export`): the
 * Treasurer's mapping, a date range, a preview, three files in Xero's import
 * templates, and the casual-staff pay record. The money role only; the
 * database decides.
 */
export default async function XeroPage() {
  const userId = await getUserId()
  if (!userId) redirect('/signin')
  return (
    <AppShellPage title="Xero export" back="/more">
      <XeroScreen />
    </AppShellPage>
  )
}
