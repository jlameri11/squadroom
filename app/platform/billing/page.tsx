import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { PlatformBilling } from './platform-billing'

/**
 * Squadroom's own billing, for Joey. Thin: the gate is a session; WHO may
 * see anything is the database's (`platform_billing` answers one account).
 */
export default async function PlatformBillingPage() {
  const userId = await getUserId()
  if (!userId) redirect('/signin')
  return <PlatformBilling />
}
