'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { AppBar, Screen } from '@/components/app-shell'
import { Sheet } from '@/components/sheet'
import { invalidateScreen, prefetchScreen, useScreen } from '@/lib/hooks/use-screen'
import { hatFor, wearHat } from '@/lib/lean'
import { getOrg, setOrg, useOrg, useReconcileOrg } from '@/lib/org'
import { roleWordFor } from '@/lib/role-word'
import { createClient } from '@/lib/supabase/client'
import { DEFAULT_TZ, kickOff } from '@/lib/time'
import { CoachHome } from './coach-home'
import { OrganiserHome } from './organiser-home'
import { OwnerHome } from './owner-home'
import { ParentHome } from './parent-home'
import { ComingEvents } from '@/components/events/coming-events'
import { TeenHome, type PlayerHome } from './teen-home'
import { HighlightsToReview } from '@/components/highlights/to-review'
import type { SimpleHomeData } from './types'

const HAT_WORD: Record<string, string> = { parent: 'Parent', player: 'Player', coach: 'Coach', owner: 'Admin', league: 'Organiser' }
const hatWord = (persona: string) => roleWordFor(persona, HAT_WORD[persona] ?? 'Member')

type Setup = { done: number; total: number; complete: boolean; completed_at: string | null }

/**
 * The lean Home (the simplicity rebuild, Joey 30 Nov 2026; brief Part 1.3).
 *
 * Three blocks at most, about one phone screen, chosen by who is looking:
 * the owner's registrations, teams and next fixtures; the coach's next
 * session; a parent's next game per child and what they owe; the
 * organiser's weekend, results and teams. No "Needs you" list, no checklist,
 * no announcements, no editor — and never more than ONE banner.
 *
 * It is one request (`simple_home`, 0310) through the screen cache, so the
 * last answer paints at once and the fresh one replaces it. Shown only on a
 * phone with the lean switch on (lib/simple.ts); app/home.tsx decides.
 */
