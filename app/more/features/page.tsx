import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { AddFeatures } from './add-features'

/** More → Add features. Thin: the gate. */
export default async function AddFeaturesPage() {
  const userId = await getUserId()
  if (!userId) redirect('/signin')
  return <AddFeatures />
}
