'use client'

import { useCallback, useEffect, useState } from 'react'
import { ask } from '@/lib/ask'
import { Icon } from '@/components/icons'
import { gameDayShort, kickOff } from '@/lib/time'

/**
 * Player of the Match by the squad's vote (hiro item 20; 0603; switch
 * `potm_voting`). The coach opens it and the squad is told; players with
 * their own login and parents each have one vote, nobody for themselves; a
 * voter is never shown who is ahead. The coach closes it and the most votes
 * is the game's Player of the Match (0202's own record), which stays on the
 * player's profile.
 */
type P = { id: string; name: string; number?: number | null }
type Vote = {
  open: boolean; opened: boolean; started: boolean; closes_at: string; coach: boolean; i_am: string | null; my_vote: string | null
  winner: P | null; players: P[]; votes: number
  tally: { id: string; name: string; votes: number; players: number; parents: number }[] | null
}
const line = { borderColor: 'var(--line)' }

export function SquadVote({ eventId }: { eventId: string }) {
  const [v, setV] = useState<Vote | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tie, setTie] = useState<P[] | null>(null)
  const [told, setTold] = useState<number | null>(null)
  const load = useCallback(async () => {
    const { data } = await ask<Vote>('potm_vote', { p_event: eventId })
    setV(data)
  }, [eventId])
  useEffect(() => {
    queueMicrotask(() => void load())
  }, [load])
  if (!v) return null
  // Nothing to show a family before the coach opens it, or once it is over and decided (the result card says who).
  if (!v.coach && !v.open) return null

  async function run(fn: string, args: Record<string, unknown>) {
    setBusy(true)
    setError(null)
    const out = await ask<{ ok: boolean; tie?: P[]; told?: number }>(fn, args)
    setBusy(false)
    if (out.error) setError(out.error)
    else if (out.data?.tie) setTie(out.data.tie)
    else {
      setTie(null)
      if (typeof out.data?.told === 'number') setTold(out.data.told)
    }
    await load()
  }

  return (
    <section className="mt-4" data-squad-vote data-open={v.open}>
      <div className="sect">
        <span className="eyebrow">Squad vote</span>
        {v.opened && <span className="text-xs text-ink-3" data-vote-count>{v.votes} {v.votes === 1 ? 'vote' : 'votes'}</span>}
      </div>
      <div className="card p-3.5">
        {v.winner && (
          <p className="flex items-center gap-2 text-sm font-semibold" data-vote-winner>
            <Icon name="star" /> Player of the Match: {v.winner.name}
          </p>
        )}
        {v.open && !v.winner && (
          <>
            <p className="text-sm font-semibold">Who was your Player of the Match?</p>
            <p className="text-xs text-ink-2">One vote each, players and parents. {v.i_am ? 'You can’t pick yourself. ' : ''}Open until {gameDayShort(v.closes_at)} {kickOff(v.closes_at)}{v.my_vote ? '; you can change yours.' : '.'}</p>
            <div className="mt-2.5 grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Your vote">
              {v.players.map((p) => (
                <button key={p.id} type="button" role="radio" aria-checked={v.my_vote === p.id} disabled={busy} data-vote-for={p.id}
                        onClick={() => void run('vote_player_of_match', { p_event: eventId, p_player: p.id })}
                        className="truncate rounded-lg border px-2.5 py-2 text-left text-sm"
                        style={v.my_vote === p.id ? { background: 'var(--ink)', borderColor: 'var(--ink)', color: 'var(--paper)' } : line}>
                  {p.number != null && <span className="tabular-nums opacity-70">{p.number} </span>}{p.name}
                </button>
              ))}
            </div>
            {v.my_vote && <p className="mt-2 text-xs text-ink-3" data-vote-mine>Your vote is in. Only the coach sees the count.</p>}
          </>
        )}

        {v.coach && !v.opened && !v.winner && (
          <>
            <p className="text-sm text-ink-2">Let the squad choose: players with their own login and parents get one vote each, for a day after the game.</p>
            {!v.started && <p className="mt-1 text-xs text-ink-3" data-vote-early>The vote opens at kick-off.</p>}
            <button type="button" className="btn mt-2.5 w-full" disabled={busy || !v.started} onClick={() => void run('open_squad_vote', { p_event: eventId })} data-vote-open>
              {busy ? 'Opening…' : 'Open the vote and tell the squad'}
            </button>
          </>
        )}
        {told !== null && <p className="mt-2 text-xs text-ink-3" role="status" data-vote-told>{told} {told === 1 ? 'person was' : 'people were'} told. The note names no player.</p>}

        {v.coach && v.opened && !v.winner && (
          <div className={v.open ? 'mt-3 border-t pt-3' : ''} style={{ borderColor: 'var(--line-2)' }} data-vote-tally>
            <p className="text-xs font-semibold text-ink-2">The count so far (only you see this)</p>
            {v.tally && v.tally.length > 0 ? (
              <ol className="mt-1.5 grid gap-1">
                {v.tally.map((r) => (
                  <li key={r.id} className="flex items-baseline gap-2 text-sm" data-tally-row={r.id}>
                    <span className="min-w-0 flex-1 truncate">{r.name}</span>
                    <span className="flex-none text-xs text-ink-3">{r.players} from players, {r.parents} from parents</span>
                    <b className="w-6 flex-none text-right tabular-nums">{r.votes}</b>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-1 text-sm text-ink-3">Nobody has voted yet.</p>
            )}
            {tie ? (
              <div className="mt-2.5" data-vote-tie>
                <p className="text-sm">It’s a tie. You choose:</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {tie.map((p) => (
                    <button key={p.id} type="button" className="btn btn-quiet" disabled={busy} onClick={() => void run('close_squad_vote', { p_event: eventId, p_player: p.id })} data-tie-pick={p.id}>{p.name}</button>
                  ))}
                </div>
              </div>
            ) : (
              <button type="button" className="btn btn-quiet mt-2.5 w-full" disabled={busy || !v.tally?.length} onClick={() => void run('close_squad_vote', { p_event: eventId })} data-vote-close>
                {busy ? 'Closing…' : 'Close the vote and name the winner'}
              </button>
            )}
          </div>
        )}
        {error && <p className="mt-2 text-sm" role="alert" style={{ color: 'var(--no)' }} data-vote-error>{error}</p>}
      </div>
    </section>
  )
}

type Won = { first: string; games: { event_id: string; title: string; opponent: string | null; starts_at: string; voted: boolean }[] }

/** On the player card: the games this player was Player of the Match, kept from season to season. */
export function PlayerPotm({ playerId }: { playerId: string }) {
  const [w, setW] = useState<Won | null>(null)
  useEffect(() => {
    let live = true
    void ask<Won>('player_potm', { p_player: playerId }).then(({ data }) => {
      if (live) setW(data)
    })
    return () => {
      live = false
    }
  }, [playerId])
  if (!w || w.games.length === 0) return null
  return (
    <section className="mt-6" data-player-potm>
      <div className="sect">
        <span className="eyebrow">Player of the Match</span>
        <span className="pill" data-potm-count>{w.games.length}</span>
      </div>
      <ul className="card divide-y" style={{ borderColor: 'var(--line)' }}>
        {w.games.map((g) => (
          <li key={g.event_id} className="flex items-center gap-3 px-3.5 py-2.5" style={{ borderColor: 'var(--line-2)' }} data-potm-game={g.event_id}>
            <Icon name="star" className="flex-none text-ink-2" />
            <span className="min-w-0 flex-1 text-sm">
              <span className="block truncate font-semibold">{g.opponent ? `v ${g.opponent}` : g.title}</span>
              <span className="block text-xs text-ink-3">{gameDayShort(g.starts_at)}{g.voted ? ' · voted by the squad' : ' · the coach’s pick'}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
