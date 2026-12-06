import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { AppShellPage } from '@/components/shell-page'
import { WhenOn } from '@/components/when-on'
import { WelfareContact } from '@/components/welfare-contact'
import { HelpScreen } from './help-screen'
import { RequestARole } from '../role-request'
import { SettingsLinks } from '../settings-menu'
import { LegalLinks } from '@/components/legal/legal-footer'

/**
 * Settings → Help. Ask Squadroom (G-03: the screen talks to support_threads
 * and friends), report a concern, the club's Welfare officer (0241), and an
 * offer to help the club (0256).
 */
export default async function HelpPage() {
  const userId = await getUserId()
  if (!userId) redirect('/signin?next=/settings/help')
  return (
    <AppShellPage title="Help" back="/settings">
      <HelpScreen />
      <div className="px-4 pb-4">
        <SettingsLinks
          rows={[{ href: '/settings/report', label: 'Report a concern', hint: "About an adult's conduct — seen only by the Welfare officer and the President" }]}
        />
        <WelfareContact />
        <WhenOn feature="role_requests"><RequestARole /></WhenOn>
        <LegalLinks className="mt-6 text-ink-3" />
      </div>
    </AppShellPage>
  )
}
