import Link from 'next/link'
import { headers } from 'next/headers'
import { AttendancePanel } from './attendance-panel'
import { AvailabilityGrid } from './availability-grid'
import { FormStrip } from './form-strip'
import { DivisionTable } from './division-table'
import { TeamStats } from './team-stats'
import { TeamMinutes } from '@/components/match-board/team-minutes'
import { TeamStandDowns } from '@/components/standdown'
import { PlaybookEntry } from '@/components/playbook/event-plan'
import { ProEntry } from '@/components/pro-team-gate'
import { TeamLeaderboard } from '@/components/leaderboard'
import { TeamRooms } from '@/components/team/rooms'
import { redirect, notFound } from 'next/navigation'
import QRCode from 'qrcode'
import { createClient, getUserId } from '@/lib/supabase/server'
import { JoinLinkPanel } from './join-link-panel'
import { isAdultAgeGroup } from '@/lib/age-group'
import { AddPlayers } from './add-players'
import { AppShellPage } from '@/components/shell-page'
import { BulkInvite } from './bulk-invite'
import { TrainingSlot } from './training-slot'
import { JoinCodePanel } from './join-code-panel'
import { DutiesPanel } from './duties-panel'
import { WhenOn } from '@/components/when-on'
import { SeasonControl } from './season-control'
import { LeagueName } from './league-name'
import { KitSizes } from './kit-sizes'
import { OfficialStatusControl, type OfficialStatus } from './official-status'
import { ConcussionPanel } from '@/components/concussion'
import { siteUrl } from '@/lib/site'
import { FullOnly, LeanFold, LeanOnly } from '@/components/lean'
import { SquadPlaysIn } from '@/app/teams/plays-in'

/**
 * One team: how people get in, and who is already here.
 *
 * params and headers are both async in Next 16.
 */
