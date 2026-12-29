'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { abnLabel, billingSettings, money, type Standing } from '@/lib/billing/rules'

/**
 * /platform/billing — every organisation, its plan, where it stands, what
 * comes in; trials ending and who is overdue; Analysis Pro by who paid; and
 * the settings: billing on or off for the whole platform, the prices, the
 * free start, the name and ABN on a tax invoice, a deal for one club.
 *
 * For joeylameri@outlook.com only, and that is the database's rule, not this
 * file's: `platform_billing()` is null for every other account, a platform
 * admin included (app_private.is_billing_admin, 0520), and so is every
 * writer here. Anyone else sees "Nothing here for you".
 */
type Org = {
  id: string; name: string; slug: string; type: string
  free: boolean; free_flag: boolean | null; free_reason: string | null; pilot: boolean
  custom_team_price_cents: number | null; custom_note: string | null
  teams: number; team_price_cents: number | null
  status: string; interval: string | null; period_end: string | null; cancel_at_period_end: boolean
  payment_method: string | null; standing: Standing; trial_ends_at: string | null
  mrr_cents: number; paid_cents: number; owed_cents: number
}
type Split = { mrr_cents: number; paid_cents?: number; subscribers?: number } | null
type Data = {
  live: boolean
  settings: Record<string, unknown>
  organisations: Org[]
  totals: { mrr_cents: number; paid_cents: number; paid_30d_cents: number; owed_cents: number; paying: number; trials: number; trials_ending_14d: number; overdue: number; read_only: number }
  analysis_pro: {
    clubs: { on_bill_mrr_cents: number; alone: { teams: number; mrr_cents: number }; comped_teams: number }
    parents: null | { web: Split; apple: Split; google: Split; comp: number; mrr_cents: number }
    store_fees: null | { apple_cents: number; google_cents: number; apple_bps: number; google_bps: number; placeholder: boolean }
  }
}

const day = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : '')

const PHASE: Record<string, { label: string; tone: 'ok' | 'warn' | 'bad' | 'quiet' }> = {
  off: { label: 'Not billed yet', tone: 'quiet' }, free: { label: 'Free', tone: 'quiet' }, trial: { label: 'Free start', tone: 'quiet' },
  active: { label: 'Paying', tone: 'ok' }, ending: { label: 'Cancelled', tone: 'warn' },
  unpaid: { label: 'Overdue', tone: 'warn' }, notice: { label: 'Notice given', tone: 'bad' }, read_only: { label: 'Read-only', tone: 'bad' },
}
const toneStyle = (tone: string) =>
  tone === 'ok' ? { background: 'var(--yes-bg)', color: 'var(--yes)' }
  : tone === 'bad' ? { background: 'var(--no-bg)', color: 'var(--no)' }
  : tone === 'warn' ? { background: 'var(--surface-2)', color: 'var(--accent)' }
  : { background: 'var(--surface-2)', color: 'var(--ink-2)' }

