import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { finishedClubSession, type SessionLike } from '@/lib/billing/rules'
import { billingStripe, syncClubBilling, type Db } from '@/lib/billing/server'

/**
 * Back from Checkout (0520). The browser says only WHICH session; what it
 * made — a subscription, or a new way to pay — and what that subscription is
 * now are read from Stripe here, so the club's billing page is right the
 * moment the payer lands, webhook or no webhook.
 */
export async function POST(request: Request) {
  const s = billingStripe()
  if (!s.stripe) return NextResponse.json({ error: s.error }, { status: 503 })

  const body = (await request.json().catch(() => null)) as { sessionId?: string } | null
  const sessionId = body?.sessionId
  if (!sessionId || !/^cs_test_[A-Za-z0-9_]+$/.test(sessionId)) return NextResponse.json({ error: 'Bad request' }, { status: 400 })

  const supabase = (await createClient()) as unknown as Db
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })

  const session = await s.stripe.checkout.sessions.retrieve(sessionId).catch(() => null)
  const made = finishedClubSession(session as unknown as SessionLike)
  if (!session || !made) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { data: may } = await supabase.rpc('i_may_run_billing', { p_academy: made.academyId })
  if (may !== true) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const admin = createAdminClient() as unknown as Db
  if (made.subscription) {
    const { action } = await syncClubBilling(s.stripe, admin, made.subscription)
    return NextResponse.json({ ok: true, action })
  }
  // A new way to pay: it becomes the subscription's, and an unpaid invoice is tried on it at once.
  const { data: row } = await admin.from('org_billing').select('stripe_subscription_id, stripe_customer_id').eq('academy_id', made.academyId).maybeSingle()
  const setup = await s.stripe.setupIntents.retrieve(made.setupIntent as string)
  const pm = typeof setup.payment_method === 'string' ? setup.payment_method : setup.payment_method?.id
  if (!row?.stripe_subscription_id || !pm || setup.status !== 'succeeded') return NextResponse.json({ error: 'That did not go through.' }, { status: 409 })
  await s.stripe.subscriptions.update(row.stripe_subscription_id as string, { default_payment_method: pm })
  if (row.stripe_customer_id) await s.stripe.customers.update(row.stripe_customer_id as string, { invoice_settings: { default_payment_method: pm } }).catch(() => null)
  const open = await s.stripe.invoices.list({ subscription: row.stripe_subscription_id as string, status: 'open', limit: 5 })
  for (const inv of open.data) {
    if (inv.id) await s.stripe.invoices.pay(inv.id, { payment_method: pm }).catch(() => null)
  }
  const { action } = await syncClubBilling(s.stripe, admin, row.stripe_subscription_id as string)
  return NextResponse.json({ ok: true, action, payment_method: true })
}
