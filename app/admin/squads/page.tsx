import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { AppShellPage } from '@/components/shell-page'
import { SquadView } from './squad-view'

/**
 * More → All squads (hiro item 15; 0382; switch `squad_view`): every squad's
 * next game, roster and gaps, attendance this month and who cannot play, on
 * one screen. The database decides who may open it and whose names they see.
 */
export default async function SquadsPage() {
  const userId = await getUserId()
  if (!userId) redirect('/signin')
  return (
    <AppShellPage title="All squads" back="/more">
      <SquadView />
    </AppShellPage>
  )
}
