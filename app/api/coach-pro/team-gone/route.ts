import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { coachProStripe } from '@/lib/coach-pro-server'
import { drainBillingJobs } from '@/lib/billing/jobs'
import type { Db } from '@/lib/billing/server'

/**
 * A team has just ended or been deleted: cancel its Coach Pro subscription
 * at Stripe NOW rather than at the next daily sweep (Joey, 30 Dec 2026).
 *
 * This route decides nothing. The database queued the cancellation in the
 * same transaction that ended the team (0521: `billing_jobs`, one row a
 * subscription), so nothing is lost if this is never called, fails, or is
 * called twice — the sweep (netlify/functions/billing-sweep.mts) does
 * whatever is still waiting, and a subscription Stripe has already
 * cancelled counts as done. All this does is do that team's waiting row
 * early, for somebody who helps run the club it belonged to.
 */
export async function POST(request: Request) {
  const s = coachProStripe()
  if (!s.stripe) return NextResponse.json({ error: s.error }, { status: 503 })

  const body = (await request.json().catch(() => null)) as { teamId?: string } | null
  const teamId = body?.teamId
  if (!teamId || !/^[0-9a-f-]{36}$/i.test(teamId)) return NextResponse.json({ error: 'Bad request' }, { status: 400 })

  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })

  const admin = createAdminClient() as unknown as Db
  const { data: waiting } = await admin.from('billing_jobs').select('payload').eq('kind', 'cancel_coach_pro').eq('payload->>team_id', teamId).is('done_at', null).limit(1)
  const academyId = (waiting?.[0]?.payload as { academy_id?: string } | undefined)?.academy_id
  if (!academyId) return NextResponse.json({ ok: true, done: 0, failed: 0 })
  // The team may be gone, so "who may" is asked of the club it belonged to: its owners, admins and coaches.
  const { data: member } = await admin.from('academy_members').select('roles').eq('academy_id', academyId).eq('profile_id', auth.user.id).eq('status', 'active').maybeSingle()
  const hats = (member?.roles ?? []) as string[]
  if (!hats.some((h) => h === 'owner' || h === 'admin' || h === 'coach')) return NextResponse.json({ ok: true, done: 0, failed: 0 })

  const { done, failed } = await drainBillingJobs(s.stripe, admin, 5, { kind: 'cancel_coach_pro', teamId })
  return NextResponse.json({ ok: true, done, failed })
}
