'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { WhenPro } from '@/components/coach-pro-lock'
import { useFeatures } from '@/lib/features'

/**
 * Training load (hiro item 33; 0477): how hard a session was, 1 to 10, said
 * by the player, a parent, or the coach for the squad. Load is that number
 * times the minutes. The flags are a guide for a coach, not medical advice.
 */
export const LOAD_GUIDE = 'A guide to help a coach look twice, not medical advice.'
export const FLAG: Record<string, { word: string; what: string; tone: 'no' | 'maybe' | 'quiet' }> = {
  spike: { word: 'A spike', what: 'Much more this week than the usual week.', tone: 'no' },
  drop: { word: 'A big drop', what: 'Much less this week than the usual week.', tone: 'maybe' },
  nothing_logged: { word: 'Nothing logged', what: 'No effort logged in the last two weeks.', tone: 'quiet' },
  steady: { word: 'Steady', what: 'About the usual week.', tone: 'quiet' },
  starting: { word: 'Just started', what: 'Not enough weeks yet to compare.', tone: 'quiet' },
}
const EFFORT = ['', 'Very easy', 'Easy', 'Easy', 'Moderate', 'Moderate', 'Hard', 'Hard', 'Very hard', 'Very hard', 'As hard as it gets']
const line = { borderColor: 'var(--line)' }

export function EffortButtons({ value, onPick, busy, mark }: { value: number | null; onPick: (n: number) => void; busy?: boolean; mark?: string }) {
  return (
    <div data-effort={mark ?? ''}>
      <div className="grid grid-cols-10 gap-1" role="group" aria-label="Effort, 1 very easy to 10 as hard as it gets">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <button key={n} type="button" disabled={busy} aria-pressed={value === n} aria-label={`${n}, ${EFFORT[n]}`} onClick={() => onPick(n)} data-rpe={n}
            className="rounded-lg border py-2 text-sm font-semibold tabular-nums" style={value === n ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : line}>
            {n}
          </button>
        ))}
      </div>
      <p className="mt-1 flex justify-between text-xs text-ink-3"><span>1 very easy</span><span>{value ? EFFORT[value] : ''}</span><span>10 as hard as it gets</span></p>
    </div>
  )
}

type Row = { id: string; name: string; rpe: number | null; minutes: number; load: number | null; as: string | null }
type EventRpe = { coach?: boolean; open: boolean; players: Row[] }

/** On a session's page once it has started: a family answers for its own child; the coach for the squad. */
export function EventEffort({ eventId, teamId, orgId, started }: { eventId: string; teamId: string; orgId: string; started: boolean }) {
  if (!started) return null
  return (
    <WhenPro teamId={teamId} feature="training_load" orgId={orgId} staffOnly line="Training load is part of Coach Pro.">
      <Effort eventId={eventId} />
    </WhenPro>
  )
}

