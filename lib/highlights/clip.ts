/**
 * A clip from the phone, before it is uploaded (0580). No imports.
 *
 * Three jobs, all in the browser, because no server here decodes video
 * (that is a paid service, and the rule is no money):
 *   1. measure how long it is — the <video> element reads the file's own
 *      metadata, nothing is played;
 *   2. refuse more than sixty seconds, in words, before a byte is sent;
 *   3. make it smaller where the browser can.
 *
 * COMPRESSION, HONESTLY. There is no encoder a web page can call directly
 * on every phone. What works without a service is to PLAY the clip into a
 * canvas at 720p and record that with MediaRecorder at about 1.5 Mbit/s:
 * a 60-second clip becomes roughly 11 MB, whatever it was (a phone's own
 * 60 seconds is 60–130 MB at 1080p, 350 MB at 4K). The costs: it takes as
 * long as the clip is, the result has NO SOUND (a canvas has none; for a
 * child's clip from a sideline that is a kindness), and it needs
 * MediaRecorder and canvas.captureStream — Chrome on Android and desktop,
 * Safari 14.1 and later on iPhone. Where they are missing, or recording
 * fails, a clip already under the cap is sent as it is and a bigger one is
 * refused with a sentence saying to trim it in Photos first.
 */
export const MAX_CLIP_MS = 60_000
export const MAX_CLIP_BYTES = 30 * 1024 * 1024
/** Under this, a clip is sent as it is: recompressing a small file only costs the family time. */
export const COMPRESS_OVER_BYTES = 8 * 1024 * 1024

export const KINDS = [
  ['goal', 'Goal'],
  ['assist', 'Assist'],
  ['save', 'Save'],
  ['skill', 'Skill'],
  ['defending', 'Defending'],
] as const
export type HighlightKind = (typeof KINDS)[number][0]
export const kindWord = (k: string) => KINDS.find(([key]) => key === k)?.[1] ?? k

export const REACTIONS = [
  ['well_done', 'Well done'],
  ['great_technique', 'Great technique'],
  ['keep_working', 'Keep working on this'],
] as const
export const reactionWord = (r: string | null) => REACTIONS.find(([key]) => key === r)?.[1] ?? null

/** 83000 → "1:23". */
export function clock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** A linked video opened at the start of the highlight, where the site understands a start time. */
export function linkAt(url: string, startMs: number): string {
  const s = Math.floor(startMs / 1000)
  try {
    const u = new URL(url)
    if (/(^|\.)youtube\.com$|(^|\.)youtu\.be$|(^|\.)vimeo\.com$/.test(u.hostname)) {
      if (u.hostname.includes('vimeo')) u.hash = `t=${s}s`
      else u.searchParams.set('t', `${s}s`)
      return u.toString()
    }
  } catch {
    // Not an address we can add to: open it as it is.
  }
  return url
}

/** How long a video file is, from its own metadata. Null when the browser cannot read it. */
export function clipDurationMs(file: Blob): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const v = document.createElement('video')
    const done = (ms: number | null) => {
      URL.revokeObjectURL(url)
      resolve(ms)
    }
    v.preload = 'metadata'
    v.muted = true
    v.onloadedmetadata = () => {
      // A MediaRecorder file can say Infinity until it is seeked to its end.
      if (Number.isFinite(v.duration)) return done(Math.round(v.duration * 1000))
      v.ontimeupdate = () => {
        v.ontimeupdate = null
        done(Number.isFinite(v.duration) ? Math.round(v.duration * 1000) : null)
      }
      v.currentTime = 1e7
    }
    v.onerror = () => done(null)
    setTimeout(() => done(null), 15_000)
    v.src = url
  })
}

export function canCompress(): boolean {
  return typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype
}

export type Compressed = { blob: Blob; type: string; from: number; to: number }

/**
 * Play the clip into a 720p canvas and record it. Resolves null when the
 * browser cannot, so the caller falls back to the file as it is.
 */
export async function compressClip(file: Blob, onProgress?: (fraction: number) => void): Promise<Compressed | null> {
  if (!canCompress()) return null
  const type = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find((t) => MediaRecorder.isTypeSupported(t))
  if (!type) return null
  const url = URL.createObjectURL(file)
  const v = document.createElement('video')
  v.muted = true
  v.playsInline = true
  v.src = url
  try {
    await new Promise<void>((ok, no) => {
      v.onloadedmetadata = () => ok()
      v.onerror = () => no(new Error('unreadable'))
    })
    const scale = Math.min(1, 720 / Math.max(1, Math.min(v.videoWidth, v.videoHeight)))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(2, Math.round((v.videoWidth * scale) / 2) * 2)
    canvas.height = Math.max(2, Math.round((v.videoHeight * scale) / 2) * 2)
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    const stream = (canvas as HTMLCanvasElement & { captureStream: (fps?: number) => MediaStream }).captureStream(30)
    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 1_500_000 })
    const chunks: Blob[] = []
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
    const finished = new Promise<void>((ok) => { recorder.onstop = () => ok() })
    let raf = 0
    const draw = () => {
      ctx.drawImage(v, 0, 0, canvas.width, canvas.height)
      if (Number.isFinite(v.duration) && v.duration > 0) onProgress?.(Math.min(1, v.currentTime / v.duration))
      if (!v.ended && !v.paused) raf = requestAnimationFrame(draw)
    }
    recorder.start(500)
    await v.play()
    draw()
    await new Promise<void>((ok) => { v.onended = () => ok() })
    cancelAnimationFrame(raf)
    recorder.stop()
    await finished
    const blob = new Blob(chunks, { type: type.split(';')[0] })
    if (blob.size === 0) return null
    return { blob, type: type.split(';')[0], from: file.size, to: blob.size }
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}
