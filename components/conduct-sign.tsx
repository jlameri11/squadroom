'use client'

import { money } from '@/lib/money'

export type ConductDoc = { id: string; title: string; body: string; version: number }

/**
 * The Code of Conduct, to read and to sign with a typed name (hiro item 9,
 * 0364). The words are on the page — a signature beside a title nobody can
 * read is not one — and the name is what the database keeps, with the time
 * and the version.
 */
export function ConductSign({
  doc,
  name,
  onName,
  disabled,
  who = 'your',
}: {
  doc: ConductDoc
  name: string
  onName: (v: string) => void
  disabled?: boolean
  /** "your" for the person signing; rarely anything else. */
  who?: string
}) {
  return (
    <div data-conduct-sign={doc.id}>
      <span className="eyebrow">Code of Conduct</span>
      <p className="mt-1 text-sm font-semibold">
        {doc.title} <span className="font-normal text-ink-3">· version {doc.version}</span>
      </p>
      <div
        className="mt-1.5 max-h-44 overflow-y-auto rounded-lg border p-3 text-xs"
        style={{ borderColor: 'var(--line)', color: 'var(--ink-2)' }}
        tabIndex={0}
        aria-label={`${doc.title}, the words`}
        data-conduct-text
      >
        <p className="whitespace-pre-wrap">{doc.body}</p>
      </div>
      <label className="mt-2 block text-sm">
        <span className="text-ink-2">Type {who} full name to sign</span>
        <input
          value={name}
          onChange={(e) => onName(e.target.value)}
          disabled={disabled}
          autoComplete="name"
          maxLength={120}
          className="mt-0.5 w-full rounded-lg border p-2.5"
          style={{ borderColor: 'var(--line)' }}
          data-conduct-name
        />
      </label>
      <p className="mt-1 text-xs text-ink-3">Your name, the time and this version are kept with the registration.</p>
    </div>
  )
}

/** A date-only string as the reader's own day (never through UTC). */
function dayOf(ymd: string) {
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })
}

/** "Deposit of $100.00 now, the rest of $200.00 by 1 Mar" — the split of ONE total, never a second fee. */
export function depositSplit(totalCents: number, depositCents: number, restBy: string | null | undefined, currency = 'aud') {
  return `Deposit of ${money(depositCents, currency)} now, the rest of ${money(totalCents - depositCents, currency)}${restBy ? ` by ${dayOf(restBy)}` : ' later'}`
}

/** "Deposit paid $100.00 · $200.00 to pay by 1 Mar". */
export function depositPaidLine(depositCents: number, owingCents: number, restBy: string | null | undefined, currency = 'aud') {
  return `Deposit paid ${money(depositCents, currency)} · ${money(owingCents, currency)} to pay${restBy ? ` by ${dayOf(restBy)}` : ''}`
}
