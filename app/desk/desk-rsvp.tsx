'use client'

import { useState } from 'react'
import { WhyOut } from '@/components/why-out'
import type { Answer } from '@/app/simple/home/types'
import { invalidateScreen } from '@/lib/hooks/use-screen'
import { plainRefusal } from '@/lib/offline/outbox'
import { sendOrQueue, signedInHere } from '@/lib/offline/use-outbox'

/**
 * Going / Out on the desktop Home: the phone Home's own write
 * (app/simple/home/parent-home.tsx) — optimistic, through `sendOrQueue`, the
 * person asked of the browser's session, "Out" asks why first because the
 * database wants a reason (0111), and it is undone only when the answer was
 * refused, with a sentence. `inert` is the preview: the buttons are drawn
 * and write nothing.
 */
export function GoingOut({ academyId, eventId, playerId, name, status, inert, asPlayer, onAnswered }: { academyId: string; eventId: string; playerId: string; name: string | null; status: Answer; inert?: boolean; /** A player's own login answers through `player_answer` (0571), as their phone Home does. */ asPlayer?: boolean; onAnswered?: (s: 'yes' | 'no') => void }) {
  const [now, setNow] = useState<Answer>(status)
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function answer(next: 'yes' | 'no', note?: string) {
    if (inert) return setNow(next)
    if (next === 'no' && !note?.trim()) return setAsking(true)
    setAsking(false)
    setError(null)
    const before = now
    setNow(next)
    const me = await signedInHere()
    if (!me) {
      setNow(before)
      return setError('Not signed in.')
    }
    const outcome = asPlayer
      ? await sendOrQueue({ kind: 'rpc', fn: 'player_answer', args: { p_event: eventId, p_going: next === 'yes', p_note: note?.trim() || null } })
      : await sendOrQueue({
      kind: 'upsert',
      table: 'event_rsvps',
      rows: [{ academy_id: academyId, event_id: eventId, profile_id: me, player_id: playerId, status: next, note: note?.trim() || null }],
      onConflict: 'event_id,profile_id,player_id',
    })
    if (outcome.status === 'refused') {
      setNow(before)
      return setError(plainRefusal(outcome.error))
    }
    onAnswered?.(next)
    // The next visit to Home asks again rather than painting the old answer.
    invalidateScreen('simple_home')
    invalidateScreen('player_home')
  }

  return (
    <div data-desk-rsvp={eventId} data-desk-rsvp-status={now ?? 'none'}>
      <div className="rsvp desk-rsvp">
        {(['yes', 'no'] as const).map((v) => (
          <button key={v} type="button" data-v={v} aria-pressed={now === v} onClick={() => void answer(v)}>
            {v === 'yes' ? 'Going' : 'Out'}
          </button>
        ))}
      </div>
      {asking && (
        <div className="mt-2">
          <WhyOut childName={name} onSave={(note) => void answer('no', note)} onCancel={() => setAsking(false)} />
        </div>
      )}
      {error && <p className="mt-2 text-xs" style={{ color: 'var(--no)' }} role="alert">{error}</p>}
    </div>
  )
}
