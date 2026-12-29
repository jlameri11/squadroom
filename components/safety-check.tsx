'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Sheet } from '@/components/sheet'
import { WhenPro } from '@/components/coach-pro-lock'

/**
 * The result's safety check (hiro item 28; 0462): one sheet, before a result
 * is final — any head knocks, the cards, the suspensions counted down.
 *
 * The database is the gate: a result on a team with the check on is refused
 * (`REFUSAL`) until `answer_safety_check` has been called for the game. The
 * screens that save a result open this sheet when they meet that refusal and
 * save again when it closes with `onDone`.
 */
export const SAFETY_REFUSAL = 'Do the safety check first'
export const needsSafetyCheck = (message: string | null | undefined) => Boolean(message && message.includes(SAFETY_REFUSAL))

type Card = { player: string; kind: 'yellow' | 'red' | 'blue'; minute?: number | null; from?: string }
type Check = {
  event_id: string
  opponent: string | null
  played: boolean
  in_competition: boolean
  state: 'none' | 'waiting' | 'done'
  held: { ours: number; theirs: number } | null
  standdown: boolean
  players: { id: string; name: string; first: string; number: number | null }[]
  cards: Card[]
  serving: { id: string; player: string; reason: string; games: number; left: number; took_part: boolean }[]
  answer: { head_knocks: { player: string }[]; cards: Card[]; suspensions: { player: string; games: number }[]; served: { player: string; left: number }[]; at: string; by: string | null } | null
}

async function readCheck(eventId: string): Promise<{ check: Check | null; error: string | null }> {
  const { data, error } = await createClient().rpc('safety_check' as never, { p_event: eventId } as never)
  return { check: (data as unknown as Check | null) ?? null, error: error?.message ?? null }
}

const CARD_WORD = { yellow: 'Yellow', red: 'Red', blue: 'Blue' } as const
const CARD_TINT = { yellow: 'var(--card-yellow)', red: 'var(--card-red)', blue: 'var(--card-blue)' } as const

