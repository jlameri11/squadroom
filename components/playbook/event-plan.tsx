'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { Sheet } from '@/components/sheet'
import { WhenPro } from '@/components/coach-pro-lock'
import { Diagram, FormationView, diagramOf, type FormationData } from './diagram'

/**
 * The playbook on an event (hiro item 30; 0468).
 *
 *   · a game, the coach: "Share before the game" — pick a formation and set
 *     pieces, share them with the squad or keep them to yourself;
 *   · a game, a family: a read-only card of what was shared, and nothing
 *     else of the playbook;
 *   · a training, the coach: the session plan, with last week's one tap away.
 *
 * Nothing unless the club added the playbook and the team has Coach Pro.
 */
type Kind = 'formation' | 'set_piece' | 'drill' | 'session'
type Attached = { id?: string | null; kind: Kind; name: string; data: Record<string, unknown>; shared?: boolean }
type Plan = { coach?: boolean; game?: boolean; team_id?: string; shared?: boolean; items: Attached[]; previous?: { event_id: string; starts_at: string; names: string[]; items: string[] | null } | null }
type LibraryItem = { id: string; kind: Kind; name: string; data: Record<string, unknown> }
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const line = { borderColor: 'var(--line)' }

export function EventPlan({ eventId, teamId, orgId, isCoach, isGame }: { eventId: string; teamId: string; orgId: string; isCoach: boolean; isGame: boolean }) {
  // A family has nothing to see on a training, so nothing is asked.
  if (!isCoach && !isGame) return null
  return (
    <WhenPro teamId={teamId} feature="playbook" orgId={orgId} staffOnly line="The playbook is part of Coach Pro.">
      <Inner eventId={eventId} teamId={teamId} isCoach={isCoach} isGame={isGame} />
    </WhenPro>
  )
}

/** One attached thing, drawn read-only. */
export function PlanItem({ item }: { item: Attached }) {
  const d = item.data
  if (item.kind === 'formation') {
    return (
      <div data-plan-item="formation">
        <p className="text-sm font-semibold">{item.name}</p>
        <div className="mt-1.5"><FormationView data={d as unknown as FormationData} label={item.name} /></div>
        {str(d.notes) && <p className="mt-1.5 whitespace-pre-line text-sm text-ink-2">{str(d.notes)}</p>}
      </div>
    )
  }
  if (item.kind === 'set_piece') {
    return (
      <div data-plan-item="set_piece">
        <p className="text-sm font-semibold">{item.name}</p>
        <div className="mt-1.5"><Diagram data={diagramOf(d)} label={item.name} /></div>
        {str(d.notes) && <p className="mt-1.5 whitespace-pre-line text-sm text-ink-2">{str(d.notes)}</p>}
      </div>
    )
  }
  if (item.kind === 'drill') return <Drill name={item.name} data={d} minutes={typeof d.minutes === 'number' ? d.minutes : null} />
  const drills = (Array.isArray(d.drills) ? d.drills : []) as { name: string; minutes: number | null; data: Record<string, unknown> | null }[]
  const total = drills.reduce((n, x) => n + (x.minutes ?? 0), 0)
  return (
    <div data-plan-item="session">
      <p className="text-sm font-semibold">{item.name} <span className="font-normal text-ink-2">· {total} minutes</span></p>
      {str(d.notes) && <p className="mt-1 whitespace-pre-line text-sm text-ink-2">{str(d.notes)}</p>}
      <ol className="mt-2 grid gap-2">
        {drills.map((x, i) => (
          <li key={i} className="rounded-xl border p-3" style={line} data-plan-drill>
            <Drill name={`${i + 1}. ${x.name}`} data={x.data ?? {}} minutes={x.minutes} fold />
          </li>
        ))}
      </ol>
    </div>
  )
}

function Drill({ name, data, minutes, fold }: { name: string; data: Record<string, unknown>; minutes: number | null; fold?: boolean }) {
  const [open, setOpen] = useState(!fold)
  const points = (Array.isArray(data.points) ? data.points : []) as string[]
  const g = diagramOf(data.diagram)
  return (
    <div>
      <button type="button" className="flex w-full items-baseline gap-2 text-left text-sm" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="min-w-0 flex-1 font-semibold">{name}</span>
        {minutes != null && <span className="flex-none tabular-nums text-ink-2">{minutes} min</span>}
      </button>
      {open && (
        <div className="mt-1.5 grid gap-1.5 text-sm">
          {str(data.objective) && <p>{str(data.objective)}</p>}
          {(str(data.players) || str(data.equipment)) && <p className="text-ink-2">{[str(data.players), str(data.equipment)].filter(Boolean).join(' · ')}</p>}
          {points.length > 0 && <ul className="list-disc pl-5 text-ink-2">{points.map((p, i) => <li key={i}>{p}</li>)}</ul>}
          {(g.markers.length > 0 || g.strokes.length > 0) && <Diagram data={g} label={name} />}
        </div>
      )}
    </div>
  )
}

