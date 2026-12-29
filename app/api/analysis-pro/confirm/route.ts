import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { paidAnalysisSession, type SessionLike } from '@/lib/analysis-pro/rules'
import { analysisStripe, syncAnalysisPro } from '@/lib/analysis-pro/server'
import type { Db } from '@/lib/billing/server'

/**
 * Back from Checkout (0523). The browser says only WHICH session; whether it
 * was paid, for which child and until when are read from Stripe here, so the
 * child has Analysis Pro the moment the parent lands, webhook or no webhook.
 */
export async function POST(request: Request) {
  const s = analysisStripe()
  if (!s.stripe) return NextResponse.json({ error: s.error }, { status: 503 })
  const body = (await request.json().catch(() => null)) as { sessionId?: string } | null
  const sessionId = body?.sessionId
  if (!sessionId || !/^cs_test_[A-Za-z0-9_]+$/.test(sessionId)) return NextResponse.json({ error: 'Bad request' }, { status: 400 })

  const supabase = (await createClient()) as unknown as Db
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })

  const session = await s.stripe.checkout.sessions.retrieve(sessionId).catch(() => null)
  // The buyer only. Nobody else learns anything about it.
  if (!session || session.metadata?.kind !== 'analysis_pro' || session.metadata.profile_id !== auth.user.id) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const subscription = paidAnalysisSession(session as unknown as SessionLike)
  if (!subscription) return NextResponse.json({ error: 'That payment has not gone through.' }, { status: 409 })
  const done = await syncAnalysisPro(s.stripe, createAdminClient() as unknown as Db, subscription)
  return NextResponse.json({ ok: done.entitlement !== null, action: done.action, double: done.double })
}
