'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useCurrentOrg } from '@/lib/use-current-org'
import { useFeatures } from '@/lib/features'
import { ScreenSkeleton } from '@/components/screen-skeleton'
import { gameDayShort, kickOff } from '@/lib/time'
import { count } from '@/lib/plural'

type Gap = 'no_coach' | 'no_manager' | 'under_strength'
type Team = {
  id: string
  name: string
  age_group: string | null
  season: string | null
  next: { event_id: string; starts_at: string; type: string; opponent: string | null; was_home: boolean | null; venue: string | null } | null
  roster: number
  capacity: number | null
  min_players: number | null
  coaches: number
  managers: number
  gaps: Gap[]
  attendance: { sessions: number; marked: number; there: number; rate: number | null }
  suspended: number
  suspended_names: { name: string; games_left: number; reason: string }[] | null
  stood_down: number
  stood_down_names: { name: string; since: string }[] | null
}
type View = { names: boolean; month: string; teams: Team[] }

const GAP_WORDS: Record<Gap, string> = { no_coach: 'No coach', no_manager: 'No team manager', under_strength: 'Under strength' }

/**
 * Every squad on one screen (hiro item 15; 0382): the next game, the
 * roster and its gaps, attendance this month, and who cannot play — one row
 * a squad, a filter by age group, one tap into each. Names of suspended or
 * stood-down children reach only owners and admins; anyone else who may
 * open this sees the count.
 */
