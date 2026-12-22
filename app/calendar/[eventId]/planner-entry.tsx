'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { WhenPro } from '@/components/coach-pro-lock'

/**
 * The way to a game's line-up planner (hiro item 27), for the squad's coach
 * or manager: under the hero, one tap from the game. Nothing at all unless
 * the club added the planner; one line and "Add Coach Pro" when the team has
 * no Coach Pro (and only for somebody who may add it).
 */
export function PlannerEntry({ eventId, teamId, orgId }: { eventId: string; teamId: string; orgId: string }) {
  return (
    <div className="mt-3 empty:mt-0">
      <WhenPro teamId={teamId} feature="lineup_planner" orgId={orgId} staffOnly>
        <Link href={`/calendar/${eventId}/planner`} prefetch className="card flex items-center gap-3 px-3.5 py-3" data-planner-entry>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">Line-up planner</span>
            <span className="block text-xs text-ink-2">Pick the side in private. You choose who is told.</span>
          </span>
          <span className="flex-none rounded-full px-3.5 py-2 text-sm font-semibold" style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }}>Open</span>
        </Link>
      </WhenPro>
    </div>
  )
}

type Note = { player_id: string; first: string; kind: 'not_selected' | 'unavailable'; body: string; sent_at: string }

/**
 * What the coach chose to tell THIS family about their own child for this
 * game (0460): the coach's words, privately. Nothing for anybody else's
 * child, nothing unless the coach chose to tell, nothing with the switch off.
 */
export function LineupNote({ eventId, teamId, orgId }: { eventId: string; teamId: string; orgId: string }) {
  return (
    <WhenPro teamId={teamId} feature="lineup_planner" orgId={orgId} staffOnly>
      <Notes eventId={eventId} />
    </WhenPro>
  )
}

function Notes({ eventId }: { eventId: string }) {
  const [notes, setNotes] = useState<Note[]>([])
  useEffect(() => {
    let live = true
    void createClient().rpc('my_lineup_notes' as never, { p_event: eventId } as never).then(({ data }) => {
      if (live) setNotes((data as unknown as Note[] | null) ?? [])
    })
    return () => {
      live = false
    }
  }, [eventId])
  if (notes.length === 0) return null
  return (
    <section className="mt-4 grid gap-2" data-lineup-notes>
      {notes.map((n) => (
        <div key={n.player_id} className="card p-3.5" data-lineup-note={n.kind}>
          <span className="eyebrow">From the coach · about {n.first}</span>
          <p className="mt-1 whitespace-pre-line text-sm">{n.body}</p>
          <p className="mt-1.5 text-xs text-ink-3">Only your family can see this.</p>
        </div>
      ))}
    </section>
  )
}
