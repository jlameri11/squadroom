'use client'

import { useCallback, useEffect, useState } from 'react'
import { ask } from '@/lib/ask'

/**
 * Match kit per fixture (hiro item 23; 0605; switch `match_kit`): which kit
 * the outfield wears to this game and what the keeper wears. Shown on the
 * fixture, on the team sheet (`compact`), and in the words of the reminder
 * (the database adds it there). The squad's coach or manager sets it, and
 * writes the squad's kits in words once.
 */
type Which = 'home' | 'away' | 'alt' | 'other'
type Kit = { which: Which | null; field: string | null; label: string | null; keeper: string | null; note: string | null }
type Data = { can_set: boolean; kit: Kit | null; team: { home: string | null; away: string | null; alt: string | null; keeper: string | null } | null }
const CHOICES: { key: Which; label: string }[] = [{ key: 'home', label: 'Home' }, { key: 'away', label: 'Away' }, { key: 'alt', label: 'Third' }, { key: 'other', label: 'Other' }]
const line = { borderColor: 'var(--line)' }
const FIELD = 'mt-0.5 w-full rounded-lg border bg-transparent px-3 py-2 text-base'

export function MatchKit({ eventId, teamId, compact = false }: { eventId: string; teamId: string; compact?: boolean }) {
  const [d, setD] = useState<Data | null | undefined>(undefined)
  const [editing, setEditing] = useState(false)
  const [which, setWhich] = useState<Which | null>(null)
  const [words, setWords] = useState('')
  const [keeper, setKeeper] = useState('')
  const [note, setNote] = useState('')
  const [kits, setKits] = useState({ home: '', away: '', alt: '', keeper: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    const { data } = await ask<Data>('event_kit', { p_event: eventId })
    setD(data)
    return data
  }, [eventId])
  useEffect(() => {
    queueMicrotask(() => void load())
  }, [load])
  if (!d) return null
  const k = d.kit

  if (compact) {
    if (!k?.field && !k?.keeper) return null
    return (
      <p className="card mt-4 px-3.5 py-2.5 text-sm" data-kit-line>
        <b>Kit:</b> {k.field ?? 'not set'}{k.keeper ? <span className="text-ink-2"> · Keeper: {k.keeper}</span> : null}
      </p>
    )
  }
  if (!d.can_set && !k) return null

  function start() {
    setWhich(k?.which ?? null)
    setWords(k?.which === 'other' ? (k.field ?? '') : '')
    setKeeper(k?.keeper ?? d!.team?.keeper ?? '')
    setNote(k?.note ?? '')
    setKits({ home: d!.team?.home ?? '', away: d!.team?.away ?? '', alt: d!.team?.alt ?? '', keeper: d!.team?.keeper ?? '' })
    setError(null)
    setEditing(true)
  }
  async function save() {
    setBusy(true)
    setError(null)
    // The squad's kits in words first, so "Away" reads as what it is. The first keeper's kit written becomes the squad's usual one.
    const t = await ask('set_team_kits', { p_team: teamId, p_home: kits.home, p_away: kits.away, p_alt: kits.alt, p_keeper: kits.keeper || keeper })
    if (t.error) {
      setBusy(false)
      return setError(t.error)
    }
    const { error } = await ask('set_match_kit', { p_event: eventId, p_field: which, p_field_words: which === 'other' ? words : null, p_keeper_words: keeper, p_note: note })
    setBusy(false)
    if (error) return setError(error)
    setEditing(false)
    await load()
  }
  const said = (w: Which) => (w === 'home' ? kits.home : w === 'away' ? kits.away : w === 'alt' ? kits.alt : '')

  return (
    <section className="mt-4" data-match-kit>
      <div className="sect">
        <span className="eyebrow">Kit</span>
        {d.can_set && !editing && <button type="button" className="text-xs" style={{ color: 'var(--brand-text)' }} onClick={start} data-kit-edit>{k ? 'Change' : 'Set the kit'}</button>}
      </div>
      {!editing && (
        <div className="card p-3.5" data-kit-card>
          {k ? (
            <>
              <p className="text-sm"><span className="text-ink-3">{k.label ? `${k.label}: ` : ''}</span><b data-kit-field>{k.field ?? 'Not set'}</b></p>
              {k.keeper && <p className="mt-0.5 text-sm"><span className="text-ink-3">Keeper: </span><span data-kit-keeper>{k.keeper}</span></p>}
              {k.note && <p className="mt-1 text-sm text-ink-2" data-kit-note>{k.note}</p>}
            </>
          ) : (
            <p className="text-sm text-ink-2" data-kit-none>No kit set for this game. Set it and it shows here, on the team sheet and in the reminder.</p>
          )}
        </div>
      )}
      {editing && (
        <div className="card p-3.5" data-kit-form>
          <p className="text-xs text-ink-2">The outfield wears</p>
          <div className="mt-1 grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Kit for the outfield">
            {CHOICES.map((c) => (
              <button key={c.key} type="button" role="radio" aria-checked={which === c.key} onClick={() => setWhich(c.key)} data-kit-choice={c.key}
                      className="rounded-lg border px-1 py-2 text-sm font-semibold" style={which === c.key ? { background: 'var(--ink)', borderColor: 'var(--ink)', color: 'var(--paper)' } : line}>
                {c.label}
              </button>
            ))}
          </div>
          {which && which !== 'other' && (
            <label className="mt-2 block text-xs text-ink-2">
              The squad’s {which === 'alt' ? 'third' : which} kit, in words
              <input value={said(which)} onChange={(e) => setKits({ ...kits, [which]: e.target.value.slice(0, 80) })} placeholder="Blue shirt, white shorts, blue socks" className={FIELD} style={line} data-kit-words />
            </label>
          )}
          {which === 'other' && (
            <label className="mt-2 block text-xs text-ink-2">
              What to wear
              <input value={words} onChange={(e) => setWords(e.target.value.slice(0, 80))} placeholder="Training tops and black shorts" className={FIELD} style={line} data-kit-other />
            </label>
          )}
          <label className="mt-2 block text-xs text-ink-2">
            The keeper wears
            <input value={keeper} onChange={(e) => setKeeper(e.target.value.slice(0, 80))} placeholder="Green top, black shorts" className={FIELD} style={line} data-kit-keeper-input />
          </label>
          <label className="mt-2 block text-xs text-ink-2">
            Anything else (optional)
            <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 140))} placeholder="Bring both shirts: we may clash" className={FIELD} style={line} data-kit-note-input />
          </label>
          {error && <p className="mt-2 text-sm" role="alert" style={{ color: 'var(--no)' }} data-kit-error>{error}</p>}
          <div className="mt-3 flex gap-2">
            <button type="button" className="btn min-w-fit flex-1" disabled={busy || !which} onClick={() => void save()} data-kit-save>{busy ? 'Saving…' : 'Save the kit'}</button>
            <button type="button" className="btn btn-quiet" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </div>
      )}
    </section>
  )
}
