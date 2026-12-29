import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { AppShellPage } from '@/components/shell-page'
import { RolloverWizard } from './rollover-wizard'

/**
 * More → New season wizard (hiro item 13; 0376; switch `rollover_wizard`):
 * next season's squads proposed, every child placed with the reason, the
 * exceptions first, ONE confirm, an undo. The New season screen
 * (`/admin/season`) is untouched and is what a club without the switch has.
 */
export default async function RolloverPage() {
  const userId = await getUserId()
  if (!userId) redirect('/signin')
  return (
    <AppShellPage title="New season" back="/more">
      <RolloverWizard />
    </AppShellPage>
  )
}
