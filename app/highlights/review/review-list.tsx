'use client'

import { AppBar, Screen } from '@/components/app-shell'
import { ScreenSkeleton } from '@/components/screen-skeleton'
import { HighlightRow } from '@/components/highlights/highlight-row'
import { useScreen } from '@/lib/hooks/use-screen'
import type { Highlight } from '@/lib/highlights/types'
import { useCurrentOrg } from '@/lib/use-current-org'

/** Highlights waiting for a coach (0580): the squads they coach. One tap opens one; reviewing it takes it off the list. */
export function ReviewList() {
  const org = useCurrentOrg()
  const { data } = useScreen<{ count: number; highlights: Highlight[] }>('highlights_to_review', { p_academy: org?.id }, { enabled: Boolean(org) })
  if (!org || !data) return <ScreenSkeleton />
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col" data-review-list={data.count}>
      <AppBar title="Highlights to review" back="/" />
      <Screen>
        <div className="stack px-3.5 pb-8 pt-4">
          {data.highlights.length === 0 ? (
            <p className="text-sm text-ink-2">Nothing waiting. A new highlight from your squad lands here.</p>
          ) : (
            <div className="card overflow-hidden">
              {data.highlights.map((h) => <HighlightRow key={h.id} h={h} showPlayer />)}
            </div>
          )}
          <p className="text-xs text-ink-3">What you write on a highlight is read by the player and their parents together.</p>
        </div>
      </Screen>
    </div>
  )
}
