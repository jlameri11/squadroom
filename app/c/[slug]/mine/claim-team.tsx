'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { clubThemeCss } from '@/lib/brand/colour'
import { setOrg } from '@/lib/org'
import { rememberMine } from '../team-link'
import type { TeamLinkEntry } from '../load'

/**
 * A coach claims a team from a shared link (0317).
 *
 * The link is public, so the tap that brought them here is a request and not
 * a handover: `claim_entry` makes a claim that WAITS, the tournament's
 * organiser is told and approves with one tap, and only then does the
 * coach's return finish it (`finish_entry_claim`) — their club (a new
 * one-team club if they run none), a squad named after the entry, every game
 * already drawn in that squad's calendar. Nobody is told who claimed a team:
 * to everyone else it reads "Claimed".
 *
 * No form. Not signed in → Create account, and straight back here (`next`).
 */
type State = 'none' | 'pending' | 'approved' | 'done' | 'declined' | 'claimed'
type Mine = { state: State; team_id: string | null; academy_id: string | null; clubs: { id: string; name: string }[] }

export function ClaimTeam({
  slug, team, competition, organiser, brand,
}: {
  slug: string
  team: TeamLinkEntry
  competition: string
  organiser: string
  brand: { primary: string | null; secondary: string | null; logo: string | null } | null
}) {
  const router = useRouter()
  const [mine, setMine] = useState<Mine | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const asked = useRef(false)
  const here = `/c/${slug}/mine?team=${team.id}`
  const back = `/c/${slug}?${new URLSearchParams({ division: team.division, team: team.id }).toString()}`

  const finish = useCallback(async (academy: string | null) => {
    setBusy(true)
    setError(null)
    const supabase = createClient()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await supabase.rpc('finish_entry_claim', { p_entry: team.id, ...(academy ? { p_academy: academy } : {}) } as any)
    setBusy(false)
    if (error) return setError(error.message)
    const out = data as unknown as { state: string; team_id?: string; academy_id?: string }
    if (out.state === 'done') {
      setMine({ state: 'done', team_id: out.team_id ?? null, academy_id: out.academy_id ?? null, clubs: [] })
    }
  }, [team.id])

  const read = useCallback(async () => {
    const supabase = createClient()
    const { data: session } = await supabase.auth.getSession()
    if (!session.session) {
      // An account first; Create account brings them straight back.
      window.location.replace(`/signup?next=${encodeURIComponent(here)}&why=${encodeURIComponent(`To claim ${team.name}`.slice(0, 80))}`)
      return
    }
    const { data, error } = await supabase.rpc('my_entry_claim', { p_slug: slug, p_entry: team.id })
    if (error) return setError(error.message)
    let m = data as unknown as Mine | null
    if (!m) return setError('No team here.')
    // The tap that led here was the asking: nothing more to press.
    if (m.state === 'none' && !asked.current) {
      asked.current = true
      const { data: made, error: claimError } = await supabase.rpc('claim_entry', { p_slug: slug, p_entry: team.id })
      if (claimError) return setError(claimError.message)
      m = { ...m, state: (made as unknown as { state: State }).state }
    }
    if (m.state === 'pending' || m.state === 'approved' || m.state === 'done') rememberMine(slug, team.id)
    setMine(m)
    // Approved, and one club or none to put it in: finished without a tap.
    if (m.state === 'approved' && m.clubs.length <= 1) void finish(null)
  }, [here, slug, team.id, team.name, finish])

  useEffect(() => {
    queueMicrotask(() => void read())
  }, [read])

  // While it waits, ask again now and then: the organiser's yes arrives without a reload.
  const waiting = mine?.state === 'pending'
  useEffect(() => {
    if (!waiting) return
    const t = setInterval(() => { if (document.visibilityState === 'visible') void read() }, 15_000)
    return () => clearInterval(t)
  }, [waiting, read])

  const brandCss = brand?.primary ? clubThemeCss(brand.primary, brand.secondary, '[data-club-scope]') : ''
  const where = [team.division, team.group ? (/^group /i.test(team.group) ? team.group : `Group ${team.group}`) : null].filter(Boolean).join(' · ')
  const open = (what: 'players' | 'invite') => {
    if (mine?.academy_id) setOrg(mine.academy_id)
    router.push(`/admin/teams/${mine?.team_id}?do=${what}`)
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col" data-club-scope data-claim-state={mine?.state ?? 'loading'}>
      {brandCss && <style>{brandCss}</style>}
      <header className="px-5 pb-5 pt-7" style={{ background: 'var(--bar)', color: 'var(--bar-ink)' }}>
        <p className="eyebrow" style={{ color: 'inherit', opacity: 0.75 }}>{competition}</p>
        <h1 className="display mt-1 text-[1.875rem] leading-none">{team.name}</h1>
        <p className="mt-1.5 text-sm" style={{ opacity: 0.75 }}>{where}</p>
      </header>

      <div className="flex-1 px-3.5 pt-4">
        {error && (
          <p className="card pad text-sm" role="alert" style={{ color: 'var(--no)' }} data-claim-error>{error}</p>
        )}

        {!mine && !error && <div className="card pad" data-skeleton><div className="h-5 w-32 rounded bg-[var(--surface-2)]" /><div className="mt-3 h-11 rounded-xl bg-[var(--surface-2)]" /></div>}

        {mine?.state === 'pending' && (
          <div className="card pad" data-claim-pending>
            <p className="eyebrow">Waiting</p>
            <p className="display mt-1 text-[1.375rem] leading-tight">{organiser} approves it</p>
            <p className="mt-1.5 text-sm text-ink-2">We&apos;ll tell you.</p>
          </div>
        )}

        {mine?.state === 'approved' && mine.clubs.length > 1 && (
          <div className="card pad" data-claim-choose>
            <p className="eyebrow">Which club?</p>
            <div className="stack mt-2.5">
              {mine.clubs.map((c) => (
                <button key={c.id} onClick={() => void finish(c.id)} disabled={busy} className="btn btn-quiet w-full" data-claim-club={c.id}>{c.name}</button>
              ))}
            </div>
          </div>
        )}
        {mine?.state === 'approved' && mine.clubs.length <= 1 && !error && (
          <div className="card pad" data-claim-finishing><p className="eyebrow">Approved</p><p className="mt-1 text-sm text-ink-2">Setting up…</p></div>
        )}

        {mine?.state === 'done' && (
          <div className="card pad" data-claim-done={mine.team_id ?? ''}>
            <p className="eyebrow" style={{ color: 'var(--yes)' }}>Your team</p>
            <p className="display mt-1 text-[1.375rem] leading-tight">{team.name} is yours</p>
            <div className="stack mt-3.5">
              <button onClick={() => open('players')} className="btn w-full text-[1.0625rem]" style={{ minHeight: 54 }} data-add-players>Add players</button>
              <button onClick={() => open('invite')} className="btn btn-quiet w-full text-[1.0625rem]" style={{ minHeight: 54 }} data-invite-parents>Invite parents</button>
            </div>
          </div>
        )}

        {mine?.state === 'claimed' && (
          <div className="card pad" data-claim-taken>
            <p className="eyebrow">Claimed</p>
            <p className="mt-1 text-sm text-ink-2">Not you? Ask {organiser}.</p>
          </div>
        )}

        {mine?.state === 'declined' && (
          <div className="card pad" data-claim-declined>
            <p className="eyebrow">Not approved</p>
            <p className="mt-1 text-sm text-ink-2">Ask {organiser}.</p>
          </div>
        )}

        <a href={back} className="btn btn-quiet mt-3 w-full" data-claim-games>Games and ladder</a>
      </div>
    </main>
  )
}
