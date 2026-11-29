import { redirect } from 'next/navigation'
import { createClient, getUserId } from '@/lib/supabase/server'
import { AppShellPage } from '@/components/shell-page'
import { SettingsMenu } from './settings-menu'

/**
 * Settings: a short menu. Each row opens its own page (/settings/me,
 * /settings/family, /settings/payments, /settings/notifications,
 * /settings/security, /settings/help). Thin: the gate and one fact.
 */
export default async function SettingsPage() {
  const userId = await getUserId()
  if (!userId) redirect('/signin')
  const supabase = await createClient()
  // L-06: only a referee sees the Refereeing row — a parent has no use for
  // it, and the pool row is visible to its own person and nobody else.
  const { count: pools } = await supabase.from('referees').select('id', { count: 'exact', head: true }).eq('profile_id', userId)

  return (
    <AppShellPage title="Settings">
      <SettingsMenu isReferee={(pools ?? 0) > 0} />
    </AppShellPage>
  )
}
