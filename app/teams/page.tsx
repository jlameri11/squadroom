import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { TeamsTab } from './teams-tab'

/** The lean app's Teams tab (the simplicity rebuild). Thin: the gate, then the browser decides whose teams. */
export default async function TeamsPage() {
  const userId = await getUserId()
  if (!userId) redirect('/signin')
  return <TeamsTab />
}
