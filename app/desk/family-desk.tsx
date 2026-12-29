'use client'

import Link from 'next/link'
import { whenLine } from '@/app/simple/home/block'
import type { Kid, ParentCard, Todo } from '@/app/simple/home/types'
import type { DeskData } from '@/lib/desk/use-desk-data'
import { AnalysisProLine } from '@/components/analysis-pro-line'
import { count } from '@/lib/plural'
import { Band, Box, Chats, DeskSkeleton } from './desk-parts'
import { GoingOut } from './desk-rsvp'

/**
 * A family's desktop Home (design/dashboard-parent; the look brief, 22 Dec
 * 2026): a column per child with the next thing and Going / Out, then To do
 * and the latest chat.
 *
 * NOTHING here is asked for the desk: it is `simple_home` (the request a
 * parent's phone Home makes — `parent.cards`, `parent.todo`, `parent.idle`)
 * and `chat_screen` (the Chat tab's), laid out for a wide screen. So a
 * parent's desktop can never show a number their phone does not.
 *
 * `following`: followed teams live on the phone that followed them (no
 * account), so the panel is the door to /join/follow; rows are drawn when a
 * reader passes them. `analysisPro` is Agent 3's entitlement, read through
 * `analysis_pro_children` by the desk's Home: its own paywall line, only for
 * a child it is not on for, where it is on sale and nothing refuses it.
 */
export type FollowedTeam = { id: string; title: string; sub: string | null; score: string | null; href: string }
export type AnalysisProOffer = { child: string; href: string }

