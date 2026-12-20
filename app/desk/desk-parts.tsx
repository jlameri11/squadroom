'use client'

import { Children } from 'react'
import Link from 'next/link'
import type { DeskChannel } from '@/lib/desk/types'

/**
 * The pieces both desks share (the Club desk, 20 Dec 2026): a white box with
 * a condensed heading, the greeting, the dark "Needs you" card and the
 * latest chats.
 */

export function Box({ title, label, action, children, ...rest }: { title?: string; label: string; action?: React.ReactNode; children: React.ReactNode } & Record<`data-${string}`, string | number | undefined>) {
  return (
    <section className="desk-box" aria-label={label} {...rest}>
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {title && <h2 className="desk-h text-3xl">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

function partOfDay(tz: string, now: Date) {
  const hour = Number(new Intl.DateTimeFormat('en-AU', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(now))
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
}

/** Today's date, a greeting, and one line: how many things need them. */
export function Greeting({ name, tz, needs, ready }: { name: string | null | undefined; tz: string; needs: number; ready: boolean }) {
  const now = new Date()
  const first = (name ?? '').trim().split(/\s+/)[0]
  const date = now.toLocaleDateString('en-AU', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' })
  return (
    <div data-desk-greeting>
      <div className="eyebrow" data-desk-date>{date}</div>
      <h1 className="desk-h mt-1.5 text-[3.25rem]">{partOfDay(tz, now)}{first ? `, ${first}` : ''}.</h1>
      <p className="mt-2 text-base text-ink-3" data-desk-needs-line={ready ? needs : undefined}>
        {!ready ? ' ' : needs === 0 ? 'Nothing needs you. Everything is on track.' : `${needs} ${needs === 1 ? 'thing needs' : 'things need'} you. Everything else is on track.`}
      </p>
    </div>
  )
}

/** The dark card: what is waiting, each with its button in place. */
export function NeedsBox({ children, empty }: { children: React.ReactNode; empty: boolean }) {
  // Flattened: a list of nudges is several items, not one.
  const items = Children.toArray(children)
  return (
    <section className="desk-box desk-needs" aria-label="Needs you" data-desk-needs={items.length}>
      <div className="eyebrow" style={{ color: 'inherit', opacity: 0.75 }}>Needs you</div>
      {empty || items.length === 0 ? (
        <p className="mt-3 text-sm" style={{ opacity: 0.75 }} data-desk-needs-none>Nothing right now.</p>
      ) : (
        <div className="mt-3.5 flex flex-col gap-4">
          {items.map((item, i) => (
            <div key={i} className={i > 0 ? 'border-t pt-4' : undefined} style={{ borderColor: 'color-mix(in srgb, currentColor 18%, transparent)' }}>{item}</div>
          ))}
        </div>
      )}
    </section>
  )
}

export function Need({ id, title, sub, children }: { id: string; title: string; sub?: string | null; children: React.ReactNode }) {
  return (
    <div data-desk-need={id}>
      <div className="font-semibold">{title}</div>
      {sub ? <div className="mt-0.5 text-[0.8125rem]" style={{ opacity: 0.7 }}>{sub}</div> : null}
      <div className="mt-2.5 flex flex-wrap gap-2">{children}</div>
    </div>
  )
}

const BTN = 'min-w-fit rounded-full px-3.5 py-2 text-[0.8125rem] font-semibold whitespace-nowrap'

/** The orange button: the thing to do. */
export function Do({ children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & Record<`data-${string}`, string | number | undefined>) {
  return <button type="button" className={BTN} style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }} {...rest}>{children}</button>
}
/** The quiet one beside it: go and look. */
export function Look({ href, children, ...rest }: { href: string; children: React.ReactNode } & Record<`data-${string}`, string | number | undefined>) {
  return <Link href={href} className={`${BTN} border`} style={{ borderColor: 'color-mix(in srgb, currentColor 30%, transparent)' }} {...rest}>{children}</Link>
}

function ago(iso: string, now = Date.now()) {
  const mins = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000))
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins} min ago`
  if (mins < 24 * 60) return `${Math.round(mins / 60)} h ago`
  const days = Math.round(mins / 1440)
  return days === 1 ? 'Yesterday' : `${days} days ago`
}

/** The three chats that spoke last. */
export function Chats({ channels, title }: { channels: DeskChannel[] | undefined; title: string }) {
  const latest = (channels ?? [])
    .filter((c) => c.last_message_at && c.status === 'active')
    .sort((a, b) => (b.last_message_at ?? '').localeCompare(a.last_message_at ?? ''))
    .slice(0, 3)
  return (
    <section className="desk-box" aria-label={title} data-desk-chats={latest.length}>
      <div className="flex items-center justify-between gap-2">
        <div className="eyebrow">{title}</div>
        <Link href="/chat" className="tap text-xs text-ink-3 underline underline-offset-2">All chats</Link>
      </div>
      {channels && latest.length === 0 ? (
        <p className="mt-3 text-sm text-ink-3">Nothing said yet.</p>
      ) : (
        <div className="mt-3 flex flex-col gap-3 text-sm">
          {latest.map((c) => (
            <Link key={c.channel_id} href={`/chat/${c.channel_id}`} className="block min-w-0" data-desk-chat={c.channel_id}>
              <span className="line-clamp-2">
                <b>{c.name ?? 'Chat'}</b>
                {c.unread_count > 0 && !c.muted ? <span className="pill ml-1.5">{c.unread_count}</span> : null}
                <span className="text-ink-2"> · {c.last_sender_name ? `${c.last_sender_name.split(' ')[0]}: ` : ''}{c.last_message_body ?? 'Sent something'}</span>
              </span>
              <span className="block text-xs text-ink-3">{ago(c.last_message_at!)}</span>
            </Link>
          ))}
        </div>
      )}
    </section>
  )
}

export function DeskSkeleton() {
  return (
    <div className="desk-home" data-skeleton>
      <div className="desk-main">
        <div className="h-24 w-2/3 animate-pulse rounded-2xl bg-[var(--surface-2)]" />
        {[0, 1, 2].map((i) => <div key={i} className="desk-box h-44 animate-pulse" style={{ animationDelay: `${i * 90}ms` }} />)}
      </div>
      <div className="desk-aside">
        <div className="desk-box h-64 animate-pulse" />
        <div className="desk-box h-36 animate-pulse" />
      </div>
    </div>
  )
}
