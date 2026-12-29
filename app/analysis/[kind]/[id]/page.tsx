import { notFound, redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { ChildAnalysis } from './child-analysis'

/** One child's Analysis Pro: their numbers, their games, the family's own log. Thin: the gate. */
export default async function ChildAnalysisPage({ params }: { params: Promise<{ kind: string; id: string }> }) {
  const userId = await getUserId()
  const { kind, id } = await params
  if (!userId) redirect(`/signin?next=/analysis/${kind}/${id}`)
  if ((kind !== 'player' && kind !== 'own') || !/^[0-9a-f-]{36}$/i.test(id)) notFound()
  return <ChildAnalysis kind={kind} id={id} />
}
