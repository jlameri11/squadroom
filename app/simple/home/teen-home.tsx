'use client'

import { useState } from 'react'
import Link from 'next/link'
import { WhyOut } from '@/components/why-out'
import { plainRefusal } from '@/lib/offline/outbox'
import { sendOrQueue } from '@/lib/offline/use-outbox'
import { Block, Quiet, whenLine } from './block'

export type PlayerHome = {
  player: { id: string; first_name: string; name: string; team_id: string | null; team: string | null; number: number | null } | null
  academy?: { id: string; name: string; logo_url: string | null; timezone: string }
  next?: { id: string; type: string; title: string; starts_at: string; venue: string | null; status: 'yes' | 'no' | 'maybe' | null; by_name: string | null; by_me: boolean | null }[]
  stats?: { games: number; goals: number; assists: number; minutes: number; potm: number }
  effort?: { to_log: { id: string; title: string; starts_at: string; type: string }[] }
  plan?: { id: string; version: number; status: 'shared' | 'agreed'; goals: { id: string; goal: string; measure?: string; target_on?: string }[]; review_on: string | null } | null
  development?: { id: string; term: string | null; body: string; published_at: string | null }[]
  potm_votes_open?: { id: string; title: string }[]
  highlights?: { mine: number; new_feedback: number }
  status?: string
  adult?: boolean
}

/**
 * A 13–17 player's own Home (0571): the lean Home a parent has, trimmed to
 * what a teenager may do. Coming up with Going / Out — and who answered,
 * because a parent's answer and theirs are the family's one answer (0283);
 * a number for how hard training was (into the squad's training load,
 * where the club has it); their season; their development plan and what
 * the coach has shared with the family. No money, no forms, nothing to register, nobody's
 * contact details: the function this is drawn from holds none of them.
 *
 * An answer goes through the same outbox as a parent's, so a tap in a car
 * park with no signal is kept and sent later.
 */
export function TeenHome({ data, tz, onChanged }: { data: PlayerHome; tz: string; onChanged: () => void }) {
  const next = data.next ?? []
  const toLog = data.effort?.to_log ?? []
  const s = data.stats
  const reports = data.development ?? []
  const votes = data.potm_votes_open ?? []

  return (
    <div data-teen-home={data.player?.id}>
      {next.length === 0 ? (
        <Quiet id="next">Nothing coming up. <Link href="/calendar" className="tap underline underline-offset-2">Fixtures</Link></Quiet>
      ) : (
        <Block id="next" title="Coming up">
          <div className="stack">
            {next.slice(0, 3).map((e) => (
              <Session key={e.id + (e.status ?? '-')} event={e} tz={tz} onChanged={onChanged} />
            ))}
          </div>
        </Block>
      )}

      {(toLog.length > 0 || votes.length > 0) && (
        <Block id="todo" title="To do" count={toLog.length + votes.length}>
          <div className="stack">
            {toLog.slice(0, 2).map((e) => (
              <Effort key={e.id} event={e} tz={tz} onChanged={onChanged} />
            ))}
            {votes.map((v) => (
              <Link key={v.id} href={`/calendar/${v.id}`} className="card row min-h-[3rem] px-3.5 py-2" data-teen-vote={v.id}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.9375rem] font-medium">Vote for Player of the Match</span>
                  <span className="block truncate text-xs text-ink-3">{v.title}</span>
                </span>
                <span className="flex-none text-lg text-ink-3" aria-hidden>›</span>
              </Link>
            ))}
          </div>
        </Block>
      )}

      <Block id="me" title="My season">
        <div className="card p-3.5" data-teen-stats>
          <div className="grid grid-cols-4 text-center">
            {([['Games', s?.games], ['Goals', s?.goals], ['Assists', s?.assists], ['Minutes', s?.minutes]] as const).map(([label, n]) => (
              <div key={label}>
                <p className="display text-[1.5rem] leading-none tabular-nums">{n ?? 0}</p>
                <p className="mt-0.5 text-xs text-ink-3">{label}</p>
              </div>
            ))}
          </div>
          {data.plan && data.plan.goals.length > 0 && (
            <div className="mt-3 border-t pt-2.5 text-sm" style={{ borderColor: 'var(--line-2)' }} data-teen-plan>
              <b className="block">My development plan{data.plan.status === 'shared' ? ' · waiting for your parent to agree' : ''}</b>
              <ul className="mt-1 list-disc pl-5 text-ink-2">
                {data.plan.goals.slice(0, 4).map((g) => <li key={g.id}>{g.goal}</li>)}
              </ul>
            </div>
          )}
          {reports[0] && (
            <p className="mt-3 border-t pt-2.5 text-sm text-ink-2" style={{ borderColor: 'var(--line-2)' }} data-teen-report>
              <b className="block text-ink">From your coach{reports[0].term ? ` · ${reports[0].term}` : ''}</b>
              <span className="line-clamp-3 whitespace-pre-wrap">{reports[0].body}</span>
            </p>
          )}
          <Link href="/highlights" className="tap mt-3 block text-sm underline underline-offset-4" style={{ color: 'var(--brand-text)' }} data-teen-highlights>
            My highlights{data.highlights?.mine ? ` · ${data.highlights.mine}` : ''}{data.highlights?.new_feedback ? ' · new feedback' : ''}
          </Link>
        </div>
      </Block>
    </div>
  )
}

