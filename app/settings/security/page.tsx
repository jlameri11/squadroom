import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { AppShellPage } from '@/components/shell-page'
import { SetPassword } from '../set-password'
import { TwoStep } from '../two-step'
import { MyData } from '../my-data'
import { BlockedPeople } from '../blocked-people'
import { Passkeys } from '../passkeys'

/** Settings → Sign-in & security: the password, two-step and trusted devices, blocked people, and your data. */
export default async function SecurityPage() {
  const userId = await getUserId()
  if (!userId) redirect('/signin?next=/settings/security')

  return (
    <AppShellPage title="Sign-in & security" back="/settings">
      <div className="px-4 pb-4 [&>section:first-child]:mt-4">
        <SetPassword />
        {/* 0530: Face ID, Touch ID or a fingerprint instead of the password. */}
        <Passkeys />
        {/* S-07. Next to the password, because it is the other half of it. */}
        <TwoStep />
        {/* 0337: every block is undone here. */}
        <BlockedPeople />
        <MyData />
      </div>
    </AppShellPage>
  )
}
