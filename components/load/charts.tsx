'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { WhenPro } from '@/components/coach-pro-lock'
import { FLAG, LOAD_GUIDE } from './effort'

export type Week = { week_of: string; load: number; sessions?: number; answers?: number }
const weekDay = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })

/**
 * Six weeks of load as bars (one series, one ink; this week the full ink,
 * the earlier ones quieter), each with its number written on it, and the
 * same numbers in a list for a screen reader.
 */
export function WeekBars({ weeks, label }: { weeks: Week[]; label: string }) {
  const W = 320, H = 120, T = 18, B = 20
  const max = Math.max(1, ...weeks.map((w) => w.load))
  const slot = W / weeks.length
  const bw = Math.min(34, slot - 10)
  return (
    <figure className="m-0" data-week-bars>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" className="block w-full" aria-label={`${label}: ${weeks.map((w) => `week of ${weekDay(w.week_of)} ${w.load}`).join(', ')}`}>
        <line x1={0} x2={W} y1={H - B} y2={H - B} stroke="var(--line)" strokeWidth={1} />
        {weeks.map((w, i) => {
          const h = Math.max(w.load > 0 ? 3 : 0, ((H - T - B) * w.load) / max)
          const x = i * slot + (slot - bw) / 2
          const now = i === weeks.length - 1
          return (
            <g key={w.week_of} data-week={w.week_of}>
              {w.load > 0 && <path d={`M ${x} ${H - B} V ${H - B - h + 4} Q ${x} ${H - B - h} ${x + 4} ${H - B - h} H ${x + bw - 4} Q ${x + bw} ${H - B - h} ${x + bw} ${H - B - h + 4} V ${H - B} Z`} fill={now ? 'var(--ink)' : 'var(--ink-3)'} />}
              <text x={x + bw / 2} y={H - B - h - 4} textAnchor="middle" fontSize={10} fontWeight={now ? 700 : 400} fill="var(--ink)">{w.load > 0 ? w.load : '–'}</text>
              <text x={x + bw / 2} y={H - 6} textAnchor="middle" fontSize={9} fill="var(--ink-3)">{now ? 'This week' : weekDay(w.week_of)}</text>
              <title>{`Week of ${weekDay(w.week_of)}: ${w.load}`}</title>
            </g>
          )
        })}
      </svg>
    </figure>
  )
}

export function FlagLine({ flag, ratio }: { flag: string; ratio?: number | null }) {
  const f = FLAG[flag] ?? FLAG.steady
  return (
    <p className="text-sm" data-load-flag={flag}>
      <span className="rounded-full px-2 py-0.5 text-xs font-semibold" style={f.tone === 'no' ? { background: 'var(--no-bg)', color: 'var(--no)' } : { background: 'var(--surface-2)', color: 'var(--ink-2)' }}>{f.word}</span>{' '}
      <span className="text-ink-2">{f.what}{ratio != null && (flag === 'spike' || flag === 'drop' || flag === 'steady') ? ` (${ratio.toFixed(1)} times the usual week.)` : ''}</span>
    </p>
  )
}

type PlayerLoad = { first: string; acute: number; chronic: number; ratio: number | null; flag: string; weeks: Week[]; recent: { event_id: string; title: string; at: string; rpe: number; minutes: number; load: number }[] }

/** On the child's card: their weeks and the flag, for the coaches and their own family. */
export function LoadCard({ playerId, teamId, orgId }: { playerId: string; teamId: string | null; orgId: string }) {
  return (
    <WhenPro teamId={teamId} feature="training_load" orgId={orgId} staffOnly>
      <Inner playerId={playerId} />
    </WhenPro>
  )
}

function Inner({ playerId }: { playerId: string }) {
  const [d, setD] = useState<PlayerLoad | null>(null)
  useEffect(() => {
    let live = true
    void createClient().rpc('player_load' as never, { p_player: playerId } as never).then(({ data, error }) => {
      if (live && !error) setD(data as unknown as PlayerLoad)
    })
    return () => {
      live = false
    }
  }, [playerId])
  if (!d || d.recent.length === 0) return null
  return (
    <section className="mt-5" id="load" data-load-card>
      <div className="sect">
        <div>
          <span className="eyebrow">Training load</span>
          <h2 className="display text-lg leading-tight">{d.first}&apos;s weeks</h2>
        </div>
      </div>
      <div className="card p-3.5">
        <WeekBars weeks={d.weeks} label={`${d.first}'s load by week`} />
        <div className="mt-2"><FlagLine flag={d.flag} ratio={d.ratio} /></div>
        <p className="mt-1 text-xs text-ink-3">Load is effort (1 to 10) times minutes. {LOAD_GUIDE}</p>
        <details className="mt-2 text-sm">
          <summary className="tap text-xs text-ink-3">The last {d.recent.length} sessions</summary>
          <ul className="mt-1 grid gap-1 tabular-nums">
            {d.recent.map((r) => (
              <li key={r.event_id} className="flex gap-2"><span className="min-w-0 flex-1 truncate">{new Date(r.at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })} · {r.title}</span><span className="flex-none text-ink-2">{r.rpe} × {r.minutes} min = {r.load}</span></li>
            ))}
          </ul>
        </details>
      </div>
    </section>
  )
}
