import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { BoardLoader } from './board-loader'

/**
 * /calendar/<id>/board — the live match board (hiro item 25). Thin: the
 * session gate only. Who may open it is the database's answer
 * (`match_board`), and whether it exists at all the club's switch and the
 * team's Coach Pro.
 *
 * params is a Promise in Next 16.
 */
export default async function BoardPage(props: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await props.params
  const userId = await getUserId()
  if (!userId) redirect('/signin')
  return <BoardLoader eventId={eventId} />
}
