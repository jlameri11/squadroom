'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ask, clockOf, msOf } from '@/lib/ask'
import { CardIcon, Icon, type IconName } from '@/components/icons'

/**
 * The moments of a game on its video (hiro item 22; 0604; switches
 * `match_video` + `video_clips`). Once the coach says where kick-off is in
 * the video, the goals and cards tapped on the day sit on the video's own
 * clock, beside the moments the coach marks by hand. A tap plays from there.
 *
 * "Clip" hands the moment to the highlight maker (People's 0580): the clip
 * is that screen's two times on this same video — nothing is cut or copied
 * here, and there is no second clip store.
 */
type Moment = { source: 'game' | 'mark'; id?: string; kind: string; label?: string; minute?: number | null; at_ms: number; player_id?: string | null; player?: string | null }
type Data = { video_id: string; coach: boolean; kickoff_ms: number | null; second_half_ms: number | null; aligned: boolean; clip_for: { id: string; name: string }[]; moments: Moment[] }

const GAME: Record<string, string> = { kick_off: 'Kick-off', goal_for: 'Goal', goal_against: 'Goal against', half_time: 'Half time', full_time: 'Full time', yellow: 'Yellow card', red: 'Red card' }
const MARK_KINDS: { key: string; label: string }[] = [
  { key: 'moment', label: 'A moment' }, { key: 'goal', label: 'Goal' }, { key: 'assist', label: 'Assist' }, { key: 'save', label: 'Save' }, { key: 'skill', label: 'Skill' }, { key: 'defending', label: 'Defending' },
]
const ICON: Record<string, IconName> = { kick_off: 'kickoff', goal_for: 'ball', goal_against: 'ball', goal: 'ball', half_time: 'pause', full_time: 'whistle', assist: 'assist', save: 'flag', skill: 'star', defending: 'flag', moment: 'flag' }
const line = { borderColor: 'var(--line)' }

/** A link that opens at a time, where the service has a way to say so. */
function linkAt(url: string, ms: number): string | null {
  const s = Math.floor(ms / 1000)
  try {
    const u = new URL(url)
    if (/(^|\.)youtube\.com$|(^|\.)youtu\.be$/.test(u.hostname)) {
      u.searchParams.set('t', `${s}s`)
      return u.toString()
    }
    if (/(^|\.)vimeo\.com$/.test(u.hostname)) return `${url.split('#')[0]}#t=${s}s`
  } catch {
    return null
  }
  return null
}

