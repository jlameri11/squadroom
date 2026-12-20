import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { CoachProScreen } from './coach-pro-screen'

/** More → Coach Pro. Thin: the gate. */
export default async function CoachProPage() {
  const userId = await getUserId()
  if (!userId) redirect('/signin')
  return <CoachProScreen />
}
