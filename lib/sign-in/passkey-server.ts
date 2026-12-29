import { randomBytes } from 'node:crypto'
import { siteUrl } from '@/lib/site'
import { b64url, relyingParty } from '@/lib/sign-in/webauthn'

/** Which site this request is on, for a passkey: null when it is not ours (refused before a browser is asked anything). */
export function rpOf(request: Request): { origin: string; rpId: string } | null {
  return relyingParty(request.headers.get('origin'), siteUrl(), process.env.NODE_ENV === 'production')
}

/** Thirty-two random bytes: what the device must sign. Used once, five minutes. */
export const newChallenge = () => b64url(randomBytes(32))

export const PASSKEYS_AN_ACCOUNT = 10
