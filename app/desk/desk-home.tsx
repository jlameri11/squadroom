'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { askDesk } from '@/components/desk/desk-chrome'
import type { DeskClub, DeskCompetition, DeskEvent, DeskEvents, DeskKpis } from '@/lib/desk/types'
import type { DeskKind } from '@/lib/desk/use-desk'
import { eventName, nudgeable, useDeskData, type DeskData } from '@/lib/desk/use-desk-data'
import { useReconcileOrg } from '@/lib/org'
import { createClient } from '@/lib/supabase/client'
import { money } from '@/lib/money'
import { count } from '@/lib/plural'
import { gameDayShort, kickOff, placeDate } from '@/lib/time'
import { Band, Box, Chats, DeskSkeleton, Do, Kpi, Look, Need, NeedsBox, Ring, headline, pct, points, type Trend } from './desk-parts'
import { LeagueDesk } from './league-desk'
import { FamilyDesk } from './family-desk'
import { CoachDesk } from './coach-desk'
import { PlayerDesk } from './player-desk'

/**
 * The desktop Home, by who is looking (lib/desk/use-desk.ts): "This week"
 * for the people who run a club (design/dashboard-club), the league's
 * weekend, a coach's squads, a family's children (design/dashboard-parent)
 * and a player's own (design/dashboard-player). Drawn only on a screen
 * 1024px and wider (app/home.tsx decides; a phone never loads this file).
 *
 * The club's page: the band of the club's colour with one line computed
 * from real counts ("3 jobs. 6 sessions. 2 games."), the week as seven day
 * tiles on it, then To do (numbered, clears as you go), Club health (four
 * rings) and the Scoreboard. Every number is the database's (`desk_club`,
 * 0338, read under the caller's own policies). Where there is nothing to
 * measure a ring shows a dash and says why — a number is never made up.
 */
export default function DeskHome({ kind, preview }: { kind: DeskKind; preview?: boolean }) {
  const data = useDeskData(kind)
  useReconcileOrg(data.home?.academy?.id)

  // Signed in and a member of nothing: the same door the lean Home shows.
  useEffect(() => {
    if (data.home && !data.home.academy) window.location.replace('/start')
  }, [data.home])

  if (!data.home?.academy) return <DeskSkeleton />
  if (kind === 'league') return <LeagueDesk data={data} />
  if (kind === 'family') {
    // Analysis Pro (Agent 3): one calm line for the first child of this club it is not on for, and only where it
    // is on sale to this account and nothing refuses it. Never a pop-up; nothing when everyone has it.
    const a = data.analysis
    const offer = a?.on_sale ? a.children.find((c) => c.kind === 'player' && !c.pro.on && !c.pro.refusal && c.club === data.home?.academy?.name) : undefined
    return <FamilyDesk data={data} analysisPro={offer ? { child: offer.name, href: `/analysis/${offer.kind}/${offer.id}` } : null} />
  }
  if (kind === 'coach') {
    return (
      <CoachDesk
        data={data}
        review={(data.review?.highlights ?? []).map((h) => ({
          id: h.id,
          title: [h.player, [h.kind, h.event?.title].filter(Boolean).join(' · '), h.minute != null ? `${h.minute}’` : null].filter(Boolean).join(' · '),
          sub: h.team,
          href: `/highlights/${h.id}`,
        }))}
      />
    )
  }
  if (kind === 'player') return <PlayerDesk data={data} preview={preview} />
  if (!data.club) return <DeskSkeleton />
  return <ClubDesk data={data} club={data.club} />
}

