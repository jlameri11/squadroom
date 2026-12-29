'use client'

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { AccountCard, AccountField, AccountFrame, PRIMARY_BUTTON, primaryStyle, TermsLine } from '@/components/account/frame'
import { safeNext } from '@/lib/sign-in/rules'

/**
 * A new account made with Google or Apple, finished (0530): first and last
 * name and a mobile under the terms line — what Create account asks, without
 * the password. And the way out for somebody who is NOT new: "I already have
 * a Squadroom account" — the address of that account, its emailed code, and
 * this sign-in becomes a second way in to it instead of a second account.
 */
function Finish() {
  const next = safeNext(useSearchParams().get('next'))
  const [first, setFirst] = useState('')
  const [last, setLast] = useState('')
  const [mobile, setMobile] = useState('')
  const [mode, setMode] = useState<'new' | 'have' | 'code'>('new')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [demo, setDemo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    createClient().auth.getUser().then(({ data }) => {
      if (!data.user) return window.location.replace(`/signin?next=${encodeURIComponent(next)}`)
      const m = (data.user.user_metadata ?? {}) as { full_name?: string; name?: string; given_name?: string; family_name?: string }
      const full = (m.full_name ?? m.name ?? '').trim()
      setFirst((v) => v || m.given_name || full.split(' ')[0] || '')
      setLast((v) => v || m.family_name || full.split(' ').slice(1).join(' ') || '')
    })
  }, [next])

  async function send(path: string, body: Record<string, unknown>) {
    setBusy(true)
    setError(null)
    const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    const j = r ? ((await r.json().catch(() => ({}))) as { ok?: boolean; error?: string; message?: string; next?: string; demo_code?: string }) : {}
    setBusy(false)
    return { ok: Boolean(r?.ok), j }
  }

  async function finish(e: React.FormEvent) {
    e.preventDefault()
    const { ok, j } = await send('/api/account/finish', { first, last, mobile, next })
    if (ok) return window.location.replace(j.next ?? next)
    if (j.error === 'phone-taken') setMode('have')
    setError(j.message ?? j.error ?? 'That did not save. Try again.')
  }

  async function askCode(e: React.FormEvent) {
    e.preventDefault()
    const { ok, j } = await send('/api/account/code', { email: email.trim().toLowerCase(), purpose: 'sign_in' })
    if (!ok) return setError(j.message ?? j.error ?? 'Could not send a code.')
    setDemo(j.demo_code ?? null)
    setMode('code')
  }

  async function link(e: React.FormEvent) {
    e.preventDefault()
    const { ok, j } = await send('/api/account/link', { email: email.trim().toLowerCase(), code, next })
    if (ok) return window.location.replace(j.next ?? next)
    setError(j.error ?? 'That code did not work.')
  }

  return (
    <AccountFrame>
      <AccountCard data-finish={mode}>
        <h1 className="display text-[1.5rem] leading-tight">{mode === 'new' ? 'Nearly there' : 'Use the account you have'}</h1>
        {mode === 'new' && (
          <form onSubmit={finish} className="mt-4 flex flex-col gap-3.5" noValidate>
            <AccountField label="First name" required value={first} onChange={setFirst} inputProps={{ autoComplete: 'given-name', 'data-finish-first': '' } as React.InputHTMLAttributes<HTMLInputElement>} />
            <AccountField label="Last name" required value={last} onChange={setLast} inputProps={{ autoComplete: 'family-name', 'data-finish-last': '' } as React.InputHTMLAttributes<HTMLInputElement>} />
            <AccountField label="Mobile" required type="tel" value={mobile} onChange={setMobile} inputProps={{ inputMode: 'tel', autoComplete: 'tel', 'data-finish-mobile': '' } as React.InputHTMLAttributes<HTMLInputElement>} />
            {error && <p role="alert" className="rounded-lg px-3 py-2 text-sm" style={{ background: 'var(--no-bg)', color: 'var(--no)' }} data-finish-error>{error}</p>}
            <button type="submit" disabled={busy} className={PRIMARY_BUTTON} style={primaryStyle} data-finish-submit>{busy ? 'Saving…' : 'Continue'}</button>
            <TermsLine verb="continuing" />
          </form>
        )}
        {mode === 'have' && (
          <form onSubmit={askCode} className="mt-4 flex flex-col gap-3.5" noValidate>
            <p className="text-sm text-ink-2">Type the email of your Squadroom account. We’ll email it a 6-digit code, and this sign-in will open that account from now on.</p>
            <AccountField label="Email of your account" required type="email" value={email} onChange={setEmail} inputProps={{ inputMode: 'email', autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false, 'data-have-email': '' } as React.InputHTMLAttributes<HTMLInputElement>} />
            {error && <p role="alert" className="rounded-lg px-3 py-2 text-sm" style={{ background: 'var(--no-bg)', color: 'var(--no)' }} data-finish-error>{error}</p>}
            <button type="submit" disabled={busy} className={PRIMARY_BUTTON} style={primaryStyle} data-have-send>{busy ? 'Sending…' : 'Email me a code'}</button>
          </form>
        )}
        {mode === 'code' && (
          <form onSubmit={link} className="mt-4 flex flex-col gap-3.5" noValidate>
            <p className="text-sm text-ink-2">If {email.trim().toLowerCase()} is a Squadroom account, a code is on its way.</p>
            {demo && <p className="text-center font-mono text-2xl tracking-[0.4em]" data-demo-code>{demo}</p>}
            <AccountField label="The six digits" required value={code} onChange={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} inputProps={{ inputMode: 'numeric', autoComplete: 'one-time-code', 'data-have-code': '' } as React.InputHTMLAttributes<HTMLInputElement>} />
            {error && <p role="alert" className="rounded-lg px-3 py-2 text-sm" style={{ background: 'var(--no-bg)', color: 'var(--no)' }} data-finish-error>{error}</p>}
            <button type="submit" disabled={busy || code.length !== 6} className={PRIMARY_BUTTON} style={primaryStyle} data-have-link>{busy ? 'Checking…' : 'Use that account'}</button>
          </form>
        )}
        <div className="mt-4 text-sm">
          {mode === 'new' ? (
            <button type="button" className="tap underline underline-offset-4 text-ink-2" onClick={() => { setMode('have'); setError(null) }} data-already-have>I already have a Squadroom account</button>
          ) : (
            <button type="button" className="tap underline underline-offset-4 text-ink-2" onClick={() => { setMode('new'); setError(null) }} data-i-am-new>I’m new: finish this account</button>
          )}
        </div>
      </AccountCard>
    </AccountFrame>
  )
}

export default function FinishPage() {
  return (
    <Suspense fallback={null}>
      <Finish />
    </Suspense>
  )
}
