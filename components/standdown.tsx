'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { WhenPro } from '@/components/coach-pro-lock'

/**
 * Concussion stand-down (hiro item 29; 0465): a head knock stands a player
 * down to a return date, with return steps the club ticks. Read by the
 * club's coaches and the child's own family only.
 *
 * THE WORDS (Joey's to confirm): the length is the club's own setting,
 * default 21 days from the head knock. The screens say it is the club's
 * setting, mention the common community guidance for under-19s, and say
 * "check your association's policy". Nothing here is medical advice.
 */
export const STANDDOWN_GUIDE =
  'This is your club’s own setting, not medical advice or an official rule. Common community guidance for under-19s also asks for at least 14 days symptom-free before returning. Check your association’s policy.'

type Step = { key: string; label: string; done_at: string | null }
export type StandDown = {
  concussion_id: string
  player_id: string
  name?: string
  occurred_on: string
  status: 'active' | 'clearance_submitted' | 'cleared'
  days: number
  return_on: string
  cleared: boolean
  steps: Step[]
  can_tick?: boolean
  club_days?: number
}

const day = (iso: string) => new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })

function Steps({ s, onTick, busy }: { s: StandDown; onTick?: (step: Step) => void; busy?: boolean }) {
  const next = s.steps.findIndex((x) => !x.done_at)
  return (
    <ol className="mt-2 grid gap-1" data-standdown-steps>
      {s.steps.map((x, i) => {
        const done = Boolean(x.done_at)
        const tickable = Boolean(onTick) && x.key !== 'cleared' && (i === next || (done && (i === s.steps.length - 2 || !s.steps[i + 1]?.done_at || s.steps[i + 1]?.key === 'cleared')))
        const mark = (
          <span aria-hidden className="grid h-5 w-5 flex-none place-items-center rounded-full border text-xs font-bold"
            style={done ? { background: 'var(--yes)', color: 'var(--yes-ink)', borderColor: 'var(--yes)' } : { borderColor: 'var(--line)' }}>
            {done ? '✓' : i + 1}
          </span>
        )
        const words = (
          <span className="min-w-0 flex-1 text-left">
            {x.label}
            {done && x.done_at && <span className="text-ink-3"> · {day(x.done_at)}</span>}
            {x.key === 'cleared' && !done && <span className="text-ink-3"> · {s.status === 'clearance_submitted' ? 'a clearance is waiting for the club' : 'needs a medical clearance'}</span>}
          </span>
        )
        return (
          <li key={x.key} data-step={x.key} data-done={done ? '' : undefined}>
            {tickable ? (
              <button type="button" disabled={busy} onClick={() => onTick?.(x)} aria-pressed={done} className="flex w-full items-center gap-2 rounded-lg py-1.5 text-sm" data-tick-step={x.key}>
                {mark}{words}
              </button>
            ) : (
              <span className="flex items-center gap-2 py-1.5 text-sm">{mark}{words}</span>
            )}
          </li>
        )
      })}
    </ol>
  )
}

/** On the child's card: the return date and the steps, for the family and the club. */
export function StandDownCard({ playerId, teamId, orgId }: { playerId: string; teamId: string | null; orgId: string }) {
  return (
    <WhenPro teamId={teamId} feature="concussion_standdown" orgId={orgId} staffOnly>
      <One playerId={playerId} />
    </WhenPro>
  )
}

function One({ playerId }: { playerId: string }) {
  const [s, setS] = useState<StandDown | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    void createClient().rpc('player_standdown' as never, { p_player: playerId } as never).then(({ data }) => {
      if (live) setS((data as unknown as StandDown | null) ?? null)
    })
    return () => {
      live = false
    }
  }, [playerId])
  async function tick(step: Step) {
    if (!s) return
    setBusy(true)
    setError(null)
    const { data, error } = await createClient().rpc('tick_standdown_step' as never, { p_concussion: s.concussion_id, p_step: step.key, p_done: !step.done_at } as never)
    setBusy(false)
    if (error) return setError(error.message)
    setS({ ...s, ...(data as unknown as StandDown) })
  }
  if (!s) return null
  return (
    <section className="card mt-4 p-3.5" data-standdown-card>
      <span className="eyebrow">Concussion stand-down</span>
      <p className="mt-1 text-base font-semibold" data-standdown-until>Stand-down until {day(s.return_on)}</p>
      <p className="mt-0.5 text-sm text-ink-2">
        {s.days} days from the head knock on {day(s.occurred_on)}. No games until that date and until the club accepts a medical clearance.
      </p>
      <Steps s={s} onTick={s.can_tick ? tick : undefined} busy={busy} />
      {error && <p className="mt-1 text-sm" role="alert" style={{ color: 'var(--no)' }}>{error}</p>}
      <p className="mt-2 text-xs text-ink-3" data-standdown-guide>{STANDDOWN_GUIDE}</p>
    </section>
  )
}

