'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { AppBar, Screen } from '@/components/app-shell'
import { invalidateScreen, useScreen } from '@/lib/hooks/use-screen'
import { partyWords, type ClubEvent } from '@/lib/events'
import { moneyShort } from '@/lib/money'
import { plainRefusal } from '@/lib/offline/outbox'
import { createClient } from '@/lib/supabase/client'
import { gameDay, kickOff } from '@/lib/time'
import { HostView } from './host-view'
import { ShareEvent } from './share-event'

/**
 * A hosted event (0561–0562). For the people it is for: what, when, where,
 * and one answer — Going with how many, or Can't go — with the money, when
 * there is any, taken in the same tap. For the people who run it, a second
 * tab: the host's view.
 *
 * The screen is one function through the screen cache (`club_event`), so it
 * paints from the last answer and a notification's tap lands on the event
 * itself. An answer shows at once and is put back with a sentence if the
 * database says no.
 */
export function EventScreen({ eventId }: { eventId: string }) {
  const params = useSearchParams()
  const [tick, setTick] = useState(0)
  const { data, failed } = useScreen<ClubEvent | { none: true }>('club_event', { p_event: eventId }, { revalidateKey: tick })
  const [tab, setTab] = useState<'event' | 'host'>(params.get('tab') === 'host' ? 'host' : 'event')
  const refresh = () => {
    invalidateScreen('club_event')
    invalidateScreen('my_club_events')
    setTick((n) => n + 1)
  }
  // Back from Stripe: the webhook may land a moment after the browser does.
  const paidReturn = params.get('paid') === '1'
  useEffect(() => {
    if (!paidReturn) return
    const timers = [1500, 4000, 9000].map((ms) => setTimeout(() => setTick((n) => n + 1), ms))
    return () => timers.forEach(clearTimeout)
  }, [paidReturn])

  if (failed) return <Missing words="Couldn't load this event. Check your connection." />
  if (!data) return <EventSkeleton />
  if ('none' in data) return <Missing words="This event isn't one you're invited to, or it has gone." />

  const e = data
  const tz = e.org.timezone
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col" data-event-screen={e.id}>
      <AppBar title={e.title} meta={e.org.name} back="/calendar" />
      <Screen>
        {e.can_host && (
          <div className="flex gap-1 px-4 pb-1 pt-3" role="tablist" data-event-tabs>
            {(['event', 'host'] as const).map((t) => (
              <button
                key={t}
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className="flex-1 rounded-xl px-3 py-2 text-sm font-semibold"
                style={tab === t ? { background: 'var(--surface-2)', color: 'var(--ink)' } : { color: 'var(--ink-3)' }}
                data-event-tab={t}
              >
                {t === 'event' ? 'The event' : 'Host'}
              </button>
            ))}
          </div>
        )}

        {tab === 'host' && e.can_host ? (
          <HostView eventId={e.id} tz={tz} onChanged={refresh} />
        ) : (
          <div className="stack px-3.5 pb-8 pt-3">
            {params.get('made') === '1' && (
              <p className="rounded-xl px-3.5 py-3 text-sm" style={{ background: 'var(--yes-bg)', color: 'var(--yes)' }} role="status" data-event-made>
                Sent. Everyone invited has been told.
              </p>
            )}
            {e.cancelled_at && (
              <p className="rounded-xl px-3.5 py-3 text-sm" style={{ background: 'var(--no-bg)', color: 'var(--no)' }} role="status" data-event-cancelled>
                <b className="block">Cancelled</b>
                {e.cancel_reason ?? 'The host called this off.'}
                {e.mine && ['refund_due', 'refunded'].includes(e.mine.pay_status) ? ` ${moneyShort(e.mine.amount_cents)} ${e.mine.pay_status === 'refunded' ? 'has gone back to your card.' : 'is going back to your card.'}` : ''}
              </p>
            )}

            <Photo path={e.photo_path} />

            <section className="card p-3.5" data-event-facts>
              <p className="display text-[1.375rem] leading-tight">{gameDay(e.starts_at, tz)}</p>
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
              <p className="mt-2 text-xs text-ink-3">
                {[
                  e.tickets.some((t) => t.price_cents > 0) ? null : 'Free',
                  e.places_left === null ? null : e.places_left === 0 ? 'Full: answers join the waiting list' : `${e.places_left} ${e.places_left === 1 ? 'place' : 'places'} left`,
                  e.rsvp_closes_at ? `Answer by ${gameDay(e.rsvp_closes_at, tz)}` : null,
                ].filter(Boolean).join(' · ')}
              </p>
            </section>

            {!e.cancelled_at && <Answer event={e} onChanged={refresh} paidReturn={paidReturn} />}

            {e.updates.length > 0 && (
              <section data-event-updates>
                <h2 className="eyebrow mb-2">From the host</h2>
                <div className="card overflow-hidden">
                  {e.updates.map((u) => (
                    <p key={u.id} className="row block px-3.5 py-2.5 text-sm">
                      <span className="whitespace-pre-wrap">{u.body}</span>
                      <span className="block text-xs text-ink-3">{new Date(u.sent_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}</span>
                    </p>
                  ))}
                </div>
              </section>
            )}

            {!e.cancelled_at && (e.can_host || e.public) && <ShareEvent event={e} />}
          </div>
        )}
      </Screen>
    </div>
  )
}

