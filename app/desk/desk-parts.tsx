'use client'

import { Children } from 'react'
import Link from 'next/link'
import { AppMark, appLine } from '@/components/icons'
import type { DeskChannel } from '@/lib/desk/types'

/**
 * The pieces the desktop Homes share (the Club desk of 20 Dec 2026, in the
 * look of 22 Dec): the band of the club's colour with its one-line headline,
 * a panel with the 4px rule along its top, "To do" numbered, the two
 * buttons, a ring, and the latest chats.
 */

type Data = Record<`data-${string}`, string | number | undefined>

export const today = (tz: string, now = new Date()) => now.toLocaleDateString('en-AU', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' })

/** "3 jobs. 6 sessions. 2 games." — computed from real counts; each part only for somebody who is shown that part. */
export function headline(parts: [number, string, string][]): string {
  return parts.map(([n, one, many]) => `${n === 0 ? 'No' : n} ${n === 1 ? one : many}.`).join(' ')
}

/**
 * The top of a Home: the date, one line in the scoreboard's face, and (on the
 * club's and the league's) whatever sits on the band under it — the week as
 * day tiles. `plain` is the same heading on the page instead of on the
 * club's colour (a family's and a player's Home).
 */
export function Band({ tz, headline, plain, also, sub, children, ...rest }: { tz: string; headline: string; plain?: boolean; /** After the date ("Round 6"). */ also?: string | null; /** One quiet line under the headline. */ sub?: string | null; children?: React.ReactNode } & Data) {
  return (
    <section className={plain ? 'desk-band desk-band-plain' : 'desk-band matchday'} data-desk-greeting data-desk-band={plain ? 'plain' : 'club'}>
      <div className="eyebrow" style={plain ? undefined : { color: 'inherit', opacity: 0.75 }} data-desk-date>{today(tz)}{also ? ` · ${also}` : ''}</div>
      <h1 className="desk-headline" {...rest}>{headline}</h1>
      {sub && <div className="desk-band-sub" data-desk-band-sub>{sub}</div>}
      {children}
    </section>
  )
}

/**
 * One tile of the KPI row: a label, the number in the scoreboard's face, and
 * one line under it — a trend against the period before (`up` / `down`), or
 * a plain fact. With nothing to measure the number is a dash and the line
 * says why; a trend is passed only when both periods measured something.
 */
export type Trend = { dir: 'up' | 'down' | 'flat'; text: string }
export function Kpi({ id, label, value, trend, note }: { id: string; label: string; value: string | null; trend?: Trend | null; note?: string | null }) {
  return (
    <div className="desk-kpi" data-desk-kpi={id} data-desk-kpi-value={value ?? 'none'} data-desk-kpi-trend={trend?.dir}>
      <div className="eyebrow">{label}</div>
      <div className="score desk-kpi-v">{value ?? '—'}</div>
      {trend ? (
        <div className={`desk-kpi-t desk-kpi-${trend.dir}`}>{trend.dir === 'up' ? '▲ ' : trend.dir === 'down' ? '▼ ' : ''}{trend.text}</div>
      ) : note ? (
        <div className="desk-kpi-t desk-kpi-flat">{note}</div>
      ) : null}
    </div>
  )
}
/** A change in percentage points, as a trend: null when there is nothing to compare. */
export function points(now: number | null, before: number | null, than: string): Trend | null {
  if (now == null || before == null) return null
  const d = now - before
  return d === 0 ? { dir: 'flat', text: `Level with ${than}` } : { dir: d > 0 ? 'up' : 'down', text: `${Math.abs(d)} ${Math.abs(d) === 1 ? 'pt' : 'pts'} on ${than}` }
}
export const pct = (a: number, b: number): number | null => (b > 0 ? Math.round((a / b) * 100) : null)

/** A key panel: white, ruled, a 4px rule along the top (the club's with `club`). */
export function Box({ title, label, action, club, wide, children, ...rest }: { title?: string; label: string; action?: React.ReactNode; club?: boolean; wide?: boolean; children: React.ReactNode } & Data) {
  return (
    <section className={`panel desk-panel${club ? ' panel-club' : ''}${wide ? ' desk-panel-wide' : ''}`} aria-label={label} {...rest}>
      {(title || action) && (
        <div className="flex flex-wrap items-baseline justify-between gap-2.5">
          {title && <h2 className="desk-h">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

/** "To do": numbered, each with its button in place; a job goes when it is done (the desk asks again after every action). */
export function NeedsBox({ children, empty, title = 'To do' }: { children: React.ReactNode; empty: boolean; title?: string }) {
  // Flattened: a list of nudges is several items, not one.
  const items = Children.toArray(children)
  return (
    <section className="panel desk-panel" aria-label={title} data-desk-needs={items.length}>
      <div className="flex flex-wrap items-baseline justify-between gap-2.5">
        <h2 className="desk-h">{title}</h2>
        {items.length > 0 && <span className="eyebrow">Clears as you go</span>}
      </div>
      {empty || items.length === 0 ? (
        <p className="mt-3 text-sm text-ink-3" data-desk-needs-none>Nothing right now.</p>
      ) : (
        <div className="mt-2.5">
          {items.map((item, i) => (
            <div key={i} className="desk-job">
              <div className="desk-job-num" aria-hidden>{i + 1}</div>
              <div className="min-w-0 flex-1">{item}</div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

export function Need({ id, title, sub, children, ...rest }: { id: string; title: string; sub?: string | null; children: React.ReactNode } & Data) {
  return (
    <div data-desk-need={id} {...rest}>
      <div className="font-semibold">{title}</div>
      {sub ? <div className="mt-0.5 text-[0.8125rem] text-ink-3">{sub}</div> : null}
      <div className="mt-2.5 flex flex-wrap gap-2">{children}</div>
    </div>
  )
}

/** The solid button: the thing to do. */
export function Do({ children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & Data) {
  return <button type="button" className="desk-go" {...rest}>{children}</button>
}
/** The quiet one beside it: go and look. */
export function Look({ href, children, ...rest }: { href: string; children: React.ReactNode } & Data) {
  return <Link href={href} className="desk-alt" {...rest}>{children}</Link>
}

/**
 * One ring of Club health. With nothing to measure it is an empty ring and a
 * dash, and the words say why — a number is never made up.
 */
export function Ring({ id, label, value, sub, warn }: { id: string; label: string; value: number | null; sub?: string; warn?: boolean }) {
  return (
    <div data-desk-bar={id} data-desk-bar-value={value ?? 'none'}>
      <div
        className="desk-ring"
        role="img"
        aria-label={value == null ? `${label}: ${sub ?? 'nothing to measure'}` : `${label}: ${value}%`}
        style={{ background: value == null ? 'var(--line-2)' : `conic-gradient(${warn ? 'var(--accent)' : 'var(--club)'} ${value}%, var(--line-2) 0)` }}
      >
        <span className="score">{value == null ? '—' : `${value}%`}</span>
      </div>
      <div className="mt-2 text-[0.8125rem] font-medium">{label}</div>
      {sub && <div className="mt-0.5 text-xs text-ink-3">{sub}</div>}
    </div>
  )
}

function ago(iso: string, now = Date.now()) {
  const mins = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000))
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins} min`
  if (mins < 24 * 60) return `${Math.round(mins / 60)} h`
  const days = Math.round(mins / 1440)
  return days === 1 ? 'Yesterday' : `${days} days`
}

/** The three chats that spoke last. */
export function Chats({ channels, title }: { channels: DeskChannel[] | undefined; title: string }) {
  const latest = (channels ?? [])
    .filter((c) => c.last_message_at && c.status === 'active')
    .sort((a, b) => (b.last_message_at ?? '').localeCompare(a.last_message_at ?? ''))
    .slice(0, 3)
  return (
    <Box title={title} label={title} data-desk-chats={latest.length} action={<Link href="/chat" className="tap text-sm font-semibold underline underline-offset-2">All chats</Link>}>
      {channels && latest.length === 0 ? (
        <p className="mt-3 text-sm text-ink-3">Nothing said yet.</p>
      ) : (
        <div className="mt-2.5">
          {latest.map((c) => {
            const line = appLine(c.last_message_body ?? 'Sent something')
            return (
              <Link key={c.channel_id} href={`/chat/${c.channel_id}`} className="desk-line" data-desk-chat={c.channel_id}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">
                    {c.name ?? 'Chat'}
                    {c.unread_count > 0 && !c.muted ? <span className="pill ml-1.5">{c.unread_count}</span> : null}
                  </span>
                  <span className="line-clamp-2 text-[0.8125rem] text-ink-3">
                    {c.last_sender_name ? `${c.last_sender_name.split(' ')[0]}: ` : ''}
                    {line.mark && <AppMark mark={line.mark} />}
                    {line.text}
                  </span>
                </span>
                <span className="eyebrow flex-none">{ago(c.last_message_at!)}</span>
              </Link>
            )
          })}
        </div>
      )}
    </Box>
  )
}

export function DeskSkeleton() {
  return (
    <div className="desk-home" data-skeleton>
      <div className="desk-band desk-band-plain">
        <div className="h-24 w-2/3 animate-pulse rounded-md bg-[var(--surface-2)]" />
      </div>
      <div className="desk-panels">
        {[0, 1, 2].map((i) => <div key={i} className="panel desk-panel h-56 animate-pulse" style={{ animationDelay: `${i * 90}ms` }} />)}
      </div>
    </div>
  )
}