function ClubDesk({ data, club }: { data: DeskData; club: DeskClub }) {
  const home = data.home!
  const tz = club.timezone
  const owner = home.owner
  const waiting = club.may.registrations ? owner?.waiting?.count ?? 0 : 0
  const approvable = (club.needs.approvable?.length ?? 0) + (club.needs.program_waiting ?? 0)
  const owes = club.needs.owes && club.needs.owes.children > 0 ? club.needs.owes : null
  const nudges = nudgeable(club).slice(0, 2)
  const results = club.needs.results && club.needs.results.count > 0 ? club.needs.results : null
  const rain = useRain(club, data)
  // The club's own events (Agent 5, `desk_events`): on their day's tile, and in To do while one waits on somebody.
  const eventJobs = data.events?.todo ?? []
  const needs = (waiting > 0 ? 1 : 0) + (owes ? 1 : 0) + nudges.length + (results ? 1 : 0) + eventJobs.length
  // A hat that is not shown the squads' calendar (a Treasurer, a Registrar) is not told "No sessions".
  const seesWeek = club.may.staff || club.may.coach || club.week.length > 0
  // The week is Monday to Sunday (`desk_club` hands over two days more, for the weekend's rain).
  const sunday = addDays(club.monday, 6)
  const on = club.week.filter((e) => !e.called_off && placeDate(e.starts_at, tz) <= sunday)
  const sessions = on.filter((e) => kindOf(e) === 'training').length
  const games = on.filter((e) => kindOf(e) === 'game').length

  // Who is waiting, in a few words: the programs and teams they are waiting on.
  const waitingOn = [...new Set([...(owner?.waiting?.rows ?? []).map((r) => r.detail), ...(club.needs.approvable ?? []).map((r) => r.detail)].filter(Boolean))].slice(0, 3).join(', ')

  return (
    <div className="desk-home" data-desk-home="club" data-org={club.academy_id}>
      <Band
        tz={tz}
        headline={headline([[needs, 'job', 'jobs'], ...(seesWeek ? ([[sessions, 'session', 'sessions'], [games, 'game', 'games']] as [number, string, string][]) : [])])}
        data-desk-needs-line={needs}
        data-desk-sessions={seesWeek ? sessions : undefined}
        data-desk-games={seesWeek ? games : undefined}
      >
        {seesWeek && <WeekTiles club={club} hosted={data.events?.week ?? []} />}
      </Band>

      <ClubKpis club={club} kpis={data.kpis?.kind === 'club' ? data.kpis : null} />

      <div className="desk-panels">
        <NeedsBox empty={needs + rain.length === 0}>
          {waiting > 0 && (
            <Need id="registrations" title={`${count(waiting, 'family wants', 'families want')} to join`} sub={waitingOn}>
              {approvable > 0 && <Do onClick={() => askDesk({ kind: 'approve_all' })} data-desk-do="approve">Approve all {approvable}</Do>}
              <Look href="/admin/requests" data-desk-look="registrations">Look first</Look>
            </Need>
          )}
          {owes && (
            <Need id="owes" title={`${money(owes.cents)} still owed`} sub={`${count(owes.children, 'child', 'children')} · ${owes.oldest_days > 0 ? `oldest ${count(owes.oldest_days, 'day')} overdue` : 'nothing overdue yet'}`}>
              <Do onClick={() => askDesk({ kind: 'remind_owing' })} data-desk-do="remind">Send a reminder</Do>
              <Look href="/admin/payments?do=owes" data-desk-look="owes">Who</Look>
            </Need>
          )}
          {nudges.map((e) => (
            <Need
              key={e.id}
              id={`nudge:${e.id}`}
              title={`${e.missing} ${e.missing === 1 ? 'hasn’t' : 'haven’t'} answered for ${eventName(e)}${placeDate(e.starts_at, tz) === club.today ? ' today' : ''}`}
              sub={[placeDate(e.starts_at, tz) === club.today ? null : gameDayShort(e.starts_at, tz), kickOff(e.starts_at, tz), e.venue].filter(Boolean).join(' · ')}
            >
              <Do
                onClick={() => askDesk({ kind: 'nudge', event: e.id, confirm: `Send a nudge to the ${e.missing === 1 ? 'family' : `${e.missing} families`} who haven’t answered for ${eventName(e)}? Nobody is nudged twice in a day.` })}
                data-desk-do="nudge"
                data-desk-event={e.id}
              >
                Nudge them
              </Do>
              <Look href={`/calendar/${e.id}`}>Open</Look>
            </Need>
          ))}
          {results && (
            <Need id="results" title={`${count(results.count, 'result')} to enter`} sub={results.games.map((g) => g.title).slice(0, 2).join(', ')}>
              <Link href={`/calendar/${results.games[0].id}`} className="desk-go" data-desk-do="results">Enter results</Link>
            </Need>
          )}
          {eventJobs.map((j) => (
            <Need
              key={`${j.kind}:${j.event_id}`}
              id={`${j.kind}:${j.event_id}`}
              title={j.kind === 'event_refunds' ? `${count(j.count, 'refund')} to send for ${j.title}` : `${j.count} ${j.count === 1 ? 'hasn’t' : 'haven’t'} answered for ${j.title}`}
              sub={[gameDayShort(j.starts_at, tz), kickOff(j.starts_at, tz)].join(' · ')}
              data-desk-event-job={j.kind}
            >
              <Look href={j.href} data-desk-look="event">Open the event</Look>
            </Need>
          ))}
          {rain.map((r) => (
            <Need key={`${r.venue_id}:${r.date}`} id="rain" title={`${r.day} ${r.chance}% chance of rain at ${r.ground}`} sub="Call it off and every family, coach and the league are told at once." data-desk-rain={r.chance} data-desk-rain-ground={r.venue_id}>
              <Do
                onClick={() => askDesk({ kind: 'close_ground', venue: r.venue_id, ground: r.ground, date: r.date, confirm: `Close ${r.ground} on ${r.day}? ${count(r.games, 'game')} and anything else still to come there that day ${r.games === 1 ? 'is' : 'are'} called off, and every family and coach is told at once.` })}
                data-desk-do="close"
              >
                Close the ground
              </Do>
            </Need>
          ))}
        </NeedsBox>

        <Health club={club} />
        {(club.may.staff || club.may.coach || club.competitions.length > 0) && <Scoreboard competitions={club.competitions} tz={tz} />}
        <Chats channels={data.chat?.channels} title="Club chat" />
      </div>
    </div>
  )
}

