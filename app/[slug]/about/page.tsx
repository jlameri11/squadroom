import type { Metadata } from 'next'
import Link from 'next/link'
import { loadSite, siteMeta } from '../site/load'
import { NotFound, SectionHead, SiteFrame } from '../site/site-frame'

/** About the club, in the club's own words, and the competitions it plays in. No person, no contact details. */
export const revalidate = 60

export async function generateMetadata(ctx: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const site = await loadSite((await ctx.params).slug)
  return siteMeta(site, '/about', 'About', site ? (site.about ?? `About ${site.club.name}.`).replace(/\s+/g, ' ').slice(0, 160) : '')
}

export default async function Page(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const site = await loadSite(slug)
  if (!site) return <NotFound />
  return (
    <SiteFrame site={site} current="about">
      <SectionHead title={`About ${site.club.name}`} />
      {site.about ? (
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3 text-base" data-site-about>
          {site.about.split(/\n{2,}/).map((p, i) => (
            <p key={i} className="whitespace-pre-line">{p}</p>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-sm text-ink-2">{site.club.name} has {site.teams.length === 1 ? 'one team' : `${site.teams.length} teams`} this season.</p>
      )}
      {site.competitions.length > 0 && (
        <>
          <SectionHead title="Where we play" />
          <ul data-site-competitions>
            {site.competitions.map((c) => (
              <li key={c.slug} className="border-b" style={{ borderColor: 'var(--line-2)' }}>
                <Link href={`/c/${c.slug}`} className="flex items-baseline justify-between gap-3 py-2.5 text-sm">
                  <span className="min-w-0 truncate font-semibold">{c.name}</span>
                  <span className="flex-none text-xs text-ink-3">{[c.season, c.organiser].filter(Boolean).join(' · ')}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </SiteFrame>
  )
}
