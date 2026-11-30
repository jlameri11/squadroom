'use client'

import { useState } from 'react'
import { suggestName, ymd, type Draft } from './lib'

const WEEK = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** Step 1: tap the day or days, a start and a finish, and the name — already filled in. */
export function StepDates({ draft, orgName, change }: { draft: Draft; orgName: string; change: (patch: Partial<Draft>) => void }) {
  // The month on show: the first chosen day's, else this month. Today is the
  // phone's own day, read from its calendar fields — never through UTC.
  const [today] = useState(() => {
    const n = new Date()
    return { y: n.getFullYear(), m: n.getMonth() + 1, key: ymd(n.getFullYear(), n.getMonth() + 1, n.getDate()) }
  })
  const [month, setMonth] = useState(() => {
    const first = draft.dates[0]
    return first ? { y: Number(first.slice(0, 4)), m: Number(first.slice(5, 7)) } : { y: today.y, m: today.m }
  })
  const days = new Date(month.y, month.m, 0).getDate()
  // Monday first: Sunday (0) goes to the end of the row.
  const lead = (new Date(month.y, month.m - 1, 1).getDay() + 6) % 7
  const canGoBack = month.y > today.y || (month.y === today.y && month.m > today.m)

  function step(by: number) {
    const at = month.y * 12 + (month.m - 1) + by
    setMonth({ y: Math.floor(at / 12), m: (at % 12) + 1 })
  }

  function toggle(date: string) {
    const dates = draft.dates.includes(date) ? draft.dates.filter((d) => d !== date) : [...draft.dates, date].sort()
    change({ dates, ...(draft.named ? {} : { name: suggestName(orgName, dates) }) })
  }

  return (
    <div className="stack grid-cols-1">
      <section className="card p-3.5" data-calendar>
        <div className="flex items-center justify-between">
          <button type="button" onClick={() => step(-1)} disabled={!canGoBack} aria-label="Earlier month" className="grid h-12 w-12 place-items-center rounded-xl text-2xl disabled:opacity-30" style={{ background: 'var(--surface-2)' }}>‹</button>
          <span className="text-lg font-semibold" data-month>{MONTHS[month.m - 1]} {month.y}</span>
          <button type="button" onClick={() => step(1)} aria-label="Later month" className="grid h-12 w-12 place-items-center rounded-xl text-2xl" style={{ background: 'var(--surface-2)' }}>›</button>
        </div>
        <div className="mt-3 grid grid-cols-7 gap-1 text-center">
          {WEEK.map((w, i) => <span key={i} className="text-xs font-semibold text-ink-3" aria-hidden>{w}</span>)}
          {Array.from({ length: lead }, (_, i) => <span key={`lead${i}`} />)}
          {Array.from({ length: days }, (_, i) => {
            const date = ymd(month.y, month.m, i + 1)
            const on = draft.dates.includes(date)
            const past = date < today.key
            return (
              <button key={date} type="button" disabled={past} onClick={() => toggle(date)} aria-pressed={on} aria-label={`${i + 1} ${MONTHS[month.m - 1]}`} data-day={date}
                className="grid h-11 place-items-center rounded-xl text-base font-semibold disabled:opacity-30"
                style={on ? { background: 'var(--brand)', color: 'var(--brand-ink)' } : date === today.key ? { boxShadow: 'inset 0 0 0 1px var(--line)' } : undefined}>
                {i + 1}
              </button>
            )
          })}
        </div>
      </section>

      <div className="grid grid-cols-2 gap-2.5">
        <label className="card flex flex-col gap-1 p-3">
          <span className="eyebrow">Start</span>
          <input type="time" value={draft.start} onChange={(e) => e.target.value && change({ start: e.target.value })} className="min-h-12 w-full bg-transparent text-xl font-semibold" data-start />
        </label>
        <label className="card flex flex-col gap-1 p-3">
          <span className="eyebrow">Finish</span>
          <input type="time" value={draft.finish} onChange={(e) => e.target.value && change({ finish: e.target.value })} className="min-h-12 w-full bg-transparent text-xl font-semibold" data-finish />
        </label>
      </div>

      <label className="card flex flex-col gap-1 p-3">
        <span className="eyebrow">Name</span>
        <input value={draft.name} onChange={(e) => change({ name: e.target.value, named: true })} maxLength={80} placeholder={suggestName(orgName, [])}
               className="min-h-12 w-full bg-transparent text-lg font-semibold" data-name />
      </label>
    </div>
  )
}
