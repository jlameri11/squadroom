'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { Sheet } from '@/components/sheet'
import { WhenPro } from '@/components/coach-pro-lock'
import { useFeatures } from '@/lib/features'
import { useCoachPro } from '@/lib/coach-pro'
import { FORMATIONS, FORMATS } from '@/lib/match-board/derive'
import { Diagram, FormationView, diagramOf, emptyDiagram, freeSlotsFor, type DiagramData, type FormationData } from '@/components/playbook/diagram'

/**
 * A squad's playbook (hiro item 30; 0468): formations, set pieces, drills
 * and session plans, for the squad's coach or manager. Families never see
 * this screen or anything in it; what a coach shares for one game is a copy
 * on that game's page.
 */
export type Kind = 'formation' | 'set_piece' | 'drill' | 'session'
export type Item = { id: string; kind: Kind; name: string; data: Record<string, unknown>; club: boolean; starter_key: string | null }
type Starter = { key: string; kind: Kind; name: string; data: Record<string, unknown> }
export type Playbook = { team: { id: string; name: string; academy_id: string }; format: number; can_share_club: boolean; items: Item[]; starters: Starter[] }
type SessionDrill = { drill: string | null; name?: string; minutes: number | null }

const TABS: { kind: Kind; label: string; one: string }[] = [
  { kind: 'formation', label: 'Formations', one: 'formation' },
  { kind: 'set_piece', label: 'Set pieces', one: 'set piece' },
  { kind: 'drill', label: 'Drills', one: 'drill' },
  { kind: 'session', label: 'Sessions', one: 'session' },
]
const field = 'mt-0.5 w-full rounded-lg border bg-transparent px-3 py-2 text-base'
const line = { borderColor: 'var(--line)' }
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown) => (typeof v === 'number' ? v : null)
export const sessionMinutes = (drills: { minutes?: number | null }[]) => drills.reduce((n, d) => n + (d.minutes ?? 0), 0)

export function summary(i: { kind: Kind; data: Record<string, unknown> }, items: Item[] = []): string {
  const d = i.data
  if (i.kind === 'formation') return `${num(d.format) ?? ''} a side · ${d.formation === 'free' ? 'free placement' : str(d.formation)}`
  if (i.kind === 'set_piece') { const g = diagramOf(d); return `${g.markers.filter((m) => m.side === 'us').length} players · ${g.strokes.length} ${g.strokes.length === 1 ? 'arrow' : 'arrows'}` }
  if (i.kind === 'drill') return [num(d.minutes) ? `${num(d.minutes)} min` : null, str(d.players) || null].filter(Boolean).join(' · ') || 'A drill'
  const drills = (Array.isArray(d.drills) ? d.drills : []) as SessionDrill[]
  const mins = sessionMinutes(drills.map((x) => ({ minutes: x.minutes ?? num(items.find((it) => it.id === x.drill)?.data.minutes) })))
  return `${drills.length} ${drills.length === 1 ? 'drill' : 'drills'} · ${mins} min`
}

export function PlaybookLoader({ teamId }: { teamId: string }) {
  const [orgId, setOrgId] = useState<string | null>(null)
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    let live = true
    void createClient().from('teams').select('academy_id').eq('id', teamId).maybeSingle().then(({ data }) => {
      if (!live) return
      if (data) setOrgId(data.academy_id)
      else setMissing(true)
    })
    return () => {
      live = false
    }
  }, [teamId])
  const features = useFeatures(orgId)
  const pro = useCoachPro(orgId)
  const back = <Link href={`/admin/teams/${teamId}`} className="text-sm font-semibold underline underline-offset-4">← The squad</Link>
  const say = (text: string, mark: string) => (
    <main className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center gap-3 p-6 text-center" {...{ [mark]: '' }}>
      <p className="text-sm text-ink-2">{text}</p>
      {back}
    </main>
  )
  if (missing) return say('The playbook is for this squad’s coach or manager.', 'data-playbook-refused')
  if (!orgId || !features.loaded) return <div className="p-4" data-skeleton><div className="h-40 animate-pulse rounded-xl" style={{ background: 'var(--surface-2)' }} /></div>
  if (!features.on('playbook')) return say('Your club hasn’t added this.', 'data-playbook-off')
  if (!pro.loaded) return <div className="p-4" data-skeleton><div className="h-40 animate-pulse rounded-xl" style={{ background: 'var(--surface-2)' }} /></div>
  if (!pro.has(teamId)) {
    return (
      <main className="mx-auto grid w-full max-w-md gap-4 p-4" data-playbook-gate>
        <WhenPro teamId={teamId} feature="playbook" orgId={orgId}>{null}</WhenPro>
        <p className="text-center">{back}</p>
      </main>
    )
  }
  return <PlaybookScreen teamId={teamId} />
}

