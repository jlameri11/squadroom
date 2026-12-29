import type { Metadata } from 'next'
import Link from 'next/link'
import { loadPost, loadSite, siteMeta } from '../../site/load'
import { NotFound, SiteFrame, newsDay } from '../../site/site-frame'

/** One post. A post taken down answers "not found" within a minute — the page is re-made that often. */
export const revalidate = 60

export async function generateMetadata(ctx: { params: Promise<{ slug: string; postId: string }> }): Promise<Metadata> {
  const { slug, postId } = await ctx.params
  const [site, post] = await Promise.all([loadSite(slug), loadPost(slug, postId)])
  if (!site || !post) return { title: 'Not found', robots: { index: false, follow: false } }
  const meta = siteMeta(site, `/news/${post.id}`, post.title, (post.body ?? '').replace(/\s+/g, ' ').slice(0, 160))
  return post.image_url ? { ...meta, openGraph: { ...meta.openGraph, images: [{ url: post.image_url }] } } : meta
}

export default async function Page(props: { params: Promise<{ slug: string; postId: string }> }) {
  const { slug, postId } = await props.params
  const [site, post] = await Promise.all([loadSite(slug), loadPost(slug, postId)])
  if (!site) return <NotFound />
  return (
    <SiteFrame site={site} current="news">
      {!post ? (
        <p className="mt-7 text-sm text-ink-2" data-site-post-gone>
          That post is not here any more. <Link href={`/${slug}/news`} className="underline underline-offset-2">All news</Link>
        </p>
      ) : (
        <article className="mt-6" data-site-post={post.id}>
          <p className="text-xs text-ink-3">{newsDay(post.published_at)}</p>
          <h1 className="display mt-1 text-3xl uppercase leading-none" style={{ textWrap: 'balance' }}>{post.title}</h1>
          {post.image_url && (
            // eslint-disable-next-line @next/next/no-img-element -- the club's own picture, with its real size so the words below do not jump
            <img
              src={post.image_url}
              alt=""
              width={post.image_width ?? 1200}
              height={post.image_height ?? 800}
              className="mt-4 h-auto w-full rounded-md"
              style={{ background: 'var(--surface-2)', aspectRatio: `${post.image_width ?? 3} / ${post.image_height ?? 2}` }}
            />
          )}
          <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3 text-base">
            {(post.body ?? '').split(/\n{2,}/).map((p, i) => (
              <p key={i} className="whitespace-pre-line">{p}</p>
            ))}
          </div>
          <Link href={`/${slug}/news`} className="tap mt-5 inline-block text-sm underline underline-offset-2">All news</Link>
        </article>
      )}
    </SiteFrame>
  )
}
