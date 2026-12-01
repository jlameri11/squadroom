'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRoleRequestsWaiting } from '@/app/admin/requests/role-requests'
import { NewTeam, teamAdderFrom } from '@/app/admin/teams/new-team'
import { plainRefusal } from '@/lib/offline/outbox'
import { Block, LineLink, More, Quiet, whenLine } from './block'
import type { OwnerData, Waiting } from './types'

/** How many squads Home names before it hands over to the Teams tab. */
const TEAM_TILES = 6

/**
 * The owner's lean Home (Joey's brief, Part 1.3): registrations waiting,
 * teams, next fixtures — and nothing else.
 *
 * The same three blocks serve every hat that runs a club, trimmed by what
 * the database let that hat read: a Registrar gets the registrations and the
 * teams, a Treasurer (who decides no registration) leads with who owes
 * instead, and a block with nothing in it for them is not drawn at all.
 */
export function OwnerHome({ data, academyId, tz, onChanged }: { data: OwnerData; academyId: string; tz: string; onChanged: () => void }) {
  const adder = teamAdderFrom(data.access)
  const teams = data.teams ?? []
  const shown = teams.slice(0, TEAM_TILES)
  // Members asking for a role wait on the club too (a club that added role requests; nothing asked otherwise).
  const asking = useRoleRequestsWaiting(data.waiting ? academyId : null) ?? []

  return (
    <>
      {data.waiting ? (
        <Registrations key={data.waiting.rows.map((r) => r.id).join()} waiting={data.waiting} asking={asking} onChanged={onChanged} />
      ) : data.top_job ? (
        <Block id="job" title={data.top_job.label}>
          <div className="card overflow-hidden">
            <LineLink href={data.top_job.href} title={data.top_job.detail ?? data.top_job.label} data-home-job={data.top_job.id} />
          </div>
        </Block>
      ) : null}

      {(teams.length > 0 || adder) && (
        <Block
          id="teams"
          title="Teams"
          action={
            <span className="flex items-center gap-4">
              {teams.length > shown.length && <More href="/teams">All {teams.length}</More>}
              {adder && <NewTeam academyId={academyId} variant="text" label="+ Add team" adder={adder} onCreated={onChanged} />}
            </span>
          }
        >
          {teams.length === 0 ? (
            <p className="px-0.5 text-sm text-ink-3">No teams yet.</p>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {shown.map((t) => (
                <Link key={t.id} href={`/admin/teams/${t.id}`} className="card min-w-0 px-2.5 py-2.5 text-center" data-home-team={t.id}>
                  <span className="block truncate text-sm font-semibold" style={{ color: 'var(--brand-text)' }}>{t.name}</span>
                </Link>
              ))}
            </div>
          )}
        </Block>
      )}

      {data.fixtures.length > 0 && (
        <Block id="fixtures" title="Next fixtures" action={<More href="/calendar">All</More>}>
          <div className="card overflow-hidden">
            {data.fixtures.map((f) => (
              <LineLink
                key={f.id}
                href={`/calendar/${f.id}`}
                title={f.title}
                sub={[whenLine(f.starts_at, tz), f.team_name].filter(Boolean).join(' · ')}
                data-home-fixture={f.id}
              />
            ))}
          </div>
        </Block>
      )}
    </>
  )
}

/**
 * Registrations waiting: the number and the first three people.
 *
 * A family asking to join is approved right here — the row goes at once and
 * comes back with a sentence if the club's rules said no (the route is the
 * one Admin → Waiting uses, so nothing here is a second way to approve). A
 * registration to a program and a sign-up from the public link each need a
 * decision that is more than a tap (places, a squad, PlayFootball), so their
 * row opens exactly where that is made. Members asking for a role (0256) are
 * one more line, counted with the rest, that opens the same waiting screen —
 * a role is decided there, with its Working With Children Check beside it.
 */
function Registrations({ waiting, asking, onChanged }: { waiting: NonNullable<OwnerData['waiting']>; asking: { id: string; name: string }[]; onChanged: () => void }) {
  const [rows, setRows] = useState(waiting.rows)
  const [gone, setGone] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const registrations = waiting.count - gone
  const total = registrations + asking.length
  const nameless = rows.length > 0 && rows.every((r) => r.name === 'A registration')

  async function approve(row: Waiting) {
    const was = rows
    setError(null)
    setRows((r) => r.filter((x) => x.id !== row.id))
    setGone((n) => n + 1)
    const res = await fetch('/api/join/approve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestId: row.id, decision: 'approve' }),
    }).catch(() => null)
    if (!res || !res.ok) {
      const body = res ? await res.json().catch(() => ({})) : {}
      setRows(was)
      setGone((n) => n - 1)
      return setError(`${row.name}: ${plainRefusal(String(body.error ?? "that approval didn't go through. Try again."))}`)
    }
    // The next person in the queue takes the place of the one approved.
    onChanged()
  }

  if (total <= 0) return <Quiet id="registrations">No registrations waiting.</Quiet>

  return (
    <Block id="registrations" title="Registrations" count={total} action={<More href="/admin/requests">All</More>}>
      <div className="card overflow-hidden" data-home-waiting={total}>
        {nameless ? (
          // A hat that may decide registrations and may not read the children (a Registrar): the number, and where.
          <LineLink href="/admin/requests" title={`${registrations} waiting`} sub={[...new Set(rows.map((r) => r.detail).filter(Boolean))].join(', ')} data-home-waiting-row="all" />
        ) : rows.map((r) =>
          r.kind === 'join' ? (
            <div key={r.id} className="row min-h-[3rem] px-3.5 py-2" data-home-waiting-row={r.kind}>
              <Link href={r.href} className="min-w-0 flex-1">
                <span className="block truncate text-[0.9375rem] font-medium leading-snug">{r.name}</span>
                {r.detail && <span className="block truncate text-xs text-ink-3">{r.detail}</span>}
              </Link>
              <button
                onClick={() => void approve(r)}
                className="flex-none rounded-lg px-3 py-2 text-sm font-semibold text-brand-ink"
                style={{ background: 'var(--brand)' }}
                data-home-approve={r.id}
              >
                Approve
              </button>
            </div>
          ) : (
            <LineLink key={r.id} href={r.href} title={r.name} sub={r.detail} data-home-waiting-row={r.kind} />
          )
        )}
        {!nameless && registrations > rows.length && (
          <Link href="/admin/requests" className="row min-h-[2.75rem] px-3.5 py-2 text-sm font-semibold" style={{ color: 'var(--brand-text)' }}>
            {registrations - rows.length} more
            <span className="ml-auto flex-none text-lg text-ink-3" aria-hidden>›</span>
          </Link>
        )}
        {asking.length > 0 && (
          <LineLink
            href="/admin/requests"
            title={asking.length === 1 ? '1 role request' : `${asking.length} role requests`}
            sub={[...new Set(asking.map((a) => a.name))].join(', ')}
            data-home-waiting-row="role"
            data-home-role-requests={String(asking.length)}
          />
        )}
      </div>
      {error && <p className="mt-2 px-0.5 text-sm" style={{ color: 'var(--no)' }} role="alert">{error}</p>}
    </Block>
  )
}