export function SimpleHome() {
  const org = useOrg()
  const [hat, setHat] = useState<string | undefined>(() => hatFor(getOrg()))
  const [tick, setTick] = useState(0)
  const { data, failed } = useScreen<SimpleHomeData>('simple_home', { p_academy: org, p_persona: hat }, { revalidateKey: tick })
  useReconcileOrg(data?.academy?.id)

  // The setup nag is the owner's and the organiser's only; asked with the
  // arguments the old Home used, so the two share one cached answer.
  const nags = data?.persona === 'owner' || data?.persona === 'president' || data?.persona === 'league'
  const { data: setup } = useScreen<Setup>('setup_progress', { p_academy: org ?? undefined }, { enabled: nags })
  // A player's own account (0570–0571): asked ONLY when the person is here as a player, so nobody else's
  // Home makes the request. A 13–17 login gets the teen's Home; anyone else here as a player (an adult)
  // keeps the Home below.
  const asPlayer = data?.persona === 'player'
  const { data: teen } = useScreen<PlayerHome>('player_home', { p_academy: org ?? undefined }, { enabled: asPlayer, revalidateKey: tick })
  useEffect(() => {
    // On or after the 18th birthday: the adult link is written now, and Home is asked again as an adult's.
    if (!teen || teen.player || !teen.adult || teen.status !== 'approved') return
    void createClient().rpc('my_player_state' as never).then(() => {
      invalidateScreen()
      setTick((n) => n + 1)
    })
  }, [teen])
  const offline = useOffline()
  const [switching, setSwitching] = useState(false)

  // A signed-out visit goes to /signin, not to "Couldn't load".
  const [signedOut, setSignedOut] = useState<boolean | null>(null)
  useEffect(() => {
    let live = true
    ;(async () => {
      const { data: s } = await createClient().auth.getSession()
      if (!live) return
      if (!s.session) window.location.replace('/signin')
      setSignedOut(!s.session)
    })()
    return () => {
      live = false
    }
  }, [])

  // Once Home has drawn: the tabs a tap leads to, into the same cache.
  useEffect(() => {
    if (!data?.academy) return
    const t = setTimeout(() => {
      prefetchScreen('chat_screen', { p_academy: org })
      prefetchScreen('fixtures_screen', { p_days: 60, p_academy: org })
    }, 1500)
    return () => clearTimeout(t)
  }, [data?.academy, org])

  if (failed && signedOut === false) {
    return (
      <div className="mx-auto grid min-h-dvh w-full max-w-md place-items-center p-6">
        <p className="text-center text-sm text-ink-2">Couldn&apos;t load. Check your connection and pull down to refresh.</p>
      </div>
    )
  }
  if (!data) return <SimpleHomeSkeleton />
  if (!data.academy) {
    // In no club: the three ways in (0560), which offers founding one too — never the founder's form unasked.
    if (typeof window !== 'undefined') window.location.replace('/join/start')
    return <SimpleHomeSkeleton />
  }

  const academy = data.academy
  const tz = academy.timezone || DEFAULT_TZ
  const refresh = () => {
    invalidateScreen('simple_home')
    invalidateScreen('player_home')
    setTick((n) => n + 1)
  }
  const hats = data.hats ?? []
  const elsewhere = data.switch ?? []
  const canSwitch = hats.length > 1 || elsewhere.length > 0

  function wear(next: string) {
    setSwitching(false)
    if (next === data?.persona) return
    // The hat is kept per organisation, under the one the browser remembers; a person in a single
    // organisation has none remembered yet, so it is remembered now — or the tabs could not follow.
    if (!getOrg()) setOrg(academy.id)
    wearHat(academy.id, next)
    invalidateScreen()
    setHat(next)
  }
  function goTo(id: string) {
    setOrg(id)
    invalidateScreen()
    window.location.replace('/')
  }

  // One banner at most, by priority: no signal (the bar above the tabs says
  // it, so Home adds nothing), a game called off today, the setup nag.
  const banner = offline ? null : data.called_off ? (
    <Link
      href={`/calendar/${data.called_off.id}`}
      className="mx-3.5 mt-3.5 flex items-center gap-3 rounded-[14px] px-3.5 py-3 text-sm"
      style={{ background: 'var(--no-bg)', color: 'var(--no)' }}
      data-home-banner="called-off"
    >
      <span className="min-w-0 flex-1">
        <b className="block">Called off today</b>
        <span className="block truncate">
          {data.called_off.title} · {kickOff(data.called_off.starts_at, tz)}
        </span>
      </span>
      <span className="flex-none text-lg" aria-hidden>›</span>
    </Link>
  ) : nags && setup && !setup.complete && !setup.completed_at ? (
    <Link
      href="/start/setup"
      className="card mx-3.5 mt-3.5 flex items-center gap-3 px-3.5 py-3 text-sm"
      style={{ borderColor: 'var(--brand)' }}
      data-home-banner="setup"
    >
      <span className="min-w-0 flex-1 font-semibold">Finish setting up</span>
      <span className="flex-none text-ink-3 tabular-nums">
        {setup.done} of {setup.total}
      </span>
      <span className="flex-none text-lg text-ink-3" aria-hidden>›</span>
    </Link>
  ) : null

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col" data-simple-home={data.kind} data-persona={data.persona}>
      <AppBar
        title={academy.name}
        meta={`${hatWord(data.persona)} · ${todayLabel(tz)}`}
        crest={academy.name.slice(0, 2).toUpperCase()}
        logo={academy.logo_url}
      />

      <Screen>
        {banner}

        {/* One small control for somebody with several hats or several
            organisations — never a strip of chips above a row of tiles. */}
        {canSwitch && (
          <div className="flex justify-end px-3.5 pt-3">
            <button
              onClick={() => setSwitching(true)}
              className="rounded-full border px-3 py-1.5 text-xs font-semibold"
              style={{ borderColor: 'var(--line)', background: 'var(--surface)', color: 'var(--ink-2)' }}
              data-home-switch
            >
              {hatWord(data.persona)} <span aria-hidden>▾</span>
            </button>
          </div>
        )}

        {data.kind === 'owner' && data.owner && <OwnerHome data={data.owner} academyId={academy.id} tz={tz} onChanged={refresh} />}
        {data.kind === 'coach' && data.coach && <CoachHome data={data.coach} tz={tz} />}
        {data.kind === 'parent' && data.parent && (asPlayer && teen?.player
          ? <TeenHome data={teen} tz={tz} onChanged={refresh} />
          : !(asPlayer && !teen) && <ParentHome data={data.parent} academyId={academy.id} tz={tz} />)}
        {data.kind === 'organiser' && data.organiser && <OrganiserHome data={data.organiser} tz={tz} onChanged={refresh} />}

        {/* 0580: "Highlights to review" for the people who coach — one row, and only when a clip is waiting. */}
        {(data.kind === 'coach' || data.kind === 'owner') && <HighlightsToReview academyId={academy.id} />}

        {/* Hosted events this person is invited to or hosts (0562): nothing at all when there are none. */}
        <ComingEvents academyId={academy.id} where="home" />

        {/* The one way back to the three choices (0560): a child at a second club, a team to follow.
            One quiet line under a family's blocks, and nothing for the people who run things. */}
        {data.kind === 'parent' && !asPlayer && (
          <p className="px-3.5 pb-2 pt-5 text-center text-sm">
            <Link href="/join/start" className="tap underline underline-offset-4 text-ink-3" data-home-add>
              Add a club or team
            </Link>
          </p>
        )}
      </Screen>

      {switching && (
        <Sheet onClose={() => setSwitching(false)}>
          <div data-home-switch-sheet>
            {hats.length > 1 && (
              <>
                <h2 className="eyebrow mb-2">You are</h2>
                <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Which hat">
                  {hats.map((h) => (
                    <button
                      key={h}
                      aria-pressed={h === data.persona}
                      onClick={() => wear(h)}
                      className="min-w-fit rounded-full border px-3.5 py-2 text-sm font-semibold"
                      style={
                        h === data.persona
                          ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' }
                          : { borderColor: 'var(--line)', background: 'var(--surface)', color: 'var(--ink-2)' }
                      }
                      data-hat={h}
                    >
                      {hatWord(h)}
                    </button>
                  ))}
                </div>
              </>
            )}
            {elsewhere.length > 0 && (
              <>
                <h2 className="eyebrow mb-2">Switch to</h2>
                <div className="card mb-4 overflow-hidden">
                  {elsewhere.map((o) => (
                    <button key={o.id} onClick={() => goTo(o.id)} className="row w-full text-left" data-switch={o.id}>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{o.name}</span>
                        <span className="block truncate text-xs text-ink-3">{hatWord(o.persona)}</span>
                      </span>
                      <span className="flex-none text-lg text-ink-3" aria-hidden>›</span>
                    </button>
                  ))}
                </div>
              </>
            )}
            <button onClick={() => setSwitching(false)} className="w-full rounded-xl border border-[var(--line)] px-4 py-3 font-medium">
              Done
            </button>
          </div>
        </Sheet>
      )}
    </div>
  )
}

