'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { AppBar, Screen } from '@/components/app-shell'
import { useScreen, invalidateScreen } from '@/lib/hooks/use-screen'
import { partyWords, type HostBooking, type HostView } from '@/lib/events'
import { plainRefusal } from '@/lib/offline/outbox'
import { sendOrQueue, useQueued } from '@/lib/offline/use-outbox'

type Tick = { adults: number; kids: number }

/**
 * The door (0562): everyone going, by name, with one tick each — or their
 * ticket's QR, read by this phone's camera where the browser can.
 *
 * WITH NO SIGNAL. The list is the host's view through the screen cache, so
 * a phone that opened this page once has it on disk and opens it again in
 * a hall with no reception. A tick goes through `sendOrQueue`: sent if it
 * can be, kept on the phone if not and sent later by the outbox, which also
 * says so in its bar. What is ticked is read from the database's last
 * answer, then this phone's kept ticks, then the taps since — so a reload
 * mid-queue shows every tick. The tick itself is idempotent in the
 * database: sent twice, it is one arrival.
 *
 * THE QR, HONESTLY. Reading a QR in the page needs the browser's
 * BarcodeDetector, which Chrome on Android has and Safari on iPhone does
 * not (Dec 2026). Where it is missing the button is not drawn and names are
 * the way in — always available, online or not. No scanning library is
 * shipped: nothing here costs money or sends a picture anywhere.
 */
export function CheckIn({ eventId }: { eventId: string }) {
  const [tickKey, setTickKey] = useState(0)
  const { data: host, failed } = useScreen<HostView>('club_event_host', { p_event: eventId }, { revalidateKey: tickKey })
  const queued = useQueued()
  const [local, setLocal] = useState<Record<string, Tick>>({})
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [scanning, setScanning] = useState(false)
  const [found, setFound] = useState<string | null>(null)

  // This phone's kept ticks for this event, newest winning.
  const kept = useMemo(() => {
    const out: Record<string, Tick> = {}
    for (const q of queued) {
      const w = q.write
      if (w.kind !== 'rpc' || w.fn !== 'check_in_club_event' || w.args.p_event !== eventId || typeof w.args.p_booking !== 'string') continue
      out[w.args.p_booking] = { adults: Number(w.args.p_adults ?? 0), kids: Number(w.args.p_kids ?? 0) }
    }
    return out
  }, [queued, eventId])

  const going = useMemo(() => (host?.bookings ?? []).filter((b) => b.status === 'going'), [host])
  const arrivedOf = (b: HostBooking): Tick => local[b.id] ?? kept[b.id] ?? { adults: b.arrived_adults, kids: b.arrived_kids }
  const total = going.reduce((n, b) => n + b.adults + b.kids, 0)
  const inNow = going.reduce((n, b) => n + arrivedOf(b).adults + arrivedOf(b).kids, 0)
  const waiting = Object.keys(kept).length

  async function tick(b: HostBooking, to: Tick) {
    setError(null)
    setLocal((l) => ({ ...l, [b.id]: to }))
    const outcome = await sendOrQueue({ kind: 'rpc', fn: 'check_in_club_event', args: { p_event: eventId, p_booking: b.id, p_code: null, p_adults: to.adults, p_kids: to.kids } })
    if (outcome.status === 'refused') {
      setLocal((l) => {
        const next = { ...l }
        delete next[b.id]
        return next
      })
      return setError(`${b.name}: ${plainRefusal(outcome.error)}`)
    }
    if (outcome.status === 'sent') {
      invalidateScreen('club_event_host')
      setTickKey((n) => n + 1)
    }
  }

  function onCode(code: string) {
    const b = going.find((x) => x.check_code === code.trim())
    setScanning(false)
    if (!b) return setError("That ticket isn't for this event, or they are not on the Going list.")
    setFound(b.id)
    const now = arrivedOf(b)
    if (now.adults + now.kids === 0) void tick(b, { adults: b.adults, kids: b.kids })
    document.querySelector(`[data-door-row="${b.id}"]`)?.scrollIntoView({ block: 'center' })
  }

  if (failed && !host) return <Shell eventId={eventId}><p className="p-6 text-center text-sm text-ink-2">Couldn&apos;t load the list. Open this page once with signal and it is kept for the door.</p></Shell>
  if (!host) return <Shell eventId={eventId}><p className="p-6 text-center text-sm text-ink-3" data-skeleton>Loading…</p></Shell>

  const q = query.trim().toLowerCase()
  const shown = q ? going.filter((b) => b.name.toLowerCase().includes(q)) : going
  const canScan = typeof window !== 'undefined' && 'BarcodeDetector' in window && Boolean(navigator.mediaDevices?.getUserMedia)

  return (
    <Shell eventId={eventId} title={host.event.title}>
      <div className="stack px-3.5 pb-8 pt-3" data-check-in>
        <div className="card flex items-center gap-3 p-3.5" data-door-count>
          <p className="display text-[1.75rem] leading-none tabular-nums">{inNow}</p>
          <p className="min-w-0 flex-1 text-sm text-ink-2">
            of {total} in
            {waiting > 0 && <span className="block text-xs" data-door-kept>{waiting} kept on this phone until there is signal</span>}
          </p>
          {canScan && (
            <button onClick={() => setScanning(true)} className="flex-none rounded-xl px-3.5 py-2.5 text-sm font-semibold text-brand-ink" style={{ background: 'var(--brand)' }} data-door-scan>
              Scan a ticket
            </button>
          )}
        </div>

        <label>
          <span className="sr-only">Find a name</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a name" autoComplete="off" className="w-full rounded-xl border px-4 py-3 text-base" style={{ borderColor: 'var(--line)', background: 'var(--surface)' }} data-door-search />
        </label>
        {error && <p className="text-sm" style={{ color: 'var(--no)' }} role="alert" data-door-error>{error}</p>}

        {going.length === 0 ? (
          <p className="px-0.5 text-sm text-ink-3">Nobody has said they are going yet.</p>
        ) : (
          <div className="card overflow-hidden">
            {shown.map((b) => {
              const a = arrivedOf(b)
              const all = a.adults === b.adults && a.kids === b.kids
              const some = a.adults + a.kids > 0
              return (
                <div key={b.id} className="row min-h-[3.5rem] px-3.5 py-2" style={found === b.id ? { background: 'var(--yes-bg)' } : undefined} data-door-row={b.id} data-door-in={some ? (all ? 'all' : 'some') : 'no'}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.9375rem] font-medium">{b.name}</span>
                    <span className="block truncate text-xs text-ink-3">
                      {partyWords(b.adults, b.kids)}
                      {some && !all ? ` · ${a.adults + a.kids} in so far` : ''}
                      {b.pay_status === 'due' ? ' · not paid yet' : ''}
                      {kept[b.id] ? ' · kept on this phone' : ''}
                    </span>
                  </span>
                  {some && !all && (
                    <button onClick={() => void tick(b, { adults: b.adults, kids: b.kids })} className="tap flex-none text-xs underline underline-offset-4 text-ink-2">
                      All in
                    </button>
                  )}
                  <button
                    onClick={() => void tick(b, some ? { adults: 0, kids: 0 } : { adults: b.adults, kids: b.kids })}
                    aria-pressed={some}
                    aria-label={some ? `${b.name} is in. Tap to undo` : `Check ${b.name} in`}
                    className="grid h-11 min-w-[4.25rem] flex-none place-items-center rounded-xl border px-3 text-sm font-semibold"
                    style={some ? { background: 'var(--yes)', color: 'var(--yes-ink)', borderColor: 'var(--yes)' } : { borderColor: 'var(--line)' }}
                    data-door-tick
                  >
                    {some ? 'In ✓' : 'In'}
                  </button>
                </div>
              )
            })}
          </div>
        )}
        <p className="text-center text-xs text-ink-3">Ticks are kept on this phone when there is no signal and sent when it is back.</p>
      </div>
      {scanning && <Scanner onCode={onCode} onClose={() => setScanning(false)} />}
    </Shell>
  )
}

