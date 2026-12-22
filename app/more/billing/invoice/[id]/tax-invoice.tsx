'use client'

import { useEffect, useState } from 'react'
import { AppBar, Screen } from '@/components/app-shell'
import { createClient } from '@/lib/supabase/client'
import { taxInvoice, type TaxInvoice } from '@/lib/billing/rules'

/**
 * A tax invoice, drawn by us from the invoice Stripe issued (0520's
 * `billing_invoice`: the club's owners and Treasurer). The Australian
 * layout: the words "Tax invoice", who sold and their ABN, who bought, the
 * date, each line, and the GST inside the total. While Squadroom's legal
 * name and ABN are placeholders the page says so in a line that also prints.
 */
export function TaxInvoicePage({ id }: { id: string }) {
  const [inv, setInv] = useState<TaxInvoice | null | undefined>(undefined)
  useEffect(() => {
    let live = true
    createClient().rpc('billing_invoice' as never, { p_invoice: id } as never).then(({ data }) => {
      if (live) setInv(data ? taxInvoice(data as unknown as Parameters<typeof taxInvoice>[0]) : null)
    })
    return () => {
      live = false
    }
  }, [id])

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col print:max-w-none">
      <div className="print:hidden"><AppBar title="Tax invoice" back="/more/billing" /></div>
      <Screen>
        {inv === undefined ? (
          <div className="p-4"><div className="card h-96 animate-pulse" data-skeleton /></div>
        ) : inv === null ? (
          <p className="m-4 card p-6 text-center text-sm text-ink-2" data-invoice-none>That invoice is not here, or it is another club’s.</p>
        ) : (
          <article className="p-4 text-sm" data-tax-invoice>
            <div className="card p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h1 className="text-xl font-bold" data-invoice-heading>{inv.heading}</h1>
                <span className="rounded-full px-2.5 py-1 font-semibold" data-invoice-status
                  style={inv.status === 'Paid' ? { background: 'var(--yes-bg)', color: 'var(--yes)' } : { background: 'var(--surface-2)', color: 'var(--ink-2)' }}>{inv.status}</span>
              </div>
              <p className="mt-1 text-ink-2">Invoice {inv.number}</p>
              {inv.warnings.map((w) => (
                <p key={w} className="mt-3 rounded-lg p-2.5 text-sm font-medium" style={{ background: 'var(--no-bg)', color: 'var(--no)' }} data-invoice-placeholder>{w}</p>
              ))}

              <dl className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3">
                <div data-invoice-seller>
                  <dt className="eyebrow">From</dt>
                  <dd className="mt-0.5 font-medium">{inv.seller.name}</dd>
                  <dd className="text-ink-2">ABN {inv.seller.abn ?? 'to come'}</dd>
                </div>
                <div data-invoice-buyer>
                  <dt className="eyebrow">To</dt>
                  <dd className="mt-0.5 font-medium">{inv.buyer.name}</dd>
                  {inv.buyer.abn && <dd className="text-ink-2">ABN {inv.buyer.abn}</dd>}
                  {inv.buyer.email && <dd className="truncate text-ink-2">{inv.buyer.email}</dd>}
                </div>
                <div>
                  <dt className="eyebrow">Date</dt>
                  <dd className="mt-0.5" data-invoice-date>Issued {inv.issued}{inv.paid ? ` · paid ${inv.paid}` : inv.due ? ` · due ${inv.due}` : ''}</dd>
                </div>
              </dl>

              <ul className="mt-4 border-t" style={{ borderColor: 'var(--line)' }} data-invoice-lines>
                {inv.lines.map((l, i) => (
                  <li key={i} className="flex items-start justify-between gap-3 border-b py-2.5" style={{ borderColor: 'var(--line-2)' }}>
                    <span className="min-w-0">
                      <span className="block font-medium">{l.description}</span>
                      <span className="block text-ink-2">{[l.quantity && l.unit ? `${l.quantity} × ${l.unit}` : '', l.period].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className="flex-none tabular-nums">{l.amount}</span>
                  </li>
                ))}
              </ul>
              <dl className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 tabular-nums">
                <dt className="text-ink-2">Before GST</dt><dd className="text-right">{inv.subtotalExGst}</dd>
                <dt className="text-ink-2">GST (10%)</dt><dd className="text-right" data-invoice-gst>{inv.gst}</dd>
                <dt className="font-semibold">Total (AUD)</dt><dd className="text-right font-semibold" data-invoice-total>{inv.total}</dd>
                <dt className="text-ink-2">Paid</dt><dd className="text-right">{inv.amountPaid}</dd>
                <dt className="text-ink-2">Still to pay</dt><dd className="text-right">{inv.amountDue}</dd>
              </dl>
              <p className="mt-3 text-ink-2" data-invoice-gst-line>{inv.gstLine}</p>
            </div>
            <button type="button" className="btn mt-4 w-full print:hidden" onClick={() => window.print()} data-invoice-print>Print or save as PDF</button>
          </article>
        )}
      </Screen>
    </div>
  )
}
