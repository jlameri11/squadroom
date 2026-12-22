import { NextResponse } from 'next/server'
import { createClient, getUserId } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { feeLine, sendClubEmails } from '@/lib/mail/club-email'
import { siteUrl } from '@/lib/stripe/client'

/**
 * The club's "offer accepted" email (hiro item 8), once, to the parent who
 * is looking at their accepted offer. The offer page calls this when it
 * sees the place is theirs — whether that happened on the tap or when the
 * deposit landed — and the offer remembers it was sent.
 */
export async function POST(request: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { offerId } = ((await request.json().catch(() => null)) ?? {}) as { offerId?: string }
  if (!offerId) return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  // Theirs to see? The same question the page asks.
  const supabase = await createClient()
  const { data: mine } = await supabase.rpc('my_offers')
  const offer = ((mine ?? []) as unknown as { id: string; state: string; offers_on?: boolean; player: string; squad: string | null; squad_program: string; season: string | null; fee_request_id: string | null }[]).find((o) => o.id === offerId)
  if (!offer) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (offer.state !== 'accepted' || !offer.offers_on) return NextResponse.json({ sent: false })

  const admin = createAdminClient()
  const { data: row } = await admin.from('offers').select('*').eq('id', offerId).maybeSingle()
  const o = row as unknown as { academy_id: string; accepted_mailed_at: string | null } | null
  if (!o || o.accepted_mailed_at) return NextResponse.json({ sent: false })
  await admin.from('offers').update({ accepted_mailed_at: new Date().toISOString() } as never).eq('id', offerId)
  let fee = ''
  if (offer.fee_request_id) {
    const { data: pr } = await admin.from('payment_requests').select('*').eq('id', offer.fee_request_id).maybeSingle()
    if (pr) {
      const { data: dep } = await admin.rpc('deposit_cents_for' as never, { p_request: pr.id, p_net: pr.amount_cents } as never)
      fee = feeLine({ amount_cents: pr.amount_cents, deposit_cents: Number(dep ?? 0) || null, due_on: pr.due_on })
    }
  }
  const mail = await sendClubEmails(admin, o.academy_id, [{
    profileId: userId,
    kind: 'offer_accepted',
    link: `${siteUrl()}/`,
    fields: { child_first_name: offer.player.split(' ')[0], team_name: offer.squad ?? offer.squad_program, season: offer.season ?? '', fee_line: fee },
  }])
  return NextResponse.json({ sent: mail.email === 'sent', email: mail.email })
}
