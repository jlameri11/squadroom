import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

/**
 * Is the site reaching its database? `scripts/check-live.mjs` asks after
 * every deploy.
 *
 * Open to anybody, so it does only what anybody may do (security pass,
 * 26 Nov 2026): one call with the publishable key to `public_status`, the
 * same thing the public status strip reads. It used to build the
 * service-role client and run three queries per call, and say which region
 * the function runs in.
 */
export async function GET() {
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false },
  })
  const started = Date.now()
  const { error } = await client.rpc('public_status')
  return NextResponse.json({ ok: !error, roundTripMs: Date.now() - started }, { status: error ? 503 : 200, headers: { 'Cache-Control': 'public, max-age=10' } })
}
