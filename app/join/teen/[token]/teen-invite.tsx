'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AccountCard, AccountFrame, PRIMARY_BUTTON, primaryStyle } from '@/components/account/frame'
import { createClient } from '@/lib/supabase/client'

type Step = 'loading' | 'signed-out' | 'waiting' | { refused: string }

/**
 * A teenager opens the link their parent sent (0570).
 *
 * Signed out: one card, Create account (or Sign in), both of which come
 * straight back here. Signed in: the link is matched to this account and
 * it WAITS — the parent approves it in Squadroom before anything opens.
 *
 * SIGN-IN WITH GOOGLE OR APPLE (the hook for Agent 3's sign-in work): this
 * page sends a teenager through the same Create account and Sign in
 * screens as everybody, with `next` set to this address. When those
 * screens gain Google and Apple buttons, a teenager gets them with no
 * change here — the claim below runs for whichever way they signed in.
 */
export function TeenInvite({ token }: { token: string }) {
  const [step, setStep] = useState<Step>('loading')
  const [who, setWho] = useState<{ first_name?: string; club?: string }>({})
  const next = encodeURIComponent(`/join/teen/${token}`)

  useEffect(() => {
    let live = true
    ;(async () => {
      const supabase = createClient()
      const { data: s } = await supabase.auth.getSession()
      if (!live) return
      if (!s.session) return setStep('signed-out')
      const { data, error } = await supabase.rpc('claim_player_invite' as never, { p_token: token } as never)
      if (!live) return
      if (error) return setStep({ refused: /^[A-Z]/.test(error.message) && !/function|permission denied for/.test(error.message) ? error.message : 'This link has been used or is out of date. Ask your parent to send a new one.' })
      setWho((data as unknown as { first_name?: string; club?: string }) ?? {})
      setStep('waiting')
    })()
    return () => {
      live = false
    }
  }, [token])

  return (
    <AccountFrame>
      <AccountCard data-teen-invite={typeof step === 'string' ? step : 'refused'}>
        {step === 'loading' && <p className="text-sm text-ink-3" data-skeleton>Checking your link…</p>}

        {step === 'signed-out' && (
          <>
            <h1 className="display text-[1.5rem] leading-tight">Your own Squadroom login</h1>
            <p className="mt-1 text-sm text-ink-2">
              Your parent set this up so you can see your games and training, say if you&apos;re coming, and use your team&apos;s chat. Make your account with your own email. Your parent approves it before anything opens.
            </p>
            <Link href={`/signup?next=${next}&why=${encodeURIComponent('Your own login')}`} className={`${PRIMARY_BUTTON} mt-5 block text-center`} style={primaryStyle} data-teen-create>
              Create account
            </Link>
            <p className="mt-4 text-center text-sm text-ink-2">
              I already made one →{' '}
              <Link href={`/signin?next=${next}`} className="font-semibold underline underline-offset-4 text-ink" data-teen-sign-in>
                Sign in
              </Link>
            </p>
          </>
        )}

        {step === 'waiting' && (
          <>
            <h1 className="display text-[1.5rem] leading-tight">Waiting for your parent</h1>
            <p className="mt-1 text-sm text-ink-2">
              {who.first_name ? `Hi ${who.first_name}. ` : ''}That worked. Your parent has been told, and needs to approve your login{who.club ? ` for ${who.club}` : ''} in Squadroom. Ask them to open it.
            </p>
            <button onClick={() => window.location.replace('/')} className={`${PRIMARY_BUTTON} mt-5 block text-center`} style={primaryStyle} data-teen-check>
              Check again
            </button>
          </>
        )}

        {typeof step === 'object' && (
          <>
            <h1 className="display text-[1.5rem] leading-tight">That link didn&apos;t work</h1>
            <p className="mt-1 text-sm text-ink-2" data-teen-refused>{step.refused}</p>
          </>
        )}
      </AccountCard>
    </AccountFrame>
  )
}
