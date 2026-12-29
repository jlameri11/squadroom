import { createHash, createPublicKey, verify as verifySignature, constants, type KeyObject } from 'node:crypto'

/**
 * Passkeys (WebAuthn), verified by us (0530). No library: the two checks a
 * server makes — a new passkey being registered, and a passkey signing a
 * challenge to sign in — are a page of well-specified bytes, and this file
 * imports nothing of the app's (only node:crypto), so the suite loads it
 * directly and plays the authenticator itself.
 *
 * What a passkey is here: a FIRST factor. It replaces typing a password; the
 * session it leads to is an ordinary one, and the two-step wall for owners,
 * admins and league staff asks as before. Nothing here mints a two-step pass.
 *
 * Attestation is not asked for ('none'): we do not care which make of phone
 * holds the key, only that the same key signs next time.
 */
export const b64url = (b: Buffer | Uint8Array | string) => Buffer.from(b as Buffer).toString('base64url')
export const fromB64url = (s: string) => Buffer.from(s, 'base64url')

// ------------------------------------------------------------------- CBOR
// The subset WebAuthn uses: unsigned and negative integers, byte and text
// strings, arrays, maps, true/false/null. Anything else is refused.
export function cborDecode(buf: Buffer, at = 0): { value: unknown; end: number } {
  if (at >= buf.length) throw new Error('cbor: ran out')
  const first = buf[at]
  const major = first >> 5
  const info = first & 31
  let n: number
  let p = at + 1
  if (info < 24) n = info
  else if (info === 24) { n = buf.readUInt8(p); p += 1 }
  else if (info === 25) { n = buf.readUInt16BE(p); p += 2 }
  else if (info === 26) { n = buf.readUInt32BE(p); p += 4 }
  else if (info === 27) { const big = buf.readBigUInt64BE(p); if (big > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('cbor: too big'); n = Number(big); p += 8 }
  else if (major === 7 && (info === 20 || info === 21 || info === 22)) return { value: info === 20 ? false : info === 21 ? true : null, end: p }
  else throw new Error('cbor: unsupported')
  switch (major) {
    case 0: return { value: n, end: p }
    case 1: return { value: -1 - n, end: p }
    case 2: if (p + n > buf.length) throw new Error('cbor: ran out'); return { value: buf.subarray(p, p + n), end: p + n }
    case 3: if (p + n > buf.length) throw new Error('cbor: ran out'); return { value: buf.subarray(p, p + n).toString('utf8'), end: p + n }
    case 4: {
      const out: unknown[] = []
      for (let i = 0; i < n; i++) { const r = cborDecode(buf, p); out.push(r.value); p = r.end }
      return { value: out, end: p }
    }
    case 5: {
      const out = new Map<unknown, unknown>()
      for (let i = 0; i < n; i++) { const k = cborDecode(buf, p); const v = cborDecode(buf, k.end); out.set(k.value, v.value); p = v.end }
      return { value: out, end: p }
    }
    default: throw new Error('cbor: unsupported')
  }
}

// --------------------------------------------------------- authenticator data
export type AuthData = {
  rpIdHash: Buffer; userPresent: boolean; userVerified: boolean; backupEligible: boolean; backedUp: boolean
  signCount: number; credentialId: Buffer | null; cosePublicKey: Buffer | null
}

export function parseAuthData(buf: Buffer): AuthData {
  if (buf.length < 37) throw new Error('authenticator data is too short')
  const flags = buf[32]
  const out: AuthData = {
    rpIdHash: buf.subarray(0, 32), userPresent: (flags & 0x01) !== 0, userVerified: (flags & 0x04) !== 0,
    backupEligible: (flags & 0x08) !== 0, backedUp: (flags & 0x10) !== 0,
    signCount: buf.readUInt32BE(33), credentialId: null, cosePublicKey: null,
  }
  if (flags & 0x40) {
    if (buf.length < 55) throw new Error('authenticator data is too short')
    const idLen = buf.readUInt16BE(53)
    if (idLen < 1 || idLen > 1023 || 55 + idLen > buf.length) throw new Error('a credential id of an impossible length')
    out.credentialId = buf.subarray(55, 55 + idLen)
    const key = cborDecode(buf, 55 + idLen)
    out.cosePublicKey = buf.subarray(55 + idLen, key.end)
  }
  return out
}

export const ALGORITHMS = [-7, -8, -257] as const

/** A COSE public key (as the authenticator gave it) as a key we can verify with, and its algorithm. */
export function coseKey(cose: Buffer): { key: KeyObject; algorithm: number } {
  const m = cborDecode(cose).value
  if (!(m instanceof Map)) throw new Error('not a COSE key')
  const kty = m.get(1)
  const alg = m.get(3)
  const bytes = (k: number) => { const v = m.get(k); if (!Buffer.isBuffer(v)) throw new Error('not a COSE key'); return v }
  if (kty === 2 && alg === -7 && m.get(-1) === 1) {
    return { algorithm: -7, key: createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: b64url(bytes(-2)), y: b64url(bytes(-3)) } }) }
  }
  if (kty === 1 && alg === -8 && m.get(-1) === 6) {
    return { algorithm: -8, key: createPublicKey({ format: 'jwk', key: { kty: 'OKP', crv: 'Ed25519', x: b64url(bytes(-2)) } }) }
  }
  if (kty === 3 && alg === -257) {
    return { algorithm: -257, key: createPublicKey({ format: 'jwk', key: { kty: 'RSA', n: b64url(bytes(-1)), e: b64url(bytes(-2)) } }) }
  }
  throw new Error('a kind of key we do not accept')
}