export function PlatformBilling() {
  const [data, setData] = useState<Data | null | undefined>(undefined)
  const [said, setSaid] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [filter, setFilter] = useState<'all' | 'billed' | 'trials' | 'overdue'>('all')

  const load = useCallback(async () => {
    const { data: d } = await createClient().rpc('platform_billing' as never)
    setData((d as unknown as Data | null) ?? null)
  }, [])
  useEffect(() => {
    ;(async () => {
      await load()
    })()
  }, [load])

  async function setting(key: string, value: unknown, done: string) {
    setBusy(true)
    setSaid(null)
    const { error } = await createClient().rpc('set_billing_setting' as never, { p_key: key, p_value: value } as never)
    setBusy(false)
    setSaid(error ? error.message : done)
    await load()
  }
  async function analysisPro(patch: Record<string, unknown>, done: string) {
    setBusy(true)
    setSaid(null)
    const { error } = await createClient().rpc('set_analysis_pro' as never, { p: patch } as never)
    setBusy(false)
    setSaid(error ? error.message : done)
    await load()
  }
  async function deal(org: Org, patch: Record<string, unknown>, done: string) {
    setBusy(true)
    setSaid(null)
    const { error } = await createClient().rpc('set_org_billing' as never, { p_academy: org.id, p_deal: patch } as never)
    setBusy(false)
    setSaid(error ? error.message : `${org.name}: ${done}`)
    await load()
  }

  if (data === undefined) return <main className="mx-auto max-w-5xl p-5"><div className="card h-64 animate-pulse" data-skeleton /></main>
  if (data === null) {
    return (
      <main className="mx-auto max-w-2xl p-5">
        <p className="rounded-xl bg-[var(--surface-2)] p-5 text-center text-sm text-ink-2" data-platform-billing-none>Nothing here for you.</p>
      </main>
    )
  }

  const s = billingSettings(Object.entries(data.settings).map(([key, value]) => ({ key, value })))
  const t = data.totals
  const orgs = data.organisations.filter((o) =>
    filter === 'all' ? true
    : filter === 'billed' ? !o.free
    : filter === 'trials' ? o.standing.phase === 'trial'
    : ['unpaid', 'notice', 'read_only'].includes(o.standing.phase ?? ''))
  const ap = data.analysis_pro
  const apLive = data.settings.analysis_pro_live === true
  const apPilot = Object.keys((data.settings.analysis_pro_pilot as Record<string, unknown> | undefined) ?? {})
  const clubsMrr = ap.clubs.on_bill_mrr_cents + ap.clubs.alone.mrr_cents

  return (
    <main className="mx-auto max-w-5xl p-4 sm:p-5" data-platform-billing>
      <p className="text-sm"><Link href="/platform" className="tap font-semibold underline">Platform</Link></p>
      <h1 className="mt-2 text-xl font-bold">Billing</h1>
      {said && <p className="card mt-3 p-3 text-sm" role="status" data-platform-said>{said}</p>}

      <section className="card mt-4 p-4 text-sm" data-billing-live={data.live ? '1' : '0'}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 basis-60">
            <p className="font-semibold">{data.live ? 'Billing is ON for every club and academy.' : 'Billing is OFF. No club sees a bill, a reminder or a limit.'}</p>
            <p className="mt-1 text-ink-2">
              {data.live
                ? 'Clubs and academies are in their free start or paying. Leagues and tournament organisers are free unless you set otherwise.'
                : 'Turning it on starts every existing club’s free start today. Stripe is in TEST mode whatever this says: no real money moves.'}
            </p>
          </div>
          <button type="button" className={data.live ? 'btn btn-quiet' : 'btn'} disabled={busy}
            onClick={() => { if (window.confirm(data.live ? 'Turn billing OFF for every club?' : 'Turn billing ON for every club and academy? Their free start begins today.')) void setting('billing_live', !data.live, data.live ? 'Billing is off.' : 'Billing is on.') }}
            data-billing-live-toggle>{data.live ? 'Turn billing off' : 'Turn billing on'}</button>
        </div>
      </section>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" data-platform-totals>
        <Stat label="MRR (GST incl.)" value={money(t.mrr_cents)} />
        <Stat label="Received, 30 days" value={money(t.paid_30d_cents)} />
        <Stat label="Received, all time" value={money(t.paid_cents)} />
        <Stat label="Paying clubs" value={String(t.paying)} />
        <Stat label="Free starts ending in 14 days" value={`${t.trials_ending_14d} of ${t.trials}`} />
        <Stat label="Overdue (read-only)" value={`${t.overdue} (${t.read_only})`} warn={t.overdue > 0} />
      </div>

      <h2 className="mt-7 text-xs font-semibold uppercase tracking-wide text-ink-2">Analysis Pro, by who pays</h2>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3" data-analysis-pro-split>
        <div className="card p-3 text-sm" data-split="clubs">
          <p className="text-xs text-ink-2">Clubs (Coach Pro, per team)</p>
          <p className="mt-1 text-xl font-bold tabular-nums">{money(clubsMrr)}<span className="text-sm font-normal text-ink-2"> a month</span></p>
          <p className="mt-1 text-ink-2">{money(ap.clubs.on_bill_mrr_cents)} on club bills · {money(ap.clubs.alone.mrr_cents)} from {ap.clubs.alone.teams} {ap.clubs.alone.teams === 1 ? 'team' : 'teams'} bought alone · {ap.clubs.comped_teams} comped</p>
        </div>
        <div className="card p-3 text-sm" data-split="parents">
          <p className="text-xs text-ink-2">Parents (per child)</p>
          <p className="mt-1 text-xl font-bold tabular-nums">{money(ap.parents?.mrr_cents ?? 0)}<span className="text-sm font-normal text-ink-2"> a month</span></p>
          <p className="mt-1 text-ink-2">
            {ap.parents
              ? `Web ${money(ap.parents.web?.mrr_cents ?? 0)} (${ap.parents.web?.subscribers ?? 0}) · Apple ${money(ap.parents.apple?.mrr_cents ?? 0)} (${ap.parents.apple?.subscribers ?? 0}) · Google ${money(ap.parents.google?.mrr_cents ?? 0)} (${ap.parents.google?.subscribers ?? 0}) · ${ap.parents.comp} comped`
              : 'Nothing sold yet.'}
          </p>
        </div>
        <div className="card p-3 text-sm" data-split="store_fees">
          <p className="text-xs text-ink-2">Store fees (what Apple and Google keep)</p>
          <p className="mt-1 text-xl font-bold tabular-nums">{money((ap.store_fees?.apple_cents ?? 0) + (ap.store_fees?.google_cents ?? 0))}<span className="text-sm font-normal text-ink-2"> a month</span></p>
          <p className="mt-1 text-ink-2">
            {ap.store_fees
              ? `Apple ${money(ap.store_fees.apple_cents)} at ${ap.store_fees.apple_bps / 100}% · Google ${money(ap.store_fees.google_cents)} at ${ap.store_fees.google_bps / 100}%${ap.store_fees.placeholder ? ' (rates are placeholders: an estimate)' : ''}`
              : 'None yet.'}
          </p>
        </div>
      </div>

      <h2 className="mt-7 text-xs font-semibold uppercase tracking-wide text-ink-2">Analysis Pro for parents</h2>
      <div className="card mt-2 grid grid-cols-1 gap-4 p-4 text-sm sm:grid-cols-2 lg:grid-cols-3" data-platform-analysis-pro data-live={apLive ? '1' : '0'}>
        <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 flex-1 basis-60">
            <span className="font-semibold">{apLive ? 'On sale to every family.' : 'Not on sale.'}</span>{' '}
            <span className="text-ink-2">{apLive ? 'A parent can buy it for a child whose team has no Coach Pro.' : `No family sees it${apPilot.length ? `, except in ${apPilot.length} pilot ${apPilot.length === 1 ? 'organisation' : 'organisations'}` : ''}. Pilot it on one club from that club’s Deal.`} Stripe is in TEST mode; the App Store and Google Play are not set up.</span>
          </p>
          <button type="button" className={apLive ? 'btn btn-quiet' : 'btn'} disabled={busy} data-analysis-pro-toggle
            onClick={() => { if (window.confirm(apLive ? 'Take Analysis Pro off sale?' : 'Put Analysis Pro on sale to every family?')) void analysisPro({ live: !apLive }, apLive ? 'Analysis Pro is off sale.' : 'Analysis Pro is on sale.') }}>
            {apLive ? 'Take off sale' : 'Put on sale'}
          </button>
        </div>
        <Money label="Per child per month" cents={typeof data.settings.analysis_pro_month_cents === 'number' ? data.settings.analysis_pro_month_cents : null} flag={data.settings.analysis_pro_price_placeholder !== false} busy={busy} onSave={(c) => setting('analysis_pro_month_cents', c, 'Saved. New subscriptions use it.')} name="ap-month" />
        <Money label="Per child per season (12 months)" cents={typeof data.settings.analysis_pro_season_cents === 'number' ? data.settings.analysis_pro_season_cents : null} flag={data.settings.analysis_pro_price_placeholder !== false} busy={busy} onSave={(c) => setting('analysis_pro_season_cents', c, 'Saved.')} name="ap-season" />
        <p className="text-ink-2">The App Store and Google Play prices are set in their own consoles (docs/APP_STORE.md): keep them the same as these.</p>
      </div>

      <h2 className="mt-7 text-xs font-semibold uppercase tracking-wide text-ink-2">The plan</h2>
      <div className="card mt-2 grid grid-cols-1 gap-4 p-4 text-sm sm:grid-cols-2 lg:grid-cols-3" data-platform-plan>
        <Money label="Per team per month" cents={s.monthCents} flag={s.pricePlaceholder} busy={busy} onSave={(c) => setting('billing_team_price_cents', c, 'Saved. New subscriptions use it; clubs already paying keep their price.')} name="month" />
        <Money label="Per team per year" cents={s.yearCents} flag={s.pricePlaceholder} busy={busy} onSave={(c) => setting('billing_team_price_year_cents', c, 'Saved.')} name="year" />
        <div data-plan="coach-pro">
          <p className="text-xs text-ink-2">Coach Pro per team per month</p>
          <p className="mt-1 font-semibold">{s.coachProCents !== null ? money(s.coachProCents) : 'Not set'}{s.coachProPlaceholder && <Flag />}</p>
          <p className="mt-1 text-ink-2">Set on <Link href="/platform" className="tap underline">Platform</Link>.</p>
        </div>
        <Text label="Free start, in days" value={String(s.trialDays)} busy={busy} name="trial" inputMode="numeric"
          onSave={(v) => setting('billing_trial_days', Number(v), 'Saved.')} />
        <Text label="Legal name on tax invoices" value={s.legalName} flag={s.identityPlaceholder} busy={busy} name="legal"
          onSave={(v) => setting('billing_legal_name', v, 'Saved. Mark the identity as real when the ABN is in too.')} />
        <Text label="ABN on tax invoices (11 digits)" value={s.abn ?? ''} flag={s.identityPlaceholder || !s.abn} busy={busy} name="abn" inputMode="numeric"
          shown={abnLabel(s.abn) ?? 'None yet'} onSave={(v) => setting('billing_abn', v.replace(/\s/g, ''), 'Saved.')} />
        {s.identityPlaceholder && s.abn && (
          <button type="button" className="btn btn-quiet sm:col-span-2 lg:col-span-3" disabled={busy} data-identity-real
            onClick={() => setting('billing_identity_placeholder', false, 'Invoices from now on are tax invoices in that name.')}>
            The legal name and ABN above are real: stop marking invoices as placeholders
          </button>
        )}
        <p className="text-ink-2 sm:col-span-2 lg:col-span-3">Prices include GST (10%). A tax invoice shows the GST inside the total. Until the legal name and ABN are real, every invoice says it is not yet a valid tax invoice.</p>
      </div>

      <div className="mt-7 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-2">Organisations ({orgs.length})</h2>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Which organisations">
          {(['all', 'billed', 'trials', 'overdue'] as const).map((f) => (
            <button key={f} type="button" role="tab" aria-selected={filter === f} onClick={() => setFilter(f)} data-filter={f}
              className="rounded-full border px-3 py-1.5 text-sm font-semibold"
              style={filter === f ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : { borderColor: 'var(--line)' }}>
              {f === 'all' ? 'All' : f === 'billed' ? 'Billed' : f === 'trials' ? 'Free starts' : 'Overdue'}
            </button>
          ))}
        </div>
      </div>
      <ul className="mt-2 grid grid-cols-1 gap-2" data-platform-orgs>
        {orgs.map((o) => {
          const phase = PHASE[o.standing.phase ?? 'off'] ?? PHASE.off
          return (
            <li key={o.id} className="card p-3 text-sm" data-org={o.id} data-phase={o.standing.phase}>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 lg:grid-cols-[minmax(0,2fr)_7rem_minmax(0,1.4fr)_5rem_6rem_minmax(0,1.3fr)_auto] lg:items-center">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{o.name}</span>
                  <span className="block truncate text-xs text-ink-3"><span className="capitalize">{o.type}</span> · /{o.slug}{o.pilot ? ' · pilot' : ''}</span>
                </span>
                <span className="justify-self-end rounded-full px-2.5 py-1 text-xs font-semibold lg:justify-self-start" style={toneStyle(phase.tone)} data-org-phase>{phase.label}</span>
                <span className="min-w-0 text-ink-2" data-org-plan>
                  {o.free ? (o.free_reason ? `Free: ${o.free_reason}` : o.free_flag === true ? 'Free (set by you)' : 'Free by type')
                    : `${o.team_price_cents !== null ? money(o.team_price_cents) : '—'} a team${o.custom_team_price_cents !== null ? ' (deal)' : ''}${o.interval ? `, ${o.interval === 'year' ? 'yearly' : 'monthly'}` : ''}${o.payment_method ? `, ${o.payment_method === 'au_becs_debit' ? 'bank debit' : 'card'}` : ''}`}
                </span>
                <span className="tabular-nums text-ink-2">{o.teams} {o.teams === 1 ? 'team' : 'teams'}</span>
                <span className="font-semibold tabular-nums" data-org-mrr>{o.mrr_cents ? `${money(o.mrr_cents)}/mo` : '—'}</span>
                <span className="min-w-0 text-ink-2" data-org-when>
                  {o.standing.phase === 'trial' ? `Free until ${day(o.trial_ends_at)}`
                    : o.standing.phase === 'active' ? `Renews ${day(o.period_end)}`
                    : o.standing.phase === 'ending' ? `Ends ${day(o.period_end)}`
                    : ['unpaid', 'notice', 'read_only'].includes(o.standing.phase ?? '') ? `${o.standing.days} days overdue${o.owed_cents ? ` · ${money(o.owed_cents)} owed` : ''}`
                    : ''}
                </span>
                <button type="button" className="tap justify-self-end text-sm font-semibold underline" onClick={() => setEditing(editing === o.id ? null : o.id)} aria-expanded={editing === o.id} data-org-edit>Deal</button>
              </div>
              {editing === o.id && <DealEditor org={o} busy={busy} onSave={deal} apPilot={apPilot.includes(o.id)}
                onAnalysisPilot={(on) => analysisPro({ pilot: { academy: o.id, on } }, on ? `${o.name}: its families can buy Analysis Pro (a pilot).` : `${o.name}: out of the Analysis Pro pilot.`)} />}
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-xs text-ink-2">Money only. This page cannot read anyone’s messages, children or contact details. MRR counts subscriptions that are active today (a yearly one as a twelfth); “received” is what Stripe’s paid invoices to clubs add up to.</p>
    </main>
  )
}

function Flag() {
  return <span className="ml-2 rounded-full px-2 py-0.5 text-xs font-semibold" style={{ background: 'var(--surface-2)', color: 'var(--accent)' }} data-placeholder>Placeholder</span>
}

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="card p-3">
      <div className="text-xl font-bold tabular-nums" style={{ color: warn ? 'var(--accent)' : undefined }}>{value}</div>
      <div className="text-xs text-ink-2">{label}</div>
    </div>
  )
}

function Money({ label, cents, flag, busy, onSave, name }: { label: string; cents: number | null; flag: boolean; busy: boolean; onSave: (cents: number) => void; name: string }) {
  const [v, setV] = useState(cents !== null ? (cents / 100).toFixed(2) : '')
  return (
    <div data-plan={name}>
      <label className="grid gap-1 text-xs text-ink-2">
        <span>{label}{flag && <Flag />}</span>
        <span className="flex gap-2">
          <input inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} className="w-full min-w-0 rounded-lg border border-[var(--line)] bg-transparent px-2 py-2 text-sm text-ink" />
          <button type="button" className="btn btn-quiet flex-none" disabled={busy} onClick={() => { const c = Math.round(Number(v) * 100); if (Number.isFinite(c) && c >= 100) onSave(c) }}>Save</button>
        </span>
      </label>
    </div>
  )
}

function Text({ label, value, flag, busy, onSave, name, inputMode, shown }: { label: string; value: string; flag?: boolean; busy: boolean; onSave: (v: string) => void; name: string; inputMode?: 'numeric'; shown?: string }) {
  const [v, setV] = useState(value)
  return (
    <div data-plan={name}>
      <label className="grid gap-1 text-xs text-ink-2">
        <span>{label}{flag && <Flag />}{shown ? <span className="ml-2 text-ink-3">{shown}</span> : null}</span>
        <span className="flex gap-2">
          <input inputMode={inputMode} value={v} onChange={(e) => setV(e.target.value)} className="w-full min-w-0 rounded-lg border border-[var(--line)] bg-transparent px-2 py-2 text-sm text-ink" />
          <button type="button" className="btn btn-quiet flex-none" disabled={busy} onClick={() => onSave(v.trim())}>Save</button>
        </span>
      </label>
    </div>
  )
}

function DealEditor({ org, busy, onSave, apPilot, onAnalysisPilot }: { org: Org; busy: boolean; onSave: (org: Org, patch: Record<string, unknown>, done: string) => void; apPilot: boolean; onAnalysisPilot: (on: boolean) => void }) {
  const [price, setPrice] = useState(org.custom_team_price_cents !== null ? (org.custom_team_price_cents / 100).toFixed(2) : '')
  const [until, setUntil] = useState(org.trial_ends_at ? org.trial_ends_at.slice(0, 10) : '')
  const [reason, setReason] = useState(org.free_reason ?? '')
  return (
    <div className="mt-3 grid grid-cols-1 gap-3 border-t pt-3 sm:grid-cols-3" style={{ borderColor: 'var(--line-2)' }} data-deal-editor>
      <div>
        <p className="text-xs text-ink-2">Free or billed</p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {([['Free', true], ['Billed', false], ['By type', null]] as const).map(([label, v]) => (
            <button key={label} type="button" disabled={busy} data-free={String(v)}
              className="min-w-fit rounded-full border px-3 py-1.5 text-sm font-semibold"
              style={org.free_flag === v ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : { borderColor: 'var(--line)' }}
              onClick={() => onSave(org, { free: v, free_reason: v === true ? reason : null }, v === true ? 'free.' : v === false ? 'billed.' : 'free or billed by its type.')}>{label}</button>
          ))}
        </div>
        <label className="mt-2 grid gap-1 text-xs text-ink-2">Why free (optional)
          <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} className="rounded-lg border border-[var(--line)] bg-transparent px-2 py-2 text-sm text-ink" />
        </label>
      </div>
      <label className="grid content-start gap-1 text-xs text-ink-2">This club’s price per team per month (blank: the plan’s)
        <span className="flex gap-2">
          <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} className="w-full min-w-0 rounded-lg border border-[var(--line)] bg-transparent px-2 py-2 text-sm text-ink" />
          <button type="button" className="btn btn-quiet flex-none" disabled={busy} data-deal-price
            onClick={() => onSave(org, { custom_team_price_cents: price.trim() === '' ? null : Math.round(Number(price) * 100) }, price.trim() === '' ? 'back on the plan’s price.' : `${money(Math.round(Number(price) * 100))} a team.`)}>Save</button>
        </span>
      </label>
      <div className="flex flex-wrap gap-2 sm:col-span-3" data-deal-pilot>
        <button type="button" className="btn btn-quiet" disabled={busy} data-analysis-pilot={apPilot ? '1' : '0'} onClick={() => onAnalysisPilot(!apPilot)}>
          {apPilot ? 'End the Analysis Pro pilot here' : 'Pilot Analysis Pro for this organisation’s families'}
        </button>
        <button type="button" className="btn btn-quiet" disabled={busy} data-pilot={org.pilot ? '1' : '0'}
          onClick={() => onSave(org, { pilot: !org.pilot }, org.pilot ? 'out of the pilot.' : 'in the pilot: billing is on for this organisation alone, its free start from today.')}>
          {org.pilot ? 'Take out of the billing pilot' : 'Pilot billing on this organisation only'}
        </button>
      </div>
      <label className="grid content-start gap-1 text-xs text-ink-2">Free start ends (blank: worked out)
        <span className="flex gap-2">
          <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} className="w-full min-w-0 rounded-lg border border-[var(--line)] bg-transparent px-2 py-2 text-sm text-ink" />
          <button type="button" className="btn btn-quiet flex-none" disabled={busy} data-deal-trial
            onClick={() => onSave(org, { trial_ends_at: until ? new Date(`${until}T23:59:00+11:00`).toISOString() : null }, until ? `free until ${until}.` : 'free start worked out again.')}>Save</button>
        </span>
      </label>
    </div>
  )
}
