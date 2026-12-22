import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { BillingScreen } from './billing-screen'

/** More → Billing: what a club pays Squadroom. Thin: the gate. */
export default async function BillingPage() {
  const userId = await getUserId()
  if (!userId) redirect('/signin')
  return <BillingScreen />
}
