import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { escapeHtml, fromAs, mailConfigured, sendEach } from '@/lib/mail/resend'
import { siteUrl } from '@/lib/site'

/**
 * Email a club its invite to a competition (0029, 0334).
 *
 * The organiser's own session reads the invite — the row's policy is the
 * proof they may send it — and the service role only keeps the count.
 * Without RESEND_API_KEY nothing is sent and the screen keeps "Link" as the
 * way (the page does not offer the button). Three emails an invite, one
 * every two minutes, sixty an hour a competition.
 *
 * The email names the competition, the organiser and the club. No person,
 * no child.
 */
const PER_INVITE = 3
const GAP_MS = 2 * 60_000
const PER_COMPETITION_AN_HOUR = 60

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: 'not signed in' }, { status: 401 })

  const body = (await request.json().catch(() => null)) as { invite?: string; email?: string } | null
  const inviteId = String(body?.invite ?? '')
  const email = String(body?.email ?? '').trim().toLowerCase()
  if (!/^[0-9a-f-]{36}$/i.test(inviteId)) return NextResponse.json({ error: 'which invite?' }, { status: 400 })
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) {
    return NextResponse.json({ error: 'That doesn’t look like an email address.' }, { status: 400 })
  }

  // The organiser's own read: anyone else gets nothing back (competition_invites_all).
  const { data: invite } = await supabase
    .from('competition_invites')
    .select('id, competition_id, club_name, token, status, expires_at, emailed_at, emailed_count')
    .eq('id', inviteId)
    .maybeSingle()
  if (!invite) return NextResponse.json({ error: 'not found' }, { status: 404 })
  if (invite.status !== 'pending') return NextResponse.json({ error: 'That club has already joined.' }, { status: 409 })
  if (new Date(invite.expires_at).getTime() < Date.now()) return NextResponse.json({ error: 'That invite has expired.' }, { status: 410 })

  if (!mailConfigured()) return NextResponse.json({ sent: false, email: 'off' })

  if (invite.emailed_count >= PER_INVITE) {
    return NextResponse.json({ error: 'That invite has been emailed three times. Send the link another way.' }, { status: 429 })
  }
  if (invite.emailed_at && Date.now() - new Date(invite.emailed_at).getTime() < GAP_MS) {
    return NextResponse.json({ error: 'Just sent. Give it a couple of minutes.' }, { status: 429 })
  }
  const admin = createAdminClient()
  const { count } = await admin
    .from('competition_invites')
    .select('id', { count: 'exact', head: true })
    .eq('competition_id', invite.competition_id)
    .gte('emailed_at', new Date(Date.now() - 3600e3).toISOString())
  if ((count ?? 0) >= PER_COMPETITION_AN_HOUR) {
    return NextResponse.json({ error: 'Sixty invites emailed this hour. Try again later.' }, { status: 429 })
  }

  // Counted before it is sent, and only by the request that moves the count
  // from the number it read: two taps at once send one email.
  const { data: claimed } = await admin
    .from('competition_invites')
    .update({ emailed_at: new Date().toISOString(), emailed_count: invite.emailed_count + 1, contact_email: email })
    .eq('id', invite.id)
    .eq('emailed_count', invite.emailed_count)
    .select('id')
  if (!claimed?.length) return NextResponse.json({ error: 'Just sent. Give it a couple of minutes.' }, { status: 429 })

  const { data: comp } = await supabase
    .from('competitions')
    .select('name, academies:organiser_id(name)')
    .eq('id', invite.competition_id)
    .maybeSingle()
  const org = (comp?.academies as { name?: string } | { name?: string }[] | null | undefined)
  const organiser = (Array.isArray(org) ? org[0]?.name : org?.name) ?? 'The organiser'
  const competition = comp?.name ?? 'a competition'
  const link = `${siteUrl()}/join-competition/${invite.token}`
  const text =
    `${organiser} has put ${invite.club_name} on the draw for ${competition} and invites you to manage your team on Squadroom.\n\n` +
    `${link}\n\nThe link is for whoever runs ${invite.club_name}. If that isn’t you, ignore this email.`
  const [id] = await sendEach([{
    from: fromAs(`${organiser} via Squadroom`),
    to: email,
    subject: `${invite.club_name}: your place in ${competition}`,
    text,
    html:
      `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;color:#101012">` +
      `<p style="font-size:16px">${escapeHtml(organiser)} has put <b>${escapeHtml(invite.club_name)}</b> on the draw for <b>${escapeHtml(competition)}</b> and invites you to manage your team on Squadroom.</p>` +
      `<p><a href="${escapeHtml(link)}" style="display:inline-block;background:#101012;color:#ffffff;padding:10px 16px;border-radius:10px;text-decoration:none;font-weight:600">Open the invite</a></p>` +
      `<p style="font-size:12px;color:#6b6b73">The link is for whoever runs ${escapeHtml(invite.club_name)}. If that isn’t you, ignore this email.</p></div>`,
  }])
  if (id === null) {
    // Not sent: give the try back, so a bad moment at the mail service does not use one up.
    await admin.from('competition_invites').update({ emailed_at: invite.emailed_at, emailed_count: invite.emailed_count }).eq('id', invite.id)
    return NextResponse.json({ error: 'The email could not be sent. Copy the link instead.' }, { status: 502 })
  }
  return NextResponse.json({ sent: true })
}
