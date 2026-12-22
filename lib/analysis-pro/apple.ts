import { createHash } from 'node:crypto'
import { APPLE_ROOT_CA_G3_DER_B64, appleEntitlement, type AppleRenewal, type AppleTransaction, type EntitlementRecord } from '@/lib/analysis-pro/rules'
import { verifyAppleJws } from '@/lib/analysis-pro/apple-verify'

/**
 * Apple's signed word, checked OFFLINE (0523): an App Store transaction, a
 * renewal's info and an App Store Server Notification (V2) are each a JWS
 * whose header carries the certificate chain that signed it. Nothing here
 * calls Apple: the chain is verified up to Apple Root CA - G3, which is in
 * the repo (lib/analysis-pro/rules.ts) — never to the root the message
 * itself offers. The check itself is lib/analysis-pro/apple-verify.ts.
 *
 * Server only (node:crypto). Unset APPLE_IAP_BUNDLE_ID: the routes refuse
 * politely and nothing is verified or recorded.
 *
 * BUILT, NOT YET SEEN WITH A REAL APPLE SIGNATURE: there is no Apple
 * Developer account. The suite proves every step against a certificate
 * chain it mints itself (the same shapes and Apple's own marker OIDs).
 */
export function appleConfig(): { bundleId: string; allowSandbox: boolean } | null {
  const bundleId = process.env.APPLE_IAP_BUNDLE_ID
  if (!bundleId) return null
  return { bundleId, allowSandbox: process.env.APPLE_IAP_ALLOW_SANDBOX === '1' }
}

export const appleRoots = (): Buffer[] => [Buffer.from(APPLE_ROOT_CA_G3_DER_B64, 'base64')]
export const sha256Hex = (b: Buffer | string) => createHash('sha256').update(b).digest('hex').toUpperCase()

/** A signed transaction (from the phone: a purchase or a restore) as a record, or why not. */
export function readAppleTransaction(signedTransaction: string, signedRenewal: string | null | undefined, cfg: { bundleId: string; allowSandbox: boolean },
  opts: { roots?: Buffer[]; now?: number } = {}): { record: EntitlementRecord } | { refused: string } {
  let tx: AppleTransaction
  let renewal: AppleRenewal | null = null
  try {
    tx = verifyAppleJws<AppleTransaction>(signedTransaction, opts.roots ?? appleRoots(), opts.now)
    if (signedRenewal) renewal = verifyAppleJws<AppleRenewal>(signedRenewal, opts.roots ?? appleRoots(), opts.now)
  } catch (err) {
    return { refused: (err as Error).message }
  }
  return appleEntitlement(tx, renewal, cfg, opts.now)
}

type NotificationPayload = {
  notificationType?: string; subtype?: string
  data?: { bundleId?: string; environment?: string; signedTransactionInfo?: string; signedRenewalInfo?: string }
}

/**
 * An App Store Server Notification, version 2: `{ signedPayload }`. The
 * outer JWS is verified, then the transaction and renewal inside it (each
 * its own JWS). What comes back is the subscription as it IS — the same
 * record a purchase makes — so a renewal, an expiry, a failed renewal, a
 * refund and "turned auto-renew off" all arrive as one thing: the truth.
 */
export function readAppleNotification(signedPayload: string, cfg: { bundleId: string; allowSandbox: boolean },
  opts: { roots?: Buffer[]; now?: number } = {}): { type: string; record: EntitlementRecord } | { type: string | null; refused: string } {
  let outer: NotificationPayload
  try {
    outer = verifyAppleJws<NotificationPayload>(signedPayload, opts.roots ?? appleRoots(), opts.now)
  } catch (err) {
    return { type: null, refused: (err as Error).message }
  }
  const type = `${outer.notificationType ?? ''}${outer.subtype ? `:${outer.subtype}` : ''}`
  if (!outer.data?.signedTransactionInfo) return { type, refused: 'nothing about a subscription' }
  const read = readAppleTransaction(outer.data.signedTransactionInfo, outer.data.signedRenewalInfo, cfg, opts)
  return 'record' in read ? { type, record: read.record } : { type, refused: read.refused }
}
