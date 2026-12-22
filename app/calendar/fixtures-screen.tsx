'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { WhenOn } from '@/components/when-on'
import { useSearchParams } from 'next/navigation'
import { CalendarList, type UpcomingEvent } from './calendar-list'
import { NewSessions } from './new-sessions'
import { useDo } from '@/lib/desk/do'
import { CallOffDay } from './call-off-day'
import { DrawFilters, applyDrawFilter, type DrawFilter } from './draw-filters'
import { AcademyTable } from './academy-table'
import { PastSeasons } from './past-seasons'
import { Matchdays } from './matchdays'
import { ShareDraw } from './share-draw'
import { ShareCard } from '@/components/share-card'
import { AppBar, Screen } from '@/components/app-shell'
import { ScreenSkeleton } from '@/components/screen-skeleton'
import { useScreen } from '@/lib/hooks/use-screen'
import { useOrg } from '@/lib/org'
import { useLeagueGames } from '@/lib/hooks/use-league-games'
import { LeagueFixtures } from './league-fixtures'
import { useSimple } from '@/lib/simple'
import { useFeatures } from '@/lib/features'
import { useLeanRole } from '@/lib/lean'
import { createClient } from '@/lib/supabase/client'
import { PlaysInStrip } from '@/app/teams/plays-in'
import { ComingEvents } from '@/components/events/coming-events'

type Data = {
  academy: { id: string; name: string; slug: string } | null
  is_staff: boolean
  teams: { id: string; name: string }[]
  events: UpcomingEvent[]
}

