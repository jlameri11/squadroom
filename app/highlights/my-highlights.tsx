'use client'

import Link from 'next/link'
import { AppBar, Screen } from '@/components/app-shell'
import { ScreenSkeleton } from '@/components/screen-skeleton'
import { HighlightRow } from '@/components/highlights/highlight-row'
import { useScreen } from '@/lib/hooks/use-screen'
import type { HiddenHighlight, Highlight } from '@/lib/highlights/types'
import { useCurrentOrg } from '@/lib/use-current-org'

type Data = {
  on: boolean
  players: { id: string; first_name: string; reel: boolean; highlights: (Highlight | HiddenHighlight)[] }[]
  shared: Highlight[]
}

/**
 * A family's highlights (0580): each child's (or a player's own), with
 * "Make a highlight", then whatever a coach chose to share with the squad.
 * Nothing here is another family's unless a coach shared it; the list is
 * the database's answer and the screen adds nothing to it.
 */
export function MyHighlights() {
  const org = useCurrentOrg()
  const { data, failed } = useScreen<Data>('my_highlights', { p_academy: org?.id }, { enabled: Boolean(org) })
  if (failed) return <Shell><p className="p-6 text-center text-sm text-ink-2">Couldn&apos;t load your highlights.</p></Shell>
  if (!org || !data) return <ScreenSkeleton />
  if (!data.on) return <Shell><p className="p-6 text-center text-sm text-ink-2" data-highlights-off>Your club hasn&apos;t added Match video, so there are no highlights here yet.</p></Shell>

  return (
    <Shell>
      <div className="stack px-3.5 pb-8 pt-4" data-my-highlights>
        {data.players.length === 0 && data.shared.length === 0 && (
          <p className="text-sm text-ink-2">Highlights are for players and their parents. There&apos;s nobody of yours to make one for here.</p>
        )}
        {data.players.map((p) => (
          <section key={p.id} data-highlights-of={p.id}>
            <div className="sect">
              <h2 className="eyebrow">{data.players.length > 1 || p.highlights.length ? `${p.first_name}'s highlights` : 'Highlights'}</h2>
              {p.highlights.length > 1 && (
                <Link href={`/highlights/reel?player=${p.id}`} className="tap -mx-2 px-2 text-xs text-ink-3 underline underline-offset-2" data-reel-link>
                  Play the reel
                </Link>
              )}
            </div>
            {p.highlights.length === 0 ? (
              <p className="card p-4 text-sm text-ink-2">
                None yet. Cut a moment from a game&apos;s video, or upload a clip of up to 60 seconds. Only {p.first_name}, their parents and the team&apos;s coaches see it.
              </p>
            ) : (
              <div className="card overflow-hidden">
                {p.highlights.map((h) => <HighlightRow key={h.id} h={h} />)}
              </div>
            )}
            <Link href={`/highlights/new?player=${p.id}`} className="mt-2 block w-full rounded-xl px-4 py-3 text-center font-semibold text-brand-ink" style={{ background: 'var(--brand)' }} data-make-highlight={p.id}>
              Make a highlight{data.players.length > 1 ? ` for ${p.first_name}` : ''}
            </Link>
          </section>
        ))}
        {data.shared.length > 0 && (
          <section data-highlights-shared>
            <h2 className="eyebrow mb-2">Shared with the team</h2>
            <div className="card overflow-hidden">
              {data.shared.map((h) => <HighlightRow key={h.id} h={h} showPlayer />)}
            </div>
          </section>
        )}
      </div>
    </Shell>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
      <AppBar title="Highlights" back="/more" />
      <Screen>{children}</Screen>
    </div>
  )
}
