'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useCurrentOrg } from '@/lib/use-current-org'
import { useFeatures } from '@/lib/features'
import { ScreenSkeleton } from '@/components/screen-skeleton'
import { Sheet } from '@/components/sheet'
import { money } from '@/lib/money'
import { count } from '@/lib/plural'

type Squad = { key: string; from: string[]; from_name: string; from_age_group: string | null; name: string; age_group: string | null; capacity: number | null; oldest: boolean; already_rolled: boolean }
type Flag = 'playing_up' | 'playing_down' | 'unpaid' | 'no_playfootball' | 'ageing_out'
type Player = { id: string; name: string; birth_year: number | null; from_key: string; to_key: string; natural_age_group: string | null; flags: Flag[]; owing_cents: number; reason: string }
type Unplaced = { id: string; name: string; birth_year: number | null; natural_age_group: string | null; reason: string }
type Last = { id: string; from: string; to: string; confirmed_at: string; by: string | null; can_undo: boolean; blocked: string | null; first_event_at: string | null; result: { players?: number; teams?: number; families_told?: number } | null }
type Proposal = { from: string | null; to: string | null; year: number | null; seasons: string[]; squads: Squad[]; players: Player[]; unplaced: Unplaced[]; last: Last | null }

const ageOf = (g: string | null) => (g && /^U\d{1,2}$/.test(g) ? Number(g.slice(1)) : null)
const day = (iso: string) => new Date(iso).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })

const EXCEPTIONS: { key: string; label: string; what: string }[] = [
  { key: 'no_team', label: 'No team', what: 'On no squad for the new season. Give each one a squad, or leave them out on purpose.' },
  { key: 'too_many', label: 'Too many', what: 'More players than the squad holds.' },
  { key: 'playing_up', label: 'Playing up', what: 'Younger than the squad’s age group by birth year.' },
  { key: 'playing_down', label: 'Playing down', what: 'Older than the squad’s age group by birth year. Check your competition allows it.' },
  { key: 'unpaid', label: 'Money owing', what: 'Still owes on this season’s fees.' },
  { key: 'no_playfootball', label: 'No PlayFootball', what: 'Not registered in PlayFootball as far as the club’s last import knows.' },
  { key: 'ageing_out', label: 'Oldest age group', what: 'In the club’s oldest age group: check who is staying.' },
]

/**
 * The new season on one screen (hiro item 13; 0376): next season's squads
 * proposed from this season's by age, every child placed with the reason,
 * the exceptions first, a tap or a drag to change one, and ONE confirm —
 * which can be undone until the new season's first event.
 */
