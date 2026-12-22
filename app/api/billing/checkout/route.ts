import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { siteUrl } from '@/lib/site'
import { BILLING_NOT_ON, clubCheckoutParams, type Interval, type Standing } from '@/lib/billing/rules'
import { billingStripe, type Db } from '@/lib/billing/server'

/**
 * A club starts paying Squadroom: a Stripe Checkout subscription on
 * SQUADROOM'S OWN account (0520). Test mode only — billingStripe() refuses
 * any other key.
 *
 * Nothing here touches lib/stripe, payment_requests, payments or a club's
 * connected account, and `sessions.create` takes no `stripeAccount`: this is
 * a club paying Squadroom, never a family paying a club (CLAUDE.md, Pricing).
 *
 * Who may: the database says (billing_state answers only the club's owners
 * and its Treasurer, in the caller's own session). The teams counted and the
 * price per team are the database's; the request carries a club and "month"
 * or "year" and nothing else.
 */
export async function POST(request: Request) {
  const s = billingStripe()
  if (!s.stripe) return NextResponse.json({ error: s.error }, { status: 503 })

  const body = (await request.json().catch(() => null)) as { academyId?: string; interval?: string } | null
  const academyId = body?.academyId
  const interval: Interval = body?.interval === 'year' ? 'year' : 'month'
  if (!academyId || !/^[0-9a-f-]{36}$/i.test(academyId)) return NextResponse.json({ error: 'Bad request' }, { status: 400 })

  const supabase = (await createClient()) as unknown as Db
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })

  const { data } = await supabase.rpc('billing_state', { p_academy: academyId })
  const state = data as null | {
    standing: Standing; club?: { name: string }; teams?: number
    price?: { month_cents: number | null; year_cents: number | null }
    subscription?: { status: string } | null
  }
  if (!state) return NextResponse.json({ error: 'Ask your club’s owner or Treasurer: they look after the Squadroom bill.' }, { status: 403 })
  if (!state.standing?.applies) return NextResponse.json({ error: BILLING_NOT_ON }, { status: 409 })
  if (state.subscription && (state.subscription.status === 'active' || state.subscription.status === 'past_due')) {
    return NextResponse.json({ error: 'This club already has a subscription. Change how you pay instead.' }, { status: 409 })
  }
  const unit = interval === 'year' ? state.price?.year_cents : state.price?.month_cents
  if (unit === null || unit === undefined) return NextResponse.json({ error: BILLING_NOT_ON }, { status: 503 })
  if (unit === 0) return NextResponse.json({ error: 'There is nothing to pay: your club’s price is $0.' }, { status: 409 })

  const admin = createAdminClient() as unknown as Db
  const { data: row } = await admin.from('org_billing').select('stripe_customer_id').eq('academy_id', academyId).maybeSingle()
  const email = auth.user.email && !auth.user.email.endsWith('@squadroom.invalid') ? auth.user.email : null
  const trialEnd = state.standing.phase === 'trial' && state.standing.trial_ends_at ? Math.floor(Date.parse(state.standing.trial_ends_at) / 1000) : null

  const session = await s.stripe.checkout.sessions.create(
    clubCheckoutParams({
      academyId, clubName: state.club?.name ?? 'your club', profileId: auth.user.id, teams: state.teams ?? 1, unitCents: unit, interval,
      site: siteUrl(), customer: (row?.stripe_customer_id as string | null) ?? null, email, trialEnd,
    })
  )
  return NextResponse.json({ url: session.url, session_id: session.id, teams: state.teams ?? 1, unit_cents: unit, interval })
}
