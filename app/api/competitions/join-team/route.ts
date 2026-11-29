import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { adoptEmail } from '@/lib/account-email'
import { syntheticEmail, toE164 } from '@/lib/join'
import { clientIpHash } from '@/lib/account/codes'
import { createClient } from '@/lib/supabase/server'

/**
 * Team Creator (Part C item 3; 0261): a teammate joins a captain's team by
 * its code, from /c/{slug}/team/{code}. No account yet — a name, a mobile,
 * an email and a date of birth. The route finds or makes the account by
 * the mobile (as the join link does) and the database puts them on the
 * team as themselves; the first joiner whose mobile or email is the one on
 * the request is the captain. Adults only: the database refuses a child.
 */
function isPlausibleDob(s: string) {
  const d = new Date(`${s}T00:00:00`)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(d.getTime()) && d.getFullYear() > 1900 && d < new Date()
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const { code, fullName, phone, email, dob } = (body ?? {}) as { code?: string; fullName?: string; phone?: string; email?: string; dob?: string }
  if (!code?.trim() || !fullName?.trim() || !phone?.trim() || !dob) {
    return NextResponse.json({ error: 'Your name, your mobile and your date of birth, please.' }, { status: 400 })
  }
  if (!isPlausibleDob(dob)) return NextResponse.json({ error: 'That date of birth does not look right.' }, { status: 400 })
  const e164 = toE164(phone)
  if (!e164) return NextResponse.json({ error: 'That mobile number does not look right.' }, { status: 400 })
  const mail = (email ?? '').trim().toLowerCase()
  if (mail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return NextResponse.json({ error: 'That email does not look right.' }, { status: 400 })

  const admin = createAdminClient()
  // The security pass (29 Nov 2026), findings A-1 and A-2. This route is open
  // to somebody with no account, and it used to do its writing BEFORE it knew
  // the code was real: find an account by the mobile typed, hang the email
  // typed on it (which then received that account's sign-in codes), or make
  // a confirmed account for any mobile at all. Now, in order:
  //   1. a cap on tries from one place, and the code checked before anything;
  //   2. signed in — you join as yourself, whatever mobile is typed;
  //   3. not signed in and the mobile already has an account — sign in first.
  //      Nothing is written to an account by somebody who has not proved it
  //      is theirs;
  //   4. not signed in and new — an account is made, and it is the captain's
  //      only if it carries the email the captain entered the team with (the
  //      mobile is typed, never proved).
  const { data: within } = await admin.rpc('attempt_allowed', { p_kind: 'join_team', p_key: clientIpHash(request), p_max: 20, p_minutes: 60 })
  if (within === false) return NextResponse.json({ error: 'Too many tries from here. Try again in an hour.' }, { status: 429 })
  const { data: entry } = await admin.from('competition_entries').select('id').eq('join_code', code.trim().toUpperCase()).maybeSingle()
  if (!entry) return NextResponse.json({ error: 'No team has that code.' }, { status: 400 })

  // Adults only — said here, before an account is made for a child (the
  // database says it too, but by then the account existed and stayed).
  const eighteen = new Date(); eighteen.setFullYear(eighteen.getFullYear() - 18)
  if (new Date(`${dob}T00:00:00`) > eighteen) {
    return NextResponse.json({ error: 'Captains’ teams are for adults — under-18s play through a club.' }, { status: 400 })
  }

  let madeHere = false
  const session = await createClient()
  const { data: me } = await session.auth.getUser()
  let profileId: string | null = me.user?.id ?? null
  if (!profileId) {
    const { data: existing } = await admin.from('profiles').select('id').eq('phone', e164).maybeSingle()
    if (existing) {
      return NextResponse.json({ error: 'That mobile already has a Squadroom account. Sign in first, then open this link again.', signIn: true }, { status: 409 })
    }
    const { data: req } = await admin.from('competition_entry_requests').select('contact_phone, contact_email').eq('entry_id', entry.id).limit(1).maybeSingle()
    if (req?.contact_phone && req.contact_phone === e164 && req.contact_email && req.contact_email.toLowerCase() !== mail) {
      return NextResponse.json({ error: 'That is the captain’s mobile. Captain: use the email you entered the team with.' }, { status: 409 })
    }
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: mail || syntheticEmail(e164),
      phone: e164,
      email_confirm: true,
      phone_confirm: true,
      user_metadata: { full_name: fullName.trim() },
    })
    if (createErr || !created.user) {
      return NextResponse.json({ error: 'Could not create the account. If you already have one, sign in first, then open this link again.', signIn: true }, { status: 409 })
    }
    profileId = created.user.id
    madeHere = true
    await admin.from('profiles').upsert({ id: profileId, full_name: fullName.trim(), phone: e164 })
    // Their own new account, so their own email on it.
    if (mail) await adoptEmail(admin, profileId, mail)
  }

  const { data, error } = await admin.rpc('join_captain_team', { p_code: code.trim().toUpperCase(), p_profile: profileId, p_full_name: fullName.trim(), p_dob: dob })
  if (error) {
    // An account made a moment ago for a join that was refused is not left behind.
    if (madeHere) await admin.auth.admin.deleteUser(profileId)
    const status = error.code === '42501' ? 403 : 400
    return NextResponse.json({ error: error.message }, { status })
  }
  return NextResponse.json({ ok: true, ...(data as Record<string, unknown>), email: mail || null })
}
