import { createHash } from 'node:crypto'
import { NextResponse } from 'next/server'
import { getUserId } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { escapeHtml, fromAs, mailConfigured, sendEach } from '@/lib/mail/resend'

/**
 * A message from the public support page (0336).
 *
 * Anyone may send one: the person who cannot sign in is exactly who needs
 * it. So the limits are here and nowhere else: a hidden field a person never
 * fills, three an hour from one address or one connection, sixty an hour in
 * all. The row is written with the service role; no browser can.
 *
 * With RESEND_API_KEY and SUPPORT_EMAIL both set, a copy goes to that
 * inbox with the sender as reply-to. Without either it is stored only, and
 * the platform admins read it on /platform.
 */
const PER_SENDER_AN_HOUR = 3
const ALL_AN_HOUR = 60

function ipHash(request: Request): string {
  const ip =
    request.headers.get('x-nf-client-connection-ip') ??
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown'
  return createHash('sha256').update(ip).digest('hex')
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const name = String(body?.name ?? '').trim()
  const email = String(body?.email ?? '').trim().toLowerCase()
  const message = String(body?.message ?? '').trim()

  // The honeypot: a field no person sees. A robot that fills it is thanked and nothing is kept.
  if (String(body?.website ?? '').trim() !== '') return NextResponse.json({ sent: true })

  if (!name || name.length > 120) return NextResponse.json({ error: 'Add your name.' }, { status: 400 })
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) {
    return NextResponse.json({ error: 'That doesn’t look like an email address.' }, { status: 400 })
  }
  if (message.length < 10) return NextResponse.json({ error: 'Tell us a little more, so we can help.' }, { status: 400 })
  if (message.length > 4000) return NextResponse.json({ error: 'That is too long. Keep it under 4,000 characters.' }, { status: 400 })

  const admin = createAdminClient()
  const hash = ipHash(request)
  const since = new Date(Date.now() - 3600e3).toISOString()
  const recent = (col: 'ip_hash' | 'email' | null, value?: string) => {
    let q = admin.from('contact_messages').select('id', { count: 'exact', head: true }).gte('created_at', since)
    if (col && value) q = q.eq(col, value)
    return q
  }
  const [byIp, byEmail, all] = await Promise.all([recent('ip_hash', hash), recent('email', email), recent(null)])
  if ((byIp.count ?? 0) >= PER_SENDER_AN_HOUR || (byEmail.count ?? 0) >= PER_SENDER_AN_HOUR) {
    return NextResponse.json({ error: 'You have sent a few already. We have them; give us an hour.' }, { status: 429 })
  }
  if ((all.count ?? 0) >= ALL_AN_HOUR) {
    return NextResponse.json({ error: 'We are getting a lot of messages. Try again in an hour.' }, { status: 429 })
  }

  const profileId = await getUserId().catch(() => null)
  const { data: row, error } = await admin
    .from('contact_messages')
    .insert({ name, email, message, profile_id: profileId ?? null, ip_hash: hash })
    .select('id')
    .single()
  if (error || !row) return NextResponse.json({ error: 'That could not be sent. Try again in a minute.' }, { status: 500 })

  const to = process.env.SUPPORT_EMAIL?.trim()
  if (to && mailConfigured()) {
    const [id] = await sendEach([{
      from: fromAs('Squadroom support page'),
      to,
      reply_to: email,
      subject: `Support: ${name}`,
      text: `${name} <${email}> wrote from the support page:\n\n${message}`,
      html:
        `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;color:#101012">` +
        `<p style="font-size:13px;color:#6b6b73">${escapeHtml(name)} &lt;${escapeHtml(email)}&gt; wrote from the support page:</p>` +
        `<p style="font-size:15px;white-space:pre-wrap">${escapeHtml(message)}</p></div>`,
    }])
    if (id !== null) await admin.from('contact_messages').update({ emailed_at: new Date().toISOString() }).eq('id', row.id)
  }
  return NextResponse.json({ sent: true })
}
