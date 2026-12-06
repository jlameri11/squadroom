'use client'

import { useState } from 'react'

const field = 'mt-1.5 w-full rounded-xl border px-3.5 py-3 text-base'
const fieldStyle = { borderColor: 'var(--line)', background: 'var(--surface)', color: 'var(--ink)' } as const

/** The support page's form (0336). The reply comes by email, so the address matters most. */
export function ContactForm({ name: name0, email: email0 }: { name: string; email: string }) {
  const [name, setName] = useState(name0)
  const [email, setEmail] = useState(email0)
  const [message, setMessage] = useState('')
  const [website, setWebsite] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  async function send(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/support', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, email, message, website }),
      })
      const json = (await res.json().catch(() => null)) as { sent?: boolean; error?: string } | null
      if (!res.ok || !json?.sent) setError(json?.error ?? 'That could not be sent. Try again in a minute.')
      else setSent(true)
    } catch {
      setError('You look to be offline. Try again when you have a connection.')
    }
    setBusy(false)
  }

  if (sent) {
    return (
      <p className="rounded-xl p-3 text-sm font-semibold" style={{ background: 'var(--yes-bg)', color: 'var(--yes)' }} role="status" data-support-sent>
        Sent. A person will reply to {email}.
      </p>
    )
  }

  return (
    <form onSubmit={send} data-support-form>
      <label className="block text-sm font-medium">
        Your name
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} autoComplete="name" className={field} style={fieldStyle} data-support-name />
      </label>
      <label className="mt-3 block text-sm font-medium">
        Email
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} autoComplete="email" inputMode="email" className={field} style={fieldStyle} data-support-email />
        <span className="mt-1 block text-xs font-normal text-ink-3">We reply here.</span>
      </label>
      <label className="mt-3 block text-sm font-medium">
        What do you need help with?
        <textarea value={message} onChange={(e) => setMessage(e.target.value)} required rows={5} maxLength={4000} className={field} style={fieldStyle} data-support-message />
        <span className="mt-1 block text-xs font-normal text-ink-3">Your club&apos;s name helps. Please leave out children&apos;s details.</span>
      </label>
      {/* Not for people: off screen, out of the tab order, hidden from screen readers. */}
      <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, overflow: 'hidden' }}>
        <label>
          Website
          <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} name="website" data-support-website />
        </label>
      </div>
      {error && <p className="mt-3 text-sm" style={{ color: 'var(--no)' }} role="alert" data-support-error>{error}</p>}
      <button type="submit" disabled={busy || !name.trim() || !email.trim() || message.trim().length < 10} className="mt-4 w-full rounded-xl px-4 py-3.5 text-base font-semibold disabled:opacity-50" style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }} data-support-send>
        {busy ? 'Sending…' : 'Send'}
      </button>
    </form>
  )
}
