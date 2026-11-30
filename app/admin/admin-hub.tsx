'use client'

import { useState } from 'react'
import { useSimple } from '@/lib/simple'
import { MoreScreen } from '@/app/more/more'
import { WhenOn } from '@/components/when-on'
import Link from 'next/link'
import { useCurrentOrg } from '@/lib/use-current-org'
import { useScreen } from '@/lib/hooks/use-screen'
import { AppShellPage } from '@/components/shell-page'
import { AdminHubSkeleton } from '@/components/screen-skeletons'
import { useLeagueGames, type LeagueData } from '@/lib/hooks/use-league-games'
import { EnterTeam } from '@/app/competitions/enter-team'

type Counts = { pending: number; pendingRegistrations: number; pendingSignups: number }

/**
 * Whether this person has two-step sign-in on (S-07): the club's admins are
 * asked to. Asked again whenever the auth state changes — the wall (0231)
 * enrols a factor over this very screen, and the card must not go on asking.
 */
/**
 * Whether this organisation requires two-step sign-in of its owners and
 * admins (0231/0232). Null until known. Where it does, the wall has already
 * had them pass; where it does not — the clubs from before the rule — the
 * owner is reminded that it is theirs to turn on. Nobody is told to get an
 * authenticator app (Joey, 9 Nov 2026: optional, never required).
 */
/** What `admin_hub` (0274) answers in one call: the three queues and the two-step rule. */
type Hub = { pending: number; pending_registrations: number; pending_signups: number; two_step_required: boolean | null }

/**
 * Where running the club lives.
 *
 * These were all listed on the home screen, which made it long and made a
 * parent scroll past four things they cannot use. A coach comes to the Admin
 * tab when running the club is what they came to do.
 *
 * Which club: the one the browser is showing (lib/use-current-org). The
 * page used to take the first by name on the server, which for an owner of
 * several was the wrong one, and every link below then led into it.
 *
 * The usability pass (Joey, 29 Nov 2026 — "ease and simplicity"):
 *
 *  · The top of the page is what somebody does EVERY WEEK — who is waiting,
 *    the money, game day, a message to the club, the teams — and the other
 *    twenty rows are under four headings that open, closed until wanted.
 *    It was thirty rows in the order they were built.
 *  · ONE place for everyone waiting. There were five doors: two orange
 *    banners, "Requests", "Programs" (a count in its hint) and "Sign-ups
 *    from your register link". Now one row, one number, one screen
 *    (/admin/requests). Programs is still here, as what it is — setting up
 *    what the club offers and what it costs.
 *  · A LEAGUE gets a league's Admin: the draw, referees, results, the clubs
 *    entered, entry fees, notices — each opening that screen of its current
 *    competition — and none of a club's rows (kit, sponsors, club health,
 *    the new-season roll-up, rosters, programs…): it has no squads.
 *
 * Who sees what has not moved: an owner or admin everything, a coach who is
 * not staff only what the database lets them do, and anyone else a sentence.
 */
export function AdminHub() {
  // The lean app has no Admin tab: what is not a tab is under More, and a
  // back arrow that points here lands on that list (the simplicity rebuild).
  const simple = useSimple()
  return simple ? <MoreScreen /> : <AdminHubFull />
}

