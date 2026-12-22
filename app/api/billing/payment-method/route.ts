import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { siteUrl } from '@/lib/site'
import { paymentMethodParams } from '@/lib/billing/rules'
import { billingStripe, type Db } from '@/lib/billing/server'

/**
 * Change how a club pays Squadroom: a Checkout session that only collects a
 * card or a bank account (BECS direct debit) for the club's customer at
 * Stripe. The confirm route makes it the subscription's on return. The
 * club's owners and Treasurer.
 */
export async function POST(request: Request) {
  const s = billingStripe()
  if (!s.stripe) return NextResponse.json({ error: s.error }, { status: 503 })
  const body = (await request.json().catch(() => null)) as { academyId?: string } | null
  const academyId = body?.academyId
  if (!academyId || !/^[0-9a-f-]{36}$/i.test(academyId)) return NextResponse.json({ error: 'Bad request' }, { status: 400 })

  const supabase = (await createClient()) as unknown as Db
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { data: may } = await supabase.rpc('i_may_run_billing', { p_academy: academyId })
  if (may !== true) return NextResponse.json({ error: 'Ask your club’s owner or Treasurer: they look after the Squadroom bill.' }, { status: 403 })

  const admin = createAdminClient() as unknown as Db
  const { data: row } = await admin.from('org_billing').select('status, stripe_customer_id, stripe_subscription_id').eq('academy_id', academyId).maybeSingle()
  if (!row?.stripe_customer_id || !row.stripe_subscription_id || (row.status !== 'active' && row.status !== 'past_due')) {
    return NextResponse.json({ error: 'There is no subscription to change for this club.' }, { status: 409 })
  }
  const session = await s.stripe.checkout.sessions.create(
    paymentMethodParams({ academyId, profileId: auth.user.id, customer: row.stripe_customer_id as string, site: siteUrl() })
  )
  return NextResponse.json({ url: session.url, session_id: session.id })
}
