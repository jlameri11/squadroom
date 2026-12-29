'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AppBar, Screen } from '@/components/app-shell'
import { AnalysisProLine } from '@/components/analysis-pro-line'
import { createClient } from '@/lib/supabase/client'
import { purchases } from '@/lib/adapters/purchases'
import { dollars, howToCancel, planLabel, priceFrom, type Plan, type Source } from '@/lib/analysis-pro/rules'
import type { Pro } from '../../analysis-hub'

/**
 * One child's Analysis Pro (0523). With it: their numbers from the club's
 * games (minutes, goals, assists, cards; this season and all time), each
 * game's timeline, and the family's own game log. Without it: the paywall —
 * one calm line and Upgrade, in the place those things would be, and
 * nothing else on the screen is held back (there is nothing else: every
 * free part of Squadroom is somewhere else and stays as it is).
 *
 * On the web Upgrade is Stripe Checkout; in the iPhone and Android apps it
 * is the shop's own purchase (lib/adapters/purchases.ts) and never a link
 * out to the website.
 */
type Game = { event: string; starts_at: string; opponent: string | null; score: { ours: number; theirs: number } | null; minutes: number | null; goals: number; assists: number; yellow: number; red: number; timeline: boolean }
type Totals = { games: number; minutes: number; goals: number; assists: number; yellow?: number; red?: number }
type Club = { on: boolean; name: string; pro: Pro; team?: string | null; games?: Game[]; season?: Totals; career?: Totals }
type Logged = { id: string; opponent: string; played_on: string; minutes: number | null; goals: number; assists: number; our_score: number | null; their_score: number | null; notes: string | null; state: string }
type Log = { may_log: boolean; pro: Pro; name: string; games: Logged[]; totals: Totals }
type Moment = { kind: string; minute: number | null; stoppage: number | null; period: number | null; ours: number | null; theirs: number | null; mine: string | null }
type Sale = { on_sale: boolean; price: { month_cents: number | null; season_cents: number | null; placeholder: boolean } }

const day = (iso: string) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Australia/Sydney' })
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Australia/Sydney' })

const MOMENT: Record<string, string> = { kick_off: 'Kick-off', half_time: 'Half time', period_end: 'Break', period_start: 'Back under way', full_time: 'Full time', goal_for: 'Goal', goal_against: 'Goal against', yellow: 'Yellow card', red: 'Red card', blue: 'Blue card', sub: 'Substitution' }

