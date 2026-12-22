import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { AppShellPage } from '@/components/shell-page'
import { ClubLeaderboardsLoader } from './loader'

/** The club's leaderboards by age group, and who sees them (hiro item 21). Thin: the gate only. */
export default async function ClubLeaderboardsPage() {
  const userId = await getUserId()
  if (!userId) redirect('/signin?next=/admin/leaderboards')
  return (
    <AppShellPage title="Leaderboards" back="/teams">
      <ClubLeaderboardsLoader />
    </AppShellPage>
  )
}
