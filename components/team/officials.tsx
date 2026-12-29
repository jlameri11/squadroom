'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ask } from '@/lib/ask'
import { Icon } from '@/components/icons'
import { useFeatures } from '@/lib/features'
import { gameDayShort, kickOff } from '@/lib/time'

/**
 * Official duties (hiro item 24; 0606; switch `official_duties`).
 *
 * For TEAM MANAGEMENT on a game: the concussion spotter, rostered from the
 * squad's adults, and who is refereeing — the league's own appointment for a
 * league game, a name the club writes in for its own. A family is not shown
 * either. The rostered person is told (no child is named), sees their duty
 * on Home and on the game, and can say they can't. Referee payments are not
 * here: they stay parked.
 */
type Officials = {
  spotter: { profile_id: string | null; name: string | null; declined: boolean } | null
  referee: { name: string | null; status?: string; from: 'league' | 'club' } | null
  in_competition: boolean
  adults: { profile_id: string; name: string; role: 'parent' | 'coach' }[]
}
const line = { borderColor: 'var(--line)' }
const FIELD = 'w-full rounded-lg border bg-transparent px-3 py-2 text-base'
export const SPOTTER_JOB = 'Watches for head knocks during the game and tells the coach straight away.'

export function EventOfficials({ eventId }: { eventId: string }) {
  const [d, setD] = useState<Officials | null | undefined>(undefined)
  const [pick, setPick] = useState('')
  const [ref, setRef] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    const { data } = await ask<Officials>('event_officials', { p_event: eventId })
    setD(data)
  }, [eventId])
  useEffect(() => {
    queueMicrotask(() => void load())
  }, [load])
  if (!d) return null

  async function set(role: 'concussion_spotter' | 'referee', profile: string | null, name: string | null) {
    setBusy(true)
    setError(null)
    const { error } = await ask('set_event_official', { p_event: eventId, p_role: role, p_profile: profile, p_name: name })
    setBusy(false)
    if (error) return setError(error)
    setPick('')
    setRef('')
    await load()
  }

  return (
    <section className="mt-4" data-officials>
      <div className="sect">
        <span className="eyebrow">Officials</span>
        <span className="text-xs text-ink-3">Team management only</span>
      </div>
      <div className="card p-3.5">
        <div data-official="concussion_spotter">
          <p className="flex items-center gap-2 text-sm font-semibold"><Icon name="warn" className="text-ink-2" /> Concussion spotter</p>
          <p className="text-xs text-ink-2">{SPOTTER_JOB}</p>
          {d.spotter ? (
            <p className="mt-1.5 flex items-baseline justify-between gap-2 text-sm">
              <span className="min-w-0 truncate">
                <b data-spotter-name>{d.spotter.name}</b>
                {d.spotter.declined && <span style={{ color: 'var(--no)' }} data-spotter-declined> · can’t do it</span>}
              </span>
              <button type="button" className="tap flex-none text-xs underline underline-offset-2 text-ink-3" disabled={busy} onClick={() => void set('concussion_spotter', null, null)} data-spotter-clear>Take off</button>
            </p>
          ) : (
            <p className="mt-1.5 text-sm text-ink-3" data-spotter-none>Nobody rostered yet.</p>
          )}
          {(!d.spotter || d.spotter.declined) && (
            <div className="mt-2 flex gap-2">
              <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Roster a spotter" className={`${FIELD} min-w-0 flex-1`} style={line} data-spotter-pick>
                <option value="">Choose one of the squad’s adults</option>
                {d.adults.map((a) => <option key={a.profile_id} value={a.profile_id}>{a.name}{a.role === 'coach' ? ' (coach)' : ''}</option>)}
              </select>
              <button type="button" className="btn flex-none" disabled={busy || !pick} onClick={() => void set('concussion_spotter', pick, null)} data-spotter-save>Roster</button>
            </div>
          )}
        </div>

        <div className="mt-3 border-t pt-3" style={{ borderColor: 'var(--line-2)' }} data-official="referee">
          <p className="flex items-center gap-2 text-sm font-semibold"><Icon name="whistle" className="text-ink-2" /> Referee</p>
          {d.in_competition ? (
            d.referee ? (
              <p className="mt-1 text-sm"><b data-referee-name>{d.referee.name}</b><span className="text-ink-3"> · appointed by the league{d.referee.status === 'offered' ? ', not yet accepted' : ''}</span></p>
            ) : (
              <p className="mt-1 text-sm text-ink-3" data-referee-none>The league has not appointed a referee to this game yet.</p>
            )
          ) : (
            <>
              {d.referee ? (
                <p className="mt-1 flex items-baseline justify-between gap-2 text-sm">
                  <b className="min-w-0 truncate" data-referee-name>{d.referee.name}</b>
                  <button type="button" className="tap flex-none text-xs underline underline-offset-2 text-ink-3" disabled={busy} onClick={() => void set('referee', null, null)} data-referee-clear>Take off</button>
                </p>
              ) : (
                <div className="mt-2 flex gap-2">
                  <input value={ref} onChange={(e) => setRef(e.target.value.slice(0, 80))} placeholder="The club referee’s name" aria-label="The club referee’s name" className={`${FIELD} min-w-0 flex-1`} style={line} data-referee-input />
                  <button type="button" className="btn flex-none" disabled={busy || !ref.trim()} onClick={() => void set('referee', null, ref)} data-referee-save>Save</button>
                </div>
              )}
            </>
          )}
        </div>
        {error && <p className="mt-2 text-sm" role="alert" style={{ color: 'var(--no)' }} data-officials-error>{error}</p>}
      </div>
    </section>
  )
}

