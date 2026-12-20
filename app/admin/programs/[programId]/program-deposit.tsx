'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { money } from '@/lib/money'
import { depositSplit } from '@/components/conduct-sign'

type Fee = {
  id: string
  amount_cents: number
  currency: string
  due_on: string | null
  deposit_cents: number | null
  deposit_bps: number | null
  deposit_non_refundable: boolean
}

const cents = (v: string) => Math.round(Number(v.replace(/[^\d.]/g, '')) * 100)

/**
 * The program's fee and its deposit (hiro item 9, 0365): ONE total, with a
 * deposit — an amount or a percentage — paid now and the rest by a day. The
 * deposit is part of the fee, never a second fee; the rest is owed on the
 * same fee with its due date, reminders and instalments as before.
 */
export function ProgramDeposit({ programId }: { programId: string }) {
  const [fee, setFee] = useState<Fee | null | undefined>(undefined)
  const [amount, setAmount] = useState('')
  const [kind, setKind] = useState<'none' | 'amount' | 'percent'>('none')
  const [deposit, setDeposit] = useState('')
  const [percent, setPercent] = useState('25')
  const [restBy, setRestBy] = useState('')
  const [noRefund, setNoRefund] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const load = useCallback(async () => {
    const supabase = createClient()
    const { data: p } = await supabase.from('programs').select('payment_request_id').eq('id', programId).maybeSingle()
    if (!p?.payment_request_id) return setFee(null)
    const { data } = await supabase.from('payment_requests').select('*').eq('id', p.payment_request_id).maybeSingle()
    const f = data as unknown as Fee | null
    setFee(f)
    if (f) {
      setAmount((f.amount_cents / 100).toFixed(2))
      setKind(f.deposit_cents ? 'amount' : f.deposit_bps ? 'percent' : 'none')
      setDeposit(f.deposit_cents ? (f.deposit_cents / 100).toFixed(2) : '')
      setPercent(f.deposit_bps ? String(f.deposit_bps / 100) : '25')
      setRestBy(f.due_on ?? '')
      setNoRefund(Boolean(f.deposit_non_refundable))
    }
  }, [programId])

  useEffect(() => {
    ;(async () => {
      await load()
    })()
  }, [load])

  if (fee === undefined) return null

  const total = cents(amount)
  const dep = kind === 'amount' ? cents(deposit) : kind === 'percent' ? Math.round((total * Number(percent || 0)) / 100) : 0
  const depositOk = kind === 'none' || (dep >= 100 && total - dep >= 100)
  const valid = total >= 100 && total <= 500000 && depositOk

  async function save() {
    setBusy(true)
    setError(null)
    setSaved(false)
    const supabase = createClient()
    if (!fee || fee.amount_cents !== total) {
      const { error } = await supabase.rpc('set_program_fee', { p_program: programId, p_amount_cents: total, p_due_on: restBy || undefined } as never)
      if (error) {
        setBusy(false)
        return setError(error.message)
      }
    }
    const { error } = await supabase.rpc('set_program_deposit' as never, {
      p_program: programId,
      p_deposit_cents: kind === 'amount' ? dep : null,
      p_deposit_percent: kind === 'percent' ? Number(percent) : null,
      p_rest_by: restBy || null,
      p_non_refundable: kind !== 'none' && noRefund,
    } as never)
    setBusy(false)
    if (error) return setError(error.message)
    setSaved(true)
    await load()
  }

  const field = 'mt-0.5 w-full rounded-lg border border-[var(--line)] p-2 tabular-nums'
  return (
    <section className="card mb-4 p-3.5" data-program-deposit>
      <h2 className="font-semibold">Fee and deposit</h2>
      <div className="stack mt-2">
        <label className="text-sm">
          <span className="text-ink-2">The fee, per player (one total)</span>
          <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="300.00" className={field} data-fee-amount />
        </label>
        <label className="text-sm">
          <span className="text-ink-2">Deposit</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as 'none' | 'amount' | 'percent')} className={field} data-deposit-kind>
            <option value="none">No deposit — paid in full</option>
            <option value="amount">A dollar amount</option>
            <option value="percent">A percentage of the fee</option>
          </select>
        </label>
        {kind === 'amount' && (
          <label className="text-sm">
            <span className="text-ink-2">Deposit amount</span>
            <input value={deposit} onChange={(e) => setDeposit(e.target.value)} inputMode="decimal" placeholder="100.00" className={field} data-deposit-amount />
          </label>
        )}
        {kind === 'percent' && (
          <label className="text-sm">
            <span className="text-ink-2">Deposit, per cent</span>
            <input value={percent} onChange={(e) => setPercent(e.target.value.replace(/[^\d]/g, '').slice(0, 2))} inputMode="numeric" className={field} data-deposit-percent />
          </label>
        )}
        {kind !== 'none' && (
          <>
            <label className="text-sm">
              <span className="text-ink-2">The rest is due by</span>
              <input type="date" value={restBy} onChange={(e) => setRestBy(e.target.value)} className={field} data-deposit-rest-by />
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={noRefund} onChange={(e) => setNoRefund(e.target.checked)} className="mt-0.5" data-deposit-non-refundable />
              <span>
                Tell families the deposit is non-refundable
                <span className="block text-xs text-ink-3">Shown in words before they pay. A refund is still the Treasurer&apos;s decision.</span>
              </span>
            </label>
          </>
        )}
      </div>

      {valid && (
        <p className="mt-2 rounded-lg p-2.5 text-sm" style={{ background: 'var(--surface-2)' }} data-deposit-preview>
          Families see: <b>{money(total)}</b>
          {kind !== 'none' && dep > 0 ? ` — ${depositSplit(total, dep, restBy || null)}.` : ' — paid in full.'}
          {kind !== 'none' && noRefund ? ' The deposit is non-refundable.' : ''}
        </p>
      )}
      {!depositOk && total >= 100 && <p className="mt-2 text-xs" style={{ color: 'var(--no)' }}>The deposit and the rest must each be at least $1.00.</p>}
      {error && <p className="mt-2 rounded-lg p-2.5 text-sm" style={{ background: 'var(--no-bg)', color: 'var(--no)' }} role="alert">{error}</p>}
      <button onClick={save} disabled={busy || !valid} className="mt-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-brand-ink disabled:opacity-50" style={{ background: 'var(--brand)' }} data-deposit-save>
        {busy ? 'Saving…' : saved ? 'Saved' : 'Save'}
      </button>
    </section>
  )
}

