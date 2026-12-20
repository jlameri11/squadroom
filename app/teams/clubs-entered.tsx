'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useScreen } from '@/lib/hooks/use-screen'
import { plainRefusal } from '@/lib/offline/outbox'
import { count as countWord } from '@/lib/plural'

type Head = { profile_id: string; name: string; role: string }
type Club = { academy_id: string; club: string; teams: number; heads: Head[] }
type Reply = { clubs: Club[]; clubs_channel_id: string | null; unclaimed: number }

/**
 * Every club entered, and a message to its head (hiro item 1, Joey 20 Dec
 * 2026: "an organiser sees every club entered and can message their heads").
 * On the organiser's Teams tab, behind the league's `competition_links`
 * switch: off, nothing is asked for and nothing is drawn. Whether it is on
 * comes with `league_games` (0341), which the tab asks anyway — so the bare
 * tab makes no request it did not make before.
 *
 * "Message" opens the one-to-one chat with the club's head (owner first)
 * through `open_competition_direct`; "Message all" is the competition's Clubs
 * room. Both are 0234–0235's, with their rule: the league and a club's head,
 * never a coach or a family, never head to head. The list is
 * `competition_clubs_entered` (0340): names and roles, no numbers.
 */
export function ClubsEntered({ competitionId, enabled }: { competitionId: string; enabled: boolean }) {
  const router = useRouter()
  const { data } = useScreen<Reply>('competition_clubs_entered', { p_competition: competitionId }, { enabled })
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (!enabled || !data || data.clubs.length === 0) return null

  async function message(club: Club) {
    const head = club.heads[0]
    if (!head) return
    setBusy(club.academy_id)
    setError(null)
    const { data: channel, error } = await createClient().rpc('open_competition_direct', { p_competition: competitionId, p_other: head.profile_id })
    setBusy(null)
    if (error) return setError(plainRefusal(error.message, error.code))
    router.push(`/chat/${channel as string}`)
  }

  return (
    <section className="mb-4" data-clubs-entered={data.clubs.length}>
      <div className="flex items-baseline justify-between px-1 pb-2">
        <h2 className="eyebrow">Clubs · {data.clubs.length}</h2>
        {data.clubs_channel_id && (
          <Link href={`/chat/${data.clubs_channel_id}`} className="tap text-sm font-semibold" style={{ color: 'var(--brand-text)' }} data-message-all>
            Message all
          </Link>
        )}
      </div>
      {error && <p className="card mb-2 p-3 text-sm" role="alert" style={{ borderColor: 'var(--no)' }}>{error}</p>}
      <ul className="card overflow-hidden">
        {data.clubs.map((c) => (
          <li key={c.academy_id} className="row justify-between" data-club={c.academy_id}>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{c.club}</span>
              <span className="block truncate text-sm text-ink-3">
                {[countWord(c.teams, 'team'), c.heads[0] ? `${c.heads[0].name}, ${c.heads[0].role.toLowerCase()}` : 'No head yet'].join(' · ')}
              </span>
            </span>
            {c.heads[0] && (
              <button
                type="button"
                onClick={() => message(c)}
                disabled={busy !== null}
                className="min-w-fit flex-none rounded-full border px-3 py-2 text-sm font-semibold disabled:opacity-50"
                style={{ borderColor: 'var(--line)', color: 'var(--brand-text)' }}
                aria-label={`Message ${c.heads[0].name} at ${c.club}`}
                data-message-head={c.heads[0].profile_id}
              >
                {busy === c.academy_id ? '…' : 'Message'}
              </button>
            )}
          </li>
        ))}
      </ul>
      {data.unclaimed > 0 && (
        <p className="px-1 pt-1.5 text-xs text-ink-3">{countWord(data.unclaimed, 'team')} entered by name, not on Squadroom yet.</p>
      )}
    </section>
  )
}
