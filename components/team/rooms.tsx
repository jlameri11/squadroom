'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ask } from '@/lib/ask'
import { Icon } from '@/components/icons'

/**
 * A squad's chat rooms by audience (hiro item 17; 0600; switch `chat_groups`):
 * a parents-only room, a players-only room and a coaches-only room beside the
 * team chat. The squad's coach opens and closes them; the people in each are
 * kept by the database from the squad's own list.
 *
 * The players' room is People's supervised chat (0571): it exists only with
 * two coaches holding a current Working With Children Check, and a parent of
 * a player under 18 is in it and reads. This card says so before it is opened.
 */
type Audience = 'parents' | 'players' | 'staff'
type Room = { audience: Audience; channel_id: string | null; name: string | null; open: boolean; people: number }
type Data = { team: string; team_chat: string | null; cleared_staff: number; players_with_login: number; rooms: Room[] }

const WORDS: Record<Audience, { title: string; who: string }> = {
  parents: { title: 'Parents only', who: 'The squad’s parents and its coaches. No player’s login is in it.' },
  players: { title: 'Players only', who: 'Players with their own login and the squad’s coaches. A parent of a player under 18 is in it too, and reads.' },
  staff: { title: 'Coaches only', who: 'The squad’s coaches and managers, nobody else.' },
}

export function TeamRooms({ teamId }: { teamId: string }) {
  const [d, setD] = useState<Data | null | undefined>(undefined)
  const [busy, setBusy] = useState<Audience | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    const { data } = await ask<Data>('team_rooms', { p_team: teamId })
    setD(data)
  }, [teamId])
  useEffect(() => {
    queueMicrotask(() => void load())
  }, [load])
  if (!d) return null

  async function set(a: Audience, open: boolean) {
    setBusy(a)
    setError(null)
    const { error } = await ask(open ? 'open_team_room' : 'close_team_room', { p_team: teamId, p_audience: a })
    setBusy(null)
    if (error) setError(error)
    await load()
  }

  return (
    <section className="mt-6" data-team-rooms>
      <div className="sect">
        <span className="eyebrow">Chat rooms</span>
        {d.team_chat && <Link href={`/chat/${d.team_chat}`} className="text-xs" style={{ color: 'var(--brand-text)' }}>The team chat</Link>}
      </div>
      <ul className="stack">
        {d.rooms.map((r) => {
          const short = r.audience === 'players' && d.cleared_staff < 2
          return (
            <li key={r.audience} className="card p-3.5" data-room={r.audience} data-open={r.open}>
              <div className="flex items-start gap-3">
                <Icon name={r.audience === 'staff' ? 'whistle' : r.audience === 'players' ? 'ball' : 'family'} className="mt-0.5 flex-none text-ink-2" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{WORDS[r.audience].title}</p>
                  <p className="text-xs text-ink-2">{WORDS[r.audience].who}</p>
                  {r.open && <p className="mt-1 text-xs text-ink-3" data-room-people>{r.people} {r.people === 1 ? 'person' : 'people'} in it</p>}
                  {!r.open && short && (
                    <p className="mt-1 text-xs" style={{ color: 'var(--no)' }} data-room-needs>
                      Needs two coaches on this squad with a current Working With Children Check. It has {d.cleared_staff}.
                    </p>
                  )}
                  {!r.open && r.audience === 'players' && !short && d.players_with_login === 0 && (
                    <p className="mt-1 text-xs text-ink-3">No player on this squad has their own login yet, so it would start empty.</p>
                  )}
                </div>
              </div>
              <div className="mt-2.5 flex gap-2">
                {r.open && r.channel_id && <Link href={`/chat/${r.channel_id}`} className="btn min-w-fit flex-1 text-center" data-room-go>Open the chat</Link>}
                {r.open ? (
                  <button type="button" className="btn btn-quiet min-w-fit flex-1" disabled={busy !== null} onClick={() => void set(r.audience, false)} data-room-close>{busy === r.audience ? 'Closing…' : 'Close the room'}</button>
                ) : (
                  !short && <button type="button" className="btn btn-quiet w-full" disabled={busy !== null} onClick={() => void set(r.audience, true)} data-room-open>{busy === r.audience ? 'Opening…' : 'Open this room'}</button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {error && <p className="mt-2 text-sm" role="alert" style={{ color: 'var(--no)' }} data-room-error>{error}</p>}
      <p className="mt-2 text-xs text-ink-3">A closed room keeps its messages and can be opened again. People join and leave each room as they join and leave the squad.</p>
    </section>
  )
}
