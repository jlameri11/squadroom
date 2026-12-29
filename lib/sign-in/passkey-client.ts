/**
 * Passkeys in the browser (0530): the two calls to the device, and the
 * base64url plumbing between its ArrayBuffers and our JSON. A passkey is
 * unlocked by the device itself — Face ID, Touch ID, a fingerprint, or the
 * device's PIN — so on a phone this IS "sign in with Face ID".
 */
const enc = (b: ArrayBuffer | null | undefined): string | null => {
  if (!b) return null
  let s = ''
  for (const byte of new Uint8Array(b)) s += String.fromCharCode(byte)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const dec = (s: string): ArrayBuffer => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out.buffer
}

/** Can this browser hold a passkey at all? Checked before a button is drawn. */
export function passkeysSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.PublicKeyCredential === 'function' && typeof navigator.credentials?.create === 'function'
}

/** A name for the passkey's row in Settings: where it was made. Changeable by nobody but harmless: it is a label. */
export function deviceLabel(): string {
  const ua = navigator.userAgent
  const what = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android phone' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows computer' : 'This device'
  const when = new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })
  return `${what}, ${when}`
}

type Result = { ok: true; next?: string } | { ok: false; error: string; cancelled?: boolean }
const post = async (path: string, body?: unknown) => {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) })
  return { ok: r.ok, data: (await r.json().catch(() => ({}))) as Record<string, unknown> }
}
const said = (d: Record<string, unknown>, fallback: string) => (typeof d.error === 'string' ? d.error : fallback)

/** Add a passkey to the signed-in account. */
export async function addPasskey(): Promise<Result> {
  const start = await post('/api/passkeys/register/options')
  if (!start.ok) return { ok: false, error: said(start.data, 'Could not start. Try again.') }
  const o = start.data.options as { challenge: string; user: { id: string; name: string; displayName: string }; excludeCredentials: { id: string; type: 'public-key' }[] } & Record<string, unknown>
  let cred: PublicKeyCredential | null
  try {
    cred = (await navigator.credentials.create({
      publicKey: { ...(o as unknown as PublicKeyCredentialCreationOptions), challenge: dec(o.challenge), user: { ...o.user, id: dec(o.user.id) }, excludeCredentials: o.excludeCredentials.map((c) => ({ ...c, id: dec(c.id) })) },
    })) as PublicKeyCredential | null
  } catch (err) {
    const name = (err as { name?: string }).name
    if (name === 'InvalidStateError') return { ok: false, error: 'This device already has a passkey for your account.' }
    return { ok: false, cancelled: true, error: 'No passkey was made.' }
  }
  if (!cred) return { ok: false, cancelled: true, error: 'No passkey was made.' }
  const res = cred.response as AuthenticatorAttestationResponse
  const done = await post('/api/passkeys/register/verify', {
    id: start.data.id, deviceName: deviceLabel(),
    response: { clientDataJSON: enc(res.clientDataJSON), attestationObject: enc(res.attestationObject), transports: res.getTransports?.() ?? [] },
  })
  return done.ok ? { ok: true } : { ok: false, error: said(done.data, 'That passkey could not be saved.') }
}

/** Sign in with a passkey this device holds. */
export async function signInWithPasskey(next: string): Promise<Result> {
  const start = await post('/api/passkeys/signin/options')
  if (!start.ok) return { ok: false, error: said(start.data, 'Could not start. Try again.') }
  const o = start.data.options as { challenge: string } & Record<string, unknown>
  let cred: PublicKeyCredential | null
  try {
    cred = (await navigator.credentials.get({ publicKey: { ...(o as unknown as PublicKeyCredentialRequestOptions), challenge: dec(o.challenge), allowCredentials: [] } })) as PublicKeyCredential | null
  } catch {
    return { ok: false, cancelled: true, error: 'No passkey was used.' }
  }
  if (!cred) return { ok: false, cancelled: true, error: 'No passkey was used.' }
  const res = cred.response as AuthenticatorAssertionResponse
  const done = await post('/api/passkeys/signin/verify', {
    id: start.data.id, credentialId: cred.id, next,
    response: { clientDataJSON: enc(res.clientDataJSON), authenticatorData: enc(res.authenticatorData), signature: enc(res.signature), userHandle: enc(res.userHandle) },
  })
  return done.ok ? { ok: true, next: typeof done.data.next === 'string' ? done.data.next : next } : { ok: false, error: said(done.data, 'That passkey did not sign you in.') }
}
