'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { AppBar, Screen } from '@/components/app-shell'
import { ScreenSkeleton } from '@/components/screen-skeleton'
import { invalidateScreen, useScreen } from '@/lib/hooks/use-screen'
import { REACTIONS, clock, kindWord, linkAt, reactionWord } from '@/lib/highlights/clip'
import type { Highlight } from '@/lib/highlights/types'
import { plainRefusal } from '@/lib/offline/outbox'
import { createClient } from '@/lib/supabase/client'
import { gameDayShort } from '@/lib/time'

type Answer = Highlight | { none: true } | { hidden: true; hidden_reason: string | null; kind: string; id: string; source?: undefined }

/**
 * One highlight (0580): the clip, what it is, and the coach's word on it.
 *
 * Everybody who can watch it reads the same feedback — the player, their
 * parents, the coaches — and nobody but a coach writes any. There is no
 * reply box on purpose: a reply box here would be a private thread between
 * a coach and a child.
 *
 * The coach's tools ask once before anything that takes a clip away.
 * Anyone who can see it can report it; that goes to the Welfare officer.
 */
export function HighlightScreen({ highlightId }: { highlightId: string }) {
  const router = useRouter()
  const made = useSearchParams().get('made') === '1'
  const [tick, setTick] = useState(0)
  const { data, failed } = useScreen<Answer>('highlight', { p_highlight: highlightId }, { revalidateKey: tick })
  const [feedback, setFeedback] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [asking, setAsking] = useState<null | 'hide' | 'remove' | 'report'>(null)
  const [reason, setReason] = useState('')

  const again = () => {
    invalidateScreen('highlight')
    invalidateScreen('my_highlights')
    invalidateScreen('highlights_to_review')
    setTick((n) => n + 1)
  }
  async function call(fn: string, args: Record<string, unknown>, said?: string) {
    setBusy(true)
    setError(null)
    const { error } = await createClient().rpc(fn as never, args as never)
    setBusy(false)
    setAsking(null)
    setReason('')
    if (error) return setError(plainRefusal(error.message))
    if (said) setNote(said)
    again()
    return true
  }

  if (failed) return <Shell><p className="p-6 text-center text-sm text-ink-2">Couldn&apos;t load this highlight.</p></Shell>
  if (!data) return <ScreenSkeleton />
  if ('none' in data) return <Shell><p className="p-6 text-center text-sm text-ink-2" data-highlight-none>This highlight isn&apos;t one you can see, or it has been removed.</p></Shell>
  if (!('source' in data) || !data.source) {
    return (
      <Shell>
        <p className="m-3.5 rounded-xl px-3.5 py-3 text-sm" style={{ background: 'var(--surface-2)' }} data-highlight-hidden-note>
          <b className="block">Your coach hid this {kindWord(data.kind).toLowerCase()} highlight</b>
          {data.hidden_reason ?? 'Ask them why if you’re not sure.'}
        </p>
      </Shell>
    )
  }
  const h = data
  const link = `${typeof window === 'undefined' ? '' : window.location.origin}/highlights/${h.id}`

  async function remove() {
    setBusy(true)
    const { data: gone, error } = await createClient().rpc('remove_highlight' as never, { p_highlight: h.id } as never)
    setBusy(false)
    setAsking(null)
    if (error) return setError(plainRefusal(error.message))
    const path = (gone as unknown as { storage_path?: string | null } | null)?.storage_path
    if (path) await createClient().storage.from('player-highlights').remove([path])
    invalidateScreen()
    router.replace(h.can_coach && !h.by_me ? '/highlights/review' : '/highlights')
  }

  return (
    <Shell title={`${h.player} · ${kindWord(h.kind)}`}>
      <div className="stack px-3.5 pb-8 pt-3" data-highlight={h.id}>
        {made && <p className="rounded-xl px-3.5 py-3 text-sm" style={{ background: 'var(--yes-bg)', color: 'var(--yes)' }} role="status" data-highlight-made>Saved. The coach has been told there is one to watch.</p>}
        {h.hidden && <p className="rounded-xl px-3.5 py-3 text-sm" style={{ background: 'var(--no-bg)', color: 'var(--no)' }} data-highlight-is-hidden><b>Hidden.</b> Only the coaches see this now{h.hidden_reason ? `: ${h.hidden_reason}` : '.'}</p>}
        {note && <p className="rounded-xl px-3.5 py-3 text-sm" style={{ background: 'var(--surface-2)' }} role="status" data-highlight-note>{note}</p>}

        <Clip h={h} />

        <section className="card p-3.5" data-highlight-tags>
          <p className="font-semibold">
            {kindWord(h.kind)}{h.minute != null ? ` · ${h.minute}'` : ''}
          </p>
          <p className="text-sm text-ink-2">
            {[h.event ? `${h.event.title}, ${gameDayShort(h.event.starts_at)}` : null, h.team, clock(h.duration_ms)].filter(Boolean).join(' · ')}
          </p>
          {h.note && <p className="mt-1.5 text-sm">{h.note}</p>}
          <p className="mt-2 text-xs text-ink-3" data-highlight-who>
            {h.shared_with_team ? 'Shared with the team by a coach.' : `Seen by ${h.player}, their parents and the team's coaches only.`}
          </p>
        </section>

        <section data-highlight-feedback>
          <h2 className="eyebrow mb-2">From the coach</h2>
          {h.reaction || h.feedback.length > 0 ? (
            <div className="card p-3.5">
              {h.reaction && <p className="font-semibold" style={{ color: 'var(--yes)' }} data-highlight-reaction>{reactionWord(h.reaction)}</p>}
              {h.feedback.map((f) => (
                <p key={f.id} className="mt-1.5 text-sm" data-feedback-line>
                  <span className="whitespace-pre-wrap">{f.body}</span>
                  <span className="block text-xs text-ink-3">{f.by} · {new Date(f.at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}</span>
                </p>
              ))}
              <p className="mt-2 text-xs text-ink-3">The player and their parents read the same words.</p>
            </div>
          ) : (
            <p className="px-0.5 text-sm text-ink-3">{h.reviewed ? 'Watched by the coach.' : 'The coach hasn’t watched it yet.'}</p>
          )}
        </section>

        {h.can_coach && (
          <section className="card p-3.5" data-coach-tools>
            <h2 className="eyebrow mb-2">Review</h2>
            <div className="flex flex-wrap gap-2" role="group" aria-label="React">
              {REACTIONS.map(([k, label]) => (
                <button key={k} aria-pressed={h.reaction === k} disabled={busy} onClick={() => void call('review_highlight', { p_highlight: h.id, p_reaction: k })} className="min-w-fit rounded-full border px-3.5 py-2 text-sm font-semibold" style={h.reaction === k ? { background: 'var(--yes)', color: 'var(--yes-ink)', borderColor: 'var(--yes)' } : { borderColor: 'var(--line)' }} data-react={k}>
                  {label}
                </button>
              ))}
            </div>
            <label className="mt-3 block">
              <span className="text-sm font-semibold">Feedback <span className="font-normal text-ink-3">(the player and their parents both read it)</span></span>
              <textarea value={feedback} onChange={(e) => setFeedback(e.target.value)} maxLength={1000} rows={2} className="mt-1 w-full rounded-xl border px-3.5 py-3 text-base" style={{ borderColor: 'var(--line)', background: 'var(--surface)' }} data-feedback-text />
            </label>
            <button
              onClick={async () => {
                if (await call('review_highlight', { p_highlight: h.id, p_feedback: feedback }, 'Sent to the player and their parents.')) setFeedback('')
              }}
              disabled={busy || !feedback.trim()}
              className="mt-2 w-full rounded-xl px-4 py-3 font-semibold text-brand-ink disabled:opacity-50"
              style={{ background: 'var(--brand)' }}
              data-feedback-send
            >
              Send feedback
            </button>
            <div className="mt-3 flex flex-wrap gap-2">
              {!h.in_plan && (
                <button disabled={busy} onClick={() => void call('review_highlight', { p_highlight: h.id, p_add_to_plan: true, p_link: link }, 'Added to their development card.')} className="min-w-fit flex-1 rounded-xl border px-3 py-2.5 text-sm font-semibold" style={{ borderColor: 'var(--line)' }} data-add-to-plan>
                  Add to development plan
                </button>
              )}
              {h.in_plan && <span className="min-w-fit flex-1 rounded-xl px-3 py-2.5 text-center text-sm text-ink-2" style={{ background: 'var(--surface-2)' }} data-in-plan>On their development card</span>}
              {!h.hidden && (
                <button disabled={busy} onClick={() => void call('review_highlight', { p_highlight: h.id, p_share: !h.shared_with_team }, h.shared_with_team ? 'No longer shared with the team.' : 'Shared with the team.')} className="min-w-fit flex-1 rounded-xl border px-3 py-2.5 text-sm font-semibold" style={{ borderColor: 'var(--line)' }} data-share-team>
                  {h.shared_with_team ? 'Stop sharing with the team' : 'Share with the team'}
                </button>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button disabled={busy} onClick={() => (h.hidden ? void call('hide_highlight', { p_highlight: h.id, p_hide: false }, 'Showing again.') : setAsking('hide'))} className="min-w-fit flex-1 rounded-xl border px-3 py-2.5 text-sm font-semibold" style={{ borderColor: 'var(--line)' }} data-hide>
                {h.hidden ? 'Show it again' : 'Hide'}
              </button>
              <button disabled={busy} onClick={() => setAsking('remove')} className="min-w-fit flex-1 rounded-xl border px-3 py-2.5 text-sm font-semibold" style={{ borderColor: 'var(--no)', color: 'var(--no)' }} data-remove>
                Remove
              </button>
            </div>
          </section>
        )}

        {error && <p className="text-sm" style={{ color: 'var(--no)' }} role="alert" data-highlight-error>{error}</p>}

        <div className="flex flex-wrap items-center justify-between gap-3 px-0.5">
          {!h.can_coach && h.can_remove && (
            <button onClick={() => setAsking('remove')} className="tap text-sm underline underline-offset-4 text-ink-2" data-remove-own>
              Remove this highlight
            </button>
          )}
          {h.reported_by_me ? (
            <span className="text-sm text-ink-3" data-reported>Reported. The Welfare officer has it.</span>
          ) : (
            <button onClick={() => setAsking('report')} className="tap text-sm underline underline-offset-4 text-ink-2" data-report>
              Report this highlight
            </button>
          )}
        </div>
      </div>

      {asking && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" style={{ background: 'rgb(0 0 0 / 0.55)' }} role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-t-2xl p-5 sm:rounded-2xl" style={{ background: 'var(--paper)', color: 'var(--ink)' }} data-highlight-ask={asking}>
            <h2 className="display text-[1.375rem] leading-tight">
              {asking === 'hide' ? 'Hide this highlight?' : asking === 'remove' ? 'Remove this highlight?' : 'Report this highlight'}
            </h2>
            <p className="mt-1 text-sm text-ink-2">
              {asking === 'hide'
                ? 'Only the coaches will be able to watch it. The family is told it was hidden, with your reason.'
                : asking === 'remove'
                  ? 'It is deleted for everyone and can’t be brought back.'
                  : 'It goes to the club’s Welfare officer, who can watch the clip. The person who made it is not told who reported it.'}
            </p>
            {asking !== 'remove' && (
              <label className="mt-3 block">
                <span className="text-sm font-semibold">{asking === 'hide' ? 'Why (the family sees this)' : 'What is wrong'}</span>
                <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={asking === 'hide' ? 200 : 900} rows={2} className="mt-1 w-full rounded-xl border px-3.5 py-3 text-base" style={{ borderColor: 'var(--line)', background: 'var(--surface)' }} data-ask-reason />
              </label>
            )}
            <button
              disabled={busy || (asking === 'report' && reason.trim().length < 10)}
              onClick={() =>
                asking === 'hide'
                  ? void call('hide_highlight', { p_highlight: h.id, p_hide: true, p_reason: reason }, 'Hidden. The family has been told.')
                  : asking === 'remove'
                    ? void remove()
                    : void call('report_highlight', { p_highlight: h.id, p_reason: reason }, 'Reported. The Welfare officer has it.')
              }
              className="mt-4 w-full rounded-xl px-4 py-3 font-semibold disabled:opacity-50"
              style={asking === 'remove' ? { background: 'var(--no)', color: 'var(--no-ink)' } : { background: 'var(--brand)', color: 'var(--brand-ink)' }}
              data-ask-confirm
            >
              {asking === 'hide' ? 'Hide it' : asking === 'remove' ? 'Remove it' : 'Send the report'}
            </button>
            <button onClick={() => setAsking(null)} className="mt-2 w-full rounded-xl border px-4 py-3 font-medium" style={{ borderColor: 'var(--line)' }}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </Shell>
  )
}

/**
 * The clip itself. An uploaded clip plays from the private bucket. A trim
 * plays the game's own file from the start time and stops at the end time;
 * a linked video is opened at the start, in its own app.
 */
export function Clip({ h, autoPlay = false, onEnded }: { h: Highlight; autoPlay?: boolean; onEnded?: () => void }) {
  const [url, setUrl] = useState<string | null>(null)
  const [gone, setGone] = useState(false)
  const ref = useRef<HTMLVideoElement>(null)
  const trim = h.source === 'trim'
  const linked = trim && h.video?.kind === 'link'
  const path = trim ? h.video?.storage_path ?? null : h.storage_path
  const bucket = trim ? 'match-videos' : 'player-highlights'

  useEffect(() => {
    let live = true
    if (linked || !path) return
    void createClient().storage.from(bucket).createSignedUrl(path, 3600).then(({ data }) => {
      if (!live) return
      if (!data?.signedUrl) return setGone(true)
      setUrl(trim ? `${data.signedUrl}#t=${(h.start_ms ?? 0) / 1000},${(h.end_ms ?? 0) / 1000}` : data.signedUrl)
    })
    return () => {
      live = false
    }
  }, [linked, path, bucket, trim, h.start_ms, h.end_ms])

  if (linked && h.video?.url) {
    return (
      <a href={linkAt(h.video.url, h.start_ms ?? 0)} target="_blank" rel="noreferrer" className="card block p-4 text-center" data-clip-link>
        <span className="block font-semibold" style={{ color: 'var(--brand-text)' }}>Open the game&apos;s video at {clock(h.start_ms ?? 0)}</span>
        <span className="block text-sm text-ink-2">The highlight runs to {clock(h.end_ms ?? 0)}.</span>
      </a>
    )
  }
  if (gone) return <p className="card p-4 text-center text-sm text-ink-2" data-clip-gone>The video for this highlight isn&apos;t available to you.</p>
  if (!url) return <div className="aspect-video w-full animate-pulse rounded-xl bg-[var(--surface-2)]" data-skeleton />
  return (
    <video
      ref={ref}
      src={url}
      controls
      playsInline
      autoPlay={autoPlay}
      muted={autoPlay}
      preload="metadata"
      className="aspect-video w-full rounded-xl bg-black"
      data-clip-video
      onTimeUpdate={(e) => {
        // A trim stops at its end (browsers that ignore the #t= end still stop here).
        if (trim && h.end_ms != null && e.currentTarget.currentTime * 1000 >= h.end_ms) {
          e.currentTarget.pause()
          onEnded?.()
        }
      }}
      onEnded={() => onEnded?.()}
    />
  )
}

function Shell({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
      <AppBar title={title ?? 'Highlight'} back="/highlights" />
      <Screen>{children}</Screen>
    </div>
  )
}
