import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { AppShellPage } from '@/components/shell-page'
import { ClubNews } from './club-news'

/** The club's news inside the app (hiro item 36): the posts its staff published, for its own members. Behind `club_site`. */
export default async function NewsPage() {
  const userId = await getUserId()
  if (!userId) redirect('/signin')
  return (
    <AppShellPage title="Club news" back="/more">
      <ClubNews />
    </AppShellPage>
  )
}
