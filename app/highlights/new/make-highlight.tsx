'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { AppBar, Screen } from '@/components/app-shell'
import { ScreenSkeleton } from '@/components/screen-skeleton'
import { invalidateScreen } from '@/lib/hooks/use-screen'
import { COMPRESS_OVER_BYTES, KINDS, MAX_CLIP_BYTES, MAX_CLIP_MS, clipDurationMs, clock, compressClip, type HighlightKind } from '@/lib/highlights/clip'
import { createClient } from '@/lib/supabase/client'
import { gameDayShort } from '@/lib/time'

type Video = { id: string; kind: 'link' | 'upload'; url: string | null; storage_path: string | null; title: string | null }
type Game = { id: string; title: string; starts_at: string; videos: Video[] }
type Sources = { player: { id: string; first_name: string; academy_id: string }; games: Game[] } | null

const FIELD = 'mt-1 w-full rounded-xl border px-3.5 py-3 text-base'
const fieldStyle = { borderColor: 'var(--line)', background: 'var(--surface)', color: 'var(--ink)' } as const
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`

/**
 * Make a highlight (0580), two ways.
 *
 * FROM THE GAME'S VIDEO: pick the game, play to the moment, "Starts here",
 * play on, "Ends here". Nothing is cut or copied — the highlight is the two
 * times, and the game's own file is played between them. For a video that
 * is a link (YouTube, Veo) the times are typed, and the link opens at the
 * start.
 *
 * A CLIP FROM THE PHONE: the browser reads how long it is and refuses more
 * than sixty seconds before anything is sent; a big clip is made smaller on
 * the phone where the browser can (lib/highlights/clip.ts says exactly how,
 * and what it costs); then it goes to the club's private bucket.
 *
 * Then the tags: the game, the minute, what it is, a short note. Who sees
 * it is said on the screen before saving, because it is a child's video.
 */
export function MakeHighlight() {
  const router = useRouter()
  const params = useSearchParams()
  const playerId = params.get('player') ?? ''
  // hiro 22: arriving from a moment on a game's video ("Clip"), the game, the video and the start are already chosen.
  const from = { game: params.get('game') ?? '', video: params.get('video') ?? '', at: /^\d+$/.test(params.get('at') ?? '') ? Number(params.get('at')) : null }
  const [sources, setSources] = useState<Sources | undefined>(undefined)
  const [way, setWay] = useState<'trim' | 'upload'>('upload')
  const [gameId, setGameId] = useState(from.game)
  const [videoId, setVideoId] = useState(from.video)
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [start, setStart] = useState<number | null>(from.at)
  const [end, setEnd] = useState<number | null>(null)
  const [startText, setStartText] = useState(from.at != null ? clock(from.at) : '')
  const [endText, setEndText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [length, setLength] = useState<number | null>(null)
  const [kind, setKind] = useState<HighlightKind | null>(null)
  const [minute, setMinute] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const player = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    let live = true
    void createClient().rpc('highlight_sources' as never, { p_player: playerId } as never).then(({ data }) => {
      if (!live) return
      const s = (data as unknown as Sources) ?? null
      setSources(s)
      // Start on the way that can work: trimming needs a game with a video.
      if (s?.games.some((g) => g.videos.length > 0)) setWay('trim')
    })
    return () => {
      live = false
    }
  }, [playerId])

  const game = sources?.games.find((g) => g.id === gameId) ?? null
  const video = game?.videos.find((v) => v.id === videoId) ?? game?.videos[0] ?? null
  useEffect(() => {
    let live = true
    ;(async () => {
      if (way !== 'trim' || !video || video.kind !== 'upload' || !video.storage_path) return setVideoUrl(null)
      const { data } = await createClient().storage.from('match-videos').createSignedUrl(video.storage_path, 3600)
      if (live) setVideoUrl(data?.signedUrl ?? null)
    })()
    return () => {
      live = false
    }
  }, [way, video])

  if (sources === undefined) return <ScreenSkeleton />
  if (sources === null) {
    return (
      <Shell>
        <p className="p-6 text-center text-sm text-ink-2" data-make-refused>You can&apos;t add a highlight for that player. Highlights are made by a player of 13 or over, their parents, or their coach, where the club has Match video.</p>
      </Shell>
    )
  }
  const name = sources.player.first_name
  const withVideo = sources.games.filter((g) => g.videos.length > 0)
  const isLink = video?.kind === 'link'
  const parse = (t: string) => {
    const m = t.trim().match(/^(?:(\d{1,3}):)?(\d{1,2})$/)
    return m ? (Number(m[1] ?? 0) * 60 + Number(m[2])) * 1000 : null
  }
  const s = isLink ? parse(startText) : start
  const e = isLink ? parse(endText) : end
  const trimLength = s != null && e != null ? e - s : null
  const trimProblem = trimLength == null ? null : trimLength <= 0 ? 'The end is before the start.' : trimLength > MAX_CLIP_MS ? `That's ${clock(trimLength)}. A highlight is 60 seconds at most.` : null

  async function choose(f: File | null) {
    setError(null)
    setFile(null)
    setLength(null)
    if (!f) return
    if (!/^video\//.test(f.type)) return setError('That isn’t a video.')
    setBusy('Reading the clip…')
    const ms = await clipDurationMs(f)
    setBusy(null)
    if (ms == null) return setError('We couldn’t read that clip. Try another, or record it again.')
    if (ms > MAX_CLIP_MS) return setError(`That clip is ${clock(ms)} long. A highlight is 60 seconds at most: trim it in your phone’s Photos first.`)
    setLength(ms)
    setFile(f)
  }

  async function save() {
    if (!kind) return setError('Say what it is: a goal, an assist, a save, skill or defending.')
    setError(null)
    const supabase = createClient()
    const tags = { kind, minute: minute.trim(), note: note.trim() }
    let data: Record<string, unknown>
    let uploaded: string | null = null

    if (way === 'trim') {
      if (!video || s == null || e == null) return setError('Choose where the highlight starts and ends.')
      if (trimProblem) return setError(trimProblem)
      data = { source: 'trim', video_id: video.id, start_ms: s, end_ms: e, ...tags }
    } else {
      if (!file || length == null) return setError('Choose a clip first.')
      let blob: Blob = file
      let type = file.type
      if (file.size > COMPRESS_OVER_BYTES) {
        setBusy('Making it smaller… 0%')
        const small = await compressClip(file, (f) => setBusy(`Making it smaller… ${Math.round(f * 100)}%`))
        if (small && small.to < file.size) {
          blob = small.blob
          type = small.type
        }
      }
      if (blob.size > MAX_CLIP_BYTES) {
        setBusy(null)
        return setError(`That clip is ${mb(blob.size)} and couldn’t be made smaller on this phone. 30 MB at most: record it at a lower quality, or trim it shorter.`)
      }
      setBusy('Uploading…')
      const ext = type.includes('webm') ? 'webm' : type.includes('quicktime') ? 'mov' : 'mp4'
      uploaded = `${sources!.player.academy_id}/${sources!.player.id}/${crypto.randomUUID()}.${ext}`
      const up = await supabase.storage.from('player-highlights').upload(uploaded, blob, { contentType: type.split(';')[0], upsert: false })
      if (up.error) {
        setBusy(null)
        return setError(/exceeded|too large|size/i.test(up.error.message) ? 'That clip is too big. 30 MB at most.' : 'The clip didn’t upload. Check your signal and try again.')
      }
      data = { source: 'upload', storage_path: uploaded, duration_ms: length, event_id: gameId || '', ...tags }
    }

    setBusy('Saving…')
    const { data: id, error } = await supabase.rpc('make_highlight' as never, { p_player: sources!.player.id, p_data: data } as never)
    if (error || !id) {
      // The file is not left behind when its highlight was refused.
      if (uploaded) await supabase.storage.from('player-highlights').remove([uploaded])
      setBusy(null)
      return setError(error && /^[A-Z]/.test(error.message) && !/violates|permission denied for|function /.test(error.message) ? error.message : 'That didn’t save. Try again.')
    }
    invalidateScreen('my_highlights')
    invalidateScreen('highlights_to_review')
    router.replace(`/highlights/${id as unknown as string}?made=1`)
  }

  return (
    <Shell>
      <div className="stack px-3.5 pb-8 pt-4" data-make-highlight-form>
        <div className="flex gap-1" role="tablist">
          {([['trim', 'From the game’s video'], ['upload', 'Upload a clip']] as const).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={way === k} onClick={() => { setWay(k); setError(null) }} className="flex-1 rounded-xl px-3 py-2 text-sm font-semibold" style={way === k ? { background: 'var(--surface-2)', color: 'var(--ink)' } : { color: 'var(--ink-3)' }} data-way={k}>
              {label}
            </button>
          ))}
        </div>

        {way === 'trim' ? (
          withVideo.length === 0 ? (
            <p className="card p-4 text-sm text-ink-2" data-no-videos>None of {name}&apos;s recent games has a video yet. The coach adds one on the game&apos;s page. You can upload a clip instead.</p>
          ) : (
            <>
              <label className="block">
                <span className="text-sm font-semibold">Which game</span>
                <select value={gameId} onChange={(ev) => { setGameId(ev.target.value); setVideoId(''); setStart(null); setEnd(null) }} className={FIELD} style={fieldStyle} data-trim-game>
                  <option value="">Choose a game</option>
                  {withVideo.map((g) => <option key={g.id} value={g.id}>{g.title} · {gameDayShort(g.starts_at)}</option>)}
                </select>
              </label>
              {game && game.videos.length > 1 && (
                <label className="block">
                  <span className="text-sm font-semibold">Which video</span>
                  <select value={video?.id ?? ''} onChange={(ev) => setVideoId(ev.target.value)} className={FIELD} style={fieldStyle}>
                    {game.videos.map((v, i) => <option key={v.id} value={v.id}>{v.title || `Video ${i + 1}`}</option>)}
                  </select>
                </label>
              )}
              {video && !isLink && (
                <div data-trim-player>
                  {videoUrl ? (
                    <video ref={player} src={videoUrl} controls playsInline preload="metadata" className="aspect-video w-full rounded-xl bg-black" />
                  ) : (
                    <div className="aspect-video w-full animate-pulse rounded-xl bg-[var(--surface-2)]" />
                  )}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button onClick={() => setStart(Math.round((player.current?.currentTime ?? 0) * 1000))} className="min-w-fit flex-1 rounded-xl border px-3 py-2.5 text-sm font-semibold" style={{ borderColor: 'var(--line)' }} data-trim-start>
                      Starts here{start != null ? ` · ${clock(start)}` : ''}
                    </button>
                    <button onClick={() => setEnd(Math.round((player.current?.currentTime ?? 0) * 1000))} className="min-w-fit flex-1 rounded-xl border px-3 py-2.5 text-sm font-semibold" style={{ borderColor: 'var(--line)' }} data-trim-end>
                      Ends here{end != null ? ` · ${clock(end)}` : ''}
                    </button>
                  </div>
                </div>
              )}
              {video && isLink && (
                <div data-trim-link>
                  <p className="text-sm text-ink-2">This game&apos;s video is a link. Type the times from it: the highlight opens the link at the start.</p>
                  <div className="mt-2 flex gap-2">
                    <label className="flex-1">
                      <span className="text-sm font-semibold">Starts at</span>
                      <input value={startText} onChange={(ev) => setStartText(ev.target.value)} placeholder="12:30" inputMode="numeric" className={FIELD} style={fieldStyle} data-trim-start-text />
                    </label>
                    <label className="flex-1">
                      <span className="text-sm font-semibold">Ends at</span>
                      <input value={endText} onChange={(ev) => setEndText(ev.target.value)} placeholder="12:50" inputMode="numeric" className={FIELD} style={fieldStyle} data-trim-end-text />
                    </label>
                  </div>
                </div>
              )}
              {trimLength != null && (
                <p className="text-sm" style={{ color: trimProblem ? 'var(--no)' : 'var(--ink-2)' }} data-trim-length>
                  {trimProblem ?? `${clock(trimLength)} long.`}
                </p>
              )}
            </>
          )
        ) : (
          <>
            <label className="block">
              <span className="text-sm font-semibold">The clip <span className="font-normal text-ink-3">(60 seconds at most)</span></span>
              <input type="file" accept="video/mp4,video/quicktime,video/webm,video/*" onChange={(ev) => void choose(ev.target.files?.[0] ?? null)} className="mt-1 block w-full text-sm" data-clip-file />
            </label>
            {file && length != null && (
              <p className="text-sm text-ink-2" data-clip-facts>
                {clock(length)} long, {mb(file.size)}.{file.size > COMPRESS_OVER_BYTES ? ' It will be made smaller on your phone before it is sent; that takes about as long as the clip, and the result has no sound.' : ''}
              </p>
            )}
            {sources.games.length > 0 && (
              <label className="block">
                <span className="text-sm font-semibold">Which game <span className="font-normal text-ink-3">(optional)</span></span>
                <select value={gameId} onChange={(ev) => setGameId(ev.target.value)} className={FIELD} style={fieldStyle} data-clip-game>
                  <option value="">Not a game</option>
                  {sources.games.map((g) => <option key={g.id} value={g.id}>{g.title} · {gameDayShort(g.starts_at)}</option>)}
                </select>
              </label>
            )}
          </>
        )}

        <fieldset>
          <legend className="text-sm font-semibold">What is it</legend>
          <div className="mt-1.5 flex flex-wrap gap-2" data-kinds>
            {KINDS.map(([k, label]) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className="min-w-fit rounded-full border px-3.5 py-2 text-sm font-semibold" style={kind === k ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : { borderColor: 'var(--line)', background: 'var(--surface)', color: 'var(--ink-2)' }} data-kind={k}>
                {label}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <label className="w-24 flex-none">
            <span className="text-sm font-semibold">Minute</span>
            <input value={minute} onChange={(ev) => setMinute(ev.target.value.replace(/\D/g, '').slice(0, 3))} inputMode="numeric" placeholder="23" className={FIELD} style={fieldStyle} data-minute />
          </label>
          <label className="min-w-[10rem] flex-1">
            <span className="text-sm font-semibold">A short note</span>
            <input value={note} onChange={(ev) => setNote(ev.target.value)} maxLength={280} placeholder="Left foot, from the edge of the box" className={FIELD} style={fieldStyle} data-note />
          </label>
        </div>

        <p className="rounded-xl px-3.5 py-3 text-sm" style={{ background: 'var(--surface-2)' }} data-who-sees>
          <b>Who sees it:</b> {name}, their parents and the team&apos;s coaches. Nobody else, unless a coach shares it with the team. It is never public. A coach can hide or remove it, and you can remove it at any time.
        </p>

        {error && <p className="text-sm" style={{ color: 'var(--no)' }} role="alert" data-make-error>{error}</p>}
        <button onClick={() => void save()} disabled={Boolean(busy)} className="w-full rounded-xl px-4 py-3.5 text-base font-semibold text-brand-ink disabled:opacity-60" style={{ background: 'var(--brand)' }} data-make-save>
          {busy ?? 'Save the highlight'}
        </button>
      </div>
    </Shell>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
      <AppBar title="Make a highlight" back="/highlights" />
      <Screen>{children}</Screen>
    </div>
  )
}
