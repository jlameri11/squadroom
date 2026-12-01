'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { Draft } from './lib'

type Saved = { id: string; name: string; address: string | null; fields: number }

/** Step 3: a saved venue, or the address typed; and how many fields. */
export function StepVenue({ draft, change }: { draft: Draft; change: (patch: Partial<Draft>) => void }) {
  const [saved, setSaved] = useState<Saved[] | null>(null)

  useEffect(() => {
    ;(async () => {
      const supabase = createClient()
      const [{ data: venues }, { data: pitches }] = await Promise.all([
        supabase.from('venues').select('id, name, address').eq('academy_id', draft.organiser_id).order('name'),
        supabase.from('pitches').select('venue_id').eq('academy_id', draft.organiser_id).is('parent_id', null),
      ])
      const fields: Record<string, number> = {}
      for (const p of pitches ?? []) fields[p.venue_id] = (fields[p.venue_id] ?? 0) + 1
      setSaved((venues ?? []).map((v) => ({ ...v, fields: fields[v.id] ?? 0 })))
    })()
  }, [draft.organiser_id])

  function pick(v: Saved) {
    if (draft.venue.id === v.id) return change({ venue: {} })
    // A saved venue brings its own number of fields, unless one was already chosen by hand.
    change({ venue: { id: v.id, name: v.name, address: v.address ?? undefined }, ...(!draft.fieldsSet && v.fields > 0 ? { fields: Math.min(12, v.fields) } : {}) })
  }
  function typed(address: string) {
    // The first part of the address is what the ground is called on the draw.
    const name = address.split(',')[0].trim()
    change({ venue: address.trim() ? { name, address } : {} })
  }
  const fields = (n: number) => change({ fields: Math.max(1, Math.min(12, n)), fieldsSet: true })

  return (
    <div className="stack grid-cols-1">
      {(saved ?? []).length > 0 && (
        <div className="stack grid-cols-1" data-saved-venues>
          {(saved ?? []).map((v) => {
            const on = draft.venue.id === v.id
            return (
              <button key={v.id} type="button" onClick={() => pick(v)} aria-pressed={on} data-venue={v.name}
                className="card flex min-h-14 w-full items-center justify-between gap-3 p-3.5 text-left"
                style={on ? { borderColor: 'var(--brand)', boxShadow: 'inset 0 0 0 1px var(--brand)' } : undefined}>
                <span className="min-w-0">
                  <span className="block truncate text-base font-semibold">{v.name}</span>
                  {v.address && <span className="block truncate text-sm text-ink-3">{v.address}</span>}
                </span>
                <span className="flex-none text-sm text-ink-3">{on ? '✓' : v.fields > 0 ? `${v.fields} ${v.fields === 1 ? 'field' : 'fields'}` : ''}</span>
              </button>
            )
          })}
        </div>
      )}

      {!draft.venue.id && (
        <label className="card flex flex-col gap-1 p-3">
          <span className="eyebrow">{(saved ?? []).length > 0 ? 'Or an address' : 'Address'}</span>
          <input value={draft.venue.address ?? ''} onChange={(e) => typed(e.target.value)} maxLength={160} autoComplete="street-address"
                 placeholder="Bicentennial Park, Homebush" className="min-h-12 w-full bg-transparent text-lg font-semibold" data-address />
        </label>
      )}

      <div className="card flex items-center justify-between gap-3 p-3.5">
        <span className="eyebrow">Fields</span>
        <span className="flex items-center gap-2">
          <button type="button" onClick={() => fields(draft.fields - 1)} disabled={draft.fields <= 1} aria-label="One field fewer" className="grid h-12 w-12 place-items-center rounded-xl text-2xl disabled:opacity-30" style={{ background: 'var(--surface-2)' }} data-fields-fewer>−</button>
          <span className="w-10 text-center text-2xl font-semibold" data-fields>{draft.fields}</span>
          <button type="button" onClick={() => fields(draft.fields + 1)} disabled={draft.fields >= 12} aria-label="One more field" className="grid h-12 w-12 place-items-center rounded-xl text-2xl disabled:opacity-30" style={{ background: 'var(--surface-2)' }} data-fields-more>+</button>
        </span>
      </div>
    </div>
  )
}
