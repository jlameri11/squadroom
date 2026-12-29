import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { appleConfig, readAppleNotification } from '@/lib/analysis-pro/apple'
import { recordEntitlement } from '@/lib/analysis-pro/server'
import type { Db } from '@/lib/billing/server'

/**
 * App Store Server Notifications, version 2 (0523): Apple telling us a
 * subscription renewed, lapsed, failed to renew, was refunded or had
 * auto-renew turned off. The body is `{ signedPayload }`; its signature is
 * the whole security model here (verified offline to Apple's root, as a
 * purchase is) — there is no shared secret and no session.
 *
 * 200 for anything verified, recorded or ignored on purpose; 400 for a
 * signature that does not hold (Apple does not retry those); 500 only when
 * the database did not answer, which asks Apple to try again.
 * Unset APPLE_IAP_BUNDLE_ID: refused politely.
 */
export async function POST(request: Request) {
  const cfg = appleConfig()
  if (!cfg) return NextResponse.json({ error: 'Apple purchases are not set up yet.' }, { status: 503 })
  const body = (await request.json().catch(() => null)) as { signedPayload?: string } | null
  if (typeof body?.signedPayload !== 'string' || body.signedPayload.length > 60000) return new Response('Bad request', { status: 400 })
  const read = readAppleNotification(body.signedPayload, cfg)
  if ('refused' in read) {
    // Not signed by Apple: refuse. Signed, but not about one of our subscriptions: heard and ignored.
    if (read.type === null) return new Response('Bad signature', { status: 400 })
    return NextResponse.json({ received: true, ignored: read.refused })
  }
  try {
    const done = await recordEntitlement(createAdminClient() as unknown as Db, read.record)
    return NextResponse.json({ received: true, type: read.type, action: done.action })
  } catch (err) {
    console.error('apple notification failed', err instanceof Error ? err.message : err)
    return NextResponse.json({ error: 'Try again' }, { status: 500 })
  }
}
