'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { AppBar, Screen } from '@/components/app-shell'
import { createClient } from '@/lib/supabase/client'
import { purchases } from '@/lib/adapters/purchases'
import { planLabel, priceFrom } from '@/lib/analysis-pro/rules'

/**
 * Analysis Pro (Joey, 20 Dec 2026; 0523): the family's children — the ones
 * at a club on Squadroom, and any the parent adds whose club is not — each
 * with where its Analysis Pro stands. One call, `analysis_pro_children`.
 *
 * It is also where Stripe Checkout sends a buyer back (`?session_id=`), and
 * where "Restore purchases" lives: one entitlement per child, whichever of
 * the web, the iPhone or Android it was bought on.
 */
export type Pro = {
  on: boolean; via: 'team' | 'own' | null; refusal: string | null
  entitlement: null | { id: string; source: string; status: string; plan: string | null; until: string | null; cancel_at_period_end: boolean; live: boolean; mine: boolean; superseded: boolean; ended_reason: string | null; refund_cents: number | null }
}
type Child = { kind: 'player' | 'own'; id: string; name: string; team: string | null; club: string | null; pro: Pro }
type Data = { on_sale: boolean; price: { month_cents: number | null; season_cents: number | null; placeholder: boolean }; children: Child[] }

export function proWords(c: { pro: Pro; team: string | null }): string {
  if (c.pro.via === 'team') return `Included: ${c.team ?? 'the team'} has Coach Pro`
  if (c.pro.via === 'own') return c.pro.entitlement?.cancel_at_period_end ? 'Analysis Pro, ending' : 'Analysis Pro'
  return 'No Analysis Pro'
}