/** Going with how many, or Can't go; then, where there is a price, the one button that pays. */
function Answer({ event: e, onChanged, paidReturn }: { event: ClubEvent; onChanged: () => void; paidReturn: boolean }) {
  const mine = e.mine
  const hasTickets = e.tickets.length > 0
  const [adults, setAdults] = useState(mine && mine.status !== 'not_going' ? mine.adults : 1)
  const [kids, setKids] = useState(mine && mine.status !== 'not_going' ? mine.kids : 0)
  const [qty, setQty] = useState<Record<string, number>>(() => Object.fromEntries((mine?.lines ?? []).map((l) => [l.ticket_id, l.qty])))
  const [editing, setEditing] = useState(!mine)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const closed = Boolean(e.rsvp_closes_at && new Date(e.rsvp_closes_at) < new Date())
  const started = new Date(e.starts_at) < new Date()
  const total = e.tickets.reduce((n, t) => n + (qty[t.id] ?? 0) * t.price_cents, 0)
  const heads = hasTickets ? e.tickets.reduce((n, t) => n + (qty[t.id] ?? 0), 0) : adults + kids

  async function pay(bookingId: string) {
    const res = await fetch('/api/events/checkout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ bookingId }) }).catch(() => null)
    const body = res ? await res.json().catch(() => ({})) : {}
    if (!res || !res.ok || !body.url) {
      setBusy(false)
      return setError(body.error ?? "The payment page didn't open. Your place is held for half an hour: tap Pay to try again.")
    }
    window.location.assign(body.url)
  }

  async function answer(going: boolean) {
    setBusy(true)
    setError(null)
    const { data, error } = await createClient().rpc('rsvp_club_event' as never, {
      p_event: e.id,
      p_going: going,
      p_adults: adults,
      p_kids: kids,
      p_lines: hasTickets ? e.tickets.map((t) => ({ ticket_id: t.id, qty: qty[t.id] ?? 0 })) : [],
    } as never)
    if (error) {
      setBusy(false)
      return setError(plainRefusal(error.message))
    }
    const r = data as unknown as { booking_id: string; pay: boolean }
    setEditing(false)
    onChanged()
    // The same tap: straight to the club's payment page.
    if (going && r.pay) return void pay(r.booking_id)
    setBusy(false)
  }

  if (started) return <p className="px-0.5 text-sm text-ink-3">This event has started.</p>

  // Answered, and not changing it: say what they said.
  if (mine && !editing) {
    return (
      <section className="card p-3.5" data-my-answer={mine.status} data-pay-status={mine.pay_status}>
        {mine.status === 'going' && (
          <>
            <p className="font-semibold" style={{ color: 'var(--yes)' }}>You&apos;re going</p>
            <p className="text-sm text-ink-2">{partyWords(mine.adults, mine.kids)}</p>
            {mine.pay_status === 'paid' && <p className="mt-1 text-sm text-ink-2" data-paid>Paid {moneyShort(mine.amount_cents)} to {e.org.name}.</p>}
            {mine.pay_status === 'due' && (
              <>
                <p className="mt-1 text-sm" style={{ color: 'var(--accent)' }} data-due>
                  {paidReturn ? 'Checking your payment…' : `${moneyShort(mine.amount_cents)} to pay. Your place is held${mine.hold_until ? ` until ${kickOff(mine.hold_until, e.org.timezone)}` : ''}.`}
                </p>
                {!paidReturn && (
                  <button onClick={() => { setBusy(true); void pay(mine.id) }} disabled={busy} className="mt-2 w-full rounded-xl px-4 py-3 font-semibold text-brand-ink disabled:opacity-50" style={{ background: 'var(--brand)' }} data-pay>
                    {busy ? 'Opening…' : `Pay ${moneyShort(mine.amount_cents)}`}
                  </button>
                )}
              </>
            )}
            {mine.check_code && mine.pay_status !== 'due' && <Ticket code={mine.check_code} arrived={mine.arrived} />}
          </>
        )}
        {mine.status === 'waitlist' && (
          <>
            <p className="font-semibold">You&apos;re on the waiting list{mine.position ? `, number ${mine.position}` : ''}</p>
            <p className="text-sm text-ink-2">
              {partyWords(mine.adults, mine.kids)}. If a place comes up you move in by yourself and we tell you.
              {mine.amount_cents > 0 ? ' Nothing is paid until then.' : ''}
            </p>
          </>
        )}
        {mine.status === 'not_going' && (
          <>
            <p className="font-semibold">You can&apos;t go</p>
            {mine.pay_status === 'paid' && <p className="text-sm text-ink-2">You paid {moneyShort(mine.amount_cents)}. A refund is the host&apos;s call: they can see you&apos;re not coming.</p>}
            {mine.pay_status === 'refund_due' && <p className="text-sm text-ink-2">{moneyShort(mine.amount_cents)} is going back to your card.</p>}
            {mine.pay_status === 'refunded' && <p className="text-sm text-ink-2">{moneyShort(mine.amount_cents)} has gone back to your card.</p>}
          </>
        )}
        {error && <p className="mt-2 text-sm" style={{ color: 'var(--no)' }} role="alert" data-answer-error>{error}</p>}
        {!(mine.pay_status === 'paid' && mine.status === 'going') && !['refund_due', 'refunded'].includes(mine.pay_status) && !(closed && mine.status === 'not_going') && (
          <button onClick={() => setEditing(true)} className="tap mt-2 text-sm underline underline-offset-4 text-ink-2" data-change-answer>
            Change my answer
          </button>
        )}
        {mine.pay_status === 'paid' && mine.status === 'going' && (
          <button onClick={() => void answer(false)} disabled={busy} className="tap mt-2 text-sm underline underline-offset-4 text-ink-2" data-cant-go-paid>
            I can&apos;t go any more
          </button>
        )}
      </section>
    )
  }

  if (closed && !(mine && mine.status !== 'not_going')) {
    return <p className="px-0.5 text-sm text-ink-3" data-answers-closed>Answers have closed for this one.</p>
  }

  return (
    <section className="card p-3.5" data-answer-form>
      <h2 className="eyebrow mb-2">Are you coming?</h2>
      {hasTickets ? (
        <div className="stack">
          {e.tickets.map((t) => (
            <Stepper key={t.id} label={t.name} sub={t.price_cents ? moneyShort(t.price_cents) : 'Free'} value={qty[t.id] ?? 0} onChange={(v) => setQty((q) => ({ ...q, [t.id]: v }))} id={`ticket-${t.who}`} />
          ))}
        </div>
      ) : (
        <div className="stack">
          <Stepper label="Adults" value={adults} onChange={setAdults} id="adults" max={e.guests_allowed ? e.max_party : 2} />
          <Stepper label="Kids" value={kids} onChange={setKids} id="kids" max={e.guests_allowed ? e.max_party : 8} />
        </div>
      )}
      {error && <p className="mt-2 text-sm" style={{ color: 'var(--no)' }} role="alert" data-answer-error>{error}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button onClick={() => void answer(true)} disabled={busy || heads < 1} className="min-w-fit flex-[2] rounded-xl px-4 py-3 font-semibold disabled:opacity-50" style={{ background: 'var(--yes)', color: 'var(--yes-ink)' }} data-going>
          {busy ? 'Saving…' : e.places_left !== null && heads > e.places_left && !(mine?.status === 'going') ? 'Join the waiting list' : total > 0 ? `Going · pay ${moneyShort(total)}` : 'Going'}
        </button>
        <button onClick={() => void answer(false)} disabled={busy} className="min-w-fit flex-1 rounded-xl border px-4 py-3 font-semibold disabled:opacity-50" style={{ borderColor: 'var(--line)' }} data-cant-go>
          Can&apos;t go
        </button>
      </div>
      {total > 0 && <p className="mt-2 text-xs text-ink-3">You pay {e.org.name} on Stripe&apos;s page. The whole amount goes to the club.</p>}
    </section>
  )
}

function Stepper({ label, sub, value, onChange, id, max = 50 }: { label: string; sub?: string; value: number; onChange: (v: number) => void; id: string; max?: number }) {
  return (
    <div className="flex items-center gap-3" data-stepper={id}>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{label}</span>
        {sub && <span className="block text-xs text-ink-3">{sub}</span>}
      </span>
      <button onClick={() => onChange(Math.max(0, value - 1))} disabled={value <= 0} aria-label={`One fewer: ${label}`} className="grid h-11 w-11 place-items-center rounded-xl border text-xl disabled:opacity-40" style={{ borderColor: 'var(--line)' }} data-less>
        −
      </button>
      <span className="w-6 text-center text-lg font-semibold tabular-nums" aria-live="polite" data-value>{value}</span>
      <button onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`One more: ${label}`} className="grid h-11 w-11 place-items-center rounded-xl border text-xl disabled:opacity-40" style={{ borderColor: 'var(--line)' }} data-more>
        +
      </button>
    </div>
  )
}

/** The door code as a QR, drawn on the phone: shown at the door, scanned or read by the host. */
function Ticket({ code, arrived }: { code: string; arrived: boolean }) {
  const [svg, setSvg] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open || svg) return
    let live = true
    void import('qrcode').then(async (m) => {
      const out = await m.toString(code, { type: 'svg', margin: 1, width: 220 })
      if (live) setSvg(out)
    })
    return () => {
      live = false
    }
  }, [open, svg, code])
  if (arrived) return <p className="mt-2 text-sm text-ink-2" data-arrived>Checked in.</p>
  return (
    <div className="mt-2" data-my-ticket>
      <button onClick={() => setOpen((v) => !v)} className="tap text-sm underline underline-offset-4" style={{ color: 'var(--brand-text)' }} data-show-ticket>
        {open ? 'Hide my ticket' : 'Show my ticket'}
      </button>
      {open && (
        <div className="mt-2 flex flex-col items-center gap-1.5">
          {/* A QR is black on white whatever the theme, or a scanner cannot read it. */}
          <div style={{ background: '#ffffff', borderRadius: 10, padding: 8, minHeight: 236, minWidth: 236 }} dangerouslySetInnerHTML={{ __html: svg ?? '' }} data-ticket-qr />
          <p className="text-xs text-ink-3">Show this at the door. Your name works too.</p>
        </div>
      )}
    </div>
  )
}

