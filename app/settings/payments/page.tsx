import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { AppShellPage } from '@/components/shell-page'
import { SettingsLinks } from '../settings-menu'

/**
 * Settings → Payments. A permanent way to reach these: "Needs you" on Home
 * gets a parent to a bill only while something is outstanding, and a family
 * who has paid everything could not find their history at all.
 */
export default async function PaymentsSettingsPage() {
  const userId = await getUserId()
  if (!userId) redirect('/signin?next=/settings/payments')

  return (
    <AppShellPage title="Payments" back="/settings">
      <div className="p-4">
        <SettingsLinks
          rows={[
            { href: '/payments', label: 'Your payments', hint: "Fees, what's paid and what's left" },
            { href: '/settings/registrations', label: 'My registrations', hint: 'Where each one stands, your people, your receipts' },
            { href: '/programs', label: 'Sign up to something', hint: 'Camps, trials, squads and tours' },
          ]}
        />
      </div>
    </AppShellPage>
  )
}
