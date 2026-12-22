'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { askDesk } from '@/components/desk/desk-chrome'
import type { DeskClub, DeskCompetition, DeskEvent } from '@/lib/desk/types'
import type { DeskKind } from '@/lib/desk/use-desk'
import { eventName, nudgeable, useDeskData, type DeskData } from '@/lib/desk/use-desk-data'
import { useReconcileOrg } from '@/lib/org'
import { createClient } from '@/lib/supabase/client'
import { money } from '@/lib/money'
import { count } from '@/lib/plural'
import { gameDayShort, kickOff, placeDate } from '@/lib/time'
import { Box, Chats, DeskSkeleton, Do, Greeting, Look, Need, NeedsBox } from './desk-parts'
import { LeagueDesk } from './league-desk'

/**
 * "This week": the Club desk's Home (Joey's brief, 20 Dec 2026).
 *
 * What the lean Home says in three blocks on a phone, laid out for a desk:
 * the week as a seven-day board, the club's pulse in four bars, where its
 * teams play, and — down the right — what needs the person, each with its
 * button in place. Drawn only on a screen 1024px and wider for somebody who
 * runs the club (app/home.tsx decides; a phone never loads this file).
 *
 * Every number is the database's (`desk_club`, 0338, read under the caller's
 * own policies). Where there is nothing to measure the bar shows a dash and
 * says why — a number is never made up.
 */
