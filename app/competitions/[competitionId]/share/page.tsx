import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { AppShellPage } from '@/components/shell-page'
import { ShareScreen } from '../../new/wizard/share-screen'

/**
 * A tournament's links, after the wizard: where Publish lands
 * (?published=1) and where "Share links" on the competition comes back to.
 * Thin — the screen reads the competition under the organiser's own
 * policies and draws each division's and team's link. Nothing before Publish.
 */
export default async function TournamentSharePage(props: {
  params: Promise<{ competitionId: string }>
  searchParams: Promise<{ published?: string }>
}) {
  const { competitionId } = await props.params
  const { published } = await props.searchParams
  const userId = await getUserId()
  if (!userId) redirect(`/signin?next=/competitions/${competitionId}/share`)
  return (
    <AppShellPage title="Share" back={`/competitions/${competitionId}`}>
      <ShareScreen competitionId={competitionId} justPublished={published === '1'} />
    </AppShellPage>
  )
}
