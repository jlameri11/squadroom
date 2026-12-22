import { NextResponse } from 'next/server'
import { providersShown } from '@/lib/sign-in/rules'

/**
 * Which sign-in buttons this deployment shows (0530): Google and Apple are
 * offered only once they are set up — the two environment names below are
 * switched on after Joey's clicks in docs/SIGN_IN.md — and Google only where
 * Apple is too. Unset (today): no button, and the sign-in screen is exactly
 * as it was.
 */
export function GET() {
  return NextResponse.json(providersShown({ google: process.env.AUTH_GOOGLE_ENABLED, apple: process.env.AUTH_APPLE_ENABLED }))
}
