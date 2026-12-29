import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { siteUrl } from '@/lib/site'
import { mintSession, signInEmailOf } from '@/lib/account/session'
import { safeNext } from '@/lib/sign-in/rules'
import { decide, landingFacts, loose } from '@/lib/sign-in/server'

export const runtime = 'nodejs'

/** Where somebody new finishes their account. */
const FINISH = '/auth/finish'

/**
 * Where a Google or Apple sign-in lands, after /auth/callback has made its
 * session (0530). One job: NOBODY ENDS UP WITH TWO ACCOUNTS.
 *
 *   an alias     this provider sign-in was tied to a person's real account
 *                before (Apple's hidden email, or an address they only
 *                read): they are signed in to THAT account.
 *   adopt        the address the provider has just proved is the one a
 *                mobile-made account gave its club: that account takes the
 *                address as its sign-in (exactly what proving it by code
 *                does, /api/account/confirm) and the empty account this
 *                sign-in made is removed. Next time Supabase ties the
 *                provider to it by itself.
 *   alias (new)  the address is one another account reads and has proved:
 *                this sign-in becomes a second way in to it.
 *   finish       somebody new: their names, a mobile and the terms first.
 *   in           anything else: an account with something in it is just
 *                signed in.
 *
 * Only an account made by this very sign-in, minutes old and holding nothing
 * is ever folded into another (lib/sign-in/rules.ts). Session minting is
 * server-side with the service role, as for the email code.
 */
export async function GET(request: Request) {
  const site = siteUrl()
  const next = safeNext(new URL(request.url).searchParams.get('next'))
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.redirect(`${site}/signin?next=${encodeURIComponent(next)}`)
  const admin = createAdminClient()
  const db = loose(admin)

  const into = async (profileId: string) => {
    const email = await signInEmailOf(admin, profileId)
    if (!email || !(await mintSession(admin, email))) return NextResponse.redirect(`${site}/signin?error=expired`)
    return NextResponse.redirect(`${site}${next}`)
  }

  const { data: alias } = await db.from('sign_in_aliases').select('profile_id').eq('alias_id', auth.user.id).maybeSingle()
  if (alias?.profile_id) return into(alias.profile_id as string)

  const facts = await landingFacts(admin, auth.user.id)
  if (!facts) return NextResponse.redirect(`${site}/signin?error=expired`)
  const what = decide(facts)

  if (what.do === 'adopt' && facts.email) {
    // The empty account goes first (two accounts cannot hold one address), then the real one takes the address.
    const { error: gone } = await admin.auth.admin.deleteUser(auth.user.id)
    if (gone) return NextResponse.redirect(`${site}${next}`)
    const { error } = await admin.auth.admin.updateUserById(what.into, { email: facts.email, email_confirm: true })
    if (error) return NextResponse.redirect(`${site}/signin?error=expired`)
    await admin.from('account_emails').update({ verified_at: new Date().toISOString() }).eq('profile_id', what.into).eq('email', facts.email)
    return into(what.into)
  }
  if (what.do === 'alias' && (facts.provider === 'google' || facts.provider === 'apple')) {
    const { error } = await db.from('sign_in_aliases').insert({ alias_id: auth.user.id, profile_id: what.into, provider: facts.provider })
    if (error) return NextResponse.redirect(`${site}${next}`)
    return into(what.into)
  }
  if (what.do === 'finish') return NextResponse.redirect(`${site}${FINISH}?next=${encodeURIComponent(next)}`)
  return NextResponse.redirect(`${site}${next}`)
}
