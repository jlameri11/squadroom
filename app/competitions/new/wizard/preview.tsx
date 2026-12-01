'use client'

import { useState } from 'react'
import { kickOff, gameDayShort, placeDate } from '@/lib/time'
import { count } from '@/lib/plural'
import { addMinutes, clock, sideLabel, type Draft, type DrawOrder, type Preview, type PreviewGame, type SavedDivision } from './lib'

/**
 * The draw, before it is kept: built by tournament_wizard (0313) and undone
 * again, so what is on this screen is exactly what Publish will make. Two
 * ways to read it — by field, and one team's day — the draw check's findings
 * in plain words, and, when the games run past the finish, one sentence and
 * the three things that fix it. The youngest play first unless the organiser
 * asks here for the earliest finish (Joey, 1 Dec 2026).
 */
export function PreviewStep({ draft, preview, divisions, timezone, change }: {
  draft: Draft
  preview: Preview
  divisions: SavedDivision[]
  timezone: string
  change: (patch: Partial<Draft>) => void
}) {
  const [view, setView] = useState<'field' | 'team'>('field')
  const [field, setField] = useState<string>('')
  const [team, setTeam] = useState<string>('')
  const games = preview.games
  const groupsIn = (division: string) => new Set(divisions.find((d) => d.name === division)?.entries.map((e) => e.group ?? '')).size
  const sides = (g: PreviewGame) => `${sideLabel(g.home, g.home_source, games, groupsIn(g.division))} v ${sideLabel(g.away, g.away_source, games, groupsIn(g.division))}`
  const what = (g: PreviewGame) => (g.stage === 'final' ? g.round ?? 'Final' : g.group ? `Group ${g.group}` : g.round ?? '')
  const first = games[0]?.starts_at
  const multiDay = new Set(games.map((g) => placeDate(g.starts_at, timezone))).size > 1

  // The draw check, said plainly: only what somebody should look at.
  const warnings: string[] = []
  for (const [division, check] of Object.entries(preview.checks)) {
    if (!check) continue
    for (const c of check.staff_clashes ?? []) warnings.push(`${c.person} coaches two games at ${kickOff(c.at, timezone)}: ${c.games.join('; ')}.`)
    for (const c of check.family_clashes ?? []) warnings.push(`The ${c.family} family has children playing at two grounds at ${kickOff(c.at, timezone)}.`)
    if ((check.pairs?.uneven ?? []).length > 0) warnings.push(`${division}: some teams meet more often than others.`)
    const few = (check.teams ?? []).filter((t) => t.games === 0)
    if (few.length > 0) warnings.push(`${division}: ${few.map((t) => t.name).join(', ')} ${few.length === 1 ? 'has' : 'have'} no game.`)
  }

  const shown = view === 'field' ? games.filter((g) => !field || g.field === field) : games.filter((g) => team && (g.home_id === team || g.away_id === team))
  // Rows under a heading per kick-off (and per day when there are several).
  const slots: { key: string; label: string; games: PreviewGame[] }[] = []
  for (const g of shown) {
    const label = `${multiDay ? `${gameDayShort(g.starts_at, timezone)} · ` : ''}${kickOff(g.starts_at, timezone)}`
    const last = slots[slots.length - 1]
    if (last && last.key === g.starts_at) last.games.push(g)
    else slots.push({ key: g.starts_at, label, games: [g] })
  }
  for (const s of slots) s.games.sort((a, b) => preview.fields.indexOf(a.field) - preview.fields.indexOf(b.field))

  const later = addMinutes(draft.finish, Math.ceil(preview.over_mins / 30) * 30)

  return (
    <div className="stack grid-cols-1" data-preview>
      <section className="card p-3.5">
        <p className="text-lg font-semibold" data-preview-summary>
          {count(games.length, 'game')} · {count(preview.fields.length, 'field')}
        </p>
        <p className="text-sm text-ink-2">
          {first ? `${multiDay ? `${gameDayShort(first, timezone)} ` : ''}${kickOff(first, timezone)}` : ''}
          {preview.ends_at ? ` – ${multiDay ? `${gameDayShort(preview.ends_at, timezone)} ` : ''}${kickOff(preview.ends_at, timezone)}` : ''} · {preview.venue}
        </p>
      </section>

      {!preview.fits && (
        <section className="card p-3.5" style={{ borderColor: 'var(--accent)' }} data-does-not-fit>
          <p className="font-semibold">The games run {preview.over_mins} minutes past {clock(draft.finish)}.</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button type="button" onClick={() => change({ fields: Math.min(12, draft.fields + 1), fieldsSet: true })} disabled={draft.fields >= 12} className="min-h-12 min-w-fit flex-1 rounded-xl border px-3 text-sm font-semibold disabled:opacity-40" style={{ borderColor: 'var(--line)' }} data-fix="field">Add a field</button>
            <button type="button" onClick={() => change({ divisions: draft.divisions.map((d) => ({ ...d, game_mins: Math.max(10, d.game_mins - 5) })) })} disabled={draft.divisions.every((d) => d.game_mins <= 10)} className="min-h-12 min-w-fit flex-1 rounded-xl border px-3 text-sm font-semibold disabled:opacity-40" style={{ borderColor: 'var(--line)' }} data-fix="shorter">Shorter games</button>
            <button type="button" onClick={() => change({ finish: later })} disabled={later === draft.finish} className="min-h-12 min-w-fit flex-1 rounded-xl border px-3 text-sm font-semibold disabled:opacity-40" style={{ borderColor: 'var(--line)' }} data-fix="finish">Finish {clock(later)}</button>
          </div>
        </section>
      )}

      {warnings.length > 0 && (
        <ul className="card flex flex-col gap-1.5 p-3.5 text-sm" data-preview-warnings>
          {warnings.map((w, i) => <li key={i}>{w}</li>)}
        </ul>
      )}

      {draft.divisions.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Order of play" data-order={preview.order}>
          {([['youngest', 'Youngest first'], ['earliest', 'Earliest finish']] as [DrawOrder, string][]).map(([value, label]) => (
            <button key={value} type="button" onClick={() => preview.order !== value && change({ order: value })} aria-pressed={preview.order === value} data-order-chip={value}
              className="min-h-11 min-w-fit flex-1 rounded-full border px-3.5 text-sm font-semibold"
              style={preview.order === value ? { background: 'var(--surface-2)', borderColor: 'var(--brand)' } : { borderColor: 'var(--line)' }}>
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="flex gap-2" role="group" aria-label="View">
        {([['field', 'By field'], ['team', 'By team']] as const).map(([value, label]) => (
          <button key={value} type="button" onClick={() => setView(value)} aria-pressed={view === value} data-view={value}
            className="min-h-12 flex-1 rounded-xl border px-3 text-base font-semibold"
            style={view === value ? { background: 'var(--brand)', borderColor: 'var(--brand)', color: 'var(--brand-ink)' } : { borderColor: 'var(--line)' }}>
            {label}
          </button>
        ))}
      </div>

      {view === 'field' ? (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" data-field-chips>
          {['', ...preview.fields].map((f) => (
            <button key={f || 'all'} type="button" onClick={() => setField(f)} aria-pressed={field === f}
              className="min-h-11 flex-none rounded-full border px-3.5 text-sm font-semibold"
              style={field === f ? { background: 'var(--surface-2)', borderColor: 'var(--brand)' } : { borderColor: 'var(--line)' }}>
              {f || 'All fields'}
            </button>
          ))}
        </div>
      ) : (
        <label className="card flex flex-col gap-1 p-3">
          <span className="eyebrow">Team</span>
          <select value={team} onChange={(e) => setTeam(e.target.value)} className="min-h-12 w-full bg-transparent text-lg font-semibold" data-team-pick>
            <option value="">Pick a team</option>
            {divisions.map((d) => (
              <optgroup key={d.name} label={d.name}>
                {d.entries.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
      )}

      {slots.map((s) => (
        <section key={s.key} data-slot={s.key}>
          <div className="sect"><span className="eyebrow">{s.label}</span></div>
          <ul className="card">
            {s.games.map((g) => (
              <li key={g.id} className="flex items-center gap-3 border-t px-3.5 py-2.5 first:border-t-0" style={{ borderColor: 'var(--line-2)' }} data-game={g.id} data-game-field={g.field} data-game-division={g.division}>
                <span className="w-[4.25rem] flex-none text-xs font-semibold text-ink-3">{g.field}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{sides(g)}</span>
                  <span className="block truncate text-xs text-ink-3">{g.division} · {what(g)}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {view === 'team' && team && slots.length === 0 && <p className="text-sm text-ink-2">No games yet — they come from the finals.</p>}
    </div>
  )
}
