'use client'

import { useCallback, useEffect, useState } from 'react'
import { ask } from '@/lib/ask'
import { gameDayShort } from '@/lib/time'

/**
 * Attendance with reasons and staff-only tags (hiro item 18; 0601; switch
 * `attendance_reasons`). The register (0099) is untouched: this says WHY
 * beside a mark, and keeps short tags only the staff read. A family sees
 * their own child's marks and reasons on the card, never a tag.
 */
type Status = 'present' | 'absent' | 'late' | 'excused'
type Row = { player_id: string; name: string; status: Status; reason: string | null; reason_note: string | null; tags: string[]; family_said: string | null }
type Details = { reasons: string[]; tags: string[]; players: Row[] }

export const REASON: Record<string, string> = {
  sick: 'Sick', injured: 'Injured', away: 'Away', school: 'School', family: 'Family', transport: 'No lift', weather: 'Weather', not_said: 'Didn’t say', other: 'Other',
}
const STATUS: Record<Status, string> = { present: 'Here', late: 'Late', absent: 'Absent', excused: 'Excused' }
const line = { borderColor: 'var(--line)' }

/** Under the register, for the coach: closed until asked for, so it reads the register as it is now. */
export function AttendanceReasons({ eventId }: { eventId: string }) {
  const [open, setOpen] = useState(false)
  const [d, setD] = useState<Details | null | undefined>(undefined)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    const { data } = await ask<Details>('attendance_details', { p_event: eventId })
    setD(data)
  }, [eventId])
  useEffect(() => {
    if (open) queueMicrotask(() => void load())
  }, [open, load])

  async function save(r: Row, next: Partial<Pick<Row, 'reason' | 'tags'>>) {
    setBusy(r.player_id)
    setError(null)
    const { error } = await ask('set_attendance_detail', {
      p_event: eventId, p_player: r.player_id, p_reason: 'reason' in next ? next.reason : r.reason, p_reason_note: r.reason_note, p_tags: next.tags ?? r.tags,
    })
    setBusy(null)
    if (error) setError(error)
    await load()
  }

  const missed = d?.players.filter((p) => p.status !== 'present') ?? []
  const came = d?.players.filter((p) => p.status === 'present') ?? []
  return (
    <section className="mt-4" data-attendance-reasons>
      <button type="button" className="btn btn-quiet w-full" aria-expanded={open} onClick={() => setOpen(!open)} data-reasons-toggle>
        {open ? 'Hide reasons and tags' : 'Reasons and tags'}
      </button>
      {open && d === null && <p className="card mt-2 p-3.5 text-sm text-ink-2">The register’s reasons are for the squad’s coach.</p>}
      {open && d && d.players.length === 0 && <p className="card mt-2 p-3.5 text-sm text-ink-2" data-reasons-empty>Mark the register first. Then say why somebody missed it, and tag what the staff should know.</p>}
      {open && d && d.players.length > 0 && (
        <div className="stack mt-2">
          {[...missed, ...came].map((r) => (
            <div key={r.player_id} className="card p-3.5" data-reason-row={r.player_id} data-status={r.status}>
              <div className="flex items-baseline justify-between gap-2">
                <p className="min-w-0 truncate text-sm font-semibold">{r.name}</p>
                <span className="flex-none text-xs" style={{ color: r.status === 'absent' ? 'var(--no)' : 'var(--ink-3)' }}>{STATUS[r.status]}</span>
              </div>
              {r.family_said && <p className="mt-0.5 text-xs text-ink-2" data-family-said>The family said: {r.family_said}</p>}
              {r.status !== 'present' && (
                <label className="mt-2 block text-xs text-ink-2">
                  Why
                  <select value={r.reason ?? ''} disabled={busy === r.player_id} onChange={(e) => void save(r, { reason: e.target.value || null })}
                          className="mt-0.5 w-full rounded-lg border bg-transparent px-3 py-2 text-base" style={line} data-reason-select>
                    <option value="">No reason yet</option>
                    {d.reasons.map((k) => <option key={k} value={k}>{REASON[k] ?? k}</option>)}
                  </select>
                </label>
              )}
              <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={`Staff tags for ${r.name}`}>
                {d.tags.map((t) => {
                  const has = r.tags.includes(t)
                  return (
                    <button key={t} type="button" aria-pressed={has} disabled={busy === r.player_id} data-tag={t}
                            onClick={() => void save(r, { tags: has ? r.tags.filter((x) => x !== t) : [...r.tags, t] })}
                            className="rounded-full border px-2.5 py-1 text-xs"
                            style={has ? { background: 'var(--ink)', borderColor: 'var(--ink)', color: 'var(--paper)' } : line}>
                      {t}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
          <p className="text-xs text-ink-3" data-reasons-privacy>A family sees their own child’s marks and reasons on the player card. Tags are for the staff only.</p>
        </div>
      )}
      {error && <p className="mt-2 text-sm" role="alert" style={{ color: 'var(--no)' }}>{error}</p>}
    </section>
  )
}

type History = {
  first: string; staff: boolean
  counts: { marked: number; present: number; late: number; absent: number; excused: number; pct: number | null }
  reasons: Record<string, number>
  sessions: { event_id: string; title: string; type: string; starts_at: string; status: Status; reason: string | null; reason_note: string | null; tags?: string[] }[]
}

/** On the player card: a player's attendance, with why. Nothing unless the club added it and the card is theirs to read. */
export function PlayerAttendance({ playerId }: { playerId: string }) {
  const [h, setH] = useState<History | null>(null)
  const [all, setAll] = useState(false)
  useEffect(() => {
    let live = true
    void ask<History>('player_attendance', { p_player: playerId }).then(({ data }) => {
      if (live) setH(data)
    })
    return () => {
      live = false
    }
  }, [playerId])
  if (!h || h.counts.marked === 0) return null
  const reasons = Object.entries(h.reasons).sort((a, b) => b[1] - a[1])
  return (
    <section className="mt-6" data-player-attendance>
      <div className="sect">
        <span className="eyebrow">Attendance</span>
        <span className="text-xs text-ink-3">{h.counts.marked} {h.counts.marked === 1 ? 'session' : 'sessions'} marked</span>
      </div>
      <div className="card p-3.5">
        <p className="flex items-baseline gap-2">
          <span className="score text-3xl" data-attendance-pct>{h.counts.pct ?? 0}%</span>
          <span className="text-sm text-ink-2">there · {h.counts.present} on time, {h.counts.late} late, {h.counts.absent} absent, {h.counts.excused} excused</span>
        </p>
        {reasons.length > 0 && (
          <p className="mt-1.5 text-sm text-ink-2" data-attendance-reasons>
            Why: {reasons.map(([k, n]) => `${REASON[k] ?? k} ${n}`).join(' · ')}
          </p>
        )}
        <ul className="mt-2.5 grid gap-1.5 border-t pt-2.5" style={{ borderColor: 'var(--line-2)' }}>
          {h.sessions.slice(0, all ? 40 : 6).map((s) => (
            <li key={s.event_id} className="text-sm" data-attendance-session={s.event_id}>
              <span className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate">{gameDayShort(s.starts_at)} · {s.title}</span>
                <span className="flex-none text-xs" style={{ color: s.status === 'absent' ? 'var(--no)' : 'var(--ink-3)' }}>
                  {STATUS[s.status]}{s.reason ? ` · ${REASON[s.reason] ?? s.reason}` : ''}
                </span>
              </span>
              {s.tags && s.tags.length > 0 && <span className="block text-xs text-ink-3" data-attendance-tags>Staff: {s.tags.join(', ')}</span>}
            </li>
          ))}
        </ul>
        {h.sessions.length > 6 && !all && <button type="button" className="tap mt-2 text-xs underline underline-offset-2 text-ink-3" onClick={() => setAll(true)}>Show all {h.sessions.length}</button>}
        {h.staff && <p className="mt-2 text-xs text-ink-3">Tags are for the staff only. The family sees the marks and the reasons.</p>}
      </div>
    </section>
  )
}
