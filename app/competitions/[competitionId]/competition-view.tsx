'use client'

import { DivisionSettings } from './division-settings'
import { WhenOn } from '@/components/when-on'
import { DisciplineTab } from './discipline-tab'
import { RefereesTab } from './referees-tab'
import { LeagueOfficials } from './league-officials'
import { ReportsCard } from './reports-card'
import { EntriesAndFees, ClubFees, ClubLevy } from './entries-and-fees'
import { CompetitionPeople } from './competition-people'
import { ChangeRequests, ProposeChange } from './change-requests'
import { CallOffDay, FixtureOps } from './match-day-ops'
import { MatchDayDashboard } from './match-day-dashboard'
import { DrawCheck } from './draw-check'
import { CompetitionSetup, type CompetitionSetupData } from './competition-setup'
import { Nominations, MyNominations } from './nominations'
import { RoundTools } from './round-tools'
import { TeamClaims } from './team-claims'
import { ScoreList } from './score-list'
import { useSimple } from '@/lib/simple'

import Link from 'next/link'
import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { useFeatures } from '@/lib/features'
import { LadderBreakdownSheet, type Breakdown } from '@/components/ladder-breakdown'
import { createClient } from '@/lib/supabase/client'

export type Fixture = {
  fixture_id: string
  starts_at: string | null
  field_label: string | null
  division: string
  group_label: string | null
  round: string | null
  home_name: string | null
  away_name: string | null
  home_score: number | null
  away_score: number | null
  status: string
  can_score: boolean
  home_entry_id?: string | null
  away_entry_id?: string | null
  /** L-06: who is on it, from the run sheet — "Pat Lee, Sam Roy (AR)?" (a ? is still only asked). */
  referees?: string | null
}

export type LadderRow = {
  entry_id: string
  team_name: string
  group_label: string | null
  played: number
  won: number
  drawn: number
  lost: number
  goals_for: number
  goals_against: number
  goal_difference: number
  points: number
}

type Entry = { id: string; name: string; division: string; group: string | null; signedUp: boolean }