function todayLabel(tz: string) {
  return new Date().toLocaleDateString('en-AU', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' })
}

const subscribeOnline = (fn: () => void) => {
  window.addEventListener('online', fn)
  window.addEventListener('offline', fn)
  return () => {
    window.removeEventListener('online', fn)
    window.removeEventListener('offline', fn)
  }
}
/** True with no signal: the bar above the tabs already says so, and Home shows no banner of its own. */
function useOffline(): boolean {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine === false, () => false)
}

/** The lean Home's own shape while its one request is on the way. */
export function SimpleHomeSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col" data-skeleton>
      <div className="flex items-center gap-3 px-4 pb-3.5 pt-3" style={{ background: 'var(--bar)' }}>
        <div className="h-9 w-9 flex-none rounded-[10px]" style={{ background: 'color-mix(in srgb, var(--bar-ink) 16%, transparent)' }} />
        <div className="min-w-0 flex-1">
          <div className="h-4 w-40 rounded" style={{ background: 'color-mix(in srgb, var(--bar-ink) 18%, transparent)' }} />
          <div className="mt-1.5 h-2.5 w-28 rounded" style={{ background: 'color-mix(in srgb, var(--bar-ink) 10%, transparent)' }} />
        </div>
      </div>
      <div className="flex-1 px-3.5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="pt-4">
            <div className="mb-2.5 h-3 w-28 rounded bg-[var(--surface-2)]" />
            <div className="card animate-pulse p-3.5" style={{ animationDelay: `${i * 90}ms` }}>
              <div className="h-3.5 w-2/3 rounded bg-[var(--surface-2)]" />
              <div className="mt-2 h-3 w-1/2 rounded bg-[var(--surface-2)]" />
              <div className="mt-4 h-3.5 w-3/5 rounded bg-[var(--surface-2)]" />
              <div className="mt-2 h-3 w-2/5 rounded bg-[var(--surface-2)]" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
