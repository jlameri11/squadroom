'use client'

import { useCurrentOrg } from '@/lib/use-current-org'
import { ClubLeaderboards } from '@/components/leaderboard'

/** The organisation the browser is showing (a server page never picks it). */
export function ClubLeaderboardsLoader() {
  const org = useCurrentOrg()
  const id = org?.id ?? null
  if (!id) return <div className="p-4" data-skeleton><div className="h-40 animate-pulse rounded-xl" style={{ background: 'var(--surface-2)' }} /></div>
  return <ClubLeaderboards academyId={id} />
}
