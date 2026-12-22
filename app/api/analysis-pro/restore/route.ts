import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { appleConfig, readAppleTransaction } from '@/lib/analysis-pro/apple'
import { googleConfig, readGooglePurchase } from '@/lib/analysis-pro/google'
import { analysisStripe, recordEntitlement, syncAnalysisPro } from '@/lib/analysis-pro/server'
import type { EntitlementRecord } from '@/lib/analysis-pro/rules'
import type { Db } from '@/lib/billing/server'

/**
 * Restore purchases (0523). One entitlement per child, whichever shop it
 * came from: a parent on a new phone, or who paid on the web and opens the
 * app, gets back what they bought.
 *   · always: every web subscription this account bought is read back from
 *     Stripe (so a purchase the webhook never told us about is found);
 *   · from the iPhone app: the signed transactions StoreKit holds for this
 *     Apple ID (`transactions`), each verified offline;
 *   · from the Android app: the purchase tokens Play Billing holds
 *     (`tokens`), each asked of Google.
 * A store's receipt is only ever attached to the child its purchase was
 * begun for by THIS account (the intent it carries): restoring on somebody
 * else's account gives them nothing.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { transactions?: { transaction: string; renewal?: string }[]; tokens?: string[] } | null
  const supabase = (await createClient()) as unknown as Db
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const admin = createAdminClient() as unknown as Db
  let restored = 0
  const notes: string[] = []

  const mineOnly = async (record: EntitlementRecord): Promise<boolean> => {
    if (record.original_id) {
      const { data: row } = await admin.from('child_analysis_pro').select('buyer_id').eq('source', record.source).eq('store_original_id', record.original_id).maybeSingle()
      if (row) return row.buyer_id === auth.user!.id
    }
    if (!record.intent) return false
    const { data: intent } = await admin.from('analysis_pro_intents').select('buyer_id').eq('id', record.intent).maybeSingle()
    return intent?.buyer_id === auth.user!.id
  }

  const s = analysisStripe()
  if (s.stripe) {
    const { data: rows } = await admin.from('child_analysis_pro').select('stripe_subscription_id').eq('buyer_id', auth.user.id).eq('source', 'stripe').not('stripe_subscription_id', 'is', null)
    for (const r of rows ?? []) {
      const done = await syncAnalysisPro(s.stripe, admin, r.stripe_subscription_id as string).catch(() => null)
      if (done && done.action !== 'ignored') restored++
    }
  }

  const apple = appleConfig()
  if (body?.transactions?.length) {
    if (!apple) notes.push('Apple purchases are not set up yet.')
    else {
      for (const t of body.transactions.slice(0, 20)) {
        const read = readAppleTransaction(t.transaction, t.renewal, apple)
        if ('record' in read && (await mineOnly(read.record))) {
          const done = await recordEntitlement(admin, read.record)
          if (done.entitlement) restored++
        }
      }
    }
  }
  if (body?.tokens?.length) {
    if (!googleConfig()) notes.push('Google Play purchases are not set up yet.')
    else {
      for (const token of body.tokens.slice(0, 20)) {
        const read = await readGooglePurchase(token).catch(() => null)
        if (read && 'record' in read && (await mineOnly(read.record))) {
          const done = await recordEntitlement(admin, read.record)
          if (done.entitlement) restored++
        }
      }
    }
  }
  return NextResponse.json({ ok: true, restored, notes })
}