// -------------------------------------------------------------- the KPI row
/**
 * Four numbers against the period before (`desk_kpis`, 0550; the club design
 * of 23 Dec). A number the reader may not see, or with nothing to measure, is
 * a dash and its reason; a trend is drawn only when both periods measured
 * something. Never an invented figure.
 */
function ClubKpis({ club, kpis }: { club: DeskClub; kpis: Extract<DeskKpis, { kind: 'club' }> | null }) {
  const p = kpis?.players ?? null
  const a = kpis?.answered ?? null
  const f = kpis?.fees ?? null
  const t = kpis?.attendance ?? null
  const answered = a ? pct(a.this.answered, a.this.expected) : null
  const attendance = t ? pct(t.this.here, t.this.marked) : null
  const feeTrend = (): Trend | null => {
    if (!f || f.last_cents <= 0) return null
    const d = Math.round(((f.this_cents - f.last_cents) / f.last_cents) * 100)
    return d === 0 ? { dir: 'flat', text: 'Level with last month' } : { dir: d > 0 ? 'up' : 'down', text: `${Math.abs(d)}% on last month` }
  }
  return (
    <div className="desk-kpis" data-desk-kpis>
      <Kpi id="players" label="Active players" value={p ? String(p.now) : null} trend={p && p.new_30d > 0 ? { dir: 'up', text: `${p.new_30d} this month` } : null} note={!kpis ? null : !p ? 'For the Registrar to see' : 'In a squad now'} />
      <Kpi
        id="answered"
        label="Answered this week"
        value={answered == null ? null : `${answered}%`}
        trend={a && answered != null ? points(answered, pct(a.last.answered, a.last.expected), 'last week') : null}
        note={!kpis ? null : !club.may.coach || !a ? 'For the coaches to see' : answered == null ? 'Nothing to answer this week' : `${a.this.answered} of ${a.this.expected} answers`}
      />
      <Kpi id="fees" label="Fees collected" value={f ? money(f.this_cents) : null} trend={feeTrend()} note={!kpis ? null : !f ? 'For the Treasurer to see' : 'This month so far'} />
      <Kpi
        id="attendance"
        label="Training attendance"
        value={attendance == null ? null : `${attendance}%`}
        trend={t && attendance != null ? points(attendance, pct(t.last.here, t.last.marked), 'last week') : null}
        note={!kpis ? null : !club.may.coach || !t ? 'For the coaches to see' : attendance == null ? 'No session marked this week' : `${t.this.here} of ${t.this.marked} marked here`}
      />
    </div>
  )
}

