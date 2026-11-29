import { NextResponse } from 'next/server'

/**
 * Retired (security pass, 29 Nov 2026, A-7). This emailed a sign-in link to
 * a staff address. No screen has called it since sign-in moved to a password
 * and an emailed code (/api/account/code, which keeps its limits in the
 * database, per address and per place). What was left here was a route that
 * only looked at the first page of accounts and counted its tries in the
 * memory of whichever server instance answered. Gone rather than mended:
 * one way to sign in, one set of limits.
 */
export async function POST() {
  return NextResponse.json({ error: 'Sign in with your email and the code we send you.' }, { status: 410 })
}
