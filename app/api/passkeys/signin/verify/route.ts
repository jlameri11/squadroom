import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { mintSession, signInEmailOf } from '@/lib/account/session'
import { safeNext } from '@/lib/sign-in/rules'
import { loose } from '@/lib/sign-in/server'
import { rpOf } from '@/lib/sign-in/passkey-server'
import { userHandleToId, verifyAssertion } from '@/lib/sign-in/webauthn'

export const runtime = 'nodejs'

/**
 * The device signed our challenge with a passkey (0530). Checked: our
 * challenge (spent here, once), our site, the person verified by their
 * device, the signature by the public key we kept for that passkey, and a
 * counter that has not gone backwards. Then the account is signed in the way
 * the emailed code signs one in (a session minted on the server).
 *
 * A passkey is the FIRST step. The session is an ordinary one: an owner,
 * admin or league staff member still meets the two-step wall after it, and
 * nothing here writes a two-step pass.
 */
export async function POST(request: Request) {
  const rp = rpOf(request)
  if (!rp) return NextResponse.json({ error: 'Passkeys work on Squadroom’s own address only.' }, { status: 400 })
  const body = (await request.json().catch(() => null)) as {
    id?: string; credentialId?: string; next?: string
    response?: { clientDataJSON?: string; authenticatorData?: string; signature?: string; userHandle?: string | null }
  } | null
  const r = body?.response
  if (!body?.id || !/^[0-9a-f-]{36}$/i.test(body.id) || typeof body.credentialId !== 'string' || typeof r?.clientDataJSON !== 'string' || typeof r.authenticatorData !== 'string' || typeof r.signature !== 'string') {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  }
  const admin = createAdminClient()
  const db = loose(admin)
  const refuse = () => NextResponse.json({ error: 'That passkey did not sign you in. Try again, or use your password or an emailed code.' }, { status: 401 })

  const { data: ch } = await db.from('passkey_challenges').update({ used_at: new Date().toISOString() })
    .eq('id', body.id).eq('purpose', 'sign_in').is('used_at', null).gt('expires_at', new Date().toISOString())
    .select('challenge').maybeSingle()
  if (!ch) return NextResponse.json({ error: 'That took too long. Try again.' }, { status: 410 })

  const { data: key } = await db.from('passkeys').select('id, profile_id, public_key, sign_count').eq('credential_id', body.credentialId).maybeSingle()
  if (!key) return refuse()
  // The passkey names its account too (the user handle set when it was made): the two must agree.
  const handle = userHandleToId(r.userHandle)
  if (handle && handle !== key.profile_id) return refuse()
  let checked
  try {
    checked = verifyAssertion({
      clientDataJSON: r.clientDataJSON, authenticatorData: r.authenticatorData, signature: r.signature,
      challenge: ch.challenge as string, origins: [rp.origin], rpId: rp.rpId,
      publicKey: key.public_key as string, storedSignCount: Number(key.sign_count),
    })
  } catch {
    return refuse()
  }
  await db.from('passkeys').update({ sign_count: checked.signCount, backed_up: checked.backedUp, last_used_at: new Date().toISOString() }).eq('id', key.id)
  const email = await signInEmailOf(admin, key.profile_id as string)
  if (!email || !(await mintSession(admin, email))) return NextResponse.json({ error: 'Could not sign you in. Try again.' }, { status: 500 })
  return NextResponse.json({ ok: true, next: safeNext(body.next) })
}
