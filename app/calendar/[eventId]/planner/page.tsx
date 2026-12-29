import { redirect } from 'next/navigation'
import { getUserId } from '@/lib/supabase/server'
import { PlannerLoader } from './planner-loader'

/**
 * /calendar/<id>/planner — the private line-up planner (hiro item 27).
 * Thin: the session gate only. Who may open it is the database's answer
 * (`lineup_planner`), and whether it exists at all the club's switch and the
 * team's Coach Pro.
 *
 * params is a Promise in Next 16.
 */
export default async function PlannerPage(props: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await props.params
  const userId = await getUserId()
  if (!userId) redirect('/signin')
  return <PlannerLoader eventId={eventId} />
}