export function RolloverWizard() {
  const org = useCurrentOrg()
  const { on, loaded } = useFeatures(org?.id)
  const [data, setData] = useState<Proposal | null | undefined>(undefined)
  const [from, setFrom] = useState<string | null>(null)
  const [to, setTo] = useState('')
  const [names, setNames] = useState<Record<string, string>>({})
  // Where each child goes: a squad's key, or null for "left out". Children on no squad are in here once placed.
  const [dest, setDest] = useState<Record<string, string | null>>({})
  const [moving, setMoving] = useState<string | null>(null)
  const [show, setShow] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [tell, setTell] = useState(true)
  const [undo, setUndo] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const enabled = Boolean(org) && loaded && on('rollover_wizard')

  const load = useCallback(
    async (f: string | null, t: string | null) => {
      if (!org) return
      const { data: d } = await createClient().rpc('rollover_wizard' as never, { p_academy: org.id, ...(f ? { p_from: f } : {}), ...(t ? { p_to: t } : {}) } as never)
      const p = (d as unknown as Proposal | null) ?? null
      setData(p)
      if (p) {
        setFrom(p.from)
        setTo(p.to ?? '')
        setNames(Object.fromEntries(p.squads.map((s) => [s.key, s.name])))
        setDest(Object.fromEntries(p.players.map((x) => [x.id, x.to_key])))
      }
    },
    [org]
  )
  useEffect(() => {
    if (!enabled) return
    queueMicrotask(() => {
      void load(null, null)
    })
  }, [enabled, load])

  const squads = useMemo(() => data?.squads ?? [], [data])
  const players = useMemo(() => data?.players ?? [], [data])
  const unplaced = useMemo(() => data?.unplaced ?? [], [data])
  const everyone = useMemo(() => [...players.map((p) => ({ ...p, was: p.from_key as string | null })), ...unplaced.map((u) => ({ ...u, flags: [] as Flag[], owing_cents: 0, was: null as string | null }))], [players, unplaced])
  const inSquad = useCallback((key: string) => everyone.filter((p) => (dest[p.id] ?? null) === key), [everyone, dest])

  /** A child's exceptions as things stand now (a move can make or clear playing up and down). */
  const flagsOf = useCallback(
    (p: (typeof everyone)[number]): string[] => {
      const key = dest[p.id] ?? null
      if (key === null) return ['no_team']
      const squad = squads.find((s) => s.key === key)
      const out: string[] = p.flags.filter((f) => f !== 'playing_up' && f !== 'playing_down' && (f !== 'ageing_out' || key === p.was))
      const natural = ageOf(p.natural_age_group)
      const age = ageOf(squad?.age_group ?? null)
      if (natural != null && age != null && natural < age) out.push('playing_up')
      if (natural != null && age != null && natural > age) out.push('playing_down')
      return out
    },
    [dest, squads]
  )
  const over = squads.filter((s) => s.capacity != null && inSquad(s.key).length > s.capacity)
  const groups = EXCEPTIONS.map((e) => ({
    ...e,
    people: e.key === 'too_many' ? [] : everyone.filter((p) => flagsOf(p).includes(e.key)),
    n: e.key === 'too_many' ? over.length : everyone.filter((p) => flagsOf(p).includes(e.key)).length,
  })).filter((g) => g.n > 0)

  if (!org || !loaded) return <ScreenSkeleton />
  if (!on('rollover_wizard')) return null
  if (data === undefined) return <ScreenSkeleton />
  if (data === null) {
    return <p className="card m-5 p-5 text-center text-sm text-ink-2" data-rollover-refused>Rolling a season over is for the club&apos;s owners and admins.</p>
  }

  const rolled = squads.some((s) => s.already_rolled)
  const placed = everyone.filter((p) => (dest[p.id] ?? null) !== null).length
  const leftOut = players.filter((p) => dest[p.id] === null).length
  const ready = squads.length > 0 && !rolled && to.trim() !== '' && to.trim() !== (from ?? '')
  const move = (id: string, key: string | null) => {
    setDest((d) => ({ ...d, [id]: key }))
    setMoving(null)
  }

  async function confirmIt() {
    setBusy(true)
    setError(null)
    const plan = {
      squads: squads.map((s) => ({ key: s.key, from: s.from, name: (names[s.key] ?? s.name).trim() || s.name, age_group: s.age_group, capacity: s.capacity })),
      players: Object.fromEntries(players.map((p) => [p.id, dest[p.id] ?? null])),
      extra: Object.fromEntries(unplaced.filter((u) => dest[u.id]).map((u) => [u.id, dest[u.id]])),
      intake: [],
    }
    const { data: r, error } = await createClient().rpc('confirm_rollover' as never, { p_academy: org!.id, p_from: from, p_to: to.trim(), p_plan: plan, p_tell: tell } as never)
    setBusy(false)
    if (error) return setError(error.message)
    const res = r as unknown as { teams: number; players: number; left_out: number; families_told: number }
    setConfirm(false)
    setDone(`${to.trim()} is set: ${count(res.teams, 'squad')}, ${count(res.players, 'player')} placed${res.left_out ? `, ${res.left_out} left out` : ''}. ${res.families_told ? `${count(res.families_told, 'family', 'families')} told.` : 'Families were not told.'}`)
    await load(null, null)
  }
  async function undoIt() {
    if (!data?.last) return
    setBusy(true)
    setError(null)
    const { data: r, error } = await createClient().rpc('undo_rollover' as never, { p_rollover: data.last.id } as never)
    setBusy(false)
    if (error) return setError(error.message)
    const res = r as unknown as { players_back: number; squads_removed: number }
    setUndo(false)
    setDone(`Undone: ${count(res.players_back, 'player')} back where they were, ${count(res.squads_removed, 'new squad')} removed.`)
    await load(null, null)
  }

  const row = (p: (typeof everyone)[number]) => {
    const fl = flagsOf(p)
    return (
      <li
        key={p.id}
        draggable
        onDragStart={(e) => e.dataTransfer.setData('text/plain', p.id)}
        className="flex items-start gap-2 border-b py-2"
        style={{ borderColor: 'var(--line-2)' }}
        data-rollover-player={p.id}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{p.name}</span>
          <span className="block text-xs text-ink-2" data-rollover-reason>
            {dest[p.id] === null && p.was ? 'Left out of the new season, on purpose.' : dest[p.id] && dest[p.id] !== p.was ? `Moved by you to ${names[dest[p.id] as string] ?? ''}.` : p.reason}
            {p.owing_cents > 0 ? ` Owes ${money(p.owing_cents)}.` : ''}
          </span>
          {fl.length > 0 && (
            <span className="mt-1 flex flex-wrap gap-1">
              {fl.map((f) => (
                <span key={f} className="rounded-full px-2 py-0.5 text-xs font-semibold" style={{ background: 'var(--surface-2)', color: 'var(--ink-2)' }} data-rollover-flag={f}>
                  {EXCEPTIONS.find((e) => e.key === f)?.label}
                </span>
              ))}
            </span>
          )}
        </span>
        <button onClick={() => setMoving(p.id)} className="tap flex-none text-sm font-semibold underline underline-offset-2" data-rollover-move>
          Change
        </button>
      </li>
    )
  }
  const movingWho = everyone.find((p) => p.id === moving) ?? null
  const line = { borderColor: 'var(--line)' }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 p-4 pb-28" data-rollover>
      {done && <p className="rounded-lg p-3 text-sm" style={{ background: 'var(--yes-bg)', color: 'var(--yes)' }} role="status" data-rollover-done>{done}</p>}

      {data.last && (
        <section className="card p-4" data-rollover-last>
          <span className="eyebrow">The last rollover</span>
          <p className="mt-1 text-sm">
            <b>{data.last.from} → {data.last.to}</b>, confirmed {day(data.last.confirmed_at)}{data.last.by ? ` by ${data.last.by}` : ''}
            {data.last.result?.players != null ? `: ${count(data.last.result.players, 'player')} in ${count(data.last.result.teams ?? 0, 'squad')}.` : '.'}
          </p>
          {data.last.can_undo ? (
            <>
              <p className="mt-1 text-xs text-ink-2">
                It can be undone until the new season&apos;s first event{data.last.first_event_at ? ` (${day(data.last.first_event_at)})` : ' — none is scheduled yet'}.
              </p>
              <button onClick={() => { setUndo(true); setError(null) }} className="mt-2 rounded-md border px-3 py-2 text-sm font-semibold" style={line} data-rollover-undo>
                Undo it
              </button>
            </>
          ) : (
            <p className="mt-1 text-xs text-ink-2" data-rollover-blocked>{data.last.blocked}</p>
          )}
        </section>
      )}

      <section data-rollover-seasons>
        <span className="eyebrow">From this season to the next</span>
        <div className="mt-1.5 grid grid-cols-2 gap-2">
          <label className="text-sm">
            <span className="text-ink-2">From</span>
            <select value={from ?? ''} onChange={(e) => { setData(undefined); void load(e.target.value, null) }} className="mt-0.5 w-full rounded-lg border px-2 py-2.5 text-base" style={line} data-rollover-from>
              {data.seasons.length === 0 && <option value="">No season yet</option>}
              {data.seasons.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="text-ink-2">To</span>
            <input value={to} onChange={(e) => setTo(e.target.value)} onBlur={() => to.trim() && to.trim() !== (data.to ?? '') && void load(from, to.trim())} maxLength={20} placeholder="2027" className="mt-0.5 w-full rounded-lg border p-2.5 text-base" style={line} data-rollover-to />
          </label>
        </div>
        <p className="mt-1.5 text-xs text-ink-2">
          {squads.length === 0
            ? 'No active squads in that season.'
            : `Each squad moves up an age group and keeps its players${data.year ? `; a child's age group is worked out from their birth year (${data.year} minus the year they were born)` : ''}. Nothing changes until you confirm.`}
        </p>
        {rolled && (
          <p className="mt-2 rounded-lg p-2.5 text-sm" style={{ background: 'var(--surface-2)' }} data-rollover-already>
            {from} has already been rolled into {to}. Move a player from <Link href="/admin/season" className="underline underline-offset-2">New season</Link>, or undo the rollover above.
          </p>
        )}
      </section>

      {/* The exceptions first. */}
      {squads.length > 0 && !rolled && (
        <section data-rollover-exceptions>
          <span className="eyebrow">{groups.length === 0 ? 'Nothing to check' : 'Check these first'}</span>
          {groups.length === 0 && <p className="mt-1 text-sm text-ink-2">Every child has a squad, no squad is over, and nobody is playing out of their age group.</p>}
          <div className="mt-1.5 grid grid-cols-[minmax(0,1fr)] gap-2">
            {groups.map((g) => (
              <div key={g.key} className="rounded-lg border" style={line} data-rollover-exception={g.key} data-n={g.n}>
                <button onClick={() => setShow(show === g.key ? null : g.key)} aria-expanded={show === g.key} className="flex w-full items-baseline justify-between gap-3 p-3 text-left">
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{g.label}</span>
                    <span className="block text-xs text-ink-2">{g.what}</span>
                  </span>
                  <span className="display flex-none text-2xl tabular-nums">{g.n}</span>
                </button>
                {show === g.key && (
                  <ul className="px-3 pb-2">
                    {g.key === 'too_many'
                      ? over.map((s) => (
                          <li key={s.key} className="border-t py-2 text-sm" style={{ borderColor: 'var(--line-2)' }}>
                            <b>{names[s.key]}</b>: {inSquad(s.key).length} players for {s.capacity} places.
                          </li>
                        ))
                      : g.people.map(row)}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Next season's squads. */}
      {squads.length > 0 && !rolled && (
        <section data-rollover-squads>
          <span className="eyebrow">{to || 'Next season'}: {count(squads.length, 'squad')}</span>
          <p className="mt-1 text-xs text-ink-2">Tap Change beside a player, or drag them onto another squad.</p>
          <div className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-3">
            {squads.map((s) => {
              const here = inSquad(s.key)
              const full = s.capacity != null && here.length > s.capacity
              return (
                <article
                  key={s.key}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    const id = e.dataTransfer.getData('text/plain')
                    if (id) move(id, s.key)
                  }}
                  className="card p-3.5"
                  style={{ borderTop: '4px solid var(--brand)' }}
                  data-rollover-squad={s.key}
                >
                  <label className="block text-xs text-ink-2">
                    Was {s.from_name}
                    <input value={names[s.key] ?? ''} onChange={(e) => setNames({ ...names, [s.key]: e.target.value })} maxLength={60} aria-label={`Next season's name for ${s.from_name}`} className="display mt-0.5 w-full rounded-md border px-2 py-1.5 text-lg" style={{ ...line, color: 'var(--ink)' }} data-rollover-name />
                  </label>
                  <p className="mt-1.5 text-xs" style={{ color: full ? 'var(--no)' : 'var(--ink-2)' }} data-rollover-count={here.length}>
                    {s.age_group ?? 'No age group'} · {count(here.length, 'player')}
                    {s.capacity != null ? ` of ${s.capacity}` : ''}
                    {full ? ' — too many' : ''}
                  </p>
                  <details className="mt-1">
                    <summary className="cursor-pointer text-sm font-semibold">Who</summary>
                    <ul className="mt-1">{here.map(row)}</ul>
                    {here.length === 0 && <p className="py-2 text-sm text-ink-3">Nobody yet.</p>}
                  </details>
                </article>
              )
            })}
          </div>
        </section>
      )}

      {/* ONE confirm. */}
      {squads.length > 0 && !rolled && (
        <div className="fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-10 mx-auto max-w-md px-4" data-rollover-bar>
          <button onClick={() => { setConfirm(true); setError(null) }} disabled={!ready} className="w-full rounded-md px-4 py-3.5 font-semibold text-brand-ink shadow-lg disabled:opacity-50" style={{ background: 'var(--brand)' }} data-rollover-confirm>
            Confirm {to || 'the new season'}: {count(squads.length, 'squad')}, {count(placed, 'player')}
          </button>
        </div>
      )}

      {movingWho && (
        <Sheet onClose={() => setMoving(null)}>
          <div className="p-4" data-rollover-move-sheet>
            <h2 className="display text-xl">Where does {movingWho.name.split(' ')[0]} go?</h2>
            <p className="mt-1 text-sm text-ink-2">
              {movingWho.natural_age_group ? `${movingWho.natural_age_group} by age in ${to}.` : 'No birthday on file, so no age group is suggested.'}
            </p>
            <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-2">
              {squads.map((s) => {
                const cur = (dest[movingWho.id] ?? null) === s.key
                return (
                  <button key={s.key} onClick={() => move(movingWho.id, s.key)} className="flex items-baseline justify-between gap-3 rounded-lg border p-3 text-left text-sm" style={{ borderColor: cur ? 'var(--brand)' : 'var(--line)', background: cur ? 'var(--surface-2)' : 'transparent' }} data-rollover-to-squad={s.key}>
                    <span className="min-w-0 truncate font-semibold">{names[s.key]}</span>
                    <span className="flex-none text-xs text-ink-2">
                      {s.age_group ?? ''} · {inSquad(s.key).length}
                      {s.capacity != null ? `/${s.capacity}` : ''}
                    </span>
                  </button>
                )
              })}
              <button onClick={() => move(movingWho.id, null)} className="rounded-lg border p-3 text-left text-sm" style={{ borderColor: (dest[movingWho.id] ?? null) === null ? 'var(--brand)' : 'var(--line)' }} data-rollover-leave-out>
                <span className="font-semibold">{movingWho.was ? 'Leave out of the new season' : 'No squad'}</span>
                <span className="block text-xs text-ink-2">{movingWho.was ? 'They come off their squad. Their record and their family stay at the club.' : 'They stay at the club on no squad.'}</span>
              </button>
            </div>
          </div>
        </Sheet>
      )}

      {confirm && (
        <Sheet onClose={() => setConfirm(false)}>
          <div className="p-4" data-rollover-confirm-sheet>
            <h2 className="display text-xl">Set {to} now?</h2>
            <ul className="mt-2 list-disc pl-5 text-sm text-ink-2">
              <li>{count(squads.length, 'new squad')} for {to}, each with its registration open and its own chat.</li>
              <li>{count(placed, 'player')} moved in{leftOut ? `; ${leftOut} left out on purpose` : ''}. Squad numbers come with them where they are free.</li>
              <li>{from}&apos;s squads end. Their chats, games and results stay where they are.</li>
              {groups.length > 0 && <li>{groups.map((g) => `${g.n} ${g.label.toLowerCase()}`).join(', ')} — as listed above.</li>}
            </ul>
            <label className="mt-3 flex items-start gap-3 text-sm">
              <input type="checkbox" checked={tell} onChange={(e) => setTell(e.target.checked)} className="mt-0.5 h-5 w-5 flex-none" data-rollover-tell />
              <span>
                Tell families — one notification each: &ldquo;Teams for {to} are set&rdquo;. It names no child.
              </span>
            </label>
            <p className="mt-2 text-xs text-ink-3">You can undo this until the new season&apos;s first event.</p>
            {error && <p className="mt-2 text-sm" style={{ color: 'var(--no)' }} role="alert">{error}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              <button onClick={() => void confirmIt()} disabled={busy} className="min-w-fit flex-1 rounded-md px-4 py-3 font-semibold text-brand-ink disabled:opacity-50" style={{ background: 'var(--brand)' }} data-rollover-yes>
                {busy ? 'Setting it…' : `Yes, set ${to}`}
              </button>
              <button onClick={() => setConfirm(false)} disabled={busy} className="min-w-fit rounded-md border px-4 py-3 text-sm font-semibold" style={line}>
                Not yet
              </button>
            </div>
          </div>
        </Sheet>
      )}

      {undo && data.last && (
        <Sheet onClose={() => setUndo(false)}>
          <div className="p-4" data-rollover-undo-sheet>
            <h2 className="display text-xl">Undo {data.last.from} → {data.last.to}?</h2>
            <p className="mt-1 text-sm text-ink-2">
              Every player goes back to their {data.last.from} squad, those squads are active again, and the {data.last.to} squads are removed with anything scheduled on them. Families who were told get one short message that the teams are being redone.
            </p>
            {error && <p className="mt-2 text-sm" style={{ color: 'var(--no)' }} role="alert">{error}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              <button onClick={() => void undoIt()} disabled={busy} className="min-w-fit flex-1 rounded-md px-4 py-3 font-semibold text-no-ink disabled:opacity-50" style={{ background: 'var(--no)' }} data-rollover-undo-yes>
                {busy ? 'Undoing…' : 'Yes, undo it'}
              </button>
              <button onClick={() => setUndo(false)} disabled={busy} className="min-w-fit rounded-md border px-4 py-3 text-sm font-semibold" style={line}>
                Keep it
              </button>
            </div>
          </div>
        </Sheet>
      )}
    </div>
  )
}
