'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import type { Squad } from '@/app/simple/home/types'
import { askDesk } from '@/components/desk/desk-chrome'
import { Icon } from '@/components/icons'
import { useCoachPro } from '@/lib/coach-pro'
import { useFeatures } from '@/lib/features'
import type { DeskData } from '@/lib/desk/use-desk-data'
import { createClient } from '@/lib/supabase/client'
import { gameDay, kickOff, placeDate } from '@/lib/time'
import { Band, Box, DeskSkeleton, Kpi, pct } from './desk-parts'

/**
 * A coach's desktop Home (design/dashboard-coach.dc.html, 23 Dec 2026): the
 * band in the club's colour with one line ("Training tonight. Game Sunday."),
 * a KPI row, then the next session's attendance, the next game, and
 * highlights to review.
 *
 * It is the coach's phone Home laid out wide: `simple_home`'s `coach.squads`
 * (each squad's next game or session and who has answered). `desk_club` is
 * not asked — it answers only the people who run the club. One more read,
 * the app's own `attendance_summary` (the squad's page uses it), gives the
 * attendance figure; the match board's `team_minutes` (Agent 2) gives
 * "Minutes shared fairly" where the team has Coach Pro and a game saved; and
 * `coach_team_places` (0551) gives where the squad stands. Where one cannot
 * be read it is a dash that says why — never a made-up number. `review` is
 * Agent 5's `highlights_to_review`, passed in by the desk's Home.
 *
 * The register itself (the ticks) stays on the session's own page, where a
 * tap is kept with no signal: "Take attendance" opens it.
 */
export type HighlightToReview = { id: string; title: string; sub: string | null; href: string }

type Next = Squad & { event: NonNullable<Squad['event']> }
const tally = (s: Next) => {
  const r = s.event.roster ?? []
  return { going: r.filter((p) => p.status === 'yes').length, out: r.filter((p) => p.status === 'no').length, none: r.filter((p) => p.status == null).length, all: r.length }
}

