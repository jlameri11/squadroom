import type { Metadata } from 'next'
import { LiveTodayPage } from '../live-today'
import { loadBrand, loadLive, loadSponsors } from '../load'

/**
 * Every game today, by ground, live, for anyone (hiro item 2; 0343).
 *
 * The same shape as the match centre it belongs to: no cookies, cached a
 * minute, so the shell is in front of a parent at once; the scores are then
 * asked for from the browser (live-today.tsx). Nothing here unless the
 * organiser added "Live scores page" and the competition is published — an
 * unpublished competition, a wrong address and a switch that is off are the
 * same answer on purpose.
 */
export const revalidate = 60

export async function generateMetadata(ctx: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await ctx.params
  const live = await loadLive(slug)
  if (!live) return { title: 'Not found' }
  return {
    title: `Today — ${live.competition.name}`,
    description: `Every game today by ground, live, for ${live.competition.name}.`,
    openGraph: { title: `${live.competition.name} — today's games, live`, description: `Every game today by ground · ${live.competition.organiser}` },
    robots: { index: false, follow: false },
  }
}

export default async function PublicLivePage(ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params
  const live = await loadLive(slug)
  if (!live) {
    return (
      <main className="grid min-h-dvh place-items-center px-6" style={{ background: 'var(--paper)' }}>
        <div className="max-w-sm text-center" data-live-nothing>
          <p className="display text-[1.625rem] leading-tight">Nothing here</p>
          <p className="mt-2 text-sm text-ink-2">
            This page isn&apos;t published, or the link has changed. Ask whoever sent it to you for a new one.
          </p>
        </div>
      </main>
    )
  }
  const [brand, sponsors] = await Promise.all([loadBrand(slug), loadSponsors(slug)])
  return <LiveTodayPage slug={slug} initial={live} brand={brand} sponsors={sponsors} />
}