function AdminHubFull() {
  const org = useCurrentOrg()
  // One call, cached (0274; the "Feels instant" pass): the three queues and
  // whether the club requires two-step. It used to be three counts and a
  // fourth read, each its own trip, before an orange card could show — and
  // nothing kept between opens.
  const { data: hub } = useScreen<Hub>('admin_hub', { p_academy: org?.id }, { enabled: Boolean(org) })
  const counts: Counts | null = hub
    ? { pending: hub.pending, pendingRegistrations: hub.pending_registrations, pendingSignups: hub.pending_signups }
    : null
  const twoStepRequired = typeof hub?.two_step_required === 'boolean' ? hub.two_step_required : null
  // A league's own games, competitions and current competition (0298) —
  // 'off' for a club, 'none' for somebody in a league who does not run it.
  const league = useLeagueGames(org?.id)

  if (!org || league.state === 'loading') return <AdminHubSkeleton />

  const isCoach = org.role === 'owner' || org.role === 'admin' || org.role === 'coach'
  const isStaff = org.role === 'owner' || org.role === 'admin'

  if (league.state === 'ready') {
    return <LeagueAdmin orgId={org.id} orgName={org.name} isOwner={org.role === 'owner'} isStaff={isStaff} data={league.data} waiting={counts?.pending ?? 0} twoStepRequired={twoStepRequired} />
  }

  // A parent who lands here should be told, not shown an empty screen.
  if (!isCoach || league.state === 'none') {
    return (
      <AppShellPage title="Admin" meta={org.name} isStaff={false}>
        <p className="card m-4 p-6 text-center text-sm text-ink-2" data-org={org.id}>
          {league.state === 'none'
            ? 'This is for the people who run the league. Nothing for you here.'
            : 'This is for coaches and club admins. Nothing for you here.'}
        </p>
      </AppShellPage>
    )
  }

  const { pending, pendingRegistrations, pendingSignups } = counts ?? { pending: 0, pendingRegistrations: 0, pendingSignups: 0 }
  // One number for everyone waiting, whichever way they came in.
  const waiting = pending + pendingRegistrations + pendingSignups
  const waitingRow = (
    <Row
      href="/admin/requests"
      label="Registrations and requests"
      hint={waiting ? 'They see nothing until you decide' : 'Nobody waiting'}
      count={waiting}
      attr="waiting"
    />
  )

  return (
    <AppShellPage title="Admin" meta={`Running ${org.name}`} isStaff>
      <div className="p-3.5" data-org={org.id}>
        {/* S-07 (0231/0232): a club from before the rule does not yet ask its
            owners and admins for a code. Its owner is reminded, once per
            visit, that the switch is theirs — one way, in Club settings. */}
        {org.role === 'owner' && twoStepRequired === false && <TwoStepNag name={org.name} />}

        {isStaff ? (
          <>
            {/* What an owner does every week, first. */}
            <h2 className="eyebrow px-1 pb-2">This week</h2>
            <ul className="card mb-5 overflow-hidden" data-admin-weekly>
              {waitingRow}
              <Row href="/admin/payments" label="Collect payments" hint="Who owes, fees and entries, refunds" />
              {/* Big Club Mode item 9 (0251): the club's Saturday in one place. */}
              <WhenOn feature="game_day"><Row href="/admin/saturday" label="Game day" hint="Every game today by ground: called off, live, results, squads short" /></WhenOn>
              {/* Big Club Mode item 4 (0243): write once, pick who, see the reach, send. */}
              <Row href="/admin/message" label="Message the club" hint="Whole club, an age group, a team, the unpaid — reach shown first" />
              <Row href="/admin/teams" label="Teams and players" hint="Add a team, squads, join links" />
            </ul>

            {/* Everything else, under four headings that open. Closed by
                default: a row somebody uses twice a season should not be
                scrolled past every week. */}
            <Group title="Teams and grounds" hint="New season, venues, imports, rosters, kit">
              <Row href="/admin/season" label="New season" hint="Roll every squad up an age group, then chase re-registrations" />
              <Row href="/admin/venues" label="Venues and pitches" hint="Grounds, the pitch layout, hours, and which size each age group plays on" />
              {/* One row, not three: the import screen asks which kind of
                  file it is, where the answer is obvious. */}
              <Row href="/admin/import" label="Import fixtures or players" hint="A Dribl export, a spreadsheet, or a screenshot" />
              {/* Big Club Mode item 10 (0252): each ground's day and the squads' duties, with the gaps. */}
              <WhenOn feature="helpers"><Row href="/admin/rosters" label="Rosters" hint="Each ground's Saturday jobs and the squads' duties, with the gaps" /></WhenOn>
              <WhenOn feature="kit"><Row href="/admin/kit" label="Kit list" hint="What to order, and who has not been asked" /></WhenOn>
            </Group>

            <Group title="Competitions" hint="Tournaments, cups and gala days">
              <Row href="/competitions" label="Competitions" hint="The ones you are in, and the ones you run" />
              {/* Joey, 9 Nov 2026: an academy organises its own tournament or league;
                  the competition is made under the academy, which then gets the
                  organiser's tools for that competition only (as before). */}
              <Row href="/competitions/new" label="Organise a tournament or league" />
            </Group>

            <Group title="People and safety" hint="Members, roles, invites, checks, welfare, the log">
              <Row href="/admin/members" label="Members" hint="And who invited whom" />
              {/* Big Club Mode (0236): several roles per person, each with a
                  scope, and the log of who changed what. */}
              <Row href="/admin/roles" label="Roles" hint="President, Registrar, Treasurer, coordinators, team managers, Welfare officer" />
              <Row href="/admin/invites" label="Invites" />
              {/* Linked from here deliberately. A compliance screen nothing
                  points at is a compliance screen nobody opens. */}
              <Row href="/admin/clearances" label="Working With Children Checks" hint="Who is cleared, and who is running out" />
              <Row href="/admin/safeguarding" label="Welfare reports" hint="Messages and concerns families have reported — for the Welfare officer and the President" />
              <Row href="/admin/activity" label="Activity" hint="Who changed what, and when" />
            </Group>

            <Group title="Club set-up" hint="What you offer, your register link, sponsors, settings">
              {/* No count here any more: who is waiting is the row at the
                  top. This is the catalogue — what families can sign up to. */}
              <Row href="/admin/programs" label="Programs" hint="Set up what you offer and what it costs — squads, camps, trials, tours" />
              <Row href="/admin/registrations" label="Your register link" hint="Share it; past sign-ups and the spreadsheet" />
              {/* Big Club Mode item 5/12 (0247): the club's health in one
                  card — switchable, for a small academy that does not need it. */}
              <WhenOn feature="club_health"><Row href="/admin/health" label="Club health" hint="Families joined per squad, squads with nobody in front of them, checks running out, PlayFootball not done" /></WhenOn>
              <WhenOn feature="sponsors"><Row href="/admin/sponsors" label="Sponsors" hint="Your sponsors on the match centre and the share cards; Squadroom takes nothing" /></WhenOn>
              <Row href="/messages" label="Club messages" hint="What the club has sent you" />
              <Row href="/settings/academy" label="Club settings" hint="Colours, privacy, safeguarding" />
            </Group>
          </>
        ) : (
          <>
            {/* A coach who is not staff sees only what the database lets them
                do: their squads, the families waiting on them, the programs
                they decide registrations for, and a file to import for their
                squad. Rolling the season over, laying out grounds and
                starting a competition are the club's, and a row that ends in
                "only an admin can…" is a row that should not be there (Joey,
                4 Nov 2026). It is short, so nothing is folded away. */}
            <h2 className="eyebrow px-1 pb-2">Your squads</h2>
            <ul className="card mb-5 overflow-hidden">
              <Row href="/admin/teams" label="Teams and players" hint="Squads, seasons, join links" />
              {waitingRow}
              <Row href="/admin/programs" label="Programs" hint="Squads, camps, trials, tours — and what they cost" />
              <Row href="/admin/import" label="Import fixtures or players" hint="A Dribl export, a spreadsheet, or a screenshot" />
            </ul>

            <h2 className="eyebrow px-1 pb-2">Messages</h2>
            <ul className="card mb-5 overflow-hidden">
              <Row href="/admin/message" label="Message the club" hint="Whole club, a stream, an age group, a team, staff, the unpaid — with the reach shown before you send" />
              <Row href="/messages" label="Club messages" hint="What the club has sent you" />
            </ul>

            <h2 className="eyebrow px-1 pb-2">Competitions</h2>
            <ul className="card mb-5 overflow-hidden">
              <Row href="/competitions" label="Competitions" hint="Tournaments, cups and gala days" />
            </ul>
          </>
        )}
      </div>
    </AppShellPage>
  )
}