export default function DeskHome({ kind }: { kind: DeskKind }) {
  const data = useDeskData(kind)
  useReconcileOrg(data.home?.academy?.id)

  // Signed in and a member of nothing: the same door the lean Home shows.
  useEffect(() => {
    if (data.home && !data.home.academy) window.location.replace('/start')
  }, [data.home])

  if (!data.home?.academy) return <DeskSkeleton />
  if (kind === 'league') return <LeagueDesk data={data} />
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
  const needs = (waiting > 0 ? 1 : 0) + (owes ? 1 : 0) + nudges.length + (results ? 1 : 0)

  // Who is waiting, in a few words: the programs and teams they are waiting on.
  const waitingOn = [...new Set([...(owner?.waiting?.rows ?? []).map((r) => r.detail), ...(club.needs.approvable ?? []).map((r) => r.detail)].filter(Boolean))].slice(0, 3).join(', ')

  return (
    <div className="desk-home" data-desk-home="club" data-org={club.academy_id}>
      <div className="desk-main">
        <Greeting name={home.me?.name} tz={tz} needs={needs} ready />
        {/* A hat that is not shown the squads' calendar (a Treasurer, a Registrar) is not told "Nothing on". */}
        {(club.may.staff || club.may.coach || club.week.length > 0) && <WeekBoard club={club} />}
        <Pulse club={club} />
        {(club.may.staff || club.may.coach || club.competitions.length > 0) && <WhereTeamsPlay competitions={club.competitions} tz={tz} />}
      </div>

      <aside className="desk-aside" aria-label="Needs you">
        <NeedsBox empty={needs === 0}>
          {waiting > 0 && (
            <Need id="registrations" title={`${count(waiting, 'family', 'families')} waiting to join`} sub={waitingOn}>
              {approvable > 0 && <Do onClick={() => askDesk({ kind: 'approve_all' })} data-desk-do="approve">Approve all {approvable}</Do>}
              <Look href="/admin/requests" data-desk-look="registrations">Review</Look>
            </Need>
          )}
          {owes && (
            <Need id="owes" title={`${count(owes.children, 'child', 'children')} ${owes.children === 1 ? 'owes' : 'owe'} ${money(owes.cents)}`} sub={owes.oldest_days > 0 ? `Oldest ${count(owes.oldest_days, 'day')} overdue` : 'Nothing overdue yet'}>
              <Do onClick={() => askDesk({ kind: 'remind_owing' })} data-desk-do="remind">Send a reminder</Do>
              <Look href="/admin/payments?do=owes" data-desk-look="owes">See who</Look>
            </Need>
          )}
          {nudges.map((e) => (
            <Need
              key={e.id}
              id={`nudge:${e.id}`}
              title={`${eventName(e)}${placeDate(e.starts_at, tz) === club.today ? ' today' : ''}: ${e.missing} ${e.missing === 1 ? 'hasn’t' : 'haven’t'} answered`}
              sub={[placeDate(e.starts_at, tz) === club.today ? null : gameDayShort(e.starts_at, tz), kickOff(e.starts_at, tz), e.venue].filter(Boolean).join(' · ')}
            >
              <Do
                onClick={() => askDesk({ kind: 'nudge', event: e.id, confirm: `Send a nudge to the ${e.missing === 1 ? 'family' : `${e.missing} families`} who haven’t answered for ${eventName(e)}? Nobody is nudged twice in a day.` })}
                data-desk-do="nudge"
                data-desk-event={e.id}
              >
                Nudge the {e.missing}
              </Do>
              <Look href={`/calendar/${e.id}`}>Open</Look>
            </Need>
          ))}
          {results && (
            <Need id="results" title={`${count(results.count, 'result')} to enter`} sub={results.games.map((g) => g.title).slice(0, 2).join(', ')}>
              <Link href={`/calendar/${results.games[0].id}`} className="min-w-fit whitespace-nowrap rounded-full px-3.5 py-2 text-[0.8125rem] font-semibold" style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }} data-desk-do="results">
                Enter results
              </Link>
            </Need>
          )}
        </NeedsBox>

        {rain.map((r) => (
          <section key={`${r.venue_id}:${r.date}`} className="desk-box" aria-label="Rain on the way" data-desk-rain={r.chance} data-desk-rain-ground={r.venue_id}>
            <div className="eyebrow">Rain on the way</div>
            <div className="mt-2 font-semibold">{r.day} {r.chance}% chance at {r.ground}</div>
            <p className="mt-1 text-[0.8125rem] text-ink-3">Call it off and every family, coach and the league are told at once.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => askDesk({ kind: 'close_ground', venue: r.venue_id, ground: r.ground, date: r.date, confirm: `Close ${r.ground} on ${r.day}? ${count(r.games, 'game')} and anything else still to come there that day ${r.games === 1 ? 'is' : 'are'} called off, and every family and coach is told at once.` })}
                className="min-w-fit rounded-full border px-3.5 py-2 text-[0.8125rem] font-semibold"
                style={{ borderColor: 'var(--line)', color: 'var(--brand-text)' }}
                data-desk-do="close"
              >
                Close the ground
              </button>
            </div>
          </section>
        ))}

        <Chats channels={data.chat?.channels} title="Club chat" />
      </aside>
    </div>
  )
}

// ------------------------------------------------------------ the week board
const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const addDays = (date: string, n: number) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}
const kindOf = (e: DeskEvent) => (e.type === 'match' || e.type === 'tournament' ? 'game' : e.type === 'training' ? 'training' : 'event')