/** On the squad's page: who is standing down, for its coach or manager. */
export function TeamStandDowns({ teamId, orgId }: { teamId: string; orgId?: string | null }) {
  return (
    <WhenPro teamId={teamId} feature="concussion_standdown" orgId={orgId} staffOnly line="Concussion stand-down is part of Coach Pro.">
      <Squad teamId={teamId} orgId={orgId ?? null} />
    </WhenPro>
  )
}

type Team = { club_days: number; can_set_days: boolean; players: StandDown[] }

function Squad({ teamId, orgId }: { teamId: string; orgId: string | null }) {
  const [t, setT] = useState<Team | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [days, setDays] = useState('')
  const load = useCallback(async () => {
    const { data, error } = await createClient().rpc('team_standdowns' as never, { p_team: teamId } as never)
    if (!error) setT(data as unknown as Team)
  }, [teamId])
  useEffect(() => {
    ;(async () => {
      await load()
    })()
  }, [load])

  async function tick(s: StandDown, step: Step) {
    setBusy(true)
    setError(null)
    const { error } = await createClient().rpc('tick_standdown_step' as never, { p_concussion: s.concussion_id, p_step: step.key, p_done: !step.done_at } as never)
    setBusy(false)
    if (error) return setError(error.message)
    await load()
  }
  async function saveDays() {
    if (!orgId) return
    setBusy(true)
    setError(null)
    const { error } = await createClient().rpc('set_standdown_days' as never, { p_academy: orgId, p_days: Number(days) } as never)
    setBusy(false)
    if (error) return setError(error.message)
    setEditing(false)
    await load()
  }

  if (!t) return null
  return (
    <section className="mt-6" data-team-standdowns>
      <div className="sect">
        <span className="eyebrow">Standing down</span>
        <span className="text-xs text-ink-3">{t.players.length === 0 ? 'Nobody' : `${t.players.length} ${t.players.length === 1 ? 'player' : 'players'}`}</span>
      </div>
      {t.players.length === 0 ? (
        <p className="card p-3.5 text-sm text-ink-2">Nobody is standing down. A recorded head knock starts a stand-down of {t.club_days} days.</p>
      ) : (
        <ul className="stack">
          {t.players.map((s) => (
            <li key={s.concussion_id} className="card p-3.5" data-standdown-row={s.player_id}>
              <p className="text-sm font-semibold">{s.name}</p>
              <p className="text-sm" style={{ color: 'var(--no)' }}>Stand-down until {day(s.return_on)}</p>
              <Steps s={s} onTick={(step) => void tick(s, step)} busy={busy} />
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 text-xs text-ink-3" data-standdown-setting>
        <p>
          Stand-down length: <b>{t.club_days} days</b> from the head knock.{' '}
          {t.can_set_days && !editing && (
            <button type="button" className="tap underline underline-offset-2" onClick={() => { setDays(String(t.club_days)); setEditing(true) }} data-edit-days>Change</button>
          )}
        </p>
        {editing && (
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-sm text-ink">
              Days
              <input inputMode="numeric" pattern="[0-9]*" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, '').slice(0, 3))} data-days
                className="w-16 rounded-lg border bg-transparent px-2 py-1.5 text-center text-sm tabular-nums" style={{ borderColor: 'var(--line)' }} />
            </label>
            <button type="button" disabled={busy || !days} onClick={() => void saveDays()} className="rounded-lg px-3 py-1.5 text-sm font-semibold" style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }} data-save-days>Save</button>
            <button type="button" onClick={() => setEditing(false)} className="rounded-lg border px-3 py-1.5 text-sm" style={{ borderColor: 'var(--line)' }}>Cancel</button>
          </div>
        )}
        <p className="mt-1">{STANDDOWN_GUIDE}</p>
      </div>
      {error && <p className="mt-1 text-sm" role="alert" style={{ color: 'var(--no)' }}>{error}</p>}
    </section>
  )
}