export function CompetitionView({
  competitionId, initialTab, initialDivision, mode, isOrganiser, areas = [], name, publication, divisions, setup = null, fixtures, ladders, entries, entriesOpen = false, status, kind, timezone,
}: {
  competitionId: string
  /** `?division=` — the division to open on (a club's "plays in" link lands on its own table, hiro item 1). */
  initialDivision?: string | null
  /** The competition's type; a tournament or gala day gets the lean app's one-tap score list (0317). */
  kind?: string | null
  /** The organiser's timezone, for the score list's times. */
  timezone?: string | null
  /** 0279: 'active' or 'ended' — a finished season is read-only, and says so. */
  status?: string | null
  /** The tab to open first, from `?tab=`; anything unknown opens the first. */
  initialTab?: string
  mode: string
  isOrganiser: boolean
  /** L-13: 'staff', 'competition', 'referees', 'discipline', 'grounds' — what this person may run here. */
  areas?: string[]
  /** L-16: whether teams may ask to enter from the public page. */
  entriesOpen?: boolean
  name: string
  /** Null until 0079 is applied, which is how the control stays hidden. */
  publication: { slug: string | null; publishedAt: string | null } | null
  divisions: string[]
  /** 0287: the organiser's setup steps; the Setup tab shows first until the competition is published. */
  setup?: CompetitionSetupData | null
  fixtures: Fixture[]
  ladders: Record<string, LadderRow[]>
  entries: Entry[]
}) {
  // In comms-only mode the draw and the ladder live in whatever software the
  // organiser already uses. Showing empty versions here would invite someone
  // to fill them in and create a second, wrong answer.
  const commsOnly = mode === 'comms_only'
  // 0317: in the lean app a tournament's run sheet is the day's games, one tap per goal.
  const simple = useSimple()
  const lean = simple && !commsOnly && (kind === 'tournament' || kind === 'gala_day')
  // 0287: until the competition is published its organiser lands on Setup —
  // the steps in order with what is missing; the normal tabs after.
  const showSetup = isOrganiser && !commsOnly && Boolean(setup) && !setup?.published
  // The lean app: cards and referees are features a league adds (More → Add
  // features); in the full app both are always on.
  const { on: featureOn } = useFeatures()
  const tabs: readonly string[] = (commsOnly
    ? ['send', 'clubs']
    : showSetup
      ? ['setup', 'run', 'ladder', 'discipline', 'referees', 'clubs', 'send']
      : ['run', 'ladder', 'discipline', 'referees', 'clubs', 'send']
  ).filter((t) => (t !== 'discipline' || featureOn('discipline')) && (t !== 'referees' || featureOn('referees')))

  // The tab asked for is kept even while it is not offered yet: Cards and Refs
  // arrive with the club's features, a moment after the first frame, and a
  // link to `?tab=discipline` must still open Cards once they do.
  const [tabState, setTab] = useState<string>(initialTab ?? tabs[0])
  // Publishing takes the Setup tab away; whatever was open falls to the first.
  const tab = tabs.includes(tabState) ? tabState : tabs[0]
  const [division, setDivision] = useState(initialDivision && divisions.includes(initialDivision) ? initialDivision : divisions[0] ?? '')

  const LABEL: Record<string, string> = {
    setup: 'Setup', run: simple ? 'Games' : 'Run sheet', ladder: 'Ladder', discipline: 'Cards', referees: 'Refs', clubs: 'Clubs', send: 'Notices',
  }

  return (
    <div>
      {/* 0279: the league's seasons, newest first; a finished one is read in full, read-only. */}
      {featureOn('past_seasons') && <SeasonSwitcher competitionId={competitionId} tab={tab} status={status ?? null} canEnd={areas.includes('competition') || areas.includes('staff') || isOrganiser} />}
      {commsOnly && (
        <p className="border-b border-[var(--line-2)] bg-[var(--surface-3)] px-4 py-2 text-xs text-ink-2">
          Run elsewhere. Squadroom carries the messages and the reminders — the draw and the
          ladder stay where the organiser keeps them.
        </p>
      )}

      {/* 0317: "This is my team" from a shared link, waiting for the organiser's one tap. */}
      {isOrganiser && !commsOnly && <TeamClaims competitionId={competitionId} />}

      <div className="flex gap-1 border-b border-[var(--line)] p-2">
        {tabs.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`flex-1 rounded-lg py-2 font-medium ${tabs.length > 6 ? 'px-0.5 text-xs' : 'text-sm'}`}
            style={tab === t ? { background: 'var(--brand-soft)', color: 'var(--brand-text)' } : { color: 'var(--ink-2)' }}
          >
            {LABEL[t]}
          </button>
        ))}
      </div>

      {divisions.length > 1 && tab !== 'clubs' && tab !== 'discipline' && tab !== 'send' && tab !== 'setup' && !(lean && tab === 'run') && (
        <div className="flex gap-2 overflow-x-auto border-b border-[var(--line-2)] px-4 py-2">
          {divisions.map((d) => (
            <button
              key={d}
              onClick={() => setDivision(d)}
              className="flex-none rounded-full border px-3 py-1 text-xs font-medium"
              style={division === d
                ? { background: 'var(--brand)', borderColor: 'var(--brand)', color: 'var(--brand-ink)' }
                : { borderColor: 'var(--line)', color: 'var(--ink-2)' }}
            >
              {d}
            </button>
          ))}
        </div>
      )}

      {tab === 'setup' && setup && (
        <CompetitionSetup
          setup={setup}
          competitionId={competitionId}
          divisions={divisions}
          onTab={setTab}
          publish={publication ? <PublishPublicly competitionId={competitionId} name={name} slug={publication.slug} publishedAt={publication.publishedAt} /> : null}
          rules={divisions.length > 0 ? <DivisionSettings competitionId={competitionId} divisions={divisions} /> : null}
        />
      )}
      {tab === 'run' && lean && (
        <ScoreList
          competitionId={competitionId}
          fixtures={fixtures}
          timezone={timezone}
          more={
            <RunSheet
              competitionId={competitionId}
              isOrganiser={isOrganiser}
              grounds={areas.includes('grounds')}
              division={division}
              fixtures={fixtures.filter((f) => divisions.length <= 1 || f.division === division)}
            />
          }
        />
      )}
      {tab === 'run' && !lean && (
        <>
          {/* L-26: the league's live list, for whoever runs any part of it. */}
          {areas.length > 0 && !commsOnly && <MatchDayDashboard competitionId={competitionId} />}
          <RunSheet
            competitionId={competitionId}
            isOrganiser={isOrganiser}
            grounds={areas.includes('grounds')}
            division={division}
            fixtures={fixtures.filter((f) => divisions.length <= 1 || f.division === division)}
          />
        </>
      )}
      {tab === 'ladder' && (
        <Ladder rows={ladders[division] ?? []} competitionId={competitionId} division={division} isOrganiser={isOrganiser} />
      )}
      {tab === 'discipline' && <DisciplineTab competitionId={competitionId} isOrganiser={areas.includes('discipline')} />}
      {tab === 'referees' && <RefereesTab competitionId={competitionId} division={division} isOrganiser={areas.includes('referees')} />}
      {tab === 'clubs' && (
        <>
          {/*
            The step that was missing. /competitions/[id]/invite has existed
            since the competition work and nothing in the product linked to
            it — so an organiser who had just built a draw had no way to ask
            anybody to play in it.

            That is not a cosmetic gap. CLAUDE.md puts the whole commercial
            case for Tournament Mode on this one action: running a tournament
            here puts twenty other academies' coaches and parents into the
            product in a day, and it cannot happen if the invite screen is
            reachable only by typing a URL.

            Above the club list, because a list with nothing in it is exactly
            when an organiser needs this.
          */}
          {isOrganiser && (
            <Link
              href={`/competitions/${competitionId}/invite`}
              className="mb-3 block rounded-xl border px-4 py-3 text-sm font-semibold"
              style={{ borderColor: 'var(--brand)', color: 'var(--brand-text)' }}
            >
              {entries.length === 0
                ? 'Invite clubs to enter →'
                : `Invite more clubs →`}
            </Link>
          )}
          {areas.includes('staff') && <LeagueOfficials competitionId={competitionId} />}
          {/* 0235: the Clubs chat and the people you may message — league staff and the clubs' heads. */}
          <CompetitionPeople competitionId={competitionId} />
          {isOrganiser && !commsOnly && <EntriesAndFees competitionId={competitionId} divisions={divisions} entriesOpen={entriesOpen} />}
          {/* L-27: clubs propose a division per team; the league sets it. */}
          {isOrganiser && !commsOnly && <Nominations competitionId={competitionId} />}
          {!isOrganiser && !commsOnly && <MyNominations competitionId={competitionId} />}
          {!isOrganiser && <ClubFees competitionId={competitionId} />}
          {!isOrganiser && <ClubLevy competitionId={competitionId} />}
          {!commsOnly && <WhenOn feature="fixture_flowing"><ChangeRequests competitionId={competitionId} /></WhenOn>}
          {!commsOnly && <ReportsCard competitionId={competitionId} referees={areas.includes('referees')} />}
          {isOrganiser && publication && (
            <PublishPublicly
              competitionId={competitionId}
              name={name}
              slug={publication.slug}
              publishedAt={publication.publishedAt}
            />
          )}
          {/* L-01: the organiser's rules per division — points, tie-break,
              whether scores and the ladder are public, match length. */}
          {isOrganiser && !commsOnly && divisions.length > 0 && (
            <DivisionSettings competitionId={competitionId} divisions={divisions} />
          )}
          <Clubs entries={entries} />
        </>
      )}
      {tab === 'send' && <Notices competitionId={competitionId} competitionName={name} isOrganiser={isOrganiser} />}
    </div>
  )
}

