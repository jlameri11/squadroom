'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { ProTeamGate } from '@/components/pro-team-gate'
import { FlagLine, WeekBars, type Week } from '@/components/load/charts'
import { LOAD_GUIDE } from '@/components/load/effort'

type Player = { id: string; name: string; acute: number; chronic: number; ratio: number | null; flag: string; weeks: Week[] }
type Team = { team: { id: string; name: string }; players: Player[]; weeks: (Week & { players: number })[]; sessions: { event_id: string; title: string; type: string; starts_at: string; answered: number }[] }
const ORDER: Record<string, number> = { spike: 0, drop: 1, nothing_logged: 2, starting: 3, steady: 4 }

export function LoadLoader({ teamId }: { teamId: string }) {
  return <ProTeamGate teamId={teamId} feature="training_load" name="Training load">{() => <Screen teamId={teamId} />}</ProTeamGate>
}

function Screen({ teamId }: { teamId: string }) {
  const [t, setT] = useState<Team | null>(null)
  const [refusal, setRefusal] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    void createClient().rpc('team_load' as never, { p_team: teamId } as never).then(({ data, error }) => {
      if (!live) return
      if (error) setRefusal(error.message.length < 120 ? error.message : 'Training load is for this squad’s coach or manager.')
      else setT(data as unknown as Team)
    })
    return () => {
      live = false
    }
  }, [teamId])
  if (refusal) return <main className="mx-auto max-w-md p-6 text-center text-sm text-ink-2" data-pro-gate="refused">{refusal}</main>
  if (!t) return <div className="p-4" data-skeleton><div className="h-40 animate-pulse rounded-xl" style={{ background: 'var(--surface-2)' }} /></div>
  const players = [...t.players].sort((a, b) => (ORDER[a.flag] ?? 9) - (ORDER[b.flag] ?? 9) || a.name.localeCompare(b.name))
  const count = (f: string) => t.players.filter((p) => p.flag === f).length
  return (
    <div className="mx-auto w-full max-w-md p-3.5" data-team-load>
      <p className="text-sm text-ink-2">{t.team.name}. Load is effort (1 to 10) times minutes. {LOAD_GUIDE}</p>
      <div className="sect mt-4"><span className="eyebrow">The squad, week by week</span></div>
      <div className="card p-3.5">
        <WeekBars weeks={t.weeks} label="The squad's load by week" />
        <p className="mt-1 text-xs text-ink-3" data-load-counts>{count('spike')} with a spike · {count('drop')} with a big drop · {count('nothing_logged')} with nothing logged</p>
      </div>
      {t.sessions.length > 0 && (
        <>
          <div className="sect mt-5"><span className="eyebrow">Sessions to log</span></div>
          <ul className="card divide-y divide-[color:var(--line-2)]">
            {t.sessions.map((s) => (
              <li key={s.event_id}>
                <Link href={`/calendar/${s.event_id}`} className="flex items-center gap-3 px-3.5 py-2.5" data-load-session={s.event_id}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{s.title}</span>
                    <span className="block text-xs text-ink-2">{new Date(s.starts_at).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })} · {s.answered} of {t.players.length} logged</span>
                  </span>
                  <span className="flex-none text-xs text-ink-3">Open</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="sect mt-5"><span className="eyebrow">Players</span><span className="text-xs text-ink-3">Flags first</span></div>
      <ul className="card divide-y divide-[color:var(--line-2)]">
        {players.map((p) => (
          <li key={p.id}>
            <Link href={`/card/${p.id}#load`} className="block px-3.5 py-2.5" data-load-row={p.id} data-flag={p.flag}>
              <span className="flex items-baseline gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
                <span className="flex-none tabular-nums text-ink-2">{p.acute} this week · usual {p.chronic}</span>
              </span>
              <span className="mt-1 block"><FlagLine flag={p.flag} ratio={p.ratio} /></span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
