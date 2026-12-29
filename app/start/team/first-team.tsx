'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { getOrg } from '@/lib/org'
import { plainRefusal } from '@/lib/offline/outbox'
import { Icon } from '@/components/icons'

type Made = { team_id: string; team: string; age_group: string; token: string; code: string | null; expires_at: string; made: boolean }

const AGES = ['U5', 'U6', 'U7', 'U8', 'U9', 'U10', 'U11', 'U12', 'U13', 'U14', 'U15', 'U16', 'U17', 'U18', 'Open', 'Over-35', 'Over-45']

/**
 * Hiro item 3 (0346): straight after naming the club — one team, and the link
 * families join it with. Two fields and a button, then the link to hand out:
 * copy it, share it, show the QR or read the code out at training. Everything
 * else about setting a club up waits behind "Finish setting up".
 *
 * `start_first_team` answers the club's founding owner while the club has no
 * team; coming back to this page shows the same team and link again.
 */
export function FirstTeam() {
  // The club the browser is showing (the one just made). Read after the first frame: the server has no club to draw.
  const [org, setOrgId] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    queueMicrotask(() => setOrgId(getOrg() ?? null))
  }, [])
  const [made, setMade] = useState<Made | null | undefined>(undefined)
  const [name, setName] = useState('')
  const [age, setAge] = useState('U8')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState<'link' | 'code' | null>(null)
  const [qr, setQr] = useState<string | null>(null)

  // Come back to the page (or reload it) and the team that was made is still here.
  useEffect(() => {
    if (!org) return
    let live = true
    void createClient().rpc('start_first_team' as never, { p_academy: org } as never).then(({ data }) => {
      if (live) setMade((data as unknown as Made | null) ?? null)
    })
    return () => { live = false }
  }, [org])

  const url = made && typeof window !== 'undefined' ? `${window.location.origin}/join/${made.token}` : ''

  async function create(e: React.FormEvent) {
    e.preventDefault()
    if (!org) return
    setBusy(true)
    setError(null)
    const { data, error: err } = await createClient().rpc('start_first_team' as never, { p_academy: org, p_name: name.trim(), p_age_group: age } as never)
    setBusy(false)
    if (err) return setError(plainRefusal(err.message))
    setMade(data as unknown as Made)
  }

  async function copy(what: 'link' | 'code') {
    try {
      await navigator.clipboard.writeText(what === 'link' ? url : (made?.code ?? ''))
      setCopied(what)
      setTimeout(() => setCopied(null), 2500)
    } catch {
      setError('Could not copy — press and hold the link to copy it.')
    }
  }

  async function share() {
    try {
      await navigator.share({ title: `Join ${made?.team}`, text: `Join ${made?.team} on Squadroom`, url })
    } catch {
      /* closed without sharing: nothing to say */
    }
  }

  async function showQr() {
    if (qr) return setQr(null)
    const QR = await import('qrcode')
    setQr(await QR.toString(url, { type: 'svg', margin: 1, width: 220 }))
  }

  const field = 'rounded-xl border border-[var(--line)] px-3 py-3'

  if (org === undefined) {
    return <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center p-6"><div className="h-40 animate-pulse rounded-xl" style={{ background: 'var(--surface-2)' }} data-skeleton /></main>
  }
  if (!org) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
        <p className="text-sm text-ink-2">Name your club first.</p>
        <Link href="/start" className="btn text-center">Set up a club</Link>
      </main>
    )
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-5 p-6" data-first-team={made ? 'made' : 'ask'}>
      <p className="eyebrow" data-start-step>Step 2 of 2</p>
      {made === undefined ? (
        <div className="h-40 animate-pulse rounded-xl" style={{ background: 'var(--surface-2)' }} data-skeleton />
      ) : !made ? (
        <>
          <div>
            <h1 className="text-2xl" style={{ color: 'var(--brand-text)' }}>Your first team</h1>
            <p className="mt-1 text-sm text-ink-2">
              Name one team and you get the link its families join with. Add the rest of your teams afterwards.
            </p>
          </div>
          <form onSubmit={create} className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="eyebrow">Team name</span>
              <input required value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Under 9 Blue" className={field} data-first-team-name />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="eyebrow">Age group</span>
              <select value={age} onChange={(e) => setAge(e.target.value)} className={field} data-first-team-age>
                {AGES.map((a) => <option key={a} value={a}>{a.replace('Over-', 'Over ')}</option>)}
              </select>
            </label>
            {error && <p className="text-sm" style={{ color: 'var(--no)' }} role="alert">{error}</p>}
            <button type="submit" disabled={busy || name.trim().length === 0} className="btn" data-first-team-create>
              {busy ? 'Making it…' : 'Make the team and its link'}
            </button>
          </form>
          <Link href="/start/setup" className="tap self-center text-sm text-ink-2 underline underline-offset-4" data-first-team-skip>
            Not now — take me to the set-up list
          </Link>
        </>
      ) : (
        <>
          <div>
            <h1 className="text-2xl" style={{ color: 'var(--brand-text)' }}>{made.team} is ready</h1>
            <p className="mt-1 text-sm text-ink-2">
              Send this link to the team&apos;s families. Each one asks to join, and you say yes.
            </p>
          </div>
          <div className="card p-4" data-first-link>
            <span className="eyebrow">The join link</span>
            <p className="mt-1 break-all text-sm font-medium" data-first-link-url>{url}</p>
            {made.code && (
              <p className="mt-3 text-sm text-ink-2">
                Or the code, to read out at training:{' '}
                <button onClick={() => void copy('code')} className="display text-2xl tracking-widest text-ink" aria-label={`Copy the code ${made.code}`} data-first-link-code>
                  {made.code}
                </button>
                {copied === 'code' && <span className="ml-2 text-xs" style={{ color: 'var(--yes)' }}>Copied</span>}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button onClick={() => void copy('link')} className="btn min-w-fit flex-1" data-first-link-copy>
                {copied === 'link' ? 'Copied' : 'Copy the link'}
              </button>
              {typeof navigator !== 'undefined' && 'share' in navigator && (
                <button onClick={() => void share()} className="btn btn-quiet min-w-fit" data-first-link-share>Share</button>
              )}
              <button onClick={() => void showQr()} className="btn btn-quiet min-w-fit" aria-expanded={Boolean(qr)} data-first-link-qr>
                {qr ? 'Hide the QR' : 'Show a QR code'}
              </button>
            </div>
            {qr && (
              <div className="mx-auto mt-3 w-fit rounded-xl bg-[var(--surface)] p-2" data-first-link-qr-code
                // The QR is drawn here from the link above; it holds nothing else.
                dangerouslySetInnerHTML={{ __html: qr }} />
            )}
            {error && <p className="mt-2 text-sm" style={{ color: 'var(--no)' }} role="alert">{error}</p>}
            <p className="mt-3 text-xs text-ink-3">
              The link works for 30 days and can be turned off on the team&apos;s page. Nobody joins without your yes.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <Link href="/start/setup" className="btn text-center" data-first-team-next>
              Finish setting up
            </Link>
            <Link href="/" className="tap self-center text-sm text-ink-2 underline underline-offset-4" data-first-team-home>
              <Icon name="home" /> Go to your club
            </Link>
          </div>
        </>
      )}
    </main>
  )
}
