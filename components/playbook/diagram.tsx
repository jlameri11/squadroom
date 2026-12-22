'use client'

import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { slotsFor } from '@/lib/match-board/derive'

/**
 * The playbook's drawings (hiro item 30): a pitch with markers and arrows.
 * Everything is 0–100 across and 0–100 down, our goal at the bottom, kept as
 * plain JSON (`markers`, `strokes`), so the same picture draws for the coach
 * who made it and, read-only, for a family it was shared with.
 */
export type Marker = { id: string; side: 'us' | 'them' | 'ball' | 'cone'; x: number; y: number; label: string }
export type Stroke = { kind: 'run' | 'pass'; points: [number, number][] }
export type DiagramData = { markers: Marker[]; strokes: Stroke[] }
export type FormationData = { format: number; formation: string; slots?: { x: number; y: number; role?: string }[]; notes?: string }

const W = 75 // the picture is 3 wide to 4 tall
const sx = (x: number) => (x * W) / 100
const clamp = (n: number) => Math.max(2, Math.min(98, Math.round(n * 10) / 10))
export const emptyDiagram = (): DiagramData => ({ markers: [], strokes: [] })
export const diagramOf = (d: unknown): DiagramData => {
  const v = (d ?? {}) as Partial<DiagramData>
  return { markers: Array.isArray(v.markers) ? v.markers : [], strokes: Array.isArray(v.strokes) ? v.strokes : [] }
}

function Lines() {
  const c = 'var(--pitch-line)'
  return (
    <g fill="none" stroke={c} strokeWidth={0.4} opacity={0.6}>
      <rect x={1} y={1} width={W - 2} height={98} rx={1.5} />
      <line x1={1} y1={50} x2={W - 1} y2={50} />
      <circle cx={W / 2} cy={50} r={8} />
      <rect x={W / 2 - 17} y={1} width={34} height={13} />
      <rect x={W / 2 - 17} y={86} width={34} height={13} />
    </g>
  )
}

function Mark({ m, selected }: { m: Marker; selected?: boolean }) {
  const x = sx(m.x)
  if (m.side === 'ball') return <circle cx={x} cy={m.y} r={1.5} fill="var(--pitch-ink)" stroke={selected ? 'var(--accent)' : 'var(--surface)'} strokeWidth={0.5} />
  if (m.side === 'cone') return <path d={`M ${x} ${m.y - 2} L ${x + 1.9} ${m.y + 1.6} L ${x - 1.9} ${m.y + 1.6} Z`} fill="var(--ink-3)" stroke={selected ? 'var(--accent)' : 'none'} strokeWidth={0.5} />
  const us = m.side === 'us'
  return (
    <g>
      <circle cx={x} cy={m.y} r={3.4} fill={us ? 'var(--brand)' : 'var(--surface)'} stroke={selected ? 'var(--accent)' : us ? 'var(--brand)' : 'var(--pitch-ink)'} strokeWidth={selected ? 0.9 : 0.5} />
      {m.label && <text x={x} y={m.y + 1.2} textAnchor="middle" fontSize={3.1} fontWeight={700} fill={us ? 'var(--brand-ink)' : 'var(--ink)'}>{m.label.slice(0, 2)}</text>}
    </g>
  )
}

const pathOf = (s: Stroke) => s.points.map(([x, y], i) => `${i ? 'L' : 'M'} ${sx(x)} ${y}`).join(' ')