function Effort({ eventId }: { eventId: string }) {
  const [data, setData] = useState<EventRpe | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState<Record<string, string>>({})
  const load = useCallback(async () => {
    const { data, error } = await createClient().rpc('event_rpe' as never, { p_event: eventId } as never)
    if (!error) {
      const d = data as unknown as EventRpe
      setData(d)
      setTyped(Object.fromEntries(d.players.filter((p) => p.rpe != null).map((p) => [p.id, String(p.rpe)])))
    }
  }, [eventId])
  useEffect(() => {
    ;(async () => {
      await load()
    })()
  }, [load])

  async function one(player: string, rpe: number) {
    setBusy(true)
    setError(null)
    const { error } = await createClient().rpc('log_rpe' as never, { p_event: eventId, p_player: player, p_rpe: rpe } as never)
    setBusy(false)
    if (error) return setError(error.message)
    await load()
  }
  async function squad() {
    if (!data) return
    setBusy(true)
    setError(null)
    const entries = data.players.map((p) => ({ player: p.id, rpe: typed[p.id] ? Number(typed[p.id]) : null })).filter((e) => e.rpe != null || data.players.find((p) => p.id === e.player)?.rpe != null)
    const { error } = await createClient().rpc('log_squad_rpe' as never, { p_event: eventId, p_entries: entries } as never)
    setBusy(false)
    if (error) return setError(error.message)
    setOpen(false)
    await load()
  }

  if (!data || data.players.length === 0) return null
  if (!data.open && data.players.every((p) => p.rpe == null)) return null
  if (!data.coach) {
    return (
      <section className="mt-4" data-event-effort="family">
        <span className="eyebrow">How hard was it?</span>
        <div className="stack mt-1">
          {data.players.map((p) => (
            <div key={p.id} className="card p-3.5" data-effort-row={p.id}>
              <p className="text-sm font-semibold">{p.name}{p.rpe != null ? ` · ${p.rpe} of 10` : ''}</p>
              {data.open ? <div className="mt-2"><EffortButtons value={p.rpe} busy={busy} onPick={(n) => void one(p.id, n)} mark={p.id} /></div>
                : <p className="mt-1 text-xs text-ink-3">Logged {p.as === 'coach' ? 'by the coach' : p.as === 'player' ? `by ${p.name}` : 'by the family'}.</p>}
            </div>
          ))}
        </div>
        {error && <p className="mt-1 text-sm" role="alert" style={{ color: 'var(--no)' }}>{error}</p>}
        <p className="mt-1 text-xs text-ink-3">Only the coaches and your family see this.</p>
      </section>
    )
  }
  const answered = data.players.filter((p) => p.rpe != null).length
  return (
    <section className="mt-4" data-event-effort="coach">
      <div className="sect">
        <span className="eyebrow">Effort (RPE)</span>
        <span className="text-xs text-ink-3">{answered} of {data.players.length} logged</span>
      </div>
      {!open ? (
        <button type="button" className="card flex w-full items-center gap-3 px-3.5 py-3 text-left" onClick={() => setOpen(true)} data-open-effort>
          <span className="min-w-0 flex-1 text-sm">
            <span className="block font-semibold">How hard was it, 1 to 10?</span>
            <span className="block text-xs text-ink-2">Players and parents can answer themselves. Fill in the rest here.</span>
          </span>
          <span className="flex-none text-xs text-ink-3">Open</span>
        </button>
      ) : (
        <div className="card p-3.5" data-squad-effort>
          <ul className="grid gap-1.5">
            {data.players.map((p) => (
              <li key={p.id} className="flex items-center gap-2 text-sm" data-effort-row={p.id}>
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                <span className="flex-none text-xs text-ink-3">{p.minutes} min</span>
                <input inputMode="numeric" pattern="[0-9]*" aria-label={`${p.name}, effort 1 to 10`} value={typed[p.id] ?? ''} data-effort-input={p.id}
                  onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 2); setTyped((all) => ({ ...all, [p.id]: v === '' ? '' : String(Math.min(10, Math.max(1, Number(v)))) })) }}
                  className="w-14 flex-none rounded-lg border bg-transparent px-2 py-1.5 text-center tabular-nums" style={line} />
              </li>
            ))}
          </ul>
          <button type="button" className="btn mt-3 w-full" disabled={busy} onClick={() => void squad()} data-save-effort>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      )}
      {error && <p className="mt-1 text-sm" role="alert" style={{ color: 'var(--no)' }}>{error}</p>}
    </section>
  )
}

type Prompt = { event_id: string; player_id: string; title: string; type: string; starts_at: string; first: string; self: boolean }

/**
 * The quiet card on a family's Home: one session at a time that nobody has
 * answered for. Nothing — not even a request — unless the club added
 * training load; nothing from the database unless the team has Coach Pro.
 */
export function RpePrompt({ academyId }: { academyId: string }) {
  const { on, loaded } = useFeatures(academyId)
  const ask = loaded && on('training_load')
  const [prompts, setPrompts] = useState<Prompt[]>([])
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!ask) return
    let live = true
    void createClient().rpc('my_rpe_prompts' as never).then(({ data }) => {
      if (live) setPrompts((data as unknown as Prompt[] | null) ?? [])
    })
    return () => {
      live = false
    }
  }, [ask])
  const p = prompts[0]
  if (!ask || !p) return null
  const what = p.type === 'training' ? 'training' : 'the game'
  async function pick(n: number) {
    setBusy(true)
    const { error } = await createClient().rpc('log_rpe' as never, { p_event: p.event_id, p_player: p.player_id, p_rpe: n } as never)
    setBusy(false)
    if (!error) setPrompts((all) => all.slice(1))
  }
  return (
    <section className="card mt-3 p-3.5" data-rpe-prompt={p.event_id}>
      <p className="text-sm font-semibold">{p.self ? `How hard was ${what}?` : `How hard was ${what} for ${p.first}?`}</p>
      <p className="mb-2 text-xs text-ink-2">{new Date(p.starts_at).toLocaleDateString('en-AU', { weekday: 'long' })} · <Link href={`/calendar/${p.event_id}`} className="underline underline-offset-2">{p.title}</Link></p>
      <EffortButtons value={null} busy={busy} onPick={(n) => void pick(n)} mark="home" />
    </section>
  )
}
