'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { isNative } from '@/lib/adapters/native'
import { passkeysSupported, signInWithPasskey } from '@/lib/sign-in/passkey-client'
import type { Provider } from '@/lib/sign-in/rules'

/**
 * The other ways in, under the email and password (0530): a passkey (Face
 * ID, Touch ID or a fingerprint on a phone), and Apple or Google.
 *
 * Apple and Google appear ONLY where the deployment says they are set up
 * (/api/auth/providers; docs/SIGN_IN.md): until Joey's clicks there, this
 * draws no provider button at all and the screen is as it was. Google is
 * never shown without Apple, nor inside the iPhone or Android app (Google
 * refuses to sign in inside an app's web view). Whichever is used, an owner,
 * admin or league staff member still meets the two-step code after it.
 */
export function OtherWaysIn({ next, verb = 'Sign in' }: { next: string; verb?: 'Sign in' | 'Continue' }) {
  const [shown, setShown] = useState<{ google: boolean; apple: boolean }>({ google: false, apple: false })
  const [passkey, setPasskey] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    queueMicrotask(() => setPasskey(passkeysSupported()))
    let live = true
    fetch('/api/auth/providers').then((r) => r.json()).then((j: { google?: boolean; apple?: boolean }) => {
      if (live) setShown({ apple: j.apple === true, google: j.google === true && !isNative() })
    }).catch(() => undefined)
    return () => {
      live = false
    }
  }, [])

  async function withPasskey() {
    setBusy('passkey')
    setError(null)
    const r = await signInWithPasskey(next)
    if (r.ok) return window.location.replace(r.next ?? next)
    setBusy(null)
    if (!r.cancelled) setError(r.error)
  }

  async function withProvider(provider: Provider) {
    setBusy(provider)
    setError(null)
    // Back through /auth/callback (which makes the session) to /auth/landed (which makes sure nobody gets a second account).
    const landed = `/auth/landed?next=${encodeURIComponent(next)}`
    const { error: e } = await createClient().auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(landed)}`, ...(provider === 'apple' ? { scopes: 'name email' } : {}) },
    })
    if (e) {
      setBusy(null)
      setError(`${provider === 'apple' ? 'Apple' : 'Google'} sign-in is not available just now. Use your email instead.`)
    }
  }

  if (!passkey && !shown.apple && !shown.google) return null
  const button = 'w-full rounded-xl border px-4 py-3 text-base font-semibold disabled:opacity-50'
  return (
    <div className="mt-4 flex flex-col gap-2.5 border-t pt-4" style={{ borderColor: 'var(--line)' }} data-other-ways>
      {shown.apple && (
        <button type="button" className={button} style={{ background: 'var(--ink)', color: 'var(--paper)', borderColor: 'var(--ink)' }} disabled={busy !== null} onClick={() => withProvider('apple')} data-oauth="apple">
          {verb} with Apple
        </button>
      )}
      {shown.google && (
        <button type="button" className={button} style={{ borderColor: 'var(--line)' }} disabled={busy !== null} onClick={() => withProvider('google')} data-oauth="google">
          {verb} with Google
        </button>
      )}
      {passkey && verb === 'Sign in' && (
        <button type="button" className={button} style={{ borderColor: 'var(--line)' }} disabled={busy !== null} onClick={withPasskey} data-passkey-sign-in>
          {busy === 'passkey' ? 'Waiting for your device…' : 'Sign in with a passkey'}
        </button>
      )}
      {error && <p role="alert" className="rounded-lg px-3 py-2 text-sm" style={{ background: 'var(--no-bg)', color: 'var(--no)' }} data-other-ways-error>{error}</p>}
    </div>
  )
}
