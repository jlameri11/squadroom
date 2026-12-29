import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { loose } from '@/lib/sign-in/server'
import { newChallenge, PASSKEYS_AN_ACCOUNT, rpOf } from '@/lib/sign-in/passkey-server'
import { registrationOptions } from '@/lib/sign-in/webauthn'

export const runtime = 'nodejs'

/**
 * Add a passkey to MY account (0530): what the browser is asked to create.
 * Signed in only — a passkey is added from Settings by the person it will
 * sign in. The challenge is kept and used once.
 */
export async function POST(request: Request) {
  const rp = rpOf(request)
  if (!rp) return NextResponse.json({ error: 'Passkeys work on Squadroom’s own address only.' }, { status: 400 })
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const db = loose(createAdminClient())
  const { data: have } = await db.from('passkeys').select('credential_id').eq('profile_id', auth.user.id)
  if ((have?.length ?? 0) >= PASSKEYS_AN_ACCOUNT) return NextResponse.json({ error: 'That is as many passkeys as one account holds. Remove one first.' }, { status: 409 })
  const { data: profile } = await db.from('profiles').select('full_name').eq('id', auth.user.id).maybeSingle()
  const challenge = newChallenge()
  const { data: row, error } = await db.from('passkey_challenges').insert({ challenge, purpose: 'register', profile_id: auth.user.id }).select('id').single()
  if (error || !row) return NextResponse.json({ error: 'Could not start. Try again.' }, { status: 500 })
  const email = auth.user.email && !auth.user.email.endsWith('@squadroom.invalid') ? auth.user.email : null
  const name = (profile?.full_name as string | undefined)?.trim() || email || 'Squadroom'
  return NextResponse.json({
    id: row.id,
    options: registrationOptions({ rpId: rp.rpId, rpName: 'Squadroom', userId: auth.user.id, userName: email ?? name, displayName: name, challenge, exclude: (have ?? []).map((k) => k.credential_id as string) }),
  })
}