/** Monday to Sunday, today outlined, every training, game and event a chip that opens it. */
function WeekBoard({ club }: { club: DeskClub }) {
  const tz = club.timezone
  const days = DAY.map((label, i) => {
    const date = addDays(club.monday, i)
    return { label, date, events: club.week.filter((e) => placeDate(e.starts_at, tz) === date) }
  })
  return (
    <Box
      title="This week"
      label="This week"
      data-desk-week
      action={
        <div className="flex flex-wrap gap-3.5 text-[0.8125rem] text-ink-3" aria-hidden>
          <span><i className="desk-chip desk-chip-game desk-key" /> Games</span>
          <span><i className="desk-chip desk-chip-training desk-key" /> Training</span>
          <span><i className="desk-chip desk-chip-event desk-key" /> Events</span>
        </div>
      }
    >
      <div className="desk-week mt-4">
        {days.map((d) => {
          const today = d.date === club.today
          return (
            <div key={d.date} className={today ? 'desk-day desk-today' : 'desk-day'} data-desk-day={d.date} data-desk-today={today ? '' : undefined}>
              <div className="eyebrow" style={today ? { color: 'var(--brand-text)' } : undefined}>{today ? 'Today' : `${d.label} ${Number(d.date.slice(8))}`}</div>
              {d.events.length === 0 ? (
                <div className="mt-2 text-xs text-ink-3">Nothing on</div>
              ) : (
                d.events.map((e) => (
                  <Link
                    key={e.id}
                    href={`/calendar/${e.id}`}
                    className={`desk-chip desk-chip-${kindOf(e)}${e.called_off ? ' desk-chip-off' : ''}`}
                    data-desk-chip={e.id}
                    data-desk-chip-kind={kindOf(e)}
                  >
                    <span className="block truncate font-semibold">{e.team_name ?? e.title}</span>
                    <span className="block tabular-nums">{kickOff(e.starts_at, tz)}</span>
                    {e.team_name && e.type !== 'training' && <span className="line-clamp-2">{e.title}</span>}
                    {e.called_off ? (
                      <span className="block">Called off</span>
                    ) : (
                      <>
                        {e.venue && <span className="line-clamp-2">{e.venue}</span>}
                        {e.expected != null && e.expected > 0 && <span className="block font-semibold tabular-nums" data-desk-chip-in>{e.going ?? 0}/{e.expected} in</span>}
                      </>
                    )}
                  </Link>
                ))
              )}
            </div>
          )
        })}
      </div>
    </Box>
  )
}

// ------------------------------------------------------------------ the pulse
type Bar = { key: string; label: string; value: number | null; of?: string; why?: string; warn?: boolean }

/** Four bars. A bar with nothing to measure is a dash and a few words — never a made-up number. */
function Pulse({ club }: { club: DeskClub }) {
  const pct = (a: number, b: number) => Math.round((a / b) * 100)
  // Answered this week: every child expected at every game and session Monday to Sunday.
  const sunday = addDays(club.monday, 6)
  const asked = club.week.filter((e) => !e.called_off && e.expected != null && e.expected > 0 && placeDate(e.starts_at, club.timezone) <= sunday)
  const expected = asked.reduce((n, e) => n + (e.expected ?? 0), 0)
  const answered = asked.reduce((n, e) => n + Math.min(e.answered ?? 0, e.expected ?? 0), 0)
  const pf = club.pulse.playfootball
  const fees = club.pulse.fees
  const checks = club.pulse.checks

  const bars: Bar[] = [
    !club.may.coach
      ? { key: 'answered', label: 'Answered this week', value: null, why: 'For the coaches to see' }
      : expected > 0
        ? { key: 'answered', label: 'Answered this week', value: pct(answered, expected), of: `${answered} of ${expected} answers` }
        : { key: 'answered', label: 'Answered this week', value: null, why: 'Nothing to answer this week' },
    !club.pulse.requires_playfootball
      ? { key: 'playfootball', label: 'On PlayFootball', value: null, why: 'Not required' }
      : pf && pf.total > 0
        ? { key: 'playfootball', label: 'On PlayFootball', value: pct(pf.registered, pf.total), of: `${pf.registered} of ${count(pf.total, 'player')}` }
        : { key: 'playfootball', label: 'On PlayFootball', value: null, why: 'No players in a team yet' },
    !fees
      ? { key: 'fees', label: 'Fees paid', value: null, why: 'For the Treasurer to see' }
      : fees.charged_cents > 0
        ? { key: 'fees', label: 'Fees paid', value: pct(fees.paid_cents, fees.charged_cents), of: `${money(fees.paid_cents)} of ${money(fees.charged_cents)}`, warn: (club.needs.owes?.oldest_days ?? 0) > 0 }
        : { key: 'fees', label: 'Fees paid', value: null, why: 'No fees charged yet' },
    !checks
      ? { key: 'checks', label: 'Coaches’ checks current', value: null, why: 'For the club’s staff to see' }
      : checks.total > 0
        ? { key: 'checks', label: 'Coaches’ checks current', value: pct(checks.current, checks.total), of: `${checks.current} of ${checks.total} on file and current`, warn: checks.current < checks.total }
        : { key: 'checks', label: 'Coaches’ checks current', value: null, why: 'No coaches yet' },
  ]

  return (
    <Box title="Club pulse" label="Club pulse" data-desk-pulse>
      <div className="desk-pulse mt-4">
        {bars.map((b) => (
          <div key={b.key} data-desk-bar={b.key} data-desk-bar-value={b.value ?? 'none'}>
            <div className="flex justify-between gap-2 text-sm">
              <span>{b.label}</span>
              <b className="tabular-nums">{b.value == null ? '—' : `${b.value}%`}</b>
            </div>
            <div className="desk-bar" role="img" aria-label={b.value == null ? `${b.label}: ${b.why}` : `${b.label}: ${b.value}%`}>
              {b.value != null && <i style={{ width: `${b.value}%`, background: b.warn ? 'var(--accent)' : 'var(--brand-text)' }} />}
            </div>
            <div className="mt-1.5 text-xs text-ink-3">{b.value == null ? b.why : b.of}</div>
          </div>
        ))}
      </div>
    </Box>
  )
}

