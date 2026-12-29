'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { WhenPro } from '@/components/coach-pro-lock'

/**
 * A player's career at the club (hiro item 34; 0480): a row a season and
 * squad, and the totals — games, minutes, goals, assists, Player of the
 * Match, cards. It follows the player through every rollover and change of
 * squad. For the coaches and the child's own family.
 */
type Row = { season: string; team_id: string; team: string; games: number; minutes: number; goals: number; assists: number; potm: number; yellows: number; reds: number; current?: boolean }
type Career = { first: string; club: string; seasons: Row[]; totals: Omit<Row, 'season' | 'team_id' | 'team'> & { seasons: number; teams: number } }

export function CareerRecord({ playerId, teamId, orgId }: { playerId: string; teamId: string | null; orgId: string }) {
  return (
    <WhenPro teamId={teamId} feature="career_record" orgId={orgId} staffOnly line="The career record is part of Coach Pro.">
      <Inner playerId={playerId} />
    </WhenPro>
  )
}

const cards = (r: { yellows: number; reds: number }) => (r.yellows + r.reds === 0 ? '–' : [r.yellows ? `${r.yellows} yellow` : null, r.reds ? `${r.reds} red` : null].filter(Boolean).join(', '))

function Inner({ playerId }: { playerId: string }) {
  const [c, setC] = useState<Career | null>(null)
  useEffect(() => {
    let live = true
    void createClient().rpc('player_career' as never, { p_player: playerId } as never).then(({ data, error }) => {
      if (live && !error) setC(data as unknown as Career)
    })
    return () => {
      live = false
    }
  }, [playerId])
  if (!c || c.seasons.length === 0) return null
  const t = c.totals
  const tiles: [string, number | string][] = [['Games', t.games], ['Minutes', t.minutes], ['Goals', t.goals], ['Assists', t.assists], ['Player of the Match', t.potm], ['Cards', cards(t)]]
  return (
    <section className="mt-5" id="career" data-career>
      <div className="sect">
        <div>
          <span className="eyebrow">Career record</span>
          <h2 className="display text-lg leading-tight">{c.first} at {c.club}</h2>
        </div>
        <span className="text-xs text-ink-3">{t.seasons} {t.seasons === 1 ? 'season' : 'seasons'}</span>
      </div>
      <dl className="grid grid-cols-3 gap-2" data-career-totals>
        {tiles.map(([label, value]) => (
          <div key={label} className="card px-2 py-2.5 text-center">
            <dd className="display text-xl font-bold tabular-nums">{value}</dd>
            <dt className="text-xs text-ink-2">{label}</dt>
          </div>
        ))}
      </dl>
      <ul className="card mt-2 divide-y divide-[color:var(--line-2)]" data-career-seasons>
        {c.seasons.map((r) => (
          <li key={`${r.season}:${r.team_id}`} className="px-3.5 py-2.5" data-career-season={r.season}>
            <p className="flex items-baseline gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate font-semibold">{r.season} · {r.team}</span>
              {r.current && <span className="flex-none text-xs text-ink-3">this season</span>}
            </p>
            <p className="mt-0.5 text-xs tabular-nums text-ink-2">
              {r.games} {r.games === 1 ? 'game' : 'games'} · {r.minutes} min · {r.goals} {r.goals === 1 ? 'goal' : 'goals'} · {r.assists} {r.assists === 1 ? 'assist' : 'assists'}
              {r.potm > 0 ? ` · Player of the Match ${r.potm}×` : ''}{r.yellows + r.reds > 0 ? ` · ${cards(r)}` : ''}
            </p>
          </li>
        ))}
      </ul>
    </section>
  )
}
