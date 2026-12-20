'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { Board } from '@/lib/match-board/derive'

type Player = { id: string; name: string; first: string; number: number | null }
type Saved = { id: string; minutes: number; saved_minutes: number | null; source: 'typed' | 'board' | 'edited' | null }

const mm = (ms: number) => Math.floor(ms / 60000)

/**
 * Minutes, on the board (hiro item 26): each player's time on the field
 * this game, their time off it and their share, live — worked out on the
 * phone from the same rows the database sums (lib/match-board/derive.ts), so
 * it is right with no signal. After full time it also says what was saved
 * on the game, and marks a number the coach has since corrected.
 */
export function MinutesList({ eventId, board, players, finished }: { eventId: string; board: Board; players: Player[]; finished: boolean }) {
  const [saved, setSaved] = useState<Record<string, Saved>>({})
  useEffect(() => {
    if (!finished) return
    let live = true
    void createClient().rpc('board_minutes' as never, { p_event: eventId } as never).then(({ data }) => {
      const rows = ((data as unknown as { players?: Saved[] } | null)?.players ?? [])
      if (live) setSaved(Object.fromEntries(rows.map((r) => [r.id, r])))
    })
    return () => {
      live = false
    }
  }, [eventId, finished])

  const rows = Object.entries(board.minutes)
    .map(([id, m]) => ({ id, m, p: players.find((x) => x.id === id) }))
    .sort((a, b) => b.m.onMs - a.m.onMs || (a.p?.name ?? '').localeCompare(b.p?.name ?? ''))
  const played = rows.filter((r) => r.m.onMs > 0)
  const least = played.length > 1 ? Math.min(...rows.map((r) => r.m.onMs)) : null

  return (
    <div data-board-sheet="minutes">
      <span className="eyebrow">{mm(board.gameMs)} minutes played</span>
      <h2 className="display text-xl leading-tight">Minutes</h2>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-ink-2">Nobody is on the board yet.</p>
      ) : (
        <ul className="mt-3 grid gap-2" data-minutes-list>
          {rows.map(({ id, m, p }) => {
            const s = saved[id]
            return (
              <li key={id} data-minutes-row={id} data-on-ms={m.onMs}>
                <div className="flex items-baseline gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate font-semibold">
                    {p?.number != null && <span className="tabular-nums text-ink-3">{p.number} </span>}{p?.name ?? 'Player'}
                    {m.on && <span className="ml-1.5 text-xs font-normal text-ink-3">on now</span>}
                    {board.sentOff.includes(id) && <span className="ml-1.5 text-xs font-normal" style={{ color: 'var(--no)' }}>sent off</span>}
                  </span>
                  <span className="flex-none tabular-nums" data-minutes-on><b>{mm(m.onMs)}&apos;</b> on</span>
                  <span className="w-14 flex-none text-right text-xs tabular-nums text-ink-3" data-minutes-off>{mm(m.benchMs)}&apos; off</span>
                  <span className="w-10 flex-none text-right text-xs tabular-nums text-ink-2" data-minutes-share>{Math.round(m.share * 100)}%</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--surface-2)' }} aria-hidden>
                  <div className="h-full rounded-full" style={{ width: `${Math.round(m.share * 100)}%`, background: least != null && m.onMs === least ? 'var(--accent)' : 'var(--ink)' }} />
                </div>
                {s?.source === 'edited' && s.saved_minutes != null && (
                  <p className="mt-0.5 text-xs text-ink-3" data-minutes-edited>Saved as {s.saved_minutes}&apos; — edited by a coach.</p>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <p className="mt-3 text-xs text-ink-3">
        {finished ? 'Saved on the game with the result. A number you change on the game’s stats afterwards is kept.' : 'Playing time only: breaks do not count, added time does. Orange has had least.'}
      </p>
    </div>
  )
}
