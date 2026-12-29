import { SiteFrame, SectionHead, FixtureTicket, ScoreRow, NewsCard } from './site-frame'
import { SiteLive } from './site-live'
import type { ClubLive, ClubSite, SiteFixtures } from './load'

/**
 * Home of a club's website: today's games live, what is coming, the last
 * results, the news, the sponsors. Auto-updated — every block is a read of
 * what the club and its leagues already keep; the only thing anyone typed is
 * the news.
 */
export function SiteHome({ site, fixtures, live }: { site: ClubSite; fixtures: SiteFixtures | null; live: ClubLive | null }) {
  const base = `/${site.club.slug}`
  const tz = fixtures?.timezone ?? site.club.timezone
  const upcoming = (fixtures?.upcoming ?? []).slice(0, 3)
  const results = (fixtures?.results ?? []).slice(0, 4)
  return (
    <SiteFrame site={site} current="home">
      <SiteLive slug={site.club.slug} initial={live} />

      {upcoming.length > 0 && (
        <>
          <SectionHead title="Coming up" href={`${base}/fixtures`} more="All fixtures" />
          <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-2" data-site-upcoming>
            {upcoming.map((f) => (
              <FixtureTicket key={f.id} f={f} tz={tz} />
            ))}
          </div>
        </>
      )}

      {results.length > 0 && (
        <>
          <SectionHead title="Results" href={`${base}/fixtures`} more="All results" />
          <div data-site-results>
            {results.map((f) => (
              <ScoreRow key={f.id} f={f} tz={tz} />
            ))}
          </div>
        </>
      )}

      {site.news.length > 0 && (
        <>
          <SectionHead title="News" href={`${base}/news`} more="All news" />
          <div data-site-news-list>
            {site.news.map((n) => (
              <NewsCard key={n.id} n={n} slug={site.club.slug} />
            ))}
          </div>
        </>
      )}

      {/* Public events (people and events): drawn only when the database hands them over. */}
      {site.events && site.events.length > 0 && (
        <>
          <SectionHead title="Events" />
          <ul data-site-events>
            {site.events.slice(0, 4).map((e) => (
              <li key={e.id} className="border-b py-2.5 text-sm" style={{ borderColor: 'var(--line-2)' }}>
                <span className="font-semibold">{e.name}</span>
                {e.venue ? <span className="text-ink-2"> · {e.venue}</span> : null}
              </li>
            ))}
          </ul>
        </>
      )}

      {upcoming.length === 0 && results.length === 0 && site.news.length === 0 && (
        <p className="mt-7 text-sm text-ink-2" data-site-empty>
          Fixtures and results appear here by themselves once {site.club.name}&apos;s teams are in a published competition.
        </p>
      )}

      {site.sponsors.length > 0 && (
        <>
          <SectionHead title="With thanks to" href={`${base}/sponsors`} more="Our sponsors" />
          <ul className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3" data-site-sponsors>
            {site.sponsors.map((s) => (
              <li key={s.id} className="flex items-center gap-2 text-sm font-semibold">
                {s.logo_url && (
                  // eslint-disable-next-line @next/next/no-img-element -- a sponsor's own logo, boxed so the row keeps its height
                  <img src={s.logo_url} alt="" width={72} height={28} loading="lazy" className="h-7 w-[4.5rem] object-contain" />
                )}
                {s.name}
              </li>
            ))}
          </ul>
        </>
      )}
    </SiteFrame>
  )
}
