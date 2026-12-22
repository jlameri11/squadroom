import type { Metadata } from 'next'
import { loadFixtures, loadSite, siteMeta } from '../site/load'
import { FixtureTicket, NotFound, ScoreRow, SectionHead, SiteFrame } from '../site/site-frame'

/** A club's fixtures and results in published competitions. Teams, times, grounds and scores — never a person. */
export const revalidate = 60

export async function generateMetadata(ctx: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const site = await loadSite((await ctx.params).slug)
  return siteMeta(site, '/fixtures', 'Fixtures and results', site ? `What is coming up and the latest results for ${site.club.name}.` : '')
}

export default async function Page(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const [site, fixtures] = await Promise.all([loadSite(slug), loadFixtures(slug)])
  if (!site) return <NotFound />
  const tz = fixtures?.timezone ?? site.club.timezone
  const upcoming = fixtures?.upcoming ?? []
  const results = fixtures?.results ?? []
  return (
    <SiteFrame site={site} current="fixtures">
      <SectionHead title="Fixtures" />
      {upcoming.length === 0 ? (
        <p className="mt-3 text-sm text-ink-2">Nothing scheduled in a published competition right now.</p>
      ) : (
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-2" data-site-upcoming>
          {upcoming.map((f) => (
            <FixtureTicket key={f.id} f={f} tz={tz} />
          ))}
        </div>
      )}
      <SectionHead title="Results" />
      {results.length === 0 ? (
        <p className="mt-3 text-sm text-ink-2">No results yet.</p>
      ) : (
        <div data-site-results>
          {results.map((f) => (
            <ScoreRow key={f.id} f={f} tz={tz} />
          ))}
        </div>
      )}
    </SiteFrame>
  )
}
