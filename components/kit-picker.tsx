'use client'

import { money } from '@/lib/money'
import { kitCents, type KitChoice, type KitItem } from '@/lib/kit'

/**
 * A child's kit, chosen where they register (hiro item 10; 0367): each item
 * the club offers with its sizes as buttons, its price or "Included", and
 * the name or number to print where the club prints one. A required item
 * says so; an optional one is left out by not choosing a size (tap the size
 * again to take it off).
 *
 * The prices are the club's own, from the database; what the choice adds is
 * shown under the list, and the total a family pays is always the server's
 * (the fee's quote), never this component's sum.
 */
export function KitPicker({
  items,
  value,
  onChange,
  disabled,
  childName,
  hasFee = true,
}: {
  items: KitItem[]
  value: KitChoice[]
  onChange: (next: KitChoice[]) => void
  disabled?: boolean
  /** First name, for the heading. */
  childName?: string | null
  /** False where the program has no fee: nothing here costs anything. */
  hasFee?: boolean
}) {
  if (items.length === 0) return null
  const chosen = (id: string) => value.find((v) => v.item_id === id) ?? null
  const set = (item: KitItem, patch: Partial<KitChoice> | null) => {
    const rest = value.filter((v) => v.item_id !== item.id)
    if (patch === null) return onChange(rest)
    onChange([...rest, { item_id: item.id, size: '', ...(chosen(item.id) ?? {}), ...patch }])
  }
  const adds = kitCents(items, value.filter((v) => v.size))

  return (
    <div data-kit-picker>
      <span className="eyebrow">Kit{childName ? ` for ${childName}` : ''}</span>
      <div className="mt-1.5 grid grid-cols-[minmax(0,1fr)] gap-2.5">
        {items.map((item) => {
          const c = chosen(item.id)
          return (
            <fieldset key={item.id} className="rounded-lg border p-3" style={{ borderColor: 'var(--line)' }} disabled={disabled} data-kit-item={item.id}>
              <legend className="sr-only">{item.name}</legend>
              <div className="flex items-start gap-3">
                {item.image_url && (
                  // eslint-disable-next-line @next/next/no-img-element -- the club's own picture, from wherever it keeps it
                  <img src={item.image_url} alt="" width={56} height={56} loading="lazy" className="h-14 w-14 flex-none rounded-md object-cover" style={{ background: 'var(--surface-2)' }} />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{item.name}</p>
                  <p className="text-xs text-ink-2" data-kit-price>
                    {item.price_cents > 0 && hasFee ? money(item.price_cents) : 'Included'}
                    {' · '}
                    {item.required ? 'Needed for every player' : 'Optional'}
                  </p>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label={`${item.name} size`}>
                {item.sizes.map((s) => {
                  const picked = c?.size === s
                  return (
                    <button
                      key={s}
                      type="button"
                      role="radio"
                      aria-checked={picked}
                      onClick={() => (picked && !item.required ? set(item, null) : set(item, { size: s }))}
                      className="min-h-9 min-w-10 rounded-md border px-2.5 py-1.5 text-sm font-semibold"
                      style={picked ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : { borderColor: 'var(--line)', color: 'var(--ink)' }}
                      data-kit-size={s}
                    >
                      {s}
                    </button>
                  )
                })}
              </div>
              {c?.size && (item.print_name || item.print_number) && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {item.print_name && (
                    <label className="min-w-0 flex-1 text-xs text-ink-2">
                      Name to print
                      <input
                        value={c.print_name ?? ''}
                        onChange={(e) => set(item, { print_name: e.target.value.slice(0, 20) })}
                        maxLength={20}
                        placeholder="Surname, if left blank"
                        className="mt-0.5 w-full rounded-lg border p-2 text-base uppercase"
                        style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}
                        data-kit-print-name
                      />
                    </label>
                  )}
                  {item.print_number && (
                    <label className="w-24 flex-none text-xs text-ink-2">
                      Number
                      <input
                        value={c.print_number ?? ''}
                        onChange={(e) => {
                          const n = e.target.value.replace(/\D/g, '').slice(0, 2)
                          set(item, { print_number: n === '' ? null : Number(n) })
                        }}
                        inputMode="numeric"
                        placeholder="Club’s"
                        className="mt-0.5 w-full rounded-lg border p-2 text-base tabular-nums"
                        style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}
                        data-kit-print-number
                      />
                    </label>
                  )}
                </div>
              )}
            </fieldset>
          )
        })}
      </div>
      {hasFee && adds > 0 && (
        <p className="mt-2 text-sm text-ink-2" data-kit-adds={adds}>
          Kit adds <b>{money(adds)}</b> to the fee — one total, paid together.
        </p>
      )}
    </div>
  )
}
