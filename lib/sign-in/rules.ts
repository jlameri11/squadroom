/**
 * Signing in with Google or Apple: the rules, as plain functions (0530).
 * No imports: the suite loads this file directly.
 *
 * The one thing that matters most: NOBODY ENDS UP WITH TWO ACCOUNTS. An
 * account can already exist under the address a provider hands us in three
 * ways, and only the first is handled by Supabase itself:
 *   1. the account signs in with that address → Supabase ties the provider
 *      to it (it only does so for an address the provider has verified);
 *   2. the account was made from a mobile number (it signs in through a
 *      placeholder) and that address is the one the parent GAVE THEIR CLUB
 *      (`account_emails`) → the provider has just proved the address, which
 *      is the rule for claiming such an account (CLAUDE.md, "One account for
 *      everyone"): the account is adopted, the address becomes its sign-in;
 *   3. the account signs in with another address and merely READS this one
 *      (verified), or Apple hid the person's email → the provider's sign-in
 *      is tied to the account as an ALIAS, in case 3a at once (the address
 *      is verified on both sides), in the hidden-email case only after the
 *      person proves the account is theirs with an emailed code.
 */
export type Provider = 'google' | 'apple'

/**
 * Which buttons a deployment shows. A provider appears only when it is set
 * up (the environment says so, after Joey's clicks in docs/SIGN_IN.md) —
 * and Google only when Apple is too: Apple requires "Sign in with Apple"
 * wherever another company's sign-in is offered in an iPhone app, and one
 * rule for every screen is the rule nobody forgets. In the iPhone or
 * Android shell Google is not shown at all: Google refuses to sign people
 * in inside an app's web view.
 */
export function providersShown(env: { google?: string | null; apple?: string | null }, native = false): { google: boolean; apple: boolean } {
  const on = (v: string | null | undefined) => v === '1' || v === 'true'
  const apple = on(env.apple)
  return { apple, google: apple && on(env.google) && !native }
}

/** Apple's "Hide My Email": an address that forwards, and matches nothing we hold. */
export const isRelayEmail = (email: string | null | undefined) => /@privaterelay\.appleid\.com$/i.test(email ?? '')

export type Landing =
  | { do: 'in' }
  | { do: 'adopt'; into: string }
  | { do: 'alias'; into: string }
  | { do: 'finish' }

/**
 * What to do with the account a provider's sign-in has just produced.
 * `fresh`: it was made by this very sign-in and holds nothing — no
 * membership, no child, no password, and it is minutes old. Only a fresh
 * account is ever folded into another; an account with anything in it is
 * simply signed in.
 */
export function oauthLanding(x: {
  userId: string
  provider: string | null | undefined
  emailConfirmed: boolean
  email: string | null
  createdAt: string | number
  now?: number
  memberships: number
  children: number
  hasPassword: boolean
  hasPhone: boolean
  /** Another profile that gave this address to its club (account_emails). */
  other?: { profile_id: string; placeholder: boolean; verified: boolean } | null
}): Landing {
  const oauth = x.provider === 'google' || x.provider === 'apple'
  const age = (x.now ?? Date.now()) - (typeof x.createdAt === 'number' ? x.createdAt : Date.parse(x.createdAt))
  const fresh = oauth && age >= 0 && age < 15 * 60_000 && x.memberships === 0 && x.children === 0 && !x.hasPassword
  if (!oauth) return { do: 'in' }
  if (fresh && x.emailConfirmed && x.email && !isRelayEmail(x.email) && x.other && x.other.profile_id !== x.userId) {
    // A mobile-made account that gave this address: proving the address claims it.
    if (x.other.placeholder) return { do: 'adopt', into: x.other.profile_id }
    // An account that reads this address, and proved it: the same person.
    if (x.other.verified) return { do: 'alias', into: x.other.profile_id }
  }
  // New here (or came back before finishing): names, a mobile, the terms — or "I already have an account".
  if (x.memberships === 0 && x.children === 0 && !x.hasPhone) return { do: 'finish' }
  return { do: 'in' }
}

/** Only ever a path on this site. */
export function safeNext(raw: unknown): string {
  const n = typeof raw === 'string' ? raw : '/'
  return n.startsWith('/') && !n.startsWith('//') && !/[\\\u0000-\u001f]/.test(n) ? n : '/'
}
