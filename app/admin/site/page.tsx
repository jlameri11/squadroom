import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { AppShellPage } from '@/components/shell-page'
import { SiteEditor } from './site-editor'

/**
 * More → Club website (hiro item 36; 0486; switch `club_site`): the About
 * words, the news, and the club's own domain. The site itself is /{slug}.
 */
export default async function SitePage() {
  const userId = await getUserId()
  if (!userId) redirect('/signin')
  return (
    <AppShellPage title="Club website" back="/more">
      <SiteEditor />
    </AppShellPage>
  )
}
