import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { stripeOrNull } from '@/lib/stripe/client'

/**
 * Issue the refunds a hosted event owes (0562): every booking marked
 * `refund_due` — by cancelling the event, or by the host refunding one.
 *
 * Who may: the event's host, asked of the database through the caller's own
 * session (`club_event_host` answers null for anyone else). The amount is the
 * booking's, never the body's; the refund is made on the club's CONNECTED
 * account, where the direct charge was made, once per booking (an
 * idempotency key). Without Stripe the bookings stay `refund_due` and the
 * answer says so plainly, so the host knows the money has not moved.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const { eventId } = (body ?? {}) as { eventId?: string }
  if (!eventId || !/^[0-9a-f-]{36}$/i.test(eventId)) return NextResponse.json({ error: 'Bad request' }, { status: 400 })

  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { data: host } = await supabase.rpc('club_event_host' as never, { p_event: eventId } as never)
  if (!host) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const admin = createAdminClient()
  const { data: rows } = await admin
    .from('club_event_bookings' as never)
    .select('id, academy_id, amount_cents, stripe_payment_intent')
    .eq('event_id', eventId)
    .eq('pay_status', 'refund_due')
  const due = (rows ?? []) as unknown as { id: string; academy_id: string; amount_cents: number; stripe_payment_intent: string | null }[]
  if (due.length === 0) return NextResponse.json({ ok: true, issued: 0, waiting: 0 })

  const stripe = stripeOrNull()
  const { data: billing } = await admin.from('academy_billing').select('stripe_account_id').eq('academy_id', due[0].academy_id).maybeSingle()
  if (!stripe || !billing?.stripe_account_id) {
    return NextResponse.json({ ok: false, issued: 0, waiting: due.length, error: "Stripe isn't set up for this club here. The refunds are recorded and can be issued once it is." }, { status: 503 })
  }

  let issued = 0
  const failed: string[] = []
  for (const b of due) {
    if (!b.stripe_payment_intent) {
      failed.push('A booking has no card payment to refund.')
      continue
    }
    try {
      const refund = await stripe.refunds.create(
        { payment_intent: b.stripe_payment_intent, amount: b.amount_cents, metadata: { event_booking_id: b.id, event_id: eventId } },
        { stripeAccount: billing.stripe_account_id, idempotencyKey: `event-refund-${b.id}` }
      )
      // A card refund succeeds at once; anything slower is finished by the webhook.
      if (refund.status === 'succeeded') await admin.rpc('club_event_booking_refunded' as never, { p_booking: b.id, p_refund: refund.id } as never)
      else await admin.from('club_event_bookings' as never).update({ stripe_refund_id: refund.id } as never).eq('id', b.id)
      issued += 1
    } catch (e) {
      failed.push(e instanceof Error ? e.message : 'Stripe refused a refund')
    }
  }
  return NextResponse.json({ ok: failed.length === 0, issued, waiting: due.length - issued, ...(failed.length ? { error: failed[0] } : {}) }, { status: failed.length ? 502 : 200 })
}
