'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useCurrentOrg } from '@/lib/use-current-org'
import { useFeatures } from '@/lib/features'
import { ScreenSkeleton } from '@/components/screen-skeleton'
import { Sheet } from '@/components/sheet'
import { money } from '@/lib/money'
import { count } from '@/lib/plural'
import { XERO_FILES, kindLabel, kindsToMap, taxChoices, xeroFiles, type KindMap, type XeroMapping, type XeroRows } from '@/lib/xero'

type Settings = { mapping: XeroMapping; updated_at: string | null; club: string; type: string }
type StaffRow = { id: string; person_name: string; worked_on: string; unit: 'hours' | 'sessions'; quantity: number; rate_cents: number; amount_cents: number; note: string | null; paid_on: string | null }
type Staff = { rows: StaffRow[]; unpaid_cents: number; people: string[] }

const ymd = (d: Date) => d.toLocaleDateString('en-CA')
const dayOf = (s: string) => {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })
}
function range(which: 'last' | 'this' | 'quarter'): [string, string] {
  const now = new Date()
  if (which === 'this') return [ymd(new Date(now.getFullYear(), now.getMonth(), 1)), ymd(now)]
  if (which === 'last') return [ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1)), ymd(new Date(now.getFullYear(), now.getMonth(), 0))]
  return [ymd(new Date(now.getFullYear(), now.getMonth() - 3, 1)), ymd(new Date(now.getFullYear(), now.getMonth(), 0))]
}

/**
 * The Treasurer's Xero export: say which account each kind of money goes
 * to, pick the days, check the preview, download the three files. And the
 * record of casual-staff pay, which is one of the three.
 */