export function AnalysisHub() {
  const [data, setData] = useState<Data | null | undefined>(undefined)
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [first, setFirst] = useState('')
  const [team, setTeam] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data: d } = await createClient().rpc('analysis_pro_children' as never)
    setData((d as unknown as Data | null) ?? null)
  }, [])

  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const session = q.get('session_id')
    const cancelled = q.get('cancelled')
    if (session || cancelled) window.history.replaceState(null, '', '/analysis')
    let live = true
    ;(async () => {
      if (cancelled) setNote('Nothing was charged.')
      if (session) {
        const r = await fetch('/api/analysis-pro/confirm', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: session }) }).catch(() => null)
        const j = r ? ((await r.json().catch(() => ({}))) as { ok?: boolean; error?: string }) : {}
        if (!live) return
        if (r?.ok && j.ok) setNote('Analysis Pro is on.')
        else setError(j.error ?? 'We could not check that payment. Open this screen again to try.')
      }
      if (live) await load()
    })()
    return () => {
      live = false
    }
  }, [load])

  async function add() {
    setBusy(true)
    setError(null)
    const { error: e } = await createClient().rpc('add_family_child' as never, { p_first_name: first, p_team_name: team } as never)
    setBusy(false)
    if (e) return setError(e.message.length < 120 ? e.message : 'That did not save. Try again.')
    setFirst('')
    setTeam('')
    setAdding(false)
    await load()
  }

  async function restore() {
    setBusy(true)
    setError(null)
    setNote(null)
    try {
      const held = await purchases.restore()
      const r = await fetch('/api/analysis-pro/restore', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(held) })
      const j = (await r.json().catch(() => ({}))) as { restored?: number; notes?: string[] }
      setNote(j.restored ? `Restored: ${j.restored} ${j.restored === 1 ? 'purchase' : 'purchases'} checked.` : 'Nothing to restore on this account.')
      await load()
    } catch {
      setError('No connection. Try again.')
    }
    setBusy(false)
  }

  const shell = (body: React.ReactNode) => (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
      <AppBar title="Analysis Pro" back="/more" />
      <Screen>{body}</Screen>
    </div>
  )
  if (data === undefined) return shell(<div className="p-4"><div className="card h-64 animate-pulse" data-skeleton /></div>)
  if (data === null) return shell(<p className="m-4 card p-6 text-center text-sm text-ink-2">Sign in to see this.</p>)

  const price = priceFrom(data.price)
  return shell(
    <div className="p-4" data-analysis-hub data-on-sale={data.on_sale ? '1' : '0'}>
      {note && <p className="card mb-3 p-3 text-sm" role="status" style={{ borderColor: 'var(--yes)' }} data-analysis-note>{note}</p>}
      {error && <p className="card mb-3 p-3 text-sm" role="alert" style={{ borderColor: 'var(--no)' }}>{error}</p>}

      <p className="px-1 text-sm text-ink-2" data-analysis-what>
        Your child’s minutes, goals, assists and cards, each game’s timeline, and your own game log from the sideline.
        Free when their team has Coach Pro{data.on_sale && price.monthCents ? `; otherwise ${planLabel('month', price.monthCents)}${price.seasonCents ? ` or ${planLabel('season', price.seasonCents)}` : ''} for one child` : ''}.
        Everything else in Squadroom stays free for families.
        {data.price.placeholder && data.on_sale ? <span className="tag ml-2" data-price-placeholder>Placeholder price</span> : null}
      </p>

      <div className="sect mt-5">
        <h2 className="eyebrow">Your children</h2>
      </div>
      {data.children.length === 0 ? (
        <p className="card p-4 text-sm text-ink-2" data-analysis-none>No children on this account yet. Add one below, even if their club is not on Squadroom.</p>
      ) : (
        <ul className="card overflow-hidden" data-analysis-children>
          {data.children.map((c) => (
            <li key={`${c.kind}-${c.id}`}>
              <Link href={`/analysis/${c.kind}/${c.id}`} className="row justify-between gap-3" data-analysis-child={c.id} data-kind={c.kind} data-on={c.pro.on ? '1' : '0'}>
                <span className="min-w-0">
                  <span className="block truncate font-medium">{c.name}</span>
                  <span className="block truncate text-sm text-ink-3">{[c.team, c.club ?? (c.kind === 'own' ? 'Your own record' : null)].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="flex-none rounded-full px-2.5 py-1 text-sm font-semibold" style={c.pro.on ? { background: 'var(--yes-bg)', color: 'var(--yes)' } : { background: 'var(--surface-2)', color: 'var(--ink-2)' }}>
                  {c.pro.via === 'team' ? 'Included' : c.pro.on ? 'On' : 'Off'}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {adding ? (
        <div className="card mt-3 grid grid-cols-[minmax(0,1fr)] gap-3 p-4 text-sm" data-add-child-form>
          <label className="grid gap-1 text-ink-2">Child’s first name
            <input value={first} onChange={(e) => setFirst(e.target.value)} maxLength={40} autoComplete="off" className="rounded-lg border border-[var(--line)] bg-transparent px-3 py-2.5 text-ink" />
          </label>
          <label className="grid gap-1 text-ink-2">Their team (optional)
            <input value={team} onChange={(e) => setTeam(e.target.value)} maxLength={80} autoComplete="off" className="rounded-lg border border-[var(--line)] bg-transparent px-3 py-2.5 text-ink" />
          </label>
          <p className="text-ink-2">Only you see this child and what you log. No club is told.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn min-w-fit flex-1" disabled={busy || !first.trim()} onClick={add} data-add-child-save>Add</button>
            <button type="button" className="btn btn-quiet min-w-fit flex-1" onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn btn-quiet mt-3 w-full" onClick={() => setAdding(true)} data-add-child>Add a child whose club is not on Squadroom</button>
      )}

      <button type="button" className="tap mt-5 block w-full text-center text-sm font-semibold underline" disabled={busy} onClick={restore} data-restore-purchases>Restore purchases</button>
      <p className="mt-2 px-1 text-center text-sm text-ink-3">Bought on another phone or on the website? One Analysis Pro per child works everywhere you sign in.</p>
    </div>
  )
}
