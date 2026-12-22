'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { addPasskey, passkeysSupported } from '@/lib/sign-in/passkey-client'

/**
 * Settings → Sign-in & security → Passkeys (0530). A passkey signs you in
 * with what unlocks your device — Face ID, Touch ID, a fingerprint — and
 * nothing to type or remember. One per device or password manager; each can
 * be removed (a lost phone). It replaces the password, not the two-step
 * code: a club that asks for the code still does.
 */
type Key = { id: string; device_name: string | null; created_at: string; last_used_at: string | null; backed_up: boolean }
type Mine = { passkeys: Key[]; providers: string[]; has_password: boolean }

const day = (iso: string) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })

export function Passkeys() {
  const [mine, setMine] = useState<Mine | null>(null)
  const [can, setCan] = useState(false)
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data } = await createClient().rpc('my_sign_in' as never)
    setMine((data as unknown as Mine | null) ?? null)
  }, [])
  useEffect(() => {
    queueMicrotask(() => setCan(passkeysSupported()))
    ;(async () => {
      await load()
    })()
  }, [load])

  async function add() {
    setBusy(true)
    setSaid(null)
    const r = await addPasskey()
    setBusy(false)
    setSaid(r.ok ? 'Passkey added. Next time, choose “Sign in with a passkey”.' : r.cancelled ? null : r.error)
    await load()
  }
  async function remove(k: Key) {
    setBusy(true)
    setSaid(null)
    const { error } = await createClient().rpc('remove_passkey' as never, { p_passkey: k.id } as never)
    setBusy(false)
    setSaid(error ? 'That did not work. Try again.' : 'Removed. It will not sign anyone in again. You can also delete it from your device’s passwords.')
    await load()
  }

  if (!mine) return null
  const with_ = mine.providers.map((p) => (p === 'apple' ? 'Apple' : 'Google'))
  return (
    <section className="mt-6" data-passkeys>
      <div className="sect">
        <h2 className="eyebrow">Passkeys</h2>
      </div>
      <div className="card p-4 text-sm">
        <p className="text-ink-2">Sign in with Face ID, Touch ID or your fingerprint instead of a password. Your face or fingerprint never leaves your device.</p>
        {mine.passkeys.length > 0 && (
          <ul className="mt-3 border-t" style={{ borderColor: 'var(--line-2)' }} data-passkey-list>
            {mine.passkeys.map((k) => (
              <li key={k.id} className="flex items-center justify-between gap-3 border-b py-2.5" style={{ borderColor: 'var(--line-2)' }} data-passkey={k.id}>
                <span className="min-w-0">
                  <span className="block truncate font-medium">{k.device_name ?? 'A passkey'}</span>
                  <span className="block truncate text-ink-3">{k.last_used_at ? `Last used ${day(k.last_used_at)}` : `Added ${day(k.created_at)}`}{k.backed_up ? ' · synced by your password manager' : ''}</span>
                </span>
                <button type="button" className="tap flex-none font-semibold underline" disabled={busy} onClick={() => remove(k)} data-passkey-remove>Remove</button>
              </li>
            ))}
          </ul>
        )}
        {can ? (
          <button type="button" className="btn mt-3 w-full" disabled={busy} onClick={add} data-passkey-add>{busy ? 'Waiting for your device…' : 'Add a passkey on this device'}</button>
        ) : (
          <p className="mt-3 text-ink-3" data-passkey-unsupported>This browser cannot hold a passkey.</p>
        )}
        {said && <p className="mt-2" role="status" data-passkey-said>{said}</p>}
        {with_.length > 0 && <p className="mt-3 text-ink-2" data-sign-in-providers>You can also sign in with {with_.join(' and ')}.</p>}
      </div>
    </section>
  )
}