export function VideoMoments({ videoId, eventId, kind, url }: { videoId: string; eventId: string; kind: 'link' | 'upload'; url: string | null }) {
  const [d, setD] = useState<Data | null | undefined>(undefined)
  const [setting, setSetting] = useState(false)
  const [ko, setKo] = useState('')
  const [h2, setH2] = useState('')
  const [at, setAt] = useState('')
  const [label, setLabel] = useState('')
  const [markKind, setMarkKind] = useState('moment')
  const [clipFor, setClipFor] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    const { data } = await ask<Data>('video_moments', { p_video: videoId })
    setD(data)
  }, [videoId])
  useEffect(() => {
    queueMicrotask(() => void load())
  }, [load])
  if (!d) return null
  if (!d.coach && d.moments.length === 0) return null

  const el = () => document.getElementById(`game-video-${videoId}`) as HTMLVideoElement | null
  const nowMs = () => (kind === 'upload' && el() ? Math.floor(el()!.currentTime * 1000) : null)
  function play(ms: number) {
    const v = el()
    if (!v) return
    v.currentTime = ms / 1000
    void v.play().catch(() => {})
    v.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }
  async function run(fn: string, args: Record<string, unknown>) {
    setBusy(true)
    setError(null)
    const { error } = await ask(fn, args)
    setBusy(false)
    if (error) return setError(error)
    await load()
    return true
  }
  async function saveTimeline() {
    const k = msOf(ko)
    if (k === null) return setError('Kick-off is a time in the video, like 2:30.')
    const ok = await run('set_video_timeline', { p_video: videoId, p_kickoff_ms: k, p_second_half_ms: h2.trim() ? msOf(h2) : null })
    if (ok) setSetting(false)
  }
  async function addMark() {
    const ms = msOf(at)
    if (ms === null) return setError('The time is where it is in the video, like 12:05.')
    const ok = await run('mark_video', { p_video: videoId, p_at_ms: ms, p_label: label, p_kind: markKind })
    if (ok) {
      setAt('')
      setLabel('')
    }
  }
  const who = (m: Moment) => (m.player_id && d.clip_for.some((p) => p.id === m.player_id) ? m.player_id : clipFor || (d.clip_for.length === 1 ? d.clip_for[0].id : ''))

  return (
    <div className="mt-2.5 border-t pt-2.5" style={{ borderColor: 'var(--line-2)' }} data-video-moments={videoId} data-aligned={d.aligned}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs font-semibold text-ink-2">Moments</p>
        {d.coach && !setting && (
          <button type="button" className="tap text-xs underline underline-offset-2 text-ink-3" data-timeline-edit
                  onClick={() => { setKo(d.kickoff_ms != null ? clockOf(d.kickoff_ms) : ''); setH2(d.second_half_ms != null ? clockOf(d.second_half_ms) : ''); setSetting(true) }}>
            {d.kickoff_ms != null ? `Kick-off at ${clockOf(d.kickoff_ms)}` : 'Set where kick-off is'}
          </button>
        )}
      </div>

      {d.coach && !d.aligned && !setting && (
        <p className="mt-1 text-xs text-ink-3" data-timeline-hint>Say where kick-off is in the video and the goals and cards tapped on the day line up with it.</p>
      )}
      {d.coach && setting && (
        <div className="mt-2 grid grid-cols-2 gap-2" data-timeline-form>
          <label className="text-xs text-ink-2">
            Kick-off at
            <input value={ko} onChange={(e) => setKo(e.target.value)} placeholder="2:30" inputMode="numeric" className="mt-0.5 w-full rounded-lg border bg-transparent px-3 py-2 text-base" style={line} data-timeline-kickoff />
          </label>
          <label className="text-xs text-ink-2">
            Second half at (optional)
            <input value={h2} onChange={(e) => setH2(e.target.value)} placeholder="38:10" inputMode="numeric" className="mt-0.5 w-full rounded-lg border bg-transparent px-3 py-2 text-base" style={line} data-timeline-second />
          </label>
          {kind === 'upload' && (
            <button type="button" className="btn btn-quiet col-span-2" onClick={() => { const n = nowMs(); if (n !== null) setKo(clockOf(n)) }} data-timeline-now>Kick-off is where the video is now</button>
          )}
          <button type="button" className="btn" disabled={busy} onClick={() => void saveTimeline()} data-timeline-save>{busy ? 'Saving…' : 'Save'}</button>
          <button type="button" className="btn btn-quiet" onClick={() => setSetting(false)}>Cancel</button>
        </div>
      )}

      {d.clip_for.length > 1 && d.moments.length > 0 && (
        <label className="mt-2 block text-xs text-ink-2">
          Clips are for
          <select value={clipFor} onChange={(e) => setClipFor(e.target.value)} className="mt-0.5 w-full rounded-lg border bg-transparent px-3 py-2 text-base" style={line} data-clip-for>
            <option value="">Choose a player</option>
            {d.clip_for.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      )}

      {d.moments.length > 0 && (
        <ul className="mt-2 grid gap-1" data-moments>
          {d.moments.map((m, i) => {
            const words = m.source === 'game' ? `${GAME[m.kind] ?? m.kind}${m.player && m.kind === 'goal_for' ? ` · ${m.player.split(' ')[0]}` : ''}` : (m.label ?? '')
            const href = kind === 'link' && url ? linkAt(url, m.at_ms) : null
            const p = who(m)
            const mark = m.kind === 'yellow' || m.kind === 'red' ? <CardIcon colour={m.kind} /> : <Icon name={ICON[m.kind] ?? 'flag'} className="text-ink-2" />
            const body = (
              <>
                <span className="w-11 flex-none tabular-nums text-ink-3">{clockOf(m.at_ms)}</span>
                <span className="flex-none">{mark}</span>
                <span className="min-w-0 flex-1 truncate text-left">{words}</span>
              </>
            )
            return (
              <li key={m.id ?? `${m.kind}-${i}`} className="flex items-center gap-2 text-sm" data-moment={m.source} data-moment-kind={m.kind} data-at={m.at_ms}>
                {kind === 'upload' ? (
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-2 py-1.5" onClick={() => play(m.at_ms)} data-moment-play>{body}</button>
                ) : href ? (
                  <a href={href} target="_blank" rel="noopener noreferrer" className="flex min-w-0 flex-1 items-center gap-2 py-1.5" data-moment-open>{body}</a>
                ) : (
                  <span className="flex min-w-0 flex-1 items-center gap-2 py-1.5">{body}</span>
                )}
                {p && m.kind !== 'kick_off' && m.kind !== 'half_time' && m.kind !== 'full_time' && (
                  <Link href={`/highlights/new?player=${p}&game=${eventId}&video=${videoId}&at=${m.at_ms}`} className="tap flex-none text-xs underline underline-offset-2" style={{ color: 'var(--brand-text)' }} data-moment-clip>Clip</Link>
                )}
                {d.coach && m.source === 'mark' && m.id && (
                  <button type="button" className="tap flex-none text-xs underline underline-offset-2 text-ink-3" disabled={busy} onClick={() => void run('unmark_video', { p_video: videoId, p_mark: m.id })} data-moment-remove>Remove</button>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {d.coach && (
        <div className="mt-2.5 grid grid-cols-[5rem_1fr] gap-2" data-mark-form>
          <label className="text-xs text-ink-2">
            At
            <input value={at} onChange={(e) => setAt(e.target.value)} onFocus={() => { const n = nowMs(); if (!at && n) setAt(clockOf(n)) }} placeholder="12:05" inputMode="numeric"
                   className="mt-0.5 w-full rounded-lg border bg-transparent px-2 py-2 text-base" style={line} data-mark-at />
          </label>
          <label className="text-xs text-ink-2">
            What happened
            <input value={label} onChange={(e) => setLabel(e.target.value.slice(0, 80))} placeholder="Great save from the corner" className="mt-0.5 w-full rounded-lg border bg-transparent px-3 py-2 text-base" style={line} data-mark-label />
          </label>
          <select value={markKind} onChange={(e) => setMarkKind(e.target.value)} aria-label="Kind of moment" className="col-span-2 w-full rounded-lg border bg-transparent px-3 py-2 text-base" style={line} data-mark-kind>
            {MARK_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
          </select>
          <button type="button" className="btn btn-quiet col-span-2" disabled={busy || !at.trim() || !label.trim()} onClick={() => void addMark()} data-mark-save>{busy ? 'Saving…' : 'Mark this moment'}</button>
        </div>
      )}
      {error && <p className="mt-2 text-sm" role="alert" style={{ color: 'var(--no)' }} data-moments-error>{error}</p>}
    </div>
  )
}
