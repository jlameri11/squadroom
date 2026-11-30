'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

/**
 * "This is my team", waiting for the organiser (0317).
 *
 * A coach who tapped it on a shared link has asked; the link is public, so
 * nothing is theirs until the organiser says so here — one tap. Shown above
 * everything on the competition, and only while somebody is waiting.
 */
type Claim = { id: string; team: string; division: string; group: string | null; who: string; email: string | null }

export function TeamClaims({ competitionId }: { competitionId: string }) {
  const [claims, setClaims] = useState<Claim[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const read = useCallback(async () => {
    const { data } = await createClient().rpc('entry_claims_waiting', { p_competition: competitionId })
    setClaims((data as unknown as Claim[] | null) ?? [])
  }, [competitionId])
  useEffect(() => {
    queueMicrotask(() => void read())
  }, [read])

  async function decide(id: string, approve: boolean) {
    setBusy(id)
    setError(null)
    const { error } = await createClient().rpc('decide_entry_claim', { p_claim: id, p_approve: approve })
    setBusy(null)
    if (error) return setError(error.message)
    setClaims((was) => was.filter((c) => c.id !== id))
  }

  if (claims.length === 0) return null
  return (
    <section className="border-b border-[var(--line)] p-4" data-team-claims={claims.length}>
      <p className="eyebrow">Team claims</p>
      <div className="stack mt-2">
        {claims.map((c) => (
          <div key={c.id} className="card pad" data-team-claim={c.id}>
            <p className="text-[0.9375rem] font-semibold">{c.team}</p>
            <p className="mt-0.5 break-words text-sm text-ink-2">
              {c.who}{c.email ? ` · ${c.email}` : ''}
            </p>
            <div className="mt-3 flex gap-2">
              <button onClick={() => void decide(c.id, true)} disabled={busy === c.id} className="btn flex-1" data-claim-approve={c.id}>Approve</button>
              <button onClick={() => void decide(c.id, false)} disabled={busy === c.id} className="btn btn-quiet" data-claim-decline={c.id}>Decline</button>
            </div>
          </div>
        ))}
      </div>
      {error && <p className="mt-2 text-sm" role="alert" style={{ color: 'var(--no)' }}>{error}</p>}
    </section>
  )
}