// ------------------------------------------------------- the matchday strip
const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const addDays = (date: string, n: number) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}
const kindOf = (e: DeskEvent) => (e.type === 'match' || e.type === 'tournament' ? 'game' : e.type === 'training' ? 'training' : 'event')

/** Monday to Sunday as seven tiles on the band: today's in white, a game a solid chip, each one opens it. */
function WeekTiles({ club, hosted }: { club: DeskClub; hosted: DeskEvents['week'] }) {
  const tz = club.timezone
  const days = DAY.map((label, i) => {
    const date = addDays(club.monday, i)
    return { label, date, events: club.week.filter((e) => placeDate(e.starts_at, tz) === date), hosted: hosted.filter((e) => placeDate(e.starts_at, tz) === date) }
  })
  return (
    <div className="matchday-days desk-week" role="group" aria-label="This week" data-desk-week>
      {days.map((d) => {
        const isToday = d.date === club.today
        return (
          <div key={d.date} className="matchday-day" data-today={isToday ? '' : undefined} data-desk-day={d.date} data-desk-today={isToday ? '' : undefined}>
            <div className="display desk-day-name">{isToday ? 'Today' : `${d.label} ${Number(d.date.slice(8))}`}</div>
            {d.events.length + d.hosted.length === 0 ? (
              <div className="mt-2 text-xs" style={{ opacity: 0.65 }}>Free</div>
            ) : (
              d.events.map((e) => (
                <Link
                  key={e.id}
                  href={`/calendar/${e.id}`}
                  className="matchday-ev"
                  data-kind={kindOf(e)}
                  data-off={e.called_off ? '' : undefined}
                  data-desk-chip={e.id}
                  data-desk-chip-kind={kindOf(e)}
                >
                  <span className="block truncate font-semibold">{e.team_name ?? e.title} <span className="tabular-nums">{kickOff(e.starts_at, tz)}</span></span>
                  {e.team_name && e.type !== 'training' && <span className="line-clamp-2">{e.title}</span>}
                  {e.called_off ? (
                    <span className="block">Called off</span>
                  ) : (
                    e.expected != null && e.expected > 0 && <span className="block tabular-nums" data-desk-chip-in>{e.going ?? 0}/{e.expected} in</span>
                  )}
                </Link>
              ))
            )}
            {d.hosted.map((e) => (
              <Link key={e.id} href={e.href} className="matchday-ev" data-kind="event" data-desk-hosted={e.id}>
                <span className="block truncate font-semibold">{e.title} <span className="tabular-nums">{kickOff(e.starts_at, tz)}</span></span>
                {e.going != null && <span className="block tabular-nums">{e.capacity ? `${e.going}/${e.capacity} going` : `${e.going} going`}</span>}
              </Link>
            ))}
          </div>
        )
      })}
    </div>
  )
}

