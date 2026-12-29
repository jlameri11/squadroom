import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { AppShellPage } from '@/components/shell-page'
import { PlaybookLoader } from './playbook-screen'

/**
 * /admin/teams/<id>/playbook — a squad's playbook (hiro item 30). Thin: the
 * session gate only. Who may open it is the database's answer (`playbook`),
 * and whether it exists at all the club's switch and the team's Coach Pro.
 */
export default async function PlaybookPage(props: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await props.params
  const userId = await getUserId()
  if (!userId) redirect(`/signin?next=/admin/teams/${teamId}/playbook`)
  return (
    <AppShellPage title="Playbook" back={`/admin/teams/${teamId}`}>
      <PlaybookLoader teamId={teamId} />
    </AppShellPage>
  )
}
