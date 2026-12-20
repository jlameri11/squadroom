'use client'

import { useState } from 'react'
import { ConductSign } from '@/components/conduct-sign'
import { useConduct, type ConductRow } from '@/components/use-conduct'

const day = (iso: string) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })

/**
 * Settings → Family: the Code of Conduct, child by child (hiro item 9) —
 * what was signed (the words of THAT version, the typed name, the day), and
 * a place to sign where a newer version, or none, has been signed. Nothing
 * at all where the club does not ask for one.
 */
export function ConductRecord() {
  const conduct = useConduct(null)
  if (!conduct.active || conduct.rows.length === 0) return null
  return (
    <section className="card mt-3.5 p-4" data-conduct-record>
      <span className="eyebrow">Code of Conduct</span>
      <ul className="mt-2 flex flex-col gap-3">
        {conduct.rows.map((r) => (
          <Row key={r.player_id} row={r} onSign={(name) => conduct.sign([r.player_id], name)} />
        ))}
      </ul>
    </section>
  )
}

function Row({ row: r, onSign }: { row: ConductRow; onSign: (name: string) => Promise<string | null> }) {
  const [reading, setReading] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const needs = Boolean(r.current) && !r.signed?.current
  const first = r.player.split(' ')[0]

  async function sign() {
    setBusy(true)
    setError(null)
    const refused = await onSign(name.trim())
    setBusy(false)
    if (refused) setError(refused)
    else setName('')
  }

  return (
    <li className="text-sm" data-conduct-row={r.player_id} data-conduct-state={needs ? 'to-sign' : 'signed'}>
      <span className="block font-medium">
        {r.mine ? 'You' : r.player} <span className="font-normal text-ink-3">· {r.club}</span>
      </span>
      {r.signed ? (
        <>
          <span className="block text-xs" style={{ color: r.signed.current || !r.current ? 'var(--yes)' : 'var(--ink-3)' }}>
            Signed as {r.signed.name} on {day(r.signed.at)} · {r.signed.title}, version {r.signed.version}
            {!r.signed.current && r.current ? ' · the club has published a newer version' : ''}
          </span>
          <button onClick={() => setReading(!reading)} className="tap text-xs underline underline-offset-2" style={{ color: 'var(--brand-text)' }} aria-expanded={reading} data-conduct-read>
            {reading ? 'Hide it' : 'Read what you signed'}
          </button>
          {reading && (
            <div className="mt-1 max-h-56 overflow-y-auto rounded-lg border p-3 text-xs" style={{ borderColor: 'var(--line)', color: 'var(--ink-2)' }} data-conduct-signed-text>
              <p className="mb-1 font-semibold">
                {r.signed.title} · version {r.signed.version}
              </p>
              <p className="whitespace-pre-wrap">{r.signed.body}</p>
            </div>
          )}
        </>
      ) : r.signed_by_other ? (
        <span className="block text-xs text-ink-3">
          Signed by {r.signed_by_other.name} on {day(r.signed_by_other.at)} · version {r.signed_by_other.version}
        </span>
      ) : (
        <span className="block text-xs text-ink-3">Not signed yet</span>
      )}
      {needs && r.current && (
        <div className="mt-2">
          <ConductSign doc={r.current} name={name} onName={setName} disabled={busy} />
          {error && <p className="mt-1 text-xs" style={{ color: 'var(--no)' }} role="alert">{error}</p>}
          <button
            onClick={sign}
            disabled={busy || name.trim().length < 2}
            className="mt-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-brand-ink disabled:opacity-50"
            style={{ background: 'var(--brand)' }}
            data-conduct-sign-now
          >
            {busy ? 'Signing…' : r.mine ? 'Sign' : `Sign for ${first}`}
          </button>
        </div>
      )}
    </li>
  )
}
