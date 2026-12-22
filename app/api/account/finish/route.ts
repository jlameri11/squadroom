import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { toE164 } from '@/lib/join'
import { isRelayEmail, safeNext } from '@/lib/sign-in/rules'

export const runtime = 'nodejs'

/**
 * A new account made with Google or Apple is finished the way every account
 * is made (the sign-up brief, 12 Nov 2026): first and last name and a
 * mobile, under the terms line. No password: the provider is how they sign
 * in. The mobile goes on only when nobody else's account has it — a number
 * is never taken over by whoever types it; that person is offered their
 * existing account instead.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { first?: string; middle?: string; last?: string; mobile?: string; next?: string } | null
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const first = (body?.first ?? '').trim().slice(0, 60)
  const last = (body?.last ?? '').trim().slice(0, 60)
  const middle = (body?.middle ?? '').trim().slice(0, 60)
  if (!first || !last) return NextResponse.json({ error: 'names', message: 'Your first and last name, please.' }, { status: 400 })
  const phone = typeof body?.mobile === 'string' ? toE164(body.mobile) : null
  if (!phone) return NextResponse.json({ error: 'phone', message: 'A mobile number, please: 04… or +61…' }, { status: 400 })

  const admin = createAdminClient()
  const { data: found } = await admin.rpc('account_lookup', { p_email: '', p_phone: phone })
  const taken = (found as { by_phone?: { profile_id: string } | null } | null)?.by_phone
  if (taken && taken.profile_id !== auth.user.id) {
    return NextResponse.json({ error: 'phone-taken', message: 'That mobile is already on a Squadroom account. Use that account instead: we will email it a code.' }, { status: 409 })
  }
  const { error } = await admin.from('profiles').update({ first_name: first, middle_name: middle || null, last_name: last, phone }).eq('id', auth.user.id)
  if (error) return NextResponse.json({ error: 'That did not save. Try again.' }, { status: 500 })
  await admin.auth.admin.updateUserById(auth.user.id, { user_metadata: { ...(auth.user.user_metadata ?? {}), full_name: `${first} ${last}`, first_name: first, middle_name: middle || null, last_name: last } })
  // The address the provider proved is the one this person reads (Apple's forwarding address forwards).
  const email = auth.user.email?.toLowerCase()
  if (email && auth.user.email_confirmed_at) {
    await admin.from('account_emails').upsert({ profile_id: auth.user.id, email, verified_at: isRelayEmail(email) ? null : new Date().toISOString() }, { onConflict: 'profile_id' })
  }
  return NextResponse.json({ ok: true, next: safeNext(body?.next) })
}
