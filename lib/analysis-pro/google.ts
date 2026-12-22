import { createHash, createSign } from 'node:crypto'
import { googleEntitlement, type EntitlementRecord, type GoogleSubscription } from '@/lib/analysis-pro/rules'

/**
 * Google Play's word on a purchase (0523): the Play Developer API is asked
 * about a purchase token with a service account, and what it answers is the
 * subscription as it is. A Real-time Developer Notification only says WHICH
 * token changed; the token is then read back the same way.
 *
 * Server only. Unset GOOGLE_PLAY_PACKAGE_NAME or GOOGLE_PLAY_SERVICE_ACCOUNT:
 * the routes refuse politely and nothing is asked or recorded.
 *
 * BUILT, NEVER RUN AGAINST GOOGLE: there is no Android project in the repo
 * and no Play Console account. The mapping of Google's answer is proven
 * with made-up answers; the two calls below have never been made.
 */
type ServiceAccount = { client_email: string; private_key: string }

export function googleConfig(): { packageName: string; account: ServiceAccount; allowTest: boolean; rtdnToken: string | null } | null {
  const packageName = process.env.GOOGLE_PLAY_PACKAGE_NAME
  const raw = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT
  if (!packageName || !raw) return null
  try {
    const json = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8')
    const account = JSON.parse(json) as ServiceAccount
    if (!account.client_email || !account.private_key) return null
    return { packageName, account, allowTest: process.env.GOOGLE_PLAY_ALLOW_TEST === '1', rtdnToken: process.env.GOOGLE_PLAY_RTDN_TOKEN ?? null }
  } catch {
    return null
  }
}

/** What we keep of a purchase token: its SHA-256. The token is a bearer secret. */
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex')

const b64url = (v: string | Buffer) => Buffer.from(v).toString('base64url')

/** The service account's signed request for an access token (RS256), as Google's OAuth asks. */
export function serviceAccountAssertion(account: ServiceAccount, now = Math.floor(Date.now() / 1000)): string {
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claims = b64url(JSON.stringify({
    iss: account.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 600,
  }))
  const signature = createSign('RSA-SHA256').update(`${header}.${claims}`).sign(account.private_key)
  return `${header}.${claims}.${b64url(signature)}`
}

async function accessToken(account: ServiceAccount): Promise<string> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: serviceAccountAssertion(account) }),
  })
  const j = (await res.json().catch(() => ({}))) as { access_token?: string }
  if (!res.ok || !j.access_token) throw new Error('Google did not accept the service account')
  return j.access_token
}

/** Ask Google Play what a purchase token is now, record-shaped; acknowledge a new purchase (Google refunds one left unacknowledged for three days). */
export async function readGooglePurchase(token: string): Promise<{ record: EntitlementRecord } | { refused: string }> {
  const cfg = googleConfig()
  if (!cfg) return { refused: 'Google Play purchases are not set up yet.' }
  const bearer = await accessToken(cfg.account)
  const base = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(cfg.packageName)}/purchases`
  const res = await fetch(`${base}/subscriptionsv2/tokens/${encodeURIComponent(token)}`, { headers: { authorization: `Bearer ${bearer}` } })
  if (res.status === 404 || res.status === 410) return { refused: 'Google Play does not know that purchase' }
  if (!res.ok) throw new Error(`Google Play answered ${res.status}`)
  const sub = (await res.json()) as GoogleSubscription
  const read = googleEntitlement(sub, tokenHash(token), { allowTest: cfg.allowTest })
  if ('refused' in read) return read
  if (read.acknowledge && read.record.product_id) {
    await fetch(`${base}/subscriptions/${encodeURIComponent(read.record.product_id)}/tokens/${encodeURIComponent(token)}:acknowledge`, {
      method: 'POST', headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' }, body: '{}',
    }).catch(() => null)
  }
  return { record: read.record }
}
