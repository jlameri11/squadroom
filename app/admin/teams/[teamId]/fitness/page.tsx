import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { AppShellPage } from '@/components/shell-page'
import { FitnessLoader } from './fitness-screen'

/**
 * /admin/teams/<id>/fitness — a squad's fitness testing (hiro item 32).
 * Thin: the session gate only; the database decides who may open it.
 */
export default async function FitnessPage(props: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await props.params
  const userId = await getUserId()
  if (!userId) redirect(`/signin?next=/admin/teams/${teamId}/fitness`)
  return (
    <AppShellPage title="Fitness testing" back={`/admin/teams/${teamId}`}>
      <FitnessLoader teamId={teamId} />
    </AppShellPage>
  )
}
