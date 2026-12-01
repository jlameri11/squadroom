'use client'

import { useState } from 'react'
import QRCode from 'qrcode'
import { Sheet } from '@/components/sheet'
import { divisionLink, shareText } from '@/lib/share/tournament-link'
import { tournamentWords, type SavedDivision } from './lib'

type Sharing = { title: string; text: string; link: string }

/**
 * The links, shown only once the tournament is published (Joey, 1 Dec 2026:
 * "No link goes out before the draw exists"): each division's link, and for
 * each team the text ready to send — "[Team] is in the U10s, Group A
 * at [Tournament], [date]. Tap to see your games and add your team: [link]"
 * (lib/share/tournament-link.ts, the one shape the public page reads).
 * Copy, Share (the phone's own sheet where there is one, else WhatsApp, a
 * text or an email) and a QR code drawn here — nothing is asked of a server.
 */
export function ShareCards({ name, when, slug, divisions }: { name: string; when: string; slug: string; divisions: SavedDivision[] }) {
  const [open, setOpen] = useState<string>(divisions[0]?.name ?? '')
  const [sharing, setSharing] = useState<Sharing | null>(null)
  const [qr, setQr] = useState<{ title: string; svg: string } | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  const tournament = tournamentWords(name, when)

  async function copy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      // No clipboard (an old phone, a page that is not secure): the text is on screen to select.
    }
    setCopied(key)
    setTimeout(() => setCopied((c) => (c === key ? null : c)), 1800)
  }

  async function share(s: Sharing) {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: s.title, text: s.text })
        return
      } catch (e) {
        // Closed without sending: nothing to do. Anything else falls through to the three links.
        if ((e as Error)?.name === 'AbortError') return
      }
    }
    setSharing(s)
  }

  async function showQr(title: string, link: string) {
    const svg = await QRCode.toString(link, { type: 'svg', margin: 1, width: 240, color: { dark: '#101012', light: '#ffffff' } })
    setQr({ title, svg })
  }

  return (
    <div className="stack grid-cols-1" data-share-cards>
      {divisions.map((d) => {
        const link = divisionLink(origin, slug, d.name)
        const all = shareText({ division: d.name, tournament, date: when, link })
        const isOpen = open === d.name
        return (
          <section key={d.name} className="card min-w-0 p-3.5" data-share-division={d.name}>
            <button type="button" onClick={() => setOpen(isOpen ? '' : d.name)} aria-expanded={isOpen} className="flex min-h-12 w-full items-center justify-between gap-2 text-left">
              <span className="text-lg font-semibold">{d.name}</span>
              <span className="text-sm text-ink-3">{d.entries.length} teams {isOpen ? '▾' : '▸'}</span>
            </button>
            <p className="mt-1 truncate rounded-lg px-2.5 py-2 font-mono text-xs" style={{ background: 'var(--surface-2)' }} data-division-link>{link}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <ShareButton primary onClick={() => copy(`d:${d.name}`, all)} label={copied === `d:${d.name}` ? 'Copied' : 'Copy'} data-copy-division />
              <ShareButton onClick={() => share({ title: `${tournament} — ${d.name}`, text: all, link })} label="Share" />
              <ShareButton onClick={() => showQr(d.name, link)} label="QR code" data-qr />
            </div>

            {isOpen && (
              <ul className="mt-3">
                {d.entries.map((e) => {
                  const teamLink = divisionLink(origin, slug, d.name, e.id)
                  const text = shareText({ team: e.name, division: d.name, group: e.group, tournament, date: when, link: teamLink })
                  const key = `t:${e.id}`
                  return (
                    <li key={e.id} className="flex items-center gap-2 border-t py-2" style={{ borderColor: 'var(--line-2)' }} data-share-team={e.name} data-share-text={text}>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{e.name}</span>
                        {e.group && <span className="block text-xs text-ink-3">Group {e.group}</span>}
                      </span>
                      <button type="button" onClick={() => copy(key, text)} className="min-h-11 flex-none rounded-xl border px-3 text-sm font-semibold" style={{ borderColor: 'var(--line)' }} aria-label={`Copy the text for ${e.name}`}>
                        {copied === key ? 'Copied' : 'Copy'}
                      </button>
                      <button type="button" onClick={() => share({ title: `${e.name} — ${tournament}`, text, link: teamLink })} className="min-h-11 flex-none rounded-xl border px-3 text-sm font-semibold" style={{ borderColor: 'var(--line)' }} aria-label={`Share the text for ${e.name}`}>
                        Share
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        )
      })}

      {sharing && (
        <Sheet onClose={() => setSharing(null)}>
          <span className="eyebrow">Send</span>
          <p className="mt-2 break-words rounded-xl p-3 text-sm" style={{ background: 'var(--surface-2)' }} data-sharing-text>{sharing.text}</p>
          <div className="mt-3 grid gap-2">
            <SendLink href={`https://wa.me/?text=${encodeURIComponent(sharing.text)}`} label="WhatsApp" />
            <SendLink href={`sms:?&body=${encodeURIComponent(sharing.text)}`} label="Text message" />
            <SendLink href={`mailto:?subject=${encodeURIComponent(sharing.title)}&body=${encodeURIComponent(sharing.text)}`} label="Email" />
            <button type="button" onClick={() => showQr(sharing.title, sharing.link)} className="min-h-12 rounded-xl border px-4 font-semibold" style={{ borderColor: 'var(--line)' }}>QR code</button>
          </div>
        </Sheet>
      )}

      {qr && (
        <Sheet onClose={() => setQr(null)}>
          <span className="eyebrow">{qr.title}</span>
          {/* Always black on white, in dark mode too: a camera reads contrast, not a theme. */}
          <div className="mx-auto mt-3 w-60 rounded-xl p-2" style={{ background: '#ffffff' }} role="img" aria-label={`QR code for ${qr.title}`} data-qr-code dangerouslySetInnerHTML={{ __html: qr.svg }} />
          <button type="button" onClick={() => setQr(null)} className="mt-4 min-h-12 w-full rounded-xl px-4 font-semibold text-brand-ink" style={{ background: 'var(--brand)' }}>Done</button>
        </Sheet>
      )}
    </div>
  )
}

function ShareButton({ label, onClick, primary, ...rest }: { label: string; onClick: () => void; primary?: boolean } & Record<`data-${string}`, boolean | string>) {
  return (
    <button type="button" onClick={onClick} {...rest}
      className={`min-h-12 min-w-fit flex-1 rounded-xl px-3 text-sm font-semibold ${primary ? 'text-brand-ink' : 'border'}`}
      style={primary ? { background: 'var(--brand)' } : { borderColor: 'var(--line)' }}>
      {label}
    </button>
  )
}

function SendLink({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="grid min-h-12 place-items-center rounded-xl border px-4 font-semibold" style={{ borderColor: 'var(--line)' }}>
      {label}
    </a>
  )
}