export function ChildAnalysis({ kind, id }: { kind: 'player' | 'own'; id: string }) {
  const router = useRouter()
  const [club, setClub] = useState<Club | null | undefined>(kind === 'player' ? undefined : null)
  const [log, setLog] = useState<Log | null | undefined>(undefined)
  const [sale, setSale] = useState<Sale | null>(null)
  const [plan, setPlan] = useState<Plan>('month')
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [moments, setMoments] = useState<Record<string, Moment[] | 'none'>>({})
  const [form, setForm] = useState<null | { opponent: string; played_on: string; minutes: string; goals: string; assists: string; notes: string }>(null)

  const load = useCallback(async () => {
    const db = createClient()
    const [c, l, s] = await Promise.all([
      kind === 'player' ? db.rpc('child_analysis' as never, { p_player: id } as never) : Promise.resolve({ data: null }),
      db.rpc('family_games_of' as never, { p_kind: kind, p_id: id } as never),
      db.rpc('analysis_pro_children' as never),
    ])
    if (kind === 'player') setClub((c.data as unknown as Club | null) ?? null)
    setLog((l.data as unknown as Log | null) ?? null)
    setSale((s.data as unknown as Sale | null) ?? null)
  }, [kind, id])
  useEffect(() => {
    ;(async () => {
      await load()
    })()
  }, [load])

  async function upgrade() {
    setBusy('buy')
    setError(null)
    try {
      const shop = purchases.shop()
      if (shop === 'web') {
        const r = await fetch('/api/analysis-pro/checkout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, id, plan }) })
        const j = (await r.json().catch(() => ({}))) as { url?: string; error?: string }
        if (r.ok && j.url) {
          window.location.href = j.url
          return
        }
        setError(j.error ?? 'That did not work. Try again.')
      } else if (!purchases.available()) {
        setError('Buying in the app is not ready yet.')
      } else {
        // In the app: the shop's own purchase. The intent says which child; the shop's signed receipt goes to the server.
        const { data, error: e } = await createClient().rpc('analysis_pro_intent' as never, { p_kind: kind, p_id: id, p_plan: plan, p_platform: shop } as never)
        const intent = data as unknown as { intent: string; product_id: string; base_plan: string | null } | null
        if (e || !intent) setError(e && e.message.length < 160 ? e.message : 'That did not work. Try again.')
        else {
          const receipt = await purchases.buy({ productId: intent.product_id, basePlanId: intent.base_plan, intent: intent.intent })
          if (receipt) {
            const r = await fetch(`/api/analysis-pro/${receipt.platform}/verify`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(receipt) })
            const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string; how_to_cancel?: string | null }
            if (r.ok && j.ok) setNote(j.how_to_cancel ? `Analysis Pro was already on for this child. ${j.how_to_cancel}` : 'Analysis Pro is on.')
            else setError(j.error ?? 'We could not check that purchase. Tap Restore purchases on the Analysis Pro screen.')
            await load()
          }
        }
      }
    } catch {
      setError('No connection. Try again.')
    }
    setBusy(null)
  }

  async function change(entitlementId: string, resume: boolean) {
    setBusy('change')
    setError(null)
    setNote(null)
    const r = await fetch('/api/analysis-pro/cancel', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ entitlementId, resume }) }).catch(() => null)
    const j = r ? ((await r.json().catch(() => ({}))) as { error?: string }) : { error: 'No connection. Try again.' }
    if (!r?.ok) setError(j.error ?? 'That did not work. Try again.')
    else setNote(resume ? 'Analysis Pro carries on.' : 'Cancelled. It stays on until the time you have paid for runs out.')
    await load()
    setBusy(null)
  }

  async function timeline(event: string) {
    if (open === event) return setOpen(null)
    setOpen(event)
    if (moments[event]) return
    const { data, error: e } = await createClient().rpc('child_game_timeline' as never, { p_event: event, p_player: id } as never)
    const got = (data as unknown as { moments?: Moment[] } | null)?.moments
    setMoments((m) => ({ ...m, [event]: e || !got?.length ? 'none' : got }))
  }

  async function saveGame(live: boolean) {
    if (!form) return
    setBusy('game')
    setError(null)
    const num = (v: string) => (v.trim() === '' ? null : Math.max(0, Math.round(Number(v))))
    const { data, error: e } = await createClient().rpc('log_family_game' as never, {
      p_kind: kind, p_id: id,
      p: { opponent: form.opponent, played_on: form.played_on, minutes: live ? null : num(form.minutes), goals: live ? 0 : num(form.goals) ?? 0, assists: live ? 0 : num(form.assists) ?? 0, notes: form.notes, state: 'typed' },
    } as never)
    setBusy(null)
    if (e) return setError(e.message.length < 120 ? e.message : 'That did not save. Try again.')
    setForm(null)
    if (live && data) return router.push(`/analysis/log/${data as unknown as string}`)
    await load()
  }

  async function removeGame(game: string) {
    await createClient().rpc('delete_family_game' as never, { p_game: game } as never)
    await load()
  }

  const name = club?.name ?? log?.name ?? ''
  const shell = (body: React.ReactNode) => (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
      <AppBar title={name ? `${name}: Analysis Pro` : 'Analysis Pro'} back="/analysis" />
      <Screen>{body}</Screen>
    </div>
  )
  if (club === undefined || log === undefined) return shell(<div className="p-4"><div className="card h-64 animate-pulse" data-skeleton /></div>)
  if (log === null && !club) return shell(<p className="m-4 card p-6 text-center text-sm text-ink-2" data-analysis-not-yours>That is not a child of yours.</p>)

  const pro: Pro | undefined = club?.pro ?? log?.pro
  const on = pro?.on === true
  const ent = pro?.entitlement ?? null
  const price = priceFrom(sale?.price)
  const cents = plan === 'month' ? price.monthCents : price.seasonCents
  const cancelHow = ent ? howToCancel(ent.source as Source) : null

  return shell(
    <div className="p-4" data-child-analysis data-on={on ? '1' : '0'} data-via={pro?.via ?? ''}>
      {note && <p className="card mb-3 p-3 text-sm" role="status" style={{ borderColor: 'var(--yes)' }} data-analysis-note>{note}</p>}
      {error && <p className="card mb-3 p-3 text-sm" role="alert" style={{ borderColor: 'var(--no)' }} data-analysis-error>{error}</p>}

      {/* Where this child's Analysis Pro stands. */}
      {on && pro?.via === 'team' && (
        <p className="card p-3.5 text-sm" data-pro-included>
          <span className="font-semibold">Included.</span> <span className="text-ink-2">{club?.team ?? 'The team'} has Coach Pro, so Analysis Pro is free for {name}.</span>
        </p>
      )}
      {on && pro?.via === 'own' && ent && (
        <div className="card p-3.5 text-sm" data-pro-own data-source={ent.source}>
          <p>
            <span className="font-semibold">Analysis Pro is on.</span>{' '}
            <span className="text-ink-2">
              {ent.source === 'comp' ? (ent.until ? `Until ${day(ent.until)}.` : '')
                : ent.cancel_at_period_end ? `Ends ${ent.until ? day(ent.until) : 'soon'}.`
                : `Renews ${ent.until ? day(ent.until) : ''}${ent.source === 'apple' ? ' through the App Store' : ent.source === 'google' ? ' through Google Play' : ''}.`}
            </span>
          </p>
          {ent.mine && ent.source === 'stripe' && ent.status === 'active' && (
            <button type="button" className="tap mt-2 text-sm font-semibold underline" disabled={busy !== null} onClick={() => change(ent.id, ent.cancel_at_period_end)} data-pro-change>
              {ent.cancel_at_period_end ? 'Keep Analysis Pro' : 'Cancel'}
            </button>
          )}
          {ent.mine && cancelHow && <p className="mt-2 text-ink-2" data-pro-how-to-cancel>To cancel: {cancelHow}</p>}
        </div>
      )}
      {/* The team got Coach Pro while a store subscription was running: we cannot cancel it for them. */}
      {ent?.superseded && ent.mine && cancelHow && ent.status === 'active' && (
        <p className="card mt-3 p-3.5 text-sm" style={{ borderColor: 'var(--accent)' }} data-pro-superseded>
          <span className="font-semibold">You no longer need to pay for this.</span> <span className="text-ink-2">The team’s Coach Pro now covers {name}. We cannot cancel an app subscription for you. {cancelHow}</span>
        </p>
      )}
      {ent?.ended_reason === 'team_has_coach_pro' && ent.mine && (
        <p className="card mt-3 p-3.5 text-sm first:mt-0" data-pro-refunded>
          <span className="text-ink-2">Your subscription ended when the team got Coach Pro{ent.refund_cents ? `, and ${dollars(ent.refund_cents)} for the unused time was refunded to your card` : ''}.</span>
        </p>
      )}

      {/* THE PAYWALL: one calm line and Upgrade. Never a pop-up. */}
      {!on && (
        <div className="mt-3" data-paywall>
          <AnalysisProLine name={name} note={sale?.on_sale ? null : 'It is not on sale yet.'} />
          {sale?.on_sale && pro?.refusal === null && (
            <div className="card mt-3 p-4 text-sm" data-upgrade>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Monthly or per season">
                {(['month', 'season'] as const).map((p) => {
                  const c = p === 'month' ? price.monthCents : price.seasonCents
                  return c ? (
                    <button key={p} type="button" role="radio" aria-checked={plan === p} onClick={() => setPlan(p)} data-plan={p}
                      className="min-w-fit flex-1 rounded-lg border px-3 py-2.5 text-left"
                      style={{ borderColor: plan === p ? 'var(--brand)' : 'var(--line)', boxShadow: plan === p ? 'inset 0 0 0 1px var(--brand)' : undefined }}>
                      <span className="block font-semibold">{p === 'month' ? 'Monthly' : 'Per season'}</span>
                      <span className="block text-ink-2">{planLabel(p, c)}</span>
                    </button>
                  ) : null
                })}
              </div>
              <button type="button" className="btn mt-3 w-full" disabled={busy !== null || !cents} onClick={upgrade} data-upgrade-button>Upgrade</button>
              <p className="mt-2 text-ink-2">
                For {name} only{price.placeholder ? ' (placeholder price)' : ''}. A season is twelve months. Cancel any time. If {name}’s team gets Coach Pro, this ends and the unused time is refunded.
              </p>
            </div>
          )}
          {pro?.refusal && sale?.on_sale && <p className="mt-2 px-1 text-sm text-ink-2" data-upgrade-refusal>{pro.refusal}</p>}
        </div>
      )}

      {/* The club's games: only for a child at a club on Squadroom, and only with Analysis Pro. */}
      {on && club?.on && (
        <>
          <div className="sect mt-6"><h2 className="eyebrow">This season</h2><span className="text-sm text-ink-2">{club.team}</span></div>
          <dl className="grid grid-cols-4 gap-2 text-center" data-season-totals>
            {([['Minutes', club.season?.minutes], ['Goals', club.season?.goals], ['Assists', club.season?.assists], ['Cards', (club.season?.yellow ?? 0) + (club.season?.red ?? 0)]] as const).map(([label, v]) => (
              <div key={label} className="card px-1 py-3">
                <dd className="text-xl font-bold tabular-nums" data-total={label.toLowerCase()}>{v ?? 0}</dd>
                <dt className="text-xs text-ink-2">{label}</dt>
              </div>
            ))}
          </dl>
          <p className="mt-2 px-1 text-sm text-ink-2" data-career-totals>
            All time: {club.career?.games ?? 0} {club.career?.games === 1 ? 'game' : 'games'} · {club.career?.minutes ?? 0} minutes · {club.career?.goals ?? 0} {club.career?.goals === 1 ? 'goal' : 'goals'} · {club.career?.assists ?? 0} {club.career?.assists === 1 ? 'assist' : 'assists'}
          </p>

          <div className="sect mt-6"><h2 className="eyebrow">Games</h2></div>
          {club.games && club.games.length > 0 ? (
            <ul className="card overflow-hidden" data-club-games>
              {club.games.map((g) => (
                <li key={g.event} className="border-b last:border-b-0" style={{ borderColor: 'var(--line-2)' }}>
                  <button type="button" className="row w-full justify-between gap-3 text-left" onClick={() => (g.timeline ? timeline(g.event) : undefined)} aria-expanded={open === g.event} data-club-game={g.event}>
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{g.opponent ? `v ${g.opponent}` : 'Game'}{g.score ? ` · ${g.score.ours}–${g.score.theirs}` : ''}</span>
                      <span className="block truncate text-sm text-ink-3">{day(g.starts_at)}</span>
                    </span>
                    <span className="flex-none text-right text-sm tabular-nums text-ink-2">
                      {g.minutes !== null ? `${g.minutes}′` : '—'}{g.goals ? ` · ${g.goals}G` : ''}{g.assists ? ` · ${g.assists}A` : ''}{g.yellow ? ' · Y' : ''}{g.red ? ' · R' : ''}
                    </span>
                  </button>
                  {open === g.event && (
                    <ol className="px-3.5 pb-3 text-sm" data-timeline>
                      {moments[g.event] === undefined ? <li className="text-ink-3">…</li>
                        : moments[g.event] === 'none' ? <li className="text-ink-3">No timeline was kept for this game.</li>
                        : (moments[g.event] as Moment[]).map((m, i) => (
                          <li key={i} className="flex gap-3 py-1" data-moment={m.kind} data-mine={m.mine ?? ''}>
                            <span className="w-9 flex-none tabular-nums text-ink-3">{m.minute !== null ? `${m.minute}${m.stoppage ? `+${m.stoppage}` : ''}′` : ''}</span>
                            <span className={m.mine ? 'font-semibold' : ''}>
                              {m.mine === 'scored' ? `${name} scored` : m.mine === 'assisted' ? `Goal, ${name}’s assist` : m.mine === 'on' ? `${name} came on` : m.mine === 'off' ? `${name} came off`
                                : m.mine === 'card' ? `${MOMENT[m.kind]} for ${name}` : MOMENT[m.kind] ?? m.kind}
                              {(m.kind === 'goal_for' || m.kind === 'goal_against') && m.ours !== null ? ` (${m.ours}–${m.theirs})` : ''}
                            </span>
                          </li>
                        ))}
                    </ol>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="card p-4 text-sm text-ink-2" data-club-games-none>Nothing recorded yet. Minutes and goals appear here when the coach records them; you can keep your own log below.</p>
          )}
        </>
      )}

      {/* The family's own log: for a child at any club, or none on Squadroom. */}
      <div className="sect mt-6">
        <h2 className="eyebrow">Your own game log</h2>
        {log && log.games.length > 0 && <span className="text-sm text-ink-2" data-log-totals>{log.totals.games} · {log.totals.minutes}′ · {log.totals.goals}G · {log.totals.assists}A</span>}
      </div>
      {log && log.games.length > 0 && (
        <ul className="card mb-3 overflow-hidden" data-family-games>
          {log.games.map((g) => (
            <li key={g.id} className="row justify-between gap-3" data-family-game={g.id} data-state={g.state}>
              <span className="min-w-0">
                <span className="block truncate font-medium">v {g.opponent}{g.our_score !== null && g.their_score !== null ? ` · ${g.our_score}–${g.their_score}` : ''}</span>
                <span className="block truncate text-sm text-ink-3">{day(`${g.played_on}T12:00:00+11:00`)}{g.notes ? ` · ${g.notes}` : ''}</span>
              </span>
              <span className="flex flex-none items-center gap-3 text-sm tabular-nums text-ink-2">
                {g.state === 'live' ? <Link href={`/analysis/log/${g.id}`} className="tap font-semibold underline" data-resume-live>Carry on</Link>
                  : <span>{g.minutes !== null ? `${g.minutes}′` : '—'}{g.goals ? ` · ${g.goals}G` : ''}{g.assists ? ` · ${g.assists}A` : ''}</span>}
                <button type="button" className="tap text-ink-3" aria-label={`Remove the game against ${g.opponent}`} onClick={() => removeGame(g.id)} data-remove-game>✕</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {log?.may_log ? (
        form ? (
          <div className="card grid grid-cols-[minmax(0,1fr)] gap-3 p-4 text-sm" data-game-form>
            <label className="grid gap-1 text-ink-2">Played against
              <input value={form.opponent} onChange={(e) => setForm({ ...form, opponent: e.target.value })} maxLength={80} className="rounded-lg border border-[var(--line)] bg-transparent px-3 py-2.5 text-ink" data-game-opponent />
            </label>
            <label className="grid gap-1 text-ink-2">On
              <input type="date" value={form.played_on} max={today()} onChange={(e) => setForm({ ...form, played_on: e.target.value })} className="rounded-lg border border-[var(--line)] bg-transparent px-3 py-2.5 text-ink" />
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['minutes', 'goals', 'assists'] as const).map((k) => (
                <label key={k} className="grid gap-1 capitalize text-ink-2">{k}
                  <input inputMode="numeric" value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value.replace(/[^0-9]/g, '') })} className="w-full min-w-0 rounded-lg border border-[var(--line)] bg-transparent px-3 py-2.5 text-ink" data-game-field={k} />
                </label>
              ))}
            </div>
            <label className="grid gap-1 text-ink-2">Notes (only you see them)
              <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} maxLength={1000} rows={2} className="rounded-lg border border-[var(--line)] bg-transparent px-3 py-2.5 text-ink" />
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn min-w-fit flex-1" disabled={busy !== null || !form.opponent.trim()} onClick={() => saveGame(false)} data-game-save>Save</button>
              <button type="button" className="btn btn-quiet min-w-fit flex-1" disabled={busy !== null || !form.opponent.trim()} onClick={() => saveGame(true)} data-game-live>Log it live instead</button>
              <button type="button" className="btn btn-quiet min-w-fit" onClick={() => setForm(null)}>Cancel</button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn btn-quiet w-full" onClick={() => setForm({ opponent: '', played_on: today(), minutes: '', goals: '', assists: '', notes: '' })} data-log-a-game>Log a game</button>
        )
      ) : (
        on ? null : <p className="px-1 text-sm text-ink-2" data-log-locked>Logging a game, typed in or live from the sideline, comes with Analysis Pro.</p>
      )}
      {log && log.games.length === 0 && log.may_log && !form && <p className="mt-2 px-1 text-sm text-ink-2">Type a game in afterwards, or log it live from the sideline. Only you see it.</p>}
    </div>
  )
}
