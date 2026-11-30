'use client'

import { useRef, useState } from 'react'
import { DIVISIONS, FORMATS, dealGroups, defaultGameMins, parseTeams, regroup, sortDivisions, teamCount, type Draft, type DraftDivision, type Format } from './lib'

/**
 * Step 2: tap the age groups; for each, type or paste the teams. They are
 * dealt into groups as they are typed (lib.ts: groupCount) and a team moves
 * between groups by dragging its grip — or, with no dragging at all, by
 * tapping the team and then "Move here" on a group.
 */
export function StepDivisions({ draft, change }: { draft: Draft; change: (patch: Partial<Draft>) => void }) {
  const [open, setOpen] = useState<string>(() => draft.divisions.find((d) => teamCount(d) < 2)?.name ?? '')
  const chosen = new Set(draft.divisions.map((d) => d.name))

  function add(name: string) {
    if (chosen.has(name)) return setOpen(name)
    const division: DraftDivision = { name, text: '', format: 'groups_finals', game_mins: defaultGameMins(name), groups: [[]] }
    change({ divisions: sortDivisions([...draft.divisions, division]) })
    setOpen(name)
  }
  const update = (name: string, patch: Partial<DraftDivision>) =>
    change({ divisions: draft.divisions.map((d) => (d.name === name ? { ...d, ...patch } : d)) })
  const remove = (name: string) => change({ divisions: draft.divisions.filter((d) => d.name !== name) })

  return (
    <div className="stack grid-cols-1">
      <div className="flex flex-wrap gap-2" data-division-chips>
        {DIVISIONS.map((name) => {
          const on = chosen.has(name)
          return (
            <button key={name} type="button" onClick={() => add(name)} aria-pressed={on} data-division-chip={name}
              className="min-h-12 min-w-[3.75rem] rounded-xl border px-3 text-base font-semibold"
              style={on ? { background: 'var(--brand)', borderColor: 'var(--brand)', color: 'var(--brand-ink)' } : { borderColor: 'var(--line)', background: 'var(--surface)' }}>
              {name}
            </button>
          )
        })}
      </div>

      {draft.divisions.map((d) => (
        <DivisionCard key={d.name} division={d} open={open === d.name} onOpen={() => setOpen(open === d.name ? '' : d.name)}
          update={(patch) => update(d.name, patch)} remove={() => remove(d.name)} />
      ))}
    </div>
  )
}