/** The event's photo from the private bucket; nothing at all without one. */
export function Photo({ path }: { path: string | null }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!path) return
    let live = true
    void createClient().storage.from('event-photos').createSignedUrl(path, 3600).then(({ data }) => {
      if (live) setUrl(data?.signedUrl ?? null)
    })
    return () => {
      live = false
    }
  }, [path])
  if (!path || !url) return null
  // eslint-disable-next-line @next/next/no-img-element -- a signed address from the club's own bucket
  return <img src={url} alt="" className="aspect-[16/9] w-full rounded-xl object-cover" data-event-photo-shown />
}

function Missing({ words }: { words: string }) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
      <AppBar title="Event" back="/calendar" />
      <Screen>
        <p className="p-6 text-center text-sm text-ink-2" data-event-missing>
          {words} <Link href="/calendar" className="tap underline underline-offset-4">Fixtures</Link>
        </p>
      </Screen>
    </div>
  )
}

function EventSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col" data-skeleton>
      <div className="h-[3.75rem]" style={{ background: 'var(--bar)' }} />
      <div className="stack px-3.5 pt-4">
        <div className="card animate-pulse p-3.5">
          <div className="h-5 w-2/3 rounded bg-[var(--surface-2)]" />
          <div className="mt-2 h-3 w-1/3 rounded bg-[var(--surface-2)]" />
          <div className="mt-4 h-3 w-1/2 rounded bg-[var(--surface-2)]" />
        </div>
        <div className="card animate-pulse p-3.5">
          <div className="h-3 w-1/3 rounded bg-[var(--surface-2)]" />
          <div className="mt-3 h-11 rounded-xl bg-[var(--surface-2)]" />
        </div>
      </div>
    </div>
  )
}
