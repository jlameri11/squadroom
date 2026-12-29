import { notFound, redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { SidelineLogger } from './sideline-logger'

/** Log a child's game live from the sideline. Thin: the gate. */
export default async function SidelinePage({ params }: { params: Promise<{ gameId: string }> }) {
  const userId = await getUserId()
  const { gameId } = await params
  if (!userId) redirect('/signin?next=/analysis')
  if (!/^[0-9a-f-]{36}$/i.test(gameId)) notFound()
  return <SidelineLogger gameId={gameId} />
}
