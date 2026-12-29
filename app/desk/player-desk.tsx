'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import type { DeskData } from '@/lib/desk/use-desk-data'
import { playerSample, type PlayerDeskData } from '@/lib/desk/player'
import { gameDay, kickOff } from '@/lib/time'
import { Band, Box, DeskSkeleton } from './desk-parts'
import { GoingOut } from './desk-rsvp'

/**
 * A player's own desktop Home (design/dashboard-player; the look brief, 22
 * Dec 2026), drawn from `PlayerDeskData` (lib/desk/player.ts — read the
 * contract there). A part that is null is not drawn.
 *
 * TODAY: 13+ logins are being built (Agent 5), stats, development plans and
 * the training log too (Agent 2), highlights (Agent 5). So a real player
 * login gets the frame and the one part that exists — the next game with
 * Going / Out, from the request their phone Home already makes — and the
 * club's staff can see the whole design at /desk/preview/player with sample
 * data, marked as such. THE LEAD WIRES THE REST in `usePlayerDesk` below
 * when those branches merge: fill `season`, `highlights`, `goals`,
 * `training`, `vote` and `links` from their functions and the panels and
 * menu items appear.
 */
export function usePlayerDesk(data: DeskData): PlayerDeskData | null {
  const home = data.home
  return useMemo(() => {
    if (!home?.academy) return null
    const name = home.me?.name ?? ''
    // A player's phone Home is the parent Home for themselves: one card, one "kid" who is them.
    const card = home.parent?.cards?.[0] ?? null
    const self = card?.kids?.[0] ?? null
    const team = (data.chat?.channels ?? []).find((c) => c.type === 'team' && c.status === 'active')?.name ?? card?.event.team_name ?? null
    return {
      academy_id: home.academy.id,
      timezone: home.academy.timezone,
      player: { id: self?.player_id ?? '', first_name: name.trim().split(/\s+/)[0] ?? '', full_name: name, number: null, team_name: team, position: null },
      next: card && self ? { event_id: card.event.id, type: card.event.type, title: card.event.title, starts_at: card.event.starts_at, venue: card.event.venue, kit: null, arrive_at: null, status: self.status, answered_by: self.by_name } : null,
      vote: null,
      season: null,
      highlights: null,
      make_highlight: null,
      goals: null,
      goals_agreed: null,
      training: null,
      links: {},
    }
  }, [home, data.chat])
}

export function PlayerDesk({ data, preview }: { data: DeskData; preview?: boolean }) {
  const real = usePlayerDesk(data)
  const sample = useMemo(() => (preview ? playerSample() : null), [preview])
  const d = sample ?? real
  if (!d) return <DeskSkeleton />
  return <PlayerHome d={d} sample={Boolean(sample)} />
}

