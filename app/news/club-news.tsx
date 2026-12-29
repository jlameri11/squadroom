'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useCurrentOrg } from '@/lib/use-current-org'
import { useFeatures } from '@/lib/features'
import { ScreenSkeleton } from '@/components/screen-skeleton'

type Post = { id: string; title: string; body: string; image_url: string | null; image_width: number | null; image_height: number | null; published_at: string }

/** The same posts the club's website shows, in the app, for the club's own members. */
export function ClubNews() {
  const org = useCurrentOrg()
  const { on, loaded } = useFeatures(org?.id)
  const [posts, setPosts] = useState<Post[] | null | undefined>(undefined)
  const enabled = Boolean(org) && loaded && on('club_site')
  useEffect(() => {
    if (!enabled || !org) return
    let live = true
    void createClient().rpc('club_news_feed' as never, { p_academy: org.id } as never).then(({ data }) => {
      if (live) setPosts((data as unknown as Post[] | null) ?? null)
    })
    return () => {
      live = false
    }
  }, [enabled, org])

  if (!org || !loaded) return <ScreenSkeleton />
  if (!on('club_site')) return null
  if (posts === undefined) return <ScreenSkeleton />
  if (!posts || posts.length === 0) return <p className="p-6 text-center text-sm text-ink-2" data-app-news-empty>No news from {org.name} yet.</p>
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 p-4 pb-10" data-app-news>
      {posts.map((p) => (
        <article key={p.id} className="card p-4" data-app-news-post={p.id}>
          <p className="text-xs text-ink-3">{new Date(p.published_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'long' })}</p>
          <h2 className="display mt-0.5 text-xl uppercase leading-tight">{p.title}</h2>
          {p.image_url && (
            // eslint-disable-next-line @next/next/no-img-element -- the club's own picture, sized so the words do not jump
            <img src={p.image_url} alt="" width={p.image_width ?? 1200} height={p.image_height ?? 800} loading="lazy" className="mt-2 h-auto w-full rounded-md" style={{ background: 'var(--surface-2)' }} />
          )}
          <p className="mt-2 whitespace-pre-line text-sm">{p.body}</p>
        </article>
      ))}
    </div>
  )
}
