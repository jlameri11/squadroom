import { redirect } from 'next/navigation'
import { createClient, getUserId } from '@/lib/supabase/server'
import { AppShellPage } from '@/components/shell-page'
import { WhenOn } from '@/components/when-on'
import { PushToggle } from '../push-toggle'
import { NotificationPrefs } from '../notification-prefs'
import { CalendarFeed } from '../calendar-feed'

/** Settings → Notifications: pushes on this device, how many, and the calendar feed. */
export default async function NotificationsPage() {
  const userId = await getUserId()
  if (!userId) redirect('/signin?next=/settings/notifications')
  const supabase = await createClient()
  const { data: digest } = await supabase.rpc('my_digest_minutes')

  return (
    <AppShellPage title="Notifications" back="/settings">
      <div className="px-4 pb-4 [&>section:first-child]:mt-4">
        <PushToggle />
        <WhenOn feature="digest"><NotificationPrefs initialDigest={(digest as number | null) ?? 0} /></WhenOn>
        <CalendarFeed />
      </div>
    </AppShellPage>
  )
}
