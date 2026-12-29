import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { howToCancel, isUuid, type Source } from '@/lib/analysis-pro/rules'
import { analysisStripe, syncAnalysisPro } from '@/lib/analysis-pro/server'
import type { Db } from '@/lib/billing/server'

/**
 * "Cancel" and "Keep Analysis Pro" for the person who bought it (0523). A
 * web subscription is told to stop — or not to stop — at the end of what is
 * paid for. One bought in an app is the shop's to cancel: we cannot, and say
 * exactly where to tap instead.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { entitlementId?: string; resume?: boolean } | null
  if (!isUuid(body?.entitlementId)) return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  const supabase = (await createClient()) as unknown as Db
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })

  const admin = createAdminClient() as unknown as Db
  const { data: row } = await admin.from('child_analysis_pro').select('id, buyer_id, source, status, stripe_subscription_id').eq('id', body!.entitlementId).maybeSingle()
  if (!row || row.buyer_id !== auth.user.id) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const how = howToCancel(row.source as Source)
  if (how) return NextResponse.json({ error: `This was bought in the app, so it is cancelled there. ${how}`, how }, { status: 409 })
  if (row.source !== 'stripe' || !row.stripe_subscription_id || (row.status !== 'active' && row.status !== 'past_due')) {
    return NextResponse.json({ error: 'There is no subscription to change.' }, { status: 409 })
  }
  const s = analysisStripe()
  if (!s.stripe) return NextResponse.json({ error: s.error }, { status: 503 })
  if (row.status === 'past_due' && body?.resume !== true) await s.stripe.subscriptions.cancel(row.stripe_subscription_id as string)
  else await s.stripe.subscriptions.update(row.stripe_subscription_id as string, { cancel_at_period_end: body?.resume !== true })
  const done = await syncAnalysisPro(s.stripe, admin, row.stripe_subscription_id as string)
  return NextResponse.json({ ok: true, action: done.action })
}
