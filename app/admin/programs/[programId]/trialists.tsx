'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { Sheet } from '@/components/sheet'
import { money } from '@/lib/money'
import { DEFAULT_TZ } from '@/lib/time'

type OfferState = 'offered' | 'awaiting_deposit' | 'accepted' | 'declined' | 'expired'
type Trialist = {
  registration_id: string
  player_id: string
  name: string
  status: 'pending' | 'approved' | 'waitlisted'
  avg: number | null
  team_id: string | null
  team: string | null
  step: 'invited' | 'confirmed' | 'unsuccessful' | null
  offer: { id: string; squad_program_id: string; squad: string; expires_at: string; reminded_at: string | null; decline_reason: string | null; state: OfferState; deposit_paid: boolean } | null
}
type Squad = { id: string; name: string; team_id: string | null; season: string | null; fee_cents: number | null; deposit_cents: number | null; rest_by: string | null }
type Board = {
  program: { id: string; name: string; season: string | null; academy_id: string; has_form: boolean }
  waiting: number
  sessions: { id: string; starts_at: string; venue: string | null }[]
  squads: Squad[]
  counts: Record<'offered' | 'awaiting_deposit' | 'accepted' | 'deposit_paid' | 'declined' | 'expired', number>
  players: Trialist[]
}
type Action = 'invite' | 'confirm' | 'decline' | 'offer'
type Done = { action: string; done: number; skipped: number; families: number; email: 'sent' | 'not_set_up' | 'none'; emailed: number }

const inDays = (n: number) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
const shortDay = (iso: string) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })
const session = (iso: string) => new Date(iso).toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: DEFAULT_TZ })
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

const VERB: Record<Action, { button: string; title: (n: number) => string; go: (n: number) => string; done: (n: number) => string }> = {
  invite: { button: 'Invite to a session', title: (n) => `Invite ${plural(n, 'trialist')} to a session`, go: (n) => `Send ${plural(n, 'invite')}`, done: (n) => `${plural(n, 'trialist')} invited.` },
  confirm: { button: 'Confirm', title: (n) => `Confirm ${plural(n, 'trialist')}`, go: (n) => `Confirm ${n}`, done: (n) => `${plural(n, 'trialist')} confirmed.` },
  decline: { button: 'Unsuccessful', title: (n) => `Tell ${plural(n, 'family', 'families')} it is a no this time`, go: (n) => `Send to ${n}`, done: (n) => `${plural(n, 'family', 'families')} told, kindly.` },
  offer: { button: 'Make offers', title: (n) => `Offer ${plural(n, 'place')}`, go: (n) => `Send ${plural(n, 'offer')}`, done: (n) => `${plural(n, 'offer')} made.` },
}

const STATE: Record<OfferState, { label: string; bg: string; ink: string }> = {
  offered: { label: 'Offered', bg: 'var(--surface-2)', ink: 'var(--ink-2)' },
  awaiting_deposit: { label: 'Said yes · deposit to pay', bg: 'var(--surface-2)', ink: 'var(--ink-2)' },
  accepted: { label: 'Accepted', bg: 'var(--yes-bg)', ink: 'var(--yes)' },
  declined: { label: 'Declined', bg: 'var(--no-bg)', ink: 'var(--no)' },
  expired: { label: 'Expired', bg: 'var(--no-bg)', ink: 'var(--no)' },
}

/**
 * A trial's list and its offer board (hiro item 8, 0363). Tick trialists —
 * or tap a pencilled team to tick all of it — then ONE action for the lot,
 * with one confirm: invite to a session, confirm, tell them it is a no, or
 * make offers. Each sends the family a message in the app and the club's
 * own email. Below, who has answered: offered, said yes with the deposit
 * to pay, accepted, declined, expired — with a reminder for the undecided
 * and, for a place that came back, the next child in one tap.
 */
