import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { AppShellPage } from '@/components/shell-page'
import { DashboardLoader } from './dashboard-screen'

/**
 * /admin/teams/<id>/dashboard — the coach development dashboard (hiro item
 * 35). Thin: the session gate only; the database decides who may open it.
 */
export default async function DashboardPage(props: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await props.params
  const userId = await getUserId()
  if (!userId) redirect(`/signin?next=/admin/teams/${teamId}/dashboard`)
  return (
    <AppShellPage title="Coach dashboard" back={`/admin/teams/${teamId}`}>
      <DashboardLoader teamId={teamId} />
    </AppShellPage>
  )
}
