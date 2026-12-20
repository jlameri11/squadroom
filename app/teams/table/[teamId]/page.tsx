import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { TeamTable } from './team-table'

/** A squad's division table from its league's file, one tap from Teams and Fixtures (hiro item 1). Thin: the gate only. */
export default async function TeamTablePage(props: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await props.params
  const userId = await getUserId()
  if (!userId) redirect('/signin')
  return <TeamTable teamId={teamId} />
}