export function SafetyCheckSheet({ eventId, onDone, onClose }: { eventId: string; onDone: () => void; onClose: () => void }) {
  const [check, setCheck] = useState<Check | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [knock, setKnock] = useState<'no' | 'yes' | null>(null)
  const [heads, setHeads] = useState<string[]>([])
  const [cards, setCards] = useState<Card[]>([])
  const [games, setGames] = useState<Record<string, string>>({})
  const [adding, setAdding] = useState('')
  const [busy, setBusy] = useState(false)

  // The caller's `onDone` as it is now, so a parent's re-render never re-reads the check.
  const doneRef = useRef(onDone)
  useEffect(() => {
    doneRef.current = onDone
  })

  useEffect(() => {
    let live = true
    void readCheck(eventId).then(({ check, error }) => {
      if (!live) return
      if (error || !check) return setError(error ?? 'That did not load. Try again.')
      if (check.state === 'done') return doneRef.current()
      setCheck(check)
      setCards(check.cards)
    })
    return () => {
      live = false
    }
  }, [eventId])

  const nameOf = (id: string) => check?.players.find((p) => p.id === id)?.name ?? 'A player'
  const reds = [...new Set(cards.filter((c) => c.kind === 'red').map((c) => c.player))]
  const club = check ? !check.in_competition : false
  const redsAnswered = !club || reds.every((p) => games[p] !== undefined && games[p] !== '' && Number(games[p]) >= 0 && Number(games[p]) <= 20)
  const ready = knock === 'no' || (knock === 'yes' && heads.length > 0)

  async function save() {
    if (!check) return
    setBusy(true)
    setError(null)
    const { error } = await createClient().rpc('answer_safety_check' as never, {
      p_event: eventId,
      p_answers: {
        head_knocks: knock === 'yes' ? heads : [],
        cards: club ? cards : [],
        suspensions: club ? reds.map((p) => ({ player: p, games: Number(games[p]) })) : [],
      },
    } as never)
    setBusy(false)
    if (error) return setError(error.message)
    onDone()
  }

  return (
    <Sheet onClose={onClose}>
      <div data-safety-check>
        <h2 className="text-lg font-bold">After the game</h2>
        <p className="mt-0.5 text-sm text-ink-2">Two quick checks before the result is saved.</p>
        {!check && !error && <p className="mt-4 text-sm text-ink-3" data-skeleton>Loading…</p>}
        {check && (
          <>
            <section className="mt-4" data-check-heads>
              <span className="eyebrow">1 · Head knocks</span>
              <p className="mt-1 text-sm font-semibold">Any head knocks or suspected concussions today?</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {(['no', 'yes'] as const).map((v) => (
                  <button key={v} type="button" aria-pressed={knock === v} onClick={() => setKnock(v)} data-knock={v}
                    className="min-w-fit flex-1 rounded-xl border px-4 py-2.5 text-sm font-semibold"
                    style={knock === v ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : { borderColor: 'var(--line)' }}>
                    {v === 'no' ? 'No' : 'Yes'}
                  </button>
                ))}
              </div>
              {knock === 'yes' && (
                <>
                  <p className="mt-3 text-sm text-ink-2">Who? Tap everyone it applies to.</p>
                  <div className="mt-2 flex flex-wrap gap-1.5" data-head-players>
                    {check.players.map((p) => {
                      const on = heads.includes(p.id)
                      return (
                        <button key={p.id} type="button" aria-pressed={on} data-head-player={p.id}
                          onClick={() => setHeads((h) => (on ? h.filter((x) => x !== p.id) : [...h, p.id]))}
                          className="rounded-full border px-3 py-1.5 text-sm"
                          style={on ? { background: 'var(--no-bg)', color: 'var(--no)', borderColor: 'var(--no)' } : { borderColor: 'var(--line)' }}>
                          {p.first}{check.players.filter((x) => x.first === p.first).length > 1 ? ` ${p.name.split(' ').slice(-1)[0][0]}.` : ''}
                        </button>
                      )
                    })}
                  </div>
                  <p className="mt-2 text-xs text-ink-3">
                    Each is recorded as a possible concussion and their family is told.
                    {check.standdown ? ' They stand down from selection until the return date and the club’s clearance.' : ' They cannot go on a team sheet until the club accepts a medical clearance.'}
                  </p>
                </>
              )}
            </section>

            <section className="mt-5" data-check-cards>
              <span className="eyebrow">2 · Cards and suspensions</span>
              {!club ? (
                <p className="mt-1 text-sm text-ink-2">This game is in a competition: its cards and suspensions go on the league’s match sheet.</p>
              ) : (
                <>
                  {cards.length === 0 && <p className="mt-1 text-sm text-ink-2">No cards for this game.</p>}
                  <ul className="mt-1 grid gap-1.5">
                    {cards.map((c, i) => (
                      <li key={`${c.player}:${c.kind}:${i}`} className="flex items-center gap-2 text-sm" data-card-row={c.kind}>
                        <span aria-hidden className="h-4 w-3 flex-none rounded-sm" style={{ background: CARD_TINT[c.kind] }} />
                        <span className="min-w-0 flex-1 truncate">{CARD_WORD[c.kind]} card · {nameOf(c.player)}{c.minute != null ? ` · ${c.minute}'` : ''}</span>
                        <button type="button" className="tap text-xs text-ink-3" aria-label={`Remove the ${c.kind} card for ${nameOf(c.player)}`}
                          onClick={() => setCards((all) => all.filter((_, j) => j !== i))}>Remove</button>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <label className="sr-only" htmlFor="safety-card-player">Add a card for</label>
                    <select id="safety-card-player" value={adding} onChange={(e) => setAdding(e.target.value)} data-card-player
                      className="min-w-0 flex-1 basis-32 rounded-xl border bg-transparent px-3 py-2 text-sm" style={{ borderColor: 'var(--line)' }}>
                      <option value="">Add a card for…</option>
                      {check.players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                    {(['yellow', 'red'] as const).map((k) => (
                      <button key={k} type="button" disabled={!adding} data-add-card={k}
                        onClick={() => { setCards((all) => [...all, { player: adding, kind: k, from: 'typed' }]); setAdding('') }}
                        className="min-w-fit flex-none rounded-xl border px-3 py-2 text-sm font-semibold disabled:opacity-50" style={{ borderColor: 'var(--line)' }}>
                        {CARD_WORD[k]}
                      </button>
                    ))}
                  </div>

                  {reds.map((p) => (
                    <div key={p} className="mt-3 rounded-xl p-3" style={{ background: 'var(--surface-2)' }} data-red-decision={p}>
                      <p className="text-sm font-semibold">{nameOf(p)} was sent off. Record a suspension?</p>
                      <p className="mt-0.5 text-xs text-ink-3">Only the team’s staff see this. Your club decides the number.</p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {[['1', '1 game'], ['0', 'None']].map(([v, word]) => (
                          <button key={v} type="button" aria-pressed={games[p] === v} data-red-games={v}
                            onClick={() => setGames((g) => ({ ...g, [p]: v }))}
                            className="min-w-fit rounded-full border px-3 py-1.5 text-sm font-semibold"
                            style={games[p] === v ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : { borderColor: 'var(--line)' }}>
                            {word}
                          </button>
                        ))}
                        <label className="flex items-center gap-1.5 text-sm">
                          Other
                          <input inputMode="numeric" pattern="[0-9]*" aria-label={`Games for ${nameOf(p)}`} data-red-other
                            value={games[p] !== undefined && games[p] !== '0' && games[p] !== '1' ? games[p] : ''}
                            onChange={(e) => setGames((g) => ({ ...g, [p]: e.target.value.replace(/\D/g, '').slice(0, 2) }))}
                            className="w-14 rounded-lg border bg-transparent px-2 py-1.5 text-center text-sm tabular-nums" style={{ borderColor: 'var(--line)' }} />
                          games
                        </label>
                      </div>
                    </div>
                  ))}

                  {check.serving.length > 0 && (
                    <div className="mt-3" data-serving>
                      <p className="text-sm font-semibold">Suspensions counted down by this game</p>
                      <ul className="mt-1 grid gap-1 text-sm text-ink-2">
                        {check.serving.map((s) => (
                          <li key={s.id} data-serving-row={s.took_part ? 'played' : 'served'}>
                            {nameOf(s.player)}: {s.took_part
                              ? `took part, so nothing is counted (${s.left} to serve)`
                              : s.left - 1 > 0 ? `${s.left - 1} ${s.left - 1 === 1 ? 'game' : 'games'} left after today` : 'served after today'}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </section>
          </>
        )}
        {error && <p className="mt-3 text-sm" role="alert" style={{ color: 'var(--no)' }}>{error}</p>}
        <button type="button" className="btn mt-5 w-full" disabled={!check || !ready || !redsAnswered || busy} onClick={() => void save()} data-save-check>
          {busy ? 'Saving…' : check?.held && club ? `Save the check and the result ${check.held.ours}–${check.held.theirs}` : 'Save the check'}
        </button>
      </div>
    </Sheet>
  )
}

/**
 * On a played game's page, for the squad's coach: the check to do (a score
 * the whistle or a file left waiting says so), or one quiet line once done.
 * Nothing unless the club added the checks and the team has Coach Pro.
 */
export function SafetyCheckCard({ eventId, teamId, orgId, startsAt }: { eventId: string; teamId: string; orgId: string; startsAt: string }) {
  // The clock, read once per mount: a game is "played" from kick-off.
  const [played] = useState(() => new Date(startsAt).getTime() <= Date.now())
  const [recent] = useState(() => Date.now() - new Date(startsAt).getTime() < 7 * 864e5)
  if (!played) return null
  return (
    <WhenPro teamId={teamId} feature="safety_gates" orgId={orgId} staffOnly line="Result safety checks are part of Coach Pro.">
      <Card eventId={eventId} recent={recent} />
    </WhenPro>
  )
}

function Card({ eventId, recent }: { eventId: string; recent: boolean }) {
  const [check, setCheck] = useState<Check | null>(null)
  const [open, setOpen] = useState(false)
  const read = useCallback(() => {
    void readCheck(eventId).then(({ check }) => setCheck(check))
  }, [eventId])
  useEffect(() => {
    read()
    const again = () => read()
    // The whistle's full time may have left a score waiting: look again.
    window.addEventListener('squadroom:safety-check', again)
    window.addEventListener('squadroom:score', again)
    return () => {
      window.removeEventListener('squadroom:safety-check', again)
      window.removeEventListener('squadroom:score', again)
    }
  }, [read])
  const done = useCallback(() => {
    setOpen(false)
    read()
    window.dispatchEvent(new CustomEvent('squadroom:score', { detail: eventId }))
    window.dispatchEvent(new CustomEvent('squadroom:result', { detail: eventId }))
  }, [read, eventId])
  if (!check) return null
  if (check.state === 'done' && check.answer) {
    const a = check.answer
    const parts = [
      a.head_knocks.length === 0 ? 'no head knocks reported' : `${a.head_knocks.length} head ${a.head_knocks.length === 1 ? 'knock' : 'knocks'} reported`,
      a.cards.length ? `${a.cards.length} ${a.cards.length === 1 ? 'card' : 'cards'}` : null,
      a.suspensions.length ? `${a.suspensions.length} ${a.suspensions.length === 1 ? 'suspension' : 'suspensions'} recorded` : null,
      a.served.length ? `${a.served.length} counted down` : null,
    ].filter(Boolean)
    return <p className="mt-3 text-xs text-ink-3" data-safety-done>Safety check done{a.by ? ` by ${a.by}` : ''}: {parts.join(' · ')}.</p>
  }
  if (!check.held && !recent) return null
  return (
    <div className="card mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 px-3.5 py-3" data-safety-card={check.held ? 'held' : 'todo'}>
      <p className="min-w-0 flex-1 basis-40 text-sm">
        <span className="block font-semibold">{check.held ? `Full time ${check.held.ours}–${check.held.theirs} is waiting` : 'Safety check'}</span>
        <span className="block text-xs text-ink-2">{check.held ? 'Do the safety check and the result is saved.' : 'Head knocks and cards, before the result is saved.'}</span>
      </p>
      <button type="button" onClick={() => setOpen(true)} className="min-w-fit flex-none rounded-full px-3.5 py-2 text-sm font-semibold"
        style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }} data-start-check>
        Start
      </button>
      {open && <SafetyCheckSheet eventId={eventId} onDone={done} onClose={() => setOpen(false)} />}
    </div>
  )
}
