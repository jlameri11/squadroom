'use client'

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { SimpleHomeData } from '@/app/simple/home/types'
import { useFeatures } from '@/lib/features'
import { useLeagueGames } from '@/lib/hooks/use-league-games'
import { invalidateScreen, useScreen } from '@/lib/hooks/use-screen'
import { hatFor } from '@/lib/lean'
import { getOrg, useOrg } from '@/lib/org'
import { createClient } from '@/lib/supabase/client'
import { placeDate } from '@/lib/time'
import type { DeskContext } from './commands'
import type { PlayerHome } from '@/app/simple/home/teen-home'
import type { AnalysisProChildren, DeskChannel, DeskClub, DeskEvent, DeskEvents, DeskHighlight, DeskKpis, DeskLeague } from './types'
import type { DeskKind } from './use-desk'

/**
 * What the desk knows (the Club desk, 20 Dec 2026): who is looking
 * (`simple_home`, the request Home already makes, same arguments so the same
 * cached answer), the week and its numbers (`desk_club` / `desk_league`,
 * 0338), the chats (`chat_screen`, the Chat tab's own request) and the
 * club's grounds (a plain read under the venues policy). The rail, the "Do
 * anything" bar and the desk's Home all read it here, through the screen
 * cache, so three components on one page are still one request each.
 *
 * Only ever mounted on the desk: a phone asks for none of this.
 */
const REFRESH = 'squadroom:desk-refresh'
let tick = 0

/** After the desk changed something: every part of it asks again. */
export function refreshDesk() {
  invalidateScreen('desk_club')
  invalidateScreen('desk_league')
  invalidateScreen('desk_kpis')
  invalidateScreen('desk_events')
  invalidateScreen('highlights_to_review')
  invalidateScreen('player_home')
  invalidateScreen('simple_home')
  invalidateScreen('admin_hub')
  tick++
  window.dispatchEvent(new Event(REFRESH))
}
function subscribe(fn: () => void) {
  window.addEventListener(REFRESH, fn)
  return () => window.removeEventListener(REFRESH, fn)
}

/**
 * How many results a league has to enter: ONE number for the phone's Home, the desk's rail and its Needs you
 * (30 Dec 2026). It is `simple_home`'s count — every game of the league's running competitions that kicked off
 * more than ninety minutes ago, in the last 120 days, with no score in. `desk_league.results` is the same rule
 * but a LIST, capped at forty for the desk to name and open; counting that list said "40" beside the phone's 45.
 * The list's length is only the stand-in until Home has answered.
 */
export function resultsToEnter(d: { home?: SimpleHomeData | null; league?: DeskLeague | null }): number {
  return d.home?.organiser?.results?.count ?? d.league?.results.length ?? 0
}

export type Ground = { id: string; name: string; lat: number | null; lng: number | null }

export function useDeskData(kind: DeskKind | null) {
  const org = useOrg()
  const hat = hatFor(getOrg())
  const beat = useSyncExternalStore(subscribe, () => tick, () => 0)
  // The lean Home's own argument list: one cache entry between them.
  const { data: home } = useScreen<SimpleHomeData>('simple_home', { p_academy: org, p_persona: hat }, { enabled: kind !== null, revalidateKey: beat })
  const id = home?.academy?.id ?? null
  const { data: club } = useScreen<DeskClub>('desk_club', { p_academy: id }, { enabled: kind === 'club' && Boolean(id), revalidateKey: beat })
  const { data: league } = useScreen<DeskLeague>('desk_league', { p_academy: id }, { enabled: kind === 'league' && Boolean(id), revalidateKey: beat })
  // The KPI row's numbers, each with the period before (0550): the club's and the league's own page only.
  const { data: kpis } = useScreen<DeskKpis>('desk_kpis', { p_academy: id }, { enabled: (kind === 'club' || kind === 'league') && Boolean(id), revalidateKey: beat })
  // What the other branches brought (wired 29 Dec 2026), each asked only by the page that draws it:
  // the club's events this week and what they are waiting on (0563);
  const { data: events } = useScreen<DeskEvents>('desk_events', { p_academy: id }, { enabled: kind === 'club' && Boolean(id), revalidateKey: beat })
  // a coach's highlights to review (0580: nothing unless the club has Game video on);
  const { data: review } = useScreen<{ count: number; highlights: DeskHighlight[] }>('highlights_to_review', { p_academy: id }, { enabled: kind === 'coach' && Boolean(id), revalidateKey: beat })
  // a player's own Home (0571) — the phone Home's own request, same arguments, so the same answer — and their highlights;
  const { data: player } = useScreen<PlayerHome>('player_home', { p_academy: org ?? undefined }, { enabled: kind === 'player', revalidateKey: beat })
  const { data: highlights } = useScreen<{ on: boolean; players: { id: string; first_name: string; highlights: DeskHighlight[] }[] }>('my_highlights', { p_academy: id }, { enabled: kind === 'player' && Boolean(id), revalidateKey: beat })
  // a family's children and whether Analysis Pro is on for each (Agent 3: the one public reader of the entitlement).
  const { data: analysis } = useScreen<AnalysisProChildren>('analysis_pro_children', {}, { enabled: kind === 'family' })
  const games = useLeagueGames(kind === 'league' ? id : null)
  const { data: chat } = useScreen<{ channels: DeskChannel[] }>('chat_screen', { p_academy: org }, { enabled: kind !== null })
  const { on, loaded } = useFeatures(id)

  const [grounds, setGrounds] = useState<Ground[]>([])
  useEffect(() => {
    if (kind !== 'club' || !id) return
    let live = true
    createClient().from('venues').select('id, name, lat, lng').eq('academy_id', id).order('name').then(({ data }) => {
      if (live) setGrounds((data as Ground[] | null) ?? [])
    })
    return () => {
      live = false
    }
  }, [kind, id])

  // Each team's own chat, for "message U12 parents": a plain read under the channels policy. (The
  // chat list is only the chats a person is IN; the club's staff may open any squad's, 0278.)
  const [teamChats, setTeamChats] = useState<{ id: string; team_id: string }[]>([])
  useEffect(() => {
    if (kind !== 'club' || !id) return
    let live = true
    createClient().from('channels').select('id, team_id').eq('academy_id', id).eq('type', 'team').eq('status', 'active').not('team_id', 'is', null).order('created_at').then(({ data }) => {
      if (live) setTeamChats((data as { id: string; team_id: string }[] | null) ?? [])
    })
    return () => {
      live = false
    }
  }, [kind, id])

  return { org: id, home, club, league, kpis, events, review, player, highlights, analysis, games, chat, grounds, teamChats, on, featuresLoaded: loaded, beat }
}

