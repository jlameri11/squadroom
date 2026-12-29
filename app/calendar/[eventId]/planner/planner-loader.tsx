'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { useScreen } from '@/lib/hooks/use-screen'
import { useFeatures } from '@/lib/features'
import { WhenPro } from '@/components/coach-pro-lock'
import { useCoachPro } from '@/lib/coach-pro'
import type { GameScreen } from '../game-loader'
import { Planner, type PlannerData } from './planner'

/**
 * The way into the planner, through the gate every Coach Pro feature has:
 * nothing if the club has not added it, one line and "Add Coach Pro" if the
 * team has no Coach Pro, the planner when both are there. The plan itself is
 * never kept on the phone: it is private, and asked for each time.
 */
export function PlannerLoader({ eventId }: { eventId: string }) {
  const { data: game, failed } = useScreen<GameScreen>('game_screen', { p_event: eventId })
  const teamId = game?.event?.team_id ?? null
  const orgId = game?.event?.academy_id ?? null
  const features = useFeatures(orgId)
  const pro = useCoachPro(orgId)
  const allowed = Boolean(game && teamId && orgId && !game.denied && !game.missing && game.is_coach)
  const ready = allowed && features.loaded && features.on('lineup_planner') && pro.loaded && pro.has(teamId)
  const [plan, setPlan] = useState<PlannerData | null>(null)
  const [refusal, setRefusal] = useState<string | null>(null)

  useEffect(() => {
    if (!ready) return
    let live = true
    void createClient().rpc('lineup_planner' as never, { p_event: eventId } as never).then(({ data, error }) => {
      if (!live) return
      if (error) setRefusal(error.message.length < 120 ? error.message : 'The planner is for this squad’s coach or manager.')
      else setPlan(data as unknown as PlannerData)
    })
    return () => {
      live = false
    }
  }, [ready, eventId])

  const back = <Link href={`/calendar/${eventId}`} className="text-sm font-semibold underline underline-offset-4">← The game</Link>
  const say = (text: string, mark: string) => (
    <main className="mx-auto flex min-h-[70dvh] max-w-md flex-col items-center justify-center gap-3 p-6 text-center" {...{ [mark]: '' }}>
      <p className="text-sm text-ink-2">{text}</p>
      {back}
    </main>
  )
  if (!game) return failed ? say('Couldn’t load this game. Check your signal and try again.', 'data-planner-failed') : <PlannerSkeleton />
  if (!allowed) return say('The line-up planner is for this squad’s coach or manager.', 'data-planner-refused')
  if (!features.loaded) return <PlannerSkeleton />
  if (!features.on('lineup_planner')) return say('Your club hasn’t added this.', 'data-planner-off')
  if (!pro.loaded) return <PlannerSkeleton />
  if (!pro.has(teamId)) {
    // The switch is on and the team has no Coach Pro: one line and the button, never a wall.
    return (
      <main className="mx-auto grid w-full max-w-md gap-4 p-4" data-planner-gate>
        <WhenPro teamId={teamId} feature="lineup_planner" orgId={orgId}>{null}</WhenPro>
        <p className="text-center">{back}</p>
      </main>
    )
  }
  if (refusal) return say(refusal.charAt(0).toUpperCase() + refusal.slice(1) + (/[.!?]$/.test(refusal) ? '' : '.'), 'data-planner-refused')
  if (!plan) return <PlannerSkeleton />
  return <Planner eventId={eventId} initial={plan} />
}

function PlannerSkeleton() {
  return (
    <div className="mx-auto w-full max-w-md" data-skeleton>
      <div className="h-[3.75rem]" style={{ background: 'var(--bar)' }} />
      <div className="p-3">
        <div className="h-8 w-56 animate-pulse rounded-full" style={{ background: 'var(--surface-2)' }} />
        <div className="mt-2 animate-pulse rounded-2xl" style={{ height: 'min(42dvh, 23.5rem)', background: 'var(--surface-2)' }} />
        <div className="mt-3 h-20 animate-pulse rounded-xl" style={{ background: 'var(--surface-2)' }} />
      </div>
    </div>
  )
}