type Sig = { player_id: string; player: string; signed: boolean; signed_name: string | null; signed_at: string | null; version: number | null; player_signed: boolean }

/**
 * Who has signed the Code of Conduct among this program's registrations
 * (hiro item 9, `conduct_signatures`): a count, and a filter to the ones who
 * have not. Nothing where the club asks for none.
 */
export function ConductSigned({ academyId, programId }: { academyId: string; programId: string }) {
  const [data, setData] = useState<{ asked: boolean; signed: number; unsigned: number; rows: Sig[] } | null>(null)
  const [only, setOnly] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    ;(async () => {
      const { data } = await createClient().rpc('conduct_signatures' as never, { p_academy: academyId, p_program: programId } as never)
      setData(data as unknown as { asked: boolean; signed: number; unsigned: number; rows: Sig[] } | null)
    })()
  }, [academyId, programId])

  if (!data?.asked || data.rows.length === 0) return null
  const rows = only ? data.rows.filter((r) => !r.signed) : data.rows
  return (
    <section className="card mb-4 p-3.5" data-conduct-signed>
      <button onClick={() => setOpen(!open)} className="flex w-full items-center justify-between gap-3 text-left" aria-expanded={open}>
        <span>
          <b className="block">Code of Conduct</b>
          <span className="text-sm text-ink-2" data-conduct-count>
            {data.signed} of {data.signed + data.unsigned} signed
          </span>
        </span>
        {data.unsigned > 0 && (
          <span className="flex-none rounded-full px-2.5 py-1 text-xs font-semibold" style={{ background: 'var(--no-bg)', color: 'var(--no)' }}>
            {data.unsigned} not signed
          </span>
        )}
      </button>
      {open && (
        <>
          <button
            onClick={() => setOnly(!only)}
            aria-pressed={only}
            className="mt-2 rounded-full border px-3 py-1.5 text-xs font-semibold"
            style={only ? { borderColor: 'var(--brand)', background: 'var(--brand-faint)', color: 'var(--brand-text)' } : { borderColor: 'var(--line)', color: 'var(--ink-2)' }}
            data-conduct-filter
          >
            Not signed only
          </button>
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {rows.map((r) => (
              <li key={r.player_id} className="flex items-baseline justify-between gap-2" data-conduct-signed-row={r.signed ? 'yes' : 'no'}>
                <span className="min-w-0 truncate">{r.player}</span>
                <span className="flex-none text-xs" style={{ color: r.signed ? 'var(--yes)' : 'var(--no)' }}>
                  {r.signed
                    ? `${r.signed_name} · ${r.signed_at ? new Date(r.signed_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) : ''} · v${r.version}${r.player_signed ? ' · player too' : ''}`
                    : 'not signed'}
                </span>
              </li>
            ))}
            {rows.length === 0 && <li className="text-ink-3">Everyone has signed.</li>}
          </ul>
        </>
      )}
    </section>
  )
}
