import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { checkEmail } from '@/lib/email'
import { verifyCode } from '@/lib/account/codes'
import { mintSession, signInEmailOf } from '@/lib/account/session'
import { safeNext } from '@/lib/sign-in/rules'
import { landingFacts, loose } from '@/lib/sign-in/server'

export const runtime = 'nodejs'

/**
 * "I already have a Squadroom account" (0530), for somebody who has just
 * signed in with Apple or Google and landed in an empty account — Apple hid
 * their email, or they use a different address there. They name the address
 * of the account they have, are emailed its six-digit code
 * (/api/account/code, purpose sign_in), and typing it here PROVES the
 * account is theirs: this provider sign-in becomes a second way in to it,
 * and they are signed in to it. Nobody ends up with two accounts.
 *
 * Only an empty account made by a provider is ever tied to another: one
 * with a membership, a child or a password is somebody's real account and
 * is left alone.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { email?: string; code?: string; next?: string } | null
  const mail = checkEmail(body?.email)
  if (!mail.ok || typeof body?.code !== 'string') return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })

  const admin = createAdminClient()
  const facts = await landingFacts(admin, auth.user.id)
  const empty = facts && (facts.provider === 'google' || facts.provider === 'apple') && facts.memberships === 0 && facts.children === 0 && !facts.hasPassword
  if (!facts || !empty) return NextResponse.json({ error: 'This account already has things in it. Sign out and sign in to the other one instead.' }, { status: 409 })

  const v = await verifyCode(admin, { email: mail.email, purpose: 'sign_in', code: body.code })
  if (!v.ok) return NextResponse.json({ error: v.error, reason: v.reason, attempts_left: v.attempts_left }, { status: v.status })
  const target = v.row.user_id
  if (!target || target === auth.user.id) return NextResponse.json({ error: 'That code belongs to no other account.' }, { status: 409 })

  const { error } = await loose(admin).from('sign_in_aliases').insert({ alias_id: auth.user.id, profile_id: target, provider: facts.provider })
  if (error) return NextResponse.json({ error: 'Could not join the two. Try again.' }, { status: 500 })
  const email = await signInEmailOf(admin, target)
  if (!email || !(await mintSession(admin, email))) return NextResponse.json({ error: 'Joined, but signing you in failed. Sign in again.' }, { status: 500 })
  return NextResponse.json({ ok: true, next: safeNext(body.next) })
}
