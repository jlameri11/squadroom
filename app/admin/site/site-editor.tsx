'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useCurrentOrg } from '@/lib/use-current-org'
import { useFeatures } from '@/lib/features'
import { ScreenSkeleton } from '@/components/screen-skeleton'
import { Sheet } from '@/components/sheet'
import { dnsSteps } from '@/lib/club-domain'

type Post = { id: string; title: string; body: string; image_url: string | null; photo_ok: boolean; published_at: string | null; updated_at: string; by: string | null }
type Domain = { id: string; domain: string; verified: boolean; checked_at: string | null; last_result: string | null }
type Admin = {
  slug: string
  name: string
  settings: { tagline: string | null; about: string | null; show_training: boolean }
  news: Post[]
  domains: Domain[]
  sponsors: number
}
type Draft = { id: string | null; title: string; body: string; image_url: string | null; image_width: number | null; image_height: number | null; photo_ok: boolean; published: boolean }

const TYPES = ['image/jpeg', 'image/png', 'image/webp']
const day = (iso: string) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })

/** The longest side at most 1600px, as a JPEG: a phone's 8 MB photo becomes a few hundred kilobytes before it leaves the phone. */
async function shrink(file: File): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, width, height)
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no picture'))), 'image/jpeg', 0.82))
  return { blob, width, height }
}

/**
 * The club's website, from the club's side (hiro item 36): what the site
 * says about the club, its news, and its own domain. Everything else on the
 * site — teams, fixtures, results, ladders, sponsors — updates by itself.
 */