function Inner({ eventId, teamId, isCoach, isGame }: { eventId: string; teamId: string; isCoach: boolean; isGame: boolean }) {
  const [plan, setPlan] = useState<Plan | null>(null)
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    const { data, error } = await createClient().rpc('event_playbook' as never, { p_event: eventId } as never)
    if (!error) setPlan(data as unknown as Plan)
  }, [eventId])
  useEffect(() => {
    ;(async () => {
      await load()
    })()
  }, [load])

  async function attach(items: string[], share: boolean) {
    setBusy(true)
    setError(null)
    const { error } = await createClient().rpc('attach_playbook' as never, { p_event: eventId, p_items: items, p_share: share } as never)
    setBusy(false)
    if (error) return setError(error.message)
    setPicking(false)
    await load()
  }

  if (!plan) return null
  // A family: the shared plan, read-only, or nothing at all.
  if (!isCoach || !plan.coach) {
    if (plan.items.length === 0) return null
    return (
      <section className="mt-4" data-game-plan="family">
        <span className="eyebrow">The plan for this game</span>
        <div className="card mt-1 grid gap-4 p-3.5">
          {plan.items.map((i, k) => <PlanItem key={k} item={i} />)}
          <p className="text-xs text-ink-3">Shared by the coach with the squad.</p>
        </div>
      </section>
    )
  }
  const prev = plan.previous
  return (
    <section className="mt-4" data-game-plan="coach">
      <div className="sect">
        <span className="eyebrow">{isGame ? 'Game plan' : 'Session plan'}</span>
        {plan.items.length > 0 && <button type="button" className="text-xs" style={{ color: 'var(--brand-text)' }} onClick={() => setPicking(true)} data-change-plan>Change</button>}
      </div>
      {plan.items.length === 0 ? (
        <div className="card grid gap-2 p-3.5">
          <p className="text-sm text-ink-2">{isGame ? 'Pick a formation and set pieces from your playbook and share them with the squad before the game.' : 'Attach a session from your playbook.'}</p>
          {!isGame && prev?.items?.length ? (
            <button type="button" disabled={busy} className="btn w-full" onClick={() => void attach(prev.items ?? [], false)} data-reuse-last>
              Use last week’s: {prev.names.join(', ')}
            </button>
          ) : null}
          <button type="button" className={!isGame && prev?.items?.length ? 'w-full rounded-xl border px-4 py-2.5 text-sm font-semibold' : 'btn w-full'} style={!isGame && prev?.items?.length ? line : undefined} onClick={() => setPicking(true)} data-open-plan>
            {isGame ? 'Share before the game' : 'Choose a session'}
          </button>
          <Link href={`/admin/teams/${teamId}/playbook`} className="text-center text-xs underline underline-offset-2 text-ink-3">Open the playbook</Link>
        </div>
      ) : (
        <div className="card grid gap-4 p-3.5">
          {isGame && (
            <p className="text-xs font-semibold" style={{ color: plan.shared ? 'var(--yes)' : 'var(--ink-2)' }} data-plan-state>
              {plan.shared ? 'Shared with the squad’s families' : 'Only you can see this'}
            </p>
          )}
          {plan.items.map((i, k) => <PlanItem key={k} item={i} />)}
        </div>
      )}
      {error && <p className="mt-1 text-sm" role="alert" style={{ color: 'var(--no)' }}>{error}</p>}
      {picking && <Picker teamId={teamId} isGame={isGame} busy={busy} current={plan.items.map((i) => i.id ?? '').filter(Boolean)} onClose={() => setPicking(false)} onAttach={attach} />}
    </section>
  )
}

