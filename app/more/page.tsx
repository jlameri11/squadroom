import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { MoreScreen } from './more'

/** More: everything that is not a tab (the simplicity rebuild). Thin: the gate. */
export default async function MorePage() {
  const userId = await getUserId()
  if (!userId) redirect('/signin')
  return <MoreScreen />
}
