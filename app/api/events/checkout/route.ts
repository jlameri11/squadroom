import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { stripeOrNull, siteUrl } from '@/lib/stripe/client'

/**
 * Pay for a hosted event's tickets (0562), "in the same tap" as Going.
 *
 * The booking is the caller's own, read through their own session: RLS
 * shows a person only their booking, so a successful read IS the check.
 * THE AMOUNT IS THE DATABASE'S — worked out by `rsvp_club_event` from the
 * ticket prices and kept on the booking; the body carries a booking id and
 * nothing else. The charge is made ON the club's connected account, cards
 * only, with no application fee and no code path that could add one:
 * parent → club, in full (0065). The webhook, not this route and not the
 * browser's return, marks it paid.
 */
type Line = { name: string; qty: number; price_cents: number }

export async function POST(request: Request) {
  const stripe = stripeOrNull()
  if (!stripe) return NextResponse.json({ error: 'Payments are not set up yet.' }, { status: 503 })

  const body = await request.json().catch(() => null)
  const { bookingId } = (body ?? {}) as { bookingId?: string }
  if (!bookingId || !/^[0-9a-f-]{36}$/i.test(bookingId)) return NextResponse.json({ error: 'Bad request' }, { status: 400 })

  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })

  // 0571: a player under 18 never pays (the database refuses a priced booking of theirs too).
  const { data: mayPay } = await supabase.rpc('i_may_pay' as never)
  if (mayPay === false) return NextResponse.json({ error: 'A player under 18 can’t pay. A parent pays from their own account.' }, { status: 403 })

  const { data: booking } = await supabase
    .from('club_event_bookings' as never)
    .select('id, event_id, academy_id, profile_id, status, lines, amount_cents, currency, pay_status, hold_until')
    .eq('id', bookingId)
    .eq('profile_id', auth.user.id)
    .maybeSingle()
  const b = booking as unknown as {
    id: string; event_id: string; academy_id: string; status: string; lines: Line[]; amount_cents: number; currency: string; pay_status: string; hold_until: string | null
  } | null
  if (!b) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (b.pay_status === 'paid') return NextResponse.json({ error: 'This is already paid.' }, { status: 409 })
  if (b.status !== 'going' || b.pay_status !== 'due' || b.amount_cents <= 0) {
    return NextResponse.json({ error: b.status === 'waitlist' ? 'You are on the waiting list. There is nothing to pay until a place comes up.' : 'There is nothing to pay.' }, { status: 409 })
  }

  const admin = createAdminClient()
  const [{ data: event }, { data: billingRow }] = await Promise.all([
    admin.from('club_events' as never).select('id, title, starts_at, cancelled_at').eq('id', b.event_id).maybeSingle(),
    admin.from('academy_billing').select('stripe_account_id, charges_enabled').eq('academy_id', b.academy_id).maybeSingle(),
  ])
  const e = event as unknown as { id: string; title: string; starts_at: string; cancelled_at: string | null } | null
  if (!e || e.cancelled_at) return NextResponse.json({ error: 'This event was cancelled.' }, { status: 409 })
  if (!billingRow?.stripe_account_id || !billingRow.charges_enabled) {
    return NextResponse.json({ error: 'This club has not finished setting up payments yet.' }, { status: 409 })
  }

  const lines = (b.lines ?? []).filter((l) => l.qty > 0 && l.price_cents > 0)
  const total = lines.reduce((n, l) => n + l.qty * l.price_cents, 0)
  // The lines and the amount were written by the same function; if they ever disagree, nobody is charged.
  if (total !== b.amount_cents) return NextResponse.json({ error: 'Could not work out what is owed.' }, { status: 500 })

  const session = await stripe.checkout.sessions.create(
    {
      mode: 'payment',
      // Cards only, as every checkout here is (3 Nov 2026): no Klarna, Zip or Link on a junior club's page.
      payment_method_types: ['card'],
      line_items: lines.map((l) => ({
        quantity: l.qty,
        price_data: { currency: b.currency, unit_amount: l.price_cents, product_data: { name: `${e.title} — ${l.name}` } },
      })),
      // The place is held for half an hour (0562); the session lasts as long, Stripe's minimum.
      expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
      success_url: `${siteUrl()}/calendar/events/${e.id}?paid=1`,
      cancel_url: `${siteUrl()}/calendar/events/${e.id}?cancelled=1`,
      // Everything the webhook needs; it never trusts what a browser brings back.
      metadata: { kind: 'event_booking', booking_id: b.id, event_id: e.id, academy_id: b.academy_id, profile_id: auth.user.id },
    },
    { stripeAccount: billingRow.stripe_account_id }
  )
  await admin.from('club_event_bookings' as never).update({ stripe_session_id: session.id } as never).eq('id', b.id).eq('pay_status', 'due')

  return NextResponse.json({ url: session.url, session_id: session.id, amount_cents: b.amount_cents })
}
