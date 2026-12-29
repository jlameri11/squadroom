'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { csvCell, partyWords, type HostBooking, type HostView as Host } from '@/lib/events'
import { moneyShort, plainDollars } from '@/lib/money'
import { plainRefusal } from '@/lib/offline/outbox'
import { count } from '@/lib/plural'
import { createClient } from '@/lib/supabase/client'
import { gameDayShort, kickOff } from '@/lib/time'

/**
 * The host's view of an event (0562): who is coming and how many, who has
 * paid, who has not answered (with one Nudge for all of them), the money,
 * a file of it all, a line to everyone going, the door, and Cancel — which
 * tells everyone and gives everyone who paid their money back.
 *
 * Everything that changes data asks once first. Nothing here works out who
 * may do it: every button calls a function that refuses anyone but a host.
 */
export function HostView({ eventId, tz, onChanged }: { eventId: string; tz: string; onChanged: () => void }) {
  const [host, setHost] = useState<Host | null | undefined>(undefined)
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [update, setUpdate] = useState('')
  const [confirming, setConfirming] = useState<null | 'cancel' | { refund: HostBooking }>(null)
  const [reason, setReason] = useState('')

  const load = useCallback(async () => {
    const { data } = await createClient().rpc('club_event_host' as never, { p_event: eventId } as never)
    setHost((data as unknown as Host | null) ?? null)
  }, [eventId])
  useEffect(() => {
    ;(async () => {
      await load()
    })()
  }, [load])

  if (host === undefined) return <p className="p-6 text-center text-sm text-ink-3" data-skeleton>Loading…</p>
  if (host === null) return <p className="p-6 text-center text-sm text-ink-2">Only the event&apos;s host sees this.</p>

  const c = host.counts
  const m = host.money
  const going = host.bookings.filter((b) => b.status === 'going')
  const waiting = host.bookings.filter((b) => b.status === 'waitlist')
  const out = host.bookings.filter((b) => b.status === 'not_going')
  const cancelled = Boolean(host.event.cancelled_at)
  const hasMoney = m.paid_cents + m.due_cents + m.refund_due_cents + m.refunded_cents > 0

  async function run(key: string, fn: () => Promise<string | null>) {
    setBusy(key)
    setError(null)
    setNote(null)
    const said = await fn()
    setBusy(null)
    if (said) setNote(said)
    await load()
    onChanged()
  }
  const refuse = (message: string) => {
    setError(plainRefusal(message))
    return null
  }

  const nudge = () =>
    run('nudge', async () => {
      const { data, error } = await createClient().rpc('nudge_club_event' as never, { p_event: eventId } as never)
      if (error) return refuse(error.message)
      return `Nudged ${count(Number(data ?? 0), 'person', 'people')}.`
    })
  const send = () =>
    run('update', async () => {
      const { data, error } = await createClient().rpc('send_club_event_update' as never, { p_event: eventId, p_body: update } as never)
      if (error) return refuse(error.message)
      setUpdate('')
      return `Sent to ${count(Number(data ?? 0), 'person', 'people')}.`
    })
  async function issueRefunds(): Promise<string> {
    const res = await fetch('/api/events/refund', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ eventId }) }).catch(() => null)
    const body = res ? await res.json().catch(() => ({})) : {}
    if (res?.ok) return body.issued ? ` ${count(body.issued, 'refund')} sent to Stripe.` : ''
    return ` ${body.error ?? 'The refunds are recorded but did not reach Stripe. Tap "Send refunds" to try again.'}`
  }
  const cancel = () =>
    run('cancel', async () => {
      const { data, error } = await createClient().rpc('cancel_club_event' as never, { p_event: eventId, p_reason: reason } as never)
      setConfirming(null)
      if (error) return refuse(error.message)
      const r = data as unknown as { told: number; refunds: number }
      const money = r.refunds > 0 ? await issueRefunds() : ''
      return `Cancelled. ${count(r.told, 'person', 'people')} told.${money}`
    })
  const refundOne = (b: HostBooking) =>
    run(`refund-${b.id}`, async () => {
      const { error } = await createClient().rpc('refund_club_event_booking' as never, { p_booking: b.id } as never)
      setConfirming(null)
      if (error) return refuse(error.message)
      return `${b.name} is refunded ${moneyShort(b.amount_cents)}.${await issueRefunds()}`
    })
  const sendRefunds = () => run('refunds', async () => (await issueRefunds()).trim() || 'Nothing to send.')

  function exportCsv() {
    if (!host) return
    const head = ['Name', 'Answer', 'Adults', 'Kids', 'Tickets', 'Amount', 'Payment', 'Arrived adults', 'Arrived kids', 'Answered']
    const rows = host.bookings.map((b) => [
      b.name,
      b.status === 'going' ? 'Going' : b.status === 'waitlist' ? 'Waiting list' : "Can't go",
      b.adults, b.kids,
      b.lines.map((l) => `${l.qty} x ${l.name}`).join('; '),
      plainDollars(b.amount_cents),
      { none: '', due: 'To pay', paid: 'Paid', refund_due: 'Refund due', refunded: 'Refunded' }[b.pay_status],
      b.arrived_adults, b.arrived_kids,
      new Date(b.answered_at).toLocaleDateString('en-AU'),
    ])
    const notAnswered = (host.not_answered ?? []).map((n) => [n, 'Not answered', '', '', '', '', '', '', '', ''])
    const csv = [head, ...rows, ...notAnswered].map((r) => r.map(csvCell).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${host.event.title.replace(/[^\w]+/g, '-').toLowerCase()}-guests.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="stack px-3.5 pb-8 pt-3" data-host-view>
      {cancelled && (
        <p className="rounded-xl px-3.5 py-3 text-sm" style={{ background: 'var(--no-bg)', color: 'var(--no)' }} data-host-cancelled>
          <b>Cancelled.</b> Everyone was told.
        </p>
      )}
      {note && <p className="rounded-xl px-3.5 py-3 text-sm" style={{ background: 'var(--yes-bg)', color: 'var(--yes)' }} role="status" data-host-note>{note}</p>}
      {error && <p className="text-sm" style={{ color: 'var(--no)' }} role="alert" data-host-error>{error}</p>}

      <section className="card grid grid-cols-3 divide-x p-0 text-center" style={{ borderColor: 'var(--line)' }} data-host-counts>
        <Count n={c.adults + c.kids} label="coming" sub={host.event.capacity ? `of ${host.event.capacity}` : partyWords(c.adults, c.kids)} id="coming" />
        <Count n={c.not_answered} label="not answered" sub={`of ${c.invited} invited`} id="not-answered" />
        <Count n={c.waitlist} label="waiting" sub={`${c.not_going} can't go`} id="waiting" />
      </section>

      {!cancelled && (
        <div className="flex flex-wrap gap-2">
          <Link href={`/calendar/events/${eventId}/check-in`} className="min-w-fit flex-1 rounded-xl px-3 py-3 text-center text-sm font-semibold text-brand-ink" style={{ background: 'var(--brand)' }} data-host-checkin>
            Check-in{c.arrived ? ` · ${c.arrived} in` : ''}
          </Link>
          <Link href={`/calendar/events/${eventId}/edit`} className="min-w-fit rounded-xl border px-3 py-3 text-sm font-semibold" style={{ borderColor: 'var(--line)' }} data-host-edit>
            Change
          </Link>
          <button onClick={exportCsv} className="min-w-fit rounded-xl border px-3 py-3 text-sm font-semibold" style={{ borderColor: 'var(--line)' }} data-host-export>
            Export
          </button>
        </div>
      )}
      {cancelled && (
        <button onClick={exportCsv} className="rounded-xl border px-3 py-3 text-sm font-semibold" style={{ borderColor: 'var(--line)' }} data-host-export>
          Export
        </button>
      )}

      {hasMoney && (
        <section className="card p-3.5" data-host-money>
          <h2 className="eyebrow mb-1.5">Money</h2>
          <p className="display text-[1.5rem] leading-none tabular-nums">{moneyShort(m.paid_cents)}</p>
          <p className="text-sm text-ink-2">
            paid by {count(m.paid, 'person', 'people')}, to the club&apos;s Stripe account
            {m.due ? ` · ${moneyShort(m.due_cents)} still to pay (${m.due})` : ''}
            {m.refunded_cents ? ` · ${moneyShort(m.refunded_cents)} refunded` : ''}
          </p>
          {m.refund_due > 0 && (
            <div className="mt-2 rounded-xl p-3 text-sm" style={{ background: 'var(--surface-2)' }} data-refunds-due>
              <b>{count(m.refund_due, 'refund')} to send: {moneyShort(m.refund_due_cents)}</b>
              <button onClick={() => void sendRefunds()} disabled={busy === 'refunds'} className="mt-2 block w-full rounded-lg px-3 py-2.5 font-semibold text-brand-ink disabled:opacity-50" style={{ background: 'var(--brand)' }} data-send-refunds>
                {busy === 'refunds' ? 'Sending…' : 'Send refunds'}
              </button>
            </div>
          )}
        </section>
      )}

      {c.not_answered > 0 && !cancelled && (
        <section className="card p-3.5" data-host-not-answered>
          <div className="sect">
            <h2 className="eyebrow">Not answered · {c.not_answered}</h2>
            <button onClick={() => void nudge()} disabled={busy === 'nudge'} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-brand-ink disabled:opacity-50" style={{ background: 'var(--brand)' }} data-host-nudge>
              {busy === 'nudge' ? 'Nudging…' : 'Nudge'}
            </button>
          </div>
          {host.not_answered ? (
            <p className="mt-1.5 text-sm text-ink-2">{host.not_answered.slice(0, 30).join(', ')}{host.not_answered.length > 30 ? ` and ${host.not_answered.length - 30} more` : ''}</p>
          ) : (
            <p className="mt-1.5 text-sm text-ink-2">People in other clubs are a number here, never a list of names.</p>
          )}
        </section>
      )}

      <People title="Going" rows={going} tz={tz} onRefund={(b) => setConfirming({ refund: b })} />
      <People title="Waiting list" rows={waiting} tz={tz} />
      <People title="Can't go" rows={out} tz={tz} onRefund={(b) => setConfirming({ refund: b })} />

      {!cancelled && (
        <section className="card p-3.5" data-host-update>
          <h2 className="eyebrow mb-1.5">Update everyone going</h2>
          <label>
            <span className="sr-only">Your update</span>
            <textarea value={update} onChange={(e) => setUpdate(e.target.value)} maxLength={1000} rows={2} placeholder="Gates open at 5. Bring a chair." className="w-full rounded-xl border px-3.5 py-3 text-base" style={{ borderColor: 'var(--line)', background: 'var(--surface)' }} data-update-text />
          </label>
          <button onClick={() => void send()} disabled={busy === 'update' || !update.trim()} className="mt-2 w-full rounded-xl px-4 py-3 font-semibold text-brand-ink disabled:opacity-50" style={{ background: 'var(--brand)' }} data-update-send>
            {busy === 'update' ? 'Sending…' : `Send to ${count(c.going + c.waitlist, 'person', 'people')}`}
          </button>
          {host.updates.length > 0 && (
            <ul className="mt-3 text-sm text-ink-2">
              {host.updates.slice(0, 5).map((u) => (
                <li key={u.id} className="border-t py-1.5" style={{ borderColor: 'var(--line-2)' }}>{u.body}</li>
              ))}
            </ul>
          )}
        </section>
      )}

      {!cancelled && (
        <button onClick={() => setConfirming('cancel')} className="rounded-xl border px-4 py-3 text-sm font-semibold" style={{ borderColor: 'var(--no)', color: 'var(--no)' }} data-host-cancel>
          Cancel the event
        </button>
      )}

      {confirming && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" style={{ background: 'rgb(0 0 0 / 0.55)' }} role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-t-2xl p-5 sm:rounded-2xl" style={{ background: 'var(--paper)', color: 'var(--ink)' }} data-host-confirm>
            {confirming === 'cancel' ? (
              <>
                <h2 className="display text-[1.375rem] leading-tight">Cancel {host.event.title}?</h2>
                <p className="mt-1 text-sm text-ink-2">
                  Everyone invited is told now{m.paid > 0 ? `, and ${count(m.paid, 'person', 'people')} get ${moneyShort(m.paid_cents)} back in full` : ''}. This can&apos;t be undone.
                </p>
                <label className="mt-3 block">
                  <span className="text-sm font-semibold">Why <span className="font-normal text-ink-3">(they see this)</span></span>
                  <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Wet weather" className="mt-1 w-full rounded-xl border px-3.5 py-3 text-base" style={{ borderColor: 'var(--line)', background: 'var(--surface)' }} data-cancel-reason />
                </label>
                <button onClick={() => void cancel()} disabled={busy === 'cancel'} className="mt-4 w-full rounded-xl px-4 py-3 font-semibold disabled:opacity-50" style={{ background: 'var(--no)', color: 'var(--no-ink)' }} data-confirm-cancel>
                  {busy === 'cancel' ? 'Cancelling…' : 'Cancel it and tell everyone'}
                </button>
              </>
            ) : (
              <>
                <h2 className="display text-[1.375rem] leading-tight">Refund {confirming.refund.name}?</h2>
                <p className="mt-1 text-sm text-ink-2">{moneyShort(confirming.refund.amount_cents)} goes back to their card from the club&apos;s Stripe account, and their place goes to the next person waiting.</p>
                <button onClick={() => void refundOne(confirming.refund)} disabled={Boolean(busy)} className="mt-4 w-full rounded-xl px-4 py-3 font-semibold text-brand-ink disabled:opacity-50" style={{ background: 'var(--brand)' }} data-confirm-refund>
                  Refund {moneyShort(confirming.refund.amount_cents)}
                </button>
              </>
            )}
            <button onClick={() => setConfirming(null)} className="mt-2 w-full rounded-xl border px-4 py-3 font-medium" style={{ borderColor: 'var(--line)' }}>
              Keep it
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function Count({ n, label, sub, id }: { n: number; label: string; sub: string; id: string }) {
  return (
    <div className="px-1.5 py-3" style={{ borderColor: 'var(--line)' }} data-count={id}>
      <p className="display text-[1.75rem] leading-none tabular-nums">{n}</p>
      <p className="mt-0.5 text-xs font-semibold">{label}</p>
      <p className="truncate text-[0.6875rem] text-ink-3">{sub}</p>
    </div>
  )
}

const PAY: Record<HostBooking['pay_status'], { words: string; tone: 'yes' | 'no' | 'plain' } | null> = {
  none: null,
  due: { words: 'To pay', tone: 'no' },
  paid: { words: 'Paid', tone: 'yes' },
  refund_due: { words: 'Refund due', tone: 'no' },
  refunded: { words: 'Refunded', tone: 'plain' },
}

function People({ title, rows, tz, onRefund }: { title: string; rows: HostBooking[]; tz: string; onRefund?: (b: HostBooking) => void }) {
  if (rows.length === 0) return null
  return (
    <section data-host-list={title}>
      <h2 className="eyebrow mb-2">{title} · {rows.length}</h2>
      <div className="card overflow-hidden">
        {rows.map((b) => {
          const pay = PAY[b.pay_status]
          return (
            <div key={b.id} className="row min-h-[3rem] px-3.5 py-2" data-host-booking={b.id}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.9375rem] font-medium">{b.name}</span>
                <span className="block truncate text-xs text-ink-3">
                  {b.status === 'not_going' ? `Answered ${gameDayShort(b.answered_at, tz)}` : partyWords(b.adults, b.kids)}
                  {b.amount_cents > 0 ? ` · ${moneyShort(b.amount_cents)}` : ''}
                  {b.checked_in_at ? ` · in at ${kickOff(b.checked_in_at, tz)}` : ''}
                </span>
              </span>
              {pay && (
                <span
                  className="flex-none rounded-full px-2.5 py-1 text-xs font-semibold"
                  style={pay.tone === 'yes' ? { background: 'var(--yes-bg)', color: 'var(--yes)' } : pay.tone === 'no' ? { background: 'var(--no-bg)', color: 'var(--no)' } : { background: 'var(--surface-2)', color: 'var(--ink-2)' }}
                  data-pay={b.pay_status}
                >
                  {pay.words}
                </span>
              )}
              {b.pay_status === 'paid' && onRefund && (
                <button onClick={() => onRefund(b)} className="tap flex-none text-xs underline underline-offset-4 text-ink-2" data-refund-one>
                  Refund
                </button>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
