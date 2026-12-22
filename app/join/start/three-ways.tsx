'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AccountCard, AccountFrame } from '@/components/account/frame'
import { createClient } from '@/lib/supabase/client'

type Waiting = { id: string; club: string; team: string | null; status: 'pending' | 'declined'; asked_at: string }

/**
 * Three big choices (Joey's master brief, 22 Dec 2026, Agent 5 part a).
 *
 * A parent who was sent nothing used to land on "Set up your organisation",
 * which is a founder's screen. Now: a link or code, their club by name, or
 * simply a team to follow. Each is one tap to the screen that does it, and
 * none of them opens a chat: a code still ends in the coach's approval, an
 * ask waits in the club's Join requests, and following needs nobody's yes
 * because it shows only what is public.
 *
 * Signed in, it also says what the person is already waiting on, so "did my
 * request go?" has an answer on the first screen.
 */
export function ThreeWays() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null)
  const [hasClub, setHasClub] = useState(false)
  const [waiting, setWaiting] = useState<Waiting[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  // A player under 18's account (0570) with no live login: waiting for a parent, or ended. Never the three choices.
  const [child, setChild] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    ;(async () => {
      const supabase = createClient()
      const { data: s } = await supabase.auth.getSession()
      if (!live) return
      setSignedIn(Boolean(s.session))
      if (!s.session) return
      const [{ data: mine }, { data: member }, { data: player }] = await Promise.all([
        supabase.rpc('my_join_requests' as never),
        supabase.from('academy_members').select('academy_id').eq('profile_id', s.session.user.id).eq('status', 'active').limit(1),
        supabase.rpc('my_player_state' as never),
      ])
      if (!live) return
      const p = player as unknown as { child?: boolean; status?: string } | null
      if (p?.child) setChild(p.status ?? 'waiting')
      setWaiting(((mine as unknown as Waiting[] | null) ?? []))
      setHasClub((member ?? []).length > 0)
    })()
    return () => {
      live = false
    }
  }, [])

  async function withdraw(id: string) {
    setBusy(id)
    const { data } = await createClient().rpc('withdraw_join_request' as never, { p_request: id } as never)
    setBusy(null)
    if (data) setWaiting((w) => w.filter((x) => x.id !== id))
  }

  if (child) {
    return (
      <AccountFrame>
        <AccountCard data-child-account={child}>
          <h1 className="display text-[1.5rem] leading-tight">{child === 'waiting' ? 'Waiting for your parent' : child === 'approved' ? 'Nearly there' : 'Your login isn’t active'}</h1>
          <p className="mt-1 text-sm text-ink-2">
            {child === 'waiting'
              ? 'Your parent needs to approve your login in Squadroom before you can see your team. Ask them to open it.'
              : child === 'approved'
                ? 'Your club has turned player accounts off for now. Your parent still has everything in their own Squadroom.'
                : 'Your parent or your club ended this login. Your parent still has everything in their own Squadroom, and can set yours up again.'}
          </p>
          {/* A full load on purpose: the answer may have changed since this page was drawn. */}
          <button onClick={() => window.location.replace('/')} className="mt-4 block w-full rounded-xl px-4 py-3.5 text-center font-semibold" style={{ background: 'var(--brand)', color: 'var(--brand-ink)' }}>
            Check again
          </button>
          <button
            onClick={async () => {
              await createClient().auth.signOut()
              window.location.replace('/signin')
            }}
            className="tap mt-3 w-full text-center text-sm underline underline-offset-4 text-ink-2"
          >
            Sign out
          </button>
        </AccountCard>
      </AccountFrame>
    )
  }

  return (
    <AccountFrame>
      <AccountCard data-three-ways>
        <h1 className="display text-[1.625rem] leading-tight">{hasClub ? 'Add a club or team' : 'How would you like to start?'}</h1>

        {waiting.length > 0 && (
          <ul className="mt-3 flex flex-col gap-2" data-waiting={waiting.length}>
            {waiting.map((w) => (
              <li key={w.id} className="rounded-xl px-3.5 py-3 text-sm" style={{ background: 'var(--surface-2)' }} data-waiting-row={w.status}>
                {w.status === 'pending' ? (
                  <>
                    <b className="block">Waiting for {w.team ? `${w.team} at ${w.club}` : w.club}</b>
                    <span className="block text-ink-2">They&apos;ve been told. You&apos;re in as soon as they approve.</span>
                    <button onClick={() => void withdraw(w.id)} disabled={busy === w.id} className="tap mt-1 text-xs underline underline-offset-4 text-ink-2" data-withdraw>
                      {busy === w.id ? 'Taking it back…' : 'Take my request back'}
                    </button>
                  </>
                ) : (
                  <>
                    <b className="block">{w.club} said no this time</b>
                    <span className="block text-ink-2">Ask them for their link or code.</span>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-4 flex flex-col gap-2.5">
          <Way href="/join" title="I have a link or code" sub="Six characters from your coach or club" way="code" primary />
          <Way
            href={signedIn === false ? `/signup?next=${encodeURIComponent('/join/find')}&why=${encodeURIComponent('Find my club')}` : '/join/find'}
            title="Find my club"
            sub="Search, then register or ask to join"
            way="find"
          />
          <Way href="/join/follow" title="Just follow a team" sub="Games, results and ladder. No account" way="follow" />
        </div>

        {signedIn === false && (
          <p className="mt-4 text-center text-sm text-ink-2">
            Already in?{' '}
            <Link href="/signin" className="font-semibold underline underline-offset-4 text-ink">
              Sign in
            </Link>
          </p>
        )}
        {hasClub ? (
          <p className="mt-4 text-center text-sm">
            <Link href="/" className="tap underline underline-offset-4 text-ink-2" data-back-home>
              Back to Home
            </Link>
          </p>
        ) : (
          <p className="mt-4 text-center text-sm text-ink-2">
            Running a club or league?{' '}
            <Link href={signedIn ? '/start' : '/signup?next=/start'} className="font-semibold underline underline-offset-4 text-ink" data-set-up>
              Set one up
            </Link>
          </p>
        )}
      </AccountCard>
    </AccountFrame>
  )
}

function Way({ href, title, sub, way, primary = false }: { href: string; title: string; sub: string; way: string; primary?: boolean }) {
  return (
    <Link
      href={href}
      className="flex items-center gap-3 rounded-xl border px-4 py-4"
      style={primary ? { background: 'var(--brand)', color: 'var(--brand-ink)', borderColor: 'var(--brand)' } : { borderColor: 'var(--line)', background: 'var(--surface)' }}
      data-way={way}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold leading-snug">{title}</span>
        <span className="block text-sm" style={{ opacity: primary ? 0.8 : undefined, color: primary ? undefined : 'var(--ink-2)' }}>
          {sub}
        </span>
      </span>
      <span className="flex-none text-xl" aria-hidden>
        ›
      </span>
    </Link>
  )
}
