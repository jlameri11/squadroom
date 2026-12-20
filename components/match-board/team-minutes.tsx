'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { WhenPro } from '@/components/coach-pro-lock'

type Row = { id: string; name: string; first: string; games: number; minutes: number; available: number; share: number | null; edited: number }
type Season = { games: number; players: Row[]; least: string[]; least_share: number | null }

/**
 * A season's minutes for a squad (hiro item 26), on the squad's page, for
 * the people who run the team: minutes per player, their share of the
 * minutes they were there for, and who has had least. From the games the
 * match board was used on. Nothing unless the club added the match board;
 * one line without Coach Pro; never shown to a family (the database refuses
 * them too).
 */
export function TeamMinutes({ teamId, orgId }: { teamId: string; orgId?: string | null }) {
  return (
    <WhenPro teamId={teamId} feature="match_board" orgId={orgId} staffOnly line="Minutes per player are part of Coach Pro.">
      <Minutes teamId={teamId} />
    </WhenPro>
  )
}

function Minutes({ teamId }: { teamId: string }) {
  const [s, setS] = useState<Season | null>(null)
  useEffect(() => {
    let live = true
    void createClient().rpc('team_minutes' as never, { p_team: teamId } as never).then(({ data, error }) => {
      if (live) setS(error ? null : (data as unknown as Season))
    })
    return () => {
      live = false
    }
  }, [teamId])

  if (!s) return null
  const least = s.players.filter((p) => s.least.includes(p.id))
  return (
    <section className="mt-6" data-team-minutes>
      <div className="sect">
        <span className="eyebrow">Minutes this season</span>
        <span className="text-xs text-ink-3">{s.games} {s.games === 1 ? 'game' : 'games'} on the board</span>
      </div>
      {s.games === 0 ? (
        <p className="card p-3.5 text-sm text-ink-2">Run a game on the match board and every player&apos;s minutes appear here.</p>
      ) : (
        <>
          {least.length > 0 && s.least_share != null && (
            <p className="card mb-2 px-3.5 py-3 text-sm" data-fair-play>
              <b>Fair play:</b> {least.length <= 3 ? least.map((p) => p.first).join(', ') : `${least.length} players`} {least.length === 1 ? 'has' : 'have'} had least — {Math.round(s.least_share * 100)}% of the minutes they were there for.
            </p>
          )}
          <ul className="card divide-y divide-[color:var(--line-2)]">
            {s.players.filter((p) => p.available > 0).map((p) => (
              <li key={p.id} className="px-3.5 py-2.5" data-team-minutes-row={p.id}>
                <div className="flex items-baseline gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
                  <span className="flex-none tabular-nums"><b>{p.minutes}&apos;</b> of {p.available}&apos;</span>
                  <span className="w-10 flex-none text-right text-xs tabular-nums text-ink-2">{Math.round((p.share ?? 0) * 100)}%</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--surface-2)' }} aria-hidden>
                  <div className="h-full rounded-full" style={{ width: `${Math.round((p.share ?? 0) * 100)}%`, background: s.least.includes(p.id) ? 'var(--accent)' : 'var(--ink)' }} />
                </div>
                <p className="mt-0.5 text-xs text-ink-3">{p.games} {p.games === 1 ? 'game' : 'games'} in the squad{p.edited > 0 ? ' · a coach edited a game' : ''}</p>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-xs text-ink-3">For the people who run this team. Families are not shown this list.</p>
        </>
      )}
    </section>
  )
}