// --------------------------------------------------------------- club health
/** Four rings. A ring with nothing to measure is a dash and a few words — never a made-up number. */
function Health({ club }: { club: DeskClub }) {
  const pct = (x: number, y: number) => Math.round((x / y) * 100)
  // Answered this week: every child expected at every game and session Monday to Sunday.
  const sunday = addDays(club.monday, 6)
  const asked = club.week.filter((e) => !e.called_off && e.expected != null && e.expected > 0 && placeDate(e.starts_at, club.timezone) <= sunday)
  const expected = asked.reduce((n, e) => n + (e.expected ?? 0), 0)
  const answered = asked.reduce((n, e) => n + Math.min(e.answered ?? 0, e.expected ?? 0), 0)
  const pf = club.pulse.playfootball
  const fees = club.pulse.fees
  const checks = club.pulse.checks

  return (
    <Box title="Club health" label="Club health" data-desk-pulse>
      <div className="desk-rings">
        {!club.may.coach
          ? <Ring id="answered" label="Answered" value={null} sub="For the coaches to see" />
          : expected > 0
            ? <Ring id="answered" label="Answered" value={pct(answered, expected)} sub={`${answered} of ${expected} answers this week`} />
            : <Ring id="answered" label="Answered" value={null} sub="Nothing to answer this week" />}
        {!club.pulse.requires_playfootball
          ? <Ring id="playfootball" label="On PlayFootball" value={null} sub="Not required" />
          : pf && pf.total > 0
            ? <Ring id="playfootball" label="On PlayFootball" value={pct(pf.registered, pf.total)} sub={`${pf.registered} of ${count(pf.total, 'player')}`} />
            : <Ring id="playfootball" label="On PlayFootball" value={null} sub="No players in a team yet" />}
        {!fees
          ? <Ring id="fees" label="Fees paid" value={null} sub="For the Treasurer to see" />
          : fees.charged_cents > 0
            ? <Ring id="fees" label="Fees paid" value={pct(fees.paid_cents, fees.charged_cents)} sub={`${money(fees.paid_cents)} of ${money(fees.charged_cents)}`} warn={(club.needs.owes?.oldest_days ?? 0) > 0} />
            : <Ring id="fees" label="Fees paid" value={null} sub="No fees charged yet" />}
        {!checks
          ? <Ring id="checks" label="Coaches’ checks" value={null} sub="For the club’s staff to see" />
          : checks.total > 0
            ? <Ring id="checks" label="Coaches’ checks" value={pct(checks.current, checks.total)} sub={`${checks.current} of ${checks.total} on file and current`} warn={checks.current < checks.total} />
            : <Ring id="checks" label="Coaches’ checks" value={null} sub="No coaches yet" />}
      </div>
    </Box>
  )
}

// ---------------------------------------------------------------- scoreboard
const suffix = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return s[(v - 20) % 10] ?? s[v] ?? s[0]
}

