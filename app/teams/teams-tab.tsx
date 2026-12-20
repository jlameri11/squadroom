'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AppBar, Screen } from '@/components/app-shell'
import { ScreenSkeleton } from '@/components/screen-skeleton'
import { createClient } from '@/lib/supabase/client'
import { useLeanRole } from '@/lib/lean'
import { useCurrentOrg } from '@/lib/use-current-org'
import { useLeagueGames } from '@/lib/hooks/use-league-games'
import { TeamsScreen } from '@/app/admin/teams/teams-screen'
import { TeamList, type TeamSummary } from '@/app/admin/teams/team-list'
import { EnterTeam } from '@/app/competitions/enter-team'
import { count as countWord } from '@/lib/plural'
import { ClubsEntered } from './clubs-entered'

/**
 * Teams, for whoever is looking (the simplicity rebuild, 30 Nov 2026).
 *
 *  · the owner or admin: every squad, with "+ Add team" first;
 *  · a coach or manager: their own squad — straight onto it when there is
 *    one, a short list when there are several ("My team" on the tab);
 *  · a league organiser: the teams entered, by division, with
 *    "+ Enter a team";
 *  · a parent has no Teams tab; one who lands here goes to the people list.
 *
 * Nothing new is fetched for the owner (the squads screen as it was) or the
 * organiser (`league_games` and the entries their policies already allow).
 */
export function TeamsTab() {
  const { role } = useLeanRole()
  // Somebody in one organisation has none remembered (lib/org): ask which it is.
  const org = useCurrentOrg()?.id ?? null
  const router = useRouter()
  useEffect(() => {
    if (role === 'parent') router.replace('/directory')
  }, [role, router])

  if (role === 'owner') return <TeamsScreen root />
  if (role === 'coach' && org) return <MyTeams org={org} />
  if (role === 'organiser' && org) return <EnteredTeams org={org} />
  return <ScreenSkeleton />
}

/** A coach's own squads: the one they have, or the few. */
function MyTeams({ org }: { org: string }) {
  const router = useRouter()
  const [teams, setTeams] = useState<TeamSummary[] | null>(null)
  useEffect(() => {
    let live = true
    ;(async () => {
      const supabase = createClient()
      const { data: claims } = await supabase.auth.getClaims()
      const me = claims?.claims?.sub
      if (!me) return window.location.replace('/signin')
      const { data } = await supabase
        .from('team_members')
        .select('role, teams(id, name, age_group, season, status, team_members(count), players(count))')
        .eq('academy_id', org)
        .eq('profile_id', me)
      type T = { id: string; name: string; age_group: string; season: string; status: string; team_members: unknown; players: unknown }
      const mine = ((data ?? []) as unknown as { role: string; teams: T | T[] | null }[])
        .filter((r) => r.role !== 'parent' && r.role !== 'player')
        .map((r) => (Array.isArray(r.teams) ? r.teams[0] : r.teams))
        .filter((t): t is T => Boolean(t) && t!.status === 'active')
      const seen = new Set<string>()
      const list = mine.filter((t) => !seen.has(t.id) && seen.add(t.id)).map((t) => ({
        id: t.id, name: t.name, ageGroup: t.age_group, season: t.season, status: t.status,
        memberCount: countOf(t.team_members), playerCount: countOf(t.players),
      }))
      if (!live) return
      // One squad: that squad is the tab.
      if (list.length === 1) return router.replace(`/admin/teams/${list[0].id}`)
      setTeams(list)
    })()
    return () => {
      live = false
    }
  }, [org, router])

  if (!teams) return <ScreenSkeleton />
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
      <AppBar title="My teams" />
      <Screen>
        <div className="p-3.5" data-my-teams>
          {teams.length === 0 ? (
            <p className="card p-6 text-center text-sm text-ink-2">No team yet. Your club adds you to one.</p>
          ) : (
            <TeamList teams={teams} academyId={org} />
          )}
        </div>
      </Screen>
    </div>
  )
}

type Entry = { id: string; display_name: string; division: string; group_label: string | null; team_id: string | null }

