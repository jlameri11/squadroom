'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Sheet } from '@/components/sheet'
import { createClient } from '@/lib/supabase/client'
import { siteUrl } from '@/lib/site'
import type { LeagueCompetition } from '@/lib/hooks/use-league-games'

/**
 * "Enter a team": the league's version of a club's "Add team".
 *
 * A league has no squads of its own; what it adds is a team to a competition
 * and a division. This is the one-team form of the paste-a-list screen
 * (`/competitions/{id}/invite`) and goes through the same function,
 * `bulk_invite_clubs` — so the team is on the draw at once, the club gets a
 * link to claim it, and a club that never uses the link stays a name on the
 * sheet. Nothing here is a second way to enter a team.
 *
 * The competition is asked for only when the league has more than one on.
 */
export function EnterTeam({
  competitions,
  current,
  onClose,
  onEntered,
}: {
  competitions: LeagueCompetition[]
  /** The competition to start on: the one Home's strip is talking about. */
  current: string | null
  onClose: () => void
  onEntered?: () => void
}) {
  const [competitionId, setCompetitionId] = useState(competitions.find((c) => c.id === current)?.id ?? competitions[0]?.id ?? '')
  const competition = competitions.find((c) => c.id === competitionId) ?? null
  const divisions = competition?.divisions ?? []
  const [division, setDivision] = useState(divisions[0] ?? '')
  const [newDivision, setNewDivision] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ name: string; division: string; link: string } | null>(null)
  const [copied, setCopied] = useState(false)

  const NEW = '__new__'
  const chosen = divisions.length === 0 || division === NEW ? newDivision.trim() : division

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!competition || !name.trim() || !chosen) return
    setBusy(true)
    setError(null)
    const { data, error } = await createClient().rpc('bulk_invite_clubs', {
      p_competition: competition.id,
      p_division: chosen,
      p_clubs: [{ club_name: name.trim(), group_label: null }],
    })
    setBusy(false)
    if (error) {
      return setError(error.code === '42501' ? 'Only the people who run this competition can enter a team.' : "That didn't go through. Try again.")
    }
    const token = (data as unknown as { token?: string }[] | null)?.[0]?.token
    setDone({ name: name.trim(), division: chosen, link: token ? `${siteUrl()}/join-competition/${token}` : '' })
    onEntered?.()
  }

  if (competitions.length === 0) {
    return (
      <Sheet onClose={onClose}>
        <h2 className="display mb-2 text-xl">Enter a team</h2>
        <p className="text-sm text-ink-2">There is no competition to enter a team into yet.</p>
        <Link
          href="/competitions/new"
          className="mt-4 block rounded-xl px-4 py-3 text-center font-medium text-brand-ink"
          style={{ background: 'var(--brand)' }}
        >
          Start a competition
        </Link>
      </Sheet>
    )
  }

  if (done && competition) {
    return (
      <Sheet onClose={onClose}>
        <div data-team-entered>
          <h2 className="display mb-2 text-xl">{done.name} is in</h2>
          <p className="text-sm text-ink-2">
            Entered in {done.division}, {competition.name}. They are on the draw from now.
          </p>
          {done.link && (
            <>
              <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-ink-2">Send the club this link to claim the team</p>
              <p className="mt-1 break-all rounded-xl border border-[var(--line)] p-3 text-sm text-ink-2">{done.link}</p>
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(done.link)
                  } catch {}
                  setCopied(true)
                }}
                className="mt-2 w-full rounded-xl border px-4 py-3 text-sm font-semibold"
                style={{ borderColor: 'var(--brand)', color: 'var(--brand-text)' }}
              >
                {copied ? 'Copied' : 'Copy the link'}
              </button>
            </>
          )}
          <div className="mt-3 flex gap-2">
            <button
              onClick={() => {
                setDone(null)
                setName('')
                setCopied(false)
              }}
              className="flex-1 rounded-xl border border-[var(--line)] px-4 py-3 text-sm font-medium"
            >
              Enter another
            </button>
            <Link
              href={`/competitions/${competition.id}?tab=clubs`}
              className="flex-1 rounded-xl px-4 py-3 text-center text-sm font-medium text-brand-ink"
              style={{ background: 'var(--brand)' }}
            >
              See the clubs
            </Link>
          </div>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet onClose={onClose}>
      <form onSubmit={submit} data-enter-team>
        <h2 className="display mb-3 text-xl">Enter a team</h2>
        <div className="flex flex-col gap-3">
          {competitions.length > 1 && (
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold uppercase tracking-wide text-ink-2">Competition</span>
              <select
                value={competitionId}
                onChange={(e) => {
                  setCompetitionId(e.target.value)
                  setDivision(competitions.find((c) => c.id === e.target.value)?.divisions[0] ?? '')
                }}
                className="rounded-xl border border-[var(--line)] px-3 py-3"
                data-enter-competition
              >
                {competitions.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
          )}
          {competitions.length === 1 && <p className="-mt-1 text-sm text-ink-3">{competitions[0].name}</p>}

          {divisions.length > 0 && (
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold uppercase tracking-wide text-ink-2">Division</span>
              <select
                value={division}
                onChange={(e) => setDivision(e.target.value)}
                className="rounded-xl border border-[var(--line)] px-3 py-3"
                data-enter-division
              >
                {divisions.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
                <option value={NEW}>A new division…</option>
              </select>
            </label>
          )}
          {(divisions.length === 0 || division === NEW) && (
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold uppercase tracking-wide text-ink-2">{divisions.length === 0 ? 'Division' : 'New division'}</span>
              <input
                required
                value={newDivision}
                onChange={(e) => setNewDivision(e.target.value.slice(0, 60))}
                placeholder="U8s Championship"
                className="rounded-xl border border-[var(--line)] px-3 py-3"
                data-enter-new-division
              />
            </label>
          )}

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-ink-2">Team name</span>
            <input
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 80))}
              placeholder="Killarney Dragons"
              className="rounded-xl border border-[var(--line)] px-3 py-3"
              data-enter-name
            />
          </label>
        </div>

        {error && <p className="mt-3 text-sm" style={{ color: 'var(--no)' }}>{error}</p>}

        <div className="mt-3 flex gap-2">
          <button
            type="submit"
            disabled={busy || !name.trim() || !chosen}
            className="flex-1 rounded-xl px-4 py-3 font-medium text-brand-ink disabled:opacity-50"
            style={{ background: 'var(--brand)' }}
          >
            {busy ? 'Entering…' : 'Enter the team'}
          </button>
          <button type="button" onClick={onClose} className="rounded-xl border border-[var(--line)] px-4 py-3">
            Cancel
          </button>
        </div>
        <p className="mt-3 text-xs text-ink-2">
          They go on the draw straight away and get a link to claim the team. A club that never uses it stays a name on the sheet.
        </p>
      </form>
    </Sheet>
  )
}