function RunSheet({
  competitionId, isOrganiser, grounds = isOrganiser, division, fixtures,
}: {
  competitionId: string
  isOrganiser: boolean
  /** L-13: may call off, postpone, reschedule, forfeit. */
  grounds?: boolean
  division: string
  fixtures: Fixture[]
}) {
  const router = useRouter()
  const [editing, setEditing] = useState<string | null>(null)
  const [home, setHome] = useState('')
  const [away, setAway] = useState('')
  const [busy, setBusy] = useState(false)

  async function saveScore(id: string) {
    setBusy(true)
    const supabase = createClient()
    await supabase
      .from('fixtures')
      .update({
        home_score: Number(home),
        away_score: Number(away),
        status: 'final',
        score_entered_at: new Date().toISOString(),
      })
      .eq('id', id)
    setBusy(false)
    setEditing(null)
    router.refresh()
  }

  if (fixtures.length === 0) {
    return (
      <div className="p-5">
        <p className="rounded-xl bg-[var(--surface-2)] p-5 text-center text-sm text-ink-2">
          No draw yet.
        </p>
        {isOrganiser && <BuildDraw competitionId={competitionId} division={division} />}
        {isOrganiser && (
          <Link href={`/competitions/${competitionId}/import`} className="mb-2 block px-4 text-xs underline underline-offset-4 text-ink-2">
            Or import the draw from a file ›
          </Link>
        )}
      </div>
    )
  }

  // A gala day and a league season are read differently, so they are grouped
  // differently.
  //
  // A one-day competition is read by TIME: "what is on at 9:20, and on which
  // field" is the only question anyone asks while standing at a ground.
  //
  // A season is read by ROUND. Grouping it by kick-off produced ten sections
  // all headed "9:00 am" — every Sunday of an SPL division has the same
  // kick-off time, so the header distinguished nothing and the whole season
  // looked like one morning of 30 games.
  const dates = new Set(
    fixtures
      .filter((f) => f.starts_at)
      .map((f) => new Date(f.starts_at as string).toLocaleDateString('en-CA', { timeZone: SYDNEY }))
  )
  const byRound = dates.size > 1

  const slots = new Map<string, Fixture[]>()
  for (const f of fixtures) {
    const key = byRound
      ? (f.round ?? 'Not scheduled')
      : (f.starts_at ?? 'unscheduled')
    slots.set(key, [...(slots.get(key) ?? []), f])
  }

  return (
    <div>
      {isOrganiser && <SetUpFinals competitionId={competitionId} division={division} />}
      {/* L-24: the sanity check before the draw goes out, and "a field is out". */}
      {isOrganiser && <DrawCheck competitionId={competitionId} division={division} />}
      {/* L-28: a whole round at once — scores, a move, a call-off. */}
      {(isOrganiser || grounds) && <RoundTools competitionId={competitionId} division={division} fixtures={fixtures} grounds={grounds} />}
      {/* L-09: a wet Saturday in one tap. Every affected club's squad is
          told through the fixture → event → push chain, with the reason. */}
      {grounds && <CallOffDay competitionId={competitionId} />}

      {[...slots.entries()].map(([slot, games]) => (
        <section key={slot}>
          <h2 className="sticky top-0 flex items-baseline gap-2 border-b border-[var(--line-2)] bg-[var(--surface-3)]/95 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-ink-2 backdrop-blur">
            {byRound ? (
              <>
                <span>{slot}</span>
                {/* The weekend it is played on. A round number alone does not
                    tell anyone whether it has happened. */}
                <span className="font-normal normal-case tracking-normal text-ink-3">
                  {dayOf(games)}
                </span>
              </>
            ) : (
              <span>
                {slot === 'unscheduled'
                  ? 'Not scheduled'
                  : new Date(slot).toLocaleTimeString('en-AU', {
                      hour: 'numeric',
                      minute: '2-digit',
                      timeZone: SYDNEY,
                    })}
              </span>
            )}
          </h2>

          {games.map((f) => (
            <div key={f.fixture_id} className="border-b border-[var(--line-2)] px-4 py-2.5">
              <div className="flex items-center gap-2">
                <span className="w-14 flex-none text-xs tabular-nums text-ink-2">
                  {byRound && f.starts_at
                    ? new Date(f.starts_at).toLocaleTimeString('en-AU', {
                        hour: 'numeric',
                        minute: '2-digit',
                        timeZone: SYDNEY,
                      })
                    : f.field_label}
                </span>
                <span className="min-w-0 flex-1 text-sm">
                  <span className={f.status === 'final' && (f.home_score ?? 0) > (f.away_score ?? 0) ? 'font-semibold' : ''}>
                    {f.home_name}
                  </span>
                  <span className="text-ink-3"> v </span>
                  <span className={f.status === 'final' && (f.away_score ?? 0) > (f.home_score ?? 0) ? 'font-semibold' : ''}>
                    {f.away_name}
                  </span>
                </span>

                {f.status === 'final' ? (
                  <span className="flex-none text-sm font-bold tabular-nums" style={{ color: 'var(--brand-text)' }}>
                    {f.home_score}–{f.away_score}
                  </span>
                ) : f.can_score ? (
                  <button
                    onClick={() => { setEditing(f.fixture_id); setHome(''); setAway('') }}
                    className="flex-none rounded border border-[var(--line)] px-2 py-0.5 text-xs"
                  >
                    Score
                  </button>
                ) : (
                  <span className="flex-none text-xs text-ink-3">—</span>
                )}
              </div>

              {f.referees && (
                <p className="mt-0.5 text-xs text-ink-3">Ref: {f.referees}</p>
              )}

              {/* L-05: the sheets, events and both sides' scores live on the
                  match page; the Score button here stays as the organiser's
                  quick entry. */}
              <Link
                href={`/competitions/${competitionId}/match/${f.fixture_id}`}
                className="mt-1 inline-block text-xs underline underline-offset-2 text-ink-3"
              >
                Match sheet ›
              </Link>
              {f.can_score && !grounds && f.status === 'scheduled' && (
                <ProposeChange fixtureId={f.fixture_id} startsAt={f.starts_at} onDone={() => router.refresh()} />
              )}
              {grounds && (
                <FixtureOps
                  fixtureId={f.fixture_id}
                  status={f.status}
                  homeName={f.home_name ?? 'Home'}
                  awayName={f.away_name ?? 'Away'}
                  homeEntryId={f.home_entry_id ?? null}
                  awayEntryId={f.away_entry_id ?? null}
                />
              )}

              {editing === f.fixture_id && (
                <div className="mt-2 flex items-center gap-2">
                  <input value={home} onChange={(e) => setHome(e.target.value)} inputMode="numeric"
                         className="w-14 rounded-lg border border-[var(--line)] px-2 py-1.5 text-center tabular-nums" placeholder="0" />
                  <span className="text-ink-3">–</span>
                  <input value={away} onChange={(e) => setAway(e.target.value)} inputMode="numeric"
                         className="w-14 rounded-lg border border-[var(--line)] px-2 py-1.5 text-center tabular-nums" placeholder="0" />
                  <button
                    onClick={() => saveScore(f.fixture_id)}
                    disabled={busy || home === '' || away === ''}
                    className="flex-1 rounded-lg px-3 py-1.5 text-sm font-semibold text-brand-ink disabled:opacity-50"
                    style={{ background: 'var(--brand)' }}
                  >
                    Save
                  </button>
                  <button onClick={() => setEditing(null)} className="text-sm text-ink-2">Cancel</button>
                </div>
              )}
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}

/**
 * Every time on this screen is the competition's local time.
 *
 * Hard-coded to Sydney, as the rest of this screen already was. It is wrong
 * for a competition run from another state and that is a separate fix —
 * competitions have no timezone column, only academies do.
 */
const SYDNEY = 'Australia/Sydney'

/** "Sun 30 Aug" — the weekend a round is played on. */
function dayOf(games: Fixture[]) {
  const when = games.find((g) => g.starts_at)?.starts_at
  if (!when) return ''
  return new Date(when).toLocaleDateString('en-AU', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: SYDNEY,
  })
}

/**
 * A competition's Notices (Joey, 5 Nov 2026; 0213): one channel that
 * everyone in the competition is in, where the league posts to Everyone or
 * to Club staff only. Until 0213 is applied there is no such channel, and
 * the tab is the old broadcast to each club's coaches.
 */
function Notices({ competitionId, competitionName, isOrganiser }: { competitionId: string; competitionName: string; isOrganiser: boolean }) {
  const [channel, setChannel] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    ;(async () => {
      const { data, error } = await createClient()
        .from('channels')
        .select('id')
        .eq('type', 'notices')
        .eq('competition_id', competitionId)
        .maybeSingle()
      setChannel(error ? null : (data?.id ?? null))
    })()
  }, [competitionId])

  if (channel === undefined) return null
  if (!channel) return <Broadcast competitionId={competitionId} isOrganiser={isOrganiser} />

  return (
    <div className="p-5" data-notices-tab>
      <h2 className="font-semibold">{competitionName} Notices</h2>
      <p className="mt-1 text-sm text-ink-2">
        One place for everyone in the competition: every entered club&apos;s owners, admins and coaches, the
        families in every entered team, and the referees. {isOrganiser ? 'Each notice goes to Everyone or to Club staff only — you choose when you post.' : 'Only the league posts.'}{' '}
        Nobody in it sees anybody else, and nobody replies.
      </p>
      <Link
        href={`/chat/${channel}`}
        className="mt-3 block w-full rounded-xl px-4 py-3 text-center font-medium text-brand-ink"
        style={{ background: 'var(--brand)' }}
      >
        {isOrganiser ? 'Post a notice' : 'Open the notices'}
      </Link>
    </div>
  )
}

function Broadcast({ competitionId, isOrganiser }: { competitionId: string; isOrganiser: boolean }) {
  const [body, setBody] = useState('')
  const [sent, setSent] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!isOrganiser) {
    return (
      <p className="m-5 rounded-xl bg-[var(--surface-2)] p-5 text-center text-sm text-ink-2">
        Only the organiser can message every club.
      </p>
    )
  }

  async function send() {
    setBusy(true); setError(null); setSent(null)
    const supabase = createClient()
    const { data, error } = await supabase.rpc('broadcast_to_competition', {
      p_competition: competitionId, p_body: body.trim(),
    })
    setBusy(false)
    if (error) return setError(error.message)
    setSent(data as number)
    setBody('')
  }

  return (
    <div className="p-5">
      <h2 className="font-semibold">Message every club</h2>
      <p className="mt-1 text-sm text-ink-2">
        {/* Say exactly where it lands. An organiser about to tell forty clubs
            their Saturday is off should know what that does. */}
        This appears as an announcement in each club&apos;s own channel, from you. Clubs never
        see each other, and a muted channel still shows it.
      </p>

      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={4}
        placeholder="Round 12 is off — grounds closed. Details Monday."
        className="mt-3 w-full rounded-xl border border-[var(--line)] p-3 text-sm"
      />

      {error && <p className="mt-2 text-sm ">{error}</p>}
      {sent !== null && (
        <p className="mt-2 text-sm ">Delivered to {sent} {sent === 1 ? 'club' : 'clubs'}.</p>
      )}

      <button
        onClick={send}
        disabled={busy || body.trim().length === 0}
        className="mt-3 w-full rounded-xl px-4 py-3 font-medium text-brand-ink disabled:opacity-50"
        style={{ background: 'var(--brand)' }}
      >
        {busy ? 'Sending…' : 'Send to every club'}
      </button>
    </div>
  )
}

function SetUpFinals({ competitionId, division }: { competitionId: string; division: string }) {
  const router = useRouter()
  const [at, setAt] = useState('')
  // 0276: the top four of one table — two semi-finals, then a grand final on its own day.
  const [topFour, setTopFour] = useState(false)
  const [finalAt, setFinalAt] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function build() {
    if (!at) return setError('Pick a kick-off time.')
    setBusy(true); setError(null)
    const supabase = createClient()
    const { error } = await supabase.rpc('create_finals', {
      p_competition: competitionId, p_division: division,
      p_start_at: new Date(at).toISOString(),
      p_top: topFour ? 4 : 2,
      p_final_at: topFour && finalAt ? new Date(finalAt).toISOString() : undefined,
    })
    setBusy(false)
    if (error) return setError(error.message)
    router.refresh()
  }

  return (
    <div className="border-t border-[var(--line)] p-4">
      <h3 className="font-semibold">Set up the finals</h3>
      <p className="mt-0.5 text-sm text-ink-2">
        {/* The reassurance a coach actually wants before pressing it. */}
        Times and fields now; the teams fill themselves in as results come in.
      </p>
      <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)}
             className="mt-2 w-full rounded-xl border border-[var(--line)] px-3 py-2.5" aria-label="Finals kick-off" />
      <label className="mt-2 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={topFour} onChange={(e) => setTopFour(e.target.checked)} data-finals-top-four />
        Top four: two semi-finals, then a grand final
      </label>
      {topFour && (
        <label className="mt-2 block text-xs">
          <span className="text-ink-2">Grand final kicks off (blank: straight after the semi-finals)</span>
          <input type="datetime-local" value={finalAt} onChange={(e) => setFinalAt(e.target.value)}
                 className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2.5 text-sm" aria-label="Grand final kick-off" />
        </label>
      )}
      {error && <p className="mt-2 text-sm ">{error}</p>}
      <button onClick={build} disabled={busy}
              className="mt-2 w-full rounded-xl border border-[var(--line)] px-4 py-2.5 text-sm font-semibold disabled:opacity-50">
        {busy ? 'Setting up…' : 'Set up finals'}
      </button>
    </div>
  )
}

function BuildDraw({ competitionId, division }: { competitionId: string; division: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [date, setDate] = useState('')
  const [fields, setFields] = useState('Field 1, Field 2, Field 3, Field 4')
  const [gameMins, setGameMins] = useState('20')
  const [gapMins, setGapMins] = useState('5')
  // One day, or a round a week. 0081 added the second shape and nothing
  // exposed it, so a league season could only be built by a script.
  const [shape, setShape] = useState<'day' | 'weekly'>('day')
  // 0276: a season of two legs (home and away reversed), and the weeks the
  // league leaves out — school holidays, a long weekend.
  const [legs, setLegs] = useState<1 | 2>(1)
  const [skipDates, setSkipDates] = useState('')
  const [madeCount, setMadeCount] = useState<number | null>(null)
  // L-29: draw on a venue's pitches of this division's size, inside their
  // hours, instead of typed field names. The league's own grounds.
  const [venues, setVenues] = useState<{ id: string; name: string; pitches: number }[]>([])
  const [venueId, setVenueId] = useState('')
  const [fit, setFit] = useState<{ placed: number; overflow: number; size: string; pitches: string[]; venue: string } | null>(null)
  useEffect(() => {
    ;(async () => {
      const supabase = createClient()
      const { data: c } = await supabase.from('competitions').select('organiser_id').eq('id', competitionId).maybeSingle()
      if (!c) return
      const [{ data: v }, { data: p }] = await Promise.all([
        supabase.from('venues').select('id, name').eq('academy_id', c.organiser_id).order('name'),
        supabase.from('pitches').select('venue_id').eq('academy_id', c.organiser_id),
      ])
      const counts: Record<string, number> = {}
      for (const row of p ?? []) counts[row.venue_id] = (counts[row.venue_id] ?? 0) + 1
      setVenues((v ?? []).filter((x) => counts[x.id]).map((x) => ({ id: x.id, name: x.name, pitches: counts[x.id] })))
    })()
  }, [competitionId])

  /** The dates typed as "2027-04-17, 2027-04-24" (or one a line); undefined when none. */
  function skipList(): string[] | undefined {
    const list = skipDates.split(/[\s,;]+/).map((d) => d.trim()).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    return list.length ? list : undefined
  }

  async function build() {
    if (!date) return setError('Pick a start time.')
    setBusy(true)
    setError(null)
    const supabase = createClient()
    if (venueId) {
      const { data, error } = await supabase.rpc('generate_fixtures_on_pitches', {
        p_competition: competitionId, p_division: division, p_venue: venueId,
        p_first_date: date.slice(0, 10), p_game_mins: Number(gameMins), p_gap_mins: Number(gapMins),
        p_round_every_days: shape === 'weekly' ? 7 : 0,
        p_legs: shape === 'weekly' ? legs : 1,
        p_skip_dates: shape === 'weekly' ? skipList() : undefined,
      })
      setBusy(false)
      if (error) return setError(error.message)
      const r = data as unknown as { games: number; placed: number; overflow: number; size: string; pitches: string[]; venue: string }
      setMadeCount(r.games)
      setFit(r)
      router.refresh()
      return
    }
    const { data, error } = await supabase.rpc('generate_fixtures', {
      p_competition: competitionId,
      p_division: division,
      p_start_at: new Date(date).toISOString(),
      p_game_mins: Number(gameMins),
      p_gap_mins: Number(gapMins),
      p_fields: fields.split(',').map((f) => f.trim()).filter(Boolean),
      // 7 puts each round a week after the last; 0 packs everything into one
      // block of play, which is what a gala day is.
      p_round_every_days: shape === 'weekly' ? 7 : 0,
      p_legs: shape === 'weekly' ? legs : 1,
      p_skip_dates: shape === 'weekly' ? skipList() : undefined,
    })
    setBusy(false)
    if (error) return setError(error.message)
    setMadeCount(typeof data === 'number' ? data : null)
    router.refresh()
  }

  return (
    <div className="mt-4 rounded-xl border border-[var(--line)] p-4">
      <h3 className="font-semibold">Build the draw</h3>
      <p className="mt-0.5 text-sm text-ink-2">
        Every team plays every other in its group. Nobody is scheduled twice at once, and no field
        is double-booked — including by another division you drew earlier.
      </p>

      {/* The two shapes a competition comes in. A gala day and a season are
          the same round robin laid out differently, and the generator could
          only ever do the first. */}
      <div className="mt-3 flex gap-2">
        {([
          { value: 'day' as const, label: 'One day', hint: 'Gala day, cup, trials' },
          { value: 'weekly' as const, label: 'A round a week', hint: 'League season' },
        ]).map((o) => (
          <button
            key={o.value}
            onClick={() => setShape(o.value)}
            aria-pressed={shape === o.value}
            className="min-w-0 flex-1 rounded-xl border p-2.5 text-left"
            style={{
              borderColor: shape === o.value ? 'var(--brand)' : 'var(--line)',
              background: shape === o.value ? 'var(--surface-2)' : 'var(--surface)',
            }}
          >
            <span className="block text-sm font-medium">{o.label}</span>
            <span className="block text-xs text-ink-3">{o.hint}</span>
          </button>
        ))}
      </div>

      {shape === 'weekly' && (
        <div className="mt-3 rounded-xl border p-2.5" style={{ borderColor: 'var(--line)' }} data-draw-season>
          <div className="flex gap-2">
            {([
              { value: 1 as const, label: 'Once', hint: 'Each pair meets once' },
              { value: 2 as const, label: 'Home and away', hint: 'Twice; the second half reversed' },
            ]).map((o) => (
              <button key={o.value} onClick={() => setLegs(o.value)} aria-pressed={legs === o.value}
                      className="min-w-0 flex-1 rounded-xl border p-2 text-left"
                      style={{ borderColor: legs === o.value ? 'var(--brand)' : 'var(--line)', background: legs === o.value ? 'var(--surface-2)' : 'var(--surface)' }}>
                <span className="block text-sm font-medium">{o.label}</span>
                <span className="block text-xs text-ink-3">{o.hint}</span>
              </button>
            ))}
          </div>
          <label className="mt-2 block">
            <span className="text-xs font-semibold uppercase tracking-wide text-ink-2">Saturdays with no games</span>
            <input value={skipDates} onChange={(e) => setSkipDates(e.target.value)} placeholder="2027-04-17, 2027-04-24 — school holidays, a long weekend"
                   className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2.5 text-sm" aria-label="Saturdays with no games" />
            <span className="mt-1 block text-xs text-ink-3">Every later round moves on a week. Kick-off stays the same on the clock when daylight saving ends.</span>
          </label>
        </div>
      )}

      <label className="mt-3 block">
        <span className="text-xs font-semibold uppercase tracking-wide text-ink-2">
          {shape === 'weekly' ? 'First round kicks off' : 'First kick-off'}
        </span>
        <input type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)}
               className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2.5" />
      </label>

      {venues.length > 0 && (
        <label className="mt-3 block">
          <span className="text-xs font-semibold uppercase tracking-wide text-ink-2">Venue</span>
          <select value={venueId} onChange={(e) => setVenueId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2.5 text-sm" data-draw-venue>
            <option value="">Type the fields instead</option>
            {venues.map((v) => (
              <option key={v.id} value={v.id}>{v.name} · {v.pitches} {v.pitches === 1 ? 'pitch' : 'pitches'}</option>
            ))}
          </select>
        </label>
      )}
      {venues.length === 0 && (
        <label className="mt-3 block">
          {/* 0287: the grounds are one tap from here, and Back comes back. */}
          <Link href={`/admin/venues?back=${encodeURIComponent(`/competitions/${competitionId}?tab=run`)}`} className="text-xs text-ink-2 underline underline-offset-4" data-draw-no-venues>
            No grounds yet — add your venues and pitches, and the draw is laid onto them
          </Link>
          {venueId && (
            <span className="mt-1 block text-xs text-ink-3">
              On this division&apos;s size of pitch, inside each pitch&apos;s hours, around anything already booked.
              Families see their pitch on the game.
            </span>
          )}
        </label>
      )}

      {!venueId && (
        <label className="mt-3 block">
          <span className="text-xs font-semibold uppercase tracking-wide text-ink-2">
            {shape === 'weekly' ? 'Grounds in use each week' : 'Fields'}
          </span>
          <input value={fields} onChange={(e) => setFields(e.target.value)}
                 className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2.5 text-sm" />
          <span className="mt-1 block text-xs text-ink-3">
            {shape === 'weekly'
              ? 'Each round is laid out across these, a week after the last.'
              : 'Games fill these in parallel, back to back.'}
          </span>
        </label>
      )}

      <div className="mt-3 flex gap-3">
        <label className="flex-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-ink-2">Game (min)</span>
          <input value={gameMins} onChange={(e) => setGameMins(e.target.value)} inputMode="numeric"
                 className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2.5" />
        </label>
        <label className="flex-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-ink-2">Gap (min)</span>
          <input value={gapMins} onChange={(e) => setGapMins(e.target.value)} inputMode="numeric"
                 className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-2.5" />
        </label>
      </div>

      {error && (
        <p className="mt-2 rounded-lg p-2.5 text-sm"
           style={{ background: 'var(--no-bg)', color: 'var(--no)' }}>
          {error}
        </p>
      )}

      {madeCount !== null && !error && (
        <p className="mt-2 rounded-lg p-2.5 text-sm"
           style={{ background: 'var(--yes-bg)', color: 'var(--yes)' }}>
          {madeCount} {madeCount === 1 ? 'game' : 'games'} drawn
          {fit ? ` at ${fit.venue} on ${fit.pitches.join(', ')} (${fit.size} size)` : ''}.
          {fit && fit.overflow > 0 && ` ${fit.overflow} did not fit the pitches' hours and have no pitch yet — move them by hand.`}
        </p>
      )}

      <button onClick={build} disabled={busy}
              className="mt-3 w-full rounded-xl px-4 py-3 font-medium text-brand-ink disabled:opacity-50"
              style={{ background: 'var(--brand)' }}>
        {busy ? 'Building…' : shape === 'weekly' ? 'Build the season' : 'Build the draw'}
      </button>
    </div>
  )
}

function Ladder({
  rows, competitionId, division, isOrganiser,
}: {
  rows: LadderRow[]; competitionId: string; division: string; isOrganiser: boolean
}) {
  // L-10. Adjustments are rows with a reason, never an edit to a score; the
  // ladder function adds them, so every reader shows the same table. The
  // reasons are listed under it, because a deduction nobody can explain is
  // the first thing a club asks the league about.
  const router = useRouter()
  const [adjusting, setAdjusting] = useState<string | null>(null)
  const [points, setPoints] = useState('-3')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [adjError, setAdjError] = useState<string | null>(null)
  const [notes, setNotes] = useState<{ entry_id: string; points: number; reason: string }[]>([])
  // 0260: tap a row, see every point — where the organiser's switch is on.
  const [organiser, setOrganiser] = useState<string | null>(null)
  const features = useFeatures(organiser)
  const breakdownOn = Boolean(organiser) && features.on('ladder_breakdown')
  const [open, setOpen] = useState<LadderRow | null>(null)
  const fetchBreakdown = useCallback(async () => {
    if (!open) return null
    const { data } = await createClient().rpc('competition_ladder_breakdown', { p_competition: competitionId, p_division: division, p_entry: open.entry_id })
    return (data as unknown as Breakdown | null) ?? null
  }, [competitionId, division, open])

  useEffect(() => {
    ;(async () => {
      const supabase = createClient()
      const [{ data }, { data: comp }] = await Promise.all([
        supabase.from('ladder_adjustments').select('entry_id, points, reason').eq('competition_id', competitionId).eq('division', division).order('made_at'),
        supabase.from('competitions').select('organiser_id').eq('id', competitionId).maybeSingle(),
      ])
      setNotes(data ?? [])
      setOrganiser(comp?.organiser_id ?? null)
    })()
  }, [competitionId, division, rows])

  async function adjust(entryId: string) {
    setBusy(true)
    setAdjError(null)
    const { error } = await createClient().from('ladder_adjustments').insert({
      competition_id: competitionId, division, entry_id: entryId, points: Number(points), reason: reason.trim(),
    })
    setBusy(false)
    if (error) return setAdjError(error.message)
    setAdjusting(null)
    setReason('')
    router.refresh()
  }

  if (rows.length === 0) {
    return <p className="m-5 rounded-xl bg-[var(--surface-2)] p-5 text-center text-sm text-ink-2">Nothing to rank yet.</p>
  }

  const groups = new Map<string, LadderRow[]>()
  for (const r of rows) groups.set(r.group_label ?? '', [...(groups.get(r.group_label ?? '') ?? []), r])
  const nameOf = (id: string) => rows.find((r) => r.entry_id === id)?.team_name ?? '?'

  return (
    <div>
      {open && <LadderBreakdownSheet teamName={open.team_name} fetchBreakdown={fetchBreakdown} onClose={() => setOpen(null)} />}
      {notes.length > 0 && (
        <ul className="border-b px-4 py-2 text-xs text-ink-2" style={{ borderColor: 'var(--line-2)' }}>
          {notes.map((n, i) => (
            <li key={i}>
              <b>{nameOf(n.entry_id)}</b> {n.points > 0 ? `+${n.points}` : n.points} — {n.reason}
            </li>
          ))}
        </ul>
      )}
      {isOrganiser && adjusting && (
        <div className="flex flex-wrap items-center gap-1.5 border-b px-4 py-2 text-xs" style={{ borderColor: 'var(--line-2)' }}>
          <span className="font-semibold">{nameOf(adjusting)}</span>
          <input value={points} onChange={(e) => setPoints(e.target.value)} inputMode="numeric" className="w-12 rounded border px-1.5 py-1 text-center tabular-nums" style={{ borderColor: 'var(--line)' }} aria-label="Points" />
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="why — the record keeps it" className="min-w-0 flex-1 rounded border px-1.5 py-1" style={{ borderColor: 'var(--line)' }} aria-label="Reason" />
          <button onClick={() => adjust(adjusting)} disabled={busy || !reason.trim() || !Number(points)} className="rounded px-2 py-1 font-semibold text-brand-ink disabled:opacity-50" style={{ background: 'var(--brand)' }}>Apply</button>
          <button onClick={() => setAdjusting(null)} className="px-1">✕</button>
          {adjError && <span className="w-full" style={{ color: 'var(--no)' }}>{adjError}</span>}
        </div>
      )}
      {[...groups.entries()].map(([g, list]) => (
        <section key={g}>
          {g && (
            <h2 className="border-b border-[var(--line-2)] bg-[var(--surface-3)] px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-ink-2">
              Group {g}
            </h2>
          )}
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--line-2)] text-xs text-ink-2">
                <th className="p-2 text-left font-medium">Team</th>
                <th className="w-7 p-1 font-medium">P</th>
                <th className="w-7 p-1 font-medium">W</th>
                <th className="w-7 p-1 font-medium">D</th>
                <th className="w-7 p-1 font-medium">L</th>
                <th className="w-9 p-1 font-medium">GD</th>
                <th className="w-9 p-1 font-medium">Pts</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r, i) => (
                <tr key={r.entry_id} className="border-b border-[var(--line-2)]" data-ladder-row={r.entry_id}>
                  <td className="truncate p-2">
                    <span className="mr-1.5 text-xs text-ink-3">{i + 1}</span>
                    {breakdownOn ? (
                      <button onClick={() => setOpen(r)} className="tap text-left underline decoration-dotted underline-offset-4" data-ladder-breakdown-open={r.entry_id}>{r.team_name}</button>
                    ) : r.team_name}
                  </td>
                  <td className="p-1 text-center tabular-nums">{r.played}</td>
                  <td className="p-1 text-center tabular-nums">{r.won}</td>
                  <td className="p-1 text-center tabular-nums">{r.drawn}</td>
                  <td className="p-1 text-center tabular-nums">{r.lost}</td>
                  <td className="p-1 text-center tabular-nums">{r.goal_difference > 0 ? `+${r.goal_difference}` : r.goal_difference}</td>
                  <td className="p-1 text-center font-bold tabular-nums" style={{ color: 'var(--brand-text)' }}>
                    {r.points}
                    {isOrganiser && (
                      <button onClick={() => setAdjusting(r.entry_id)} className="ml-1 text-xs font-normal text-ink-3" aria-label={`Adjust ${r.team_name}`}>±</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      <p className="p-4 text-xs text-ink-2">
        {/* The spreadsheet says the same thing, and it is honest about it. */}
        Three points a win, one a draw. Split by goal difference, then goals for. Teams still level
        are shown level — settle it on the day.
      </p>
    </div>
  )
}

/**
 * Publish the draw, the results and the ladder where anybody can read them.
 *
 * This is how a child sees whether their team won, because children do not
 * get accounts (0078). It is also how twenty visiting clubs' parents see the
 * gala day draw without anyone installing anything — which is the acquisition
 * channel the whole tournament feature exists for.
 *
 * Opt-in per competition, and the warning is above the button rather than
 * after it: publishing is the one action in this product that puts something
 * on the open internet, and the organiser should read that before pressing it
 * and not afterwards.
 */
function PublishPublicly({
  competitionId, name, slug, publishedAt,
}: {
  competitionId: string
  name: string
  slug: string | null
  publishedAt: string | null
}) {
  const router = useRouter()
  const [value, setValue] = useState(slug ?? suggestSlug(name))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const live = Boolean(slug && publishedAt)
  const url = typeof window === 'undefined' ? '' : `${window.location.origin}/c/${slug}`

  async function publish() {
    setBusy(true)
    setError(null)
    const clean = suggestSlug(value)
    const { error } = await createClient()
      .from('competitions')
      .update({ public_slug: clean, published_at: new Date().toISOString() })
      .eq('id', competitionId)
    setBusy(false)
    if (error) {
      // A taken slug is the one failure worth translating. Everything else is
      // rarer than the cost of guessing at it.
      return setError(
        /duplicate|unique/i.test(error.message)
          ? `"${clean}" is taken. Try adding the year.`
          : error.message
      )
    }
    router.refresh()
  }

  async function unpublish() {
    setBusy(true)
    await createClient()
      .from('competitions')
      .update({ published_at: null })
      .eq('id', competitionId)
    setBusy(false)
    router.refresh()
  }

  if (live) {
    return (
      <div className="m-3.5 rounded-xl border p-3.5" style={{ borderColor: 'var(--line)' }}>
        <h3 className="text-sm font-semibold">Public page is live</h3>
        <p className="mt-0.5 text-xs text-ink-2">
          Anyone with this link can see the draw, the results and the ladder. No player names
          appear on it.
        </p>
        <p className="mt-2 break-all rounded-lg p-2 font-mono text-xs"
           style={{ background: 'var(--surface-2)' }}>
          {url}
        </p>
        <div className="mt-2.5 flex gap-2">
          <button
            onClick={async () => {
              await navigator.clipboard.writeText(url)
              setCopied(true)
              setTimeout(() => setCopied(false), 2000)
            }}
            className="flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold text-brand-ink"
            style={{ background: 'var(--brand)' }}
          >
            {copied ? 'Copied' : 'Copy link'}
          </button>
          <a
            href={`/c/${slug}`}
            target="_blank"
            rel="noreferrer"
            className="rounded-xl border px-4 py-2.5 text-sm"
            style={{ borderColor: 'var(--line)' }}
          >
            Open
          </a>
        </div>
        <EmbedSnippet url={url} name={name} />
        <button onClick={unpublish} disabled={busy}
                className="mt-2 text-xs underline underline-offset-4 text-ink-2">
          {busy ? 'Working…' : 'Take it down'}
        </button>
      </div>
    )
  }

  return (
    <div className="m-3.5 rounded-xl border p-3.5" style={{ borderColor: 'var(--line)' }}>
      <h3 className="text-sm font-semibold">Share this competition publicly</h3>
      <p className="mt-0.5 text-xs text-ink-2">
        A page with the draw, results and ladder that needs no account — for players, and for
        visiting clubs who are not on Squadroom. It shows clubs and scores, never a player&apos;s
        name.
      </p>
      <div className="mt-2.5 flex items-center gap-1.5">
        <span className="flex-none text-xs text-ink-3">/c/</span>
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="min-w-0 flex-1 rounded-lg border px-2.5 py-2 text-sm"
          style={{ borderColor: 'var(--line)' }}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
      </div>
      {error && <p className="mt-2 text-xs" style={{ color: 'var(--no)' }}>{error}</p>}
      <button
        onClick={publish}
        disabled={busy || !suggestSlug(value)}
        className="mt-2.5 w-full rounded-xl px-4 py-2.5 text-sm font-semibold text-brand-ink disabled:opacity-50"
        style={{ background: 'var(--brand)' }}
      >
        {busy ? 'Publishing…' : 'Publish'}
      </button>
    </div>
  )
}

/** The name, as a URL. Matches the check constraint 0079 puts on the column. */
function suggestSlug(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '')
}

function Clubs({ entries }: { entries: Entry[] }) {
  const waiting = entries.filter((e) => !e.signedUp).length
  return (
    <div>
      {waiting > 0 && (
        <p className="border-b border-[var(--line-2)]  px-4 py-2 text-xs " style={{ background: 'var(--maybe-bg)', color: 'var(--maybe)' }}>
          {waiting} {waiting === 1 ? 'club has' : 'clubs have'} not accepted their invitation yet. They
          are still on the draw.
        </p>
      )}
      {entries.map((e) => (
        <div key={e.id} className="flex items-center gap-2 border-b border-[var(--line-2)] px-4 py-2.5">
          <span className="min-w-0 flex-1 truncate text-sm">{e.name}</span>
          {e.group && <span className="flex-none text-xs text-ink-3">Group {e.group}</span>}
          <span className="flex-none text-xs" style={{ color: e.signedUp ? 'var(--yes)' : 'var(--ink-3)' }}>
            {e.signedUp ? 'in' : 'invited'}
          </span>
        </div>
      ))}
    </div>
  )
}

/**
 * L-12: the widget. One iframe tag a league pastes into its own website;
 * the embed page carries no header and no session, and is the one path the
 * site allows to be framed (next.config.ts).
 */
function EmbedSnippet({ url, name }: { url: string; name: string }) {
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<'ladder' | 'fixtures' | 'scorers'>('ladder')
  const [copied, setCopied] = useState(false)
  // The path is written out so test-navigation can see /c/[slug]/embed is linked.
  const [origin, slug] = url.split('/c/')
  const path = `/c/${slug}/embed?view=${view}`
  const src = `${origin}${path}`
  const snippet = `<iframe src="${src}" title="${name.replace(/"/g, '&quot;')}" width="100%" height="640" style="border:0;max-width:560px" loading="lazy"></iframe>`
  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="mt-2 block text-xs underline underline-offset-4 text-ink-2">
        Embed it on your website
      </button>
    )
  }
  return (
    <div className="mt-3 rounded-lg p-2.5" style={{ background: 'var(--surface-2)' }}>
      <div className="flex items-center gap-2 text-xs">
        <span className="text-ink-2">Show</span>
        <select value={view} onChange={(e) => setView(e.target.value as typeof view)} className="rounded-lg border bg-transparent px-2 py-1" style={{ borderColor: 'var(--line)' }}>
          <option value="ladder">Ladder</option>
          <option value="fixtures">Fixtures</option>
          <option value="scorers">Top scorers</option>
        </select>
        <button onClick={() => setOpen(false)} className="ml-auto text-ink-3">Close</button>
      </div>
      <p className="mt-2 break-all rounded-lg p-2 font-mono text-[0.6875rem]" style={{ background: 'var(--surface-3)' }}>
        {snippet}
      </p>
      <button
        onClick={async () => {
          await navigator.clipboard.writeText(snippet)
          setCopied(true)
          setTimeout(() => setCopied(false), 2000)
        }}
        className="mt-2 w-full rounded-lg px-3 py-2 text-xs font-semibold text-brand-ink"
        style={{ background: 'var(--brand)' }}
      >
        {copied ? 'Copied' : 'Copy the embed code'}
      </button>
      <p className="mt-1.5 text-[0.6875rem] text-ink-3">Paste it where you want the table. It updates itself; readers can pick a division.</p>
    </div>
  )
}


/**
 * 0279: the season switcher, the read-only badge, and the organiser's "end
 * the season". A finished season keeps every game, result and table for
 * good; the database refuses every write to it until the league reopens it.
 */
function SeasonSwitcher({ competitionId, tab, status, canEnd }: { competitionId: string; tab: string; status: string | null; canEnd: boolean }) {
  const router = useRouter()
  const [seasons, setSeasons] = useState<{ id: string; name: string; season: string | null; status: string; current: boolean; mine: boolean }[]>([])
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    ;(async () => {
      const { data } = await createClient().rpc('competition_seasons', { p_competition: competitionId })
      if (live) setSeasons((data as unknown as typeof seasons | null) ?? [])
    })()
    return () => { live = false }
  }, [competitionId])
  const ended = status === 'ended'
  async function end(reopen: boolean) {
    setBusy(true); setError(null)
    const supabase = createClient()
    const { error } = reopen
      ? await supabase.rpc('reopen_season', { p_competition: competitionId, p_note: 'Reopened from the competition page' })
      : await supabase.rpc('end_season', { p_competition: competitionId })
    setBusy(false); setConfirm(false)
    if (error) return setError(error.message)
    router.refresh()
  }
  if (seasons.length <= 1 && !ended && !canEnd) return null
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-[var(--line-2)] px-4 py-2 text-sm" data-season-bar>
      {seasons.length > 1 && (
        <label className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-ink-2">Season</span>
          <select value={competitionId} onChange={(e) => router.push(`/competitions/${e.target.value}?tab=${tab}`)}
                  className="rounded-lg border px-2 py-1 text-sm" style={{ borderColor: 'var(--line)' }} data-season-switcher>
            {seasons.map((s) => (
              <option key={s.id} value={s.id}>{s.name}{s.season && !s.name.includes(s.season) ? ` ${s.season}` : ''}{s.status === 'ended' ? ' · finished' : ''}</option>
            ))}
          </select>
        </label>
      )}
      {ended && <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold" style={{ background: 'var(--surface-2)', color: 'var(--ink-2)' }} data-season-ended>Season over · read-only</span>}
      {canEnd && !confirm && (
        <button onClick={() => setConfirm(true)} className="tap ml-auto text-xs underline underline-offset-2 text-ink-3" data-season-end>
          {ended ? 'Reopen the season' : 'End the season'}
        </button>
      )}
      {canEnd && confirm && (
        <span className="ml-auto flex items-center gap-2 text-xs">
          <span className="text-ink-2">{ended ? 'Reopen it for a correction?' : 'Every game, result and table is kept as it stands; nothing can change until it is reopened.'}</span>
          <button onClick={() => end(ended)} disabled={busy} className="rounded-lg px-2.5 py-1 font-semibold text-brand-ink disabled:opacity-50" style={{ background: 'var(--brand)' }} data-season-end-confirm>{ended ? 'Reopen' : 'End it'}</button>
          <button onClick={() => setConfirm(false)} className="rounded-lg border px-2.5 py-1" style={{ borderColor: 'var(--line)' }}>Keep</button>
        </span>
      )}
      {error && <p className="w-full text-xs" style={{ color: 'var(--no)' }}>{error}</p>}
    </div>
  )
}
