'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { EnterResult } from '@/app/calendar/league-games-list'
import { EnterTeam } from '@/app/competitions/enter-team'
import { Sheet } from '@/components/sheet'
import type { DeskRun } from '@/lib/desk/commands'
import { refreshDesk, type DeskData } from '@/lib/desk/use-desk-data'
import { plainRefusal } from '@/lib/offline/outbox'
import { count } from '@/lib/plural'
import { createClient } from '@/lib/supabase/client'
import { zonedToUtc } from '@/lib/time'

/**
 * The desk's actions, each behind ONE confirm (the Club desk, 20 Dec 2026).
 *
 * "Approve all", "Send a reminder", "Nudge", "Close the ground": the buttons
 * in Needs you and the "Do anything" bar both end here, so there is one way
 * each is done and one sentence asked before it. Nothing in this file is a
 * new power — every one calls what the app already calls:
 *
 *   approve       /api/join/approve and /api/register/approve (the routes
 *                 Admin → Waiting and Registrations use) and, for a program,
 *                 the same update the program's own screen makes;
 *   remind        remind_who_owes (0338: the Treasurer's button for what the
 *                 nightly sweep does on fixed days);
 *   nudge         nudge_non_responders (the game page's Chase);
 *   close         close_ground (Grounds → "Close this ground today").
 *
 * The database decides who may. A refusal is said in a sentence.
 */
export type DeskTask = DeskRun & { confirm?: string }

export function DeskActionSheet({ task, data, onClose }: { task: DeskTask; data: DeskData; onClose: () => void }) {
  const org = data.org
  if (!org) return null

  if (task.kind === 'approve_all') return <ApproveAll data={data} academyId={org} onClose={onClose} />
  if (task.kind === 'new_game') return <NewGame data={data} academyId={org} teamId={task.team} onClose={onClose} />
  if (task.kind === 'enter_result') {
    const game = (data.league?.results ?? []).find((g) => g.id === task.id)
    if (!game) return null
    return <EnterResult game={game} onClose={onClose} onSaved={() => { refreshDesk(); onClose() }} />
  }
  if (task.kind === 'enter_team') {
    const competitions = data.games.state === 'ready' ? data.games.data.competitions : data.home?.organiser?.competitions ?? []
    const current = data.games.state === 'ready' ? data.games.data.current : data.home?.organiser?.current ?? null
    return <EnterTeam competitions={competitions} current={current ?? null} onClose={onClose} onEntered={refreshDesk} />
  }

  if (task.kind === 'remind_owing') {
    return (
      <Confirm
        id="remind"
        title="Send a payment reminder"
        ask={task.confirm ?? 'Send a reminder to every family that owes? Each is told once today; a family that named a day to pay by is left until then.'}
        go="Send the reminder"
        onClose={onClose}
        run={async () => {
          const { data: r, error } = await createClient().rpc('remind_who_owes', { p_academy: org })
          if (error) throw new Error(error.code === '42501' ? 'Only the people who run the club’s money can send a reminder.' : error.message)
          const { sent, owing, held } = r as unknown as { sent: number; owing: number; held: number }
          const later = held > 0 ? ` ${count(held, 'fee')} left alone: the family named a day to pay by.` : ''
          if (sent === 0) return owing === 0 ? `Nobody to remind.${later}` : `Already reminded today. Nobody was told twice.${later}`
          return `${count(sent, 'reminder')} sent.${later}`
        }}
      />
    )
  }

  if (task.kind === 'nudge') {
    return (
      <Confirm
        id="nudge"
        title="Nudge the ones who haven’t answered"
        ask={task.confirm ?? 'Send a nudge to the families who haven’t answered? Nobody is nudged twice in a day.'}
        go="Send the nudge"
        onClose={onClose}
        run={async () => {
          const { data: r, error } = await createClient().rpc('nudge_non_responders', { p_event: task.event })
          if (error) throw new Error(error.code === '42501' ? 'Only a coach of this team can chase it.' : error.message)
          const { sent, skipped } = r as unknown as { sent: number; skipped: number }
          if (sent === 0) return skipped > 0 ? 'Already nudged today. Nobody was told twice.' : 'Nobody left to nudge.'
          return `${count(sent, 'family', 'families')} nudged.${skipped > 0 ? ` ${skipped} skipped: already done today, or reminders turned off.` : ''}`
        }}
      />
    )
  }

  // close_ground
  return (
    <Confirm
      id="close"
      title={`Close ${task.ground}`}
      ask={task.confirm ?? `Close ${task.ground}? Everything still to come there that day is called off, and every family and coach is told at once.`}
      go="Close the ground"
      danger
      onClose={onClose}
      run={async () => {
        const { data: r, error } = await createClient().rpc('close_ground', {
          p_academy: org,
          p_venue: task.venue,
          p_date: task.date,
          p_reason: 'wet_weather',
          p_note: null as unknown as string,
        })
        if (error) throw new Error(error.code === '42501' ? 'Only the club’s staff and coaches can close a ground.' : error.message)
        const c = r as unknown as { sessions: number; games: number; ask_the_league: { competition: string; organiser: string; games: number }[] }
        const parts = [`${task.ground} is closed.`]
        parts.push(c.sessions + c.games === 0 ? 'Nothing was still to come there that day.' : `${count(c.sessions + c.games, 'game or session', 'games and sessions')} called off; every family has been told.`)
        for (const l of c.ask_the_league ?? []) parts.push(`${l.organiser} holds ${count(l.games, 'game')} there (${l.competition}): theirs to call off, so tell them.`)
        return parts.join(' ')
      }}
    />
  )
}