export function FixturesScreen() {
  const org = useOrg()
  const { data, failed } = useScreen<Data>('fixtures_screen', { p_days: 60, p_academy: org })
  const [adding, setAdding] = useState(false)
  const [callingOff, setCallingOff] = useState(false)
  // The Club desk opens these two in place: /calendar?do=training and ?do=call-off (staff only, as the buttons are).
  useDo('training', () => setAdding(true), Boolean(data?.is_staff))
  useDo('call-off', () => setCallingOff(true), Boolean(data?.is_staff))
  // The lean app (the simplicity rebuild, 30 Nov 2026): Fixtures is what is
  // coming up and nothing else — no second tab, no club-wide results, one
  // row of chips, and the next dozen games with "Show more" under them.
  const simple = useSimple()
  const { on } = useFeatures(org)
  const LEAN_FIRST = 12
  const [more, setMore] = useState(false)
  const lean = useLeanRole()
  const [scope, setScope] = useState<'mine' | 'club'>('mine')
  const [myTeams, setMyTeams] = useState<Set<string>>(new Set())
  const isCoach = simple && lean.role === 'coach'
  useEffect(() => {
    if (!isCoach) return
    let live = true
    ;(async () => {
      const supabase = createClient()
      const { data: claims } = await supabase.auth.getClaims()
      const me = claims?.claims?.sub
      if (!me) return
      const { data: rows } = await supabase.from('team_members').select('role, teams(name)').eq('profile_id', me)
      const names = ((rows ?? []) as unknown as { role: string; teams: { name: string } | { name: string }[] | null }[])
        .filter((r) => r.role !== 'parent' && r.role !== 'player')
        .map((r) => (Array.isArray(r.teams) ? r.teams[0]?.name : r.teams?.name))
        .filter((n): n is string => Boolean(n))
      if (live) setMyTeams(new Set(names))
    })()
    return () => {
      live = false
    }
  }, [isCoach])
  // Not remembered between visits. A fixtures screen that opens already
  // narrowed is a fixtures screen with somebody's game missing from it, and
  // the person who would notice last is the one who set the filter weeks ago.
  // A squad can arrive in the URL, which is how a search result for "U10"
  // lands somebody on the games rather than on a staff screen they cannot
  // open. Read once, as the starting filter — not kept in sync, because
  // after that the chips are what the person is driving.
  const params = useSearchParams()
  const [filter, setFilter] = useState<DrawFilter>({
    day: null,
    team: params.get('squad'),
    what: null,
  })
  // Upcoming | Matchdays: what is coming, and what has been played — the
  // score, the scorers, the video. ?view=matchdays opens the second.
  const [view, setView] = useState<'upcoming' | 'matchdays'>(params.get('view') === 'matchdays' ? 'matchdays' : 'upcoming')
  // 0279: a past season picked on the chips shows that season's games and the squads' history, read-only.
  const [pastSeason, setPastSeason] = useState<string | null>(null)

  // Screen is the scroll container, so everything sticky inside it sticks to
  // the SAME top. The filter bar and the day headings both did, and the day
  // heading sat invisibly behind the filter bar — a draw with no dates on it.
  // So the bar is measured and the headings stick below it. Measured rather
  // than hardcoded because the bar is one row for a single-squad club and two
  // for everybody else, and it changes height when the squad row appears.
  const barRef = useRef<HTMLDivElement>(null)
  const [barHeight, setBarHeight] = useState(0)
  useEffect(() => {
    const el = barRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setBarHeight(el.offsetHeight))
    ro.observe(el)
    setBarHeight(el.offsetHeight)
    return () => ro.disconnect()
  }, [data])

  // A league's games are not its own events (0298): the people who run one
  // get the league's draw, every division. Anyone else in a league — and
  // every club — gets the screen below, as before.
  const league = useLeagueGames(data?.academy?.id)

  if (failed) {
    return (
      <div className="mx-auto grid min-h-dvh w-full max-w-md place-items-center p-6">
        <p className="text-center text-sm text-ink-2">Couldn&apos;t load your fixtures.</p>
      </div>
    )
  }
  if (!data?.academy || league.state === 'loading') return <ScreenSkeleton />
  if (league.state === 'ready') return <LeagueFixtures data={league.data} onChanged={league.refresh} />

  const everything = data.events ?? []
  // The lean app, for a coach: their own squads' games first; the whole
  // club's is one chip away. (A parent's list is already their children's,
  // and an owner's is the club.)
  const mineOnly = simple && lean.role === 'coach' && scope === 'mine' && myTeams.size > 0 && everything.some((e) => e.team_name && myTeams.has(e.team_name))
  const all = mineOnly ? everything.filter((e) => e.team_name && myTeams.has(e.team_name)) : everything
  const shown = applyDrawFilter(all, filter)
  const narrowed = shown.length !== all.length

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
      <AppBar
        title="Fixtures"
        meta={
          simple
            ? undefined
            : narrowed
              ? `${shown.length} of ${all.length} · next 60 days`
              : `${data.academy.name} · next 60 days`
        }
        action={
          data.is_staff && (
            <button
              onClick={() => setAdding(true)}
              className="grid h-9 w-9 flex-none place-items-center rounded-[10px] text-xl"
              style={{ background: 'color-mix(in srgb, var(--bar-ink) 16%, transparent)', color: 'var(--bar-ink)' }}
              aria-label="Add weekly training"
            >
              ＋
            </button>
          )
        }
      />
      <Screen>
        {!simple && (
        <div className="flex gap-1 px-4 pb-2 pt-3" role="tablist" data-fixtures-tabs>
          {(['upcoming', 'matchdays'] as const).map((v) => (
            <button
              key={v}
              role="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
              className="flex-1 rounded-xl px-3 py-2 text-sm font-semibold"
              style={view === v ? { background: 'var(--surface-2)', color: 'var(--ink)' } : { color: 'var(--ink-3)' }}
              data-fixtures-tab={v}
            >
              {v === 'upcoming' ? 'Upcoming' : 'Matchdays'}
            </button>
          ))}
        </div>
        )}

        {view === 'matchdays' && !simple ? (
          <Matchdays academyId={data.academy.id} />
        ) : (
          <>
        {/*
          FOLDED AWAY, because these five controls were the first screen of
          this page. A coach opening Fixtures is looking for a fixture — the
          tools for putting them in, taking a day off and posting them are
          things they came here to do SECOND, if at all, and on a phone they
          occupied the whole of the first view before a single game appeared.

          Closed by default and one tap to open. Not hidden in a menu: a
          coach who has never found "Call off a day" cannot call off a day,
          and it is the one in here that is urgent.
        */}
        {data.is_staff && (
          <details className="border-b" style={{ borderColor: 'var(--line-2)' }}>
            <summary
              className="cursor-pointer px-4 py-2.5 text-sm font-semibold"
              style={{ color: 'var(--brand-text)' }}
            >
              {simple ? 'Add or call off' : 'Add, share or call off'}
            </summary>

            <div className="px-4 pb-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <button
                  onClick={() => setAdding(true)}
                  className="text-sm underline underline-offset-4"
                  style={{ color: 'var(--brand-text)' }}
                >
                  Add weekly training
                </button>
                {on('imports') && (
                <Link
                  href="/admin/import"
                  className="text-sm underline underline-offset-4"
                  style={{ color: 'var(--brand-text)' }}
                >
                  Import a draw
                </Link>
                )}
                <WhenOn feature="scan">
                  <Link
                    href="/scan"
                    className="text-sm underline underline-offset-4"
                    style={{ color: 'var(--brand-text)' }}
                  >
                    From a screenshot
                  </Link>
                </WhenOn>
                {/* 0561: hosting an event lives where adding a session does. */}
                <Link
                  href="/calendar/events/new"
                  className="text-sm underline underline-offset-4"
                  style={{ color: 'var(--brand-text)' }}
                  data-host-event
                >
                  Host an event
                </Link>
                {/* Wet weather does not arrive one fixture at a time. */}
                <button
                  onClick={() => setCallingOff(true)}
                  className="text-sm underline underline-offset-4"
                  style={{ color: 'var(--no)' }}
                >
                  Call off a day
                </button>
              </div>

              <ShareDraw slug={data.academy.slug} />

              {/* The Friday post. A link is for people who already follow
                  the club; a picture is how a club reaches the ones who do
                  not. */}
              {!simple && (
              <ShareCard
                endpoint={`/api/share/weekend?academy=${data.academy.id}`}
                label="Make this weekend's card"
                filename="weekend"
              />
              )}
            </div>
          </details>
        )}

        {/* 0279: this season, or one that has finished — kept in full. */}
        {on('past_seasons') && <PastSeasons academyId={data.academy.id} onSeason={setPastSeason} />}

        {/* X-07: every squad's season, folded, above the draw. */}
        {!pastSeason && !simple && <AcademyTable academyId={data.academy.id} />}

        {/* hiro item 1: what these teams play in, one tap to each table. Nothing until the club adds it. */}
        {/* Hosted events (0562): a few lines above the games, and nothing at all for a club with none. */}
        {!pastSeason && <ComingEvents academyId={data.academy.id} where="fixtures" />}
        {!pastSeason && <PlaysInStrip orgId={data.academy.id} only={mineOnly ? myTeams : null} />}

        {isCoach && myTeams.size > 0 && (
          <div className="flex gap-2 px-4 pb-1 pt-3" role="tablist" aria-label="Whose fixtures" data-fixtures-scope>
            {(['mine', 'club'] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={scope === v}
                onClick={() => { setScope(v); setMore(false); setFilter({ day: null, team: null, what: null }) }}
                className="flex-none rounded-full border px-3 py-1.5 text-sm font-semibold"
                style={scope === v ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : { borderColor: 'var(--line)', color: 'var(--ink-2)' }}
              >
                {v === 'mine' ? (myTeams.size > 1 ? 'My teams' : 'My team') : 'Whole club'}
              </button>
            ))}
          </div>
        )}
        {!pastSeason && (
        <div ref={barRef} className="sticky top-0 z-20">
          <DrawFilters events={all} filter={filter} onChange={setFilter} lean={simple} />
        </div>
        )}

        {pastSeason ? null : narrowed && shown.length === 0 ? (
          <div className="p-6 text-center">
            <p className="text-sm text-ink-3">Nothing matches that.</p>
            <button
              onClick={() => setFilter({ day: null, team: null, what: null })}
              className="mt-2 text-sm underline underline-offset-4"
              style={{ color: 'var(--brand-text)' }}
            >
              Clear the filter
            </button>
          </div>
        ) : (
          <>
            <CalendarList academyId={data.academy.id} events={simple && !more ? shown.slice(0, LEAN_FIRST) : shown} stickyTop={barHeight} />
            {simple && !more && shown.length > LEAN_FIRST && (
              <div className="px-4 pb-2 pt-4">
                <button type="button" onClick={() => setMore(true)} className="card w-full p-3 text-center text-sm font-semibold" style={{ color: 'var(--brand-text)' }} data-show-more>
                  Show more
                </button>
              </div>
            )}
          </>
        )}
          </>
        )}
      </Screen>

      {callingOff && data.academy && (
        <CallOffDay
          academyId={data.academy.id}
          onClose={() => setCallingOff(false)}
          onDone={() => window.location.reload()}
        />
      )}

      {adding && data.academy && (
        <NewSessions
          academyId={data.academy.id}
          teams={data.teams ?? []}
          onClose={() => setAdding(false)}
        />
      )}
    </div>
  )
}