function Shell({ eventId, title, children }: { eventId: string; title?: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
      <AppBar title="Check-in" meta={title} back={`/calendar/events/${eventId}?tab=host`} />
      <Screen>{children}</Screen>
    </div>
  )
}

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> }

/** The phone's camera reading a ticket's QR, in the page. The picture never leaves the phone. */
function Scanner({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [denied, setDenied] = useState(false)
  useEffect(() => {
    let live = true
    let stream: MediaStream | null = null
    let timer: ReturnType<typeof setInterval> | null = null
    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        if (!live || !video.current) return
        video.current.srcObject = stream
        await video.current.play()
        const Ctor = (window as unknown as { BarcodeDetector: new (o: { formats: string[] }) => Detector }).BarcodeDetector
        const detector = new Ctor({ formats: ['qr_code'] })
        timer = setInterval(async () => {
          if (!video.current) return
          const hits = await detector.detect(video.current).catch(() => [])
          if (live && hits[0]?.rawValue) onCode(hits[0].rawValue)
        }, 350)
      } catch {
        if (live) setDenied(true)
      }
    })()
    return () => {
      live = false
      if (timer) clearInterval(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [onCode])
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 p-5" style={{ background: 'var(--bar)', color: 'var(--bar-ink)' }} role="dialog" aria-modal="true" aria-label="Scan a ticket" data-door-scanner>
      {denied ? (
        <p className="text-center text-sm">The camera isn&apos;t available here. Find them by name instead.</p>
      ) : (
        <video ref={video} playsInline muted className="aspect-square w-full max-w-xs rounded-2xl object-cover" />
      )}
      <button onClick={onClose} className="rounded-xl border px-5 py-3 font-semibold" style={{ borderColor: 'color-mix(in srgb, var(--bar-ink) 40%, transparent)', color: 'var(--bar-ink)' }}>
        Close
      </button>
    </div>
  )
}
