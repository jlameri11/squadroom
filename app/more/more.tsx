'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AppBar, Screen } from '@/components/app-shell'
import { SignOut } from '@/components/sign-out'
import { createClient } from '@/lib/supabase/client'
import { useCurrentOrg } from '@/lib/use-current-org'
import { useScreen } from '@/lib/hooks/use-screen'
import { useLeagueGames, useOrgType } from '@/lib/hooks/use-league-games'
import { PRO_FEATURES, useFeatures, type FeatureKey } from '@/lib/features'
import { useLeanRole } from '@/lib/lean'
import { useRoleRequestsWaiting } from '@/app/admin/requests/role-requests'
import { BillingBanner } from '@/components/billing-banner'

/**
 * More (the simplicity rebuild, 30 Nov 2026): everything that is not a tab,
 * as one short list of names. No line under a name — a row says what it is
 * or it is renamed.
 *
 * Four groups, each shown only to those who have something in it:
 *   YOU       — your details, your family, what you pay, your phone
 *   CLUB      — what the people who run it do that is not on Home
 *   SAFETY    — always here, never switched off: report a concern, checks
 *   FEATURES  — the ones this club added, then "Add features"
 *
 * It is also what the old Admin and Settings menus show in the lean app, so
 * every screen whose back arrow points at one of them lands on this list.
 */
type RowDef = { href: string; label: string; count?: number; key: string }

/** Where an added feature lives, when it has a screen of its own. */
function extraRows(on: (k: FeatureKey) => boolean, league: boolean, competition: string | null): RowDef[] {
  const comp = competition ? `/competitions/${competition}` : '/competitions'
  const all: (RowDef & { feature: FeatureKey; for?: 'club' | 'league' })[] = [
    { feature: 'programs', key: 'programs', href: '/admin/programs', label: 'Programs', for: 'club' },
    { feature: 'kit', key: 'kit', href: '/admin/kit', label: 'Kit list', for: 'club' },
    { feature: 'rosters', key: 'rosters', href: '/admin/rosters', label: 'Rosters', for: 'club' },
    { feature: 'game_day', key: 'game_day', href: '/admin/saturday', label: 'Game day', for: 'club' },
    { feature: 'club_health', key: 'club_health', href: '/admin/health', label: 'Club health', for: 'club' },
    { feature: 'sponsors', key: 'sponsors', href: '/admin/sponsors', label: 'Sponsors' },
    { feature: 'referees', key: 'referees', href: `${comp}?tab=referees`, label: 'Referees', for: 'league' },
    { feature: 'referee_pay', key: 'referee_pay', href: `${comp}?tab=referees`, label: 'Referee payments', for: 'league' },
    { feature: 'discipline', key: 'discipline', href: league ? `${comp}?tab=discipline` : '/admin/safeguarding', label: 'Discipline' },
    { feature: 'venues', key: 'venues', href: '/admin/venues', label: 'Grounds' },
    { feature: 'imports', key: 'imports', href: '/admin/import', label: 'Import a file' },
    { feature: 'scan', key: 'scan', href: '/scan', label: 'Scan a draw', for: 'club' },
    { feature: 'activity', key: 'activity', href: '/admin/activity', label: 'Activity log' },
    // Agent 1, club admin (hiro items 10–13, 15, 16, 36).
    { feature: 'kit_orders', key: 'kit_orders', href: '/admin/kit?tab=orders', label: 'Kit orders', for: 'club' },
    { feature: 'xero_export', key: 'xero_export', href: '/admin/xero', label: 'Xero export' },
    { feature: 'compliance', key: 'compliance', href: '/admin/compliance', label: 'Compliance', for: 'club' },
    { feature: 'rollover_wizard', key: 'rollover_wizard', href: '/admin/rollover', label: 'New season wizard', for: 'club' },
    { feature: 'squad_view', key: 'squad_view', href: '/admin/squads', label: 'All squads', for: 'club' },
    { feature: 'season_analysis', key: 'season_analysis', href: '/admin/analysis', label: 'Season analysis', for: 'club' },
    { feature: 'club_site', key: 'club_site', href: '/admin/site', label: 'Club website', for: 'club' },
    // hiro Part 2, item 19: alerts in the club's name.
    { feature: 'branded_alerts', key: 'branded_alerts', href: '/admin/alerts', label: 'Club alerts', for: 'club' },
  ]
  return all.filter((r) => on(r.feature) && (!r.for || (r.for === 'league') === league))
}

