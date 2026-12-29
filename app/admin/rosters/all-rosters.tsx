'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { DEFAULT_TZ } from '@/lib/time'
import { count } from '@/lib/plural'
import { toCsv } from '@/lib/csv'
import { rosterRows, rosterFilled, type ClubRosters } from '@/lib/rosters'

/**
 * Hiro item 14 (0379): every roster of the club in one place. Under the
 * fortnight's gaps — every job and duty of every squad by day, who is on
 * each, who has done what this year, and the whole thing as a file.
 * `club_rosters` answers null without the `rosters` switch and to anybody who
 * does not run the club or its volunteers; this draws nothing for null.
 */
export function AllRosters({ orgId, timezone }: { orgId: string; timezone?: string | null }) {
  const [data, setData] = useState<ClubRosters | null | undefined>(undefined)
  const [weeks, setWeeks] = useState(8)
  const [team, setTeam] = useState('')
  const [open, setOpen] = useState(false)

  useEffect(() => {
    let live = true
    const from = new Date().toLocaleDateString('en-CA', { timeZone: timezone || DEFAULT_TZ })
    const [y, m, d] = from.split('-').map(Number)
    const to = new Date(Date.UTC(y, m - 1, d + weeks * 7)).toISOString().slice(0, 10)
    void createClient().rpc('club_rosters' as never, { p_academy: orgId, p_from: from, p_to: to } as never).then(({ data: got, error }) => {
      if (live) setData(error ? null : (got as unknown as ClubRosters | null))
    })
    return () => { live = false }
  }, [orgId, timezone, weeks])

  const events = useMemo(() => (data?.events ?? []).filter((e) => !team || e.team_id === team || (e.ground_day && team === 'ground')), [data, team])
  if (!data) return null

  const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })
  const time = (iso: string) => new Date(iso).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', timeZone: timezone || DEFAULT_TZ })
  const days = [...new Set(events.map((e) => e.date))]
  const total = rosterFilled(events)

  function download() {
    const blob = new Blob([toCsv(rosterRows(data!.events))], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `rosters-${data!.from}-to-${data!.to}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  return (
    <div data-all-rosters>
      <section className="card mt-3 p-3.5" data-roster-all={events.length}>
        <div className="sect">
          <span className="eyebrow">Everything rostered</span>
          <span className="text-xs text-ink-3" data-roster-total>{total.filled} of {total.spots} filled</span>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <label className="min-w-0 flex-1 text-sm">
            <span className="sr-only">Which squad</span>
            <select value={team} onChange={(e) => setTeam(e.target.value)} className="w-full rounded-lg border p-2 text-sm" style={{ borderColor: 'var(--line)' }} data-roster-team>
              <option value="">Every squad and ground</option>
              <option value="ground">Ground days only</option>
              {data.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <label className="text-sm">
            <span className="sr-only">How far ahead</span>
            <select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} className="rounded-lg border p-2 text-sm" style={{ borderColor: 'var(--line)' }} data-roster-weeks>
              <option value={2}>2 weeks</option>
              <option value={8}>8 weeks</option>
              <option value={26}>6 months</option>
            </select>
          </label>
        </div>

        {events.length === 0 ? (
          <p className="mt-3 text-sm text-ink-2" data-roster-empty>
            Nothing is rostered {team ? 'here ' : ''}in the next {count(weeks, 'week')}. A coach sets a squad&apos;s duties on its page; jobs are added on a game or a ground day.
          </p>
        ) : (
          <div className="mt-2">
            {days.map((d) => (
              <div key={d} className="mt-3 first:mt-1" data-roster-day={d}>
                <h3 className="eyebrow">{day(d)}</h3>
                <ul className="mt-1 flex flex-col divide-y divide-[var(--line-2)]">
                  {events.filter((e) => e.date === d).map((e) => (
                    <li key={e.event_id} className="py-2.5" data-roster-event={e.event_id}>
                      <Link href={`/calendar/${e.event_id}`} className="flex items-baseline justify-between gap-2">
                        <span className="min-w-0 truncate font-semibold">
                          {e.ground_day ? (e.venue ?? e.title) : `${e.team ?? e.title}${e.opponent ? ` v ${e.opponent}` : ''}`}
                        </span>
                        <span className="flex-none text-xs text-ink-3">{e.ground_day ? 'Ground day' : time(e.starts_at)}</span>
                      </Link>
                      <ul className="mt-1 flex flex-col gap-0.5 text-sm">
                        {e.jobs.map((j) => (
                          <li key={j.id} className="flex items-baseline justify-between gap-3" data-roster-job>
                            <span className="text-ink-2">{j.title}</span>
                            <span className="min-w-0 text-right">
                              {j.helpers.length > 0 ? j.helpers.join(', ') : ''}
                              {j.helpers.length < j.spots && (
                                <span style={{ color: 'var(--accent)' }}>{j.helpers.length > 0 ? ' · ' : ''}{j.spots - j.helpers.length} open</span>
                              )}
                            </span>
                          </li>
                        ))}
                        {e.duties.map((du) => (
                          <li key={du.id} className="flex items-baseline justify-between gap-3" data-roster-duty>
                            <span className="text-ink-2">{du.title}</span>
                            <span className="min-w-0 text-right">
                              {du.family ?? `${du.player}'s family`}
                              {du.swap_asked && <span style={{ color: 'var(--accent)' }}> · swap asked</span>}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
        {data.events.length > 0 && (
          <button onClick={download} className="btn btn-quiet mt-3 w-full" data-roster-download>Download as a spreadsheet</button>
        )}
      </section>

      <section className="card mt-3 p-3.5" data-roster-tally>
        <div className="sect">
          <span className="eyebrow">Who has done what</span>
          <span className="text-xs text-ink-3">since 1 January</span>
        </div>
        {data.helpers.length === 0 && data.duty_families.length === 0 ? (
          <p className="mt-2 text-sm text-ink-2">Nobody has had a job or a duty yet this year.</p>
        ) : (
          <>
            <p className="mt-2 text-sm" data-roster-yet={data.families_yet_to_help}>
              {data.families_yet_to_help === 0
                ? 'Every family on a squad has had a turn.'
                : `${count(data.families_yet_to_help, 'player')}’ ${data.families_yet_to_help === 1 ? 'family has' : 'families have'} had no job or duty yet.`}
            </p>
            <button onClick={() => setOpen((v) => !v)} className="tap mt-1 text-xs font-semibold underline underline-offset-4" aria-expanded={open} data-roster-tally-open>
              {open ? 'Hide the list' : `Show ${count(data.helpers.length + data.duty_families.length, 'name')}`}
            </button>
            {open && (
              <div className="mt-2 text-sm">
                {data.helpers.length > 0 && (
                  <>
                    <h3 className="eyebrow">Jobs</h3>
                    <ul className="mt-1 flex flex-col divide-y divide-[var(--line-2)]">
                      {data.helpers.map((h, i) => (
                        <li key={i} className="flex items-baseline justify-between gap-3 py-1.5" data-tally-helper>
                          <span className="min-w-0 truncate">{h.name}</span>
                          <span className="flex-none text-xs tabular-nums text-ink-2">{h.done} done{h.coming > 0 ? ` · ${h.coming} coming` : ''}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {data.duty_families.length > 0 && (
                  <>
                    <h3 className="eyebrow mt-3">Duties, by player&apos;s family</h3>
                    <ul className="mt-1 flex flex-col divide-y divide-[var(--line-2)]">
                      {data.duty_families.map((f, i) => (
                        <li key={i} className="flex items-baseline justify-between gap-3 py-1.5" data-tally-family>
                          <span className="min-w-0 truncate">{f.player}{f.team ? <span className="text-ink-3"> · {f.team}</span> : null}</span>
                          <span className="flex-none text-xs tabular-nums text-ink-2">{f.done} done{f.coming > 0 ? ` · ${f.coming} coming` : ''}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  )
}
