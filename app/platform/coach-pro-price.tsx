'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { priceFromSettings, priceLabel, type CoachProPrice as Price } from '@/lib/coach-pro-rules'

/**
 * Coach Pro's price, for the platform admins (0450). The price is a setting
 * (`platform_settings`), read by every screen that shows it and by the
 * checkout route; nothing in the app has a price written into it. It starts
 * as a PLACEHOLDER and says so here until somebody types the real one.
 * Stripe is in test mode whatever this says (lib/coach-pro-rules.ts).
 */
export function CoachProPrice() {
  const [price, setPrice] = useState<Price | null | undefined>(undefined)
  const [dollars, setDollars] = useState('')
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<string | null>(null)

  async function load() {
    const { data } = await createClient().from('platform_settings').select('key, value').like('key', 'coach_pro_%')
    const p = priceFromSettings(data)
    setPrice(p)
    if (p) setDollars((p.cents / 100).toFixed(2))
  }
  useEffect(() => {
    ;(async () => {
      await load()
    })()
  }, [])

  async function save() {
    const cents = Math.round(Number(dollars) * 100)
    if (!Number.isFinite(cents) || cents < 100) {
      setSaid('A price is at least $1.')
      return
    }
    setBusy(true)
    setSaid(null)
    const { error } = await createClient().rpc('set_platform_setting', { p_key: 'coach_pro_price_cents', p_value: cents })
    setBusy(false)
    if (error) {
      setSaid(error.message)
      return
    }
    setSaid('Saved. New subscriptions use it; teams already paying keep their price.')
    await load()
  }

  if (price === undefined) return null
  return (
    <section className="mt-7" data-coach-pro-price-setting>
      <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-2">Coach Pro price</h2>
      <div className="mt-2 rounded-xl border border-[var(--line)] p-3 text-sm">
        <p>
          <span className="font-semibold" data-current-price>{price ? priceLabel(price) : 'Not set: Coach Pro cannot be bought.'}</span>
          {price?.placeholder && (
            <span className="ml-2 rounded-full px-2.5 py-1 text-xs font-semibold" style={{ background: 'var(--surface-2)', color: 'var(--ink-2)' }} data-placeholder>
              Placeholder, not priced yet
            </span>
          )}
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-xs text-ink-2">
            Dollars per team per month
            <input inputMode="decimal" value={dollars} onChange={(e) => setDollars(e.target.value)} className="w-28 rounded-lg border border-[var(--line)] bg-transparent px-2 py-2 text-sm text-ink" />
          </label>
          <button type="button" onClick={save} disabled={busy} className="btn">Save</button>
        </div>
        {said && <p className="mt-2 text-xs text-ink-2" role="status">{said}</p>}
        <p className="mt-2 text-xs text-ink-2">Stripe test mode only: no real money moves. Going live is a code change, not this box.</p>
      </div>
    </section>
  )
}