export function MoreBody() {
  const org = useCurrentOrg()
  const { role } = useLeanRole()
  // 0571: a player under 18's own account — asked only of somebody here as a player. Their More is what a teen may do.
  const { data: playerState } = useScreen<{ child: boolean }>('my_player_state', undefined, { enabled: org?.role === 'player' })
  const child = Boolean(playerState?.child)
  const type = useOrgType(org?.id)
  const isLeague = type === 'league'
  const isStaff = org?.role === 'owner' || org?.role === 'admin'
  const runs = role === 'owner' || role === 'organiser'
  const { on } = useFeatures(org?.id)
  const { data: hub } = useScreen<{ pending: number; pending_registrations: number; pending_signups: number; two_step_required?: boolean | null }>(
    'admin_hub', { p_academy: org?.id }, { enabled: Boolean(org) && (runs || role === 'coach') })
  // A committee seat that is not a staff membership (a President or Treasurer by club role) is
  // offered the rows of the areas it runs: the old Home gave it a Money tile, and this list is the only way now.
  const { data: access } = useScreen<{ areas?: string[] }>(
    'my_club_access', { p_academy: org?.id }, { enabled: Boolean(org) && runs && !isStaff && !isLeague })
  const areas = access?.areas ?? []
  const league = useLeagueGames(isLeague ? org?.id : null)
  const competition = league.state === 'ready' ? league.data.current ?? league.data.competitions[0]?.id ?? null : null
  const waiting = hub ? hub.pending + hub.pending_registrations + hub.pending_signups : 0
  // 0256: the role requests this person decides — a row only while one is waiting (a coordinator has no other way in).
  const asking = useRoleRequestsWaiting(role === 'owner' || role === 'coach' ? org?.id : null)?.length ?? 0
  const askingRow: RowDef[] = asking > 0 ? [{ key: 'role_requests', href: '/admin/requests', label: 'Role requests', count: asking }] : []

  // L-06: only a referee sees Refereeing.
  const [referee, setReferee] = useState(false)
  useEffect(() => {
    if (!org) return
    let live = true
    createClient().from('referees').select('id', { count: 'exact', head: true }).eq('profile_id', org.userId).then(({ count }) => {
      if (live) setReferee((count ?? 0) > 0)
    })
    return () => {
      live = false
    }
  }, [org])

  // A league's rows name its competition: wait for it, so a tap never lands on the list instead.
  if (!org || (isLeague && runs && league.state === 'loading')) return <div className="p-4"><div className="card h-64 animate-pulse" data-skeleton /></div>

  const you: RowDef[] = [
    // A teenager's details are their parent's to change, and there is no family, money or directory for them (0571).
    ...(child ? [] : [{ key: 'me', href: '/settings/me', label: 'Me' }]),
    ...(isLeague || child ? [] : [{ key: 'family', href: '/settings/family', label: 'My family' }]),
    ...(isLeague || child ? [] : [{ key: 'payments', href: '/settings/payments', label: 'Payments' }]),
    // 0580: a family's highlights, and a player's own — a row only where the club has Match video.
    ...(!isLeague && on('match_video') ? [{ key: 'highlights', href: '/highlights', label: 'Highlights' }] : []),
    { key: 'notifications', href: '/settings/notifications', label: 'Notifications' },
    { key: 'security', href: '/settings/security', label: 'Sign-in' },
    ...(isLeague || child ? [] : [{ key: 'people', href: '/directory', label: 'People' }]),
    ...(referee ? [{ key: 'referee', href: '/referee', label: 'Refereeing' }] : []),
    // hiro item 36: the club's news in the app, for every member, once the club has its website.
    ...(!isLeague && on('club_site') ? [{ key: 'news', href: '/news', label: 'Club news' }] : []),
    { key: 'help', href: '/settings/help', label: 'Help' },
  ]

  const comp = competition ? `/competitions/${competition}` : '/competitions'
  const club: RowDef[] = !runs
    ? role === 'coach'
      ? [
          // A coach decides the families waiting on their squads: a row only while someone is.
          ...(waiting > 0 ? [{ key: 'requests', href: '/admin/requests', label: 'Registrations', count: waiting }] : []),
          ...askingRow,
          ...(!isLeague && on('programs') ? [{ key: 'programs', href: '/admin/programs', label: 'Programs' }] : []),
          { key: 'tournaments', href: '/competitions', label: 'Tournaments' },
          // 0561: a coach hosts for their own teams.
          { key: 'host_event', href: '/calendar/events/new', label: 'Host an event' },
        ]
      : []
    : isLeague
      ? [
          { key: 'new', href: '/competitions/new', label: 'New tournament' },
          { key: 'host_event', href: '/calendar/events/new', label: 'Host an event' },
          { key: 'draw', href: `${comp}?tab=run`, label: 'The draw' },
          { key: 'clubs', href: `${comp}?tab=clubs`, label: 'Clubs entered' },
          { key: 'notices', href: `${comp}?tab=send`, label: 'Notices' },
          { key: 'competitions', href: '/competitions', label: 'All competitions' },
          ...(isStaff ? [
            { key: 'requests', href: '/admin/requests', label: 'People waiting', count: waiting },
            { key: 'members', href: '/admin/members', label: 'Members' },
            { key: 'settings', href: '/settings/academy', label: 'League settings' },
          ] : []),
        ]
      : [
          { key: 'requests', href: '/admin/requests', label: 'Registrations', count: waiting },
          ...askingRow,
          ...(isStaff ? [
            { key: 'register', href: '/admin/registrations', label: 'Register link' },
            { key: 'collect', href: '/admin/payments', label: 'Collect payments' },
            { key: 'message', href: '/admin/message', label: 'Message the club' },
            { key: 'host_event', href: '/calendar/events/new', label: 'Host an event' },
            // 0570: who has a player login, and End — a row only once the club has added player accounts.
            ...(on('player_accounts') ? [{ key: 'player_logins', href: '/admin/player-logins', label: 'Player logins' }] : []),
            { key: 'members', href: '/admin/members', label: 'Members' },
            { key: 'roles', href: '/admin/roles', label: 'Roles' },
            { key: 'new', href: '/competitions/new', label: 'New tournament' },
            { key: 'competitions', href: '/competitions', label: 'Tournaments' },
            { key: 'settings', href: '/settings/academy', label: 'Club settings' },
          ] : [
            ...(areas.includes('money') ? [{ key: 'collect', href: '/admin/payments', label: 'Collect payments' }] : []),
            ...(areas.includes('comms') ? [{ key: 'message', href: '/admin/message', label: 'Message the club' }] : []),
            { key: 'competitions', href: '/competitions', label: 'Tournaments' },
          ]),
        ]

  const safety: RowDef[] = [
    { key: 'report', href: '/settings/report', label: 'Report a concern' },
    ...(isStaff || role === 'owner' || role === 'organiser' ? [
      { key: 'checks', href: '/admin/clearances', label: 'Working With Children Checks' },
      { key: 'welfare', href: '/admin/safeguarding', label: 'Welfare reports' },
    ] : []),
  ]

  // 0450: Coach Pro's own screen, for the people who run a team, and only once the club has added a
  // Coach Pro feature — a club that added nothing has the same list as before.
  const proRow: RowDef[] = !isLeague && PRO_FEATURES.some((f) => on(f.key)) ? [{ key: 'coach_pro', href: '/more/coach-pro', label: 'Coach Pro' }] : []
  if (role === 'coach' && !runs) club.push(...proRow)
  const added = runs ? [...extraRows(on, isLeague, competition), ...(isStaff ? proRow : [])] : []
  // 0520: the club's Squadroom bill. A row only where billing is live for this club (the `billing` marker rides in
  // the list above), for its owner and the money role; nothing while billing is not live.
  // 0523: Analysis Pro, for a family, once it is on sale to this club's families (the `analysis_pro` marker).
  if (!isLeague && on('analysis_pro' as FeatureKey)) you.splice(you.length - 1, 0, { key: 'analysis_pro', href: '/analysis', label: 'Analysis Pro' })
  const billed = runs && on('billing' as FeatureKey)
  if (billed && (org.role === 'owner' || areas.includes('money'))) club.push({ key: 'billing', href: '/more/billing', label: 'Billing' })

  return (
    <div className="p-4" data-more data-org={org.id}>
      {/* Whose rows these are (Joey, 2 Dec 2026): the organisation this list acts for, first. */}
      <p className="mb-4 truncate px-1 text-sm font-semibold" data-more-org>{org.name}</p>
      {/* S-07: the owner of a club from before the rule is reminded the switch is theirs. The old
          Admin hub said it; this list is what that address shows now. One line, like Home's banner. */}
      {org.role === 'owner' && hub?.two_step_required === false && (
        <Link href="/settings/academy" className="card mb-5 flex items-center gap-3 px-3.5 py-3 text-sm" style={{ borderColor: 'var(--brand)' }} data-two-step-nag>
          <span className="min-w-0 flex-1 font-semibold">Two-step sign-in is off for {org.name}</span>
          <span className="flex-none text-lg text-ink-3" aria-hidden>›</span>
        </Link>
      )}
      {billed && <BillingBanner orgId={org.id} />}
      <Group title="YOU" rows={you} />
      {club.length > 0 && <Group title={isLeague ? 'LEAGUE' : 'CLUB'} rows={club} />}
      <Group title="SAFETY" rows={safety} />
      {runs && isStaff && (
        <Group title="FEATURES" rows={[...added, { key: 'add', href: '/more/features', label: 'Add features' }]} />
      )}
      <div className="mt-6">
        <SignOut variant="button" />
      </div>
    </div>
  )
}

export function MoreScreen({ title = 'More' }: { title?: string }) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
      <AppBar title={title} />
      <Screen>
        <MoreBody />
      </Screen>
    </div>
  )
}

function Group({ title, rows }: { title: string; rows: RowDef[] }) {
  return (
    <section className="mb-5" data-more-group={title}>
      <h2 className="eyebrow px-1 pb-2">{title}</h2>
      <ul className="card overflow-hidden">
        {rows.map((r) => (
          <li key={r.key}>
            <Link href={r.href} className="row justify-between" data-more-row={r.key}>
              <span className="min-w-0 truncate font-medium">{r.label}</span>
              <span className="flex flex-none items-center gap-2">
                {r.count ? (
                  <span className="grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-xs font-bold" style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>
                    {r.count}
                  </span>
                ) : null}
                <span className="text-lg text-ink-3" aria-hidden>›</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