export function PlayerHome({ d, sample }: { d: PlayerDeskData; sample: boolean }) {
  const tz = d.timezone
  const n = d.next
  const day = n ? gameDay(n.starts_at, tz).split(' ')[0] : null
  const line = n ? `${n.type === 'training' ? 'Training' : 'Game'} ${day}${d.player.first_name ? `, ${d.player.first_name}` : ''}.` : d.player.first_name ? `Nothing on, ${d.player.first_name}.` : 'Nothing on.'

  return (
    <div className="desk-home" data-desk-home="player" data-desk-sample={sample ? '' : undefined}>
      {sample && (
        <p className="desk-sample" role="note" data-desk-sample-note>
          Sample data · a preview for the club&rsquo;s staff of what a player 13+ will see. Player accounts are for 13+ only, approved by a parent and the club.
        </p>
      )}
      <Band plain tz={tz} headline={line} />

      <div className="desk-panels desk-panels-wide">
        <Box club label="Next game" data-desk-next={n?.event_id ?? ''}>
          {n ? (
            <>
              <div className="eyebrow">Next {n.type === 'training' ? 'session' : 'game'} · {gameDay(n.starts_at, tz)} {kickOff(n.starts_at, tz)}{n.venue ? ` · ${n.venue}` : ''}</div>
              <div className="display desk-huge mt-2.5">{n.title}</div>
              {(n.kit || n.arrive_at) && (
                <div className="mt-2 text-sm text-ink-2">{[n.kit ? `Kit: ${n.kit.toLowerCase()}` : null, n.arrive_at ? `arrive ${kickOff(n.arrive_at, tz)}` : null].filter(Boolean).join(' · ')}</div>
              )}
              <div className="mt-4">
                <GoingOut academyId={d.academy_id} eventId={n.event_id} playerId={d.player.id} name="you" status={n.status === 'maybe' ? null : n.status} inert={sample} />
              </div>
              {n.answered_by && <p className="mt-3 text-[0.8125rem] text-ink-3">{n.answered_by} said</p>}
              {d.vote && (
                <div className="desk-line mt-4" id="vote">
                  <span className="min-w-0 flex-1 truncate">Vote: {d.vote.label}</span>
                  <Link href={d.vote.href} className="tap flex-none font-semibold underline underline-offset-2">Vote</Link>
                </div>
              )}
            </>
          ) : (
            <p className="text-sm text-ink-3">Nothing coming up. <Link href="/calendar" className="tap underline underline-offset-2">Fixtures</Link></p>
          )}
        </Box>

        {d.season && (
          <Box club title="My season" label="My season" action={<span className="eyebrow">{d.season.games} {d.season.games === 1 ? 'game' : 'games'}</span>} data-desk-season>
            <div id="stats" className="desk-stats">
              {([['Goals', d.season.goals], ['Assists', d.season.assists], ['Minutes', d.season.minutes], ['PotM', d.season.potm]] as [string, number | null][]).map(([label, value]) => (
                <div key={label}>
                  <div className="score desk-stat">{value ?? '—'}</div>
                  <div className="eyebrow mt-1">{label}</div>
                </div>
              ))}
            </div>
            {d.season.note && (
              <div className="desk-line mt-3.5">
                <span className="min-w-0 flex-1 text-ink-2">{d.season.note.label}</span>
                <span className="flex-none font-semibold">{d.season.note.value}</span>
              </div>
            )}
          </Box>
        )}
      </div>

      {(d.highlights || d.goals || d.training) && (
        <div className="desk-panels">
          {d.highlights && (
            <Box club title="Highlights" label="Highlights" action={d.make_highlight ? <Link href={d.make_highlight} className="tap text-sm font-semibold underline underline-offset-2">+ Make one</Link> : undefined} data-desk-highlights={d.highlights.length}>
              <div id="highlights" className="mt-2.5">
                {d.highlights.length === 0 && <p className="text-sm text-ink-3">No highlights yet.</p>}
                {d.highlights.map((h) => (
                  <Link key={h.id} href={h.href} className="desk-line">
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{h.title}</span>
                      <span className="block text-[0.8125rem] text-ink-2">{h.feedback ? `${h.coach ? `${h.coach}: ` : ''}“${h.feedback}”` : 'Waiting for your coach'}</span>
                    </span>
                    <span className="eyebrow flex-none">{h.state === 'reviewed' ? 'Reviewed' : 'Sent'}</span>
                  </Link>
                ))}
              </div>
            </Box>
          )}
          {d.goals && (
            <Box club title="My goals" label="Development plan" data-desk-goals={d.goals.length}>
              <div id="development">
                {d.goals.map((g) => (
                  <div key={g.id} className="mt-3.5 text-sm">
                    {g.title}
                    <div className="desk-meter" role="img" aria-label={`${g.title}: ${g.progress}%`}><i style={{ width: `${Math.max(0, Math.min(100, g.progress))}%` }} /></div>
                  </div>
                ))}
                {d.goals_agreed && <div className="mt-3 text-xs text-ink-3">{d.goals_agreed}</div>}
              </div>
            </Box>
          )}
          {d.training && <TrainingLog t={d.training} inert={sample} />}
        </div>
      )}
    </div>
  )
}

/**
 * "How hard was training?" — 1 to 10. Drawn only when the contract carries a
 * session to rate; the write is the training log's own (Agent 2 / 5), handed
 * in as `onRate` when it exists. Until then, and in the preview, a tap only
 * moves the mark on this screen.
 */
function TrainingLog({ t, inert, onRate }: { t: NonNullable<PlayerDeskData['training']>; inert: boolean; onRate?: (rpe: number) => void }) {
  const [rpe, setRpe] = useState(t.rpe)
  return (
    <Box club title="How hard was training?" label="Training log" data-desk-training>
      <div id="training_log">
        <div className="mt-2 text-[0.8125rem] text-ink-2">{t.session} · 1 = easy, 10 = flat out</div>
        <div className="desk-rpe" role="group" aria-label="How hard was training, 1 to 10">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
            <button key={v} type="button" aria-pressed={rpe === v} onClick={() => { setRpe(v); if (!inert) onRate?.(v) }}>{v}</button>
          ))}
        </div>
        {t.load && (
          <div className="desk-line mt-3.5">
            <span className="min-w-0 flex-1 text-ink-2">This week&rsquo;s load</span>
            <span className="flex-none font-semibold">{t.load}</span>
          </div>
        )}
      </div>
    </Box>
  )
}