function Session({ event: e, tz, onChanged }: { event: NonNullable<PlayerHome['next']>[number]; tz: string; onChanged: () => void }) {
  const [status, setStatus] = useState(e.status)
  const [mine, setMine] = useState(Boolean(e.by_me))
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function answer(going: boolean, note?: string) {
    if (!going && !note?.trim()) return setAsking(true)
    setAsking(false)
    setError(null)
    const before = { status, mine }
    setStatus(going ? 'yes' : 'no')
    setMine(true)
    const outcome = await sendOrQueue({ kind: 'rpc', fn: 'player_answer', args: { p_event: e.id, p_going: going, p_note: note?.trim() || null } })
    if (outcome.status === 'refused') {
      setStatus(before.status)
      setMine(before.mine)
      return setError(plainRefusal(outcome.error))
    }
    if (outcome.status === 'sent') onChanged()
  }

  return (
    <article className="card p-3.5" data-teen-event={e.id}>
      <Link href={`/calendar/${e.id}`} className="block">
        <span className={`typechip ${e.type === 'training' ? '' : 'match'}`}>{e.type}</span>
        <span className="mt-1.5 block truncate font-semibold leading-snug">{e.title}</span>
        <span className="block truncate text-sm text-ink-2 tabular-nums">
          {whenLine(e.starts_at, tz)}
          {e.venue ? ` · ${e.venue}` : ''}
        </span>
      </Link>
      <div className="kidrow mt-3">
        <span className="who w-[4.5rem] flex-none truncate">
          You
          {status && (
            <span className="block truncate text-[0.6875rem] font-normal text-ink-3" data-teen-said>
              {mine ? 'you said' : `${e.by_name ?? 'a parent'} said`}
            </span>
          )}
        </span>
        <div className="rsvp">
          {(['yes', 'no'] as const).map((v) => (
            <button key={v} data-v={v} aria-pressed={status === v} onClick={() => void answer(v === 'yes')} className="py-2.5">
              {v === 'yes' ? 'Going' : 'Out'}
            </button>
          ))}
        </div>
      </div>
      {asking && (
        <div className="mt-2">
          <WhyOut childName="you" onSave={(note) => void answer(false, note)} onCancel={() => setAsking(false)} />
        </div>
      )}
      {error && <p className="mt-2 text-xs" style={{ color: 'var(--no)' }} role="alert">{error}</p>}
    </article>
  )
}

/** How hard was it, 1 to 10: one tap, and it is gone from To do. */
function Effort({ event: e, tz, onChanged }: { event: { id: string; title: string; starts_at: string }; tz: string; onChanged: () => void }) {
  const [sent, setSent] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  async function log(rpe: number) {
    setSent(rpe)
    setError(null)
    const outcome = await sendOrQueue({ kind: 'rpc', fn: 'log_training_effort', args: { p_event: e.id, p_rpe: rpe } })
    if (outcome.status === 'refused') {
      setSent(null)
      return setError(plainRefusal(outcome.error))
    }
    if (outcome.status === 'sent') onChanged()
  }
  return (
    <div className="card p-3.5" data-teen-effort={e.id}>
      <p className="text-[0.9375rem] font-medium leading-snug">How hard was {e.title}?</p>
      <p className="text-xs text-ink-3">{whenLine(e.starts_at, tz)} · 1 is easy, 10 is everything you had</p>
      <div className="mt-2 grid grid-cols-5 gap-1.5" role="group" aria-label="Effort from 1 to 10">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
          <button
            key={n}
            onClick={() => void log(n)}
            aria-pressed={sent === n}
            className="h-11 rounded-xl border text-base font-semibold tabular-nums"
            style={sent === n ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : { borderColor: 'var(--line)' }}
            data-rpe={n}
          >
            {n}
          </button>
        ))}
      </div>
      {error && <p className="mt-2 text-xs" style={{ color: 'var(--no)' }} role="alert">{error}</p>}
    </div>
  )
}
