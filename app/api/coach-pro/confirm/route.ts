import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { paidSessionSubscription, type SessionLike } from '@/lib/coach-pro-rules'
import { coachProStripe, syncSubscription } from '@/lib/coach-pro-server'
import { drainBillingJobs } from '@/lib/billing/jobs'
import type { Db } from '@/lib/billing/server'
import '@/lib/analysis-pro/jobs'

/**
 * Back from Checkout (0450). The browser says only WHICH session; whether it
 * was paid, for which team and until when are read from Stripe here, so the
 * team has Coach Pro the moment the buyer lands, webhook or no webhook. A
 * browser's word is a claim; this asks Stripe for the fact.
 */
export async function POST(request: Request) {
  const s = coachProStripe()
  if (!s.stripe) return NextResponse.json({ error: s.error }, { status: 503 })

  const body = (await request.json().catch(() => null)) as { sessionId?: string } | null
  const sessionId = body?.sessionId
  if (!sessionId || !/^cs_test_[A-Za-z0-9_]+$/.test(sessionId)) return NextResponse.json({ error: 'Bad request' }, { status: 400 })

  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })

  const session = await s.stripe.checkout.sessions.retrieve(sessionId).catch(() => null)
  if (!session || session.metadata?.kind !== 'coach_pro' || !session.metadata.team_id) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  // The buyer, or somebody else who runs that team. Nobody else learns anything about it.
  if (session.metadata.profile_id !== auth.user.id) {
    const { data: may } = await supabase.rpc('may_add_coach_pro', { p_team: session.metadata.team_id })
    if (may !== true) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  const subscription = paidSessionSubscription(session as unknown as SessionLike)
  if (!subscription) return NextResponse.json({ error: 'That payment has not gone through.' }, { status: 409 })

  const admin = createAdminClient()
  const { action, teamId } = await syncSubscription(s.stripe, admin, subscription, session.id)
  // No double paying (0523): a child of this team whose parent pays for Analysis Pro on the web is refunded and ended now.
  if (action === 'added') await drainBillingJobs(s.stripe, admin as unknown as Db, 20).catch(() => null)
  return NextResponse.json({ ok: teamId !== null && action !== 'no_team', team_id: teamId, action })
}