function DivisionCard({ division: d, open, onOpen, update, remove }: {
  division: DraftDivision; open: boolean; onOpen: () => void; update: (patch: Partial<DraftDivision>) => void; remove: () => void
}) {
  const n = teamCount(d)
  const groups = d.format === 'groups_finals' ? d.groups.filter((g) => g.length > 0).length : 1

  function typed(text: string) {
    update({ text, groups: regroup(d, parseTeams(text)) })
  }
  function format(next: Format) {
    update({ format: next, groups: dealGroups(parseTeams(d.text), next), moved: false })
  }

  return (
    <section className="card p-3.5" data-division={d.name}>
      <button type="button" onClick={onOpen} aria-expanded={open} className="flex min-h-12 w-full items-center justify-between gap-2 text-left" data-division-toggle>
        <span className="text-lg font-semibold">{d.name}</span>
        <span className="text-sm text-ink-3" data-team-count>
          {n} {n === 1 ? 'team' : 'teams'}{n > 1 && groups > 1 ? ` · ${groups} groups` : ''} · {d.game_mins} min {open ? '▾' : '▸'}
        </span>
      </button>

      {open && (
        <div className="mt-2 flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="eyebrow">Teams</span>
            <textarea value={d.text} onChange={(e) => typed(e.target.value)} rows={Math.min(8, Math.max(3, n + 1))} autoFocus={d.text === ''}
              placeholder={'One per line'} autoCapitalize="words" spellCheck={false}
              className="w-full rounded-xl border px-3 py-2.5 text-base" style={{ borderColor: 'var(--line)', background: 'var(--surface)' }} data-teams />
          </label>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Format">
            {FORMATS.map((f) => (
              <button key={f.value} type="button" onClick={() => format(f.value)} aria-pressed={d.format === f.value} data-format={f.value}
                className="min-h-12 min-w-fit flex-1 rounded-xl border px-3 text-sm font-semibold"
                style={d.format === f.value ? { background: 'var(--brand)', borderColor: 'var(--brand)', color: 'var(--brand-ink)' } : { borderColor: 'var(--line)' }}>
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="eyebrow">Game length</span>
            <span className="flex items-center gap-2">
              <button type="button" onClick={() => update({ game_mins: Math.max(10, d.game_mins - 5) })} aria-label="Shorter games" className="grid h-12 w-12 place-items-center rounded-xl text-2xl" style={{ background: 'var(--surface-2)' }} data-shorter>−</button>
              <span className="w-[4.5rem] text-center text-lg font-semibold" data-game-mins>{d.game_mins} min</span>
              <button type="button" onClick={() => update({ game_mins: Math.min(60, d.game_mins + 5) })} aria-label="Longer games" className="grid h-12 w-12 place-items-center rounded-xl text-2xl" style={{ background: 'var(--surface-2)' }} data-longer>+</button>
            </span>
          </div>

          {d.format === 'groups_finals' && d.groups.length > 1 && (
            <Groups groups={d.groups} onChange={(next) => update({ groups: next, moved: true })} />
          )}

          <button type="button" onClick={remove} className="tap self-start text-sm text-ink-2 underline underline-offset-4" data-remove-division>Remove {d.name}</button>
        </div>
      )}
    </section>
  )
}

const letter = (i: number) => String.fromCharCode(65 + i)

/**
 * The groups as columns. A team's grip drags it (pointer events, so a
 * finger, a pen and a mouse are one code path; the grip alone has
 * touch-action: none, so the rest of the screen still scrolls under a
 * thumb). A tap on the team picks it up instead, and each other group then
 * offers "Move here" — the same move for a keyboard or a screen reader.
 */
function Groups({ groups, onChange }: { groups: string[][]; onChange: (next: string[][]) => void }) {
  const [picked, setPicked] = useState<string | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ team: string; x: number; y: number; chip: HTMLElement; ghost: HTMLElement | null } | null>(null)

  function move(team: string, to: number) {
    if (groups[to]?.includes(team)) return
    onChange(groups.map((g, i) => (i === to ? [...g.filter((t) => t !== team), team] : g.filter((t) => t !== team))))
  }

  function groupAt(x: number, y: number): number | null {
    for (const el of document.elementsFromPoint(x, y)) {
      const column = (el as HTMLElement).closest?.('[data-group-index]') as HTMLElement | null
      if (column && box.current?.contains(column)) return Number(column.dataset.groupIndex)
    }
    return null
  }

  function down(e: React.PointerEvent<HTMLElement>, team: string) {
    if (e.button !== 0) return
    const chip = e.currentTarget.closest('[data-team]') as HTMLElement
    drag.current = { team, x: e.clientX, y: e.clientY, chip, ghost: null }
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // A pointer the browser no longer tracks: the drag still follows while it stays over the grip.
    }
  }
  function moved(e: React.PointerEvent<HTMLElement>) {
    const d = drag.current
    if (!d) return
    if (!d.ghost) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return
      const r = d.chip.getBoundingClientRect()
      const ghost = d.chip.cloneNode(true) as HTMLElement
      Object.assign(ghost.style, { position: 'fixed', left: '0', top: '0', width: `${r.width}px`, pointerEvents: 'none', zIndex: '200', opacity: '0.92', boxShadow: '0 6px 18px #0004' })
      ghost.removeAttribute('data-team')
      document.body.appendChild(ghost)
      d.ghost = ghost
      d.chip.style.opacity = '0.35'
    }
    d.ghost.style.transform = `translate(${e.clientX - d.ghost.offsetWidth / 2}px, ${e.clientY - d.ghost.offsetHeight / 2}px)`
    setOver(groupAt(e.clientX, e.clientY))
  }
  function up(e: React.PointerEvent<HTMLElement>, cancelled = false) {
    const d = drag.current
    drag.current = null
    setOver(null)
    if (!d) return
    d.chip.style.opacity = ''
    if (!d.ghost) return
    d.ghost.remove()
    const to = cancelled ? null : groupAt(e.clientX, e.clientY)
    if (to !== null) move(d.team, to)
  }

  return (
    <div ref={box} className={`grid gap-2 ${groups.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`} data-groups>
      {groups.map((g, i) => (
        <div key={i} data-group-index={i} data-group={letter(i)} className="flex min-w-0 flex-col gap-1.5 rounded-xl p-2"
          style={{ background: 'var(--surface-2)', boxShadow: over === i ? 'inset 0 0 0 2px var(--brand)' : undefined }}>
          <span className="eyebrow">Group {letter(i)} · {g.length}</span>
          {g.map((team) => (
            <div key={team} data-team={team} className="flex min-h-11 items-center rounded-lg border text-sm"
              style={{ background: 'var(--surface)', borderColor: picked === team ? 'var(--brand)' : 'var(--line)', boxShadow: picked === team ? 'inset 0 0 0 1px var(--brand)' : undefined }}>
              <span role="button" tabIndex={-1} aria-label={`Drag ${team}`} data-grip onPointerDown={(e) => down(e, team)} onPointerMove={moved} onPointerUp={(e) => up(e)} onPointerCancel={(e) => up(e, true)}
                className="grid h-11 w-7 flex-none cursor-grab place-items-center text-ink-3" style={{ touchAction: 'none' }}>⠿</span>
              <button type="button" onClick={() => setPicked(picked === team ? null : team)} aria-pressed={picked === team} title={team}
                className="min-h-11 min-w-0 flex-1 truncate pr-2 text-left font-medium">{team}</button>
            </div>
          ))}
          {picked && !g.includes(picked) && (
            <button type="button" onClick={() => { move(picked, i); setPicked(null) }} data-move-here
              className="min-h-11 rounded-lg border border-dashed text-sm font-semibold" style={{ borderColor: 'var(--brand)', color: 'var(--brand-text)' }}>
              Move here
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
