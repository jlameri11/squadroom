'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AccountCard, AccountFrame, PRIMARY_BUTTON, primaryStyle } from '@/components/account/frame'
import { Photo } from '@/app/calendar/events/[id]/event-screen'
import { moneyShort } from '@/lib/money'
import { createClient } from '@/lib/supabase/client'
import { gameDay, kickOff } from '@/lib/time'

type Public = {
  id: string
  title: string
  description: string | null
  starts_at: string
  ends_at: string | null
  venue: string | null
  address: string | null
  photo_path: string | null
  rsvp_closes_at: string | null
  full: boolean
  free: boolean
  tickets: { name: string; who: string; price_cents: number }[]
  org: { name: string; slug: string | null; logo_url: string | null; primary_colour: string | null; timezone: string }
}

/**
 * A shared event's link (0563). Somebody signed in goes straight to the
 * event in the app, where the database shows it only if it is for them.
 * Somebody signed out reads a PUBLIC event here — what, when, where, the
 * prices, room or no room, never who is going — and answers by making an
 * account, which brings them straight back. Any other event tells a
 * stranger nothing but that it exists for the people invited.
 */
export function PublicEvent({ eventId }: { eventId: string }) {
  const [state, setState] = useState<'loading' | 'private' | Public>('loading')
  useEffect(() => {
    let live = true
    ;(async () => {
      const supabase = createClient()
      const { data: s } = await supabase.auth.getSession()
      if (!live) return
      if (s.session) return window.location.replace(`/calendar/events/${eventId}`)
      const { data } = await supabase.rpc('public_club_event' as never, { p_event: eventId } as never)
      if (live) setState((data as unknown as Public | null) ?? 'private')
    })()
    return () => {
      live = false
    }
  }, [eventId])

  const next = encodeURIComponent(`/e/${eventId}`)
  if (state === 'loading') return <AccountFrame><AccountCard data-skeleton><p className="text-sm text-ink-3">Loading…</p></AccountCard></AccountFrame>
  if (state === 'private') {
    return (
      <AccountFrame>
        <AccountCard data-event-private>
          <h1 className="display text-[1.5rem] leading-tight">This one is for the people invited</h1>
          <p className="mt-1 text-sm text-ink-2">Sign in to see it. If it isn&apos;t for you, there is nothing to show.</p>
          <Link href={`/signin?next=${next}`} className={`${PRIMARY_BUTTON} mt-4 block text-center`} style={primaryStyle} data-event-sign-in>
            Sign in
          </Link>
        </AccountCard>
      </AccountFrame>
    )
  }

  const e = state
  const tz = e.org.timezone
  return (
    <AccountFrame>
      <AccountCard data-public-event={e.id}>
        <p className="eyebrow">{e.org.name}</p>
        <h1 className="display mt-0.5 text-[1.75rem] leading-tight">{e.title}</h1>
        <div className="mt-3"><Photo path={e.photo_path} /></div>
        <p className="mt-3 font-semibold">{gameDay(e.starts_at, tz)}</p>
        <p className="text-sm text-ink-2 tabular-nums">
          {kickOff(e.starts_at, tz)}
          {e.ends_at ? ` to ${kickOff(e.ends_at, tz)}` : ''}
        </p>
        {(e.venue || e.address) && (
          <p className="mt-2 text-sm">
            <b>{e.venue}</b>
            {e.address ? <span className="block text-ink-2">{e.address}</span> : null}
          </p>
        )}
        {e.description && <p className="mt-2 whitespace-pre-wrap text-sm text-ink-2">{e.description}</p>}
        {e.tickets.length > 0 ? (
          <ul className="mt-3 text-sm" data-public-tickets>
            {e.tickets.map((t, i) => (
              <li key={i} className="flex justify-between gap-3 border-t py-1.5" style={{ borderColor: 'var(--line-2)' }}>
                <span>{t.name}</span>
                <span className="tabular-nums">{t.price_cents ? moneyShort(t.price_cents) : 'Free'}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-ink-2">Free.</p>
        )}
        {e.full && <p className="mt-2 text-sm text-ink-2" data-public-full>It&apos;s full. You can join the waiting list.</p>}

        <Link href={`/signup?next=${next}&why=${encodeURIComponent(e.title.slice(0, 60))}`} className={`${PRIMARY_BUTTON} mt-4 block text-center`} style={primaryStyle} data-public-answer>
          Say you&apos;re coming
        </Link>
        <p className="mt-3 text-center text-sm text-ink-2">
          Have an account?{' '}
          <Link href={`/signin?next=${next}`} className="font-semibold underline underline-offset-4 text-ink">
            Sign in
          </Link>
        </p>
      </AccountCard>
    </AccountFrame>
  )
}
