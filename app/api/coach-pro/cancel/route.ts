import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { coachProStripe, syncSubscription } from '@/lib/coach-pro-server'

/**
 * "Cancel at the end of the month" and "Keep Coach Pro" (0450): the team's
 * subscription is told to stop, or not to stop, at the end of what is paid
 * for. Nothing is refunded and nothing switches off today. The same people
 * who may add it may cancel it (may_add_coach_pro).
 */
export async function POST(request: Request) {
  const s = coachProStripe()
  if (!s.stripe) return NextResponse.json({ error: s.error }, { status: 503 })

  const body = (await request.json().catch(() => null)) as { teamId?: string; resume?: boolean } | null
  const teamId = body?.teamId
  if (!teamId || !/^[0-9a-f-]{36}$/i.test(teamId)) return NextResponse.json({ error: 'Bad request' }, { status: 400 })

  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { data: may } = await supabase.rpc('may_add_coach_pro', { p_team: teamId })
  if (may !== true) return NextResponse.json({ error: 'Ask your club: Coach Pro is managed by the people who run this team.' }, { status: 403 })

  const admin = createAdminClient()
  const { data: row } = await admin.from('team_coach_pro').select('status, source, stripe_subscription_id').eq('team_id', teamId).maybeSingle()
  if (!row || row.source !== 'stripe' || row.status !== 'active' || !row.stripe_subscription_id) {
    return NextResponse.json({ error: 'There is no Coach Pro subscription to change for this team.' }, { status: 409 })
  }
  await s.stripe.subscriptions.update(row.stripe_subscription_id, { cancel_at_period_end: body?.resume !== true })
  const { action } = await syncSubscription(s.stripe, admin, row.stripe_subscription_id)
  return NextResponse.json({ ok: true, action })
}
