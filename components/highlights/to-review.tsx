'use client'

import Link from 'next/link'
import { useFeatures } from '@/lib/features'
import { useScreen } from '@/lib/hooks/use-screen'
import { count } from '@/lib/plural'

/**
 * "Highlights to review" on a coach's Home (0580) — ONLY when there is one.
 * No heading, no empty card and no request at all for a club that has not
 * added Match video; with it added and nothing waiting, nothing is drawn.
 */
export function HighlightsToReview({ academyId }: { academyId: string }) {
  const { on } = useFeatures(academyId)
  const { data } = useScreen<{ count: number }>('highlights_to_review', { p_academy: academyId }, { enabled: on('match_video') })
  if (!on('match_video') || !data || data.count === 0) return null
  return (
    <section className="px-3.5 pt-4" data-home-block="highlights" data-highlights-to-review={data.count}>
      <Link href="/highlights/review" className="card row min-h-[3rem] px-3.5 py-2.5">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[0.9375rem] font-medium">Highlights to review</span>
          <span className="block truncate text-xs text-ink-3">{count(data.count, 'clip')} from your squad</span>
        </span>
        <span className="pill">{data.count}</span>
        <span className="flex-none text-lg text-ink-3" aria-hidden>›</span>
      </Link>
    </section>
  )
}
