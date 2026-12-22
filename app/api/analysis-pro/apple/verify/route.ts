import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { appleConfig, readAppleTransaction } from '@/lib/analysis-pro/apple'
import { howToCancel } from '@/lib/analysis-pro/rules'
import { recordEntitlement } from '@/lib/analysis-pro/server'
import type { Db } from '@/lib/billing/server'

/**
 * The iPhone app has just bought Analysis Pro (0523): it hands over the
 * transaction StoreKit signed. It is verified here, offline, against Apple's
 * root certificate — the phone's word that it paid is a claim; Apple's
 * signature is a fact. Which child it is for is the purchase intent the
 * transaction carries (appAccountToken), which must be this account's own.
 * Unset APPLE_IAP_BUNDLE_ID: refused politely.
 */
export async function POST(request: Request) {
  const cfg = appleConfig()
  if (!cfg) return NextResponse.json({ error: 'Apple purchases are not set up yet.' }, { status: 503 })
  const body = (await request.json().catch(() => null)) as { signedTransaction?: string; signedRenewalInfo?: string } | null
  if (typeof body?.signedTransaction !== 'string' || body.signedTransaction.length > 20000) return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  const supabase = (await createClient()) as unknown as Db
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })

  const read = readAppleTransaction(body.signedTransaction, body.signedRenewalInfo, cfg)
  if ('refused' in read) return NextResponse.json({ error: 'That purchase could not be checked with Apple.', why: read.refused }, { status: 400 })
  const admin = createAdminClient() as unknown as Db
  const { data: intent } = read.record.intent ? await admin.from('analysis_pro_intents').select('buyer_id').eq('id', read.record.intent).maybeSingle() : { data: null }
  if (!intent || intent.buyer_id !== auth.user.id) return NextResponse.json({ error: 'That purchase was not begun from this account.' }, { status: 403 })
  const done = await recordEntitlement(admin, read.record)
  return NextResponse.json({
    ok: done.entitlement !== null, action: done.action, double: done.double,
    // The child already had Analysis Pro another way: say how to stop paying twice.
    how_to_cancel: done.double ? howToCancel('apple') : null,
  })
}
