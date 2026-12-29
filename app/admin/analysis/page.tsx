import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { AppShellPage } from '@/components/shell-page'
import { SeasonAnalysisScreen } from './season-analysis'

/**
 * More → Season analysis (hiro item 16; 0385; switch `season_analysis`): the
 * season in numbers a squad at a time, the finals outlook as arithmetic, and
 * a summary in words made by rule. For the committee; the database decides.
 */
export default async function AnalysisPage() {
  const userId = await getUserId()
  if (!userId) redirect('/signin')
  return (
    <AppShellPage title="Season analysis" back="/more">
      <SeasonAnalysisScreen />
    </AppShellPage>
  )
}
