'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { plainRefusal } from '@/lib/offline/outbox'
import { count } from '@/lib/plural'

export type NoticeClubsSeen = { message_id: string; seen: number; total: number; waiting: string[]; nudged_today: boolean }

/**
 * Hiro item 5 (0352): under a league's notice, for the league — how many
 * entered CLUBS have opened it, which have not, and one tap to nudge those
 * clubs' heads. Clubs are named (the league entered them); no person is.
 * The parent passes this only when the organiser has added `notice_nudge`.
 */
export function NoticeClubs({ clubs, onNudged }: { clubs: NoticeClubsSeen; onNudged: () => void }) {
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  if (clubs.total === 0) return null

  async function nudge() {
    setBusy(true)
    setError(null)
    const { data, error: e } = await createClient().rpc('nudge_notice_clubs' as never, { p_message: clubs.message_id } as never)
    setBusy(false)
    if (e) return setError(plainRefusal(e.message))
    const r = data as unknown as { clubs: number; people: number; already_today: number }
    setSaid(r.clubs > 0 ? `Nudged ${count(r.clubs, 'club')}` : 'Already nudged today')
    onNudged()
  }

  const nudged = clubs.nudged_today || said !== null
  return (
    <span className="mt-0.5 block text-right text-[0.6875rem] text-ink-3" data-notice-clubs={`${clubs.seen}/${clubs.total}`}>
      Opened by {clubs.seen} of {count(clubs.total, 'club')}
      {clubs.waiting.length > 0 && (
        <>
          <span className="block" data-notice-waiting>Not yet: {clubs.waiting.join(', ')}</span>
          {nudged ? (
            <span className="block" role="status" data-notice-nudged>{said ?? 'Nudged today'}</span>
          ) : (
            <button onClick={() => void nudge()} disabled={busy} className="tap font-semibold underline underline-offset-2 disabled:opacity-60" style={{ color: 'var(--brand-text)' }} data-notice-nudge>
              {busy ? 'Nudging…' : clubs.waiting.length === 1 ? 'Nudge that club' : `Nudge those ${clubs.waiting.length} clubs`}
            </button>
          )}
        </>
      )}
      {error && <span className="block" style={{ color: 'var(--no)' }} role="alert">{error}</span>}
    </span>
  )
}
