'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useScreen } from '@/lib/hooks/use-screen'
import { readScreen } from '@/lib/offline/idb'
import { useFeatures } from '@/lib/features'
import { WhenPro } from '@/components/coach-pro-lock'
import { useCoachPro } from '@/lib/coach-pro'
import { MinutesList } from '@/components/match-board/minutes-list'
import type { GameScreen } from '../game-loader'
import { BoardSkeleton, MatchBoard } from './match-board'
import type { ServerBoard } from './use-board'

/**
 * The way onto the board.
 *
 * The first time, through the gate every Coach Pro feature has: nothing if
 * the club has not added the match board, one line and "Add Coach Pro" if
 * the team has no Coach Pro, the board when both are there.
 *
 * AFTER THAT, STRAIGHT IN. A phone that has had this game's board before
 * keeps the last answer on disk, and opens the board from it without asking
 * anybody first — a reload at a ground with no signal must not be a blank
 * screen because a switch could not be read. The database is still the
 * gate: the board asks it at once, and a refusal (the switch went off,
 * Coach Pro ended, not this squad's coach) takes the kept copy away and
 * sends the person back through the gate above.
 */
export function BoardLoader({ eventId }: { eventId: string }) {
  const { data: game, failed } = useScreen<GameScreen>('game_screen', { p_event: eventId })
  const [kept, setKept] = useState<ServerBoard | null | undefined>(undefined)
  const [refused, setRefused] = useState(false)
  useEffect(() => {
    let live = true
    void readScreen('match_board:' + JSON.stringify({ p_event: eventId })).then((hit) => {
      if (live) setKept((hit?.data as ServerBoard | null) ?? null)
    })
    return () => {
      live = false
    }
  }, [eventId])

  const teamId = game?.event?.team_id ?? kept?.event.team_id ?? null
  const orgId = game?.event?.academy_id ?? kept?.event.academy_id ?? null
  const features = useFeatures(orgId)
  const pro = useCoachPro(orgId)

  if (kept === undefined) return <BoardSkeleton />
  if (kept && !refused) return <MatchBoard eventId={eventId} MinutesList={MinutesList} onRefused={() => setRefused(true)} />

  const back = <Link href={`/calendar/${eventId}`} className="text-sm font-semibold underline underline-offset-4">← The game</Link>
  if (!game) {
    if (!failed) return <BoardSkeleton />
    return (
      <main className="mx-auto flex min-h-[70dvh] max-w-md flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-sm text-ink-2">Couldn&apos;t load this game. Check your signal and try again.</p>
        {back}
      </main>
    )
  }
  if (!teamId || !orgId || game.denied || game.missing || !game.is_coach) {
    return (
      <main className="mx-auto flex min-h-[70dvh] max-w-md flex-col items-center justify-center gap-3 p-6 text-center" data-board-refused>
        <p className="text-sm text-ink-2">The match board is for this squad&apos;s coach or manager.</p>
        {back}
      </main>
    )
  }
  if (!features.loaded) return <BoardSkeleton />
  if (!features.on('match_board')) {
    return (
      <main className="mx-auto flex min-h-[70dvh] max-w-md flex-col items-center justify-center gap-3 p-6 text-center" data-board-off>
        <p className="text-sm text-ink-2">Your club hasn&apos;t added this.</p>
        {back}
      </main>
    )
  }
  if (!pro.loaded) return <BoardSkeleton />
  if (pro.has(teamId)) return <MatchBoard eventId={eventId} MinutesList={MinutesList} />
  // The switch is on and the team has no Coach Pro: one line and the button, never a wall.
  return (
    <main className="mx-auto grid w-full max-w-md gap-4 p-4" data-board-gate>
      <WhenPro teamId={teamId} feature="match_board" orgId={orgId}>{null}</WhenPro>
      <p className="text-center">{back}</p>
    </main>
  )
}