export function XeroScreen() {
  const org = useCurrentOrg()
  const { on, loaded } = useFeatures(org?.id)
  const [settings, setSettings] = useState<Settings | null | undefined>(undefined)
  const [mapping, setMapping] = useState<XeroMapping>({})
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState<string | null>(null)
  const [[from, to], setDays] = useState<[string, string]>(() => range('last'))
  const [rows, setRows] = useState<XeroRows | null>(null)
  const [rowsError, setRowsError] = useState<string | null>(null)
  const [staff, setStaff] = useState<Staff | null>(null)
  const [draft, setDraft] = useState<{ id: string | null; person_name: string; worked_on: string; unit: 'hours' | 'sessions'; quantity: string; rate: string; note: string; paid_on: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const enabled = Boolean(org) && loaded && on('xero_export')

  const loadSettings = useCallback(async () => {
    if (!org) return
    const { data } = await createClient().rpc('xero_mapping' as never, { p_academy: org.id } as never)
    const s = (data as unknown as Settings | null) ?? null
    setSettings(s)
    if (s) setMapping(s.mapping ?? {})
  }, [org])
  const loadRows = useCallback(async () => {
    if (!org) return
    const [{ data, error }, { data: sp }] = await Promise.all([
      createClient().rpc('xero_rows' as never, { p_academy: org.id, p_from: from, p_to: to } as never),
      createClient().rpc('staff_pay' as never, { p_academy: org.id, p_from: from, p_to: to } as never),
    ])
    setRowsError(error ? error.message : null)
    setRows(error ? null : ((data as unknown as XeroRows | null) ?? null))
    setStaff((sp as unknown as Staff | null) ?? null)
  }, [org, from, to])
  useEffect(() => {
    if (!enabled) return
    queueMicrotask(() => {
      void loadSettings()
    })
  }, [enabled, loadSettings])
  useEffect(() => {
    if (!enabled) return
    queueMicrotask(() => {
      void loadRows()
    })
  }, [enabled, loadRows])

  const files = useMemo(() => (rows ? xeroFiles(rows, mapping) : null), [rows, mapping])
  const league = settings?.type === 'league'
  const kinds = useMemo(() => kindsToMap(rows, league), [rows, league])

  if (!org || !loaded) return <ScreenSkeleton />
  if (!on('xero_export')) return null
  if (settings === undefined) return <ScreenSkeleton />
  if (settings === null) {
    return <p className="card m-5 p-5 text-center text-sm text-ink-2" data-xero-refused>The Xero export is for the people who look after the club&apos;s money: owners, admins, the President, the Secretary and the Treasurer.</p>
  }

  const setKind = (kind: string, patch: Partial<KindMap>) => {
    setMapping((m) => ({ ...m, kinds: { ...(m.kinds ?? {}), [kind]: { ...(m.kinds?.[kind] ?? {}), ...patch } } }))
    setDirty(true)
    setSaved(null)
  }
  async function saveMapping() {
    setSaving(true)
    setError(null)
    const { error } = await createClient().rpc('save_xero_settings' as never, { p_academy: org!.id, p_mapping: mapping } as never)
    setSaving(false)
    if (error) return setError(error.message)
    setDirty(false)
    setSaved('Saved.')
  }
  async function saveStaff() {
    if (!draft) return
    setBusy(true)
    setError(null)
    const rate = Number(draft.rate.replace(/[^0-9.]/g, ''))
    const { error } = await createClient().rpc('save_staff_pay' as never, {
      p_academy: org!.id,
      p_id: draft.id,
      p_data: { person_name: draft.person_name, worked_on: draft.worked_on, unit: draft.unit, quantity: draft.quantity, rate_cents: Number.isFinite(rate) ? Math.round(rate * 100) : null, note: draft.note, paid_on: draft.paid_on },
    } as never)
    setBusy(false)
    if (error) return setError(error.message)
    setDraft(null)
    await loadRows()
  }
  async function markStaff(id: string, paidOn: string | null, remove = false) {
    await createClient().rpc('mark_staff_pay' as never, { p_id: id, p_paid_on: paidOn, p_delete: remove } as never)
    await loadRows()
  }

  const link = (file: string) => `/api/export/xero?academyId=${org.id}&from=${from}&to=${to}&file=${file}`
  const field = 'mt-0.5 w-full rounded-lg border p-2.5 text-base'
  const line = { borderColor: 'var(--line)' }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 p-4 pb-10" data-xero>
      <p className="rounded-lg p-3 text-sm" style={{ background: 'var(--surface-2)', color: 'var(--ink-2)' }} data-xero-test-first>
        <b className="text-ink">Try a small import first.</b> Before your first real one, download a few days, import the files into Xero and check a
        handful of lines landed in the right accounts. Each file below says which of Xero&apos;s import templates it follows.
      </p>

      {/* 1. The days. */}
      <section data-xero-range>
        <span className="eyebrow">The days</span>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {([['last', 'Last month'], ['this', 'This month'], ['quarter', 'Last three months']] as const).map(([k, label]) => (
            <button key={k} onClick={() => setDays(range(k))} className="min-w-fit rounded-md border px-3 py-2 text-sm font-semibold" style={line} data-xero-preset={k}>
              {label}
            </button>
          ))}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <label className="text-sm">
            <span className="text-ink-2">From</span>
            <input type="date" value={from} onChange={(e) => e.target.value && setDays([e.target.value, to])} className={field} style={line} data-xero-from />
          </label>
          <label className="text-sm">
            <span className="text-ink-2">To</span>
            <input type="date" value={to} onChange={(e) => e.target.value && setDays([from, e.target.value])} className={field} style={line} data-xero-to />
          </label>
        </div>
        {rowsError && <p className="mt-2 text-sm" style={{ color: 'var(--no)' }} role="alert">{rowsError}</p>}
        {files && (
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm" data-xero-totals>
            {[
              ['Fees raised', files.totals.invoiced_cents],
              ['Received', files.totals.received_cents],
              ['Refunded', files.totals.refunded_cents],
              ['Paid to referees and staff', files.totals.paid_out_cents],
            ].map(([label, cents]) => (
              <div key={label as string} className="rounded-lg border p-3" style={line}>
                <dt className="text-xs text-ink-2">{label}</dt>
                <dd className="display text-xl tabular-nums">{money(cents as number)}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      {/* 2. Where each kind of money goes. */}
      <section data-xero-mapping>
        <span className="eyebrow">Where each kind of money goes in Xero</span>
        <p className="mt-1 text-xs text-ink-2">
          The account codes are yours: Xero → Accounting → Chart of accounts. A junior club&apos;s fees are often GST free; ask your accountant if unsure.
        </p>
        <label className="mt-2 block text-sm">
          <span className="text-ink-2">Tracking category, as named in Xero (leave empty for none)</span>
          <input
            value={mapping.tracking_name ?? ''}
            onChange={(e) => { setMapping((m) => ({ ...m, tracking_name: e.target.value })); setDirty(true); setSaved(null) }}
            placeholder="Team"
            maxLength={100}
            className={field}
            style={line}
            data-xero-tracking-name
          />
        </label>
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-2.5">
          {kinds.map((kind) => {
            const m = mapping.kinds?.[kind] ?? {}
            const needed = files?.missing.includes(kind)
            return (
              <fieldset key={kind} className="rounded-lg border p-3" style={{ borderColor: needed ? 'var(--accent)' : 'var(--line)' }} data-xero-kind={kind}>
                <legend className="px-1 text-sm font-semibold">{kindLabel(kind)}</legend>
                <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2">
                  <label className="text-xs text-ink-2">
                    Account code
                    <input value={m.account ?? ''} onChange={(e) => setKind(kind, { account: e.target.value.trim().slice(0, 10) })} inputMode="numeric" placeholder="200" className={`${field} tabular-nums`} style={line} data-xero-account />
                  </label>
                  <label className="text-xs text-ink-2">
                    Tax type
                    <select value={m.tax ?? ''} onChange={(e) => setKind(kind, { tax: e.target.value as KindMap['tax'] })} className={`${field} px-2`} style={line} data-xero-tax>
                      <option value="">Choose…</option>
                      {taxChoices(kind).map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                </div>
                {(mapping.tracking_name ?? '').trim() && (
                  <div className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-2">
                    <label className="text-xs text-ink-2">
                      {mapping.tracking_name} is
                      <select value={m.tracking ?? 'none'} onChange={(e) => setKind(kind, { tracking: e.target.value as KindMap['tracking'] })} className={`${field} px-2`} style={line} data-xero-tracking>
                        <option value="none">Not tracked</option>
                        <option value="team">The team&apos;s name</option>
                        <option value="program">The program&apos;s name</option>
                        <option value="fixed">Always the same</option>
                      </select>
                    </label>
                    {m.tracking === 'fixed' && (
                      <label className="text-xs text-ink-2">
                        Option, as named in Xero
                        <input value={m.tracking_option ?? ''} onChange={(e) => setKind(kind, { tracking_option: e.target.value })} maxLength={100} className={field} style={line} />
                      </label>
                    )}
                  </div>
                )}
                {needed && <p className="mt-1.5 text-xs" style={{ color: 'var(--accent-text, var(--ink-2))' }}>There is money of this kind in these days: it needs an account code and a tax type.</p>}
              </fieldset>
            )
          })}
        </div>
        {error && !draft && <p className="mt-2 text-sm" style={{ color: 'var(--no)' }} role="alert">{error}</p>}
        <button onClick={() => void saveMapping()} disabled={saving || !dirty} className="mt-3 w-full rounded-md px-4 py-3 font-semibold text-brand-ink disabled:opacity-50" style={{ background: 'var(--brand)' }} data-xero-save>
          {saving ? 'Saving…' : saved && !dirty ? 'Saved' : 'Save where the money goes'}
        </button>
      </section>

      {/* 3. The three files. */}
      <section data-xero-files>
        <span className="eyebrow">The files</span>
        {dirty && <p className="mt-1 text-xs text-ink-2">Save the mapping first: a download uses what is saved.</p>}
        <div className="mt-1.5 grid grid-cols-[minmax(0,1fr)] gap-3">
          {XERO_FILES.map((f) => {
            const table = files?.[f.key] ?? []
            const n = files?.counts[f.key] ?? 0
            const blocked = (files?.missing.length ?? 0) > 0 || dirty
            return (
              <article key={f.key} className="card p-4" data-xero-file={f.key}>
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="display text-lg">{f.name}</h2>
                  <span className="flex-none text-sm tabular-nums text-ink-2" data-xero-count={n}>
                    {f.key === 'invoices' ? count(n, 'invoice') : f.key === 'bank' ? count(n, 'line') : count(n, 'bill')}
                  </span>
                </div>
                <p className="mt-1 text-sm text-ink-2">{f.holds}</p>
                <dl className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-1 text-xs">
                  <div>
                    <dt className="inline font-semibold">Follows: </dt>
                    <dd className="inline text-ink-2" data-xero-template>{f.template}</dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold">Import it at: </dt>
                    <dd className="inline text-ink-2">{f.where}</dd>
                  </div>
                  <div className="text-ink-2">{f.note}</div>
                </dl>
                {n > 0 && (
                  <details className="mt-2" data-xero-preview>
                    <summary className="cursor-pointer text-sm font-semibold">Preview the first rows</summary>
                    <div className="mt-1.5 max-w-full overflow-x-auto rounded-md border" style={line}>
                      <table className="text-left text-xs">
                        <thead>
                          <tr>
                            {table[0].map((h, i) => (
                              <th key={i} className="whitespace-nowrap border-b px-2 py-1.5 font-semibold" style={line}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {table.slice(1, 6).map((r, i) => (
                            <tr key={i}>
                              {r.map((c, j) => (
                                <td key={j} className="whitespace-nowrap border-b px-2 py-1.5 tabular-nums" style={{ borderColor: 'var(--line-2)' }}>{c}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </details>
                )}
                {n === 0 ? (
                  <p className="mt-3 text-sm text-ink-3">Nothing in these days.</p>
                ) : blocked ? (
                  <p className="mt-3 text-sm text-ink-2" data-xero-blocked>
                    {dirty ? 'Save the mapping to download.' : `Set an account code and a tax type for: ${files!.missing.map(kindLabel).join(', ')}.`}
                  </p>
                ) : (
                  <a href={link(f.key)} className="mt-3 block rounded-md border px-4 py-3 text-center text-sm font-semibold" style={line} data-xero-download={f.key}>
                    Download the CSV
                  </a>
                )}
              </article>
            )
          })}
        </div>
      </section>

      {/* 4. Casual-staff pay: a record, never a payment. */}
      <section data-staff-pay>
        <div className="sect">
          <span className="eyebrow">Casual-staff pay</span>
          <button
            onClick={() => { setError(null); setDraft({ id: null, person_name: '', worked_on: ymd(new Date()), unit: 'hours', quantity: '', rate: '', note: '', paid_on: '' }) }}
            className="tap text-sm font-semibold underline underline-offset-2"
            data-staff-add
          >
            Add a record
          </button>
        </div>
        <p className="mt-1 text-xs text-ink-2">
          Who you paid for a day&apos;s coaching, canteen or set-up — a record for your books. Squadroom pays nobody and keeps no bank details.
          {staff && staff.unpaid_cents > 0 ? ` ${money(staff.unpaid_cents)} in all is recorded as not yet paid, these days and others.` : ''}
        </p>
        {staff && staff.rows.length === 0 && <p className="mt-2 text-sm text-ink-3">No records in these days.</p>}
        <ul className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-2">
          {(staff?.rows ?? []).map((r) => (
            <li key={r.id} className="rounded-lg border p-3" style={line} data-staff-row>
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{r.person_name}</span>
                  <span className="block text-xs text-ink-2">
                    {dayOf(r.worked_on)} · {Number(r.quantity)} {Number(r.quantity) === 1 ? r.unit.replace(/s$/, '') : r.unit} at {money(r.rate_cents)}
                    {r.note ? ` · ${r.note}` : ''}
                  </span>
                </span>
                <span className="flex-none text-right">
                  <span className="display block text-lg tabular-nums">{money(r.amount_cents)}</span>
                  <span className="rounded-full px-2.5 py-1 text-xs font-semibold" style={r.paid_on ? { background: 'var(--yes-bg)', color: 'var(--yes)' } : { background: 'var(--surface-2)', color: 'var(--ink-2)' }}>
                    {r.paid_on ? `Paid ${dayOf(r.paid_on)}` : 'Not paid yet'}
                  </span>
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-3 text-sm">
                <button onClick={() => void markStaff(r.id, r.paid_on ? null : ymd(new Date()))} className="tap font-semibold underline underline-offset-2" data-staff-paid>
                  {r.paid_on ? 'Not paid after all' : 'Mark paid today'}
                </button>
                <button
                  onClick={() => { setError(null); setDraft({ id: r.id, person_name: r.person_name, worked_on: r.worked_on, unit: r.unit, quantity: String(Number(r.quantity)), rate: (r.rate_cents / 100).toFixed(2), note: r.note ?? '', paid_on: r.paid_on ?? '' }) }}
                  className="tap underline underline-offset-2"
                >
                  Change
                </button>
                <button onClick={() => void markStaff(r.id, null, true)} className="tap text-ink-2 underline underline-offset-2">
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {draft && (
        <Sheet onClose={() => setDraft(null)}>
          <div className="p-4" data-staff-form>
            <h2 className="display text-xl">{draft.id ? 'Change this record' : 'Casual-staff pay'}</h2>
            <label className="mt-3 block text-sm">
              <span className="text-ink-2">Who</span>
              <input value={draft.person_name} onChange={(e) => setDraft({ ...draft, person_name: e.target.value })} list="staff-people" maxLength={80} className={field} style={line} data-staff-name />
              <datalist id="staff-people">
                {(staff?.people ?? []).map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </label>
            <label className="mt-3 block text-sm">
              <span className="text-ink-2">The day</span>
              <input type="date" value={draft.worked_on} onChange={(e) => setDraft({ ...draft, worked_on: e.target.value })} className={field} style={line} data-staff-day />
            </label>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <label className="text-sm">
                <span className="text-ink-2">How many</span>
                <input value={draft.quantity} onChange={(e) => setDraft({ ...draft, quantity: e.target.value })} inputMode="decimal" className={`${field} tabular-nums`} style={line} data-staff-quantity />
              </label>
              <label className="text-sm">
                <span className="text-ink-2">Of</span>
                <select value={draft.unit} onChange={(e) => setDraft({ ...draft, unit: e.target.value as 'hours' | 'sessions' })} className={`${field} px-2`} style={line} data-staff-unit>
                  <option value="hours">Hours</option>
                  <option value="sessions">Sessions</option>
                </select>
              </label>
            </div>
            <label className="mt-3 block text-sm">
              <span className="text-ink-2">Rate in dollars, for each {draft.unit === 'hours' ? 'hour' : 'session'}</span>
              <input value={draft.rate} onChange={(e) => setDraft({ ...draft, rate: e.target.value })} inputMode="decimal" className={`${field} tabular-nums`} style={line} data-staff-rate />
            </label>
            <label className="mt-3 block text-sm">
              <span className="text-ink-2">What for (optional)</span>
              <input value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} maxLength={200} className={field} style={line} />
            </label>
            <label className="mt-3 block text-sm">
              <span className="text-ink-2">Paid on (leave empty if not yet)</span>
              <input type="date" value={draft.paid_on} onChange={(e) => setDraft({ ...draft, paid_on: e.target.value })} className={field} style={line} />
            </label>
            {error && <p className="mt-2 text-sm" style={{ color: 'var(--no)' }} role="alert">{error}</p>}
            <button onClick={() => void saveStaff()} disabled={busy || draft.person_name.trim().length < 2 || !draft.quantity || !draft.rate} className="mt-4 w-full rounded-md px-4 py-3 font-semibold text-brand-ink disabled:opacity-50" style={{ background: 'var(--brand)' }} data-staff-save>
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </Sheet>
      )}
    </div>
  )
}
