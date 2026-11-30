'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Sheet } from '@/components/sheet'
import { Block, Quiet, whenLine } from './block'
import type { CoachData, Squad } from './types'

/** Which squad a coach of several was last looking at, per phone. */
const KEY = 'squadroom.simple.squad'
const remembered = () => {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

/**
 * The coach's lean Home (Joey's brief, Part 1.3): ONE card — the next game
 * or training of their own squad, who is coming, and the two things a coach
 * does about it: take attendance, post to the team.
 *
 * A coach of several squads gets a small picker above the card; the squad
 * whose session is soonest is the one first shown. A team manager and a
 * coordinator get the same card for the squads that are theirs; "Post to
 * team" is drawn only for a chat they are in.
 */
export function CoachHome({ data, tz }: { data: CoachData; tz: string }) {
  const squads = data.squads ?? []
  const [picked, setPicked] = useState<string | null>(remembered)
  const squad = squads.find((s) => s.team_id === picked) ?? squads[0] ?? null

  if (!squad) return <Quiet id="next">No squad yet. Ask the club for one.</Quiet>

  function pick(id: string) {
    setPicked(id)
    try {
      localStorage.setItem(KEY, id)
    } catch {}
  }

  return (
    <Block id="next" title={squad.event ? (squad.event.type === 'training' ? 'Next training' : 'Next game') : 'Coming up'}>
      {squads.length > 1 && (
        <div className="-mx-3.5 mb-2.5 flex gap-2 overflow-x-auto px-3.5 pb-0.5" role="group" aria-label="Which squad" data-home-squads={squads.length}>
          {squads.map((s) => (
            <button
              key={s.team_id}
              aria-pressed={s.team_id === squad.team_id}
              onClick={() => pick(s.team_id)}
              className="flex-none rounded-full border px-3 py-1.5 text-xs font-semibold"
              style={
                s.team_id === squad.team_id
                  ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' }
                  : { borderColor: 'var(--line)', background: 'var(--surface)', color: 'var(--ink-2)' }
              }
              data-home-squad={s.team_id}
            >
              {s.team_name}
            </button>
          ))}
        </div>
      )}
      <SquadCard key={squad.team_id} squad={squad} tz={tz} />
    </Block>
  )
}

const GROUPS = [
  { key: 'yes', label: 'Going', word: 'going', colour: 'var(--yes)' },
  { key: 'no', label: 'Out', word: 'out', colour: 'var(--no)' },
  { key: 'none', label: 'Not answered', word: 'not answered', colour: 'var(--ink-2)' },
] as const

function SquadCard({ squad, tz }: { squad: Squad; tz: string }) {
  const [names, setNames] = useState(false)
  const e = squad.event
  const roster = e?.roster ?? []
  // "Maybe" is not an answer a coach can plan on: it counts as not answered, and says so by the name.
  const by = {
    yes: roster.filter((p) => p.status === 'yes'),
    no: roster.filter((p) => p.status === 'no'),
    none: roster.filter((p) => p.status !== 'yes' && p.status !== 'no'),
  }

  return (
    <article className="card p-3.5" data-home-next={e?.id ?? ''}>
      {e ? (
        <>
          <Link href={`/calendar/${e.id}`} className="block">
            <span className="flex flex-wrap items-center gap-1.5">
              <span className={`typechip ${e.type === 'training' ? '' : 'match'}`}>{e.type}</span>
              <span className="badge">{squad.team_name}</span>
            </span>
            <span className="display mt-2 block text-xl leading-tight">{e.title}</span>
            <span className="mt-1 block text-sm text-ink-2 tabular-nums">{whenLine(e.starts_at, tz)}</span>
            {e.venue && <span className="block truncate text-sm text-ink-3">{e.venue}</span>}
          </Link>

          {/* Three counts, each a tap to the names. */}
          {roster.length > 0 && (
            <div className="mt-3 grid grid-cols-3 gap-2" data-home-tally>
              {GROUPS.map((g) => (
                <button
                  key={g.key}
                  onClick={() => setNames(true)}
                  className="rounded-xl px-2.5 py-2 text-left"
                  style={{ background: 'var(--surface-2)' }}
                  data-home-count={g.key}
                >
                  <span className="display block text-xl leading-none tabular-nums" style={{ color: g.colour }}>{by[g.key].length}</span>
                  <span className="mt-1 block text-xs text-ink-2">{g.word}</span>
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <p className="text-sm text-ink-3">Nothing coming up for {squad.team_name}.</p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {e && (
          <Link
            href={`/calendar/${e.id}`}
            className="min-w-fit flex-1 rounded-xl px-3 py-3 text-center text-sm font-semibold text-brand-ink"
            style={{ background: 'var(--brand)' }}
            data-home-attendance
          >
            Take attendance
          </Link>
        )}
        {squad.chat && (
          <Link
            href={`/chat/${squad.chat}`}
            className="min-w-fit flex-1 rounded-xl border px-3 py-3 text-center text-sm font-semibold"
            style={{ borderColor: 'var(--line)', color: 'var(--brand-text)' }}
            data-home-post
          >
            Post to team
          </Link>
        )}
      </div>

      {names && e && (
        <Sheet onClose={() => setNames(false)}>
          <div data-home-names>
            <h2 className="display text-xl">Who&apos;s coming</h2>
            <p className="mb-3 mt-0.5 text-sm text-ink-3">{e.title}</p>
            {GROUPS.map((g) =>
              by[g.key].length === 0 ? null : (
                <section key={g.key} className="mb-3">
                  <h3 className="eyebrow mb-1" style={{ color: g.colour }}>
                    {g.label} · {by[g.key].length}
                  </h3>
                  <p className="text-sm leading-relaxed">
                    {by[g.key].map((p) => (p.status === 'maybe' ? `${p.name} (maybe)` : p.name)).join(', ')}
                  </p>
                </section>
              )
            )}
            <button onClick={() => setNames(false)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-4 py-3 font-medium">
              Done
            </button>
          </div>
        </Sheet>
      )}
    </article>
  )
}
