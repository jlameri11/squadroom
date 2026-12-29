import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { googleConfig, readGooglePurchase } from '@/lib/analysis-pro/google'
import { rtdnToken } from '@/lib/analysis-pro/rules'
import { recordEntitlement } from '@/lib/analysis-pro/server'
import type { Db } from '@/lib/billing/server'

/**
 * Google Play's Real-time Developer Notifications (0523), pushed by Cloud
 * Pub/Sub: a subscription renewed, lapsed, went on hold or was cancelled.
 * The push says only WHICH purchase token changed; what it is now is asked
 * of Google (never taken from the push). The push URL carries a secret
 * (`?token=`, GOOGLE_PLAY_RTDN_TOKEN) so a stranger cannot make us call
 * Google at will. Unset GOOGLE_PLAY_*: refused politely.
 */
export async function POST(request: Request) {
  const cfg = googleConfig()
  if (!cfg || !cfg.rtdnToken) return NextResponse.json({ error: 'Google Play purchases are not set up yet.' }, { status: 503 })
  const given = Buffer.from(new URL(request.url).searchParams.get('token') ?? '')
  const want = Buffer.from(cfg.rtdnToken)
  if (given.length !== want.length || !timingSafeEqual(given, want)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const about = rtdnToken(await request.json().catch(() => null), cfg.packageName)
  if (!about) return NextResponse.json({ received: true, ignored: true })
  try {
    const read = await readGooglePurchase(about.token)
    if ('refused' in read) return NextResponse.json({ received: true, ignored: read.refused })
    const done = await recordEntitlement(createAdminClient() as unknown as Db, read.record)
    return NextResponse.json({ received: true, action: done.action })
  } catch (err) {
    console.error('google rtdn failed', err instanceof Error ? err.message : err)
    return NextResponse.json({ error: 'Try again' }, { status: 500 })
  }
}
