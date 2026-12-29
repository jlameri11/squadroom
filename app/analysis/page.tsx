import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { AnalysisHub } from './analysis-hub'

/** Analysis Pro: a family's children and where each one's Analysis Pro stands. Thin: the gate. */
export default async function AnalysisPage() {
  const userId = await getUserId()
  if (!userId) redirect('/signin?next=/analysis')
  return <AnalysisHub />
}
