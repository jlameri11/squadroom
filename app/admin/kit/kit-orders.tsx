'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Sheet } from '@/components/sheet'
import { money } from '@/lib/money'
import { count } from '@/lib/plural'
import { SUPPLIER_COLUMNS, type KitItem } from '@/lib/kit'

type Line = {
  line_id: string
  player_id: string
  player: string
  item: string
  size: string
  quantity: number
  amount_cents: number
  print_name: string | null
  print_number: number | null
  /** Null for someone who may not see the club's money. */
  paid: 'included' | 'paid' | 'deposit_paid' | 'part_paid' | 'clearing' | 'unpaid' | null
  new: boolean
  order: string | null
}
type Orders = {
  money: boolean
  supplier: string
  garments: number
  new_garments: number
  unpaid_new: number | null
  waiting: number
  summary: { item_id: string; item: string; size: string; quantity: number; new_quantity: number }[]
  teams: { team: string; garments: number; new_garments: number; lines: Line[] }[]
  orders: { id: string; reference: string; sent_at: string; garments: number; note: string | null; by: string | null }[]
}
type CatalogueItem = KitItem & { archived: boolean; ordered: number }
type Catalogue = {
  items: CatalogueItem[]
  programs: { id: string; name: string; season: string | null; status: string; kit_order: boolean; has_fee: boolean }[]
  supplier: string
}

const PAID: Record<NonNullable<Line['paid']>, { label: string; tone: 'yes' | 'no' | 'plain' }> = {
  included: { label: 'Included', tone: 'plain' },
  paid: { label: 'Paid', tone: 'yes' },
  deposit_paid: { label: 'Deposit paid', tone: 'plain' },
  part_paid: { label: 'Part paid', tone: 'plain' },
  clearing: { label: 'Clearing', tone: 'plain' },
  unpaid: { label: 'Not paid', tone: 'no' },
}
const chip = (tone: 'yes' | 'no' | 'plain') =>
  tone === 'yes' ? { background: 'var(--yes-bg)', color: 'var(--yes)' } : tone === 'no' ? { background: 'var(--no-bg)', color: 'var(--no)' } : { background: 'var(--surface-2)', color: 'var(--ink-2)' }
const day = (iso: string) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })
const garments = (n: number) => count(n, 'garment')

/**
 * The club's kit order (hiro item 10; 0368): what to order by item and size,
 * who it is for by team, who has paid, and what is new since the last order
 * was marked as sent — then the supplier's file and "Mark as sent".
 */
