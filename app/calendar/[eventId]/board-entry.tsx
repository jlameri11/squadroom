'use client'

import Link from 'next/link'
import { WhenPro } from '@/components/coach-pro-lock'

/**
 * The way to a game's match board (hiro item 25), for the squad's coach or
 * manager: under the hero, so it is one tap from the game. Nothing at all
 * unless the club added the match board; one line and "Add Coach Pro" when
 * the team has no Coach Pro (and only for somebody who may add it).
 */
export function BoardEntry({ eventId, teamId, orgId }: { eventId: string; teamId: string; orgId: string }) {
  return (
    <div className="mt-3 empty:mt-0">
      <WhenPro teamId={teamId} feature="match_board" orgId={orgId} staffOnly>
      <Link href={`/calendar/${eventId}/board`} prefetch className="card flex items-center gap-3 px-3.5 py-3" data-board-entry>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">Match board</span>
          <span className="block text-xs text-ink-2">Subs, goals and the clock, live.</span>
        </span>
        <span className="flex-none rounded-full px-3.5 py-2 text-sm font-semibold" style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }}>Open</span>
      </Link>
      </WhenPro>
    </div>
  )
}