export type DeskData = ReturnType<typeof useDeskData>

/** Coming events (the next two days) with families still to answer: what "Nudge" is about. */
export function nudgeable(club: DeskClub | null | undefined, now = Date.now()): (DeskEvent & { missing: number })[] {
  if (!club?.may.coach) return []
  return club.week
    .filter((e) => !e.called_off && e.expected != null && e.answered != null && e.expected - e.answered > 0)
    .filter((e) => {
      const at = new Date(e.starts_at).getTime()
      return at > now && at < now + 2 * 864e5
    })
    .map((e) => ({ ...e, missing: (e.expected ?? 0) - (e.answered ?? 0) }))
    .slice(0, 3)
}

export const eventName = (e: { type: string; title: string; team_name: string | null }) =>
  e.type === 'training' && e.team_name ? `${e.team_name} training` : e.title

/** What the "Do anything" bar may talk about, from what the desk already holds. */
export function useCommandContext(kind: DeskKind | null, d: DeskData): DeskContext {
  return useMemo<DeskContext>(() => {
    const teamChat = new Map<string, string>()
    for (const c of d.teamChats) if (!teamChat.has(c.team_id)) teamChat.set(c.team_id, c.id)
    const features = ['programs', 'venues', 'referees', 'discipline', 'kit', 'sponsors', 'rosters', 'game_day', 'imports', 'activity'].filter((k) => d.on(k as Parameters<typeof d.on>[0]))
    if (kind === 'league') {
      const current = d.games.state === 'ready' ? d.games.data.current ?? d.games.data.competitions[0]?.id ?? null : d.home?.organiser?.current ?? null
      return {
        kind: 'league', teams: [], grounds: [], features, competition: current,
        today: d.league?.today,
        results: (d.league?.results ?? []).map((g) => ({ id: g.id, title: `${g.home} v ${g.away}` })),
      }
    }
    const tz = d.club?.timezone
    return {
      kind: 'club',
      teams: (d.home?.owner?.teams ?? []).map((t) => ({ ...t, chat: teamChat.get(t.id) ?? null })),
      grounds: d.grounds.map((g) => ({ id: g.id, name: g.name })),
      features,
      today: d.club?.today ?? placeDate(new Date(), tz),
      results: (d.club?.needs.results?.games ?? []).map((g) => ({ id: g.id, title: g.title })),
      nudges: nudgeable(d.club).map((e) => ({ event_id: e.id, team_id: e.team_id, title: eventName(e), missing: e.missing })),
      approvable: d.club?.may.registrations ? (d.club.needs.approvable?.length ?? 0) + (d.club.needs.program_waiting ?? 0) : 0,
      owing: d.club?.needs.owes ? d.club.needs.owes.children > 0 : undefined,
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `d.on` is a new function every render; the features it reads are in `d.featuresLoaded`
  }, [kind, d.teamChats, d.home, d.club, d.league, d.games, d.grounds, d.featuresLoaded])
}