type ClientData = { type?: string; challenge?: string; origin?: string; crossOrigin?: boolean }

function readClientData(clientDataJSON: string, type: string, challenge: string, origins: string[]): Buffer {
  const raw = fromB64url(clientDataJSON)
  let c: ClientData
  try {
    c = JSON.parse(raw.toString('utf8')) as ClientData
  } catch {
    throw new Error('the browser’s part does not parse')
  }
  if (c.type !== type) throw new Error('made for something else')
  if (typeof c.challenge !== 'string' || c.challenge !== challenge) throw new Error('not the challenge we set')
  if (typeof c.origin !== 'string' || !origins.includes(c.origin)) throw new Error('made on another site')
  if (c.crossOrigin === true) throw new Error('made inside another site’s frame')
  return raw
}

const rpHash = (rpId: string) => createHash('sha256').update(rpId).digest()

export type Registered = { credentialId: string; publicKey: string; algorithm: number; signCount: number; backedUp: boolean }

/**
 * A NEW passkey: the browser's answer to navigator.credentials.create().
 * Must hold: made for creating (not signing in), for the challenge we set,
 * on our own site, for our own name (rpId), with the person present AND
 * verified by the device (Face ID, Touch ID, a fingerprint or its PIN), and
 * carrying a public key of a kind we accept.
 */
export function verifyRegistration(x: {
  clientDataJSON: string; attestationObject: string; challenge: string; origins: string[]; rpId: string
}): Registered {
  readClientData(x.clientDataJSON, 'webauthn.create', x.challenge, x.origins)
  const att = cborDecode(fromB64url(x.attestationObject)).value
  if (!(att instanceof Map) || !Buffer.isBuffer(att.get('authData'))) throw new Error('no authenticator data')
  const data = parseAuthData(att.get('authData') as Buffer)
  if (!data.rpIdHash.equals(rpHash(x.rpId))) throw new Error('made for another site')
  if (!data.userPresent || !data.userVerified) throw new Error('the device did not check who was holding it')
  if (!data.credentialId || !data.cosePublicKey) throw new Error('no key came with it')
  const { algorithm } = coseKey(data.cosePublicKey)
  return { credentialId: b64url(data.credentialId), publicKey: b64url(data.cosePublicKey), algorithm, signCount: data.signCount, backedUp: data.backedUp }
}