export function SquadView() {
  const org = useCurrentOrg()
  const { on, loaded } = useFeatures(org?.id)
  const [data, setData] = useState<View | null | undefined>(undefined)
  const [age, setAge] = useState('')
  const [only, setOnly] = useState(false)
  const enabled = Boolean(org) && loaded && on('squad_view')

  useEffect(() => {
    if (!enabled || !org) return
    let live = true
    void createClient().rpc('squad_view' as never, { p_academy: org.id } as never).then(({ data: d }) => {
      if (live) setData((d as unknown as View | null) ?? null)
    })
    return () => {
      live = false
    }
  }, [enabled, org])

  if (!org || !loaded) return <ScreenSkeleton />
  if (!on('squad_view')) return null
  if (data === undefined) return <ScreenSkeleton />
  if (data === null) {
    return <p className="card m-5 p-5 text-center text-sm text-ink-2" data-squads-refused>The squad view is for the club&apos;s owners and admins, the President, the Secretary and the coordinators.</p>
  }

  const ages = [...new Set(data.teams.map((t) => t.age_group).filter((a): a is string => Boolean(a)))]
  const needs = (t: Team) => t.gaps.length > 0 || t.suspended > 0 || t.stood_down > 0
  const shown = data.teams.filter((t) => (!age || t.age_group === age) && (!only || needs(t)))
  const total = data.teams.reduce((n, t) => n + t.roster, 0)
  const problems = data.teams.filter(needs).length

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 p-4 pb-10" data-squads>
      <section>
        <span className="eyebrow">
          {count(data.teams.length, 'squad')} · {count(total, 'player')}
        </span>
        <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Age group" data-squads-ages>
          {['', ...ages].map((a) => (
            <button
              key={a || 'all'}
              onClick={() => setAge(a)}
              aria-pressed={age === a}
              className="min-w-fit rounded-md border px-3 py-1.5 text-sm font-semibold"
              style={age === a ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : { borderColor: 'var(--line)' }}
              data-squads-age={a || 'all'}
            >
              {a || 'All'}
            </button>
          ))}
        </div>
        {problems > 0 && (
          <label className="mt-2 flex items-center gap-2 text-sm text-ink-2">
            <input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} className="h-5 w-5" data-squads-only />
            Only the {problems} with something to fix
          </label>
        )}
      </section>

      <ul className="grid grid-cols-[minmax(0,1fr)] gap-3" data-squads-list>
        {shown.map((t) => (
          <li key={t.id} className="card overflow-hidden" style={{ borderTop: '4px solid var(--brand)' }} data-squad={t.id} data-age={t.age_group ?? ''}>
            <Link href={`/admin/teams/${t.id}`} className="block p-3.5" data-squad-open>
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="display min-w-0 truncate text-xl uppercase">{t.name}</h2>
                <span className="flex-none text-xs text-ink-2">{t.age_group ?? ''}</span>
              </div>

              <dl className="mt-2 grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
                <dt className="text-ink-3">Next game</dt>
                <dd data-squad-next>
                  {t.next ? (
                    <>
                      <b>{gameDayShort(t.next.starts_at)}</b> {kickOff(t.next.starts_at)}
                      {t.next.opponent ? ` · ${t.next.was_home === false ? 'at' : 'v'} ${t.next.opponent}` : ''}
                      {t.next.venue ? <span className="block truncate text-xs text-ink-2">{t.next.venue}</span> : null}
                    </>
                  ) : (
                    <span className="text-ink-3">Nothing scheduled</span>
                  )}
                </dd>

                <dt className="text-ink-3">Roster</dt>
                <dd data-squad-roster={t.roster}>
                  <b className="tabular-nums">{t.roster}</b>
                  {t.capacity != null ? ` of ${t.capacity}` : ''} {t.roster === 1 ? 'player' : 'players'}
                  {t.gaps.length > 0 && (
                    <span className="mt-1 flex flex-wrap gap-1">
                      {t.gaps.map((g) => (
                        <span key={g} className="rounded-full px-2 py-0.5 text-xs font-semibold" style={{ background: 'var(--no-bg)', color: 'var(--no)' }} data-squad-gap={g}>
                          {GAP_WORDS[g]}
                          {g === 'under_strength' && t.min_players ? ` (a side is ${t.min_players})` : ''}
                        </span>
                      ))}
                    </span>
                  )}
                </dd>

                <dt className="text-ink-3">{data.month}</dt>
                <dd data-squad-attendance={t.attendance.rate ?? ''}>
                  {t.attendance.rate != null ? (
                    <>
                      <b className="tabular-nums">{t.attendance.rate}%</b> there
                      <span className="block text-xs text-ink-2">
                        {t.attendance.there} of {t.attendance.marked} marks at {count(t.attendance.sessions, 'session')}
                      </span>
                    </>
                  ) : (
                    <span className="text-ink-3">{t.attendance.sessions > 0 ? `No register marked at ${count(t.attendance.sessions, 'session')}` : 'No sessions yet this month'}</span>
                  )}
                </dd>

                {(t.suspended > 0 || t.stood_down > 0) && (
                  <>
                    <dt className="text-ink-3">Cannot play</dt>
                    <dd data-squad-out>
                      {t.suspended > 0 && (
                        <span className="block" data-squad-suspended={t.suspended}>
                          <b className="tabular-nums">{t.suspended}</b> suspended
                          {t.suspended_names ? <span className="text-ink-2">: {t.suspended_names.map((s) => `${s.name} (${count(s.games_left, 'game')} left)`).join(', ')}</span> : null}
                        </span>
                      )}
                      {t.stood_down > 0 && (
                        <span className="block" data-squad-stood-down={t.stood_down}>
                          <b className="tabular-nums">{t.stood_down}</b> stood down after a head knock
                          {t.stood_down_names ? <span className="text-ink-2">: {t.stood_down_names.map((s) => s.name).join(', ')}</span> : null}
                        </span>
                      )}
                    </dd>
                  </>
                )}
              </dl>
            </Link>
          </li>
        ))}
      </ul>
      {shown.length === 0 && <p className="text-center text-sm text-ink-3">No squads here.</p>}

      <p className="text-xs text-ink-3" data-squads-how>
        Attendance is the share of register marks that were present or late at this month&apos;s past sessions; a squad nobody has marked shows no figure.
        Under strength means fewer players than a side puts on the field (4 to U7, 7 to U9, 9 to U11, 11 above).
        {data.names ? '' : ' You see how many players are suspended or stood down; their names are for the club’s owners and admins.'}
      </p>
    </div>
  )
}