export function Trialists({ programId }: { programId: string }) {
  const [board, setBoard] = useState<Board | null | undefined>(undefined)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [asking, setAsking] = useState<Action | null>(null)
  const [squadId, setSquadId] = useState('')
  const [acceptBy, setAcceptBy] = useState(inDays(7))
  const [eventId, setEventId] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<Done | null>(null)

  const load = useCallback(async () => {
    const { data } = await createClient().rpc('trialists' as never, { p_program: programId } as never)
    setBoard((data as unknown as Board | null) ?? null)
  }, [programId])

  useEffect(() => {
    ;(async () => {
      await load()
    })()
  }, [load])

  const players = useMemo(() => board?.players ?? [], [board])
  const groups = useMemo(() => {
    const by = new Map<string, { id: string; name: string; ids: string[] }>()
    for (const p of players) {
      if (!p.team_id || !p.team) continue
      const g = by.get(p.team_id) ?? { id: p.team_id, name: p.team, ids: [] }
      g.ids.push(p.registration_id)
      by.set(p.team_id, g)
    }
    return [...by.values()].sort((a, b) => a.name.localeCompare(b.name))
  }, [players])

  if (board === undefined || board === null) return null

  const squadFor = (teamId: string | null) => board.squads.find((s) => s.team_id && s.team_id === teamId) ?? null
  function pickGroup(ids: string[], teamId: string | null) {
    const all = ids.every((id) => picked.has(id))
    setPicked(all ? new Set() : new Set(ids))
    setDone(null)
    const s = squadFor(teamId)
    if (s) setSquadId(s.id)
  }
  function toggle(id: string) {
    const next = new Set(picked)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setPicked(next)
    setDone(null)
  }
  function ask(a: Action) {
    setError(null)
    if (a === 'offer' && !squadId) setSquadId(board!.squads[0]?.id ?? '')
    if (a === 'invite' && !eventId) setEventId(board!.sessions[0]?.id ?? '')
    setAsking(a)
  }

  async function send(action: Action | 'remind', ids: string[] | null, extra: { squadProgramId?: string; acceptBy?: string; eventId?: string } = {}, key = action as string) {
    setBusy(key)
    setError(null)
    const res = await fetch('/api/offers/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ programId, action, registrationIds: ids ?? undefined, ...extra }),
    })
    const out = await res.json().catch(() => ({}))
    setBusy(null)
    if (!res.ok) return setError(out.error ?? 'That did not go through.')
    setDone(out as Done)
    setAsking(null)
    setPicked(new Set())
    await load()
  }

  const n = picked.size
  const squad = board.squads.find((s) => s.id === squadId) ?? null
  const undecided = players.filter((p) => p.offer && (p.offer.state === 'offered' || p.offer.state === 'awaiting_deposit'))
  const lapsed = players.filter((p) => p.offer && (p.offer.state === 'declined' || p.offer.state === 'expired'))
  // The next child for a place that came back: nobody offered, declined or told no yet; the same pencilled team first, then the best rated.
  const nextFor = (o: NonNullable<Trialist['offer']>) => {
    const team = board.squads.find((s) => s.id === o.squad_program_id)?.team_id ?? null
    return (
      players
        .filter((p) => p.status === 'approved' && !p.offer && p.step !== 'unsuccessful')
        .sort((a, b) => Number(b.team_id === team && team !== null) - Number(a.team_id === team && team !== null) || (b.avg ?? 0) - (a.avg ?? 0) || a.name.localeCompare(b.name))[0] ?? null
    )
  }
  const c = board.counts
  const anyOffer = players.some((p) => p.offer)

  return (
    <section className="card mb-4 p-3.5" data-trialists>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">Trialists</h2>
        <span className="text-xs text-ink-3">{plural(players.length, 'trialist')}</span>
      </div>

      {board.waiting > 0 && (
        <Link href="/admin/requests" className="mt-1 block text-sm underline underline-offset-2" style={{ color: 'var(--brand-text)' }} data-trialists-waiting>
          {plural(board.waiting, 'registration')} waiting for you to accept
        </Link>
      )}
      {!board.program.has_form && (
        <button
          onClick={async () => {
            setBusy('form')
            const { error } = await createClient().rpc('set_trial_form' as never, { p_program: programId } as never)
            setBusy(null)
            if (error) return setError(error.message)
            await load()
          }}
          disabled={busy === 'form'}
          className="tap mt-1 block text-left text-sm underline underline-offset-2"
          style={{ color: 'var(--brand-text)' }}
          data-trial-form
        >
          Use the short trial form (current club and team, preferred position)
        </button>
      )}

      {anyOffer && (
        <p className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-sm tabular-nums" data-offer-counts>
          <span><b>{c.offered + c.awaiting_deposit}</b> offered</span>
          <span><b>{c.accepted}</b> accepted</span>
          <span><b>{c.deposit_paid}</b> deposit paid</span>
          <span><b>{c.declined}</b> declined</span>
          <span><b>{c.expired}</b> expired</span>
        </p>
      )}
      {undecided.length > 0 && (
        <button
          onClick={() => send('remind', undecided.map((p) => p.registration_id))}
          disabled={busy !== null}
          className="mt-2 rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-50"
          style={{ borderColor: 'var(--brand)', color: 'var(--brand-text)' }}
          data-remind-undecided
        >
          {busy === 'remind' ? 'Reminding…' : `Remind ${undecided.length} undecided`}
        </button>
      )}

      {done && (
        <p className="mt-2 rounded-lg p-2.5 text-sm" style={{ background: 'var(--yes-bg)', color: 'var(--yes)' }} data-bulk-done={done.action} role="status">
          {done.action === 'remind' ? (done.done ? `${plural(done.done, 'reminder')} sent.` : 'Everyone undecided was reminded in the last day.') : VERB[done.action as Action].done(done.done)}
          {done.skipped ? ` ${done.skipped} left as they were.` : ''}
          {done.done > 0 && (
            <>
              {' '}
              {plural(done.families, 'parent')} got a message in the app
              {done.email === 'sent' ? ` and ${plural(done.emailed, 'email')} went out.` : done.email === 'not_set_up' ? '. Email is not set up yet, so no email was sent.' : '.'}
            </>
          )}
        </p>
      )}
      {error && !asking && <p className="mt-2 rounded-lg p-2.5 text-sm" style={{ background: 'var(--no-bg)', color: 'var(--no)' }} role="alert">{error}</p>}

      {players.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5" data-trialist-groups>
          <button onClick={() => pickGroup(players.map((p) => p.registration_id), null)} className="min-w-fit rounded-full border px-3 py-1.5 text-xs font-semibold" style={{ borderColor: 'var(--line)', color: 'var(--ink-2)' }} data-group="all">
            Everyone ({players.length})
          </button>
          {groups.map((g) => {
            const on = g.ids.every((id) => picked.has(id))
            return (
              <button
                key={g.id}
                onClick={() => pickGroup(g.ids, g.id)}
                aria-pressed={on}
                className="min-w-fit rounded-full border px-3 py-1.5 text-xs font-semibold"
                style={on ? { borderColor: 'var(--brand)', background: 'var(--brand-faint)', color: 'var(--brand-text)' } : { borderColor: 'var(--line)', color: 'var(--ink-2)' }}
                data-group={g.id}
              >
                {g.name} ({g.ids.length})
              </button>
            )
          })}
        </div>
      )}

      {n > 0 && (
        <div className="mt-2 rounded-xl p-2.5" style={{ background: 'var(--surface-2)' }} data-bulk-bar>
          <b className="text-sm">{n} ticked</b>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {(['offer', 'invite', 'confirm', 'decline'] as Action[]).map((a) => (
              <button
                key={a}
                onClick={() => ask(a)}
                className={`min-w-fit rounded-lg px-3 py-2 text-sm font-semibold ${a === 'offer' ? 'text-brand-ink' : 'border'}`}
                style={a === 'offer' ? { background: 'var(--brand)' } : { borderColor: 'var(--line)' }}
                data-bulk={a}
              >
                {VERB[a].button}
              </button>
            ))}
          </div>
        </div>
      )}

      <ul className="mt-2 divide-y" style={{ borderColor: 'var(--line-2)' }}>
        {players.map((p) => {
          const o = p.offer
          const next = o && (o.state === 'declined' || o.state === 'expired') ? nextFor(o) : null
          return (
            <li key={p.registration_id} className="py-2" data-trialist={p.registration_id} data-offer-state={o?.state ?? ''} data-step={p.step ?? ''}>
              <label className="flex items-center gap-2.5">
                <input type="checkbox" checked={picked.has(p.registration_id)} onChange={() => toggle(p.registration_id)} className="h-4 w-4 flex-none" aria-label={`Tick ${p.name}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{p.name}</span>
                  <span className="block truncate text-xs text-ink-3">
                    {[p.team ? `pencilled ${p.team}` : null, p.avg != null ? `rated ${p.avg}` : null, p.status !== 'approved' ? p.status : null, p.step === 'invited' ? 'invited' : p.step === 'confirmed' ? 'confirmed' : p.step === 'unsuccessful' ? 'told it is a no' : null]
                      .filter(Boolean)
                      .join(' · ') || 'in the trial'}
                  </span>
                </span>
                {o && (
                  <span className="flex-none rounded-full px-2.5 py-1 text-xs font-semibold" style={{ background: STATE[o.state].bg, color: STATE[o.state].ink }}>
                    {o.state === 'accepted' && o.deposit_paid ? 'Accepted · deposit paid' : STATE[o.state].label}
                  </span>
                )}
              </label>
              {o && (
                <p className="mt-0.5 pl-[1.625rem] text-xs text-ink-3">
                  {o.squad}
                  {o.state === 'offered' || o.state === 'awaiting_deposit' ? ` · answer by ${shortDay(o.expires_at)}` : ''}
                  {o.state === 'declined' && o.decline_reason ? ` · “${o.decline_reason}”` : ''}
                </p>
              )}
              {o && next && (
                <button
                  onClick={() => send('offer', [next.registration_id], { squadProgramId: o.squad_program_id, acceptBy: inDays(7) }, `next:${o.id}`)}
                  disabled={busy !== null}
                  className="ml-[1.625rem] mt-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50"
                  style={{ borderColor: 'var(--brand)', color: 'var(--brand-text)' }}
                  data-offer-next={next.registration_id}
                >
                  {busy === `next:${o.id}` ? 'Offering…' : `Offer this place to ${next.name}`}
                </button>
              )}
            </li>
          )
        })}
        {players.length === 0 && <li className="py-3 text-center text-sm text-ink-3">Nobody is in this trial yet. Families register from your club&apos;s public page.</li>}
      </ul>
      {lapsed.length > 0 && !players.some((p) => p.status === 'approved' && !p.offer && p.step !== 'unsuccessful') && (
        <p className="mt-1 text-xs text-ink-3">Every trialist has had an offer or an answer, so there is no next child for the places that came back.</p>
      )}

      {asking && (
        <Sheet onClose={() => setAsking(null)}>
          <div className="p-4" data-bulk-confirm={asking}>
            <h2 className="display text-[1.375rem] leading-tight">{VERB[asking].title(n)}</h2>
            {asking === 'offer' && (
              <div className="stack mt-3">
                <label className="text-sm">
                  <span className="text-ink-2">A place in</span>
                  <select value={squadId} onChange={(e) => setSquadId(e.target.value)} className="mt-0.5 w-full rounded-lg border border-[var(--line)] p-2" data-offer-squad>
                    {board.squads.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm">
                  <span className="text-ink-2">Answer by</span>
                  <input type="date" value={acceptBy} min={inDays(0)} max={inDays(60)} onChange={(e) => setAcceptBy(e.target.value)} className="mt-0.5 w-full rounded-lg border border-[var(--line)] p-2" data-offer-by />
                </label>
                {board.squads.length === 0 ? (
                  <p className="text-sm" style={{ color: 'var(--no)' }}>Open a squad program first: a place has to be in one.</p>
                ) : (
                  squad && (
                    <p className="text-sm text-ink-2" data-offer-fee>
                      {squad.fee_cents
                        ? squad.deposit_cents
                          ? `The fee is ${money(squad.fee_cents)}: a deposit of ${money(squad.deposit_cents)} holds the place, the rest of ${money(squad.fee_cents - squad.deposit_cents)}${squad.rest_by ? ` by ${shortDay(squad.rest_by + 'T12:00:00')}` : ' later'}.`
                          : `The fee is ${money(squad.fee_cents)}. No deposit is set, so accepting takes the place at once.`
                        : 'No fee is set for this squad, so accepting takes the place at once.'}
                    </p>
                  )
                )}
              </div>
            )}
            {asking === 'invite' &&
              (board.sessions.length === 0 ? (
                <p className="mt-3 text-sm" style={{ color: 'var(--no)' }}>Add a trial session first: there is nothing to invite them to yet.</p>
              ) : (
                <label className="mt-3 block text-sm">
                  <span className="text-ink-2">Session</span>
                  <select value={eventId} onChange={(e) => setEventId(e.target.value)} className="mt-0.5 w-full rounded-lg border border-[var(--line)] p-2" data-invite-session>
                    {board.sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {session(s.starts_at)}
                        {s.venue ? ` · ${s.venue}` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            {asking === 'decline' && <p className="mt-3 text-sm text-ink-2">They get your “unsuccessful” email, which thanks them and is kind. They stay on this list, so a slip is undone by confirming.</p>}
            <p className="mt-3 text-xs text-ink-3">Each family gets a message in the app and your club&apos;s email. The message never names a child; the email, to the child&apos;s own parent, does.</p>
            {error && <p className="mt-2 rounded-lg p-2.5 text-sm" style={{ background: 'var(--no-bg)', color: 'var(--no)' }} role="alert">{error}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                onClick={() => send(asking, [...picked], asking === 'offer' ? { squadProgramId: squadId, acceptBy } : asking === 'invite' ? { eventId } : {})}
                disabled={busy !== null || (asking === 'offer' && !squadId) || (asking === 'invite' && board.sessions.length === 0)}
                className="min-w-fit flex-1 rounded-xl px-4 py-3 font-semibold text-brand-ink disabled:opacity-50"
                style={{ background: 'var(--brand)' }}
                data-bulk-go
              >
                {busy === asking ? 'Sending…' : VERB[asking].go(n)}
              </button>
              <button onClick={() => setAsking(null)} className="min-w-fit rounded-xl border px-4 py-3 text-sm" style={{ borderColor: 'var(--line)' }}>
                Cancel
              </button>
            </div>
          </div>
        </Sheet>
      )}
    </section>
  )
}