/**
 * A league's Admin.
 *
 * The six things a league does, first, each opening that screen of the
 * current competition — the one Home's "Run the league" strip is talking
 * about (most games this weekend, else the newest). With several
 * competitions on, the others are one row away. Then what a league shares
 * with a club — its people, its grounds, its settings — under headings that
 * open.
 *
 * Not here, because a league has no squads, families or shop of its own:
 * Teams and players, New season (the squad roll-up; a league's next season
 * is made from the competition), Import fixtures or players (the league's
 * import is on the draw), Programs, sign-ups from a register link, Collect
 * payments (a club's fees; a league's are its entry fees, above), Game day,
 * Rosters, Club health, Kit list, Sponsors, and "Message the club" (its
 * audiences are a club's: streams, age groups, the unpaid — a league speaks
 * through Notices).
 */
function LeagueAdmin({
  orgId, orgName, isOwner, isStaff, data, waiting, twoStepRequired,
}: {
  orgId: string
  orgName: string
  isOwner: boolean
  isStaff: boolean
  data: LeagueData
  /** People asking to join the league itself. */
  waiting: number
  twoStepRequired: boolean | null
}) {
  const [entering, setEntering] = useState(false)
  // No counts beside Referees and Results here: Home's strip has them, by
  // its own rule (home_jobs), and a second number worked out another way is
  // how one screen ends up disagreeing with the other.
  const comp = data.competitions.find((c) => c.id === data.current) ?? null
  const base = data.current ? `/competitions/${data.current}` : null
  const several = data.competitions.length > 1

  return (
    <AppShellPage title="Admin" meta={`Running ${orgName}`} isStaff>
      <div className="p-3.5" data-org={orgId} data-league-admin={data.current ?? ''}>
        {isOwner && twoStepRequired === false && <TwoStepNag name={orgName} />}

        <div className="sect px-1">
          <h2 className="eyebrow">Run the league</h2>
          {comp && <span className="truncate text-xs text-ink-3">{comp.name}</span>}
        </div>
        {base ? (
          <ul className="card mb-5 overflow-hidden">
            <Row href={`${base}?tab=run`} label="The draw" hint={data.weekend ? `${data.weekend} ${data.weekend === 1 ? 'game' : 'games'} this weekend · change a game, call off a day` : 'Build it, change a game, call off a day'} attr="draw" />
            <Row href={`${base}?tab=referees`} label="Referees" hint="Who is on each game, and the games with nobody yet" attr="referees" />
            <Row href={`${base}?tab=run`} label="Results and match sheets" hint="Enter a score, read both sheets, rule on a dispute" attr="results" />
            <Row href={`${base}?tab=clubs`} label="Clubs entered" hint="Who is in, invite more, the Clubs chat" attr="clubs" />
            <Row href={`${base}?tab=clubs#fees`} label="Entry fees" hint="What each club owes and has paid" attr="fees" />
            <Row href={`${base}?tab=send`} label="Notices" hint="Tell every club, family and referee at once" attr="notices" />
            {data.can_enter && (
              <li>
                <button onClick={() => setEntering(true)} className="row w-full justify-between text-left" data-enter-team-open>
                  <span className="min-w-0">
                    <span className="block truncate font-medium" style={{ color: 'var(--brand-text)' }}>+ Enter a team</span>
                    <span className="block truncate text-sm text-ink-3">Into a competition and a division</span>
                  </span>
                  <span className="flex-none text-lg text-ink-3">›</span>
                </button>
              </li>
            )}
            {several && <Row href="/competitions" label="All competitions" hint={`${data.competitions.length} running`} />}
          </ul>
        ) : (
          <div className="card mb-5 p-6 text-center">
            <p className="text-sm text-ink-2">No competition yet. Start one and its draw, referees and clubs appear here.</p>
            <Link href="/competitions/new" className="mt-3 inline-block rounded-xl px-4 py-2.5 text-sm font-semibold text-brand-ink" style={{ background: 'var(--brand)' }}>
              Start a competition
            </Link>
          </div>
        )}

        {isStaff && (
          <>
            <Group title="People and safety" hint="Members, roles, invites, checks, the log">
              <Row href="/admin/members" label="Members" hint="The people who run the league with you" />
              {base && <Row href={`${base}?tab=clubs`} label="Roles" hint="Competition manager, referee coordinator, discipline officer, ground manager" />}
              <Row href="/admin/requests" label="People asking to join" hint={waiting ? 'They see nothing until you decide' : 'Nobody waiting'} count={waiting} />
              <Row href="/admin/invites" label="Invites" />
              <Row href="/admin/clearances" label="Working With Children Checks" hint="Who is cleared, and who is running out" />
              <Row href="/admin/safeguarding" label="Welfare reports" hint="Messages and concerns people have reported" />
              <Row href="/admin/activity" label="Activity" hint="Who changed what, and when" />
            </Group>

            <Group title="Grounds" hint="Venues and pitches">
              <Row href="/admin/venues" label="Venues and pitches" hint="Grounds, the pitch layout, hours, and which size each age group plays on" />
            </Group>

            <Group title="League set-up" hint="Competitions, messages, two-step sign-in, colours">
              <Row href="/competitions" label="Competitions" hint="This season's and the ones before" />
              <Row href="/competitions/new" label="Start a competition" />
              <Row href="/messages" label="Messages" hint="What has been sent to you" />
              <Row href="/settings/academy" label="League settings" hint="Two-step sign-in, colours, privacy" />
            </Group>
          </>
        )}
      </div>

      {entering && (
        <EnterTeam competitions={data.competitions} current={data.current} onClose={() => setEntering(false)} />
      )}
    </AppShellPage>
  )
}