// ----------------------------------------------------- where the teams play
const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`
}

function WhereTeamsPlay({ competitions, tz }: { competitions: DeskCompetition[]; tz: string }) {
  return (
    <Box
      title="Where your teams play"
      label="Your competitions"
      data-desk-competitions={competitions.length}
      action={<Link href="/competitions" className="text-sm font-semibold underline underline-offset-2">All competitions</Link>}
    >
      {competitions.length === 0 ? (
        <p className="mt-3 text-sm text-ink-3">None of your teams is in a league or a tournament yet.</p>
      ) : (
        <div className="desk-cards mt-4">
          {competitions.map((c) => {
            const gala = c.type === 'gala_day'
            const when = c.next_at ? new Date(c.next_at).toLocaleDateString('en-AU', { timeZone: tz, weekday: 'long' }) : null
            const started = (c.played ?? 0) > 0
            return (
              <Link
                key={`${c.competition_id}:${c.entry_id ?? 'gala'}`}
                href={`/competitions/${c.competition_id}?tab=ladder`}
                className="desk-card"
                data-desk-competition={c.competition_id}
                data-desk-competition-kind={gala ? 'gala' : 'table'}
              >
                <span className="eyebrow block truncate">{gala ? [when, 'gala day'].filter(Boolean).join(' · ') : [c.competition, c.round].filter(Boolean).join(' · ')}</span>
                <span className="mt-2 block truncate font-semibold">{gala ? c.competition : [c.team_name, c.division].filter(Boolean).join(' · ')}</span>
                <span className="desk-h mt-1.5 block text-[2.5rem]" style={{ textTransform: 'none' }} data-desk-place>
                  {gala ? count(c.teams ?? 0, 'team') : c.place == null ? '—' : started ? ordinal(c.place) : 'Not started'}
                </span>
                <span className="block text-[0.8125rem] text-ink-3">
                  {gala
                    ? [c.draw_out ? 'Draw out' : 'Draw not out yet', c.followers != null ? `${c.followers} following` : null].filter(Boolean).join(' · ')
                    : [
                        c.place == null ? 'No table for this division' : !started ? null : c.gap === 0 ? 'Top of the table' : `${count(c.gap ?? 0, 'point')} off top`,
                        c.next_opponent ? `next v ${c.next_opponent}` : c.next_at ? null : started ? 'No game to come' : null,
                      ].filter(Boolean).join(' · ') || 'No games played yet'}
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
