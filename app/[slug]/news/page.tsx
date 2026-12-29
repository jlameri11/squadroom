import type { Metadata } from 'next'
import { loadNews, loadSite, siteMeta } from '../site/load'
import { NewsCard, NotFound, SectionHead, SiteFrame } from '../site/site-frame'

/** A club's news: the posts its staff published. */
export const revalidate = 60

export async function generateMetadata(ctx: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const site = await loadSite((await ctx.params).slug)
  return siteMeta(site, '/news', 'News', site ? `News from ${site.club.name}.` : '')
}

export default async function Page(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const [site, news] = await Promise.all([loadSite(slug), loadNews(slug)])
  if (!site) return <NotFound />
  const list = news ?? []
  return (
    <SiteFrame site={site} current="news">
      <SectionHead title="News" />
      {list.length === 0 ? <p className="mt-3 text-sm text-ink-2">Nothing posted yet.</p> : <div data-site-news-list>{list.map((n) => <NewsCard key={n.id} n={n} slug={slug} />)}</div>}
    </SiteFrame>
  )
}
