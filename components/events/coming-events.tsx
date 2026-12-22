'use client'

import Link from 'next/link'
import { useScreen } from '@/lib/hooks/use-screen'
import { partyWords, type ComingEvent } from '@/lib/events'
import { gameDayShort, kickOff } from '@/lib/time'

/**
 * Hosted events that are coming, for Home and Fixtures (0562).
 *
 * NOTHING AT ALL for a person with none: no heading, no empty card, no
 * space. Hosting an event is core and not a switch, so this is what keeps
 * a club that has never hosted one looking exactly as it did — the one
 * small read (`my_club_events`, through the screen cache, so the last
 * answer paints at once) answers an empty list and this draws nothing.
 */
export function ComingEvents({ academyId, where }: { academyId: string | null | undefined; where: 'home' | 'fixtures' }) {
  const { data } = useScreen<ComingEvent[]>('my_club_events', { p_academy: academyId ?? undefined }, { enabled: Boolean(academyId) })
  const events = (data ?? []).slice(0, where === 'home' ? 3 : 20)
  if (events.length === 0) return null
  return (
    <section className={where === 'home' ? 'px-3.5 pt-4' : 'px-4 pt-3'} data-coming-events={events.length}>
      <h2 className="eyebrow mb-2">Events</h2>
      <div className="card overflow-hidden">
        {events.map((e) => (
          <Link key={e.id} href={`/calendar/events/${e.id}${e.host ? '?tab=host' : ''}`} className="row min-h-[3rem] px-3.5 py-2" data-coming-event={e.id}>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[0.9375rem] font-medium leading-snug">{e.title}</span>
              <span className="block truncate text-xs text-ink-3 tabular-nums">
                {gameDayShort(e.starts_at, e.timezone)} · {kickOff(e.starts_at, e.timezone)}
                {e.venue ? ` · ${e.venue}` : ''}
              </span>
            </span>
            <span
              className="flex-none rounded-full px-2.5 py-1 text-xs font-semibold"
              style={
                e.cancelled
                  ? { background: 'var(--no-bg)', color: 'var(--no)' }
                  : e.status === 'going'
                    ? { background: 'var(--yes-bg)', color: 'var(--yes)' }
                    : { background: 'var(--surface-2)', color: 'var(--ink-2)' }
              }
              data-coming-state={e.cancelled ? 'cancelled' : (e.status ?? 'none')}
            >
              {e.cancelled
                ? 'Cancelled'
                : e.host && e.going !== null
                  ? `${e.going}${e.capacity ? ` of ${e.capacity}` : ''} coming`
                  : e.status === 'going'
                    ? e.pay_status === 'due' ? 'To pay' : `Going · ${partyWords(e.adults ?? 0, e.kids ?? 0)}`
                    : e.status === 'waitlist'
                      ? 'Waiting list'
                      : e.status === 'not_going'
                        ? "Can't go"
                        : 'Answer'}
            </span>
            <span className="flex-none text-lg text-ink-3" aria-hidden>›</span>
          </Link>
        ))}
      </div>
    </section>
  )
}
