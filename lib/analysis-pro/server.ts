import type Stripe from 'stripe'
import type { Db } from '@/lib/billing/server'

/** Read a parent's Analysis Pro subscription back from Stripe and record it. Built with 0523; until then nothing is one. */
export async function syncAnalysisPro(_stripe: Stripe, _admin: Db, _subscriptionId: string): Promise<{ action: string; playerId: string | null }> {
  return { action: 'ignored', playerId: null }
}