type Duty = { event_id: string; role: 'concussion_spotter' | 'referee'; title: string; opponent: string | null; starts_at: string; team: string | null; declined: boolean }
const ROLE: Record<Duty['role'], string> = { concussion_spotter: 'Concussion spotter', referee: 'Referee' }

function useMyDuties(academyId: string | null | undefined) {
  const { on, loaded } = useFeatures(academyId ?? undefined)
  const go = Boolean(academyId) && loaded && on('official_duties')
  const [duties, setDuties] = useState<Duty[]>([])
  const load = useCallback(async () => {
    if (!academyId) return
    const { data } = await ask<Duty[]>('my_official_duties', { p_academy: academyId })
    setDuties(data ?? [])
  }, [academyId])
  useEffect(() => {
    if (go) queueMicrotask(() => void load())
  }, [go, load])
  return { duties: go ? duties : [], load }
}

/** On the game's page, for the person rostered: what the duty is, and "I can't do it". */
export function MyDutyHere({ eventId, academyId }: { eventId: string; academyId: string }) {
  const { duties, load } = useMyDuties(academyId)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const mine = duties.filter((x) => x.event_id === eventId)
  if (mine.length === 0) return null
  async function decline(role: Duty['role']) {
    setBusy(true)
    setError(null)
    const { error } = await ask('decline_official_duty', { p_event: eventId, p_role: role })
    setBusy(false)
    if (error) return setError(error)
    await load()
  }
  return (
    <>
      {mine.map((x) => (
        <section key={x.role} className="panel mt-4 p-3.5" data-my-duty={x.role} data-declined={x.declined}>
          <span className="eyebrow">Your duty</span>
          <p className="mt-1 text-base font-semibold">{x.role === 'concussion_spotter' ? 'You are the concussion spotter for this game' : 'You are refereeing this game'}</p>
          {x.role === 'concussion_spotter' && <p className="mt-0.5 text-sm text-ink-2">Watch for head knocks and tell the coach straight away. If in doubt, the player sits out.</p>}
          {x.declined ? (
            <p className="mt-2 text-sm text-ink-3" data-duty-declined>You said you can’t do it. The coach has been told.</p>
          ) : (
            <button type="button" className="btn btn-quiet mt-2.5 w-full" disabled={busy} onClick={() => void decline(x.role)} data-duty-decline>{busy ? 'Telling the coach…' : 'I can’t do it'}</button>
          )}
          {error && <p className="mt-2 text-sm" role="alert" style={{ color: 'var(--no)' }}>{error}</p>}
        </section>
      ))}
    </>
  )
}

/** On Home: the duties to come, a line each. */
export function MyDuties({ academyId }: { academyId: string }) {
  const { duties } = useMyDuties(academyId)
  const live = duties.filter((x) => !x.declined)
  if (live.length === 0) return null
  return (
    <div className="card mt-5 overflow-hidden" data-home-duties>
      {live.map((x) => (
        <Link key={`${x.event_id}:${x.role}`} href={`/calendar/${x.event_id}`} className="flex items-center gap-3 px-3.5 py-3" data-home-duty={x.event_id}>
          <Icon name={x.role === 'referee' ? 'whistle' : 'warn'} className="flex-none text-ink-2" />
          <span className="min-w-0 flex-1 text-sm">
            <span className="block font-semibold">{ROLE[x.role]}</span>
            <span className="block truncate text-xs text-ink-2">{gameDayShort(x.starts_at)} {kickOff(x.starts_at)} · {x.team ? `${x.team} ` : ''}{x.opponent ? `v ${x.opponent}` : x.title}</span>
          </span>
          <span className="flex-none text-xs text-ink-3">Open</span>
        </Link>
      ))}
    </div>
  )
}
