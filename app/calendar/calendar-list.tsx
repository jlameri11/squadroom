'use client'

import { createContext, useContext, useState } from 'react'
import Link from 'next/link'
import { DEFAULT_TZ } from '@/lib/time'
import { createClient } from '@/lib/supabase/client'
import { invalidateScreen, useScreen } from '@/lib/hooks/use-screen'
import { plainRefusal } from '@/lib/offline/outbox'
import { ToAnswer } from '@/components/to-answer'

export type UpcomingEvent = {
  id: string
  type: string
  title: string
  starts_at: string
  arrive_at: string | null
  venue: string | null
  opponent: string | null
  round: string | null
  team_name: string | null
  competition: string | null
  cancelled_at: string | null
  my_replies: number
  my_children: number
  going: number | null
  no_reply: number | null
  private_to: string | null
  source: string
  confirmed_at: string | null
}

/** A child of the person looking, and what training they still owe an answer for (0304, `my_training`). */
type TrainingChild = {
  id: string
  name: string
  team_id: string | null
  team_name: string | null
  sessions: number
  left: number
  term_ends: string | null
  last_on: string | null
}
type Family = { children: TrainingChild[]; events: Record<string, string[]> }

/**
 * Whose row is this? For a family with two or more children a row names the
 * CHILD it is for, not the squad: two children in one squad used to read
 * "U8 SPL" twice, and a parent could not tell the rows apart. Everyone else
 * (one child, a coach) keeps the squad's name. Null = no children to name.
 */
const WhoseContext = createContext<Record<string, string[]> | null>(null)
function useWho(e: UpcomingEvent): string | null {
  const names = useContext(WhoseContext)?.[e.id]
  return names && names.length > 0 ? names.join(' & ') : null
}

const TYPE_TINT: Record<string, string> = {
  // --brand-text, not --brand. These are TIMES, drawn as text: in dark mode
  // the raw brand is a club's own colour on a near-black ground and the
  // match times had vanished while the training times beside them were fine.
  match: 'var(--brand-text)',
  tournament: 'var(--maybe)',
  training: 'var(--ink-2)',
  social: 'var(--yes)',
  other: 'var(--ink-2)',
}

export function CalendarList({
  academyId,
  events,
  stickyTop = 0,
}: {
  academyId: string
  events: UpcomingEvent[]
  /** How far down to stick the day headings — the height of whatever is
   *  sticking above them. Screen is the scroll container, so without this
   *  they stick at the same top as the draw filter bar and disappear behind
   *  it. */
  stickyTop?: number
}) {
  // The family's side of the list: fetched here, not passed in, so the
  // screen above stays as it is. Nothing comes back for somebody with no
  // children at this club, and nothing is drawn for them.
  const [asked, setAsked] = useState(0)
  const { data: family } = useScreen<Family>('my_training', { p_academy: academyId, p_days: 60 }, { revalidateKey: asked })
  // Sessions answered by "Going to all" since the list was fetched: the list
  // above us is not ours to refetch, so its rows are corrected here.
  const [answered, setAnswered] = useState<Record<string, number>>({})
  const names = family && family.children.length >= 2 ? family.events : null
  if (Object.keys(answered).length > 0) {
    events = events.map((e) => (answered[e.id] ? { ...e, my_replies: Math.min(e.my_children, e.my_replies + answered[e.id]) } : e))
  }
  const allTraining = family ? (
    <AllTraining
      children_={family.children}
      onAnswered={(ids, by) => {
        setAnswered((a) => {
          const next = { ...a }
          for (const id of ids) {
            const n = (next[id] ?? 0) + by
            if (n > 0) next[id] = n
            else delete next[id]
          }
          return next
        })
        setAsked((n) => n + 1)
      }}
    />
  ) : null

  if (events.length === 0) {
    return (
      <p className="card m-4 p-6 text-center text-sm text-ink-3">
        Nothing coming up for your teams.
      </p>
    )
  }

  // Grouped by day, because that is how anyone reads a fixture list.
  const days = new Map<string, UpcomingEvent[]>()
  for (const e of events) {
    const key = new Date(e.starts_at).toDateString()
    days.set(key, [...(days.get(key) ?? []), e])
  }

  return (
    <WhoseContext.Provider value={names}>
    <div>
      {allTraining}
      {[...days.entries()].map(([day, list]) => (
        <section key={day}>
          <h2
            className="eyebrow sticky z-10 border-b px-4 py-2 backdrop-blur"
            style={{
              top: stickyTop,
              background: 'var(--paper-blur)',
              borderColor: 'var(--line-2)',
            }}
          >
            {dayLabel(day)}
          </h2>

          {collapseTraining(list).map((group) =>
            group.length > 1 ? (
              <TrainingRow key={group[0].id} group={group} />
            ) : (
              <Row key={group[0].id} e={group[0]} />
            )
          )}
        </section>
      ))}
    </div>
    </WhoseContext.Provider>
  )
}