/** One sentence, one button, then what happened. */
function Confirm({ id, title, ask, go, danger, run, onClose }: { id: string; title: string; ask: string; go: string; danger?: boolean; run: () => Promise<string>; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function yes() {
    setBusy(true)
    setError(null)
    try {
      setDone(await run())
      refreshDesk()
    } catch (e) {
      setError(plainRefusal(e instanceof Error ? e.message : 'That did not go through. Try again.'))
    }
    setBusy(false)
  }

  return (
    <Sheet onClose={onClose}>
      <div data-desk-confirm={id} data-desk-confirm-state={done ? 'done' : busy ? 'busy' : 'asking'}>
        <h2 className="display text-xl">{title}</h2>
        {done ? (
          <>
            <p className="mt-2 text-sm text-ink-2" role="status" data-desk-result>{done}</p>
            <button onClick={onClose} className="mt-5 w-full rounded-xl px-4 py-3 font-semibold text-brand-ink" style={{ background: 'var(--brand)' }} data-desk-done>
              Done
            </button>
          </>
        ) : (
          <>
            <p className="mt-2 text-sm text-ink-2">{ask}</p>
            {error && <p className="mt-3 rounded-lg px-3 py-2 text-sm" style={{ background: 'var(--no-bg)', color: 'var(--no)' }} role="alert">{error}</p>}
            <div className="mt-5 flex flex-wrap gap-2">
              <button
                onClick={() => void yes()}
                disabled={busy}
                className="min-w-fit flex-1 rounded-xl px-4 py-3 font-semibold disabled:opacity-60"
                style={danger ? { background: 'var(--no)', color: 'var(--no-ink)' } : { background: 'var(--brand)', color: 'var(--brand-ink)' }}
                data-desk-yes
              >
                {busy ? 'Working…' : go}
              </button>
              <button onClick={onClose} disabled={busy} className="min-w-fit flex-1 rounded-xl border border-[var(--line)] px-4 py-3 font-medium" data-desk-no>
                Not now
              </button>
            </div>
          </>
        )}
      </div>
    </Sheet>
  )
}

// ------------------------------------------------------------- approve all
type ProgramRow = { id: string; program_id: string; program: string; team_id: string | null; player_id: string | null; name: string }
type Group = { key: string; label: string; rows: { kind: 'join' | 'signup' | 'program'; id: string; name: string; team_id?: string | null; player_id?: string | null }[] }

/**
 * Approve everyone waiting, after one look at who that is.
 *
 * The confirm is the list itself, in groups — the families asking to join a
 * team, the sign-ups from the club's link, and each program — every group
 * ticked, so "Approve all 7" is one press, and a club that wants the camp in
 * but the trials decided one by one unticks a line first. One request per
 * person through the app's own routes, in turn, with the progress shown:
 * each approval may make an account, and forty at once is a burst the auth
 * service refuses (the same reasoning as Registrations' own bulk accept).
 * A refusal — a full program, PlayFootball not confirmed — is named.
 */
function ApproveAll({ data, academyId, onClose }: { data: DeskData; academyId: string; onClose: () => void }) {
  const simple = useMemo(() => data.club?.needs.approvable ?? [], [data.club])
  const [programs, setPrograms] = useState<ProgramRow[] | null>(null)
  const [off, setOff] = useState<Set<string>>(new Set())
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [done, setDone] = useState<{ approved: number; failed: string[] } | null>(null)

  useEffect(() => {
    let live = true
    ;(async () => {
      const { data: rows } = await createClient()
        .from('program_registrations')
        .select('id, program_id, player_id, players(full_name), programs(name, team_id)')
        .eq('academy_id', academyId)
        .eq('status', 'pending')
        .order('created_at')
        .limit(200)
      if (!live) return
      type Raw = { id: string; program_id: string; player_id: string | null; players: { full_name: string } | { full_name: string }[] | null; programs: { name: string; team_id: string | null } | { name: string; team_id: string | null }[] | null }
      const one = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? v[0] ?? null : v)
      setPrograms(((rows ?? []) as unknown as Raw[]).map((r) => ({
        id: r.id, program_id: r.program_id, player_id: r.player_id,
        program: one(r.programs)?.name ?? 'A program', team_id: one(r.programs)?.team_id ?? null,
        name: one(r.players)?.full_name ?? 'A registration',
      })))
    })()
    return () => {
      live = false
    }
  }, [academyId])

  const groups: Group[] = useMemo(() => {
    const out: Group[] = []
    const joins = simple.filter((r) => r.kind === 'join')
    const signups = simple.filter((r) => r.kind === 'signup')
    if (joins.length) out.push({ key: 'join', label: 'Asking to join a team', rows: joins.map((r) => ({ kind: 'join', id: r.id, name: r.name ?? 'A family' })) })
    if (signups.length) out.push({ key: 'signup', label: 'Signed up online', rows: signups.map((r) => ({ kind: 'signup', id: r.id, name: r.name ?? 'A sign-up' })) })
    const byProgram = new Map<string, Group>()
    for (const p of programs ?? []) {
      const g = byProgram.get(p.program_id) ?? { key: `program:${p.program_id}`, label: p.program, rows: [] }
      g.rows.push({ kind: 'program', id: p.id, name: p.name, team_id: p.team_id, player_id: p.player_id })
      byProgram.set(p.program_id, g)
    }
    return [...out, ...byProgram.values()]
  }, [simple, programs])

  const chosen = groups.filter((g) => !off.has(g.key)).flatMap((g) => g.rows)

  async function approve() {
    const supabase = createClient()
    const failed: string[] = []
    let approved = 0
    for (let i = 0; i < chosen.length; i++) {
      setProgress({ done: i, total: chosen.length })
      const r = chosen[i]
      let problem: string | null = null
      if (r.kind === 'program') {
        const { error } = await supabase.from('program_registrations').update({ status: 'approved' }).eq('id', r.id)
        if (error) problem = error.message
        else if (r.team_id && r.player_id) {
          // As on the program's own screen: the team is what puts the family in its chat and calendar.
          const { error: teamError } = await supabase.from('players').update({ team_id: r.team_id }).eq('id', r.player_id)
          if (teamError) problem = `approved, but the team could not be set: ${teamError.message}`
        }
      } else {
        const res = await fetch(r.kind === 'join' ? '/api/join/approve' : '/api/register/approve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(r.kind === 'join' ? { requestId: r.id, decision: 'approve' } : { requestId: r.id, decision: 'approve', teamId: null }),
        }).catch(() => null)
        if (!res || !res.ok) {
          const body = res ? await res.json().catch(() => ({})) : {}
          problem = String(body.error ?? 'that approval did not go through')
        }
      }
      if (problem) failed.push(`${r.name}: ${plainRefusal(problem)}`)
      else approved++
    }
    setProgress(null)
    setDone({ approved, failed })
    refreshDesk()
  }

  return (
    <Sheet onClose={onClose}>
      <div data-desk-confirm="approve" data-desk-confirm-state={done ? 'done' : progress ? 'busy' : 'asking'}>
        <h2 className="display text-xl">Approve everyone waiting</h2>
        {done ? (
          <>
            <p className="mt-2 text-sm text-ink-2" role="status" data-desk-result>
              {done.approved === 0 && done.failed.length === 0 ? 'Nobody was waiting.' : `${done.approved} approved.`}
            </p>
            {done.failed.length > 0 && (
              <div className="mt-3 rounded-lg px-3 py-2 text-sm" style={{ background: 'var(--no-bg)', color: 'var(--no)' }} role="alert">
                <b className="block">{done.failed.length} still waiting:</b>
                {done.failed.map((f) => <span key={f} className="block">{f}</span>)}
              </div>
            )}
            <button onClick={onClose} className="mt-5 w-full rounded-xl px-4 py-3 font-semibold text-brand-ink" style={{ background: 'var(--brand)' }} data-desk-done>
              Done
            </button>
          </>
        ) : (
          <>
            <p className="mt-2 text-sm text-ink-2">Each family is told they are in. Untick a line to leave it for later.</p>
            {programs === null ? (
              <div className="card mt-3 h-24 animate-pulse" data-skeleton />
            ) : groups.length === 0 ? (
              <p className="mt-3 text-sm text-ink-3">Nobody is waiting.</p>
            ) : (
              <ul className="card mt-3 overflow-hidden">
                {groups.map((g) => (
                  <li key={g.key}>
                    <label className="row cursor-pointer" data-approve-group={g.key}>
                      <input
                        type="checkbox"
                        className="h-5 w-5 flex-none"
                        checked={!off.has(g.key)}
                        disabled={Boolean(progress)}
                        onChange={() => setOff((was) => { const next = new Set(was); if (next.has(g.key)) next.delete(g.key); else next.add(g.key); return next })}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{g.label}</span>
                        <span className="block truncate text-xs text-ink-3">{g.rows.map((r) => r.name).join(', ')}</span>
                      </span>
                      <span className="flex-none text-sm tabular-nums text-ink-2">{g.rows.length}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-5 flex flex-wrap gap-2">
              <button
                onClick={() => void approve()}
                disabled={Boolean(progress) || chosen.length === 0}
                className="min-w-fit flex-1 rounded-xl px-4 py-3 font-semibold text-brand-ink disabled:opacity-60"
                style={{ background: 'var(--brand)' }}
                data-desk-yes
              >
                {progress ? `Approving ${progress.done + 1} of ${progress.total}…` : chosen.length === 0 ? 'Nobody ticked' : `Approve ${chosen.length}`}
              </button>
              <button onClick={onClose} disabled={Boolean(progress)} className="min-w-fit flex-1 rounded-xl border border-[var(--line)] px-4 py-3 font-medium" data-desk-no>
                Not now
              </button>
            </div>
          </>
        )}
      </div>
    </Sheet>
  )
}

// ---------------------------------------------------------------- new game
/**
 * A game the club arranged itself — a friendly, a trial game.
 *
 * A league's games arrive with its draw and a season's from the club's own
 * file (Import), so until the desk there was a form for weekly training and
 * none for a single game. This is that form and no more: a team, who it is
 * against, the day, the time, the ground. One row in `events`, written under
 * the policy every other event is (the club's staff, or the team's coach),
 * and then the game's own page, where everything else about it lives.
 */
function NewGame({ data, academyId, teamId, onClose }: { data: DeskData; academyId: string; teamId?: string; onClose: () => void }) {
  const router = useRouter()
  const teams = data.home?.owner?.teams ?? []
  const tz = data.club?.timezone ?? data.home?.academy?.timezone
  const [team, setTeam] = useState(teamId ?? teams[0]?.id ?? '')
  const [opponent, setOpponent] = useState('')
  const [date, setDate] = useState(data.club?.today ?? '')
  const [time, setTime] = useState('09:00')
  const [venue, setVenue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const input = 'mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5'

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!team || !opponent.trim() || !date || !time) return
    setBusy(true)
    setError(null)
    const ground = data.grounds.find((g) => g.name === venue.trim())
    const { data: made, error } = await createClient()
      .from('events')
      .insert({
        academy_id: academyId,
        team_id: team,
        type: 'match',
        title: `vs ${opponent.trim()}`,
        opponent: opponent.trim(),
        starts_at: zonedToUtc(date, time, tz).toISOString(),
        venue: venue.trim() || null,
        venue_id: ground?.id ?? null,
      })
      .select('id')
      .single()
    setBusy(false)
    if (error || !made) return setError(error?.code === '42501' ? 'Only the club’s staff or the team’s coach can add a game.' : plainRefusal(error?.message ?? 'That game did not save. Try again.'))
    refreshDesk()
    onClose()
    router.push(`/calendar/${made.id}`)
  }

  return (
    <Sheet onClose={onClose}>
      <form onSubmit={save} data-desk-new-game>
        <h2 className="display text-xl">Add a game</h2>
        <p className="mb-3 mt-0.5 text-sm text-ink-3">A friendly or a one-off. A league’s games come with its draw.</p>
        <label className="block text-sm font-medium">Team
          <select value={team} onChange={(e) => setTeam(e.target.value)} className={input} required>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <label className="mt-3 block text-sm font-medium">Against
          <input value={opponent} onChange={(e) => setOpponent(e.target.value)} className={input} placeholder="The other team" required data-new-game-opponent />
        </label>
        <div className="mt-3 flex flex-wrap gap-3">
          <label className="block min-w-fit flex-1 text-sm font-medium">Day
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={input} required />
          </label>
          <label className="block min-w-fit flex-1 text-sm font-medium">Kick-off
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={input} required />
          </label>
        </div>
        <label className="mt-3 block text-sm font-medium">Ground
          <input value={venue} onChange={(e) => setVenue(e.target.value)} className={input} list="desk-grounds" placeholder="Where it is played" />
          <datalist id="desk-grounds">{data.grounds.map((g) => <option key={g.id} value={g.name} />)}</datalist>
        </label>
        {error && <p className="mt-3 rounded-lg px-3 py-2 text-sm" style={{ background: 'var(--no-bg)', color: 'var(--no)' }} role="alert">{error}</p>}
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="submit" disabled={busy || !team || !opponent.trim()} className="min-w-fit flex-1 rounded-xl px-4 py-3 font-semibold text-brand-ink disabled:opacity-60" style={{ background: 'var(--brand)' }} data-new-game-save>
            {busy ? 'Saving…' : 'Add the game'}
          </button>
          <button type="button" onClick={onClose} className="min-w-fit flex-1 rounded-xl border border-[var(--line)] px-4 py-3 font-medium">Not now</button>
        </div>
      </form>
    </Sheet>
  )
}
