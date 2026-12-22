import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { loose } from '@/lib/sign-in/server'
import { newChallenge, rpOf } from '@/lib/sign-in/passkey-server'
import { authenticationOptions } from '@/lib/sign-in/webauthn'

export const runtime = 'nodejs'

/**
 * Sign in with a passkey (0530): the challenge the device must sign. Nobody
 * types an email first — the device offers the passkeys it holds for this
 * site — so this says nothing about which addresses are accounts.
 */
export async function POST(request: Request) {
  const rp = rpOf(request)
  if (!rp) return NextResponse.json({ error: 'Passkeys work on Squadroom’s own address only.' }, { status: 400 })
  const db = loose(createAdminClient())
  const challenge = newChallenge()
  const { data: row, error } = await db.from('passkey_challenges').insert({ challenge, purpose: 'sign_in' }).select('id').single()
  if (error || !row) return NextResponse.json({ error: 'Could not start. Try again.' }, { status: 500 })
  return NextResponse.json({ id: row.id, options: authenticationOptions({ rpId: rp.rpId, challenge }) })
}