/**
 * SIGNING IN with a passkey: the browser's answer to navigator.credentials.get().
 * Must hold: made for signing in, for the challenge we set (used once — the
 * caller's to enforce), on our own site, for our own name, the person
 * present and verified by the device, and the signature over
 * authenticatorData ‖ SHA-256(clientDataJSON) made by the key we kept. A
 * counter that goes backwards means the key was copied: refused.
 */
export function verifyAssertion(x: {
  clientDataJSON: string; authenticatorData: string; signature: string
  challenge: string; origins: string[]; rpId: string
  publicKey: string; storedSignCount: number
}): { signCount: number; backedUp: boolean } {
  const client = readClientData(x.clientDataJSON, 'webauthn.get', x.challenge, x.origins)
  const authData = fromB64url(x.authenticatorData)
  const data = parseAuthData(authData)
  if (!data.rpIdHash.equals(rpHash(x.rpId))) throw new Error('made for another site')
  if (!data.userPresent || !data.userVerified) throw new Error('the device did not check who was holding it')
  const { key, algorithm } = coseKey(fromB64url(x.publicKey))
  const signed = Buffer.concat([authData, createHash('sha256').update(client).digest()])
  const sig = fromB64url(x.signature)
  let ok = false
  try {
    ok = algorithm === -8 ? verifySignature(null, signed, key, sig)
      : algorithm === -257 ? verifySignature('sha256', signed, { key, padding: constants.RSA_PKCS1_PADDING }, sig)
      : verifySignature('sha256', signed, key, sig)
  } catch {
    ok = false
  }
  if (!ok) throw new Error('the signature does not match')
  if ((data.signCount > 0 || x.storedSignCount > 0) && data.signCount <= x.storedSignCount) throw new Error('this passkey’s counter went backwards')
  return { signCount: data.signCount, backedUp: data.backedUp }
}

// ---------------------------------------------------------------- options

/** What the browser is asked to create: a passkey kept on the device (discoverable), unlocked by the person themselves. */
export function registrationOptions(x: { rpId: string; rpName: string; userId: string; userName: string; displayName: string; challenge: string; exclude: string[] }) {
  return {
    rp: { id: x.rpId, name: x.rpName },
    user: { id: b64url(Buffer.from(x.userId.replace(/-/g, ''), 'hex')), name: x.userName, displayName: x.displayName },
    challenge: x.challenge,
    pubKeyCredParams: ALGORITHMS.map((alg) => ({ type: 'public-key' as const, alg })),
    timeout: 120000,
    attestation: 'none' as const,
    authenticatorSelection: { residentKey: 'required' as const, requireResidentKey: true, userVerification: 'required' as const },
    excludeCredentials: x.exclude.map((id) => ({ type: 'public-key' as const, id })),
  }
}

/** What the browser is asked to sign with: any passkey it holds for this site (nobody types an email first). */
export function authenticationOptions(x: { rpId: string; challenge: string }) {
  return { rpId: x.rpId, challenge: x.challenge, timeout: 120000, userVerification: 'required' as const, allowCredentials: [] as never[] }
}

/** The account a passkey says it is for (the user handle we set at registration: the profile's id), as a uuid. */
export function userHandleToId(userHandle: string | null | undefined): string | null {
  if (!userHandle) return null
  const hex = fromB64url(userHandle).toString('hex')
  if (hex.length !== 32) return null
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/**
 * Which site a request is on, for WebAuthn: the origin a passkey must have
 * been made on, and the name (rpId: the host) it is bound to. The deployed
 * site's own address; on a developer's machine, localhost too. An origin
 * that is neither is refused before anything is asked of a browser.
 */
export function relyingParty(requestOrigin: string | null, site: string, production: boolean): { origin: string; rpId: string } | null {
  let siteOrigin: URL
  try {
    siteOrigin = new URL(site)
  } catch {
    return null
  }
  const candidate = requestOrigin ?? siteOrigin.origin
  let o: URL
  try {
    o = new URL(candidate)
  } catch {
    return null
  }
  if (o.origin === siteOrigin.origin) return { origin: o.origin, rpId: o.hostname }
  if (!production && (o.hostname === 'localhost' || o.hostname === '127.0.0.1')) return { origin: o.origin, rpId: o.hostname }
  return null
}