const shortDate = (iso: string) =>
  // A calendar date, not a moment: read and printed in UTC so no phone's clock moves it.
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-AU', { timeZone: 'UTC', day: 'numeric', month: 'short' })

/**
 * "Going to all training": one tap per child (0304, `answer_all_training`).
 *
 * Says yes to every training session the child has scheduled and nobody has
 * answered for — to the end of term where the club set one (the series'
 * last day), otherwise everything on the calendar, and the label says which.
 * A session that is called off takes no answer, an answer already given is
 * left alone, and each session is still changed on its own page. Undo, for
 * the thumb that slipped, removes exactly the answers this tap made.
 */
function AllTraining({ children_, onAnswered }: { children_: TrainingChild[]; onAnswered: (eventIds: string[], by: 1 | -1) => void }) {
  const [busy, setBusy] = useState<string | null>(null)
  const [done, setDone] = useState<Record<string, string[]>>({})
  const [error, setError] = useState<string | null>(null)
  const rows = children_.filter((c) => c.left > 0 || done[c.id])
  if (rows.length === 0) return null

  async function going(c: TrainingChild) {
    setBusy(c.id)
    setError(null)
    const { data, error } = await createClient().rpc('answer_all_training', { p_player: c.id })
    setBusy(null)
    if (error) return setError(plainRefusal(error.message, error.code))
    const ids = ((data as unknown as { event_ids?: string[] } | null)?.event_ids ?? []) as string[]
    setDone((d) => ({ ...d, [c.id]: ids }))
    invalidateScreen()
    onAnswered(ids, 1)
  }

  async function undo(c: TrainingChild) {
    const ids = done[c.id] ?? []
    setBusy(c.id)
    setError(null)
    const supabase = createClient()
    const { data: session } = await supabase.auth.getSession()
    const me = session.session?.user.id
    const { error } = me && ids.length > 0
      ? await supabase.from('event_rsvps').delete().eq('profile_id', me).eq('player_id', c.id).in('event_id', ids)
      : { error: null }
    setBusy(null)
    if (error) return setError(plainRefusal(error.message, error.code))
    setDone((d) => {
      const next = { ...d }
      delete next[c.id]
      return next
    })
    invalidateScreen()
    onAnswered(ids, -1)
  }

  return (
    <section className="card m-4 mb-2 p-3.5" data-all-training>
      <h2 className="eyebrow">Going to all training?</h2>
      <ul className="mt-1.5 flex flex-col gap-2.5">
        {rows.map((c) => {
          const ids = done[c.id]
          return (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5" data-all-training-child={c.id}>
              <span className="min-w-0 flex-1 text-sm">
                <span className="font-medium">{c.name}</span>
                <span className="block text-ink-3">
                  {ids
                    ? `Going to ${ids.length === 1 ? 'the one session' : `all ${ids.length} sessions`}. Change any one by opening it.`
                    : `${c.left} ${c.left === 1 ? 'session' : 'sessions'} to answer${
                        c.term_ends ? `, to the end of term (${shortDate(c.term_ends)})` : c.last_on ? ` — all scheduled training, to ${shortDate(c.last_on)}` : ''
                      }`}
                </span>
              </span>
              {ids ? (
                <button onClick={() => undo(c)} disabled={busy !== null} className="tap min-w-fit flex-none text-sm underline underline-offset-4 text-ink-2 disabled:opacity-50" data-all-training-undo>
                  Undo
                </button>
              ) : (
                <button
                  onClick={() => going(c)}
                  disabled={busy !== null}
                  className="min-w-fit flex-none rounded-xl px-3.5 py-2 text-sm font-semibold disabled:opacity-50"
                  style={{ background: 'var(--yes)', color: 'var(--yes-ink)' }}
                  data-all-training-yes
                >
                  {busy === c.id ? 'Saving…' : 'Going to all'}
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {error && <p className="mt-2 text-sm" style={{ color: 'var(--no)' }} role="alert">{error}</p>}
    </section>
  )
}

function dayLabel(day: string) {
  const d = new Date(day)
  const today = new Date().toDateString()
  const tomorrow = new Date(Date.now() + 86400000).toDateString()
  if (day === today) return 'Today'
  if (day === tomorrow) return 'Tomorrow'
  return d.toLocaleDateString('en-AU', { timeZone: DEFAULT_TZ, weekday: 'long', day: 'numeric', month: 'long' })
}

/**
 * One fixture, exactly as this list has always drawn it.
 *
 * Extracted when training began to be collapsed, so the two shapes in the
 * list are two components rather than two branches inside a map — which is
 * how the first attempt at this turned into a `return` in the middle of
 * JSX.
 */
function Row({ e }: { e: UpcomingEvent }) {
            const who = useWho(e)
            const cancelled = Boolean(e.cancelled_at)
            // A parent who has not answered for every child is the one thing
            // this screen should nag about.
            const owed = !cancelled && e.my_children > e.my_replies
            return (
              <Link
                key={e.id}
                href={`/calendar/${e.id}`}
                className={`row items-start ${cancelled ? 'opacity-50' : ''}`}
                style={{ borderColor: 'var(--line-2)' }}
              >
                <span className="display mt-0.5 w-14 flex-none text-[0.9375rem] tabular-nums" style={{ color: TYPE_TINT[e.type] ?? 'var(--ink-2)' }}>
                  {new Date(e.starts_at).toLocaleTimeString('en-AU', { timeZone: DEFAULT_TZ, hour: 'numeric', minute: '2-digit' })}
                </span>

                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate font-medium">{shortTitle(e)}</span>
                    {cancelled && (
                      <span className="tag" style={{ background: 'var(--no-bg)', color: 'var(--no)' }}>Off</span>
                    )}
                    {/*
                      A game a machine read off a screenshot is not the same
                      claim as one a coach typed, and until somebody has
                      checked it, it should not look like one.
                    */}
                    {e.source === 'screenshot' && !e.confirmed_at && (
                      <span className="tag flex-none" style={{ background: 'var(--maybe-bg)', color: 'var(--maybe)' }}>
                        Check
                      </span>
                    )}
                  </span>
                  <span className="block truncate text-sm text-ink-3">
                    {[who ?? e.team_name, e.venue, e.round, e.private_to ? 'Only you' : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  {e.competition && (
                    <span className="tag mt-1 inline-block">{e.competition}</span>
                  )}
                </span>

                <span className="flex-none text-right">
                  {/* No number here: this is one game, and "2 to answer" on
                      a single row read as two games. The count of games lives
                      on Home's Needs you and on the training row's total. */}
                  {owed && <ToAnswer />}
                  {!owed && e.going !== null && (
                    <span className="text-xs text-ink-3">
                      <b style={{ color: 'var(--yes)' }}>{e.going} in</b>
                      {e.no_reply ? ` · ${e.no_reply} not answered` : ''}
                    </span>
                  )}
                </span>
              </Link>
            )
}

/**
 * An evening of training, as one row.
 *
 * A club training three squads twice a week puts about fifty near-identical
 * rows into a sixty-day window — "5:00pm U8 SPL Training", "5:30pm U10
 * Training", "6:15pm U12 Training", over and over — and a coach looking for
 * Saturday scrolled past a month of Tuesdays. The list measured thirteen
 * phone screens.
 *
 * NOTHING IS HIDDEN. Every session is named inside the row, every one is its
 * own link, and a parent still sees what they owe an answer for. What goes
 * is the repetition of the date, the ground and the word "training".
 *
 * Matches are never collapsed. A match is what the screen exists to show,
 * and two on one day are two different cars to two different grounds.
 */
function TrainingRow({ group }: { group: UpcomingEvent[] }) {
  const first = group[0]
  const venues = [...new Set(group.map((g) => g.venue).filter(Boolean))]
  // Sessions not yet answered for — the same count as Home's.
  const owed = group.filter((g) => g.my_children > g.my_replies).length
  // A family's rows are named by child; anybody else's by squad. Where two
  // rows would still read the same (two sessions for one squad at one
  // time), the session's own title tells them apart.
  const whose = useContext(WhoseContext)
  const base = group.map((g) => (whose?.[g.id]?.length ? whose[g.id].join(' & ') : (g.team_name ?? g.title)))
  const labels = base.map((b, i) => (base.filter((x) => x === b).length > 1 ? group[i].title : b))
  const squads = new Set(group.map((g) => g.team_name ?? g.id)).size

  return (
    <div className="row items-start" style={{ borderColor: 'var(--line-2)' }}>
      <span
        className="display mt-0.5 w-14 flex-none text-[0.9375rem] tabular-nums"
        style={{ color: TYPE_TINT.training }}
      >
        {new Date(first.starts_at).toLocaleTimeString('en-AU', { timeZone: DEFAULT_TZ,
          hour: 'numeric',
          minute: '2-digit',
        })}
      </span>

      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">Training · {squads === group.length ? `${group.length} squads` : `${group.length} sessions`}</span>
        {venues.length === 1 && (
          <span className="block truncate text-sm text-ink-3">{venues[0]}</span>
        )}

        <span className="mt-1 flex flex-col gap-0.5">
          {group.map((g, i) => (
            <Link
              key={g.id}
              href={`/calendar/${g.id}`}
              className="flex items-baseline gap-2 text-sm"
            >
              <span className="w-14 flex-none tabular-nums text-ink-3">
                {new Date(g.starts_at).toLocaleTimeString('en-AU', { timeZone: DEFAULT_TZ,
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </span>
              <span className="min-w-0 flex-1 truncate text-ink-2">
                {labels[i]}
              </span>
              {/* Which of them is owed, without a second pill beside the
                  row's own count. */}
              {owed > 0 && owed < group.length && g.my_children > g.my_replies && (
                <span className="flex-none text-xs" style={{ color: 'var(--accent-text, var(--accent))' }}>to answer</span>
              )}
            </Link>
          ))}
        </span>
      </span>

      {owed > 0 && (
        <span className="flex-none text-right">
          <ToAnswer>{owed === group.length ? 'To answer' : `${owed} to answer`}</ToAnswer>
        </span>
      )}
    </div>
  )
}

/**
 * Consecutive training on one day becomes one group; everything else stands
 * alone.
 *
 * Consecutive, not merely same-day: training at 5 and a match at 7 must keep
 * their order, and a session after the match is a third row rather than
 * being hoisted up to join the first two.
 *
 * A cancelled session is never folded in. A called-off training is news, and
 * news does not go inside a summary.
 */
function collapseTraining(list: UpcomingEvent[]): UpcomingEvent[][] {
  const out: UpcomingEvent[][] = []
  for (const e of list) {
    const groupable = e.type === 'training' && !e.cancelled_at
    const last = out[out.length - 1]
    const lastGroupable =
      last && last[0].type === 'training' && !last[0].cancelled_at && last.length >= 1
    if (groupable && lastGroupable) last.push(e)
    else out.push([e])
  }
  return out
}

/**
 * The part of a title worth the width.
 *
 * A mirrored competition fixture is titled "SPL Season 3 — vs Chatswood
 * Chargers", and the list already shows "SPL Season 3" as a tag underneath
 * it. So the row spent its first fifteen characters repeating the tag and
 * then truncated the opponent — "SPL Season 3 — vs Chats…" — losing the one
 * word a parent is scanning for.
 *
 * Presentational only. The event keeps its full title everywhere it is read
 * on its own, including the share card and the chat card, where there is no
 * tag beside it to make the prefix redundant.
 */
function shortTitle(e: UpcomingEvent): string {
  if (!e.competition) return e.title
  const prefix = e.competition.trim()
  const title = e.title.trim()
  if (!title.toLowerCase().startsWith(prefix.toLowerCase())) return e.title
  // Whatever separator the title used — an em dash, a hyphen, a colon.
  const rest = title.slice(prefix.length).replace(/^\s*[—–\-:·]\s*/, '').trim()
  return rest || e.title
}
