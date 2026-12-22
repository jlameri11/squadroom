import { NextResponse } from 'next/server'

/**
 * Apple's association file (0530): it tells an iPhone that the Squadroom app
 * may use the passkeys saved for this site — which is what makes "sign in
 * with Face ID" work inside the app (docs/SIGN_IN.md §4). Served only when
 * the app's team and bundle ids are set (the push key's own variables,
 * docs/APPLE_SETUP.md); until then there is no app to name and this is a 404.
 */
export function GET() {
  const team = process.env.APNS_TEAM_ID
  const bundle = process.env.APNS_BUNDLE_ID
  if (!team || !bundle) return new NextResponse('Not found', { status: 404 })
  return NextResponse.json({ webcredentials: { apps: [`${team}.${bundle}`] } }, { headers: { 'cache-control': 'public, max-age=3600' } })
}