/** A diagram: read-only, or an editor when `onChange` is given. */
export function Diagram({ data, onChange, label }: { data: DiagramData; onChange?: (d: DiagramData) => void; label: string }) {
  const svg = useRef<SVGSVGElement | null>(null)
  const [tool, setTool] = useState<'move' | 'run' | 'pass'>('move')
  const [selected, setSelected] = useState<string | null>(null)
  const [drawing, setDrawing] = useState<[number, number][] | null>(null)
  const drag = useRef<string | null>(null)
  const edit = Boolean(onChange)

  const at = (e: ReactPointerEvent): [number, number] => {
    const r = svg.current!.getBoundingClientRect()
    return [clamp(((e.clientX - r.left) / r.width) * 100), clamp(((e.clientY - r.top) / r.height) * 100)]
  }
  const hit = (p: [number, number]) => {
    let best: Marker | null = null
    let bestD = 7
    for (const m of data.markers) {
      const d = Math.hypot((m.x - p[0]) * 0.75, m.y - p[1])
      if (d < bestD) { best = m; bestD = d }
    }
    return best
  }
  function down(e: ReactPointerEvent) {
    if (!edit) return
    const p = at(e)
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
    if (tool === 'move') {
      const m = hit(p)
      drag.current = m?.id ?? null
      setSelected(m?.id ?? null)
    } else {
      setDrawing([p])
    }
  }
  function move(e: ReactPointerEvent) {
    if (!edit) return
    const p = at(e)
    if (tool === 'move' && drag.current) {
      const id = drag.current
      onChange?.({ ...data, markers: data.markers.map((m) => (m.id === id ? { ...m, x: p[0], y: p[1] } : m)) })
    } else if (drawing) {
      const last = drawing[drawing.length - 1]
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= 2.5) setDrawing([...drawing, p])
    }
  }
  function up() {
    drag.current = null
    if (drawing && drawing.length >= 2 && tool !== 'move') {
      // Thin a long drag out to a couple of dozen points: enough for a curve, small to keep.
      const step = Math.max(1, Math.ceil(drawing.length / 24))
      const points = drawing.filter((_, i) => i % step === 0 || i === drawing.length - 1)
      onChange?.({ ...data, strokes: [...data.strokes, { kind: tool, points }].slice(-40) })
    }
    setDrawing(null)
  }
  function add(side: Marker['side']) {
    if (data.markers.length >= 40) return
    const n = data.markers.filter((m) => m.side === side).length
    // An id nothing on this diagram has: one past the highest number in use.
    const id = `m${1 + data.markers.reduce((top, m) => Math.max(top, Number(/^m(\d+)$/.exec(m.id)?.[1] ?? 0)), 0)}`
    const label = side === 'us' ? String(n + 1) : ''
    onChange?.({ ...data, markers: [...data.markers, { id, side, x: 30 + ((n * 12) % 45), y: side === 'them' ? 30 : side === 'us' ? 62 : 46, label }] })
    setTool('move')
    setSelected(id)
  }
  const sel = data.markers.find((m) => m.id === selected) ?? null
  const chip = (on: boolean) => (on ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : { borderColor: 'var(--line)' })

  return (
    <div data-diagram={edit ? 'edit' : 'view'}>
      <svg ref={svg} viewBox={`0 0 ${W} 100`} role="img" aria-label={`${label}: ${data.markers.filter((m) => m.side === 'us').length} of our players, ${data.strokes.length} ${data.strokes.length === 1 ? 'arrow' : 'arrows'}`}
        className="block w-full rounded-2xl border" style={{ background: 'var(--pitch)', borderColor: 'var(--pitch-line)', touchAction: edit ? 'none' : undefined, maxHeight: '26rem' }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <defs>
          <marker id="pb-arrow" viewBox="0 0 10 10" refX={8} refY={5} markerWidth={5} markerHeight={5} orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--pitch-ink)" />
          </marker>
        </defs>
        <Lines />
        {data.strokes.map((s, i) => (
          <path key={i} d={pathOf(s)} fill="none" stroke="var(--pitch-ink)" strokeWidth={0.8} strokeLinecap="round" strokeLinejoin="round"
            strokeDasharray={s.kind === 'run' ? '2 1.6' : undefined} markerEnd="url(#pb-arrow)" data-stroke={s.kind} />
        ))}
        {drawing && drawing.length > 1 && <path d={pathOf({ kind: 'run', points: drawing })} fill="none" stroke="var(--accent)" strokeWidth={0.8} strokeLinecap="round" />}
        {data.markers.map((m) => <g key={m.id} data-marker={m.side}><Mark m={m} selected={edit && m.id === selected} /></g>)}
      </svg>
      {edit && (
        <div className="mt-2 grid gap-2" data-diagram-tools>
          <div className="flex flex-wrap gap-1.5">
            {([['move', 'Move'], ['run', 'Draw a run'], ['pass', 'Draw a pass']] as const).map(([k, word]) => (
              <button key={k} type="button" aria-pressed={tool === k} onClick={() => { setTool(k); setSelected(null) }} data-tool={k}
                className="min-w-fit flex-1 rounded-full border px-3 py-1.5 text-sm font-semibold" style={chip(tool === k)}>{word}</button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {([['us', '+ Player'], ['them', '+ Opponent'], ['ball', '+ Ball'], ['cone', '+ Cone']] as const).map(([k, word]) => (
              <button key={k} type="button" onClick={() => add(k)} data-add-marker={k} className="min-w-fit flex-1 rounded-full border px-3 py-1.5 text-sm" style={{ borderColor: 'var(--line)' }}>{word}</button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {sel ? (
              <>
                {(sel.side === 'us' || sel.side === 'them') && (
                  <label className="flex items-center gap-1.5">
                    Label
                    <input value={sel.label} maxLength={2} aria-label="Marker label" data-marker-label
                      onChange={(e) => onChange?.({ ...data, markers: data.markers.map((m) => (m.id === sel.id ? { ...m, label: e.target.value.slice(0, 2) } : m)) })}
                      className="w-12 rounded-lg border bg-transparent px-2 py-1 text-center" style={{ borderColor: 'var(--line)' }} />
                  </label>
                )}
                <button type="button" className="tap underline underline-offset-2" data-remove-marker
                  onClick={() => { onChange?.({ ...data, markers: data.markers.filter((m) => m.id !== sel.id) }); setSelected(null) }}>Remove it</button>
              </>
            ) : (
              <span className="text-ink-3">{tool === 'move' ? 'Drag a marker to move it. Tap one to label or remove it.' : 'Drag on the pitch to draw.'}</span>
            )}
            {data.strokes.length > 0 && (
              <button type="button" className="tap ml-auto underline underline-offset-2" data-undo-stroke
                onClick={() => onChange?.({ ...data, strokes: data.strokes.slice(0, -1) })}>Undo the last arrow</button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/** A formation on the board's own pitch: a named shape, or free placement with a role on each spot. */
export function FormationView({ data, onChange, label }: { data: FormationData; onChange?: (d: FormationData) => void; label: string }) {
  const svg = useRef<SVGSVGElement | null>(null)
  const drag = useRef<number | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const free = data.formation === 'free'
  const named = slotsFor(data.format, free ? '' : data.formation)
  const slots = free && data.slots?.length === data.format
    ? data.slots.map((s, i) => ({ x: s.x, y: s.y, label: s.role ?? named[i]?.label ?? '' }))
    : named
  const edit = Boolean(onChange) && free
  const at = (e: ReactPointerEvent): [number, number] => {
    const r = svg.current!.getBoundingClientRect()
    return [clamp(((e.clientX - r.left) / r.width) * 100), clamp(((e.clientY - r.top) / r.height) * 100)]
  }
  const write = (i: number, patch: Partial<{ x: number; y: number; role: string }>) =>
    onChange?.({ ...data, slots: slots.map((s, k) => ({ x: s.x, y: s.y, role: s.label, ...(k === i ? patch : {}) })) })
  return (
    <div data-formation-view={data.formation}>
      <svg ref={svg} viewBox={`0 0 ${W} 100`} role="img" aria-label={`${label}: ${data.format} a side, ${free ? 'free placement' : data.formation}`}
        className="block w-full rounded-2xl border" style={{ background: 'var(--pitch)', borderColor: 'var(--pitch-line)', touchAction: edit ? 'none' : undefined, maxHeight: '26rem' }}
        onPointerDown={(e) => {
          if (!edit) return
          const p = at(e)
          let best = -1
          let bestD = 8
          slots.forEach((s, i) => { const d = Math.hypot((s.x - p[0]) * 0.75, s.y - p[1]); if (d < bestD) { best = i; bestD = d } })
          drag.current = best >= 0 ? best : null
          setSelected(best >= 0 ? best : null)
          ;(e.target as Element).setPointerCapture?.(e.pointerId)
        }}
        onPointerMove={(e) => { if (edit && drag.current != null) { const p = at(e); write(drag.current, { x: p[0], y: p[1] }) } }}
        onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
        <Lines />
        {slots.map((s, i) => (
          <g key={i} data-slot={i}>
            <circle cx={sx(s.x)} cy={s.y} r={4} fill="var(--surface)" stroke={edit && selected === i ? 'var(--accent)' : 'var(--pitch-ink)'} strokeWidth={edit && selected === i ? 0.9 : 0.5} />
            <text x={sx(s.x)} y={s.y + 1.2} textAnchor="middle" fontSize={3} fontWeight={700} fill="var(--ink)">{(s.label || '').slice(0, 3)}</text>
          </g>
        ))}
      </svg>
      {edit && (
        <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          {selected != null ? (
            <label className="flex items-center gap-1.5">
              Role
              <input value={slots[selected]?.label ?? ''} maxLength={3} aria-label="Role on this spot" data-slot-role
                onChange={(e) => write(selected, { role: e.target.value.slice(0, 3).toUpperCase() })}
                className="w-14 rounded-lg border bg-transparent px-2 py-1 text-center" style={{ borderColor: 'var(--line)' }} />
            </label>
          ) : <span className="text-ink-3">Drag a spot to place it. Tap one to name its role.</span>}
        </p>
      )}
    </div>
  )
}

/** The spots a free formation starts from: the first named shape for that size. */
export const freeSlotsFor = (format: number, from?: string) => slotsFor(format, from && from !== 'free' ? from : '').map((s) => ({ x: Math.round(s.x), y: Math.round(s.y), role: s.label }))