/** The league's teams: who is entered, by division. */
function EnteredTeams({ org }: { org: string }) {
  const league = useLeagueGames(org)
  const [competitionId, setCompetitionId] = useState<string | null>(null)
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [entering, setEntering] = useState(false)
  const [tick, setTick] = useState(0)

  const competitions = league.state === 'ready' ? league.data.competitions : []
  const chosen = competitionId ?? (league.state === 'ready' ? league.data.current ?? competitions[0]?.id ?? null : null)

  useEffect(() => {
    if (!chosen) return
    let live = true
    createClient()
      .from('competition_entries')
      .select('id, display_name, division, group_label, team_id')
      .eq('competition_id', chosen)
      .is('withdrawn_at', null)
      .order('display_name')
      .then(({ data }) => {
        if (live) setEntries((data ?? []) as Entry[])
      })
    return () => {
      live = false
    }
  }, [chosen, tick])

  if (league.state === 'loading') return <ScreenSkeleton />
  const canEnter = league.state === 'ready' && Boolean(league.data.can_enter)
  const divisions = [...new Set((entries ?? []).map((e) => e.division))].sort((a, b) => ageOf(a) - ageOf(b) || a.localeCompare(b))
  const count = entries?.length ?? 0

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
      <AppBar title="Teams" meta={entries ? `${countWord(count, 'team')} entered` : undefined} />
      <Screen>
        <div className="p-3.5" data-entered-teams>
          {canEnter && competitions.length > 0 && (
            <button
              type="button"
              onClick={() => setEntering(true)}
              className="mb-3.5 w-full rounded-xl px-4 py-3 text-center font-semibold text-brand-ink"
              style={{ background: 'var(--brand)' }}
              data-enter-team
            >
              + Enter a team
            </button>
          )}
          {competitions.length > 1 && (
            <div className="mb-3.5 flex gap-2 overflow-x-auto" role="tablist" aria-label="Competition">
              {competitions.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="tab"
                  aria-selected={c.id === chosen}
                  onClick={() => { setEntries(null); setCompetitionId(c.id) }}
                  className="flex-none rounded-full border px-3 py-1.5 text-sm font-semibold"
                  style={c.id === chosen ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : { borderColor: 'var(--line)', color: 'var(--ink-2)' }}
                >
                  {c.name}
                </button>
              ))}
            </div>
          )}
          {/* hiro item 1: every club entered and a message to its head — the league's switch; nothing without it. */}
          {chosen && <ClubsEntered competitionId={chosen} enabled={league.state === 'ready' && Boolean(league.data.links)} />}
          {competitions.length === 0 ? (
            <div className="card p-6 text-center">
              <p className="text-sm text-ink-2">No competition yet.</p>
              <Link href="/competitions/new" className="mt-3 inline-block rounded-xl px-4 py-2.5 text-sm font-semibold text-brand-ink" style={{ background: 'var(--brand)' }}>
                New tournament
              </Link>
            </div>
          ) : !entries ? (
            <div className="card h-40 animate-pulse" data-skeleton />
          ) : count === 0 ? (
            <p className="card p-6 text-center text-sm text-ink-2">No teams entered yet.</p>
          ) : (
            divisions.map((d) => {
              const rows = entries.filter((e) => e.division === d)
              return (
                <section key={d} className="mb-4" data-division={d}>
                  <h2 className="eyebrow px-1 pb-2">{d.toUpperCase()} · {rows.length}</h2>
                  <ul className="card overflow-hidden">
                    {rows.map((e) => (
                      <li key={e.id} className="row justify-between">
                        <span className="min-w-0 truncate font-medium">{e.display_name}</span>
                        {e.group_label && <span className="tag flex-none">{/^group /i.test(e.group_label) ? e.group_label : `Group ${e.group_label}`}</span>}
                      </li>
                    ))}
                  </ul>
                </section>
              )
            })
          )}
        </div>
      </Screen>
      {entering && league.state === 'ready' && (
        <EnterTeam
          competitions={league.data.competitions}
          current={chosen}
          onClose={() => setEntering(false)}
          onEntered={() => { league.refresh(); setTick((n) => n + 1) }}
        />
      )}
    </div>
  )
}

function ageOf(group: string): number {
  const n = Number(group.replace(/\D/g, ''))
  return Number.isFinite(n) && n > 0 ? n : 999
}

/** PostgREST returns aggregate counts as [{count: n}]. */
function countOf(rel: unknown): number {
  if (Array.isArray(rel)) return (rel[0] as { count?: number } | undefined)?.count ?? 0
  return (rel as { count?: number } | null)?.count ?? 0
}
