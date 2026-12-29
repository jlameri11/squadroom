'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AccountCard, AccountFrame } from '@/components/account/frame'
import { createClient } from '@/lib/supabase/client'

type Team = { entry: string; team: string; division: string; competition: string; slug: string; starts_on: string | null }

/**
 * Just follow a team (0560). A search over the teams a stranger can already
 * read on a published competition's page; a result opens that page on the
 * team, where Follow has always lived on the phone and nowhere else (0317)
 * and "Get notifications" needs no account (0327). Nothing about the reader
 * is sent: the search is the letters typed, and no session is read.
 */
export function FollowATeam() {
  const [query, setQuery] = useState('')
  const [teams, setTeams] = useState<Team[] | null>(null)
  const term = query.trim()

  useEffect(() => {
    if (term.length < 3) return
    let live = true
    const t = setTimeout(async () => {
      const { data } = await createClient().rpc('public_teams_to_follow' as never, { p_query: term } as never)
      if (live) setTeams((data as unknown as Team[] | null) ?? [])
    }, 250)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [term])
  const shown = term.length < 3 ? null : teams

  return (
    <AccountFrame>
      <AccountCard data-follow-a-team>
        <h1 className="display text-[1.625rem] leading-tight">Follow a team</h1>
        <p className="mt-1 text-sm text-ink-2">Games, results and the ladder. No account, and nothing about you is kept.</p>
        <label className="mt-3 block">
          <span className="sr-only">Team or competition</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Team or competition"
            autoComplete="off"
            autoFocus
            className="w-full rounded-xl border px-4 py-3 text-base"
            style={{ borderColor: 'var(--line)', background: 'var(--surface)', color: 'var(--ink)' }}
            data-follow-input
          />
        </label>

        {shown === null ? (
          <p className="mt-3 text-sm text-ink-3">Type three letters or more.</p>
        ) : shown.length === 0 ? (
          <p className="mt-3 text-sm text-ink-2" data-follow-empty>
            No team by that name is in a published competition. If you were sent a link, open it and tap Follow there.
          </p>
        ) : (
          <ul className="mt-3 overflow-hidden rounded-xl border" style={{ borderColor: 'var(--line)', background: 'var(--surface)' }} data-follow-results={shown.length}>
            {shown.map((t, i) => (
              <li key={t.entry} style={i ? { borderTop: '1px solid var(--line)' } : undefined}>
                <a
                  href={`/c/${t.slug}?${new URLSearchParams({ division: t.division, team: t.entry }).toString()}`}
                  className="flex items-center gap-3 px-3.5 py-3"
                  data-follow-team={t.entry}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{t.team}</span>
                    <span className="block truncate text-sm text-ink-2">
                      {t.competition} · {t.division}
                    </span>
                  </span>
                  <span className="flex-none text-lg text-ink-3" aria-hidden>
                    ›
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}

        <p className="mt-4 text-center text-sm">
          <Link href="/join/start" className="tap underline underline-offset-4 text-ink-2">
            Back
          </Link>
        </p>
      </AccountCard>
    </AccountFrame>
  )
}
