import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { billingStripe, type Db } from '@/lib/billing/server'
import { drainBillingJobs, emailBillingReminders, resyncClubBills, resyncCoachPro } from '@/lib/billing/jobs'
import '@/lib/analysis-pro/jobs'

/**
 * Do the work the database queued for Stripe (lib/billing/jobs.ts), now.
 * For the scheduled sweep and for the suites. Authorised by the service-role
 * key itself: whoever holds it can already do everything this does. No
 * session opens it.
 */
export async function POST(request: Request) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
  const given = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const a = Buffer.from(given)
  const b = Buffer.from(key)
  if (!key || a.length !== b.length || !timingSafeEqual(a, b)) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const s = billingStripe()
  if (!s.stripe) return NextResponse.json({ error: s.error }, { status: 503 })
  const admin = createAdminClient() as unknown as Db
  const body = (await request.json().catch(() => null)) as { resync?: boolean; email?: boolean } | null
  const jobs = await drainBillingJobs(s.stripe, admin, 50)
  const resynced = body?.resync ? await resyncClubBills(s.stripe, admin) : 0
  const coachPro = body?.resync ? await resyncCoachPro(s.stripe, admin) : 0
  const emailed = body?.email ? await emailBillingReminders(admin) : 0
  return NextResponse.json({ ok: true, ...jobs, resynced, coach_pro_resynced: coachPro, emailed })
}