const names = (list: string[]) => (list.length <= 1 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`)
const first = (name: string) => name.trim().split(/\s+/)[0]
const todoTitle = (t: Todo) => (t.kind === 'fees' ? `Pay ${count(t.count, 'fee')}` : `Sign ${count(t.count, 'form')}`)
const todoSub = (t: Todo) => (t.kind === 'fees' ? t.detail : `For ${count(t.count, 'child', 'children')}`)

export function FamilyDesk({ data, following, analysisPro }: { data: DeskData; following?: FollowedTeam[]; analysisPro?: AnalysisProOffer | null }) {
  const home = data.home!
  const parent = home.parent
  if (!parent || !home.academy) return <DeskSkeleton />
  const tz = home.academy.timezone
  const cards = parent.cards ?? []
  const todo = parent.todo ?? []

  // A column per child: every card they are on, the first of them the next thing. In the order the phone lists them.
  const kids = new Map<string, { kid: Kid; cards: ParentCard[] }>()
  for (const c of cards) for (const k of c.kids) kids.set(k.player_id, { kid: kids.get(k.player_id)?.kid ?? k, cards: [...(kids.get(k.player_id)?.cards ?? []), c] })
  const columns = [...kids.values()]
  const idle = parent.idle ?? []
  const everyone = [...columns.map((c) => first(c.kid.name)), ...idle.map(first)]

  return (
    <div className="desk-home" data-desk-home="family" data-org={home.academy.id}>
      <Band plain tz={tz} headline={everyone.length > 0 ? `${names(everyone)} this week` : 'This week'} />

      {columns.length + idle.length === 0 ? (
        <p className="desk-pad text-sm text-ink-3">Nothing coming up. <Link href="/calendar" className="tap underline underline-offset-2">Fixtures</Link></p>
      ) : (
        <div className="desk-panels desk-panels-wide">
          {columns.map(({ kid, cards: mine }) => {
            const next = mine[0]
            const e = next.event
            const me = next.kids.find((k) => k.player_id === kid.player_id) ?? kid
            return (
              <Box key={kid.player_id} club label={first(kid.name)} title={first(kid.name)} action={e.team_name ? <span className="eyebrow">{e.team_name}</span> : undefined} data-desk-child={kid.player_id}>
                <Link href={`/calendar/${e.id}`} className="mt-3.5 block" data-desk-next={e.id}>
                  <span className="block text-[0.8125rem] text-ink-3 tabular-nums">{whenLine(e.starts_at, tz)}{e.venue ? ` · ${e.venue}` : ''}</span>
                  <span className="display desk-big mt-1.5 block">{e.title}</span>
                </Link>
                <div className="mt-4">
                  <GoingOut key={`${e.id}:${me.status ?? '-'}`} academyId={home.academy!.id} eventId={e.id} playerId={kid.player_id} name={first(kid.name)} status={me.status} />
                </div>
                {me.status == null
                  ? <p className="mt-3 text-[0.8125rem] font-semibold" style={{ color: 'var(--accent)' }} data-desk-unanswered>Not answered yet</p>
                  : me.by_name ? <p className="mt-3 text-[0.8125rem] text-ink-3">{me.by_name} said</p> : null}
                {mine.length > 1 && (
                  <div className="mt-3.5">
                    {mine.slice(1).map((c) => {
                      const k = c.kids.find((x) => x.player_id === kid.player_id)
                      return (
                        <Link key={c.event.id} href={`/calendar/${c.event.id}`} className="desk-line" data-desk-later={c.event.id}>
                          <span className="min-w-0 flex-1 truncate">{c.event.title} · <span className="tabular-nums">{whenLine(c.event.starts_at, tz)}</span></span>
                          <span className={k?.status ? 'flex-none font-semibold' : 'flex-none text-ink-3'}>{k?.status === 'yes' ? 'Going' : k?.status === 'no' ? 'Out' : k?.status === 'maybe' ? 'Maybe' : 'To answer'}</span>
                        </Link>
                      )
                    })}
                  </div>
                )}
              </Box>
            )
          })}
          {idle.map((name) => (
            <Box key={name} club label={first(name)} title={first(name)} data-desk-child-idle>
              <p className="mt-3.5 text-sm text-ink-3">Nothing coming up. <Link href="/calendar" className="tap underline underline-offset-2">Fixtures</Link></p>
            </Box>
          ))}
        </div>
      )}

      <div className="desk-panels">
        <Box title="To do" label="To do" data-desk-needs={todo.length}>
          {todo.length === 0 ? (
            <p className="mt-3 text-sm text-ink-3" data-desk-needs-none>Nothing right now.</p>
          ) : (
            <div className="mt-2.5">
              {todo.map((t) => (
                <div key={t.kind} className="desk-line" data-desk-todo={t.kind}>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{todoTitle(t)}</span>
                    {todoSub(t) && <span className="block text-[0.8125rem] text-ink-3">{todoSub(t)}</span>}
                  </span>
                  <Link href={t.href} className="desk-go" data-desk-do={t.kind}>{t.kind === 'fees' ? 'Pay' : 'Sign'}</Link>
                </div>
              ))}
            </div>
          )}
        </Box>

        <Chats channels={data.chat?.channels} title="Latest chat" />

        {/* Following: the teams a family follows are kept on the phone that followed them (no account
            needed), so there is no list to read here — the panel is the door to following one, and the
            followed rows appear when a reader for them is passed. */}
        <Box title="Following" label="Following" data-desk-following={following?.length ?? 0} action={<Link href="/join/follow" className="tap text-sm font-semibold underline underline-offset-2" data-desk-follow>Follow a team</Link>}>
          <div className="mt-2.5">
            {(following ?? []).map((f) => (
              <Link key={f.id} href={f.href} className="desk-line">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{f.title}</span>
                  {f.sub && <span className="block truncate text-[0.8125rem] text-ink-3">{f.sub}</span>}
                </span>
                {f.score && <span className="score flex-none text-2xl">{f.score}</span>}
              </Link>
            ))}
            {(following?.length ?? 0) === 0 && !analysisPro && <p className="text-sm text-ink-3">Another club’s team, a cousin’s, a rival’s: its games and scores, no account needed.</p>}
            {/* Agent 3's paywall line: one calm line and Upgrade, only when the entitlement says so. */}
            {analysisPro && (
              <div className="pt-1" data-desk-analysis-pro>
                <AnalysisProLine name={analysisPro.child} what="Minutes, stats and the full highlights reel" href={analysisPro.href} />
              </div>
            )}
          </div>
        </Box>
      </div>
    </div>
  )
}
