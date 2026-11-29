import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { AppShellPage } from '@/components/shell-page'
import { SetPassword } from '../set-password'
import { TwoStep } from '../two-step'
import { MyData } from '../my-data'

/** Settings → Sign-in & security: the password, two-step and trusted devices, and your data. */
export default async function SecurityPage() {
  const userId = await getUserId()
  if (!userId) redirect('/signin?next=/settings/security')

  return (
    <AppShellPage title="Sign-in & security" back="/settings">
      <div className="px-4 pb-4 [&>section:first-child]:mt-4">
        <SetPassword />
        {/* S-07. Next to the password, because it is the other half of it. */}
        <TwoStep />
        <MyData />
      </div>
    </AppShellPage>
  )
}