function TwoStepNag({ name }: { name: string }) {
  return (
    <Link href="/settings/academy" className="card mb-4 flex items-center gap-3 p-3.5 text-sm" style={{ borderColor: 'var(--brand)' }} data-two-step-nag>
      <span className="min-w-0 flex-1">
        <b className="block">Two-step sign-in is off for {name}</b>
        <span className="block text-xs text-ink-3">Owners and admins reach every family&apos;s details. Require a six-digit code by text when they sign in — trusted devices are asked once in 30 days.</span>
      </span>
      <span className="flex-none text-lg text-ink-3">›</span>
    </Link>
  )
}

/**
 * A heading that opens. The browser's own disclosure — no state, nothing to
 * remember, works with a keyboard and a screen reader as it stands — drawn
 * as a card whose first row is the heading.
 */
function Group({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <details className="card group mb-3 overflow-hidden" data-admin-group={title}>
      <summary className="row cursor-pointer list-none justify-between [&::-webkit-details-marker]:hidden" style={{ borderBottom: 0 }}>
        <span className="min-w-0">
          <span className="block truncate font-semibold">{title}</span>
          <span className="block truncate text-sm text-ink-3">{hint}</span>
        </span>
        <span aria-hidden className="flex-none text-lg text-ink-3 transition-transform group-open:rotate-90">›</span>
      </summary>
      <ul className="border-t" style={{ borderColor: 'var(--line-2)' }}>{children}</ul>
    </details>
  )
}

function Row({ href, label, hint, count = 0, attr }: { href: string; label: string; hint?: string; count?: number; attr?: string }) {
  return (
    <li>
      <Link href={href} className="row justify-between" data-admin-row={attr}>
        <span className="min-w-0">
          <span className="block truncate font-medium">{label}</span>
          {hint && <span className="block truncate text-sm text-ink-3">{hint}</span>}
        </span>
        <span className="flex flex-none items-center gap-2">
          {count > 0 && <span className="pill" data-admin-count>{count}</span>}
          <span className="text-lg text-ink-3">›</span>
        </span>
      </Link>
    </li>
  )
}