export default async function TeamPage(props: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await props.params
  const supabase = await createClient()

  const userId = await getUserId()
  if (!userId) redirect('/signin')

  const { data: team } = await supabase
    .from('teams')
    .select('id, academy_id, name, age_group, season, status, external_ref, skip_import')
    .eq('id', teamId)
    .maybeSingle()

  if (!team) notFound()

  const [{ data: link }, { data: members }, { data: players }] = await Promise.all([
    supabase
      .from('join_links')
      .select('id, token, code, role, max_uses, use_count, expires_at')
      .eq('team_id', teamId)
      .is('revoked_at', null)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('team_members')
      .select('profile_id, role, profiles(full_name)')
      .eq('team_id', teamId),
    supabase
      .from('players')
      .select(
        'id, full_name, shirt_size, shorts_size, socks_size, official_status, ff_number, player_guardians(profiles(full_name))'
      )
      .eq('team_id', teamId)
      .order('full_name'),
  ])

  const h = await headers()
  // The canonical site, never the request host. A join link goes into a
  // WhatsApp group and has to keep working after the next deploy.
  const origin = siteUrl()
  const joinUrl = link ? `${origin}/join/${link.token}` : null

  // Rendered here rather than in the browser: it is a static image of a
  // string we already have, so there is no reason to ship a QR library to
  // every phone that opens this page.
  const qrSvg = joinUrl
    ? await QRCode.toString(joinUrl, { type: 'svg', margin: 1, width: 220, color: { dark: '#0B0B0C', light: '#ffffff' } })
    : null

  const playerNames = (players ?? []).map((p) => p.full_name)

  return (
    <AppShellPage
      title={team.name}
      meta={`${team.age_group} · ${team.season}${team.status === 'ended' ? ' · season ended' : ''}`}
      back="/admin/teams"
      action={<AddPlayers teamId={team.id} academyId={team.academy_id} existing={playerNames} />}
    >
      <div className="p-4">

      <JoinLinkPanel
        teamId={team.id}
        academyId={team.academy_id}
        link={link ? { id: link.id, url: joinUrl!, code: link.code, useCount: link.use_count, maxUses: link.max_uses, expiresAt: link.expires_at } : null}
        qrSvg={qrSvg}
        adult={isAdultAgeGroup(team.age_group)}
      />

      {/* 0261: a captain's team's code — only a team entered by a captain has one. */}
      <WhenOn feature="team_creator"><JoinCodePanel teamId={team.id} /></WhenOn>

      {/* 0250: the squad's weekly training and its pitch, the line the
          calendar and "Publish teams" carry. */}
      <WhenOn feature="venues"><TrainingSlot teamId={team.id} academyId={team.academy_id} /></WhenOn>

      {/* 0252: the squad's duty roster — oranges, linesperson, kit wash, by turns. */}
      <WhenOn feature="duty_roster"><DutiesPanel teamId={team.id} /></WhenOn>

      <BulkInvite teamId={team.id} academyId={team.academy_id} />

      {/* The lean app: the squad page is who is in it and how to bring
          them in. Form and stats are the game page's; who is coming and
          the register are one line that opens. The division table is here
          in both (Joey, 2 Dec 2026), as well as on the game. */}
      <FullOnly>
        <FormStrip teamId={team.id} />
      </FullOnly>

      {/* hiro item 1: the leagues and tournaments this squad plays in, one tap to the table (the club's switch). */}
      <SquadPlaysIn teamId={team.id} academyId={team.academy_id} />

      <DivisionTable teamId={team.id} />

      <FullOnly>
        <TeamStats teamId={team.id} />
      </FullOnly>

      {/* hiro item 26: a season's minutes per player, from the match board (the club's switch and the team's Coach Pro). */}
      <TeamMinutes teamId={team.id} orgId={team.academy_id} />
      {/* hiro item 21: the squad's leaderboard, for its staff (the club's switch; none for the youngest by default). */}
      <TeamLeaderboard teamId={team.id} orgId={team.academy_id} />
      {/* hiro item 17: the squad's rooms by audience — parents only, players only, coaches only (the club's switch). */}
      <WhenOn feature="chat_groups"><TeamRooms teamId={team.id} /></WhenOn>
      {/* hiro item 19: an alert in the club's name to this squad's people. */}
      <WhenOn feature="branded_alerts">
        <Link href={`/admin/alerts?team=${team.id}`} className="btn-quiet mt-6 block w-full text-center" data-alert-squad>Send this squad an alert</Link>
      </WhenOn>
      {/* hiro item 29: who is standing down after a head knock, with the return steps. */}
      <TeamStandDowns teamId={team.id} orgId={team.academy_id} />
      {/* hiro item 35: the squad in one view. */}
      <ProEntry teamId={team.id} orgId={team.academy_id} feature="coach_dashboard" href={`/admin/teams/${team.id}/dashboard`} mark="dashboard"
        title="Coach dashboard" what="Attendance, testing, load and plans in one view." line="The coach dashboard is part of Coach Pro." />
      {/* hiro item 30: the squad's playbook. */}
      <PlaybookEntry teamId={team.id} orgId={team.academy_id} />
      {/* hiro item 32: the squad's fitness testing. */}
      <ProEntry teamId={team.id} orgId={team.academy_id} feature="fitness_testing" href={`/admin/teams/${team.id}/fitness`} mark="fitness"
        title="Fitness testing" what="Beep, sprints and agility for the squad." line="Fitness testing is part of Coach Pro." />
      {/* hiro item 33: the squad's training load. */}
      <ProEntry teamId={team.id} orgId={team.academy_id} feature="training_load" href={`/admin/teams/${team.id}/load`} mark="load"
        title="Training load" what="Effort after sessions, week by week." line="Training load is part of Coach Pro." />

      <LeanFold title="Who's coming">
        <AvailabilityGrid teamId={team.id} />
      </LeanFold>

      <LeanFold title="Attendance">
        <AttendancePanel academyId={team.academy_id} teamId={team.id} />
      </LeanFold>

      <section className="mt-7">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-2">
          Players · {players?.length ?? 0}
        </h2>
        <FullOnly>
        {/*
          Said ONCE, here, instead of seventeen times down the list. The
          per-player control is still on every row; this is the number a
          club acts on, and it is the one that tells them whether a kit
          order is safe to place.
        */}
        {(() => {
          const sized = (players ?? []).filter(
            (p) => p.shirt_size || p.shorts_size || p.socks_size
          ).length
          const total = players?.length ?? 0
          if (total === 0 || sized === total) return null
          return (
            <p className="mb-2 text-xs" style={{ color: 'var(--maybe)' }}>
              {sized} of {total} have kit sizes —{' '}
              <Link href="/admin/kit" className="underline underline-offset-2">
                see the kit list
              </Link>
            </p>
          )
        })()}
        {/* The number that decides whether the squad can take the field on
            Saturday. Families are reminded a fortnight before round one. */}
        {(() => {
          const total = players?.length ?? 0
          const eligible = (players ?? []).filter(
            (p) => p.official_status === 'registered' || p.official_status === 'not_required'
          ).length
          if (total === 0 || eligible === total) return null
          return (
            <p className="mb-2 text-xs" style={{ color: 'var(--maybe)' }}>
              {total - eligible} of {total} not yet registered with PlayFootball
            </p>
          )
        })()}
        </FullOnly>
        <div className="rounded-xl border border-[var(--line)]">
          {(players ?? []).map((p, i) => (
            <div key={p.id} className={`p-3 ${i > 0 ? 'border-t border-[var(--line-2)]' : ''}`}>
              <div className="font-medium">{p.full_name}</div>
              <div className="text-sm text-ink-2">{guardianNames(p.player_guardians) || 'No guardian linked'}</div>
              <FullOnly>
              {/* Here because there is no player screen to put it behind,
                  and a size nobody can record is a size nobody can count. */}
              <KitSizes
                playerId={p.id}
                sizes={{
                  shirt_size: p.shirt_size,
                  shorts_size: p.shorts_size,
                  socks_size: p.socks_size,
                }}
              />
              <OfficialStatusControl
                playerId={p.id}
                status={(p.official_status ?? 'unknown') as OfficialStatus}
                ffNumber={p.ff_number}
              />
              {/* W-02: a knock to the head keeps them off every sheet until the club accepts a clearance. */}
              <ConcussionPanel playerId={p.id} academyId={team.academy_id} role="coach" compact />
              <Link href={`/card/${p.id}`} className="mt-0.5 block text-xs underline underline-offset-2 text-ink-3">
                Player card
              </Link>
              </FullOnly>
              <LeanOnly>
                <Link href={`/card/${p.id}`} className="tap mt-0.5 inline-block text-sm font-semibold" style={{ color: 'var(--brand-text)' }} aria-label={`Open ${p.full_name}`}>
                  Open ›
                </Link>
              </LeanOnly>
            </div>
          ))}
          {(players ?? []).length === 0 && (
            <p className="p-4 text-center text-sm text-ink-2">
              No players yet. They are added as families join.
            </p>
          )}
        </div>
      </section>

      <LeanFold title={`People · ${members?.length ?? 0}`}>
      <section className="mt-6">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-2">
          People · {members?.length ?? 0}
        </h2>
        <div className="rounded-xl border border-[var(--line)]">
          {(members ?? []).map((m, i) => (
            <div key={m.profile_id} className={`flex items-center gap-2 p-3 ${i > 0 ? 'border-t border-[var(--line-2)]' : ''}`}>
              <span className="flex-1 font-medium">{nameOf(m.profiles)}</span>
              <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-xs capitalize text-ink-2">{m.role}</span>
            </div>
          ))}
        </div>
      </section>

      </LeanFold>

      {/*
        Folded, because these are things a club sets ONCE — what the league
        calls this squad, and ending its season — and they were sitting open
        at the bottom of a page that already lists seventeen players and
        eighteen parents. A coach scrolls past thirty-five names to reach two
        forms they will use twice a year.

        Not hidden in a menu: one line, one tap, and the summary says what is
        inside it.
      */}
      <details className="mt-7 rounded-xl border" style={{ borderColor: 'var(--line)' }}>
        <summary
          className="cursor-pointer px-4 py-3 text-sm font-semibold"
          style={{ color: 'var(--brand-text)' }}
        >
          Squad settings
        </summary>
        <div className="px-4 pb-4">
          <LeagueName
            teamId={team.id}
            name={team.name}
            externalRef={team.external_ref}
            skipImport={team.skip_import}
          />

          <SeasonControl teamId={team.id} status={team.status} />
        </div>
      </details>
      </div>
    </AppShellPage>
  )
}

function nameOf(rel: unknown): string {
  const one = Array.isArray(rel) ? rel[0] : rel
  return (one as { full_name?: string } | null)?.full_name ?? 'Unnamed'
}

function guardianNames(rel: unknown): string {
  if (!Array.isArray(rel)) return ''
  return rel.map((g) => nameOf((g as { profiles: unknown }).profiles)).filter(Boolean).join(', ')
}