function Picker({ teamId, isGame, busy, current, onClose, onAttach }: { teamId: string; isGame: boolean; busy: boolean; current: string[]; onClose: () => void; onAttach: (items: string[], share: boolean) => Promise<void> }) {
  const [items, setItems] = useState<LibraryItem[] | null>(null)
  const [formation, setFormation] = useState<string | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  useEffect(() => {
    let live = true
    void createClient().rpc('playbook' as never, { p_team: teamId } as never).then(({ data }) => {
      if (!live) return
      const all = ((data as unknown as { items: LibraryItem[] } | null)?.items ?? [])
      setItems(all)
      setFormation(all.find((i) => i.kind === 'formation' && current.includes(i.id))?.id ?? null)
      setPicked(all.filter((i) => i.kind !== 'formation' && current.includes(i.id)).map((i) => i.id))
    })
    return () => {
      live = false
    }
  }, [teamId]) // eslint-disable-line react-hooks/exhaustive-deps -- `current` seeds the first choice only
  const kinds: Kind[] = isGame ? ['set_piece'] : ['session', 'drill']
  const chosen = [...(formation ? [formation] : []), ...picked]
  const row = (i: LibraryItem, on: boolean, tap: () => void) => (
    <li key={i.id}>
      <button type="button" aria-pressed={on} onClick={tap} className="flex w-full items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm" style={line} data-pick={i.id} data-pick-kind={i.kind}>
        <span className="grid h-5 w-5 flex-none place-items-center rounded-md border text-xs font-bold" style={on ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : line} aria-hidden>{on ? '✓' : ''}</span>
        <span className="min-w-0 flex-1 truncate">{i.name}</span>
      </button>
    </li>
  )
  return (
    <Sheet onClose={onClose}>
      <div data-plan-picker>
        <h2 className="text-lg font-bold">{isGame ? 'Share before the game' : 'Session plan'}</h2>
        {!items ? <p className="mt-3 text-sm text-ink-3" data-skeleton>Loading…</p> : items.length === 0 ? (
          <p className="mt-3 text-sm text-ink-2">Your playbook is empty. <Link href={`/admin/teams/${teamId}/playbook`} className="underline underline-offset-2">Open the playbook</Link> to add to it.</p>
        ) : (
          <>
            {isGame && (
              <>
                <span className="eyebrow mt-3 block">Formation</span>
                <ul className="mt-1 grid gap-1">{items.filter((i) => i.kind === 'formation').map((i) => row(i, formation === i.id, () => setFormation(formation === i.id ? null : i.id)))}</ul>
              </>
            )}
            <span className="eyebrow mt-3 block">{isGame ? 'Set pieces' : 'Sessions and drills'}</span>
            <ul className="mt-1 grid gap-1">
              {items.filter((i) => kinds.includes(i.kind)).map((i) => row(i, picked.includes(i.id), () => setPicked((p) => (p.includes(i.id) ? p.filter((x) => x !== i.id) : [...p, i.id]))))}
            </ul>
            {isGame ? (
              <>
                <p className="mt-3 text-xs text-ink-3">Families and players with their own login see these on the game, read-only. Nothing else in your playbook is shown to them.</p>
                <button type="button" className="btn mt-2 w-full" disabled={busy || chosen.length === 0} onClick={() => void onAttach(chosen, true)} data-share-plan>Share with the squad</button>
                <button type="button" className="mt-2 w-full rounded-xl border px-4 py-2.5 text-sm font-semibold" style={line} disabled={busy} onClick={() => void onAttach(chosen, false)} data-keep-plan>
                  {chosen.length === 0 ? 'Take the plan off this game' : 'Keep it to myself'}
                </button>
              </>
            ) : (
              <button type="button" className="btn mt-3 w-full" disabled={busy} onClick={() => void onAttach(chosen, false)} data-attach-plan>{chosen.length === 0 ? 'Take the plan off' : 'Attach to this training'}</button>
            )}
          </>
        )}
      </div>
    </Sheet>
  )
}

/** The way into a squad's playbook, on the squad's page. */
export function PlaybookEntry({ teamId, orgId }: { teamId: string; orgId?: string | null }) {
  return (
    <div className="mt-6 empty:mt-0">
      <WhenPro teamId={teamId} feature="playbook" orgId={orgId} staffOnly line="The playbook is part of Coach Pro.">
        <Link href={`/admin/teams/${teamId}/playbook`} prefetch className="card flex items-center gap-3 px-3.5 py-3" data-playbook-entry>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">Playbook</span>
            <span className="block text-xs text-ink-2">Formations, set pieces, drills and sessions.</span>
          </span>
          <span className="flex-none rounded-full px-3.5 py-2 text-sm font-semibold" style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }}>Open</span>
        </Link>
      </WhenPro>
    </div>
  )
}
