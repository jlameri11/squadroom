'use client'

import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { AppBar, Screen } from '@/components/app-shell'
import { ScreenSkeleton } from '@/components/screen-skeleton'
import { Clip } from '../[id]/highlight-screen'
import { useScreen } from '@/lib/hooks/use-screen'
import { kindWord } from '@/lib/highlights/clip'
import type { Highlight } from '@/lib/highlights/types'
import { count } from '@/lib/plural'

type Answer = { none: true } | { locked: true; count: number } | { locked: false; first_name: string; highlights: Highlight[]; totals: Record<string, number> | null }

/**
 * The reel (0580): every highlight a player has, oldest first, one after
 * another, with the totals. It is the part of highlights that comes with
 * Analysis Pro — the team's (Coach Pro) or the child's own, when that is
 * on sale. Without it: ONE calm line, the highlights themselves untouched,
 * and no pop-up (Joey's rule for every paywall here).
 */
export function Reel() {
  const playerId = useSearchParams().get('player') ?? ''
  const { data } = useScreen<Answer>('player_reel', { p_player: playerId })
  const [at, setAt] = useState(0)
  if (!data) return <ScreenSkeleton />
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
      <AppBar title="Reel" back="/highlights" />
      <Screen>
        <div className="stack px-3.5 pb-8 pt-4" data-reel={'locked' in data ? (data.locked ? 'locked' : 'open') : 'none'}>
          {'none' in data ? (
            <p className="text-sm text-ink-2">That reel isn&apos;t yours to see.</p>
          ) : data.locked ? (
            <p className="card p-4 text-sm text-ink-2" data-reel-locked>
              The full reel — {count(data.count, 'highlight')} played through, with the season&apos;s totals — comes with Analysis Pro. Every highlight is still here to watch, one at a time.
            </p>
          ) : data.highlights.length === 0 ? (
            <p className="text-sm text-ink-2">No highlights yet.</p>
          ) : (
            <>
              <Clip key={data.highlights[at].id} h={data.highlights[at]} autoPlay={at > 0} onEnded={() => setAt((n) => Math.min(n + 1, data.highlights.length - 1))} />
              <p className="text-sm text-ink-2" data-reel-at>
                {at + 1} of {data.highlights.length} · {kindWord(data.highlights[at].kind)}{data.highlights[at].event ? ` · ${data.highlights[at].event!.title}` : ''}
              </p>
              <div className="flex gap-2">
                <button onClick={() => setAt((n) => Math.max(0, n - 1))} disabled={at === 0} className="flex-1 rounded-xl border px-3 py-2.5 text-sm font-semibold disabled:opacity-40" style={{ borderColor: 'var(--line)' }}>Back</button>
                <button onClick={() => setAt((n) => Math.min(data.highlights.length - 1, n + 1))} disabled={at === data.highlights.length - 1} className="flex-1 rounded-xl border px-3 py-2.5 text-sm font-semibold disabled:opacity-40" style={{ borderColor: 'var(--line)' }}>Next</button>
              </div>
              {data.totals && (
                <p className="text-sm text-ink-2" data-reel-totals>
                  {Object.entries(data.totals).map(([k, n]) => `${n} ${kindWord(k).toLowerCase()}`).join(' · ')}
                </p>
              )}
            </>
          )}
        </div>
      </Screen>
    </div>
  )
}
