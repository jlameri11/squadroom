import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { loose } from '@/lib/sign-in/server'
import { rpOf } from '@/lib/sign-in/passkey-server'
import { verifyRegistration } from '@/lib/sign-in/webauthn'

export const runtime = 'nodejs'

/**
 * The browser made a passkey (0530): its answer is checked (our challenge,
 * our site, the person verified by their device) and the PUBLIC key is kept.
 * Nothing secret reaches us: the private key stays in the person's phone or
 * password manager.
 */
export async function POST(request: Request) {
  const rp = rpOf(request)
  if (!rp) return NextResponse.json({ error: 'Passkeys work on Squadroom’s own address only.' }, { status: 400 })
  const body = (await request.json().catch(() => null)) as { id?: string; response?: { clientDataJSON?: string; attestationObject?: string; transports?: string[] }; deviceName?: string } | null
  if (!body?.id || !/^[0-9a-f-]{36}$/i.test(body.id) || typeof body.response?.clientDataJSON !== 'string' || typeof body.response.attestationObject !== 'string') {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  }
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const db = loose(createAdminClient())

  // The challenge is spent before anything is checked: one try a challenge.
  const { data: ch } = await db.from('passkey_challenges').update({ used_at: new Date().toISOString() })
    .eq('id', body.id).eq('purpose', 'register').eq('profile_id', auth.user.id).is('used_at', null).gt('expires_at', new Date().toISOString())
    .select('challenge').maybeSingle()
  if (!ch) return NextResponse.json({ error: 'That took too long. Try again.' }, { status: 410 })

  let made
  try {
    made = verifyRegistration({ clientDataJSON: body.response.clientDataJSON, attestationObject: body.response.attestationObject, challenge: ch.challenge as string, origins: [rp.origin], rpId: rp.rpId })
  } catch (err) {
    return NextResponse.json({ error: 'That passkey could not be checked.', why: (err as Error).message }, { status: 400 })
  }
  const transports = Array.isArray(body.response.transports) ? body.response.transports.filter((t) => typeof t === 'string' && /^[a-z-]{2,20}$/.test(t)).slice(0, 6) : []
  const { data: row, error } = await db.from('passkeys').insert({
    profile_id: auth.user.id, credential_id: made.credentialId, public_key: made.publicKey, algorithm: made.algorithm,
    sign_count: made.signCount, backed_up: made.backedUp, transports,
    device_name: (body.deviceName ?? '').trim().slice(0, 60) || null,
  }).select('id').single()
  if (error || !row) return NextResponse.json({ error: error?.code === '23505' ? 'That passkey is already on an account.' : 'Could not save the passkey.' }, { status: 409 })
  return NextResponse.json({ ok: true, id: row.id })
}
