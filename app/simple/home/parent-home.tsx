'use client'

import { RpePrompt } from '@/components/load/effort'
import { LeaderboardLines } from '@/components/leaderboard'
import { MyDuties } from '@/components/team/officials'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { WhyOut } from '@/components/why-out'
import { invalidateScreen } from '@/lib/hooks/use-screen'
import { sendOrQueue, signedInHere } from '@/lib/offline/use-outbox'
import { plainRefusal } from '@/lib/offline/outbox'
import { count } from '@/lib/plural'
import { createClient } from '@/lib/supabase/client'
import { DivisionTable } from '@/app/admin/teams/[teamId]/division-table'
import { Block, LineLink, More, Quiet, whenLine } from './block'
import type { Kid, ParentCard, ParentData, Todo } from './types'

/**
 * A parent's lean Home (Joey's brief, Part 1.3): each child's next game or
 * training with Going / Out, then "To do" — only when something is owed or
 * needs signing. An adult player sees the same Home for themselves.
 *
 * Two children whose next session is the same one share its card, a row
 * each; the rest of the season is the Fixtures tab's.
 */
export function ParentHome({ data, academyId, tz }: { data: ParentData; academyId: string; tz: string }) {
  const cards = data.cards ?? []
  const todo = data.todo ?? []

  return (
    <>
      {cards.length === 0 ? (
        <Quiet id="next">Nothing coming up. <Link href="/calendar" className="tap underline underline-offset-2">Fixtures</Link></Quiet>
      ) : (
        <Block id="next" title="Coming up" action={<More href="/calendar">All</More>}>
          <div className="stack">
            {cards.map((c) => (
              <NextCard key={c.event.id + c.kids.map((k) => k.status ?? '-').join('')} card={c} academyId={academyId} tz={tz} />
            ))}
          </div>
        </Block>
      )}

      {todo.length > 0 && (
        <Block id="todo" title="To do" count={todo.length}>
          <div className="card overflow-hidden">
            {todo.map((t) => (
              <LineLink key={t.kind} href={t.href} title={todoTitle(t)} sub={todoSub(t)} data-home-todo={t.kind} />
            ))}
          </div>
        </Block>
      )}

      {/* hiro 33: one quiet question after a session — nothing unless the club added training load. */}
      <RpePrompt academyId={academyId} />

      <Tables academyId={academyId} />
      {/* hiro 21: the squad's leaderboard, only where the club lets its families see it. */}
      <LeaderboardLines academyId={academyId} />
      {/* hiro 24: a duty this adult is rostered for (concussion spotter) — nothing unless the club added official duties. */}
      <MyDuties academyId={academyId} />
    </>
  )
}

/**
 * The division table of each squad this family is in: one line that opens
 * (Joey, 2 Dec 2026: "one tap for a parent"). A parent has no squad page,
 * so the line is here. Nothing at all for a squad with no league file.
 */
function Tables({ academyId }: { academyId: string }) {
  const [teams, setTeams] = useState<string[]>([])
  useEffect(() => {
    let live = true
    ;(async () => {
      const supabase = createClient()
      const { data: claims } = await supabase.auth.getClaims()
      const me = claims?.claims?.sub
      if (!me) return
      const { data } = await supabase.from('team_members').select('team_id').eq('academy_id', academyId).eq('profile_id', me)
      if (live) setTeams([...new Set((data ?? []).map((r) => r.team_id))].slice(0, 6))
    })()
    return () => {
      live = false
    }
  }, [academyId])
  if (teams.length === 0) return null
  return (
    <div className="stack mt-5" data-home-tables>
      {teams.map((id) => (
        <DivisionTable key={id} teamId={id} fold />
      ))}
    </div>
  )
}

const todoTitle = (t: Todo) => (t.kind === 'fees' ? `Pay ${count(t.count, 'fee')}` : `Sign ${count(t.count, 'form')}`)
const todoSub = (t: Todo) => (t.kind === 'fees' ? t.detail : `For ${count(t.count, 'child', 'children')}`)

/**
 * One session, and the answer for each child on it.
 *
 * The write is Home's own (app/home.tsx): optimistic, through `sendOrQueue`
 * so a tap in a car park with no signal is kept and sent later, the person
 * asked of the phone (`signedInHere`), and "Out" asks why first because the
 * database wants a reason (0111). It is undone only when the answer was
 * actually refused, with a sentence.
 */
function NextCard({ card, academyId, tz }: { card: ParentCard; academyId: string; tz: string }) {
  const e = card.event
  const [kids, setKids] = useState<Kid[]>(card.kids)
  const [asking, setAsking] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function answer(playerId: string, status: 'yes' | 'no', note?: string) {
    if (status === 'no' && !note?.trim()) return setAsking(playerId)
    setAsking(null)
    setError(null)
    const before = kids
    setKids((prev) => prev.map((k) => (k.player_id === playerId ? { ...k, status, by_name: null } : k)))

    const me = await signedInHere()
    if (!me) {
      setKids(before)
      return setError('Not signed in.')
    }
    const outcome = await sendOrQueue({
      kind: 'upsert',
      table: 'event_rsvps',
      rows: [{ academy_id: academyId, event_id: e.id, profile_id: me, player_id: playerId, status, note: note?.trim() || null }],
      onConflict: 'event_id,profile_id,player_id',
    })
    if (outcome.status === 'refused') {
      setKids(before)
      return setError(plainRefusal(outcome.error))
    }
    // The next visit to Home asks again rather than painting the old answer.
    invalidateScreen('simple_home')
  }

  return (
    <article className="card p-3.5" data-home-event={e.id}>
      <Link href={`/calendar/${e.id}`} className="block">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className={`typechip ${e.type === 'training' ? '' : 'match'}`}>{e.type}</span>
          {e.team_name && <span className="badge">{e.team_name}</span>}
        </span>
        <span className="mt-1.5 block truncate font-semibold leading-snug">{e.title}</span>
        <span className="block truncate text-sm text-ink-2 tabular-nums">
          {whenLine(e.starts_at, tz)}
          {e.venue ? ` · ${e.venue}` : ''}
        </span>
      </Link>

      <div className="stack mt-3">
        {kids.map((k) => (
          <div key={k.player_id} data-home-kid={k.player_id}>
            <div className="kidrow">
              <span className="who w-[4.5rem] flex-none truncate">
                {k.name}
                {k.by_name && k.status && <span className="block truncate text-[0.6875rem] font-normal text-ink-3">{k.by_name} said</span>}
              </span>
              <div className="rsvp">
                {(['yes', 'no'] as const).map((v) => (
                  <button key={v} data-v={v} aria-pressed={k.status === v} onClick={() => void answer(k.player_id, v)} className="py-2.5">
                    {v === 'yes' ? 'Going' : 'Out'}
                  </button>
                ))}
              </div>
            </div>
            {asking === k.player_id && (
              <div className="mt-2">
                <WhyOut childName={k.name} onSave={(note) => void answer(k.player_id, 'no', note)} onCancel={() => setAsking(null)} />
              </div>
            )}
          </div>
        ))}
        {error && <p className="text-xs" style={{ color: 'var(--no)' }} role="alert">{error}</p>}
      </div>
    </article>
  )
}
