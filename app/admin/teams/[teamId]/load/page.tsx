import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { AppShellPage } from '@/components/shell-page'
import { LoadLoader } from './load-screen'

/**
 * /admin/teams/<id>/load — a squad's training load (hiro item 33). Thin: the
 * session gate only; the database decides who may open it.
 */
export default async function LoadPage(props: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await props.params
  const userId = await getUserId()
  if (!userId) redirect(`/signin?next=/admin/teams/${teamId}/load`)
  return (
    <AppShellPage title="Training load" back={`/admin/teams/${teamId}`}>
      <LoadLoader teamId={teamId} />
    </AppShellPage>
  )
}
