import type { Metadata } from 'next'
import { loadSite, siteMeta } from '../site/load'
import { NotFound, SectionHead, SiteFrame } from '../site/site-frame'

/** A club's sponsors: a name, a logo, a line and a link. */
export const revalidate = 60

export async function generateMetadata(ctx: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const site = await loadSite((await ctx.params).slug)
  return siteMeta(site, '/sponsors', 'Sponsors', site ? `The sponsors of ${site.club.name}.` : '')
}

export default async function Page(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const site = await loadSite(slug)
  if (!site) return <NotFound />
  return (
    <SiteFrame site={site} current="sponsors">
      <SectionHead title="With thanks to" />
      {site.sponsors.length === 0 && <p className="mt-3 text-sm text-ink-2">{site.club.name} has no sponsors listed yet.</p>}
      <ul className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-2" data-site-sponsors>
        {site.sponsors.map((s) => {
          const inner = (
            <>
              {s.logo_url && (
                // eslint-disable-next-line @next/next/no-img-element -- a sponsor's own logo, boxed so the card keeps its height
                <img src={s.logo_url} alt="" width={96} height={48} loading="lazy" className="h-12 w-24 flex-none object-contain" />
              )}
              <span className="min-w-0">
                <span className="display block text-lg uppercase leading-tight">{s.name}</span>
                {s.tagline && <span className="block text-sm text-ink-2">{s.tagline}</span>}
              </span>
            </>
          )
          return (
            <li key={s.id} className="rounded-md border" style={{ borderColor: 'var(--line)' }} data-site-sponsor={s.id}>
              {s.url ? (
                <a href={s.url} target="_blank" rel="noopener noreferrer sponsored" className="flex items-center gap-3.5 p-3.5">{inner}</a>
              ) : (
                <span className="flex items-center gap-3.5 p-3.5">{inner}</span>
              )}
            </li>
          )
        })}
      </ul>
    </SiteFrame>
  )
}
