'use client'

import Link from 'next/link'
import { whenLine } from '@/app/simple/home/block'
import type { Squad } from '@/app/simple/home/types'
import { askDesk } from '@/components/desk/desk-chrome'
import type { DeskData } from '@/lib/desk/use-desk-data'
import { count } from '@/lib/plural'
import { Band, Box, Chats, DeskSkeleton, Do, Look, Need, NeedsBox, Ring, headline } from './desk-parts'

/**
 * A coach's desktop Home (the look brief, 22 Dec 2026: "coaches on desktop
 * are club staff for their teams"): the club's page, cut to their squads.
 *
 * It is the coach's phone Home laid out wide — `simple_home`'s `coach.squads`
 * (each squad's next game or session and who has answered) and the Chat
 * tab's list — so there is no number here a coach's phone does not show.
 * `desk_club` is not asked: it answers only the people who run the club.
 * To do is who has not answered for each squad's next thing, with the same
 * Nudge the club's page has (`nudge_non_responders`, the database's rule on
 * who may); the rings are each squad's answers, never a club-wide figure.
 */
export function CoachDesk({ data }: { data: DeskData }) {
  const home = data.home!
  if (!home.coach || !home.academy) return <DeskSkeleton />
  const tz = home.academy.timezone
  const squads = home.coach.squads ?? []
  const next = squads.filter((s): s is Squad & { event: NonNullable<Squad['event']> } => Boolean(s.event))
  const tally = (s: (typeof next)[number]) => {
    const r = s.event.roster ?? []
    return { going: r.filter((p) => p.status === 'yes').length, out: r.filter((p) => p.status === 'no').length, none: r.filter((p) => p.status == null).length, all: r.length }
  }
  // A squad's next thing is still to come by definition (`simple_home` hands over the NEXT one).
  const waiting = next.filter((s) => tally(s).none > 0)
  const sessions = next.filter((s) => s.event.type === 'training').length
  const games = next.length - sessions

  return (
    <div className="desk-home" data-desk-home="coach" data-org={home.academy.id}>
      <Band tz={tz} headline={headline([[waiting.length, 'job', 'jobs'], [sessions, 'session', 'sessions'], [games, 'game', 'games']])} data-desk-needs-line={waiting.length}>
        <div className="matchday-days desk-week" role="group" aria-label="Your squads" data-desk-squads={squads.length}>
          {squads.map((s) => {
            const t = s.event ? tally(s as (typeof next)[number]) : null
            return (
              <div key={s.team_id} className="matchday-day" data-desk-squad={s.team_id}>
                <div className="display desk-day-name">{s.team_name}</div>
                {s.event ? (
                  <Link href={`/calendar/${s.event.id}`} className="matchday-ev" data-kind={s.event.type === 'training' ? 'training' : 'game'} data-desk-chip={s.event.id}>
                    <span className="block truncate font-semibold">{s.event.title}</span>
                    <span className="block tabular-nums">{whenLine(s.event.starts_at, tz)}</span>
                    {s.event.venue && <span className="line-clamp-2">{s.event.venue}</span>}
                    {t && t.all > 0 && <span className="block tabular-nums" data-desk-chip-in>{t.going}/{t.all} in</span>}
                  </Link>
                ) : (
                  <div className="mt-2 text-xs" style={{ opacity: 0.65 }}>Nothing coming up</div>
                )}
              </div>
            )
          })}
        </div>
      </Band>

      <div className="desk-panels">
        <NeedsBox empty={waiting.length === 0}>
          {waiting.map((s) => {
            const t = tally(s)
            return (
              <Need key={s.team_id} id={`nudge:${s.event.id}`} title={`${t.none} ${t.none === 1 ? 'hasn’t' : 'haven’t'} answered for ${s.event.title}`} sub={[s.team_name, whenLine(s.event.starts_at, tz), s.event.venue].filter(Boolean).join(' · ')}>
                <Do
                  onClick={() => askDesk({ kind: 'nudge', event: s.event.id, confirm: `Send a nudge to the ${t.none === 1 ? 'family' : `${t.none} families`} who haven’t answered for ${s.event.title}? Nobody is nudged twice in a day.` })}
                  data-desk-do="nudge"
                  data-desk-event={s.event.id}
                >
                  Nudge them
                </Do>
                <Look href={`/calendar/${s.event.id}`}>Open</Look>
              </Need>
            )
          })}
        </NeedsBox>

        <Box title="Who’s coming" label="Who’s coming" data-desk-pulse>
          {next.length === 0 ? (
            <p className="mt-3 text-sm text-ink-3">Nothing coming up for your squads.</p>
          ) : (
            <div className="desk-rings">
              {next.slice(0, 4).map((s) => {
                const t = tally(s)
                return t.all > 0
                  ? <Ring key={s.team_id} id={s.team_id} label={s.team_name} value={Math.round(((t.all - t.none) / t.all) * 100)} sub={`${t.going} going · ${t.out} out · ${t.none} not answered`} />
                  : <Ring key={s.team_id} id={s.team_id} label={s.team_name} value={null} sub="No players in the squad yet" />
              })}
            </div>
          )}
        </Box>

        <Box title="Scoreboard" label="Scoreboard" data-desk-scoreboard={squads.length} action={<Link href="/teams" className="tap text-sm font-semibold underline underline-offset-2">My teams</Link>}>
          {squads.length === 0 ? (
            <p className="mt-3 text-sm text-ink-3">You are not coaching a squad yet.</p>
          ) : (
            <div className="mt-3">
              {squads.map((s) => {
                const t = s.event ? tally(s as (typeof next)[number]) : null
                return (
                  <Link key={s.team_id} href={s.event ? `/calendar/${s.event.id}` : `/admin/teams/${s.team_id}`} className="scorerow">
                    <span className="score desk-place">{t ? t.going : '—'}</span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{s.team_name}{t ? ` · ${count(t.going, 'player')} going` : ''}</span>
                      <span className="block truncate text-[0.8125rem] text-ink-3">{s.event ? `${s.event.title} · ${whenLine(s.event.starts_at, tz)}` : 'Nothing coming up'}</span>
                    </span>
                  </Link>
                )
              })}
            </div>
          )}
        </Box>

        <Chats channels={data.chat?.channels} title="Latest chat" />
      </div>
    </div>
  )
}
