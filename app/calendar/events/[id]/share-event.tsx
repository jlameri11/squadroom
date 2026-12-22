'use client'

import { useEffect, useState } from 'react'
import { eventLink, eventShareText, type ClubEvent } from '@/lib/events'
import { gameDayShort, kickOff } from '@/lib/time'

/**
 * Share an event: the link, the ready-to-send text and a QR (0563). The
 * link is /e/<id>: a public event opens for anyone; any other asks the
 * reader to sign in and shows it only to the people it is for, so sharing a
 * team's barbecue into the wrong group gives nothing away. The text names
 * the event and never a person.
 */
export function ShareEvent({ event: e }: { event: Pick<ClubEvent, 'id' | 'title' | 'starts_at' | 'venue' | 'public' | 'org'> }) {
  const [copied, setCopied] = useState<'link' | 'text' | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [showQr, setShowQr] = useState(false)
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  const link = eventLink(origin, e.id)
  const text = eventShareText({ title: e.title, when: `${gameDayShort(e.starts_at, e.org.timezone)} ${kickOff(e.starts_at, e.org.timezone)}`, venue: e.venue, link })

  useEffect(() => {
    if (!showQr || qr) return
    let live = true
    void import('qrcode').then(async (m) => {
      const out = await m.toString(link, { type: 'svg', margin: 1, width: 220 })
      if (live) setQr(out)
    })
    return () => {
      live = false
    }
  }, [showQr, qr, link])

  async function copy(what: 'link' | 'text') {
    await navigator.clipboard.writeText(what === 'link' ? link : text).catch(() => {})
    setCopied(what)
    setTimeout(() => setCopied(null), 1800)
  }
  async function share() {
    if (typeof navigator !== 'undefined' && 'share' in navigator) {
      await navigator.share({ title: e.title, text, url: link }).catch(() => {})
    } else void copy('text')
  }

  return (
    <section className="card p-3.5" data-share-event>
      <h2 className="eyebrow mb-1.5">Share</h2>
      <p className="text-sm text-ink-2" data-share-text>{text}</p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        <button onClick={() => void share()} className="min-w-fit flex-1 rounded-xl px-3 py-2.5 text-sm font-semibold text-brand-ink" style={{ background: 'var(--brand)' }} data-share-send>
          {copied === 'text' ? 'Copied' : 'Share'}
        </button>
        <button onClick={() => void copy('link')} className="min-w-fit rounded-xl border px-3 py-2.5 text-sm font-semibold" style={{ borderColor: 'var(--line)' }} data-share-link>
          {copied === 'link' ? 'Copied' : 'Copy link'}
        </button>
        <button onClick={() => setShowQr((v) => !v)} className="min-w-fit rounded-xl border px-3 py-2.5 text-sm font-semibold" style={{ borderColor: 'var(--line)' }} data-share-qr>
          {showQr ? 'Hide QR' : 'QR code'}
        </button>
      </div>
      {showQr && (
        <div className="mt-3 flex flex-col items-center gap-1.5">
          <div style={{ background: '#ffffff', borderRadius: 10, padding: 8, minHeight: 236, minWidth: 236 }} dangerouslySetInnerHTML={{ __html: qr ?? '' }} data-share-qr-image />
          <p className="text-center text-xs text-ink-3">{e.public ? 'Anyone who scans it can read the event and answer.' : 'Only the people invited can open it.'}</p>
        </div>
      )}
    </section>
  )
}
