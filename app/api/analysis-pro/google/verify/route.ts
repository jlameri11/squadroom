import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { googleConfig, readGooglePurchase } from '@/lib/analysis-pro/google'
import { howToCancel } from '@/lib/analysis-pro/rules'
import { recordEntitlement } from '@/lib/analysis-pro/server'
import type { Db } from '@/lib/billing/server'

/**
 * The Android app has just bought Analysis Pro (0523): it hands over Play
 * Billing's purchase token, and Google is asked what that token is. Which
 * child it is for is the purchase intent it carries (the obfuscated account
 * id), which must be this account's own. Unset GOOGLE_PLAY_*: refused politely.
 */
export async function POST(request: Request) {
  if (!googleConfig()) return NextResponse.json({ error: 'Google Play purchases are not set up yet.' }, { status: 503 })
  const body = (await request.json().catch(() => null)) as { purchaseToken?: string } | null
  if (typeof body?.purchaseToken !== 'string' || body.purchaseToken.length < 20 || body.purchaseToken.length > 2000) return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  const supabase = (await createClient()) as unknown as Db
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })

  const read = await readGooglePurchase(body.purchaseToken).catch(() => ({ refused: 'Google Play did not answer' }))
  if ('refused' in read) return NextResponse.json({ error: 'That purchase could not be checked with Google Play.', why: read.refused }, { status: 400 })
  const admin = createAdminClient() as unknown as Db
  const { data: intent } = read.record.intent ? await admin.from('analysis_pro_intents').select('buyer_id').eq('id', read.record.intent).maybeSingle() : { data: null }
  if (!intent || intent.buyer_id !== auth.user.id) return NextResponse.json({ error: 'That purchase was not begun from this account.' }, { status: 403 })
  const done = await recordEntitlement(admin, read.record)
  return NextResponse.json({ ok: done.entitlement !== null, action: done.action, double: done.double, how_to_cancel: done.double ? howToCancel('google') : null })
}
