'use client'

import { AppBar, Screen } from '@/components/app-shell'
import { useFeatures } from '@/lib/features'
import { DivisionTable } from '@/app/admin/teams/[teamId]/division-table'
import { usePlaysIn } from '@/app/teams/plays-in'

/**
 * Where "Table ›" lands for a squad whose league is run elsewhere (hiro item
 * 1): the division table worked out from the file the club imported (0228).
 * The table's own function decides who may read it (the squad's people and
 * its coaches); this screen exists only while the club has the switch on.
 */
export function TeamTable({ teamId }: { teamId: string }) {
  const { on, loaded } = useFeatures()
  const row = usePlaysIn().find((r) => r.team_id === teamId && r.kind === 'imported')
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
      <AppBar title="Table" meta={row?.team} back="/calendar" />
      <Screen>
        <div className="p-3.5" data-team-table>
          {!loaded ? (
            <div className="card h-56 animate-pulse" data-skeleton />
          ) : on('competition_links') ? (
            <DivisionTable teamId={teamId} />
          ) : (
            <p className="card p-6 text-center text-sm text-ink-2">Your club hasn&apos;t added this.</p>
          )}
        </div>
      </Screen>
    </div>
  )
}
