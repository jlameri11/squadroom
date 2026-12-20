import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { siteUrl } from '@/lib/site'
import { NOT_ON_SALE, checkoutParams } from '@/lib/coach-pro-rules'
import { coachProPrice, coachProStripe } from '@/lib/coach-pro-server'

/**
 * Add Coach Pro to a team: a Stripe Checkout subscription on SQUADROOM'S OWN
 * account (0450). Test mode only — coachProStripe() refuses any other key.
 *
 * Nothing here touches lib/stripe, payment_requests, payments or a club's
 * connected account, and `sessions.create` takes no `stripeAccount`: this is
 * a club or a coach buying from Squadroom, never a line on a family's
 * invoice (CLAUDE.md, Pricing).
 *
 * Who may: the database says (may_add_coach_pro, asked in the caller's own
 * session) — the club's owner or admin, or that team's coach or manager.
 * The price is the setting's, read here; the request carries a team id and
 * nothing else.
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
  if (may !== true) return NextResponse.json({ error: 'Ask your club: Coach Pro is added by the people who run this team.' }, { status: 403 })

  const admin = createAdminClient()
  const price = await coachProPrice(admin)
  if (!price) return NextResponse.json({ error: NOT_ON_SALE }, { status: 503 })

  const { data: team } = await admin.from('teams').select('id, academy_id, name, status').eq('id', teamId).maybeSingle()
  if (!team || team.status !== 'active') return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { data: row } = await admin.from('team_coach_pro').select('status, source, stripe_subscription_id, current_period_end').eq('team_id', teamId).maybeSingle()
  const comped = row?.status === 'comped' && (!row.current_period_end || new Date(row.current_period_end) > new Date())
  if (row?.status === 'active' || comped) return NextResponse.json({ error: `${team.name} already has Coach Pro.` }, { status: 409 })
  // A subscription whose card failed is ended before a new one starts: one team, one subscription.
  if (row?.status === 'past_due' && row.stripe_subscription_id) {
    await s.stripe.subscriptions.cancel(row.stripe_subscription_id).catch(() => null)
  }

  // The same person buying for a second team is the same customer at Stripe.
  const { data: mine } = await admin.from('team_coach_pro').select('stripe_customer_id').eq('added_by', auth.user.id).not('stripe_customer_id', 'is', null).limit(1)
  const email = auth.user.email && !auth.user.email.endsWith('@squadroom.invalid') ? auth.user.email : null

  const session = await s.stripe.checkout.sessions.create(
    checkoutParams({
      price, teamId: team.id, teamName: team.name, academyId: team.academy_id, profileId: auth.user.id,
      site: siteUrl(), customer: mine?.[0]?.stripe_customer_id ?? null, email,
    })
  )
  return NextResponse.json({ url: session.url, session_id: session.id, amount_cents: price.cents, interval: price.interval })
}