/** "tonight", "today", "tomorrow", "Sunday" — in the venue's time. */
function whenWord(iso: string, tz: string, now: Date): string {
  const day = placeDate(iso, tz)
  if (day === placeDate(now, tz)) return Number(new Intl.DateTimeFormat('en-AU', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(new Date(iso))) >= 17 ? 'tonight' : 'today'
  if (day === placeDate(new Date(now.getTime() + 864e5), tz)) return 'tomorrow'
  return gameDay(iso, tz).split(' ')[0]
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const suffix = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return s[(v - 20) % 10] ?? s[v] ?? s[0]
}

export function CoachDesk({ data, review }: { data: DeskData; review?: HighlightToReview[] }) {
  const home = data.home!
  const academyId = home.academy?.id ?? null
  // The clock, read once when the Home opens (a render must not read it).
  const [now] = useState(() => new Date())
  const squads = home.coach?.squads ?? []
  const next = squads.filter((s): s is Next => Boolean(s.event)).sort((a, b) => a.event.starts_at.localeCompare(b.event.starts_at))
  const first = next[0] ?? null
  const game = next.find((s) => s.event.type !== 'training') ?? null
  const teamId = first?.team_id ?? squads[0]?.team_id ?? null

  // Attendance over the last ten weeks, for the squad on show: present or late of the children marked.
  const [attendance, setAttendance] = useState<{ here: number; marked: number } | null>(null)
  useEffect(() => {
    if (!academyId || !teamId) return
    let live = true
    const from = new Date(Date.now() - 70 * 864e5).toISOString().slice(0, 10)
    createClient().rpc('attendance_summary', { p_academy: academyId, p_from: from, p_team: teamId }).then(({ data: rows }) => {
      if (!live || !rows) return
      const list = rows as { present: number; late: number; absent: number; excused: number }[]
      const here = list.reduce((n, r) => n + r.present + r.late, 0)
      setAttendance({ here, marked: here + list.reduce((n, r) => n + r.absent + r.excused, 0) })
    })
    return () => {
      live = false
    }
  }, [academyId, teamId])

  // Minutes shared fairly: the match board's season sum (Agent 2, `team_minutes`: the squad's coach, the club's
  // switch AND the team's Coach Pro — anything else refuses, and the tile stays a dash). Where the squad stands:
  // `coach_team_places` (0551), the ladder every competition screen draws.
  const [minutes, setMinutes] = useState<{ games: number; players: { share: number | null }[] } | null>(null)
  const [places, setPlaces] = useState<{ competition: string; division: string | null; place: number | null; of: number | null; gap: number | null; played: number | null }[] | null>(null)
  // Asked only where the database would answer: without the switch and the team's Coach Pro it is a 403 on
  // every open of the desk for a tile that stays a dash either way.
  const boardOn = useFeatures(academyId).on('match_board')
  const hasPro = useCoachPro(academyId).has(teamId)
  useEffect(() => {
    if (!teamId || !boardOn || !hasPro) return
    let live = true
    createClient().rpc('team_minutes', { p_team: teamId }).then(({ data: m }) => {
      if (live) setMinutes((m as unknown as { games: number; players: { share: number | null }[] } | null) ?? null)
    })
    return () => {
      live = false
    }
  }, [teamId, boardOn, hasPro])
  useEffect(() => {
    if (!teamId) return
    let live = true
    const db = createClient()
    db.rpc('coach_team_places' as never, { p_team: teamId } as never).then(({ data: p }) => {
      if (live) setPlaces((p as unknown as typeof places) ?? null)
    })
    return () => {
      live = false
    }
  }, [teamId])

  if (!home.coach || !home.academy) return <DeskSkeleton />
  const tz = home.academy.timezone
  const t = first ? tally(first) : null
  const word = first ? whenWord(first.event.starts_at, tz, now) : null

  // "Training tonight. Game Sunday.": the soonest session and the soonest game, in time order.
  const training = next.find((s) => s.event.type === 'training') ?? null
  const said = [training, game].filter((s): s is Next => Boolean(s)).sort((a, b) => a.event.starts_at.localeCompare(b.event.starts_at))
  const line = said.length === 0 ? 'Nothing coming up.' : said.map((s) => `${s.event.type === 'training' ? 'Training' : 'Game'} ${whenWord(s.event.starts_at, tz, now)}.`).join(' ')
  const mins = first ? Math.round((new Date(first.event.starts_at).getTime() - now.getTime()) / 60000) : null
  const attRate = attendance ? pct(attendance.here, attendance.marked) : null

  return (
    <div className="desk-home" data-desk-home="coach" data-org={home.academy.id}>
      <Band
        tz={tz}
        headline={line}
        sub={first && t ? [kickOff(first.event.starts_at, tz), first.event.venue, t.all > 0 ? `${t.going} of ${t.all} coming` : null].filter(Boolean).join(' · ') : null}
        data-desk-needs-line={next.filter((s) => tally(s).none > 0).length}
      >
        {first && mins != null && mins > 0 && mins <= 180 && (
          <Link href={`/calendar/${first.event.id}`} className="desk-toast" role="status" data-desk-soon={first.event.id}>
            <Icon name="pin2" className="h-5 w-5" />
            <span>
              <b>{first.event.type === 'training' ? 'Training' : 'Game'} in {mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${mins} min`}</b>
              {first.event.venue && <span className="block text-xs text-ink-3">{first.event.venue}</span>}
            </span>
          </Link>
        )}
      </Band>

      <div className="desk-kpis" data-desk-kpis>
        <Kpi id="coming" label={word ? `Coming ${word}` : 'Coming'} value={t && t.all > 0 ? `${t.going}/${t.all}` : null} note={!first ? 'Nothing coming up' : t && t.all === 0 ? 'No players in the squad yet' : t && t.none > 0 ? `${t.none} not answered` : 'Everyone has answered'} />
        <Kpi id="attendance" label="Attendance · 10 weeks" value={attRate == null ? null : `${attRate}%`} note={attRate == null ? 'No session marked yet' : `${attendance!.here} of ${attendance!.marked} marked here`} />
        {(() => {
          // Of the players who were there for any minutes: how many have had at least half of them.
          const counted = (minutes?.players ?? []).filter((p) => p.share != null)
          const fair = counted.filter((p) => (p.share as number) >= 0.5).length
          return counted.length > 0
            ? <Kpi id="minutes" label="Minutes shared fairly" value={`${fair}/${counted.length}`} trend={fair < counted.length ? { dir: 'down', text: `${counted.length - fair} ${counted.length - fair === 1 ? 'player' : 'players'} under half` } : null} note="Everyone has had half or more" />
            : <Kpi id="minutes" label="Minutes shared fairly" value={null} note={minutes ? 'No game saved on the match board yet' : 'Counted from the match board'} />
        })()}
        {(() => {
          const table = (places ?? []).find((p) => p.place != null && (p.played ?? 0) > 0) ?? null
          return table
            ? <Kpi id="position" label="League position" value={`${table.place}${suffix(table.place!)}`} note={table.gap === 0 ? 'Top of the table' : `${table.gap} ${table.gap === 1 ? 'point' : 'points'} off top`} />
            : <Kpi id="position" label="League position" value={null} note={places == null ? 'On your team’s table' : places.length === 0 ? 'Not in a league yet' : 'No games played yet'} />
        })()}
      </div>

      <div className="desk-panels">
        {first && t ? (
          <Box
            title={`${cap(word!)}’s attendance`}
            label="Attendance"
            action={<Link href={`/calendar/${first.event.id}`} className="desk-alt" data-desk-look="attendance">Take attendance</Link>}
            data-desk-attendance={first.event.id}
          >
            <div className="mt-1 text-[0.8125rem] text-ink-3">{[first.team_name, first.event.title].filter(Boolean).join(' · ')}</div>
            <div className="mt-2.5">
              {(first.event.roster ?? []).map((p, i) => (
                <div key={`${p.name}:${i}`} className="desk-line" data-desk-roster={p.status ?? 'none'}>
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <span className={`desk-tag desk-tag-${p.status === 'yes' ? 'in' : p.status == null ? 'q' : 'out'}`}>{p.status === 'yes' ? 'Going' : p.status === 'no' ? 'Out' : p.status === 'maybe' ? 'Maybe' : 'No answer'}</span>
                </div>
              ))}
              {t.all === 0 && <p className="text-sm text-ink-3">No players in the squad yet.</p>}
            </div>
            {t.none > 0 && (
              <div className="mt-3">
                <button
                  type="button"
                  className="desk-go"
                  onClick={() => askDesk({ kind: 'nudge', event: first.event.id, confirm: `Send a nudge to the ${t.none === 1 ? 'family' : `${t.none} families`} who haven’t answered for ${first.event.title}? Nobody is nudged twice in a day.` })}
                  data-desk-do="nudge"
                  data-desk-event={first.event.id}
                >
                  Nudge the {t.none}
                </button>
              </div>
            )}
          </Box>
        ) : (
          <Box title="Attendance" label="Attendance">
            <p className="mt-3 text-sm text-ink-3">Nothing coming up for your {squads.length === 1 ? 'squad' : 'squads'}. <Link href="/calendar" className="tap underline underline-offset-2">Fixtures</Link></p>
          </Box>
        )}

        {game && (
          <Box title={`${cap(whenWord(game.event.starts_at, tz, now))} ${game.event.title}`} label="The next game" action={data.on('lineup_planner') ? <span className="eyebrow">Private</span> : undefined} data-desk-game={game.event.id}>
            <div className="mt-2 text-[0.8125rem] text-ink-3">{[gameDay(game.event.starts_at, tz), kickOff(game.event.starts_at, tz), game.event.venue].filter(Boolean).join(' · ')}</div>
            <div className="desk-stats desk-stats-3">
              {([['Going', tally(game).going], ['Out', tally(game).out], ['No answer', tally(game).none]] as [string, number][]).map(([label, n]) => (
                <div key={label}>
                  <div className="score desk-stat">{n}</div>
                  <div className="eyebrow mt-1">{label}</div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {data.on('lineup_planner')
                ? <Link href={`/calendar/${game.event.id}/planner`} className="desk-go" data-desk-do="planner">Plan the line-up</Link>
                : <Link href={`/calendar/${game.event.id}#sheet`} className="desk-go" data-desk-do="sheet">Match sheet</Link>}
              {data.on('match_board') && <Link href={`/calendar/${game.event.id}/board`} className="desk-alt" data-desk-look="board">Open match board</Link>}
            </div>
          </Box>
        )}

        {/* Agent 5's "Highlights to review": drawn when rows are passed. */}
        {(review?.length ?? 0) > 0 && (
          <Box title="Highlights to review" label="Highlights to review" data-desk-review={review!.length}>
            <div className="mt-2.5">
              {review!.map((h) => (
                <div key={h.id} className="desk-line">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{h.title}</span>
                    {h.sub && <span className="block text-[0.8125rem] text-ink-3">{h.sub}</span>}
                  </span>
                  <Link href={h.href} className="desk-go">Watch</Link>
                </div>
              ))}
            </div>
            <p className="mt-2.5 text-xs text-ink-3">Your feedback is seen by the player and their parents.</p>
          </Box>
        )}

        {squads.length > 1 && (
          <Box title="My squads" label="My squads" data-desk-scoreboard={squads.length}>
            <div className="mt-3">
              {squads.map((s) => {
                const q = s.event ? tally(s as Next) : null
                return (
                  <Link key={s.team_id} href={s.event ? `/calendar/${s.event.id}` : `/admin/teams/${s.team_id}`} className="scorerow">
                    <span className="score desk-place">{q ? q.going : '—'}</span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{s.team_name}{q ? ' · going' : ''}</span>
                      <span className="block truncate text-[0.8125rem] text-ink-3">{s.event ? `${s.event.title} · ${cap(whenWord(s.event.starts_at, tz, now))} ${kickOff(s.event.starts_at, tz)}` : 'Nothing coming up'}</span>
                    </span>
                  </Link>
                )
              })}
            </div>
          </Box>
        )}
      </div>
    </div>
  )
}
