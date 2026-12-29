'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AccountCard, AccountFrame, PRIMARY_BUTTON, primaryStyle } from '@/components/account/frame'
import { ConductSign, type ConductDoc } from '@/components/conduct-sign'
import { inkOn } from '@/lib/brand/colour'
import { count } from '@/lib/plural'
import { createClient } from '@/lib/supabase/client'

type Club = {
  name: string
  slug: string
  suburb: string | null
  logo_url: string | null
  primary_colour: string | null
  type: string
  open: number
  member: boolean
  asked: boolean
}
type Kid = { name: string; dob: string }

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')

/**
 * Find my club (0560): search, then one of two doors per club. Register
 * where the club has something open; otherwise Ask to join, which puts a
 * request in the club's own Join requests and opens nothing until they
 * approve it. Only clubs that chose to be listed are found.
 */
export function FindMyClub() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null)
  const [query, setQuery] = useState('')
  const [clubs, setClubs] = useState<Club[] | null>(null)
  const [asking, setAsking] = useState<Club | null>(null)
  const [sent, setSent] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    void createClient()
      .auth.getSession()
      .then(({ data }) => {
        if (!live) return
        if (!data.session) window.location.replace(`/signup?next=${encodeURIComponent('/join/find')}&why=${encodeURIComponent('Find my club')}`)
        setSignedIn(Boolean(data.session))
      })
    return () => {
      live = false
    }
  }, [])

  const term = query.trim()
  useEffect(() => {
    if (!signedIn || term.length < 2) return
    let live = true
    const t = setTimeout(async () => {
      const { data } = await createClient().rpc('clubs_to_join' as never, { p_query: term } as never)
      if (live) setClubs((data as unknown as Club[] | null) ?? [])
    }, 250)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [term, signedIn])
  const shown = term.length < 2 ? null : clubs

  return (
    <AccountFrame>
      <AccountCard data-find-my-club>
        <h1 className="display text-[1.625rem] leading-tight">Find my club</h1>
        <label className="mt-3 block">
          <span className="sr-only">Club name or suburb</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Club name or suburb"
            autoComplete="off"
            autoFocus
            className="w-full rounded-xl border px-4 py-3 text-base"
            style={{ borderColor: 'var(--line)', background: 'var(--surface)', color: 'var(--ink)' }}
            data-find-input
          />
        </label>

        {sent && (
          <p className="mt-3 rounded-xl px-3.5 py-3 text-sm" style={{ background: 'var(--yes-bg)', color: 'var(--yes)' }} role="status" data-ask-sent>
            Sent to {sent}. You&apos;re in as soon as they approve.
          </p>
        )}

        {shown === null ? (
          <p className="mt-3 text-sm text-ink-3">Type two letters or more.</p>
        ) : shown.length === 0 ? (
          <p className="mt-3 text-sm text-ink-2" data-find-empty>
            No club by that name is listed. Ask your club for their link or code.{' '}
            <Link href="/join" className="font-semibold underline underline-offset-4 text-ink">
              Enter a code
            </Link>
          </p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2.5" data-find-results={shown.length}>
            {shown.map((c) => {
              const colour = c.primary_colour ?? '#101012'
              return (
                <li key={c.slug} className="rounded-xl border p-3.5" style={{ borderColor: 'var(--line)', background: 'var(--surface)' }} data-club={c.slug}>
                  <div className="flex items-center gap-3">
                    {c.logo_url ? (
                      // eslint-disable-next-line @next/next/no-img-element -- the club's own file
                      <img src={c.logo_url} alt="" className="h-11 w-11 flex-none rounded-xl object-contain p-0.5" style={{ background: 'var(--surface-2)' }} />
                    ) : (
                      <span className="grid h-11 w-11 flex-none place-items-center rounded-xl text-sm font-bold" style={{ background: colour, color: inkOn(colour) }} aria-hidden>
                        {initials(c.name)}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{c.name}</span>
                      <span className="block truncate text-sm text-ink-2">
                        {[c.suburb, c.open > 0 ? `${count(c.open, 'program')} open` : null].filter(Boolean).join(' · ') || (c.type === 'academy' ? 'Academy' : 'Club')}
                      </span>
                    </span>
                  </div>
                  <div className="mt-3">
                    {c.member ? (
                      <p className="text-sm text-ink-2" data-club-state="member">You&apos;re already in this club.</p>
                    ) : c.asked ? (
                      <p className="text-sm text-ink-2" data-club-state="asked">Asked. Waiting for the club to approve.</p>
                    ) : c.open > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        <a href={`/${c.slug}/register`} className="min-w-fit flex-1 rounded-xl px-4 py-2.5 text-center text-sm font-semibold" style={primaryStyle} data-club-register>
                          Register
                        </a>
                        <button onClick={() => setAsking(c)} className="min-w-fit rounded-xl border px-4 py-2.5 text-sm font-semibold" style={{ borderColor: 'var(--line)' }} data-club-ask>
                          Ask to join
                        </button>
                      </div>
                    ) : (
                      <button onClick={() => setAsking(c)} className="w-full rounded-xl px-4 py-2.5 text-sm font-semibold" style={primaryStyle} data-club-ask>
                        Ask to join
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}

        <p className="mt-4 text-center text-sm">
          <Link href="/join/start" className="tap underline underline-offset-4 text-ink-2">
            Back
          </Link>
        </p>
      </AccountCard>

      {asking && (
        <AskToJoin
          club={asking}
          onClose={() => setAsking(null)}
          onSent={(name) => {
            setClubs((list) => (list ?? []).map((x) => (x.slug === asking.slug ? { ...x, asked: true } : x)))
            setAsking(null)
            setSent(name)
          }}
        />
      )}
    </AccountFrame>
  )
}

/**
 * The ask itself: who it is for, and a line for the club. Nothing here is
 * checked by us — the club knowing the family is the check, as it is for a
 * link — so the form is short and says what happens next.
 */
function AskToJoin({ club, onClose, onSent }: { club: Club; onClose: () => void; onSent: (name: string) => void }) {
  const [kids, setKids] = useState<Kid[]>([{ name: '', dob: '' }])
  const [message, setMessage] = useState('')
  const [conduct, setConduct] = useState<ConductDoc | null>(null)
  const [signedName, setSignedName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function send() {
    setBusy(true)
    setError(null)
    const { data, error } = await createClient().rpc('ask_to_join' as never, {
      p_slug: club.slug,
      p_children: kids.filter((k) => k.name.trim()).map((k) => ({ name: k.name.trim(), dob: k.dob || null })),
      p_message: message.trim() || null,
      p_conduct_document: conduct?.id ?? null,
      p_conduct_name: conduct ? signedName.trim() : null,
    } as never)
    setBusy(false)
    if (error) return setError(/^[A-Z]/.test(error.message) && !/permission|violates|function/.test(error.message) ? error.message : "That didn't go through. Try again.")
    const answer = data as unknown as { sign?: ConductDoc | null; club?: string } | null
    // 0364: the club has a Code of Conduct — it is read and signed here, then the same ask is sent.
    if (answer?.sign) return setConduct(answer.sign)
    onSent(answer?.club ?? club.name)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" style={{ background: 'rgb(0 0 0 / 0.55)' }} role="dialog" aria-modal="true" aria-label={`Ask to join ${club.name}`}>
      <div className="max-h-[92dvh] w-full max-w-sm overflow-y-auto rounded-t-2xl p-5 sm:rounded-2xl" style={{ background: 'var(--paper)', color: 'var(--ink)' }} data-ask-form>
        <h2 className="display text-[1.375rem] leading-tight">Ask to join {club.name}</h2>
        <p className="mt-1 text-sm text-ink-2">The club sees your name and what you write here, and approves you. Nothing opens until they do.</p>

        <div className="mt-4 flex flex-col gap-3">
          {kids.map((k, i) => (
            <div key={i} className="flex flex-wrap gap-2">
              <label className="min-w-[9rem] flex-1">
                <span className="block text-sm font-semibold">Child&apos;s name{i === 0 && <span className="font-normal text-ink-3"> (if joining for a child)</span>}</span>
                <input
                  value={k.name}
                  onChange={(e) => setKids((all) => all.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                  maxLength={80}
                  className="mt-1 w-full rounded-xl border px-3.5 py-3 text-base"
                  style={{ borderColor: 'var(--line)', background: 'var(--surface)' }}
                  data-ask-child
                />
              </label>
              <label className="flex-none">
                <span className="block text-sm font-semibold">Birthday</span>
                <input
                  type="date"
                  value={k.dob}
                  onChange={(e) => setKids((all) => all.map((x, j) => (j === i ? { ...x, dob: e.target.value } : x)))}
                  className="mt-1 rounded-xl border px-3 py-3 text-base"
                  style={{ borderColor: 'var(--line)', background: 'var(--surface)' }}
                  data-ask-dob
                />
              </label>
            </div>
          ))}
          {kids.length < 6 && kids[kids.length - 1].name.trim() && (
            <button onClick={() => setKids((all) => [...all, { name: '', dob: '' }])} className="tap self-start text-sm underline underline-offset-4 text-ink-2">
              Add another child
            </button>
          )}
          <label>
            <span className="block text-sm font-semibold">Which team or age group? <span className="font-normal text-ink-3">(optional)</span></span>
            <input
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={300}
              placeholder="Under 9s, Saturday mornings"
              className="mt-1 w-full rounded-xl border px-3.5 py-3 text-base"
              style={{ borderColor: 'var(--line)', background: 'var(--surface)' }}
              data-ask-message
            />
          </label>
          {conduct && <ConductSign doc={conduct} name={signedName} onName={setSignedName} disabled={busy} />}
        </div>

        {error && <p className="mt-3 text-sm" style={{ color: 'var(--no)' }} role="alert" data-ask-error>{error}</p>}
        <button onClick={() => void send()} disabled={busy || (conduct !== null && signedName.trim().length < 2)} className={`${PRIMARY_BUTTON} mt-4`} style={primaryStyle} data-ask-send>
          {busy ? 'Sending…' : 'Send my request'}
        </button>
        <button onClick={onClose} className="mt-2 w-full rounded-xl border px-4 py-3 font-medium" style={{ borderColor: 'var(--line)' }}>
          Cancel
        </button>
      </div>
    </div>
  )
}
