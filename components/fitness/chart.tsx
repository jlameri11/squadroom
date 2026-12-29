'use client'

import { useState } from 'react'

/**
 * One player's results in one test, over time (hiro item 32). One series,
 * so one ink and no legend: the title names it. A 2px line, markers with a
 * ring of the surface, the first and last values written beside their
 * points, a quiet grid, and every value in a list underneath — the picture
 * is never the only way to read the numbers.
 */
export type Point = { held_on: string; value: number }
export const shortDay = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })
export function formatValue(value: number, unit: string): string {
  if (unit === 'seconds' && value >= 120) return `${Math.floor(value / 60)}:${String(Math.round(value % 60)).padStart(2, '0')}`
  if (unit === 'seconds') return `${value.toFixed(2)} s`
  if (unit === 'metres') return `${Math.round(value)} m`
  return `Level ${Number(value.toFixed(1))}`
}

export function ResultChart({ points, unit, label }: { points: Point[]; unit: string; label: string }) {
  const [picked, setPicked] = useState<number | null>(null)
  const W = 320, H = 132, L = 12, R = 12, T = 22, B = 22
  const values = points.map((p) => p.value)
  const lo = Math.min(...values), hi = Math.max(...values)
  const pad = (hi - lo || Math.abs(hi) * 0.1 || 1) * 0.25
  const y = (v: number) => T + (H - T - B) * (1 - (v - (lo - pad)) / (hi + pad - (lo - pad)))
  const x = (i: number) => (points.length === 1 ? W / 2 : L + 18 + ((W - L - R - 36) * i) / (points.length - 1))
  const path = points.map((p, i) => `${i ? 'L' : 'M'} ${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ')
  const last = points.length - 1
  const shown = picked ?? last
  return (
    <figure className="m-0" data-fitness-chart>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" className="block w-full"
        aria-label={`${label}: ${points.length} results from ${shortDay(points[0].held_on)} to ${shortDay(points[last].held_on)}, latest ${formatValue(points[last].value, unit)}`}>
        {[0, 0.5, 1].map((f) => (
          <line key={f} x1={L} x2={W - R} y1={T + (H - T - B) * f} y2={T + (H - T - B) * f} stroke="var(--line-2)" strokeWidth={1} />
        ))}
        <path d={path} fill="none" stroke="var(--ink)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        {points.map((p, i) => (
          <g key={i} onClick={() => setPicked(i)} style={{ cursor: 'pointer' }} data-point={i}>
            {/* A target bigger than the mark. */}
            <circle cx={x(i)} cy={y(p.value)} r={14} fill="transparent" />
            <circle cx={x(i)} cy={y(p.value)} r={i === shown ? 5.5 : 4} fill="var(--ink)" stroke="var(--surface)" strokeWidth={2} />
            <title>{`${shortDay(p.held_on)}: ${formatValue(p.value, unit)}`}</title>
          </g>
        ))}
        {/* Direct labels: the first and the latest only. */}
        {[...new Set([0, last])].map((i) => (
          // The first label sits on the side of its point the line leaves from, so the line never runs through it.
          <text key={i} x={x(i)} y={y(points[i].value) + (i === 0 && last > 0 && points[1].value > points[0].value ? 18 : -10)} textAnchor={i === 0 && last > 0 ? 'start' : last > 0 ? 'end' : 'middle'} fontSize={11} fontWeight={700} fill="var(--ink)">
            {formatValue(points[i].value, unit)}
          </text>
        ))}
        <text x={x(0)} y={H - 6} textAnchor={last > 0 ? 'start' : 'middle'} fontSize={10} fill="var(--ink-3)">{shortDay(points[0].held_on)}</text>
        {last > 0 && <text x={x(last)} y={H - 6} textAnchor="end" fontSize={10} fill="var(--ink-3)">{shortDay(points[last].held_on)}</text>}
      </svg>
      <figcaption className="text-xs text-ink-2" data-point-readout>
        {shortDay(points[shown].held_on)}: <b className="text-ink">{formatValue(points[shown].value, unit)}</b>
        {shown > 0 && (() => {
          const d = points[shown].value - points[shown - 1].value
          return d === 0 ? ' · the same as the time before' : ` · ${d > 0 ? 'up' : 'down'} ${unit === 'seconds' ? `${Math.abs(d).toFixed(2)} s` : unit === 'metres' ? `${Math.round(Math.abs(d))} m` : Number(Math.abs(d).toFixed(1))} on the time before`
        })()}
      </figcaption>
    </figure>
  )
}