export function KitOrders({ academyId }: { academyId: string }) {
  const [data, setData] = useState<Orders | null | undefined>(undefined)
  const [confirm, setConfirm] = useState(false)
  const [onlyPaid, setOnlyPaid] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data: rows } = await createClient().rpc('kit_orders' as never, { p_academy: academyId } as never)
    setData((rows as unknown as Orders | null) ?? null)
  }, [academyId])
  useEffect(() => {
    queueMicrotask(() => {
      void load()
    })
  }, [load])

  async function markSent() {
    setBusy(true)
    setError(null)
    const { data: sent, error } = await createClient().rpc('kit_mark_sent' as never, { p_academy: academyId, p_only_paid: onlyPaid, p_note: note.trim() || null } as never)
    setBusy(false)
    if (error) return setError(error.message)
    const made = sent as unknown as { reference: string; garments: number }
    setConfirm(false)
    setNote('')
    setDone(`${made.reference}: ${garments(made.garments)} marked as sent.`)
    await load()
  }

  if (data === undefined) return <div className="p-4" data-skeleton><div className="h-24 animate-pulse rounded-lg" style={{ background: 'var(--surface-2)' }} /></div>
  if (data === null) return <p className="p-6 text-center text-sm text-ink-2">Only the people who run the club&apos;s kit can see the orders.</p>

  const last = data.orders[0] ?? null
  const file = (order?: string) => `/api/export/kit?academyId=${academyId}${order ? `&order=${order}` : ''}`
  const paidNew = data.unpaid_new == null ? null : data.new_garments - data.unpaid_new

  return (
    <div data-kit-orders>
      <section className="px-3.5 pt-3">
        <div className="card p-4">
          <span className="eyebrow">To order</span>
          <p className="display mt-1 text-3xl tabular-nums" data-kit-new={data.new_garments}>
            {data.new_garments}
          </p>
          <p className="text-sm text-ink-2">
            {data.new_garments === 1 ? 'garment is' : 'garments are'} new{last ? ` since ${last.reference} was sent on ${day(last.sent_at)}` : ' — no order has been sent yet'}.
            {data.unpaid_new ? ` ${data.unpaid_new} of them ${data.unpaid_new === 1 ? 'is' : 'are'} not fully paid for.` : ''}
          </p>
          {data.waiting > 0 && (
            <p className="mt-1 text-xs text-ink-3" data-kit-waiting>
              {garments(data.waiting)} more {data.waiting === 1 ? 'is' : 'are'} on registrations or offers the club has not confirmed yet; they join the list when the player is in.
            </p>
          )}
          {done && <p className="mt-2 rounded-lg p-2.5 text-sm" style={{ background: 'var(--yes-bg)', color: 'var(--yes)' }} role="status">{done}</p>}
          {data.new_garments > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              <a href={file()} className="min-w-fit flex-1 rounded-md border px-4 py-3 text-center text-sm font-semibold" style={{ borderColor: 'var(--line)' }} data-kit-download>
                Download for {data.supplier}
              </a>
              <button onClick={() => { setConfirm(true); setError(null); setDone(null) }} className="min-w-fit flex-1 rounded-md px-4 py-3 text-sm font-semibold text-brand-ink" style={{ background: 'var(--brand)' }} data-kit-mark>
                Mark as sent
              </button>
            </div>
          )}
        </div>
      </section>

      {data.summary.length > 0 && (
        <section className="px-3.5 pt-4" data-kit-summary>
          <span className="eyebrow">By item and size · {garments(data.garments)} in all</span>
          {[...new Set(data.summary.map((s) => s.item_id))].map((id) => {
            const rows = data.summary.filter((s) => s.item_id === id)
            return (
              <div key={id} className="mt-2">
                <p className="text-sm font-semibold">{rows[0].item}</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {rows.map((s) => (
                    <span key={s.size} className="rounded-md border px-2.5 py-1.5 text-sm tabular-nums" style={{ borderColor: 'var(--line)' }}>
                      <b>{s.quantity}</b> × {s.size}
                      {s.new_quantity > 0 && s.new_quantity < s.quantity ? <span className="text-ink-3"> · {s.new_quantity} new</span> : null}
                    </span>
                  ))}
                </div>
              </div>
            )
          })}
        </section>
      )}

      {data.teams.length > 0 && (
        <section className="mt-4" data-kit-teams>
          <div className="sect px-3.5">
            <span className="eyebrow">By team</span>
          </div>
          {data.teams.map((t) => (
            <details key={t.team} className="border-b" style={{ borderColor: 'var(--line-2)' }}>
              <summary className="flex cursor-pointer items-baseline justify-between gap-3 px-4 py-3 text-sm">
                <span className="min-w-0 truncate font-semibold">{t.team}</span>
                <span className="flex-none tabular-nums text-ink-2">
                  {garments(t.garments)}
                  {t.new_garments > 0 ? ` · ${t.new_garments} new` : ''}
                </span>
              </summary>
              <ul className="pb-2">
                {t.lines.map((l) => (
                  <li key={l.line_id} className="flex items-start gap-2 px-4 py-1.5 text-sm" data-kit-line>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{l.player}</span>
                      <span className="block text-xs text-ink-2">
                        {l.quantity > 1 ? `${l.quantity} × ` : ''}
                        {l.item} · {l.size}
                        {l.print_name ? ` · ${l.print_name}` : ''}
                        {l.print_number != null ? ` · ${l.print_number}` : ''}
                        {l.order ? ` · ${l.order}` : ''}
                      </span>
                    </span>
                    <span className="flex flex-none flex-col items-end gap-1">
                      {l.paid && (
                        <span className="rounded-full px-2.5 py-1 text-xs font-semibold" style={chip(PAID[l.paid].tone)} data-kit-paid={l.paid}>
                          {PAID[l.paid].label}
                        </span>
                      )}
                      {l.new && <span className="text-xs text-ink-3">New</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </section>
      )}

      {data.garments === 0 && data.waiting === 0 && (
        <p className="px-6 pt-6 text-center text-sm text-ink-2">
          No kit ordered yet. Add your items, tick the programs that order kit, and families choose sizes when they register.
        </p>
      )}

      {data.orders.length > 0 && (
        <section className="mt-5 px-3.5" data-kit-sent>
          <span className="eyebrow">Orders sent</span>
          <ul className="mt-1.5 grid grid-cols-[minmax(0,1fr)] gap-2">
            {data.orders.map((o) => (
              <li key={o.id} className="flex items-center gap-3 rounded-lg border p-3" style={{ borderColor: 'var(--line)' }}>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold tabular-nums">{o.reference}</span>
                  <span className="block truncate text-xs text-ink-2">
                    {day(o.sent_at)} · {garments(o.garments)}
                    {o.note ? ` · ${o.note}` : ''}
                  </span>
                </span>
                <a href={file(o.id)} className="tap flex-none text-sm font-semibold underline underline-offset-2">
                  File
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-5 px-3.5 pb-6" data-kit-columns>
        <details className="rounded-lg border p-3" style={{ borderColor: 'var(--line)' }}>
          <summary className="cursor-pointer text-sm font-semibold">What is in the supplier&apos;s file</summary>
          <p className="mt-2 text-xs text-ink-2">
            A CSV that opens in Excel, Numbers or Google Sheets: one row for each item a player ordered, in this order of columns.
            Email it to {data.supplier} with your order.
          </p>
          <ol className="mt-2 list-decimal pl-5 text-xs text-ink-2">
            {SUPPLIER_COLUMNS.map((c) => (
              <li key={c.key} className="mt-1">
                <b className="text-ink">{c.header}</b> — {c.what}
              </li>
            ))}
          </ol>
        </details>
      </section>

      {confirm && (
        <Sheet onClose={() => setConfirm(false)}>
          <div className="p-4" data-kit-confirm>
            <h2 className="display text-xl">Mark this order as sent?</h2>
            <p className="mt-1 text-sm text-ink-2">
              It gets an order number and comes off the &ldquo;new&rdquo; list, so the next file holds only what families order after today. Download the file
              first — it is kept under Orders sent as well.
            </p>
            {data.money && paidNew != null && data.unpaid_new! > 0 && (
              <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-2" role="radiogroup" aria-label="Which garments">
                {[
                  { paid: false, label: `Everything new — ${garments(data.new_garments)}` },
                  { paid: true, label: `Only what is paid for — ${garments(paidNew)}` },
                ].map((o) => (
                  <button
                    key={String(o.paid)}
                    role="radio"
                    aria-checked={onlyPaid === o.paid}
                    onClick={() => setOnlyPaid(o.paid)}
                    className="rounded-lg border p-3 text-left text-sm font-semibold"
                    style={{ borderColor: onlyPaid === o.paid ? 'var(--brand)' : 'var(--line)', background: onlyPaid === o.paid ? 'var(--surface-2)' : 'transparent' }}
                    data-kit-only-paid={o.paid}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            )}
            <label className="mt-3 block text-sm">
              <span className="text-ink-2">A note for yourselves (optional)</span>
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} className="mt-0.5 w-full rounded-lg border p-2.5 text-base" style={{ borderColor: 'var(--line)' }} />
            </label>
            {error && <p className="mt-2 text-sm" style={{ color: 'var(--no)' }} role="alert">{error}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              <button onClick={() => void markSent()} disabled={busy} className="min-w-fit flex-1 rounded-md px-4 py-3 font-semibold text-brand-ink disabled:opacity-50" style={{ background: 'var(--brand)' }} data-kit-confirm-sent>
                {busy ? 'Marking…' : 'Yes, it has been sent'}
              </button>
              <button onClick={() => setConfirm(false)} disabled={busy} className="min-w-fit rounded-md border px-4 py-3 text-sm font-semibold" style={{ borderColor: 'var(--line)' }}>
                Not yet
              </button>
            </div>
          </div>
        </Sheet>
      )}
    </div>
  )
}

const GARMENTS: { key: KitItem['garment']; label: string }[] = [
  { key: 'shirt', label: 'Shirt' },
  { key: 'shorts', label: 'Shorts' },
  { key: 'socks', label: 'Socks' },
  { key: 'other', label: 'Something else' },
]
// The same words the roster's own size lists use (0123), so a size chosen on an order is the player's size too.
const SIZE_SETS: { label: string; sizes: string }[] = [
  { label: 'Kids 4–16', sizes: '4, 6, 8, 10, 12, 14, 16' },
  { label: 'Adults S–3XL', sizes: 'S, M, L, XL, 2XL, 3XL' },
  { label: 'Kids and adults', sizes: '4, 6, 8, 10, 12, 14, 16, S, M, L, XL, 2XL, 3XL' },
  { label: 'Socks', sizes: 'K9-12, K13-3, 2-7, 7-11, 11-14' },
]
type Draft = { id: string | null; name: string; garment: KitItem['garment']; sizes: string; price: string; required: boolean; print_name: boolean; print_number: boolean; image_url: string }
const blank: Draft = { id: null, name: '', garment: 'shirt', sizes: SIZE_SETS[0].sizes, price: '', required: true, print_name: false, print_number: false, image_url: '' }

/** The club's kit items, and the programs whose families order them. */
export function KitItems({ academyId }: { academyId: string }) {
  const [data, setData] = useState<Catalogue | null | undefined>(undefined)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data: rows } = await createClient().rpc('kit_catalogue' as never, { p_academy: academyId } as never)
    setData((rows as unknown as Catalogue | null) ?? null)
  }, [academyId])
  useEffect(() => {
    queueMicrotask(() => {
      void load()
    })
  }, [load])

  async function save() {
    if (!draft) return
    setBusy(true)
    setError(null)
    const dollars = Number(draft.price.replace(/[^0-9.]/g, ''))
    const { error } = await createClient().rpc('save_kit_item' as never, {
      p_academy: academyId,
      p_item: draft.id,
      p_data: {
        name: draft.name,
        garment: draft.garment,
        sizes: draft.sizes.split(/[,\n]/).map((s) => s.trim()).filter(Boolean),
        // Dollars typed, integer cents kept (49.9 × 100 is not 4990 in a float).
        price_cents: Number.isFinite(dollars) ? Math.round(dollars * 100) : 0,
        required: draft.required,
        print_name: draft.print_name,
        print_number: draft.print_number,
        image_url: draft.image_url.trim(),
      },
    } as never)
    setBusy(false)
    if (error) return setError(error.message)
    setDraft(null)
    await load()
  }
  async function archive(item: CatalogueItem) {
    await createClient().rpc('archive_kit_item' as never, { p_item: item.id, p_archived: !item.archived } as never)
    await load()
  }
  async function toggleProgram(id: string, on: boolean) {
    setData((d) => (d ? { ...d, programs: d.programs.map((p) => (p.id === id ? { ...p, kit_order: on } : p)) } : d))
    const { error } = await createClient().rpc('set_program_kit' as never, { p_program: id, p_on: on } as never)
    if (error) await load()
  }

  if (data === undefined) return <div className="p-4" data-skeleton><div className="h-24 animate-pulse rounded-lg" style={{ background: 'var(--surface-2)' }} /></div>
  if (data === null) return <p className="p-6 text-center text-sm text-ink-2">Only the people who run the club&apos;s kit can change the items.</p>

  return (
    <div data-kit-items>
      <section className="px-3.5 pt-3">
        <div className="sect">
          <span className="eyebrow">Your kit</span>
          <button onClick={() => { setDraft(blank); setError(null) }} className="tap text-sm font-semibold underline underline-offset-2" data-kit-add>
            Add an item
          </button>
        </div>
        {data.items.length === 0 && (
          <p className="mt-2 text-sm text-ink-2">Nothing yet. Add the shirt first: its name, the sizes you offer, and a price — or leave the price empty if it comes with the fee.</p>
        )}
        <ul className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-2">
          {data.items.map((i) => (
            <li key={i.id} className="rounded-lg border p-3" style={{ borderColor: 'var(--line)', opacity: i.archived ? 0.6 : 1 }} data-kit-item-row={i.id}>
              <div className="flex items-start gap-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{i.name}</span>
                  <span className="block text-xs text-ink-2">
                    {i.price_cents > 0 ? money(i.price_cents) : 'Included in the fee'} · {i.required ? 'needed for every player' : 'optional'}
                    {i.print_name || i.print_number ? ` · prints ${[i.print_name && 'a name', i.print_number && 'a number'].filter(Boolean).join(' and ')}` : ''}
                  </span>
                  <span className="mt-0.5 block text-xs text-ink-3">
                    {i.sizes.join(' · ')}
                    {i.ordered > 0 ? ` — ${i.ordered} ordered` : ''}
                    {i.archived ? ' — no longer offered' : ''}
                  </span>
                </span>
                <span className="flex flex-none flex-col items-end gap-1.5">
                  <button
                    onClick={() => { setError(null); setDraft({ id: i.id, name: i.name, garment: i.garment, sizes: i.sizes.join(', '), price: i.price_cents ? (i.price_cents / 100).toFixed(2) : '', required: i.required, print_name: i.print_name, print_number: i.print_number, image_url: i.image_url ?? '' }) }}
                    className="tap text-sm font-semibold underline underline-offset-2"
                  >
                    Edit
                  </button>
                  <button onClick={() => void archive(i)} className="tap text-xs text-ink-2 underline underline-offset-2">
                    {i.archived ? 'Offer again' : 'Stop offering'}
                  </button>
                </span>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="px-3.5 pb-6 pt-5" data-kit-programs>
        <span className="eyebrow">Who orders kit</span>
        <p className="mt-1 text-xs text-ink-2">Families registering for a ticked program choose their sizes on the form, and a priced item is added to that program&apos;s fee — one total.</p>
        {data.programs.length === 0 && <p className="mt-2 text-sm text-ink-2">No open programs. Make one under Programs, then tick it here.</p>}
        <ul className="mt-2">
          {data.programs.map((p) => (
            <li key={p.id} className="flex items-center gap-3 border-b py-2.5" style={{ borderColor: 'var(--line-2)' }}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{p.name}</span>
                <span className="block text-xs text-ink-3">
                  {[p.season, p.status === 'draft' ? 'not open yet' : null, p.has_fee ? null : 'no fee — only included items are offered'].filter(Boolean).join(' · ')}
                </span>
              </span>
              <input type="checkbox" checked={p.kit_order} onChange={(e) => void toggleProgram(p.id, e.target.checked)} aria-label={`Families order kit with ${p.name}`} className="h-5 w-5 flex-none" data-kit-program={p.id} />
            </li>
          ))}
        </ul>
      </section>

      {draft && (
        <Sheet onClose={() => setDraft(null)}>
          <div className="p-4" data-kit-item-form>
            <h2 className="display text-xl">{draft.id ? 'Change this item' : 'Add an item'}</h2>
            <label className="mt-3 block text-sm">
              <span className="text-ink-2">Name</span>
              <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} maxLength={60} placeholder="Home shirt" className="mt-0.5 w-full rounded-lg border p-2.5 text-base" style={{ borderColor: 'var(--line)' }} data-kit-name />
            </label>
            <label className="mt-3 block text-sm">
              <span className="text-ink-2">What it is</span>
              <select value={draft.garment} onChange={(e) => setDraft({ ...draft, garment: e.target.value as KitItem['garment'] })} className="mt-0.5 w-full rounded-lg border px-3 py-2.5 text-base" style={{ borderColor: 'var(--line)' }}>
                {GARMENTS.map((g) => (
                  <option key={g.key} value={g.key}>{g.label}</option>
                ))}
              </select>
            </label>
            <label className="mt-3 block text-sm">
              <span className="text-ink-2">Sizes you offer, with commas between</span>
              <input value={draft.sizes} onChange={(e) => setDraft({ ...draft, sizes: e.target.value })} className="mt-0.5 w-full rounded-lg border p-2.5 text-base" style={{ borderColor: 'var(--line)' }} data-kit-sizes />
            </label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {SIZE_SETS.map((s) => (
                <button key={s.label} type="button" onClick={() => setDraft({ ...draft, sizes: s.sizes })} className="rounded-full border px-2.5 py-1 text-xs" style={{ borderColor: 'var(--line)' }}>
                  {s.label}
                </button>
              ))}
            </div>
            <label className="mt-3 block text-sm">
              <span className="text-ink-2">Price in dollars — leave empty if it is included in the fee</span>
              <input value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} inputMode="decimal" placeholder="Included" className="mt-0.5 w-full rounded-lg border p-2.5 text-base tabular-nums" style={{ borderColor: 'var(--line)' }} data-kit-price-input />
            </label>
            {[
              { key: 'required' as const, label: 'Every player needs one' },
              { key: 'print_name' as const, label: 'A name is printed on it' },
              { key: 'print_number' as const, label: 'A number is printed on it' },
            ].map((o) => (
              <label key={o.key} className="mt-3 flex items-center gap-3 text-sm">
                <input type="checkbox" checked={draft[o.key]} onChange={(e) => setDraft({ ...draft, [o.key]: e.target.checked })} className="h-5 w-5" data-kit-flag={o.key} />
                {o.label}
              </label>
            ))}
            <label className="mt-3 block text-sm">
              <span className="text-ink-2">A picture — a link that starts with https:// (optional)</span>
              <input value={draft.image_url} onChange={(e) => setDraft({ ...draft, image_url: e.target.value })} inputMode="url" className="mt-0.5 w-full rounded-lg border p-2.5 text-base" style={{ borderColor: 'var(--line)' }} />
            </label>
            {draft.id && <p className="mt-2 text-xs text-ink-3">A new price is for orders from now on. Kit already chosen keeps the price it was chosen at.</p>}
            {error && <p className="mt-2 text-sm" style={{ color: 'var(--no)' }} role="alert">{error}</p>}
            <button onClick={() => void save()} disabled={busy || draft.name.trim().length < 2} className="mt-4 w-full rounded-md px-4 py-3 font-semibold text-brand-ink disabled:opacity-50" style={{ background: 'var(--brand)' }} data-kit-save>
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </Sheet>
      )}
    </div>
  )
}
