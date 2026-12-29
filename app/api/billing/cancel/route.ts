import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { billingStripe, syncClubBilling, type Db } from '@/lib/billing/server'

/**
 * "Cancel" and "Keep my subscription" (0520). No lock-in: a club cancels any
 * time, from its own billing page, with no call and no form. The
 * subscription is told to stop — or not to stop — at the end of what is
 * already paid for; nothing more is charged. The club's owners and Treasurer.
 */
export async function POST(request: Request) {
  const s = billingStripe()
  if (!s.stripe) return NextResponse.json({ error: s.error }, { status: 503 })
  const body = (await request.json().catch(() => null)) as { academyId?: string; resume?: boolean } | null
  const academyId = body?.academyId
  if (!academyId || !/^[0-9a-f-]{36}$/i.test(academyId)) return NextResponse.json({ error: 'Bad request' }, { status: 400 })

  const supabase = (await createClient()) as unknown as Db
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { data: may } = await supabase.rpc('i_may_run_billing', { p_academy: academyId })
  if (may !== true) return NextResponse.json({ error: 'Ask your club’s owner or Treasurer: they look after the Squadroom bill.' }, { status: 403 })

  const admin = createAdminClient() as unknown as Db
  const { data: row } = await admin.from('org_billing').select('status, stripe_subscription_id').eq('academy_id', academyId).maybeSingle()
  if (!row?.stripe_subscription_id || (row.status !== 'active' && row.status !== 'past_due')) {
    return NextResponse.json({ error: 'There is no subscription to change for this club.' }, { status: 409 })
  }
  if (row.status === 'past_due' && body?.resume !== true) {
    // Nothing is paid for: cancelling ends it now. What is owed stays owed.
    await s.stripe.subscriptions.cancel(row.stripe_subscription_id as string)
  } else {
    await s.stripe.subscriptions.update(row.stripe_subscription_id as string, { cancel_at_period_end: body?.resume !== true })
  }
  const { action } = await syncClubBilling(s.stripe, admin, row.stripe_subscription_id as string)
  return NextResponse.json({ ok: true, action })
}
