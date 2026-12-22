import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { siteUrl } from '@/lib/site'
import { ANALYSIS_PRO_NOT_ON_SALE, analysisCheckoutParams, isUuid, type Plan } from '@/lib/analysis-pro/rules'
import { analysisStripe } from '@/lib/analysis-pro/server'
import type { Db } from '@/lib/billing/server'

/**
 * A parent buys Analysis Pro for one child on the web: a Stripe Checkout
 * subscription on SQUADROOM'S OWN account (0523). Test mode only.
 *
 * Who may, and for whom, is the database's answer in the caller's own
 * session (analysis_pro_intent: this child's own parent or guardian; not
 * when the team already has Coach Pro — "it is already included"; not twice).
 * The price is the setting's; the request carries a child and "month" or
 * "season" and nothing else. Nothing here touches lib/stripe, a payment
 * request or a club's connected account: it can never be a line on a club's
 * invoice to a family.
 */
export async function POST(request: Request) {
  const s = analysisStripe()
  if (!s.stripe) return NextResponse.json({ error: s.error }, { status: 503 })
  const body = (await request.json().catch(() => null)) as { kind?: string; id?: string; plan?: string } | null
  const kind = body?.kind === 'own' ? 'own' : body?.kind === 'player' ? 'player' : null
  const plan: Plan = body?.plan === 'season' ? 'season' : 'month'
  if (!kind || !isUuid(body?.id)) return NextResponse.json({ error: 'Bad request' }, { status: 400 })

  const supabase = (await createClient()) as unknown as Db
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })

  const { data, error } = await supabase.rpc('analysis_pro_intent', { p_kind: kind, p_id: body!.id, p_plan: plan, p_platform: 'web' })
  if (error) {
    // The database's own sentence (who may buy, already included, already has it), or a plain refusal.
    const ours = error.code === '42501' || error.code === '22023'
    return NextResponse.json({ error: ours ? error.message : 'That did not work. Try again in a moment.' }, { status: ours ? 403 : 500 })
  }
  const intent = data as { intent: string; price_cents: number | null }
  if (!intent.price_cents) return NextResponse.json({ error: ANALYSIS_PRO_NOT_ON_SALE }, { status: 503 })

  // The same parent buying for a second child is the same customer at Stripe.
  const admin = createAdminClient() as unknown as Db
  const { data: mine } = await admin.from('child_analysis_pro').select('stripe_customer_id').eq('buyer_id', auth.user.id).not('stripe_customer_id', 'is', null).limit(1)
  const email = auth.user.email && !auth.user.email.endsWith('@squadroom.invalid') ? auth.user.email : null
  const session = await s.stripe.checkout.sessions.create(
    analysisCheckoutParams({ intent: intent.intent, plan, cents: intent.price_cents, profileId: auth.user.id, site: siteUrl(), customer: (mine?.[0]?.stripe_customer_id as string | undefined) ?? null, email })
  )
  return NextResponse.json({ url: session.url, session_id: session.id, amount_cents: intent.price_cents, plan })
}
