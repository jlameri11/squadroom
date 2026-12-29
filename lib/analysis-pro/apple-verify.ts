import { X509Certificate, verify as verifySignature } from 'node:crypto'

/**
 * Apple's signature, checked OFFLINE (0523). The one function that decides
 * whether a message was signed by the App Store. It imports nothing of the
 * app's (only node:crypto), so the suite loads this file directly and proves
 * every step against a certificate chain it mints itself.
 *
 * An App Store transaction, a renewal's info and an App Store Server
 * Notification (V2) are each a JWS whose header carries the certificate
 * chain that signed it (x5c: leaf, intermediate, root). Steps, each of which
 * must hold:
 *   1. ES256, with a chain of at least a leaf and an intermediate;
 *   2. the leaf was issued and signed by the intermediate, the intermediate
 *      by a TRUSTED root handed in by the caller — the root the message
 *      itself offers is ignored, or anyone could sign with their own;
 *   3. both are within their dates at `now`;
 *   4. they carry Apple's marker extensions (a leaf for App Store receipts,
 *      1.2.840.113635.100.6.11.1; an Apple Worldwide Developer Relations
 *      intermediate, 1.2.840.113635.100.6.2.1) — so another certificate
 *      Apple issued for something else cannot sign a purchase;
 *   5. the signature over header.payload verifies with the leaf's key.
 * Returns the payload; throws with the reason otherwise.
 */
const OID_LEAF = Buffer.from('060a2a864886f76364060b01', 'hex')
const OID_INTERMEDIATE = Buffer.from('060a2a864886f76364060201', 'hex')

export function verifyAppleJws<T = Record<string, unknown>>(jws: string, roots: Buffer[], now = Date.now()): T {
  const parts = typeof jws === 'string' ? jws.split('.') : []
  if (parts.length !== 3 || parts.some((p) => !/^[A-Za-z0-9_-]+$/.test(p))) throw new Error('not a signed message')
  let header: { alg?: unknown; x5c?: unknown }
  let payload: T
  try {
    header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'))
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
  } catch {
    throw new Error('not a signed message')
  }
  if (header.alg !== 'ES256') throw new Error('not signed the way Apple signs')
  const x5c = header.x5c
  if (!Array.isArray(x5c) || x5c.length < 2 || !x5c.every((c) => typeof c === 'string')) throw new Error('no certificate chain')
  let leaf: X509Certificate
  let mid: X509Certificate
  try {
    leaf = new X509Certificate(Buffer.from(x5c[0] as string, 'base64'))
    mid = new X509Certificate(Buffer.from(x5c[1] as string, 'base64'))
  } catch {
    throw new Error('a certificate in the chain does not parse')
  }
  const at = new Date(now)
  for (const c of [leaf, mid]) {
    if (new Date(c.validFrom) > at || new Date(c.validTo) < at) throw new Error('a certificate in the chain is outside its dates')
  }
  if (!leaf.checkIssued(mid) || !leaf.verify(mid.publicKey)) throw new Error('the signing certificate was not issued by the intermediate')
  const trusted = roots.some((der) => {
    try {
      const root = new X509Certificate(der)
      return mid.checkIssued(root) && mid.verify(root.publicKey)
    } catch {
      return false
    }
  })
  if (!trusted) throw new Error('the chain does not lead to Apple’s root')
  if (!leaf.raw.includes(OID_LEAF)) throw new Error('the signing certificate is not for App Store receipts')
  if (!mid.raw.includes(OID_INTERMEDIATE)) throw new Error('the intermediate is not Apple’s developer relations certificate')
  const ok = verifySignature('sha256', Buffer.from(`${parts[0]}.${parts[1]}`), { key: leaf.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(parts[2], 'base64url'))
  if (!ok) throw new Error('the signature does not match')
  return payload
}
