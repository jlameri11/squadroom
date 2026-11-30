import Link from 'next/link'
import { gameDayShort, kickOff, placeDate } from '@/lib/time'

/**
 * One of a lean Home's blocks: a heading in capitals, at most one small
 * action beside it, and the thing itself. A Home has three at most
 * (`data-home-block` is what scripts/test-simple-home.mjs counts).
 */
export function Block({
  id,
  title,
  count,
  action,
  children,
}: {
  id: string
  title: string
  /** The orange number beside the heading: something here is waiting on them. */
  count?: number
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className="px-3.5 pt-4" data-home-block={id}>
      <div className="sect">
        <h2 className="eyebrow flex items-center gap-2">
          {title}
          {count ? <span className="pill">{count}</span> : null}
        </h2>
        {action}
      </div>
      {children}
    </section>
  )
}

/** A block with nothing in it: one quiet line, never an empty card. */
export function Quiet({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <section className="px-3.5 pt-4" data-home-block={id} data-home-quiet>
      <p className="px-0.5 text-sm text-ink-3">{children}</p>
    </section>
  )
}

/** The small link beside a heading ("All", "All 40"). */
export function More({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="tap -mx-2 px-2 text-xs text-ink-3 underline underline-offset-2">
      {children}
    </Link>
  )
}

/** "Today 5:30 pm", "Tomorrow 9:10 am", "Sat 5 Dec 9:10 am" — in the venue's time. */
export function whenLine(iso: string, tz: string, now = new Date()): string {
  const day = placeDate(iso, tz)
  const word = day === placeDate(now, tz) ? 'Today' : day === placeDate(new Date(now.getTime() + 864e5), tz) ? 'Tomorrow' : gameDayShort(iso, tz)
  return `${word} · ${kickOff(iso, tz)}`
}

/** A compact tappable line inside a card: what, a line under it, and where it goes. */
export function LineLink({ href, title, sub, right, ...rest }: { href: string; title: React.ReactNode; sub?: React.ReactNode; right?: React.ReactNode } & Record<`data-${string}`, string | undefined>) {
  return (
    <Link href={href} className="row min-h-[3rem] px-3.5 py-2" {...rest}>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.9375rem] font-medium leading-snug">{title}</span>
        {sub ? <span className="block truncate text-xs text-ink-3">{sub}</span> : null}
      </span>
      {right}
      <span className="flex-none text-lg text-ink-3" aria-hidden>›</span>
    </Link>
  )
}