/** Where the club's teams stand: a place in the scoreboard's face, the team and its league, what is next. */
function Scoreboard({ competitions, tz }: { competitions: DeskCompetition[]; tz: string }) {
  return (
    <Box
      title="Scoreboard"
      label="Scoreboard"
      data-desk-competitions={competitions.length}
      action={<Link href="/competitions" className="tap text-sm font-semibold underline underline-offset-2">All competitions</Link>}
    >
      {competitions.length === 0 ? (
        <p className="mt-3 text-sm text-ink-3">None of your teams is in a league or a tournament yet.</p>
      ) : (
        <div className="mt-3">
          {competitions.map((c) => {
            const gala = c.type === 'gala_day'
            const when = c.next_at ? new Date(c.next_at).toLocaleDateString('en-AU', { timeZone: tz, weekday: 'long' }) : null
            const started = (c.played ?? 0) > 0
            const placed = !gala && c.place != null && started
            return (
              <Link
                key={`${c.competition_id}:${c.entry_id ?? 'gala'}`}
                href={`/competitions/${c.competition_id}?tab=ladder`}
                className="scorerow"
                data-desk-competition={c.competition_id}
                data-desk-competition-kind={gala ? 'gala' : 'table'}
              >
                <span className="score desk-place" data-desk-place>
                  {gala ? c.teams ?? 0 : placed ? <>{c.place}<small>{suffix(c.place!)}</small></> : '—'}
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold">
                    {gala ? `${(c.teams ?? 0) === 1 ? 'Team' : 'Teams'} in ${c.competition}` : [c.team_name, c.competition].filter(Boolean).join(' · ')}
                  </span>
                  <span className="block text-[0.8125rem] text-ink-3">
                    {gala
                      ? [when, c.draw_out ? 'Draw out' : 'Draw not out yet', c.followers != null ? `${c.followers} following` : null].filter(Boolean).join(' · ')
                      : [
                          c.division,
                          c.place == null ? 'No table for this division' : !started ? 'Not started' : c.gap === 0 ? 'Top of the table' : `${count(c.gap ?? 0, 'point')} off top`,
                          c.next_opponent ? `next v ${c.next_opponent}` : c.next_at ? null : started ? 'No game to come' : null,
                        ].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </Link>
            )
          })}
        </div>
      )}
    </Box>
  )
}

// -------------------------------------------------------------------- rain
type Rain = { venue_id: string; ground: string; date: string; day: string; chance: number; games: number }

/**
 * Rain likely (60% or more) on Saturday or Sunday at a ground with a game.
 *
 * Only a ground with a map pin can be asked about (Grounds → Map pin), and
 * the pin is the only thing sent: /api/weather rounds it to about a
 * kilometre and asks Open-Meteo, a free forecast with no key. No forecast,
 * no card.
 */
function useRain(club: DeskClub, data: DeskData): Rain[] {
  // The coming Saturday and Sunday (today, if it is one), in the club's time.
  const weekend = useMemo(() => {
    const [y, m, d] = club.today.split('-').map(Number)
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
    return [addDays(club.today, (6 - dow + 7) % 7), addDays(club.today, (7 - dow) % 7)]
  }, [club.today])

  // The games on those two days: a plain read under the events policy (the week's board stops at Sunday).
  type Game = { id: string; starts_at: string; venue: string | null; venue_id: string | null }
  const [games, setGames] = useState<Game[]>([])
  const pinned = data.grounds.some((g) => g.lat != null && g.lng != null)
  useEffect(() => {
    // No ground has a map pin, or the reader may not close one: nothing to ask about.
    if (!pinned || !club.may.coach) return
    let live = true
    createClient()
      .from('events')
      .select('id, starts_at, venue, venue_id')
      .eq('academy_id', club.academy_id)
      .in('type', ['match', 'tournament'])
      .is('cancelled_at', null)
      .is('private_to', null)
      .gte('starts_at', new Date().toISOString())
      .lt('starts_at', new Date(Date.now() + 8 * 864e5).toISOString())
      .order('starts_at')
      .limit(200)
      .then(({ data: rows }) => {
        if (live) setGames((rows as Game[] | null) ?? [])
      })
    return () => {
      live = false
    }
  }, [club.academy_id, club.may.coach, pinned, data.beat])

  const spots = useMemo(() => {
    const pins = data.grounds.filter((g) => g.lat != null && g.lng != null)
    const out = new Map<string, { venue_id: string; ground: string; lat: number; lng: number; date: string; games: number }>()
    for (const e of games) {
      const date = placeDate(e.starts_at, club.timezone)
      if (!weekend.includes(date)) continue
      // The ground by its id, or (a game typed with the ground's name) by that name.
      const pin = pins.find((g) => g.id === e.venue_id) ?? (e.venue_id ? undefined : pins.find((g) => (e.venue ?? '').toLowerCase().includes(g.name.toLowerCase())))
      if (!pin) continue
      const key = `${pin.id}:${date}`
      out.set(key, { venue_id: pin.id, ground: pin.name, lat: pin.lat!, lng: pin.lng!, date, games: (out.get(key)?.games ?? 0) + 1 })
    }
    return [...out.values()]
  }, [games, data.grounds, weekend, club.timezone])

  const [rain, setRain] = useState<Rain[]>([])
  const ask = spots.map((s) => `${s.venue_id}:${s.date}:${s.lat}:${s.lng}`).join('|')
  useEffect(() => {
    let live = true
    ;(async () => {
      const found: Rain[] = []
      const pins = new Map(spots.map((s) => [s.venue_id, s]))
      for (const pin of pins.values()) {
        const res = await fetch(`/api/weather?lat=${pin.lat}&lng=${pin.lng}&tz=${encodeURIComponent(club.timezone)}`).catch(() => null)
        const body = res?.ok ? ((await res.json().catch(() => null)) as { days?: { date: string; chance: number | null }[] } | null) : null
        for (const s of spots.filter((x) => x.venue_id === pin.venue_id)) {
          const chance = body?.days?.find((d) => d.date === s.date)?.chance
          if (typeof chance === 'number' && chance >= 60) {
            const [y, m, d] = s.date.split('-').map(Number)
            found.push({ venue_id: s.venue_id, ground: s.ground, date: s.date, day: new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-AU', { timeZone: 'UTC', weekday: 'long' }), chance: Math.round(chance), games: s.games })
          }
        }
      }
      if (live) setRain(found.sort((a, b) => b.chance - a.chance).slice(0, 2))
    })()
    return () => {
      live = false
    }
    // `ask` is the spots, by value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, club.timezone])
  return rain
}
