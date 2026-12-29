'use client'

import { useState } from 'react'
import { AppBar, Screen } from '@/components/app-shell'
import { createClient } from '@/lib/supabase/client'
import { useCurrentOrg } from '@/lib/use-current-org'
import { useOrgType } from '@/lib/hooks/use-league-games'
import { EXTRAS, forgetFeatures, useFeatures, type FeatureKey } from '@/lib/features'
import { plainRefusal } from '@/lib/offline/outbox'

/**
 * Add features (the simplicity rebuild, 30 Nov 2026; 0307).
 *
 * Everything outside the core — registrations, teams, fixtures, chat — is
 * off until a club wants it. One tap adds a feature, one takes it away; the
 * tap shows at once and goes back with a sentence if the database says no.
 * A league is offered a league's features and a club a club's.
 */
export function AddFeatures() {
  const org = useCurrentOrg()
  const type = useOrgType(org?.id)
  const { on, loaded } = useFeatures(org?.id)
  // What this screen has flipped, ahead of the answer.
  const [ahead, setAhead] = useState<Record<string, boolean>>({})
  const [error, setError] = useState<string | null>(null)

  if (!org || type === undefined || !loaded) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
        <AppBar title="Add features" back="/more" />
        <Screen><div className="p-4"><div className="card h-72 animate-pulse" data-skeleton /></div></Screen>
      </div>
    )
  }

  const isLeague = type === 'league'
  const mayRun = org.role === 'owner' || org.role === 'admin'
  const list = EXTRAS.filter((e) => !e.for || (e.for === 'league') === isLeague)
  const isOn = (k: FeatureKey) => ahead[k] ?? on(k)

  async function flip(key: FeatureKey) {
    const next = !isOn(key)
    setError(null)
    setAhead((a) => ({ ...a, [key]: next }))
    const { error } = await createClient().rpc('set_extra', { p_academy: org!.id, p_feature: key, p_on: next })
    if (error) {
      setAhead((a) => ({ ...a, [key]: !next }))
      setError(plainRefusal(error.message, error.code))
      return
    }
    forgetFeatures(org!.id)
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
      <AppBar title="Add features" back="/more" />
      <Screen>
        <div className="p-4" data-add-features>
          {!mayRun ? (
            <p className="card p-6 text-center text-sm text-ink-2">Only the people who run {org.name} add features.</p>
          ) : (
            <>
              {error && <p className="card mb-3 p-3 text-sm" role="alert" style={{ borderColor: 'var(--no)' }}>{error}</p>}
              <ul className="card overflow-hidden">
                {list.map((e) => {
                  const added = isOn(e.key)
                  return (
                    <li key={e.key} className="row justify-between gap-3" data-extra={e.key} data-on={added ? '1' : '0'}>
                      <span className="min-w-0">
                        {/* The Coach Pro tag drops under a long name at 375 rather than cutting it to "Result safety c…". */}
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="min-w-0 truncate font-medium">{e.label}</span>
                          {/* 0450: also needs the team's Coach Pro (More → Coach Pro). */}
                          {e.pro && <span className="tag flex-none" data-pro-pill>Coach Pro</span>}
                        </span>
                        <span className="block truncate text-sm text-ink-3">{e.what}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => flip(e.key)}
                        aria-pressed={added}
                        aria-label={`${added ? 'Remove' : 'Add'} ${e.label}`}
                        className="min-w-[4.75rem] flex-none rounded-full border px-3 py-2 text-sm font-semibold"
                        style={added
                          ? { background: 'var(--yes)', borderColor: 'var(--yes)', color: 'var(--yes-ink)' }
                          : { borderColor: 'var(--line)', color: 'var(--brand-text)' }}
                      >
                        {added ? 'Added ✓' : 'Add'}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </div>
      </Screen>
    </div>
  )
}
