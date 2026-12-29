'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

type State = {
  first_name: string
  offer: boolean
  status: 'invited' | 'waiting' | 'approved' | 'refused' | null
  email: string | null
  phone: string | null
  ended_by: string | null
} | null
type Sent = { link: string; emailed: 'sent' | 'not_set_up' | 'failed' | null; phone: string | null }

/**
 * "Give Leo his own login" (0570), on a child's card, for their parent.
 *
 * Drawn only when every condition holds — the club's switch, a date of
 * birth, 13 to 17 — which the database works out (`child_login_state`); for
 * anybody else, and for a younger child, this is nothing at all. The steps
 * are Joey's: the teen's email or mobile, an invitation, the teen makes
 * their account, and then ONE more yes from the parent here, so a link
 * that went to the wrong phone opens nothing.
 *
 * Squadroom texts nobody (SMS is for a game called off inside a day). With
 * a mobile, the parent sends the link from their own phone: the button
 * opens their Messages with it written.
 */
export function GiveLogin({ playerId }: { playerId: string }) {
  const [state, setState] = useState<State | undefined>(undefined)
  const [open, setOpen] = useState(false)
  const [contact, setContact] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<Sent | null>(null)
  const [copied, setCopied] = useState(false)

  const load = useCallback(async () => {
    const { data } = await createClient().rpc('child_login_state' as never, { p_player: playerId } as never)
    setState((data as unknown as State) ?? null)
  }, [playerId])
  useEffect(() => {
    ;(async () => {
      await load()
    })()
  }, [load])

  if (!state || (!state.offer && !state.status)) return null
  const name = state.first_name

  async function invite() {
    const v = contact.trim()
    const isEmail = v.includes('@')
    setBusy(true)
    setError(null)
    const res = await fetch('/api/teen/invite', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ playerId, ...(isEmail ? { email: v } : { phone: v }) }) }).catch(() => null)
    const body = res ? await res.json().catch(() => ({})) : {}
    setBusy(false)
    if (!res?.ok) return setError(body.error ?? "That didn't go through. Try again.")
    setSent({ link: body.link, emailed: body.emailed, phone: body.phone })
    setOpen(false)
    await load()
  }
  async function run(fn: string, args: Record<string, unknown>) {
    setBusy(true)
    setError(null)
    const { error } = await createClient().rpc(fn as never, args as never)
    setBusy(false)
    if (error) return setError(/^[A-Z]/.test(error.message) ? error.message : "That didn't go through.")
    setSent(null)
    await load()
  }
  const message = sent ? `Here's your Squadroom login. Open it on your phone: ${sent.link}` : ''

  return (
    <section className="card mt-3 p-3.5" data-give-login={state.status ?? 'none'}>
      <span className="eyebrow">{name}&apos;s own login</span>

      {!state.status && (
        <>
          <p className="mt-1 text-sm text-ink-2">
            {name} is 13 or over, so they can have their own login: their games and training, Going or Out, the team chat. They can&apos;t pay, change details or message anyone privately, and you see everything they do.
          </p>
          {state.ended_by && <p className="mt-1 text-xs text-ink-3">{state.ended_by === 'club' ? 'The club ended the last one.' : state.ended_by === 'switch' ? 'The club turned player accounts off, then on again.' : 'You ended the last one.'}</p>}
          {!open ? (
            <button onClick={() => setOpen(true)} className="mt-3 w-full rounded-xl px-4 py-3 font-semibold text-brand-ink" style={{ background: 'var(--brand)' }} data-give-login-start>
              Give {name} their own login
            </button>
          ) : (
            <div className="mt-3">
              <label className="block">
                <span className="text-sm font-semibold">{name}&apos;s email or mobile</span>
                <input value={contact} onChange={(e) => setContact(e.target.value)} inputMode="email" autoCapitalize="none" autoCorrect="off" placeholder="Their own, not yours" className="mt-1 w-full rounded-xl border px-3.5 py-3 text-base" style={{ borderColor: 'var(--line)', background: 'var(--surface)' }} data-give-login-contact />
              </label>
              <div className="mt-2 flex flex-wrap gap-2">
                <button onClick={() => void invite()} disabled={busy || contact.trim().length < 6} className="min-w-fit flex-1 rounded-xl px-4 py-3 font-semibold text-brand-ink disabled:opacity-50" style={{ background: 'var(--brand)' }} data-give-login-send>
                  {busy ? 'Making the invitation…' : 'Invite them'}
                </button>
                <button onClick={() => setOpen(false)} className="min-w-fit rounded-xl border px-4 py-3 font-medium" style={{ borderColor: 'var(--line)' }}>
                  Not now
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {state.status === 'invited' && (
        <>
          <p className="mt-1 text-sm text-ink-2" data-login-invited>
            Invited{state.email ? ` at ${state.email}` : state.phone ? ` on ${state.phone}` : ''}. When {name} has made their account you&apos;ll be asked to approve it here.
          </p>
          {sent && (
            <div className="mt-2 rounded-xl p-3 text-sm" style={{ background: 'var(--surface-2)' }} data-login-link>
              <p>
                {sent.emailed === 'sent' ? `We've emailed ${name} the link. You can also send it yourself:` : sent.phone ? `We don't text anyone. Send ${name} the link from your own phone:` : `Send ${name} this link:`}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {sent.phone && (
                  <a href={`sms:${sent.phone}?&body=${encodeURIComponent(message)}`} className="min-w-fit flex-1 rounded-lg px-3 py-2.5 text-center font-semibold text-brand-ink" style={{ background: 'var(--brand)' }} data-login-text>
                    Text it to {name}
                  </a>
                )}
                <button
                  onClick={async () => {
                    await navigator.clipboard.writeText(sent.link).catch(() => {})
                    setCopied(true)
                    setTimeout(() => setCopied(false), 1800)
                  }}
                  className="min-w-fit flex-1 rounded-lg border px-3 py-2.5 font-semibold"
                  style={{ borderColor: 'var(--line)' }}
                  data-login-copy
                >
                  {copied ? 'Copied' : 'Copy the link'}
                </button>
              </div>
              <p className="mt-2 text-xs text-ink-3">It works once, for two weeks, and opens nothing until you approve.</p>
            </div>
          )}
          <button onClick={() => void run('end_player_login', { p_player: playerId })} disabled={busy} className="tap mt-2 text-sm underline underline-offset-4 text-ink-2" data-login-cancel>
            Cancel the invitation
          </button>
        </>
      )}

      {state.status === 'waiting' && (
        <>
          <p className="mt-1 text-sm" data-login-waiting>
            <b>Someone has opened {name}&apos;s invitation and made an account.</b> If that was {name}, approve it. Nothing opens until you do.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button onClick={() => void run('decide_player_login', { p_player: playerId, p_approve: true })} disabled={busy} className="min-w-fit flex-1 rounded-xl px-4 py-3 font-semibold text-brand-ink disabled:opacity-50" style={{ background: 'var(--brand)' }} data-login-approve>
              Yes, that&apos;s {name}
            </button>
            <button onClick={() => void run('decide_player_login', { p_player: playerId, p_approve: false })} disabled={busy} className="min-w-fit rounded-xl border px-4 py-3 font-medium disabled:opacity-50" style={{ borderColor: 'var(--line)' }} data-login-refuse>
              Not them
            </button>
          </div>
        </>
      )}

      {state.status === 'approved' && (
        <>
          <p className="mt-1 text-sm text-ink-2" data-login-approved>
            {name} has their own login. You still see and can change everything they answer. End it at any time: it stops at once, on every phone.
          </p>
          <button onClick={() => void run('end_player_login', { p_player: playerId })} disabled={busy} className="tap mt-2 text-sm underline underline-offset-4" style={{ color: 'var(--no)' }} data-login-end>
            End {name}&apos;s login
          </button>
        </>
      )}

      {state.status === 'refused' && (
        <>
          <p className="mt-1 text-sm text-ink-2">You said that wasn&apos;t {name}. Nothing was opened.</p>
          <button onClick={() => void run('end_player_login', { p_player: playerId })} disabled={busy} className="tap mt-2 text-sm underline underline-offset-4 text-ink-2">
            Start again
          </button>
        </>
      )}

      {error && <p className="mt-2 text-sm" style={{ color: 'var(--no)' }} role="alert" data-give-login-error>{error}</p>}
    </section>
  )
}
