import { NextResponse } from 'next/server'
import { createClient, getUserId } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { feeLine, mintOfferLink, sendClubEmails, type ClubMailJob } from '@/lib/mail/club-email'
import { siteUrl } from '@/lib/stripe/client'
import type { ClubEmailKind } from '@/lib/mail/club-templates'

/**
 * One action for a group of trialists (hiro item 8, 0363): invite to a
 * session, confirm, tell them it is a no, offer places, remind the
 * undecided.
 *
 * THE DATABASE DECIDES AND DOES IT. `trial_bulk` is called in the caller's
 * own session: it checks they may, changes what it changes and queues the
 * message in the app. This route adds the one thing SQL cannot: the email,
 * in the club's own wording, to each parent — with, for an offer, a link
 * made for that parent's account alone. With no mail key the action has
 * still happened and the answer says email is not set up.
 */
const ACTIONS = ['invite', 'confirm', 'decline', 'offer', 'remind'] as const
type Action = (typeof ACTIONS)[number]
const KIND: Record<Action, ClubEmailKind> = { invite: 'trial_invite', confirm: 'trial_confirmed', decline: 'trial_unsuccessful', offer: 'offer', remind: 'offer_reminder' }

type Told = { registration_id: string; player_id: string; profile_id: string; child_first_name: string; offer_id: string | null; squad: string | null; accept_by: string | null; expires_at: string | null }
type Result = { action: Action; done: number; skipped: number; families: number; academy_id: string; trial: string; squad: string | null; season: string | null; team: string | null; session: { id: string; when: string; where: string | null } | null; recipients: Told[] }

export async function POST(request: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const body = (await request.json().catch(() => null)) as { programId?: string; action?: string; registrationIds?: string[]; squadProgramId?: string; acceptBy?: string; eventId?: string } | null
  const action = body?.action as Action
  if (!body?.programId || !ACTIONS.includes(action)) return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  const ids = Array.isArray(body.registrationIds) ? body.registrationIds.filter((x) => typeof x === 'string').slice(0, 500) : null
  if (action !== 'remind' && (!ids || ids.length === 0)) return NextResponse.json({ error: 'Tick at least one trialist.' }, { status: 400 })

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('trial_bulk' as never, {
    p_program: body.programId,
    p_action: action,
    p_registrations: ids && ids.length ? ids : null,
    p_squad_program: body.squadProgramId ?? null,
    p_accept_by: body.acceptBy ?? null,
    p_event: body.eventId ?? null,
  } as never)
  if (error) return NextResponse.json({ error: error.message }, { status: error.code === '42501' ? 403 : 400 })
  const result = data as unknown as Result

  // The email. Everything above has happened whether or not one can be sent.
  const admin = createAdminClient()
  let fee = ''
  if (action === 'offer' && body.squadProgramId) {
    const { data: pr } = await admin.from('payment_requests').select('*').eq('program_id', body.squadProgramId).is('archived_at', null).limit(1).maybeSingle()
    if (pr) {
      const { data: dep } = await admin.rpc('deposit_cents_for' as never, { p_request: pr.id, p_net: pr.amount_cents } as never)
      fee = feeLine({ amount_cents: pr.amount_cents, deposit_cents: Number(dep ?? 0) || null, due_on: pr.due_on })
    }
  }
  const jobs: ClubMailJob[] = []
  for (const t of result.recipients ?? []) {
    let link: string | null = `${siteUrl()}/programs`
    if (action === 'invite' && result.session) link = `${siteUrl()}/calendar/${result.session.id}`
    if (action === 'decline') link = null
    if ((action === 'offer' || action === 'remind') && t.offer_id && t.expires_at) {
      link = await mintOfferLink(admin, { academyId: result.academy_id, offerId: t.offer_id, profileId: t.profile_id, expiresAt: t.expires_at })
    }
    jobs.push({
      profileId: t.profile_id,
      kind: KIND[action],
      link,
      fields: {
        child_first_name: t.child_first_name,
        trial_name: result.trial,
        team_name: t.squad ?? result.team ?? result.squad ?? '',
        season: result.season ?? '',
        session_when: result.session?.when ?? '',
        session_where: result.session?.where ?? 'the ground in the app',
        accept_by: t.accept_by ?? '',
        fee_line: fee,
      },
    })
  }
  const mail = await sendClubEmails(admin, result.academy_id, jobs)
  return NextResponse.json({ action, done: result.done, skipped: result.skipped, families: result.families, messaged: (result.recipients ?? []).length, email: mail.email, emailed: mail.emailed })
}
