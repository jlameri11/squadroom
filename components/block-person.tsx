'use client'

import { useState } from 'react'
import { Sheet } from '@/components/sheet'
import { createClient } from '@/lib/supabase/client'
import { invalidateScreen } from '@/lib/hooks/use-screen'

/** Fired after a block or an unblock, so an open chat re-reads itself. */
export const BLOCKS_CHANGED = 'squadroom:blocks-changed'

export function blocksChanged() {
  invalidateScreen('channel_screen')
  invalidateScreen('chat_screen')
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(BLOCKS_CHANGED))
}

const first = (name: string | null) => (name ?? '').trim().split(/\s+/)[0] || 'this person'

/**
 * Block a person (0337; Joey, 7 Dec 2026).
 *
 * Says what a block does before it is made, in the three things somebody
 * asks: will I still see them, can they still reach me, will they know.
 * And what it is not: a block tells nobody. Somebody who is worried about
 * a child needs Report, which is named here and left exactly as it was.
 *
 * The club's staff stay visible in team and club chats whatever is blocked
 * (the database decides that, not this sheet), and the sheet says so when
 * the person blocked is one of them, so a parent does not think they have
 * switched off the coach.
 */
export function BlockPerson({
  profileId, name, onClose,
}: {
  profileId: string
  name: string | null
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ staff: boolean } | null>(null)
  const who = name?.trim() || 'this person'

  async function block() {
    setBusy(true)
    setError(null)
    const { data, error } = await createClient().rpc('block_person', { p_profile: profileId })
    setBusy(false)
    if (error) return setError(error.message)
    setDone({ staff: (data as { staff?: boolean } | null)?.staff === true })
  }

  function close() {
    if (done) blocksChanged()
    onClose()
  }

  if (done) {
    return (
      <Sheet onClose={close}>
        <div className="p-5 text-center" data-block-done>
          <p className="display text-[1.375rem] leading-tight">{who} is blocked</p>
          <p className="mt-1.5 text-sm text-ink-2">
            You can undo this in Settings, under Blocked people. {first(name)} has not been told.
          </p>
          {done.staff && (
            <p className="mt-3 rounded-xl bg-[var(--surface-2)] p-3 text-left text-sm text-ink-2" data-block-staff>
              {first(name)} helps run your club, so their messages in team and club chats still show. That is
              how you hear about training and games. They can no longer message you privately.
            </p>
          )}
          <button
            onClick={close}
            className="mt-4 w-full rounded-xl px-4 py-3 font-semibold text-brand-ink"
            style={{ background: 'var(--brand)' }}
          >
            Done
          </button>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet onClose={onClose}>
      <div className="p-4" data-block-sheet>
        <h2 className="display text-[1.375rem] leading-tight">Block {who}?</h2>
        <ul className="mt-3 flex flex-col gap-2 text-sm text-ink-2">
          <li>You won&apos;t see {first(name)}&apos;s messages.</li>
          <li>You can&apos;t message each other privately.</li>
          <li>{first(name)} is not told, and you can unblock them in Settings at any time.</li>
        </ul>
        <p className="mt-3 rounded-xl bg-[var(--surface-2)] p-3 text-sm text-ink-2">
          Blocking tells nobody. If something worries you, use <strong>Report</strong> on the message as well: that
          goes to your club&apos;s safeguarding officer.
        </p>

        {error && (
          <p className="mt-3 rounded-lg px-3 py-2.5 text-sm" style={{ background: 'var(--no-bg)', color: 'var(--no)' }}>
            {error}
          </p>
        )}

        <button
          onClick={block}
          disabled={busy}
          data-block-confirm
          className="mt-4 w-full rounded-xl px-4 py-3 font-semibold disabled:opacity-50"
          style={{ background: 'var(--no-bg)', color: 'var(--no)' }}
        >
          {busy ? 'Blocking…' : `Block ${first(name)}`}
        </button>
        <button onClick={onClose} className="mt-1 w-full py-2 text-sm text-ink-2">
          Cancel
        </button>
      </div>
    </Sheet>
  )
}