export function SiteEditor() {
  const org = useCurrentOrg()
  const { on, loaded } = useFeatures(org?.id)
  const [data, setData] = useState<Admin | null | undefined>(undefined)
  const [tagline, setTagline] = useState('')
  const [about, setAbout] = useState('')
  const [training, setTraining] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [domain, setDomain] = useState('')
  const [host, setHost] = useState('')
  const enabled = Boolean(org) && loaded && on('club_site')

  const load = useCallback(async () => {
    if (!org) return
    const { data: d } = await createClient().rpc('club_site_admin' as never, { p_academy: org.id } as never)
    const a = (d as unknown as Admin | null) ?? null
    setData(a)
    if (a) {
      setTagline(a.settings.tagline ?? '')
      setAbout(a.settings.about ?? '')
      setTraining(a.settings.show_training)
    }
  }, [org])
  useEffect(() => {
    if (!enabled) return
    queueMicrotask(() => {
      setHost(window.location.host)
      void load()
    })
  }, [enabled, load])

  if (!org || !loaded) return <ScreenSkeleton />
  if (!on('club_site')) return null
  if (data === undefined) return <ScreenSkeleton />
  if (data === null) {
    return <p className="card m-5 p-5 text-center text-sm text-ink-2" data-site-refused>The club&apos;s website is looked after by its owners and admins, the President and the Secretary.</p>
  }

  const line = { borderColor: 'var(--line)' }
  const field = 'mt-0.5 w-full rounded-lg border p-2.5 text-base'
  const dirty = tagline !== (data.settings.tagline ?? '') || about !== (data.settings.about ?? '') || training !== data.settings.show_training

  async function saveAbout() {
    setBusy('about')
    setError(null)
    setSaved(null)
    const { error } = await createClient().rpc('save_club_site' as never, { p_academy: org!.id, p_tagline: tagline, p_about: about, p_show_training: training } as never)
    setBusy(null)
    if (error) return setError(error.message)
    setSaved('Saved. The site shows it within a minute.')
    await load()
  }
  async function pick(file: File | null) {
    if (!file || !draft) return
    setError(null)
    if (!TYPES.includes(file.type)) return setError('A picture has to be a JPG, PNG or WebP file.')
    setBusy('picture')
    try {
      const { blob, width, height } = await shrink(file)
      const path = `${org!.id}/news-${Date.now()}.jpg`
      const supabase = createClient()
      const { error: up } = await supabase.storage.from('club-news').upload(path, blob, { contentType: 'image/jpeg', upsert: false })
      if (up) throw new Error(up.message)
      const url = supabase.storage.from('club-news').getPublicUrl(path).data.publicUrl
      // A new picture needs the word again.
      setDraft({ ...draft, image_url: url, image_width: width, image_height: height, photo_ok: false })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The picture could not be added.')
    }
    setBusy(null)
  }
  async function savePost(publish: boolean | null) {
    if (!draft) return
    setBusy('post')
    setError(null)
    const supabase = createClient()
    const { data: id, error } = await supabase.rpc('save_club_news' as never, {
      p_academy: org!.id,
      p_id: draft.id,
      p_data: { title: draft.title, body: draft.body, image_url: draft.image_url, image_width: draft.image_width, image_height: draft.image_height, photo_ok: draft.photo_ok },
    } as never)
    if (error) {
      setBusy(null)
      return setError(error.message)
    }
    if (publish !== null) {
      const { error: pubErr } = await supabase.rpc('publish_club_news' as never, { p_id: id as unknown as string, p_on: publish } as never)
      if (pubErr) {
        setBusy(null)
        setDraft({ ...draft, id: id as unknown as string })
        await load()
        return setError(pubErr.message)
      }
    }
    setBusy(null)
    setDraft(null)
    await load()
  }
  async function takeDown(p: Post, remove = false) {
    setBusy(p.id)
    await createClient().rpc('publish_club_news' as never, { p_id: p.id, p_on: false, p_delete: remove } as never)
    setBusy(null)
    await load()
  }
  async function addDomain() {
    setBusy('domain')
    setError(null)
    const { error } = await createClient().rpc('add_club_domain' as never, { p_academy: org!.id, p_domain: domain } as never)
    setBusy(null)
    if (error) return setError(error.message)
    setDomain('')
    await load()
  }
  async function check(d: Domain) {
    setBusy(d.id)
    setError(null)
    const res = await fetch('/api/club-site/domain-check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ academyId: org!.id, domainId: d.id }) }).catch(() => null)
    const body = res ? await res.json().catch(() => ({})) : {}
    setBusy(null)
    if (!res || !res.ok) setError(body.error ?? 'The check did not come back.')
    await load()
  }
  async function removeDomain(d: Domain) {
    await createClient().rpc('remove_club_domain' as never, { p_domain: d.id } as never)
    await load()
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 p-4 pb-10" data-site-editor>
      <section className="card p-4" data-site-address>
        <span className="eyebrow">Your website</span>
        <p className="mt-1 break-all text-sm font-semibold">{host ? `${host}/${data.slug}` : `/${data.slug}`}</p>
        <p className="mt-1 text-xs text-ink-2">
          Home with today&apos;s games live, Teams, Fixtures and results, Ladders, News, Sponsors, About and Register — in your crest and colours.
          Fixtures, results and ladders update by themselves. Team names and scores only: no child is ever named or pictured.
        </p>
        <a href={`/${data.slug}`} target="_blank" rel="noopener" className="mt-3 block rounded-md border px-4 py-3 text-center text-sm font-semibold" style={line} data-site-open>
          Open the site
        </a>
      </section>

      <section data-site-about-editor>
        <span className="eyebrow">About the club</span>
        <label className="mt-1.5 block text-sm">
          <span className="text-ink-2">A line under the club&apos;s name (optional)</span>
          <input value={tagline} onChange={(e) => setTagline(e.target.value)} maxLength={120} placeholder="Junior football in the north-west since 1987" className={field} style={line} data-site-tagline />
        </label>
        <label className="mt-3 block text-sm">
          <span className="text-ink-2">About — who you are, where you play, what you stand for</span>
          <textarea value={about} onChange={(e) => setAbout(e.target.value)} rows={6} maxLength={6000} className={field} style={line} data-site-about-input />
        </label>
        <p className="mt-1 text-xs text-ink-3">No phone numbers or email addresses: the public site never shows anyone&apos;s contact details. Families reach you through Register.</p>
        <label className="mt-3 flex items-start gap-3 text-sm">
          <input type="checkbox" checked={training} onChange={(e) => setTraining(e.target.checked)} className="mt-0.5 h-5 w-5 flex-none" data-site-training-toggle />
          <span>
            Show each team&apos;s weekly training day, time and ground on the Teams page
            <span className="block text-xs text-ink-3">Off unless you tick it. It tells anyone where your teams will be.</span>
          </span>
        </label>
        {error && !draft && <p className="mt-2 text-sm" style={{ color: 'var(--no)' }} role="alert" data-site-error>{error}</p>}
        {saved && <p className="mt-2 text-sm" style={{ color: 'var(--yes)' }} role="status">{saved}</p>}
        <button onClick={() => void saveAbout()} disabled={busy !== null || !dirty} className="mt-3 w-full rounded-md px-4 py-3 font-semibold text-brand-ink disabled:opacity-50" style={{ background: 'var(--brand)' }} data-site-save>
          {busy === 'about' ? 'Saving…' : 'Save'}
        </button>
      </section>

      <section data-site-news-editor>
        <div className="sect">
          <span className="eyebrow">News</span>
          <button onClick={() => { setError(null); setDraft({ id: null, title: '', body: '', image_url: null, image_width: null, image_height: null, photo_ok: false, published: false }) }} className="tap text-sm font-semibold underline underline-offset-2" data-site-news-new>
            Write a post
          </button>
        </div>
        <p className="mt-1 text-xs text-ink-2">A title, some words and one picture. It shows on the site and in the app for your members.</p>
        {data.news.length === 0 && <p className="mt-2 text-sm text-ink-3">Nothing written yet.</p>}
        <ul className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-2">
          {data.news.map((p) => (
            <li key={p.id} className="rounded-lg border p-3" style={line} data-site-post-row={p.id} data-published={p.published_at ? 'yes' : 'no'}>
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{p.title}</span>
                  <span className="block text-xs text-ink-2">
                    {p.published_at ? `Published ${day(p.published_at)}` : 'Not published'}
                    {p.image_url ? (p.photo_ok ? ' · picture confirmed' : ' · picture not confirmed') : ''}
                  </span>
                </span>
                <span className="flex-none rounded-full px-2.5 py-1 text-xs font-semibold" style={p.published_at ? { background: 'var(--yes-bg)', color: 'var(--yes)' } : { background: 'var(--surface-2)', color: 'var(--ink-2)' }}>
                  {p.published_at ? 'Live' : 'Draft'}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-3 text-sm">
                {p.published_at && (
                  <button onClick={() => void takeDown(p)} disabled={busy !== null} className="tap font-semibold underline underline-offset-2" style={{ color: 'var(--no)' }} data-site-take-down>
                    Take down
                  </button>
                )}
                <button onClick={() => { setError(null); setDraft({ id: p.id, title: p.title, body: p.body, image_url: p.image_url, image_width: null, image_height: null, photo_ok: p.photo_ok, published: Boolean(p.published_at) }) }} className="tap underline underline-offset-2">
                  Change
                </button>
                {!p.published_at && (
                  <button onClick={() => void takeDown(p, true)} disabled={busy !== null} className="tap text-ink-2 underline underline-offset-2">
                    Delete
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section data-site-domains>
        <span className="eyebrow">Your own domain (optional)</span>
        <p className="mt-1 text-xs text-ink-2">
          If the club owns a domain, the site can answer on it. Three steps: add it here, add one record where you bought the domain, then press Check.
          Squadroom then switches it on at our end — that last step is done by a person, usually within a day.
        </p>
        <ul className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-2">
          {data.domains.map((d) => {
            const step = dnsSteps(d.domain, host.split(':')[0] || 'squadroom')
            return (
              <li key={d.id} className="rounded-lg border p-3" style={line} data-site-domain={d.domain} data-verified={d.verified ? 'yes' : 'no'}>
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0 break-all text-sm font-semibold">{d.domain}</span>
                  <span className="flex-none rounded-full px-2.5 py-1 text-xs font-semibold" style={d.verified ? { background: 'var(--yes-bg)', color: 'var(--yes)' } : { background: 'var(--surface-2)', color: 'var(--ink-2)' }}>
                    {d.verified ? 'Record found' : 'Waiting for the record'}
                  </span>
                </div>
                {!d.verified && (
                  <dl className="mt-2 grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs" data-site-dns>
                    <dt className="text-ink-3">Type</dt>
                    <dd className="font-semibold">{step.record}</dd>
                    <dt className="text-ink-3">Name</dt>
                    <dd className="font-semibold">{step.name}</dd>
                    <dt className="text-ink-3">Points to</dt>
                    <dd className="break-all font-semibold">{step.value}</dd>
                  </dl>
                )}
                <p className="mt-1.5 text-xs text-ink-2">
                  {d.verified
                    ? 'The record is in place. The last step is ours: Squadroom adds the domain at our host and it starts answering — you will be told. Nothing more for you to do.'
                    : step.note}
                </p>
                {d.last_result && <p className="mt-1 text-xs text-ink-3" data-site-dns-result>{d.last_result}</p>}
                <div className="mt-2 flex flex-wrap gap-3 text-sm">
                  <button onClick={() => void check(d)} disabled={busy !== null} className="rounded-md border px-3 py-1.5 font-semibold disabled:opacity-50" style={line} data-site-domain-check>
                    {busy === d.id ? 'Checking…' : 'Check'}
                  </button>
                  <button onClick={() => void removeDomain(d)} className="tap text-ink-2 underline underline-offset-2">Remove</button>
                </div>
              </li>
            )
          })}
        </ul>
        <div className="mt-2 flex gap-2">
          <label className="min-w-0 flex-1 text-sm">
            <span className="sr-only">Your domain</span>
            <input value={domain} onChange={(e) => setDomain(e.target.value)} inputMode="url" placeholder="www.yourclub.com.au" className="w-full rounded-lg border p-2.5 text-base" style={line} data-site-domain-input />
          </label>
          <button onClick={() => void addDomain()} disabled={busy !== null || domain.trim().length < 4} className="flex-none rounded-md px-4 py-2.5 text-sm font-semibold text-brand-ink disabled:opacity-50" style={{ background: 'var(--brand)' }} data-site-domain-add>
            Add
          </button>
        </div>
      </section>

      {draft && (
        <Sheet onClose={() => setDraft(null)}>
          <div className="p-4" data-site-post-form>
            <h2 className="display text-xl">{draft.id ? 'Change this post' : 'Write a post'}</h2>
            <label className="mt-3 block text-sm">
              <span className="text-ink-2">Title</span>
              <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} maxLength={120} className={field} style={line} data-site-post-title />
            </label>
            <label className="mt-3 block text-sm">
              <span className="text-ink-2">The post</span>
              <textarea value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} rows={7} maxLength={8000} className={field} style={line} data-site-post-body />
            </label>
            <p className="mt-1 text-xs text-ink-3">Write about teams and the club, not about a child by name. No phone numbers or email addresses.</p>

            {draft.image_url ? (
              <div className="mt-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- the picture just uploaded, shown so the person can look at it before vouching for it */}
                <img src={draft.image_url} alt="The picture for this post" width={draft.image_width ?? 320} height={draft.image_height ?? 200} className="h-auto max-h-48 w-full rounded-md object-contain" style={{ background: 'var(--surface-2)' }} />
                <label className="mt-2 flex items-start gap-3 text-sm">
                  <input type="checkbox" checked={draft.photo_ok} onChange={(e) => setDraft({ ...draft, photo_ok: e.target.checked })} className="mt-0.5 h-5 w-5 flex-none" data-site-photo-ok />
                  <span>
                    <b>No child is identifiable in this picture, or we have consent for every child in it.</b>
                    <span className="block text-xs text-ink-3">A post with a picture cannot be published until you tick this. Your name and the time are kept with it.</span>
                  </span>
                </label>
                <button onClick={() => setDraft({ ...draft, image_url: null, image_width: null, image_height: null, photo_ok: false })} className="tap mt-1 text-sm text-ink-2 underline underline-offset-2">
                  Take the picture off
                </button>
              </div>
            ) : (
              <label className="mt-3 block text-sm">
                <span className="text-ink-2">One picture (optional)</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => void pick(e.target.files?.[0] ?? null)} disabled={busy !== null} className="mt-1 block w-full text-sm" data-site-post-picture />
                {busy === 'picture' && <span className="mt-1 block text-xs text-ink-3">Adding the picture…</span>}
              </label>
            )}

            {error && <p className="mt-2 text-sm" style={{ color: 'var(--no)' }} role="alert" data-site-post-error>{error}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                onClick={() => void savePost(true)}
                disabled={busy !== null || draft.title.trim().length < 3 || !draft.body.trim() || (Boolean(draft.image_url) && !draft.photo_ok)}
                className="min-w-fit flex-1 rounded-md px-4 py-3 font-semibold text-brand-ink disabled:opacity-50"
                style={{ background: 'var(--brand)' }}
                data-site-post-publish
              >
                {busy === 'post' ? 'Saving…' : draft.published ? 'Save' : 'Publish'}
              </button>
              {!draft.published && (
                <button onClick={() => void savePost(null)} disabled={busy !== null || draft.title.trim().length < 3 || !draft.body.trim()} className="min-w-fit rounded-md border px-4 py-3 text-sm font-semibold disabled:opacity-50" style={line} data-site-post-draft>
                  Keep as a draft
                </button>
              )}
            </div>
          </div>
        </Sheet>
      )}
    </div>
  )
}