function PlaybookScreen({ teamId }: { teamId: string }) {
  const [book, setBook] = useState<Playbook | null>(null)
  const [refusal, setRefusal] = useState<string | null>(null)
  const [tab, setTab] = useState<Kind>('formation')
  const [editing, setEditing] = useState<{ item: Item | null; kind: Kind } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await createClient().rpc('playbook' as never, { p_team: teamId } as never)
    if (error) setRefusal(error.message.length < 120 ? error.message : 'The playbook is for this squad’s coach or manager.')
    else setBook(data as unknown as Playbook)
  }, [teamId])
  useEffect(() => {
    ;(async () => {
      await load()
    })()
  }, [load])

  async function copyStarter(key: string) {
    setBusy(true)
    setError(null)
    const { error } = await createClient().rpc('copy_playbook_item' as never, { p_team: teamId, p_starter: key } as never)
    setBusy(false)
    if (error) return setError(error.message)
    await load()
  }

  if (refusal) return <main className="mx-auto max-w-md p-6 text-center text-sm text-ink-2" data-playbook-refused>{refusal}</main>
  if (!book) return <div className="p-4" data-skeleton><div className="h-40 animate-pulse rounded-xl" style={{ background: 'var(--surface-2)' }} /></div>
  const mine = book.items.filter((i) => i.kind === tab)
  const starters = book.starters.filter((s) => s.kind === tab && !book.items.some((i) => i.starter_key === s.key && !i.club))
  const one = TABS.find((t) => t.kind === tab)!.one

  return (
    <div className="mx-auto w-full max-w-md p-3.5" data-playbook>
      <p className="text-sm text-ink-2">{book.team.name}. Only the team’s coaches see the playbook. Families see what you share for a game.</p>
      <div className="mt-3 flex flex-wrap gap-1.5 rounded-xl p-1" style={{ background: 'var(--surface-2)' }} role="tablist" aria-label="Playbook">
        {TABS.map((t) => (
          <button key={t.kind} type="button" role="tab" aria-selected={tab === t.kind} onClick={() => setTab(t.kind)} data-playbook-tab={t.kind}
            className="min-w-fit flex-1 rounded-lg px-2 py-2 text-sm font-semibold" style={tab === t.kind ? { background: 'var(--surface)', boxShadow: '0 1px 2px #0000001f' } : { color: 'var(--ink-2)' }}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="sect mt-4">
        <span className="eyebrow">Your {TABS.find((t) => t.kind === tab)!.label.toLowerCase()}</span>
        <button type="button" onClick={() => setEditing({ item: null, kind: tab })} className="rounded-full px-3.5 py-1.5 text-sm font-semibold" style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }} data-new-item>
          New {one}
        </button>
      </div>
      {mine.length === 0 ? (
        <p className="card p-3.5 text-sm text-ink-2" data-empty>Nothing here yet. Make a {one}, or copy one from the starter set below.</p>
      ) : (
        <ul className="card divide-y divide-[color:var(--line-2)]">
          {mine.map((i) => (
            <li key={i.id}>
              <button type="button" onClick={() => setEditing({ item: i, kind: i.kind })} className="flex w-full items-center gap-3 px-3.5 py-3 text-left" data-item={i.id} data-item-name={i.name}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{i.name}</span>
                  <span className="block truncate text-xs text-ink-2">{summary(i, book.items)}{i.club ? ' · the club’s' : ''}</span>
                </span>
                <span className="flex-none text-xs text-ink-3">Open</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {starters.length > 0 && (
        <>
          <div className="sect mt-5">
            <span className="eyebrow">Starter set</span>
            <span className="text-xs text-ink-3">Copy one, then make it yours</span>
          </div>
          <ul className="card divide-y divide-[color:var(--line-2)]" data-starters>
            {starters.map((s) => (
              <li key={s.key} className="flex items-center gap-3 px-3.5 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{s.name}</span>
                  <span className="block truncate text-xs text-ink-2">{summary(s)}</span>
                </span>
                <button type="button" disabled={busy} onClick={() => void copyStarter(s.key)} className="flex-none rounded-full border px-3 py-1.5 text-sm font-semibold" style={line} data-copy-starter={s.key}>Copy</button>
              </li>
            ))}
          </ul>
        </>
      )}
      {error && <p className="mt-2 text-sm" role="alert" style={{ color: 'var(--no)' }}>{error}</p>}

      {editing && (
        <Editor book={book} item={editing.item} kind={editing.kind} onClose={() => setEditing(null)}
          onSaved={async () => { setEditing(null); await load() }} />
      )}
    </div>
  )
}

function Editor({ book, item, kind, onClose, onSaved }: { book: Playbook; item: Item | null; kind: Kind; onClose: () => void; onSaved: () => Promise<void> }) {
  const locked = Boolean(item?.club) && !book.can_share_club
  const [name, setName] = useState(item?.name ?? '')
  const [data, setData] = useState<Record<string, unknown>>(() => item?.data ?? (
    kind === 'formation' ? { format: book.format, formation: FORMATIONS[book.format][0], notes: '' }
    : kind === 'set_piece' ? { ...emptyDiagram(), notes: '' }
    : kind === 'drill' ? { objective: '', minutes: 10, players: '', equipment: '', points: [], diagram: emptyDiagram() }
    : { drills: [], notes: '' }))
  const [club, setClub] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (patch: Record<string, unknown>) => setData((d) => ({ ...d, ...patch }))
  const teamId = book.team.id

  async function save() {
    setBusy(true)
    setError(null)
    const clean = kind === 'drill' ? { ...data, points: ((data.points as string[]) ?? []).map((p) => p.trim()).filter(Boolean) } : data
    const { error } = await createClient().rpc('save_playbook_item' as never, { p_team: teamId, p_item: item?.id ?? null, p_kind: kind, p_name: name, p_data: clean, p_club: !item && club } as never)
    setBusy(false)
    if (error) return setError(error.message)
    await onSaved()
  }
  async function remove() {
    if (!item) return
    setBusy(true)
    const { error } = await createClient().rpc('delete_playbook_item' as never, { p_team: teamId, p_item: item.id } as never)
    setBusy(false)
    if (error) return setError(error.message)
    await onSaved()
  }
  async function copy() {
    if (!item) return
    setBusy(true)
    const { error } = await createClient().rpc('copy_playbook_item' as never, { p_team: teamId, p_item: item.id } as never)
    setBusy(false)
    if (error) return setError(error.message)
    await onSaved()
  }

  const f = data as unknown as FormationData
  const drills = (Array.isArray(data.drills) ? data.drills : []) as SessionDrill[]
  const myDrills = book.items.filter((i) => i.kind === 'drill')
  const minutesOf = (d: SessionDrill) => d.minutes ?? num(myDrills.find((x) => x.id === d.drill)?.data.minutes) ?? 0
  const points = (Array.isArray(data.points) ? data.points : []) as string[]

  return (
    <Sheet onClose={onClose}>
      <div data-playbook-editor={kind}>
        <h2 className="text-lg font-bold">{item ? (locked ? item.name : `Edit the ${TABS.find((t) => t.kind === kind)!.one}`) : `New ${TABS.find((t) => t.kind === kind)!.one}`}</h2>
        {locked && <p className="mt-1 text-sm text-ink-2">From the club’s shared playbook. Copy it to change your own.</p>}
        <fieldset disabled={locked} className="mt-3 grid gap-3">
          <label className="text-sm">
            <span className="text-ink-2">Name</span>
            <input value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} className={field} style={line} data-item-name-input />
          </label>

          {kind === 'formation' && (
            <>
              <div>
                <span className="text-sm text-ink-2">Players a side</span>
                <div className="mt-1 grid grid-cols-4 gap-1.5">
                  {FORMATS.map((n) => (
                    <button key={n} type="button" aria-pressed={f.format === n} data-format={n} className="rounded-xl border py-2.5 text-sm font-semibold"
                      style={f.format === n ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : line}
                      onClick={() => set({ format: n, formation: FORMATIONS[n][0], slots: undefined })}>{n}</button>
                  ))}
                </div>
              </div>
              <div>
                <span className="text-sm text-ink-2">Shape</span>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {[...FORMATIONS[f.format], 'free'].map((s) => (
                    <button key={s} type="button" aria-pressed={f.formation === s} data-shape={s} className="min-w-fit rounded-full border px-3 py-1.5 text-sm font-semibold"
                      style={f.formation === s ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : line}
                      onClick={() => set(s === 'free' ? { formation: 'free', slots: freeSlotsFor(f.format, f.formation) } : { formation: s, slots: undefined })}>
                      {s === 'free' ? 'Free placement' : s}
                    </button>
                  ))}
                </div>
              </div>
              <FormationView data={f} label={name || 'Formation'} onChange={locked ? undefined : (d) => setData(d as unknown as Record<string, unknown>)} />
            </>
          )}

          {kind === 'set_piece' && (
            <Diagram data={diagramOf(data)} label={name || 'Set piece'} onChange={locked ? undefined : (d: DiagramData) => set(d)} />
          )}

          {kind === 'drill' && (
            <>
              <label className="text-sm">
                <span className="text-ink-2">Objective</span>
                <input value={str(data.objective)} onChange={(e) => set({ objective: e.target.value.slice(0, 160) })} className={field} style={line} data-drill-objective />
              </label>
              <div className="flex gap-2">
                <label className="w-24 flex-none text-sm">
                  <span className="text-ink-2">Minutes</span>
                  <input inputMode="numeric" pattern="[0-9]*" value={num(data.minutes) ?? ''} data-drill-minutes
                    onChange={(e) => set({ minutes: e.target.value ? Math.min(180, Number(e.target.value.replace(/\D/g, ''))) : undefined })} className={`${field} text-center tabular-nums`} style={line} />
                </label>
                <label className="min-w-0 flex-1 text-sm">
                  <span className="text-ink-2">Players</span>
                  <input value={str(data.players)} onChange={(e) => set({ players: e.target.value.slice(0, 60) })} className={field} style={line} />
                </label>
              </div>
              <label className="text-sm">
                <span className="text-ink-2">Equipment</span>
                <input value={str(data.equipment)} onChange={(e) => set({ equipment: e.target.value.slice(0, 120) })} className={field} style={line} />
              </label>
              <label className="text-sm">
                <span className="text-ink-2">Coaching points, one a line</span>
                <textarea rows={3} value={points.join('\n')} onChange={(e) => set({ points: e.target.value.split('\n').slice(0, 8).map((p) => p.slice(0, 140)) })} className={field} style={line} data-drill-points />
              </label>
              <Diagram data={diagramOf(data.diagram)} label={name || 'Drill'} onChange={locked ? undefined : (d: DiagramData) => set({ diagram: d })} />
            </>
          )}

          {kind === 'session' && (
            <>
              <ol className="grid gap-1.5" data-session-drills>
                {drills.map((d, i) => (
                  <li key={i} className="flex items-center gap-2 rounded-xl border px-3 py-2 text-sm" style={line} data-session-drill>
                    <span className="w-5 flex-none text-center tabular-nums text-ink-3">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate">{myDrills.find((x) => x.id === d.drill)?.name ?? d.name ?? 'Drill'}</span>
                    <label className="flex flex-none items-center gap-1">
                      <input inputMode="numeric" pattern="[0-9]*" aria-label="Minutes" value={minutesOf(d) || ''} className="w-12 rounded-lg border bg-transparent px-1 py-1 text-center tabular-nums" style={line}
                        onChange={(e) => set({ drills: drills.map((x, k) => (k === i ? { ...x, minutes: e.target.value ? Math.min(180, Number(e.target.value.replace(/\D/g, ''))) : null } : x)) })} />
                      <span className="text-xs text-ink-3">min</span>
                    </label>
                    <button type="button" className="tap flex-none text-xs text-ink-3" aria-label="Move up" disabled={i === 0}
                      onClick={() => set({ drills: drills.map((x, k) => (k === i - 1 ? drills[i] : k === i ? drills[i - 1] : x)) })}>↑</button>
                    <button type="button" className="tap flex-none text-xs text-ink-3" aria-label="Remove from the session"
                      onClick={() => set({ drills: drills.filter((_, k) => k !== i) })}>✕</button>
                  </li>
                ))}
              </ol>
              <p className="text-sm font-semibold" data-session-total>Total: {drills.reduce((n, d) => n + minutesOf(d), 0)} minutes</p>
              {myDrills.length === 0 ? (
                <p className="text-sm text-ink-2">Add drills to your playbook first (the Drills tab), then build a session from them.</p>
              ) : (
                <label className="text-sm">
                  <span className="text-ink-2">Add a drill</span>
                  <select value="" data-session-add className={field} style={line}
                    onChange={(e) => { const x = myDrills.find((m) => m.id === e.target.value); if (x) set({ drills: [...drills, { drill: x.id, name: x.name, minutes: num(x.data.minutes) }].slice(0, 20) }) }}>
                    <option value="">Choose…</option>
                    {myDrills.map((m) => <option key={m.id} value={m.id}>{m.name}{num(m.data.minutes) ? ` (${num(m.data.minutes)} min)` : ''}</option>)}
                  </select>
                </label>
              )}
            </>
          )}

          {(kind === 'formation' || kind === 'set_piece' || kind === 'session') && (
            <label className="text-sm">
              <span className="text-ink-2">Notes</span>
              <textarea rows={3} value={str(data.notes)} onChange={(e) => set({ notes: e.target.value.slice(0, 600) })} className={field} style={line} data-item-notes />
            </label>
          )}

          {!item && book.can_share_club && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={club} onChange={(e) => setClub(e.target.checked)} data-club-share />
              Put it in the club’s shared playbook, for every team’s coaches
            </label>
          )}
        </fieldset>
        {error && <p className="mt-3 text-sm" role="alert" style={{ color: 'var(--no)' }}>{error}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          {!locked && <button type="button" className="btn min-w-fit flex-1" disabled={busy || !name.trim()} onClick={() => void save()} data-save-item>{busy ? 'Saving…' : 'Save'}</button>}
          {item && <button type="button" className="min-w-fit flex-1 rounded-xl border px-4 py-2.5 text-sm font-semibold" style={line} disabled={busy} onClick={() => void copy()} data-copy-item>Make a copy</button>}
          {item && !locked && <button type="button" className="min-w-fit rounded-xl border px-4 py-2.5 text-sm" style={{ borderColor: 'var(--line)', color: 'var(--no)' }} disabled={busy} onClick={() => void remove()} data-delete-item>Delete</button>}
        </div>
      </div>
    </Sheet>
  )
}
