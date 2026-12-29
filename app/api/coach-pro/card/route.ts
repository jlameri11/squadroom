import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { siteUrl } from '@/lib/site'
import { cardUpdateParams } from '@/lib/coach-pro-rules'
import { coachProStripe } from '@/lib/coach-pro-server'

/**
 * "Update card" for a team's own Coach Pro subscription (Joey, 30 Dec 2026;
 * 0608): a Checkout session that only collects a card for the customer the
 * subscription is on. Nothing is charged by the session; back on the Coach
 * Pro screen the confirm route makes the card the subscription's and tries
 * the unpaid invoice on it.
 *
 * The same people who may add and cancel it (may_add_coach_pro). A team
 * whose Coach Pro is a line on the club's bill has no card of its own: that
 * is the club's bill (More → Billing).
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
  const { data: may } = await supabase.rpc('may_add_coach_pro', { p_team: teamId })
  if (may !== true) return NextResponse.json({ error: 'Ask your club: Coach Pro is managed by the people who run this team.' }, { status: 403 })

  const admin = createAdminClient()
  const { data: row } = await admin.from('team_coach_pro').select('academy_id, status, source, stripe_customer_id, stripe_subscription_id').eq('team_id', teamId).maybeSingle()
  if (row?.source === 'bill') return NextResponse.json({ error: 'Coach Pro for this team is on your club’s Squadroom bill. Change the card in More → Billing.' }, { status: 409 })
  if (!row || row.source !== 'stripe' || !row.stripe_customer_id || !row.stripe_subscription_id || (row.status !== 'active' && row.status !== 'past_due')) {
    return NextResponse.json({ error: 'There is no Coach Pro subscription to change the card for.' }, { status: 409 })
  }
  const session = await s.stripe.checkout.sessions.create(
    cardUpdateParams({ teamId, academyId: row.academy_id, profileId: auth.user.id, customer: row.stripe_customer_id, site: siteUrl() })
  )
  return NextResponse.json({ url: session.url, session_id: session.id })
}
