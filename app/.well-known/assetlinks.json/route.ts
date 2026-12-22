import { NextResponse } from 'next/server'

/**
 * Android's association file (0530): the same job as Apple's, for a
 * fingerprint in the Android app. There is no Android project yet; this
 * answers only once its package name and signing certificate are set
 * (GOOGLE_PLAY_PACKAGE_NAME, ANDROID_CERT_SHA256), and is a 404 until then.
 */
export function GET() {
  const pkg = process.env.GOOGLE_PLAY_PACKAGE_NAME
  const cert = process.env.ANDROID_CERT_SHA256
  if (!pkg || !cert) return new NextResponse('Not found', { status: 404 })
  return NextResponse.json(
    [{ relation: ['delegate_permission/common.get_login_creds', 'delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: pkg, sha256_cert_fingerprints: cert.split(',').map((c) => c.trim()) } }],
    { headers: { 'cache-control': 'public, max-age=3600' } })
}
