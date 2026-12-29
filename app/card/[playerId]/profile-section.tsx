'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Icon } from '@/components/icons'
import { Sheet } from '@/components/sheet'
import { plainRefusal } from '@/lib/offline/outbox'
import { CAPTAINCY, POSITIONS, STATUSES, attendanceWords, type Profile } from '@/lib/player-profile'

/**
 * Hiro item 7 (0358): the member profile on the card — where they play, the
 * armband, attendance, an informational injured flag and every season the
 * player has left a trace in. The parent renders it inside
 * `<WhenOn feature="player_profile">`; the database answers null without the
 * switch, and this draws nothing for null.
 */
export function ProfileSection({ playerId, firstName }: { playerId: string; firstName: string }) {
  const [p, setP] = useState<Profile | null | undefined>(undefined)
  const [sheet, setSheet] = useState<null | 'coach' | 'injury'>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [back, setBack] = useState('')

  useEffect(() => {
    let live = true
    void createClient().rpc('player_profile' as never, { p_player: playerId } as never).then(({ data, error: e }) => {
      if (live) setP(e ? null : (data as unknown as Profile | null))
    })
    return () => { live = false }
  }, [playerId])

  if (!p) return null

  async function save(fn: 'set_player_profile' | 'set_player_injury', args: Record<string, unknown>) {
    setBusy(true)
    setError(null)
    const { data, error: e } = await createClient().rpc(fn as never, { p_player: playerId, ...args } as never)
    setBusy(false)
    if (e) return setError(plainRefusal(e.message))
    setP(data as unknown as Profile)
    return true
  }

  const line = { borderColor: 'var(--line)' }
  const past = p.seasons.filter((s) => !s.current)
  const words = (list: readonly { key: string; label: string }[], key: string | null) => list.find((x) => x.key === key)?.label ?? null

  return (
    <section className="mt-5" data-player-profile>
      <div className="sect">
        <span className="eyebrow">Profile</span>
        {p.can_edit && (
          <button onClick={() => { setError(null); setSheet('coach') }} className="tap text-xs font-semibold underline underline-offset-2" data-profile-edit>
            Change
          </button>
        )}
      </div>
      <dl className="card divide-y text-sm" style={{ borderColor: 'var(--line-2)' }}>
        <div className="flex items-baseline justify-between gap-3 px-3 py-2.5">
          <dt className="text-ink-2">Position</dt>
          <dd className="text-right font-medium" data-profile-position>
            {words(POSITIONS, p.position) ?? <span className="font-normal text-ink-3">Not set</span>}
            {p.second_position && <span className="font-normal text-ink-2"> · also {words(POSITIONS, p.second_position)?.toLowerCase()}</span>}
          </dd>
        </div>
        {p.captaincy && (
          <div className="flex items-baseline justify-between gap-3 px-3 py-2.5" data-profile-captaincy={p.captaincy}>
            <dt className="text-ink-2">Squad</dt>
            <dd className="flex items-center gap-1.5 font-medium"><Icon name="star" />{words(CAPTAINCY, p.captaincy)}</dd>
          </div>
        )}
        <div className="flex items-baseline justify-between gap-3 px-3 py-2.5">
          <dt className="text-ink-2">Attendance this season</dt>
          <dd className="text-right font-medium tabular-nums" data-profile-attendance={p.attendance.rate ?? ''}>{attendanceWords(p.attendance)}</dd>
        </div>
        {'development_status' in p && (
          <div className="flex items-baseline justify-between gap-3 px-3 py-2.5" data-profile-status>
            <dt className="text-ink-2">Development <span className="text-xs text-ink-3">(coaches only)</span></dt>
            <dd className="text-right font-medium">{words(STATUSES, p.development_status ?? null) ?? <span className="font-normal text-ink-3">Not set</span>}</dd>
          </div>
        )}
      </dl>

      <div className="card mt-3 p-3" data-profile-injury={p.injured ? 'injured' : 'fit'}>
        {p.injured ? (
          <>
            <p className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: 'var(--no)' }}>
              <Icon name="warn" />Injured
              {p.injured.since && <span className="font-normal text-ink-2">since {dayWords(p.injured.since)}</span>}
            </p>
            {p.injured.note && <p className="mt-1 text-sm">{p.injured.note}</p>}
            {p.injured.back_about && <p className="mt-0.5 text-sm text-ink-2">Back about {dayWords(p.injured.back_about)}.</p>}
            <p className="mt-1.5 text-xs text-ink-3">For the coach to know. It does not take {firstName} out of a team sheet by itself.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button disabled={busy} onClick={() => void save('set_player_injury', { p_injured: false })} className="btn min-w-fit" data-injury-clear>
                {busy ? 'Saving…' : 'Back playing'}
              </button>
              <button onClick={() => { setNote(p.injured?.note ?? ''); setBack(p.injured?.back_about ?? ''); setError(null); setSheet('injury') }} className="btn btn-quiet min-w-fit" data-injury-change>
                Change the note
              </button>
            </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-ink-2">Carrying an injury? Let the coach know.</p>
            <button onClick={() => { setNote(''); setBack(''); setError(null); setSheet('injury') }} className="btn btn-quiet min-w-fit" data-injury-flag>
              Mark as injured
            </button>
          </div>
        )}
        {error && !sheet && <p className="mt-2 text-sm" style={{ color: 'var(--no)' }} role="alert">{error}</p>}
      </div>

      {past.length > 0 && (
        <div className="mt-3" data-profile-seasons>
          <span className="eyebrow">Seasons</span>
          <ul className="card mt-1 divide-y text-sm" style={{ borderColor: 'var(--line-2)' }}>
            {past.map((s, i) => (
              <li key={`${s.season}-${s.team_id ?? i}`} className="flex items-baseline justify-between gap-3 px-3 py-2.5" data-profile-season={s.season ?? ''}>
                <span className="min-w-0">
                  <b className="tabular-nums">{s.season ?? 'Earlier'}</b>
                  {s.team && <span className="text-ink-2"> · {s.team}</span>}
                  {s.number != null && <span className="text-ink-2"> · #{s.number}</span>}
                </span>
                <span className="flex-none text-right text-xs tabular-nums text-ink-2">
                  {s.games > 0 ? `${s.games} ${s.games === 1 ? 'game' : 'games'}` : ''}
                  {s.games > 0 && s.rate != null ? ' · ' : ''}
                  {s.rate != null ? `${s.rate}% there` : ''}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {sheet === 'coach' && (
        <Sheet onClose={() => setSheet(null)}>
          <div className="p-4" data-profile-sheet>
            <h2 className="text-lg">{firstName}&apos;s profile</h2>
            <Choice label="Position" value={p.position} options={POSITIONS} busy={busy} name="position"
              onPick={(v) => void save('set_player_profile', { p_data: { position: v } })} />
            <Choice label="Also plays" value={p.second_position} options={POSITIONS} busy={busy} name="second_position"
              onPick={(v) => void save('set_player_profile', { p_data: { second_position: v } })} />
            <Choice label="Armband" value={p.captaincy} options={CAPTAINCY} busy={busy} name="captaincy"
              hint="One captain and one vice-captain a squad: choosing one here takes it from whoever had it."
              onPick={(v) => void save('set_player_profile', { p_data: { captaincy: v } })} />
            <Choice label="Development" value={p.development_status ?? null} options={STATUSES} busy={busy} name="development_status"
              hint="Your own working note. Only the club's coaches see it — never the family."
              onPick={(v) => void save('set_player_profile', { p_data: { development_status: v } })} />
            {error && <p className="mt-2 text-sm" style={{ color: 'var(--no)' }} role="alert">{error}</p>}
            <button onClick={() => setSheet(null)} className="btn mt-4 w-full" data-profile-done>Done</button>
          </div>
        </Sheet>
      )}

      {sheet === 'injury' && (
        <Sheet onClose={() => setSheet(null)}>
          <div className="p-4" data-injury-sheet>
            <h2 className="text-lg">{firstName} is injured</h2>
            <p className="mt-1 text-sm text-ink-2">
              The squad&apos;s coaches see this on {firstName}&apos;s card. Nobody else does, and nobody is notified.
            </p>
            <label className="mt-3 block text-sm">
              <span className="text-ink-2">What it is (optional)</span>
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="Rolled ankle at training"
                className="mt-0.5 w-full rounded-lg border p-2.5" style={line} data-injury-note />
            </label>
            <label className="mt-3 block text-sm">
              <span className="text-ink-2">Back about (optional)</span>
              <input type="date" value={back} onChange={(e) => setBack(e.target.value)} className="mt-0.5 w-full rounded-lg border p-2.5" style={line} data-injury-back />
            </label>
            {error && <p className="mt-2 text-sm" style={{ color: 'var(--no)' }} role="alert">{error}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              <button disabled={busy} className="btn min-w-fit flex-1" data-injury-save
                onClick={async () => { if (await save('set_player_injury', { p_injured: true, p_note: note.trim() || null, p_back_about: back || null })) setSheet(null) }}>
                {busy ? 'Saving…' : 'Save'}
              </button>
              <button onClick={() => setSheet(null)} className="btn btn-quiet min-w-fit">Not now</button>
            </div>
          </div>
        </Sheet>
      )}
    </section>
  )
}

function Choice({ label, value, options, onPick, busy, hint, name }: {
  label: string; value: string | null; options: readonly { key: string; label: string }[]; onPick: (v: string | null) => void; busy: boolean; hint?: string; name: string
}) {
  return (
    <fieldset className="mt-3" data-profile-choice={name}>
      <legend className="text-sm text-ink-2">{label}</legend>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = value === o.key
          return (
            <button key={o.key} type="button" disabled={busy} aria-pressed={on} onClick={() => onPick(on ? null : o.key)}
              className="min-w-fit rounded-md border px-3 py-2 text-sm font-medium"
              style={on ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : { borderColor: 'var(--line)' }}
              data-choice={o.key}>
              {o.label}
            </button>
          )
        })}
      </div>
      {hint && <p className="mt-1 text-xs text-ink-3">{hint}</p>}
    </fieldset>
  )
}

/** A date that is not a game's time: the reader's own calendar. */
function dayWords(ymd: string) {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })
}
