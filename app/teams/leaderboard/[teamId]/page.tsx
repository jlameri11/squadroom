import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { AppShellPage } from '@/components/shell-page'
import { FamilyLeaderboard } from '@/components/leaderboard'

/** A squad's leaderboard for its own families, where the club lets them see it (hiro item 21). Thin: the gate only. */
export default async function TeamLeaderboardPage(props: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await props.params
  const userId = await getUserId()
  if (!userId) redirect(`/signin?next=/teams/leaderboard/${teamId}`)
  return (
    <AppShellPage title="Leaderboard" back="/">
      <FamilyLeaderboard teamId={teamId} />
    </AppShellPage>
  )
}
