import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { siteUrl } from '@/lib/site'
import { escapeHtml, fromAs, mailConfigured, sendEach } from '@/lib/mail/resend'

/**
 * "Give Leo his own login" (0570): a parent invites their 13–17 child.
 *
 * The database decides everything — the caller's own session calls
 * `give_player_login`, which refuses anyone but a guardian, an under-13, a
 * club without the switch and the parent's own address. This route only
 * turns the one-time secret into a link and, when an email was given and
 * Squadroom has a mail key, emails it. NOTHING IS EVER TEXTED: SMS is kept
 * for a game called off inside a day. A mobile is where the PARENT sends the
 * link from their own phone, and the screen hands them the message to send.
 *
 * The link opens nothing by itself: the teenager makes an account with it,
 * and the parent then approves that account in My family.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const { playerId, email, phone } = (body ?? {}) as { playerId?: string; email?: string; phone?: string }
  if (!playerId || !/^[0-9a-f-]{36}$/i.test(playerId)) return NextResponse.json({ error: 'Bad request' }, { status: 400 })

  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })

  const { data, error } = await supabase.rpc('give_player_login' as never, { p_player: playerId, p_email: email?.trim() || null, p_phone: phone?.trim() || null } as never)
  if (error) {
    // Our own sentences are shown; anything else is not a parent's to read.
    const ours = /^[A-Z]/.test(error.message) && !/violates|permission denied for|function |column /.test(error.message)
    return NextResponse.json({ error: ours ? error.message : "That didn't go through. Try again." }, { status: error.code === '42501' ? 403 : 400 })
  }
  const made = data as unknown as { token: string; email: string | null; phone: string | null; first_name: string }
  const link = `${siteUrl()}/join/teen/${made.token}`

  let emailed: 'sent' | 'not_set_up' | 'failed' | null = null
  if (made.email) {
    if (!mailConfigured()) emailed = 'not_set_up'
    else {
      const text = `Your parent has set up a Squadroom login for you, so you can see your games and training and tell your coach if you're coming.\n\nOpen this on your own phone to make your account:\n${link}\n\nYour parent approves it before anything opens. The link works for two weeks.`
      const html = `<p>Your parent has set up a Squadroom login for you, so you can see your games and training and tell your coach if you're coming.</p><p><a href="${escapeHtml(link)}">Make your account</a></p><p>Your parent approves it before anything opens. The link works for two weeks.</p>`
      // The subject names nobody: an email's subject is read on a lock screen.
      const [id] = await sendEach([{ from: fromAs('Squadroom'), to: made.email, subject: 'Your Squadroom login', text, html }])
      emailed = id ? 'sent' : 'failed'
    }
  }
  return NextResponse.json({ link, emailed, email: made.email, phone: made.phone, first_name: made.first_name })
}
