'use client'

import { useState, type ReactNode } from 'react'
import { Sheet } from '@/components/sheet'
import { EXTRAS, useFeatures, type FeatureKey } from '@/lib/features'
import { forgetCoachPro, useCoachPro } from '@/lib/coach-pro'
import { priceLabel } from '@/lib/coach-pro-rules'

/**
 * Coach Pro's lock (Joey, 20 Dec 2026; 0450): "Locked features show one
 * line and an Add Coach Pro button, never a wall."
 *
 * THE PATTERN, for every Coach Pro feature (hiro items 25–35):
 *
 *   <WhenPro teamId={team.id} feature="match_board">
 *     <MatchBoard … />
 *   </WhenPro>
 *
 *   · the club has NOT added the feature (More → Add features): nothing —
 *     no row, no line, no request; the bare lean app is unchanged;
 *   · the club added it and the team has Coach Pro: the children;
 *   · the club added it and the team has no Coach Pro: <CoachProLock> in
 *     their place — ONE line and an "Add Coach Pro" button. The button opens
 *     a sheet (what it is, the price from the platform's setting, which
 *     team) and goes to Stripe Checkout. Somebody who may not buy (a parent)
 *     sees the one line and "Ask your club", with no button to pay — or
 *     nothing at all with `staffOnly`, for a feature families never see.
 *
 * Never a full-screen wall, never in front of the screen it sits on: the
 * lock takes the feature's own space and nothing else's.
 *
 * And in the database, every function behind the feature asks
 *   app_private.pro_feature_on(team, 'match_board')
 * (the club's switch AND the team's Coach Pro, 0450) — the screen hiding
 * something is never the gate.
 */
export function WhenPro({ teamId, feature, line, staffOnly, orgId, children }: {
  teamId: string | null | undefined
  feature: FeatureKey
  /** The lock's one line. Defaults to "<Feature> is part of Coach Pro." */
  line?: string
  /** Show the lock only to people who may add Coach Pro; everyone else sees nothing. */
  staffOnly?: boolean
  orgId?: string | null
  children: ReactNode
}) {
  const { on } = useFeatures(orgId)
  const pro = useCoachPro(orgId)
  if (!teamId || !on(feature) || !pro.loaded) return null
  if (pro.has(teamId)) return <>{children}</>
  if (staffOnly && !pro.mayAdd(teamId)) return null
  const name = EXTRAS.find((e) => e.key === feature)?.label ?? 'This'
  return <CoachProLock teamId={teamId} feature={name} line={line ?? `${name} is part of Coach Pro.`} orgId={orgId} />
}

/** One line and "Add Coach Pro", in place of a locked feature. `feature` is its name, for the sheet and the suites. */
export function CoachProLock({ teamId, feature, line, orgId }: { teamId: string; feature: string; line: string; orgId?: string | null }) {
  // `always`: a lock that is on screen has already decided to be there.
  const pro = useCoachPro(orgId, { always: true })
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const may = pro.mayAdd(teamId)
  const team = pro.teams.find((t) => t.team_id === teamId)

  async function add() {
    setBusy(true)
    setError(null)
    try {
      const r = await fetch('/api/coach-pro/checkout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ teamId }) })
      const j = (await r.json().catch(() => ({}))) as { url?: string; error?: string }
      if (r.ok && j.url) {
        forgetCoachPro(orgId)
        window.location.assign(j.url)
        return
      }
      setError(j.error ?? 'That did not work. Try again.')
    } catch {
      setError('No connection. Try again.')
    }
    setBusy(false)
  }

  return (
    // mt-3: a lock stands where its feature would, and the feature's own top gap went with it — two locks, or a
    // lock under a card, sat flush. Under a wrapper that already has a gap the two margins collapse into one.
    <div className="card mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 px-3.5 py-3" data-coach-pro-lock={feature} data-team={teamId}>
      <p className="min-w-0 flex-1 basis-40 text-sm" data-lock-line>{line}</p>
      {!pro.loaded ? null : may && pro.available ? (
        <button type="button" onClick={() => setOpen(true)} className="min-w-fit flex-none rounded-full px-3.5 py-2 text-sm font-semibold"
          style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }} data-add-coach-pro>
          Add Coach Pro
        </button>
      ) : (
        <span className="flex-none text-sm font-semibold text-ink-2" data-lock-ask>{may ? 'Not on sale yet' : 'Ask your club'}</span>
      )}
      {open && pro.price && (
        <Sheet onClose={() => setOpen(false)}>
          <div data-coach-pro-sheet>
            <h2 className="text-lg font-bold">Coach Pro</h2>
            <p className="mt-1 text-sm text-ink-2" data-sheet-team>For {team?.team_name ?? 'this team'}</p>
            <ul className="mt-4 grid gap-2 text-sm">
              <li>The coaching tools for one team: match day, line-ups and player development.</li>
              <li>Cancel any time. It runs to the end of what you paid for.</li>
              <li>Paid by the club or the coach. Families are never charged.</li>
            </ul>
            <p className="mt-4 text-base font-semibold" data-sheet-price>{priceLabel(pro.price)}</p>
            {error && <p className="mt-3 text-sm" role="alert" style={{ color: 'var(--no)' }}>{error}</p>}
            <button type="button" onClick={add} disabled={busy} className="btn mt-4 w-full" data-checkout>
              {busy ? 'Opening the payment page…' : 'Add Coach Pro'}
            </button>
          </div>
        </Sheet>
      )}
    </div>
  )
}
