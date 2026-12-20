import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { coachProAvailable } from '@/lib/coach-pro-server'

/**
 * Can Coach Pro be bought on this deployment? A yes or no and nothing else:
 * a price is set and Stripe is in TEST mode (lib/coach-pro-rules.ts). The
 * screens ask before they draw a button that would be refused.
 */
export async function GET() {
  let available = false
  try {
    available = await coachProAvailable(createAdminClient())
  } catch {
    available = false
  }
  return NextResponse.json({ available })
}
